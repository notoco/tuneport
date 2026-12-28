package pl.domowe.tuneport;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;
import android.widget.RemoteViews;
import androidx.media3.common.util.UnstableApi;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reminders of programmes and the radio alarm clock. The page gives the whole list at each change:
 * [{kind: "tell" | "play" | "record" (with "to") | "alarm", at: ms or hour, minute, days: [1-7], title, screen: does the alarm light it, level: how loud, in %, note: is it told that it is set, item: a station}].
 * Android wakes the app for the nearest one only; then the next is set.
 */
@UnstableApi
public class Alarms extends BroadcastReceiver {
    private static final String DUE = "pl.domowe.tuneport.DUE";
    private static final String CHECK = "pl.domowe.tuneport.CHECK"; // does the radio really play
    private static final String LISTEN = "pl.domowe.tuneport.LISTEN";
    private static final String STOP = "pl.domowe.tuneport.STOP";
    private static final String LATER = "pl.domowe.tuneport.LATER";
    private static final String OFF = "pl.domowe.tuneport.OFF"; // before it rings
    static final String SCREEN = "alarm"; // an extra of the intent that opens the page
    private static final long EARLIER = 2 * 60_000; // a reminder comes before the programme
    private static final long BEFORE = 60_000; // clocks of stations differ
    private static final long LATE = 10 * 60_000; // the phone was off: what is older is not told any more
    private static final long PATIENCE = 40_000; // for the radio; then an ordinary alarm rings
    private static final long NAP = 10 * 60_000;
    static final int LEVEL = 60; // %
    private static final int TOLD = 10;
    private static final int WAKING = 11;
    private static final int SET = 12;

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("alarms", Context.MODE_PRIVATE);
    }

    static synchronized void set(Context context, String json) {
        SharedPreferences store = store(context);
        if (json.equals(store.getString("list", "[]"))) {
            return;
        }
        fire(context);
        store.edit().putString("list", json).putLong("done", System.currentTimeMillis()).apply();
        schedule(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = String.valueOf(intent.getAction());
        NotificationManager notes = context.getSystemService(NotificationManager.class);
        switch (action) {
            case DUE:
                fire(context);
                schedule(context);
                break;
            case CHECK:
                if (store(context).getBoolean("waiting", false)) {
                    ring(context);
                }
                break;
            case LISTEN:
                notes.cancel(TOLD);
                play(context, intent.getStringExtra("item"), false);
                break;
            case OFF:
                turnOff(context);
                break;
            case LATER:
                nap(context);
                // and quiet now
            case STOP:
                heard(context);
                store(context).edit().putBoolean("on", false).apply();
                notes.cancel(WAKING);
                PlayerService.halt();
                restore(context);
                break;
            default: // the phone was started, its clock was moved or the app was updated
                schedule(context);
        }
    }

    // ---- when ----

    // The first time after the given one, or -1.
    private static long next(JSONObject entry, long after) {
        JSONArray days = entry.optJSONArray("days");
        if (days == null) {
            long at = entry.optLong("at");
            String kind = entry.optString("kind");
            long early = at - (kind.equals("tell") ? EARLIER : kind.equals("record") ? BEFORE : 0);
            // Set in the last minute, a recording begins with the programme.
            return early > after ? early : kind.equals("record") && at > after ? at : -1;
        }
        ZoneId zone = ZoneId.systemDefault();
        LocalDate first = Instant.ofEpochMilli(after).atZone(zone).toLocalDate();
        for (int step = 0; step < 9; step++) {
            ZonedDateTime when = first.plusDays(step).atTime(entry.optInt("hour"), entry.optInt("minute")).atZone(zone);
            for (int index = 0; index < days.length(); index++) {
                if (days.optInt(index) == when.getDayOfWeek().getValue() && when.toInstant().toEpochMilli() > after) {
                    return when.toInstant().toEpochMilli();
                }
            }
        }
        return -1;
    }

    private static JSONArray list(Context context) {
        try {
            return new JSONArray(store(context).getString("list", "[]"));
        } catch (JSONException exc) {
            Log.w("Tuneport", "alarms", exc);
            return new JSONArray();
        }
    }

    private static synchronized void schedule(Context context) {
        JSONArray list = list(context);
        long now = System.currentTimeMillis();
        long nap = store(context).getLong("nap", 0);
        long nearest = nap > now ? nap : Long.MAX_VALUE;
        boolean loud = nap > now;
        long rings = nap > now ? nap : Long.MAX_VALUE; // the nearest alarm, and not a reminder
        String station = nap > now ? store(context).getString("napTitle", "") : null;
        for (int index = 0; index < list.length(); index++) {
            long at = next(list.optJSONObject(index), now);
            if (at > 0 && at < rings && list.optJSONObject(index).optString("kind").equals("alarm")) {
                rings = at;
                JSONObject item = list.optJSONObject(index).optJSONObject("item");
                station = !list.optJSONObject(index).optBoolean("note", true) ? null : item == null ? "" : item.optString("name");
            }
            if (at > 0 && at < nearest) {
                nearest = at;
                loud = !list.optJSONObject(index).optString("kind").matches("tell|record");
            }
        }
        tellSet(context, rings, rings < Long.MAX_VALUE ? station : null);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent due = intent(context, DUE, null);
        alarms.cancel(due);
        if (nearest < Long.MAX_VALUE) {
            wake(context, nearest, due, loud);
        }
    }

    // In the bar at the top and among the quiet notifications.
    private static void tellSet(Context context, long at, String station) {
        NotificationManager notes = context.getSystemService(NotificationManager.class);
        if (station == null) {
            notes.cancel(SET);
            return;
        }
        // Not a "silent" one: phones may hide the icons of those from the bar at the top. It makes no sound all the same.
        NotificationChannel channel = new NotificationChannel("alarmSet", Words.of(context, "Budzik jest ustawiony", "Alarm is set"), NotificationManager.IMPORTANCE_DEFAULT);
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.enableLights(false);
        channel.setShowBadge(false);
        notes.createNotificationChannel(channel);
        notes.deleteNotificationChannel("set"); // of the first trial
        String when = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("EEEE, H:mm", Words.locale(context))) + (station.isEmpty() ? "" : ", " + station);
        RemoteViews text = new RemoteViews(context.getPackageName(), R.layout.alarm_set);
        text.setChronometer(R.id.left, SystemClock.elapsedRealtime() + at - System.currentTimeMillis(), Words.of(context, "Budzik za %s", "Alarm in %s"), true);
        text.setChronometerCountDown(R.id.left, true);
        text.setTextViewText(R.id.when, when);
        notes.notify(SET, new Notification.Builder(context, "alarmSet").setSmallIcon(R.drawable.alarm).setContentTitle(Words.of(context, "Budzik", "Alarm")).setContentText(when).setStyle(new Notification.DecoratedCustomViewStyle()).setCustomContentView(text)
                .setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).setVisibility(Notification.VISIBILITY_PUBLIC).setContentIntent(open(context))
                .addAction(new Notification.Action.Builder(null, Words.of(context, "Wyłącz", "Turn off"), intent(context, OFF, null)).build()).build());
    }

    // A nap ends and the alarm stays for its next day; otherwise the alarm itself is turned off, and the page learns it from the mark.
    private static synchronized void turnOff(Context context) {
        SharedPreferences store = store(context);
        if (store.getLong("nap", 0) > System.currentTimeMillis()) {
            store.edit().remove("nap").apply();
        } else {
            JSONArray left = new JSONArray();
            JSONArray list = list(context);
            for (int index = 0; index < list.length(); index++) {
                if (!list.optJSONObject(index).optString("kind").equals("alarm")) {
                    left.put(list.optJSONObject(index));
                }
            }
            store.edit().putString("list", left.toString()).putBoolean("turnedOff", true).apply();
        }
        schedule(context);
    }

    /** Was it turned off from the notification? Told once. */
    static synchronized boolean turnedOff(Context context) {
        boolean off = store(context).getBoolean("turnedOff", false);
        if (off) {
            store(context).edit().remove("turnedOff").apply();
        }
        return off;
    }

    private static void wake(Context context, long at, PendingIntent what, boolean loud) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (Build.VERSION.SDK_INT >= 31 && !alarms.canScheduleExactAlarms()) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, what);
        } else if (loud) {
            alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(at, open(context)), what);
        } else {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, what);
        }
    }

    private static PendingIntent intent(Context context, String action, String item) {
        return PendingIntent.getBroadcast(context, 0, new Intent(context, Alarms.class).setAction(action).putExtra("item", item), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent open(Context context) {
        return PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    }

    // ---- what ----

    private static synchronized void fire(Context context) {
        SharedPreferences store = store(context);
        long now = System.currentTimeMillis();
        long done = Math.max(store.getLong("done", now), now - LATE);
        long nap = store.getLong("nap", 0);
        store.edit().putLong("done", now).apply();
        if (nap > 0 && nap <= now) {
            store.edit().remove("nap").apply();
            if (nap > done) {
                start(context, store.getString("napItem", ""), store.getString("napTitle", ""), store.getBoolean("screen", true), store.getInt("level", LEVEL));
            }
        }
        JSONArray list = list(context);
        for (int index = 0; index < list.length(); index++) {
            JSONObject entry = list.optJSONObject(index);
            long at = next(entry, done);
            if (at < 0 || at > now) {
                continue;
            }
            String item = String.valueOf(entry.optJSONObject("item"));
            String station = entry.optJSONObject("item") == null ? "" : entry.optJSONObject("item").optString("name");
            switch (entry.optString("kind")) {
                case "alarm": start(context, item, station, entry.optBoolean("screen", true), entry.optInt("level", LEVEL)); break;
                case "play": play(context, item, false); break;
                case "record": Taping.start(context, entry); break;
                default: tell(context, entry.optString("title"), station, item, entry.optLong("at"));
            }
        }
    }

    private static void play(Context context, String item, boolean alarm) {
        try {
            String items = "[" + item + "]";
            context.startForegroundService(new Intent(context, PlayerService.class).setAction(PlayerService.PLAY_THIS).putExtra("items", items)
                    .putExtra(PlayerService.SIGN, Pictures.signature(context, items)).putExtra(PlayerService.AS_ALARM, alarm));
        } catch (RuntimeException exc) {
            Log.w("Tuneport", "alarm", exc);
        }
    }

    private static void tell(Context context, String title, String station, String item, long at) {
        ZonedDateTime when = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault());
        channel(context, "programme", Words.of(context, "Przypomnienia o audycjach", "Programme reminders"), NotificationManager.IMPORTANCE_HIGH);
        context.getSystemService(NotificationManager.class).notify(TOLD, new Notification.Builder(context, "programme").setSmallIcon(R.drawable.tab_radio).setContentTitle(title)
                .setContentText(String.format(Words.of(context, "O %d:%02d, %s", "At %d:%02d, %s"), when.getHour(), when.getMinute(), station)).setContentIntent(open(context)).setAutoCancel(true)
                .addAction(new Notification.Action.Builder(null, Words.of(context, "Słuchaj", "Listen"), intent(context, LISTEN, item)).build()).build());
    }

    // ---- the alarm clock ----

    private static void start(Context context, String item, String title, boolean screen, int level) {
        store(context).edit().putInt("level", level).putBoolean("on", true).putBoolean("screen", screen).putBoolean("waiting", true).putBoolean("ringing", false).putString("napItem", item).putString("napTitle", title).apply();
        AudioManager audio = context.getSystemService(AudioManager.class);
        if (!store(context).contains("before")) {
            store(context).edit().putInt("before", audio.getStreamVolume(AudioManager.STREAM_ALARM)).apply();
        }
        volume(audio, Math.max(1, Math.round(audio.getStreamMaxVolume(AudioManager.STREAM_ALARM) * level / 100f)));
        wake(context, System.currentTimeMillis() + PATIENCE, intent(context, CHECK, null), true);
        // On top of the screen, so its keys are at hand; the sound is the radio itself.
        NotificationChannel channel = new NotificationChannel("alarm", Words.of(context, "Budzik radiem", "Radio alarm"), NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(null, null);
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        if (audio.getMode() != AudioManager.MODE_NORMAL) {
            ring(context); // the radio must not burst into a phone call
            return;
        }
        show(context, "alarm", title, 0);
        play(context, item, true);
    }

    private static void volume(AudioManager audio, int level) {
        try {
            audio.setStreamVolume(AudioManager.STREAM_ALARM, level, 0);
        } catch (SecurityException exc) {
            Log.w("Tuneport", "volume", exc);
        }
    }

    /** The volume of alarms, shared with the phone's own clock, goes back to what it was. */
    static void restore(Context context) {
        SharedPreferences store = store(context);
        if (store.contains("before") && !store.getBoolean("ringing", false)) {
            volume(context.getSystemService(AudioManager.class), store.getInt("before", 1));
            store.edit().remove("before").apply();
        }
    }

    // No network or a silent station: the phone's own alarm sound, until it is answered.
    private static void ring(Context context) {
        store(context).edit().putBoolean("ringing", true).apply();
        NotificationChannel channel = new NotificationChannel("ringing", Words.of(context, "Budzik, gdy radio nie gra", "Alarm when the radio is silent"), NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        channel.enableVibration(true);
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        context.getSystemService(NotificationManager.class).cancel(WAKING);
        show(context, "ringing", Words.of(context, "Radio nie odpowiada", "The radio does not answer"), Notification.FLAG_INSISTENT);
    }

    private static void show(Context context, String channel, String text, int flags) {
        Notification.Builder note = new Notification.Builder(context, channel).setSmallIcon(R.drawable.tab_radio).setContentTitle(Words.of(context, "Budzik", "Alarm")).setContentText(text).setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(open(context)).setDeleteIntent(intent(context, STOP, null))
                .addAction(new Notification.Action.Builder(null, Words.of(context, "Wyłącz", "Turn off"), intent(context, STOP, null)).build())
                .addAction(new Notification.Action.Builder(null, Words.of(context, "Za 10 minut", "In 10 minutes"), intent(context, LATER, null)).build());
        if (store(context).getBoolean("screen", true)) {
            // Lights the screen with the LCD, also over the lock; when the phone is in use, Android shows only the notification.
            note.setFullScreenIntent(PendingIntent.getActivity(context, 1, new Intent(context, MainActivity.class).putExtra(SCREEN, true), PendingIntent.FLAG_IMMUTABLE), true);
        }
        Notification made = note.build();
        made.flags |= flags;
        context.getSystemService(NotificationManager.class).notify(WAKING, made);
    }

    private static void nap(Context context) {
        store(context).edit().putLong("nap", System.currentTimeMillis() + NAP).apply();
        schedule(context);
    }

    /** Has it started, and was not answered yet. */
    static boolean on(Context context) {
        return store(context).getBoolean("on", false);
    }

    /** The keys of the page. */
    static void answer(Context context, boolean later) {
        context.sendBroadcast(new Intent(context, Alarms.class).setAction(later ? LATER : STOP));
    }

    /** The radio plays, or the user has answered: nothing has to ring. */
    static void heard(Context context) {
        if (store(context).getBoolean("waiting", false)) {
            context.getSystemService(AlarmManager.class).cancel(intent(context, CHECK, null));
            if (store(context).getBoolean("ringing", false)) {
                context.getSystemService(NotificationManager.class).cancel(WAKING);
            }
            store(context).edit().putBoolean("waiting", false).putBoolean("ringing", false).apply();
        }
    }

    private static void channel(Context context, String id, String name, int importance) {
        context.getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(id, name, importance));
    }
}
