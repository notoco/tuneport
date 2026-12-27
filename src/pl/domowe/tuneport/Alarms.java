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
import android.util.Log;
import androidx.media3.common.util.UnstableApi;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reminders of programmes and the radio alarm clock. The page gives the whole list at each change:
 * [{kind: "tell" | "play" | "alarm", at: ms or hour, minute, days: [1-7], title, screen: does the alarm light it, item: a station}].
 * Android wakes the app for the nearest one only; then the next is set.
 */
@UnstableApi
public class Alarms extends BroadcastReceiver {
    private static final String DUE = "pl.domowe.tuneport.DUE";
    private static final String CHECK = "pl.domowe.tuneport.CHECK"; // does the radio really play
    private static final String LISTEN = "pl.domowe.tuneport.LISTEN";
    private static final String STOP = "pl.domowe.tuneport.STOP";
    private static final String LATER = "pl.domowe.tuneport.LATER";
    static final String SCREEN = "alarm"; // an extra of the intent that opens the page
    private static final long EARLIER = 2 * 60_000; // a reminder comes before the programme
    private static final long LATE = 10 * 60_000; // the phone was off: what is older is not told any more
    private static final long PATIENCE = 40_000; // for the radio; then an ordinary alarm rings
    private static final long NAP = 10 * 60_000;
    private static final float LOUD = .4f; // of the full volume, at least, or a silent phone would wake nobody
    private static final int TOLD = 10;
    private static final int WAKING = 11;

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
                play(context, intent.getStringExtra("item"));
                break;
            case LATER:
                nap(context);
                // and quiet now
            case STOP:
                heard(context);
                store(context).edit().putBoolean("on", false).apply();
                notes.cancel(WAKING);
                PlayerService.halt();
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
            long at = entry.optLong("at") - (entry.optString("kind").equals("tell") ? EARLIER : 0);
            return at > after ? at : -1;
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
        for (int index = 0; index < list.length(); index++) {
            long at = next(list.optJSONObject(index), now);
            if (at > 0 && at < nearest) {
                nearest = at;
                loud = !list.optJSONObject(index).optString("kind").equals("tell");
            }
        }
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent due = intent(context, DUE, null);
        alarms.cancel(due);
        if (nearest < Long.MAX_VALUE) {
            wake(context, nearest, due, loud);
        }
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
                start(context, store.getString("napItem", ""), store.getString("napTitle", ""), store.getBoolean("screen", true));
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
                case "alarm": start(context, item, station, entry.optBoolean("screen", true)); break;
                case "play": play(context, item); break;
                default: tell(context, entry.optString("title"), station, item, entry.optLong("at"));
            }
        }
    }

    private static void play(Context context, String item) {
        try {
            context.startForegroundService(new Intent(context, PlayerService.class).setAction(PlayerService.PLAY_THIS).putExtra("items", "[" + item + "]"));
        } catch (RuntimeException exc) {
            Log.w("Tuneport", "alarm", exc);
        }
    }

    private static void tell(Context context, String title, String station, String item, long at) {
        ZonedDateTime when = Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault());
        channel(context, "programme", "Przypomnienia o audycjach", NotificationManager.IMPORTANCE_HIGH);
        context.getSystemService(NotificationManager.class).notify(TOLD, new Notification.Builder(context, "programme").setSmallIcon(R.drawable.tab_radio).setContentTitle(title)
                .setContentText(String.format("O %d:%02d, %s", when.getHour(), when.getMinute(), station)).setContentIntent(open(context)).setAutoCancel(true)
                .addAction(new Notification.Action.Builder(null, "Słuchaj", intent(context, LISTEN, item)).build()).build());
    }

    // ---- the alarm clock ----

    private static void start(Context context, String item, String title, boolean screen) {
        store(context).edit().putBoolean("on", true).putBoolean("screen", screen).putBoolean("waiting", true).putBoolean("ringing", false).putString("napItem", item).putString("napTitle", title).apply();
        AudioManager audio = context.getSystemService(AudioManager.class);
        int least = Math.round(audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC) * LOUD);
        if (audio.getStreamVolume(AudioManager.STREAM_MUSIC) < least) {
            try {
                audio.setStreamVolume(AudioManager.STREAM_MUSIC, least, 0);
            } catch (SecurityException exc) {
                Log.w("Tuneport", "volume", exc); // "do not disturb" may forbid it
            }
        }
        wake(context, System.currentTimeMillis() + PATIENCE, intent(context, CHECK, null), true);
        // On top of the screen, so its keys are at hand; the sound is the radio itself.
        NotificationChannel channel = new NotificationChannel("alarm", "Budzik radiem", NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(null, null);
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        context.getSystemService(NotificationManager.class).deleteNotificationChannel("waking"); // of the first trials
        show(context, "alarm", title, 0);
        play(context, item);
    }

    // No network or a silent station: the phone's own alarm sound, until it is answered.
    private static void ring(Context context) {
        store(context).edit().putBoolean("ringing", true).apply();
        NotificationChannel channel = new NotificationChannel("ringing", "Budzik, gdy radio nie gra", NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        channel.enableVibration(true);
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        context.getSystemService(NotificationManager.class).cancel(WAKING);
        show(context, "ringing", "Radio nie odpowiada", Notification.FLAG_INSISTENT);
    }

    private static void show(Context context, String channel, String text, int flags) {
        Notification.Builder note = new Notification.Builder(context, channel).setSmallIcon(R.drawable.tab_radio).setContentTitle("Budzik").setContentText(text).setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(open(context)).setDeleteIntent(intent(context, STOP, null))
                .addAction(new Notification.Action.Builder(null, "Wyłącz", intent(context, STOP, null)).build())
                .addAction(new Notification.Action.Builder(null, "Za 10 minut", intent(context, LATER, null)).build());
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
