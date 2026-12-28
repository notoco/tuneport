package pl.domowe.tuneport;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSpec;
import java.io.IOException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Records a programme of a station in silence, over a connection of its own, so what is played meanwhile goes on. Lives only as long as it records. */
@UnstableApi
public class Taping extends Service {
    static final String ENTRY = "entry"; // as in Alarms
    private static final String STOP = "stop";
    private static final long AFTER = 2 * 60_000; // programmes end late
    private static final long LONGEST = 4 * 3600_000;
    private static final long AGAIN = 10_000;
    private static final int NOTE = 20;
    private static final int DONE = 30;

    static volatile boolean active;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Map<String, Tape> tapes = new HashMap<>(); // only for the main thread
    private PowerManager.WakeLock awake;
    private WifiManager.WifiLock wifi;

    static void start(Context context, JSONObject entry) {
        try {
            context.startForegroundService(new Intent(context, Taping.class).putExtra(ENTRY, entry.toString()));
        } catch (RuntimeException exc) {
            Log.w("Tuneport", "taping", exc);
        }
    }

    @Override
    public void onCreate() {
        active = true;
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tuneport:nagranie");
        awake.setReferenceCounted(false);
        wifi = getSystemService(WifiManager.class).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "tuneport:nagranie");
        wifi.acquire();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        if (intent != null && intent.hasExtra(ENTRY)) {
            try {
                Tape tape = new Tape(new JSONObject(intent.getStringExtra(ENTRY)));
                if (!tapes.containsKey(tape.key)) { // it may be told twice
                    tapes.put(tape.key, tape);
                    awake.acquire(LONGEST + AFTER); // counted anew from each programme
                    tape.start();
                }
            } catch (JSONException exc) {
                Log.w("Tuneport", "taping", exc);
            }
        } else if (intent != null && STOP.equals(intent.getAction())) {
            tapes.values().forEach(Tape::end);
        }
        startForeground(NOTE, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        if (tapes.isEmpty()) {
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    // Android 15 gives such work six hours a day.
    @Override
    public void onTimeout(int id, int type) {
        tapes.values().forEach(Tape::end);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        tapes.values().forEach(Tape::end);
        active = false;
        wifi.release();
        if (awake.isHeld()) {
            awake.release();
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification note() {
        NotificationChannel channel = new NotificationChannel("taping", Words.of(this, "Nagrywanie audycji", "Recording of programmes"), NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        StringBuilder text = new StringBuilder();
        for (Tape tape : tapes.values()) {
            String until = Instant.ofEpochMilli(tape.until).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("H:mm"));
            text.append(text.length() > 0 ? "\n" : "").append(tape.station).append(", ").append(tape.title).append(Words.of(this, ", do ", ", until ")).append(until);
        }
        return new Notification.Builder(this, "taping").setSmallIcon(R.drawable.tape).setContentTitle(Words.of(this, "Nagrywam audycję", "Recording a programme")).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text)).setOngoing(true).setContentIntent(open())
                .addAction(new Notification.Action.Builder(null, Words.of(this, "Zakończ", "Stop"),
                        PendingIntent.getService(this, 0, new Intent(this, Taping.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)).build()).build();
    }

    private PendingIntent open() {
        return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    }

    private void done(Tape tape, boolean kept) {
        tapes.remove(tape.key);
        PlayerService.recordingKept = kept;
        PlayerService.recordings++;
        getSystemService(NotificationManager.class).notify(tape.key, DONE, new Notification.Builder(this, "taping").setSmallIcon(R.drawable.tape)
                .setContentTitle(kept ? Words.of(this, "Audycja nagrana", "Programme recorded") : Words.of(this, "Nie udało się nagrać audycji", "The programme could not be recorded"))
                .setContentText(tape.station + ", " + tape.title).setAutoCancel(true).setContentIntent(open()).build());
        if (tapes.isEmpty()) {
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
        } else {
            getSystemService(NotificationManager.class).notify(NOTE, note());
        }
    }

    private class Tape extends Thread {
        final String key;
        final String station;
        final String title;
        final long until;
        private final JSONArray urls;
        private Recorder recorder;
        private String kind;
        private volatile boolean ended;

        Tape(JSONObject entry) throws JSONException {
            super("nagranie audycji");
            JSONObject item = entry.getJSONObject("item");
            station = item.getString("name");
            title = entry.getString("title");
            until = Math.min(entry.getLong("to") + AFTER, System.currentTimeMillis() + LONGEST);
            urls = item.getJSONArray("urls");
            key = station + entry.getLong("to");
        }

        void end() {
            ended = true;
            interrupt();
        }

        private boolean over() {
            return ended || System.currentTimeMillis() >= until || recorder != null && recorder.failed();
        }

        @Override
        public void run() {
            for (int turn = 0; !over(); turn++) {
                TimeShift memory = new TimeShift(PlayerService.http());
                DataSource source = memory.createDataSource();
                try {
                    listen(memory, source, Uri.parse(urls.getString(turn % urls.length())));
                } catch (IOException | JSONException | RuntimeException exc) {
                    Log.w("Tuneport", "taping", exc);
                } finally {
                    memory.stop();
                    try {
                        source.close();
                    } catch (IOException exc) {
                        // It is closed one way or another.
                    }
                }
                try {
                    Thread.sleep(over() || turn < urls.length() - 1 ? 0 : AGAIN);
                } catch (InterruptedException exc) {
                    // Ended: seen by the loop.
                }
            }
            if (recorder == null) {
                handler.post(() -> done(this, false));
            } else {
                recorder.finish(0, (kept) -> handler.post(() -> done(this, kept)));
            }
        }

        // The memory joins the holes in the network; what is read from it here goes nowhere, as the recorder gets the same sound at its other end.
        private void listen(TimeShift memory, DataSource source, Uri address) throws IOException {
            source.open(new DataSpec.Builder().setUri(address).setHttpRequestHeaders(Map.of("Icy-MetaData", "1")).build());
            TimeShift.Recording sound = memory.current();
            if (memory.kind == null || sound == null || kind != null && !kind.equals(memory.kind)) {
                return; // it comes in pieces (HLS) or is of another kind than what is recorded already
            }
            if (recorder == null) {
                kind = memory.kind;
                recorder = new Recorder(getContentResolver(), station, kind, 0, title);
            }
            memory.record(recorder, sound.written());
            byte[] nothing = new byte[8192];
            while (!over() && source.read(nothing, 0, nothing.length) >= 0) {
                // on and on
            }
            memory.record(null, 0);
        }
    }
}
