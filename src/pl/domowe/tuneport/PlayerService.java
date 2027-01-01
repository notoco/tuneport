package pl.domowe.tuneport;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import android.util.Log;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Metadata;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.common.util.Util;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.exoplayer.DecoderReuseEvaluation;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.analytics.AnalyticsListener;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DefaultAudioSink;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.source.ShuffleOrder;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.extractor.metadata.icy.IcyInfo;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.CacheBitmapLoader;
import androidx.media3.session.CommandButton;
import androidx.media3.session.LibraryResult;
import androidx.media3.session.MediaLibraryService;
import androidx.media3.session.MediaNotification;
import androidx.media3.session.MediaSession;
import androidx.media3.session.SessionCommand;
import androidx.media3.session.SessionResult;
import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Plays in the background; Media3 adds the notification, the lock screen and the buttons of headphones. */
@UnstableApi
public class PlayerService extends MediaLibraryService {
    static final String RADIO = "radio"; // extras of each item: is it a station
    static final String URLS = "urls"; // and its addresses, the first one and the spares
    private static final String LIGHT = "light"; // the address with a low bitrate
    static final String LOGO = "logo";
    // Settings of the page the player needs also without it, in the preferences "options".
    static final String SAVE_DATA = "light";
    static final String LEVEL = "level";
    static final String SOUND = "sound"; // dB of each band of the equalizer: "4,0,2,…"
    static final String SONG_COVERS = "songCovers";
    static final String SHUFFLE = "shuffle";
    private static final int COVER_STAYS = 6000; // ms for which the cover of the song before waits for the next one
    static final String TIME_SHIFT = "timeShift";
    static final String STOCK = "stock";
    static final String RECORDING = "recording"; // may the radio be recorded: is there a key for it
    static final String CAR = "car";
    static final String PLAY_LAST = "pl.domowe.tuneport.PLAY_LAST";
    static final String PLAY_THIS = "pl.domowe.tuneport.PLAY_THIS"; // with the extras "items" and SIGN
    static final String SIGN = "sign"; // of the items: the service is open to every app, but only this one says what to play
    // Of the widget: a favorite, with the extra "id", and the keys. PLAY_LAST may have the extra "step" too: 1 or -1.
    static final String PLAY_FAVORITE = "pl.domowe.tuneport.PLAY_FAVORITE";
    static final String REST = "pl.domowe.tuneport.REST";
    static final String STEP = "pl.domowe.tuneport.STEP";
    static final String AS_ALARM = "alarm"; // an extra of PLAY_THIS: heard also when the phone is silenced
    static volatile int stocked; // how much of it is there, in per cent
    private static final long STOCKED = 30_000; // ms of sound waiting for a hole in the network
    private static final float SLOWER = .97f; // so the stock grows; the pitch stays
    static final String REPEAT = "repeat"; // a Player.RepeatMode, for music
    private static final long PLACE_EVERY = 5000;
    private static final int RETRIES = 12; // after all of the addresses were tried; for a tunnel or a lift
    private static final long PAUSE = 5000;
    private static final Pattern SONG = Pattern.compile("StreamTitle='(.*?)';", Pattern.DOTALL);

    /** True between a failure and the next try, so that the page does not show an error yet. */
    static volatile boolean retrying;

    /** Silenced by the button; the sound goes on, unheard. */
    static volatile boolean muted;
    private static final long FADE = 450; // ms from full to silent
    private static final long FADE_STEP = 15;
    private static final int PROMISE = 2; // the notification shown until the player has its own

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable fade = this::fade;
    private static final long RISE = 20000; // ms: the alarm clock from hardly heard to its full volume
    private final Runnable rise = this::rise;
    private long risen = -1; // when the radio of the alarm was first heard; 0: not yet, -1: nothing rises

    /** {how far behind the live sound it plays, how far it can go back}, in ms; null when the station cannot be turned back. */
    static volatile long[] shifted;
    private static PlayerService running; // only for the main thread
    private static final long LIVE = 2500; // ms: nearer than that is as good as live
    private final Runnable shiftTeller = this::tellShift;
    private TimeShift timeShift;

    /** For the page: can the station of now be recorded, how long it already is (ms, or -1), how many recordings were ended, and did the last one succeed. */
    static volatile boolean recordable;
    static volatile long recordedFor = -1;
    static volatile int recordings;
    static volatile boolean recordingKept;
    private static final long LONGEST = 3 * 3600_000; // a forgotten recording must not fill the phone
    private Recorder recorder;
    private long unheard; // bytes
    private String recorded; // "mp3" or "aac"
    private long pausedAt;
    private boolean paused; // by the listener, or by another app that took the sound
    private boolean ending; // stopped, until the next play
    private final Runnable retry = this::tryAgain;
    private final Runnable promised = this::promised;
    private ExoPlayer player;
    private DefaultMediaNotificationProvider look;
    private MediaLibrarySession session;
    private String covered = ""; // the song whose cover is shown
    private Library library;
    private String buttons = "";
    private AudioFocusRequest alarmFocus; // only while the alarm clock plays
    private final ConnectivityManager.NetworkCallback networks = new ConnectivityManager.NetworkCallback() {
        private Network last;

        @Override
        public void onAvailable(Network network) {
            if (last != null && !last.equals(network)) {
                timeShift.moved();
            }
            last = network;
        }
    };
    private final BroadcastReceiver carWatch = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            askCar();
        }
    };
    private static final SessionCommand BACK = new SessionCommand("back", Bundle.EMPTY);
    private static final SessionCommand TAPE = new SessionCommand("tape", Bundle.EMPTY);
    private static final long JUMP = 30_000;
    private Pictures pictures;
    private volatile int tries;
    private final Leveler leveler = new Leveler();
    private final Equalizer equalizer = new Equalizer();
    static final Spectrum spectrum = new Spectrum(); // the page of the same process asks it directly
    private final Map<String, String> light = new ConcurrentHashMap<>(); // the usual address -> the light one
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService reader = Executors.newSingleThreadExecutor(); // of the lists for the car
    private final Runnable placeKeeper = this::keepPlace;
    private SharedPreferences options;
    private final SharedPreferences.OnSharedPreferenceChangeListener optionsChanged = (all, key) -> useOptions(key);
    private long started;
    private int current;
    private int reopened;

    private static volatile Format format; // of what comes from the net or the file
    private final BroadcastReceiver charger = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            Car.show(context);
        }
    };

    /** For the display: {codec, channels, rate, bits}, "null" when nothing is known. */
    static String format() throws JSONException {
        Format now = format;
        if (now == null || now.sampleMimeType == null) {
            return "null";
        }
        String codec = switch (now.sampleMimeType) {
            case MimeTypes.AUDIO_MPEG -> "MP3";
            case MimeTypes.AUDIO_AAC -> "AAC";
            case MimeTypes.AUDIO_FLAC -> "FLAC";
            case MimeTypes.AUDIO_OPUS -> "OPUS";
            case MimeTypes.AUDIO_VORBIS -> "OGG";
            case MimeTypes.AUDIO_ALAC -> "ALAC";
            case MimeTypes.AUDIO_RAW -> "WAV";
            default -> now.sampleMimeType.replaceFirst("^audio/(x-)?", "").toUpperCase(Locale.ROOT);
        };
        // The newer kinds of AAC tell of half the rate and one channel; what is decoded is the truth.
        return new JSONObject().put("codec", codec).put("channels", spectrum.channels > 0 ? spectrum.channels : Math.max(0, now.channelCount))
                .put("rate", spectrum.rate > 0 ? spectrum.rate : Math.max(0, now.sampleRate)).put("bits", Math.max(0, Math.round(now.bitrate / 1000f))).toString();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        DefaultHttpDataSource.Factory http = http();
        timeShift = new TimeShift(http);
        running = this;
        if (!Taping.active) {
            worker.execute(() -> Recorder.rescue(getContentResolver()));
        }
        options = getSharedPreferences("options", MODE_PRIVATE);
        DefaultRenderersFactory renderers = new DefaultRenderersFactory(this) {
            @Override
            protected AudioSink buildAudioSink(Context context, boolean floats, boolean params) {
                return new DefaultAudioSink.Builder(context).setEnableFloatOutput(floats).setEnableAudioTrackPlaybackParams(params).setAudioProcessors(new AudioProcessor[] {equalizer, leveler, spectrum}).build();
            }
        };
        player = new ExoPlayer.Builder(this, renderers)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(new ResolvingDataSource.Factory(new DefaultDataSource.Factory(this, timeShift), this::choose),
                        new DefaultExtractorsFactory().setConstantBitrateSeekingEnabled(true))) // so a recording in AAC can be moved along
                .setAudioAttributes(sound(C.USAGE_MEDIA), true)
                .setHandleAudioBecomingNoisy(true)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build();
        muted = false;
        player.addListener(new Watcher());
        player.addAnalyticsListener(new AnalyticsListener() {
            @Override
            public void onAudioInputFormatChanged(EventTime time, Format heard, DecoderReuseEvaluation reuse) {
                format = heard;
            }
        });
        options.registerOnSharedPreferenceChangeListener(optionsChanged);
        useOptions(LEVEL);
        useOptions(TIME_SHIFT);
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(networks);
        tellShift();
        useOptions(SOUND);
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, Screen.class), PendingIntent.FLAG_IMMUTABLE);
        pictures = new Pictures(this);
        library = new Library(this);
        registerReceiver(carWatch, new IntentFilter("androidx.car.app.connection.action.CAR_CONNECTION_UPDATED"), Context.RECEIVER_EXPORTED);
        registerReceiver(charger, new IntentFilter(Intent.ACTION_POWER_CONNECTED));
        askCar();
        session = new MediaLibrarySession.Builder(this, new LivePlayer(player), new Callback()).setBitmapLoader(new CacheBitmapLoader(pictures)).setSessionActivity(open).build();
        look = new DefaultMediaNotificationProvider.Builder(this).build();
        look.setSmallIcon(Icons.sign(this));
        setMediaNotificationProvider(look);
    }

    /** Another icon of the app was chosen. */
    static void newSign() {
        new Handler(Looper.getMainLooper()).post(() -> { // the page asks on a thread of its own
            if (running != null) {
                running.look.setSmallIcon(Icons.sign(running));
                Now now = now();
                if (now != null) {
                    running.onUpdateNotification(running.session, now.playing()); // what plays stays in the foreground
                }
            }
        });
    }

    // Started by "play" of a car or headphones with the app closed: the last station or record plays again.
    // Media3 has a way of its own for it (onPlaybackResumption below), but right after the start its command got lost.
    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        if (intent != null && intent.getBooleanExtra(MediaNotification.NOTIFICATION_DISMISSED_EVENT_KEY, false)) {
            int answer = super.onStartCommand(intent, flags, id); // it only hides the notification and would play on
            session.getPlayer().stop();
            return answer;
        }
        if (intent != null && intent.getAction() == null && player.getMediaItemCount() == 0) {
            // Media3 started the service for its notification just as Android was ending it: a new, empty one came. It keeps the promise and goes.
            promise();
            promised();
            stopSelf(id);
            return START_NOT_STICKY;
        }
        if (intent != null && (PLAY_THIS.equals(intent.getAction()) || PLAY_FAVORITE.equals(intent.getAction()))) {
            promise();
            try {
                String json = String.valueOf(intent.getStringExtra("items"));
                int index = 0;
                if (PLAY_THIS.equals(intent.getAction()) && !Pictures.signature(this, json).equals(intent.getStringExtra(SIGN))) {
                    return START_NOT_STICKY;
                }
                if (PLAY_FAVORITE.equals(intent.getAction())) {
                    Library.Picked picked = library.favorite(intent.getStringExtra("id"));
                    if (picked == null) {
                        onUpdateNotification(session, true);
                        Widget.show(this);
                        return START_NOT_STICKY;
                    }
                    json = picked.items().toString();
                    index = picked.index();
                }
                List<MediaItem> items = items(this, json);
                addSession(session);
                if (muted) {
                    mute(false);
                }
                session.getPlayer().setMediaItems(items, index, C.TIME_UNSET);
                asAlarm(intent.getBooleanExtra(AS_ALARM, false));
                session.getPlayer().prepare();
                session.getPlayer().play();
                remember(this, json, index);
            } catch (JSONException exc) {
                Log.w("Tuneport", "this", exc);
            }
            return START_NOT_STICKY;
        }
        boolean asked = intent != null && PLAY_LAST.equals(intent.getAction());
        int step = asked ? intent.getIntExtra("step", 0) : 0;
        if (asked || intent != null && Intent.ACTION_MEDIA_BUTTON.equals(intent.getAction())) {
            promise();
        }
        if (asked && player.getMediaItemCount() > 0) {
            addSession(session);
            press(STEP, step);
            if (player.getPlaybackState() == Player.STATE_IDLE) {
                session.getPlayer().prepare(); // after a failure
            }
            session.getPlayer().play();
            return START_NOT_STICKY;
        }
        if (intent != null && (asked || Intent.ACTION_MEDIA_BUTTON.equals(intent.getAction())) && player.getMediaItemCount() == 0) {
            SharedPreferences last = getSharedPreferences("last", MODE_PRIVATE);
            try {
                List<MediaItem> items = items(this, last.getString("items", "[]"));
                if (!items.isEmpty()) {
                    addSession(session);
                    int index = Math.floorMod(Math.min(last.getInt("index", 0), items.size() - 1) + step, items.size());
                    session.getPlayer().setMediaItems(items, index, startOf(items.get(index)));
                    session.getPlayer().prepare();
                    session.getPlayer().play();
                    return START_NOT_STICKY;
                }
            } catch (JSONException exc) {
                Log.w("Tuneport", "last", exc);
            }
        }
        return super.onStartCommand(intent, flags, id);
    }

    // Night has come, or gone.
    @Override
    public void onConfigurationChanged(android.content.res.Configuration changed) {
        super.onConfigurationChanged(changed);
        Widget.show(this);
    }

    @Override
    public MediaLibrarySession onGetSession(MediaSession.ControllerInfo controller) {
        return session;
    }

    // Decided at each connection, so it follows the network: away from Wi-Fi the light address goes first.
    private DataSpec choose(DataSpec asked) {
        String lighter = light.get(asked.uri.toString());
        boolean save = lighter != null && tries == 0 && options.getBoolean(SAVE_DATA, false) && getSystemService(ConnectivityManager.class).isActiveNetworkMetered();
        return save ? asked.withUri(Uri.parse(lighter)) : asked;
    }

    // Smoothly, a step nearer each time; pressed again on the way it turns back from where it is.
    private void fade() {
        handler.removeCallbacks(fade);
        float step = (float) FADE_STEP / FADE;
        float volume = player.getVolume() + (muted ? -step : step);
        player.setVolume(Math.max(0, Math.min(1, volume)));
        if (volume > 0 && volume < 1) {
            handler.postDelayed(fade, FADE_STEP);
        }
    }

    // Who starts a service this way must see its notification, or Android ends the app, also when the service is stopped before it.
    // So a plain one comes at once; the one of the player takes its place, and without playing it goes away.
    private void promise() {
        if (getForegroundServiceType() != 0) {
            return; // the notification of the player is there
        }
        try {
            getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("start", "Start", NotificationManager.IMPORTANCE_MIN));
            startForeground(PROMISE, new Notification.Builder(this, "start").setSmallIcon(Icons.sign(this)).setContentTitle("Tuneport").build());
            handler.removeCallbacks(promised);
            handler.postDelayed(promised, 3000);
        } catch (IllegalStateException exc) {
            Log.w("Tuneport", "promise", exc); // a button with the app in the background: nobody waits for a notification then
        }
    }

    private void promised() {
        for (StatusBarNotification note : getSystemService(NotificationManager.class).getActiveNotifications()) {
            if (note.getId() == PROMISE) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            }
        }
    }

    // Media3 starts the service anew for each change of its notification. Just after "stop" that would leave
    // an empty service that nobody shows a notification for, and Android ends the app for it half a minute later.
    @Override
    public ComponentName startForegroundService(Intent service) {
        return ending ? null : super.startForegroundService(service);
    }

    static void halt() {
        if (running != null) {
            running.session.getPlayer().stop();
        }
    }

    /** What the widget shows: the item, does it play, and does it wait for the sound. */
    record Now(MediaItem item, boolean playing, boolean waiting) {
    }

    static Now now() {
        Player player = running == null ? null : running.player;
        if (player == null || player.getCurrentMediaItem() == null) {
            return null;
        }
        int state = player.getPlaybackState();
        boolean playing = player.getPlayWhenReady() && (retrying || state == Player.STATE_BUFFERING || state == Player.STATE_READY);
        return new Now(player.getCurrentMediaItem(), playing, playing && state != Player.STATE_READY);
    }

    /** The key over the maps: a pause, or the sound again. */
    static void press() {
        if (running != null) {
            Util.handlePlayPauseButtonAction(running.session.getPlayer());
        }
    }

    static void press(String key, int step) {
        if (running == null) {
            return;
        }
        Player player = running.session.getPlayer();
        if (key.equals(REST)) {
            player.pause();
        } else if (step > 0) {
            player.seekToNextMediaItem();
        } else if (step < 0) {
            player.seekToPreviousMediaItem();
        }
    }

    private static AudioAttributes sound(int usage) {
        return new AudioAttributes.Builder().setUsage(usage).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build();
    }

    // The alarm clock plays as alarms do: with their volume, and in spite of the silent mode. The player asks others for silence only for music, so here it is done by hand.
    private void asAlarm(boolean on) {
        if (on == (alarmFocus != null)) {
            return;
        }
        AudioManager audio = getSystemService(AudioManager.class);
        if (on) {
            alarmFocus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                    .setAudioAttributes(new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_ALARM).setContentType(android.media.AudioAttributes.CONTENT_TYPE_MUSIC).build()).build();
            player.setAudioAttributes(sound(C.USAGE_ALARM), false);
            audio.requestAudioFocus(alarmFocus);
            handler.removeCallbacks(fade);
            player.setVolume(0);
            risen = 0;
        } else {
            stopRising();
            player.setVolume(muted ? 0 : 1);
            audio.abandonAudioFocusRequest(alarmFocus);
            alarmFocus = null;
            player.setAudioAttributes(sound(C.USAGE_MEDIA), true);
            Alarms.restore(this);
        }
    }

    // Nobody is to be frightened out of sleep. By squares, as an ear hears it even.
    private void rise() {
        handler.removeCallbacks(rise);
        float part = Math.min(1, (SystemClock.elapsedRealtime() - risen) / (float) RISE);
        player.setVolume(Math.max(.02f, part * part));
        if (part < 1) {
            handler.postDelayed(rise, 100);
        } else {
            risen = -1;
        }
    }

    private void stopRising() {
        handler.removeCallbacks(rise);
        risen = -1;
    }

    private void mute(boolean on) {
        stopRising();
        muted = on;
        fade();
    }

    private void useOptions(String key) {
        if (LEVEL.equals(key)) {
            leveler.turn(options.getBoolean(LEVEL, false));
        } else if (SOUND.equals(key)) {
            float[] bands = new float[Equalizer.BANDS];
            String[] told = options.getString(SOUND, "").split(",");
            for (int band = 0; band < bands.length && told.length == bands.length; band++) {
                bands[band] = Math.max(-12, Math.min(12, Integer.parseInt(told[band])));
            }
            equalizer.set(bands);
        } else if (RECORDING.equals(key)) {
            showButtons();
        } else if (TIME_SHIFT.equals(key)) {
            timeShift.on = options.getBoolean(TIME_SHIFT, false); // from the next connection
            if (!timeShift.on) {
                timeShift.stop();
            }
        } else if (SHUFFLE.equals(key)) {
            mix();
            useModes();
        } else if (REPEAT.equals(key)) {
            useModes();
        }
    }

    // ---- a station turned back ----

    private double bytesPerMs(TimeShift.Recording recording) {
        return recording.bytesPerSecond / 1000.0;
    }

    // From the sound heard now to the newest byte: what waits in the memory and what the player has already taken.
    private long lag(TimeShift.Recording recording) {
        return (long) ((recording.written() - recording.read()) / bytesPerMs(recording)) + Math.max(0, player.getTotalBufferedDuration());
    }

    private void tellShift() {
        handler.removeCallbacks(shiftTeller);
        handler.postDelayed(shiftTeller, 500);
        // Stopped for longer than is remembered: the memory is freed, and it will start again from the live sound.
        if (!player.getPlayWhenReady() && SystemClock.elapsedRealtime() - pausedAt > TimeShift.KEPT) {
            timeShift.stop();
        }
        if (recorder != null && (recorder.failed() || (timeShift.kind != null && !timeShift.kind.equals(recorded)) || recordedFor > LONGEST
                || (!player.getPlayWhenReady() && (!timeShift.on || timeShift.current() == null)))) {
            endRecording();
        }
        if (recorder != null && timeShift.kind != null) {
            unheard = unheard();
            recordedFor = Math.max(0, recorder.size() - unheard) * 1000 / timeShift.bytesPerSecond();
        }
        showButtons();
        recordable = timeShift.kind != null && player.isPlaying() && isRadio(player.getCurrentMediaItem());
        TimeShift.Recording recording = timeShift.current();
        if (recording == null || !isRadio(player.getCurrentMediaItem())) {
            shifted = null;
            stocked = 0;
            pace(1);
            return;
        }
        long lag = lag(recording);
        stocked = (int) Math.max(0, Math.min(100, lag * 100 / (STOCKED - 3000)));
        boolean less = lag < (player.getPlaybackParameters().speed < 1 ? STOCKED : STOCKED - 3000);
        pace(options.getBoolean(STOCK, false) && less ? SLOWER : 1);
        recording.left = lag;
        if (recording.spares.isEmpty() && urls(player.getCurrentMediaItem()).contains(String.valueOf(recording.asked()))) {
            recording.spares = urls(player.getCurrentMediaItem());
        }
        if (!timeShift.on) {
            shifted = null;
            return;
        }
        // Some stations send a stock of sound at the start: that is their usual delay, not turning back.
        // Later it may grow too, when a station sends more at once or a hole in the network was joined.
        recording.turned |= !player.getPlayWhenReady();
        if (!recording.turned || (player.isPlaying() && System.nanoTime() - recording.since < 8_000_000_000L)) {
            recording.base = Math.max(recording.base, lag);
        }
        if (recording.base >= 0) {
            long behind = lag - recording.base;
            long back = (long) ((recording.written() - recording.oldest()) / bytesPerMs(recording)) - recording.base - 1000;
            shifted = new long[] {behind < LIVE || !recording.turned ? 0 : behind, Math.max(behind, back)};
        }
    }

    private void pace(float speed) {
        if (player.getPlaybackParameters().speed != speed) {
            player.setPlaybackParameters(new PlaybackParameters(speed));
        }
    }

    static void shift(long behind) {
        if (running != null) {
            running.shiftTo(behind);
        }
    }

    private void shiftTo(long behind) {
        TimeShift.Recording recording = timeShift.current();
        if (recording == null || recording.base < 0) {
            return;
        }
        recording.turned = behind >= LIVE;
        if (behind < LIVE && recording.ended()) {
            timeShift.stop(); // a new connection is the only live sound
        } else {
            long place = recording.written() - (long) ((recording.base + Math.max(0, behind)) * bytesPerMs(recording));
            timeShift.startFrom(Math.max(recording.oldest(), place));
        }
        forget();
        player.stop();
        player.seekToDefaultPosition();
        player.prepare();
        session.getPlayer().play();
    }

    // ---- the car and the notification ----

    static void libraryChanged() {
        if (running != null) {
            running.session.notifyChildrenChanged(Library.ROOT, Integer.MAX_VALUE, null);
        }
    }

    // Android Auto tells this to every app; the answer 2 is a phone showing itself on the car's screen.
    private void askCar() {
        reader.execute(() -> {
            boolean now = false;
            try (Cursor answer = getContentResolver().query(Uri.parse("content://androidx.car.app.connection"), new String[]{"CarConnectionState"}, null, null, null)) {
                now = answer != null && answer.moveToFirst() && answer.getInt(0) == 2;
            } catch (RuntimeException exc) {
                Log.i("Tuneport", "no Android Auto", exc);
            }
            boolean there = now;
            handler.post(() -> {
                Pictures.inCar = there;
                dress();
            });
        });
    }

    private Uri stationArt(MediaItem item) {
        String logo = item.mediaMetadata.extras.getString(LOGO, "");
        return Pictures.inCar ? Pictures.calm(this, Uri.parse(logo)) : logo.isEmpty() ? null : Uri.parse(logo);
    }

    private void dress() {
        MediaItem item = player.getCurrentMediaItem();
        if (!isRadio(item) || Pictures.is(item.mediaMetadata.artworkUri, "song")) {
            return;
        }
        Uri art = stationArt(item);
        if (!Objects.equals(art, item.mediaMetadata.artworkUri)) {
            player.replaceMediaItem(player.getCurrentMediaItemIndex(), item.buildUpon().setMediaMetadata(item.mediaMetadata.buildUpon().setArtworkUri(art).build()).build());
        }
    }

    // Next to play, next and previous, which are always there.
    private void showButtons() {
        boolean radio = isRadio(player.getCurrentMediaItem()) && timeShift.kind != null;
        boolean tape = radio && (recorder != null || options.getBoolean(RECORDING, true));
        String wanted = radio + " " + tape + " " + (shifted != null) + " " + (recorder != null);
        if (wanted.equals(buttons) || session == null) {
            return;
        }
        buttons = wanted;
        List<CommandButton> all = new ArrayList<>();
        if (radio && shifted != null) {
            all.add(new CommandButton.Builder(CommandButton.ICON_SKIP_BACK_30).setSessionCommand(BACK).setDisplayName(Words.of(this, "Cofnij o 30 sekund", "Back 30 seconds")).setSlots(CommandButton.SLOT_BACK_SECONDARY, CommandButton.SLOT_OVERFLOW).build());
        }
        if (tape) {
            all.add(new CommandButton.Builder(CommandButton.ICON_UNDEFINED).setCustomIconResId(recorder == null ? R.drawable.tape : R.drawable.tape_stop).setSessionCommand(TAPE)
                    .setDisplayName(recorder == null ? Words.of(this, "Nagrywaj", "Record") : Words.of(this, "Zakończ nagrywanie", "Stop recording")).setSlots(CommandButton.SLOT_FORWARD_SECONDARY, CommandButton.SLOT_OVERFLOW).build());
        }
        session.setMediaButtonPreferences(all);
    }

    static DefaultHttpDataSource.Factory http() {
        return new DefaultHttpDataSource.Factory().setAllowCrossProtocolRedirects(true).setUserAgent("Tuneport/1.0").setConnectTimeoutMs(8000).setReadTimeoutMs(10000);
    }

    // ---- recording ----

    static void record(boolean on) {
        if (running == null) {
            return;
        }
        if (on) {
            running.startRecording();
        } else {
            running.endRecording();
        }
    }

    // A station that is remembered is recorded from the start of the song heard now, others from now.
    private void startRecording() {
        MediaItem item = player.getCurrentMediaItem();
        if (recorder != null || timeShift.kind == null || !isRadio(item)) {
            return;
        }
        String station = String.valueOf(item.mediaMetadata.station);
        String song = String.valueOf(item.mediaMetadata.title);
        boolean named = Songs.isSong(song, station);
        TimeShift.Recording memory = timeShift.current();
        unheard = unheard();
        long before = 0; // bytes heard already
        if (memory != null && named) {
            long heard = memory.written() - unheard;
            before = Math.max(0, heard - memory.songStart(heard));
        }
        recorded = timeShift.kind;
        recorder = new Recorder(getContentResolver(), station, recorded, before * 1000 / timeShift.bytesPerSecond(), null);
        if (named) {
            recorder.song(song);
        }
        recordedFor = before * 1000 / timeShift.bytesPerSecond();
        timeShift.record(recorder, unheard + before);
    }

    // Bytes that came from the station and were not played yet.
    private long unheard() {
        TimeShift.Recording memory = timeShift.current();
        long stock = Math.max(0, player.getTotalBufferedDuration()) * timeShift.bytesPerSecond() / 1000;
        return memory == null ? stock : Math.min(memory.written() - memory.oldest(), memory.written() - memory.read() + stock);
    }

    private void endRecording() {
        if (recorder == null) {
            return;
        }
        timeShift.record(null, 0);
        // It ends at what was heard. Counted a moment ago: at a change of the station the player has already forgotten its stock.
        recorder.finish(unheard, (kept) -> {
            recordingKept = kept;
            recordings++;
        });
        recorder = null;
        recordedFor = -1;
    }

    // Stations go round in their order; the choice of the user is for music.
    private void useModes() {
        boolean radio = isRadio(player.getCurrentMediaItem());
        player.setShuffleModeEnabled(!radio && options.getBoolean(SHUFFLE, false));
        player.setRepeatMode(radio ? Player.REPEAT_MODE_ALL : options.getInt(REPEAT, Player.REPEAT_MODE_OFF));
    }

    // The current song goes first in the mixed order: otherwise those that fell before it would not be played.
    private void mix() {
        List<Integer> order = new ArrayList<>();
        for (int place = 0; place < player.getMediaItemCount(); place++) {
            order.add(place);
        }
        if (order.isEmpty()) {
            return;
        }
        Collections.shuffle(order);
        order.remove((Integer) player.getCurrentMediaItemIndex());
        order.add(0, player.getCurrentMediaItemIndex());
        player.setShuffleOrder(new ShuffleOrder.DefaultShuffleOrder(order.stream().mapToInt(Integer::intValue).toArray(), System.nanoTime()));
    }

    // ---- where a record was stopped ----

    private static String folderOf(MediaItem item) {
        Uri art = item == null ? null : item.mediaMetadata.artworkUri;
        return Pictures.is(art, "cover") ? art.getQueryParameter("folder") : null;
    }

    /** {id, position} of the song in which the record was stopped, or "". */
    static String place(Context context, String folder) {
        return context.getSharedPreferences("places", MODE_PRIVATE).getString(folder, "");
    }

    private void keepPlace() {
        handler.removeCallbacks(placeKeeper);
        MediaItem item = player.getCurrentMediaItem();
        String folder = folderOf(item);
        // Only a record played as a whole, not songs from here and there found with the search.
        if (folder == null || !folder.equals(folderOf(player.getMediaItemAt(0))) || !folder.equals(folderOf(player.getMediaItemAt(player.getMediaItemCount() - 1)))) {
            return;
        }
        SharedPreferences.Editor places = getSharedPreferences("places", MODE_PRIVATE).edit();
        if (player.getPlaybackState() == Player.STATE_ENDED) {
            places.remove(folder).apply();
            return;
        }
        try {
            places.putString(folder, new JSONObject().put("id", item.mediaId).put("position", player.getCurrentPosition()).toString()).apply();
        } catch (JSONException exc) {
            Log.w("Tuneport", "place", exc);
        }
        if (player.isPlaying()) {
            handler.postDelayed(placeKeeper, PLACE_EVERY);
        }
    }

    // ---- songs on the radio ----

    private void newSong(MediaItem item, String song) {
        String station = String.valueOf(item.mediaMetadata.station);
        if (!Songs.isSong(song, station)) {
            return;
        }
        if (recorder != null) {
            recorder.song(song);
        }
        // A station turned back tells the same songs again.
        long[] turned = shifted;
        if (turned == null || turned[0] == 0) {
            Songs.heard(this, song, station);
        }
        if (!options.getBoolean(SONG_COVERS, true)) {
            return;
        }
        worker.execute(() -> {
            String cover;
            try {
                cover = Songs.cover(song);
            } catch (Exception exc) {
                Log.w("Tuneport", "song", exc);
                return;
            }
            handler.post(() -> {
                if (cover != null) {
                    showCover(item.mediaId, song, cover);
                } else {
                    dropCover(item.mediaId, song);
                }
            });
        });
    }

    private void showCover(String station, String song, String cover) {
        MediaItem now = player.getCurrentMediaItem();
        if (!tells(now, station, song)) {
            return; // meanwhile something else plays
        }
        long left = Songs.left(this, station, song);
        if (left == 0) {
            dropStuck(station, song);
            return;
        }
        handler.postDelayed(() -> {
            if (tells(player.getCurrentMediaItem(), station, song) && Songs.left(this, station, song) == 0) {
                dropStuck(station, song);
            }
        }, left + 1000);
        covered = song;
        MediaMetadata about = now.mediaMetadata.buildUpon().setArtworkUri(Pictures.song(this, cover, Uri.parse(now.mediaMetadata.extras.getString(LOGO, "")))).build();
        player.replaceMediaItem(player.getCurrentMediaItemIndex(), now.buildUpon().setMediaMetadata(about).build());
    }

    private static boolean tells(MediaItem now, String station, String title) {
        return now != null && now.mediaId.equals(station) && title.contentEquals(String.valueOf(now.mediaMetadata.title));
    }

    // The same song for so long: the station forgot to tell the next ones. Its own name and logo are true, at least.
    private void dropStuck(String station, String song) {
        MediaItem now = player.getCurrentMediaItem();
        if (tells(now, station, song)) {
            Songs.stuck(this, station, song);
            MediaMetadata about = now.mediaMetadata.buildUpon().setTitle(now.mediaMetadata.station).setArtist(null).setArtworkUri(stationArt(now)).build();
            player.replaceMediaItem(player.getCurrentMediaItemIndex(), now.buildUpon().setMediaMetadata(about).build());
        }
    }

    // The cover of the song before goes, when what is told now has none of its own.
    private void dropCover(String station, String title) {
        MediaItem now = player.getCurrentMediaItem();
        if (tells(now, station, title) && !title.equals(covered) && Pictures.is(now.mediaMetadata.artworkUri, "song")) {
            MediaMetadata about = now.mediaMetadata.buildUpon().setArtworkUri(stationArt(now)).build();
            player.replaceMediaItem(player.getCurrentMediaItemIndex(), now.buildUpon().setMediaMetadata(about).build());
        }
    }

    private void learnLight(List<MediaItem> items) {
        light.clear();
        for (MediaItem item : items) {
            String address = item.mediaMetadata.extras == null ? "" : item.mediaMetadata.extras.getString(LIGHT, "");
            if (!address.isEmpty()) {
                light.put(urls(item).get(0), address);
            }
        }
    }

    // Taken off the list of open apps: that is the end of playing.
    @Override
    public void onTaskRemoved(Intent root) {
        keepPlace();
        ending = true;
        pauseAllPlayersAndStopSelf();
    }

    @Override
    public void onDestroy() {
        keepPlace();
        Recorder last = recorder;
        endRecording();
        if (last != null) {
            last.await();
        }
        recordable = false;
        stocked = 0;
        options.unregisterOnSharedPreferenceChangeListener(optionsChanged);
        unregisterReceiver(carWatch);
        unregisterReceiver(charger);
        format = null;
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(networks);
        worker.shutdownNow();
        reader.shutdownNow();
        handler.removeCallbacksAndMessages(null);
        retrying = false;
        session.release();
        player.release();
        timeShift.stop();
        shifted = null;
        running = null;
        WayBack.hide();
        Widget.show(this);
        pictures.close();
        super.onDestroy();
    }

    static boolean isRadio(MediaItem item) {
        return item != null && item.mediaMetadata.extras != null && item.mediaMetadata.extras.getBoolean(RADIO);
    }

    private static List<String> urls(MediaItem item) {
        List<String> found = item.mediaMetadata.extras == null ? null : item.mediaMetadata.extras.getStringArrayList(URLS);
        return found == null ? List.of() : found;
    }

    /** A paused station comes back live, not from the place where it was paused, and "previous" never means "from the start". */
    private class LivePlayer extends ForwardingPlayer {
        LivePlayer(Player player) {
            super(player);
        }

        @Override
        public void setVolume(float volume) {
            mute(volume == 0);
        }

        @Override
        public void play() {
            ending = false;
            // A station that is remembered goes on from where it was stopped.
            boolean waits = timeShift.on && timeShift.current() != null && getPlaybackState() == Player.STATE_READY && SystemClock.elapsedRealtime() - pausedAt < TimeShift.KEPT;
            if (paused && !waits && isRadio(getCurrentMediaItem())) {
                endRecording();
                timeShift.stop();
                super.stop();
                super.seekToDefaultPosition();
                super.prepare();
            }
            // Who starts it wants to hear it.
            if (muted && !getPlayWhenReady()) {
                mute(false);
            }
            paused = false;
            super.play();
        }

        // The notification swiped away, the card of the player dismissed, or "stop" of a car: that is the end of playing.
        @Override
        public void stop() {
            keepPlace();
            endRecording();
            pause();
            timeShift.stop();
            super.stop();
            ending = true;
            WayBack.hide(); // the open app may keep the service alive
            stopSelf();
        }

        @Override
        public void pause() {
            super.pause();
            asAlarm(false);
        }

        @Override
        public void setPlayWhenReady(boolean on) {
            if (on) {
                play();
            } else {
                pause();
            }
        }

        @Override
        public void setMediaItem(MediaItem item, long position) {
            setMediaItems(List.of(item), 0, position);
        }

        @Override
        public void setMediaItems(List<MediaItem> items, int index, long position) {
            paused = false;
            asAlarm(false);
            endRecording();
            timeShift.stop();
            if (muted) {
                mute(false);
            }
            keepPlace();
            learnLight(items);
            super.setMediaItems(items, index, position);
            mix();
            useModes();
        }

        @Override
        public void seekToPrevious() {
            if (isRadio(getCurrentMediaItem())) {
                super.seekToPreviousMediaItem();
            } else {
                super.seekToPrevious();
            }
            wake();
        }

        @Override
        public void seekToPreviousMediaItem() {
            super.seekToPreviousMediaItem();
            wake();
        }

        @Override
        public void seekToNext() {
            super.seekToNextMediaItem();
            wake();
        }

        @Override
        public void seekToNextMediaItem() {
            super.seekToNextMediaItem();
            wake();
        }

        // After a failure the player is idle and changing the station alone would stay silent.
        private void wake() {
            if (getPlaybackState() == Player.STATE_IDLE && getPlayWhenReady()) {
                super.prepare();
            }
        }
    }

    private class Callback implements MediaLibrarySession.Callback {
        @Override
        public MediaSession.ConnectionResult onConnect(MediaSession session, MediaSession.ControllerInfo controller) {
            // The system asks this way whether to keep a card of a player that was closed. Closed means closed.
            if (controller.getConnectionHints().getBoolean(android.service.media.MediaBrowserService.BrowserRoot.EXTRA_RECENT)) {
                return MediaSession.ConnectionResult.reject();
            }
            return new MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                    .setAvailableSessionCommands(MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS.buildUpon().add(BACK).add(TAPE).build()).build();
        }

        @Override
        public ListenableFuture<SessionResult> onCustomCommand(MediaSession session, MediaSession.ControllerInfo controller, SessionCommand command, Bundle about) {
            long[] turned = shifted;
            if (command.equals(BACK) && turned != null) {
                shiftTo(Math.min(turned[1], turned[0] + JUMP));
            } else if (command.equals(TAPE)) {
                record(recorder == null);
            }
            tellShift();
            return Futures.immediateFuture(new SessionResult(SessionResult.RESULT_SUCCESS));
        }

        @Override
        public ListenableFuture<LibraryResult<MediaItem>> onGetLibraryRoot(MediaLibrarySession session, MediaSession.ControllerInfo browser, LibraryParams params) {
            return Futures.immediateFuture(LibraryResult.ofItem(library.root(), params));
        }

        @Override
        public ListenableFuture<LibraryResult<MediaItem>> onGetItem(MediaLibrarySession session, MediaSession.ControllerInfo browser, String id) {
            return Futures.submit(() -> {
                MediaItem found = library.item(id);
                return found == null ? LibraryResult.ofError(LibraryResult.RESULT_ERROR_BAD_VALUE) : LibraryResult.ofItem(found, null);
            }, reader);
        }

        @Override
        public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetChildren(MediaLibrarySession session, MediaSession.ControllerInfo browser, String parent, int page, int size, LibraryParams params) {
            return Futures.submit(() -> LibraryResult.ofItemList(cut(library.children(parent), page, size), params), reader);
        }

        @Override
        public ListenableFuture<LibraryResult<Void>> onSearch(MediaLibrarySession session, MediaSession.ControllerInfo browser, String query, LibraryParams params) {
            return Futures.submit(() -> {
                int count = library.search(query).size();
                handler.post(() -> session.notifySearchResultChanged(browser, query, count, params));
                return LibraryResult.ofVoid();
            }, reader);
        }

        @Override
        public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetSearchResult(MediaLibrarySession session, MediaSession.ControllerInfo browser, String query, int page, int size, LibraryParams params) {
            return Futures.submit(() -> LibraryResult.ofItemList(cut(library.search(query), page, size), params), reader);
        }

        private List<MediaItem> cut(List<MediaItem> all, int page, int size) {
            long from = Math.min(all.size(), (long) page * size);
            return all.subList((int) from, (int) Math.min(all.size(), from + size));
        }

        // One item from the car, or words said to the assistant, become a whole list to play.
        @Override
        public ListenableFuture<MediaSession.MediaItemsWithStartPosition> onSetMediaItems(MediaSession session, MediaSession.ControllerInfo controller, List<MediaItem> items, int index, long position) {
            MediaItem asked = items.size() == 1 ? items.get(0) : null;
            String words = asked == null ? null : asked.requestMetadata.searchQuery;
            if (asked == null || (words == null && !Library.isOurs(asked.mediaId))) {
                return MediaLibrarySession.Callback.super.onSetMediaItems(session, controller, items, index, position);
            }
            if (words != null && words.isBlank()) {
                return onPlaybackResumption(session, controller); // just "play something"
            }
            return Futures.submit(() -> {
                Library.Picked picked = words == null ? library.pick(asked.mediaId) : library.asked(words);
                if (picked == null) {
                    throw new UnsupportedOperationException("nothing found");
                }
                String json = picked.items().toString();
                remember(PlayerService.this, json, picked.index());
                List<MediaItem> ready = items(PlayerService.this, json);
                return new MediaSession.MediaItemsWithStartPosition(ready, picked.index(), words == null ? C.TIME_UNSET : startOf(ready.get(picked.index())));
            }, reader);
        }

        // Addresses do not travel with items sent by a controller, so they are put back from the extras.
        @Override
        public ListenableFuture<List<MediaItem>> onAddMediaItems(MediaSession session, MediaSession.ControllerInfo controller, List<MediaItem> items) {
            List<MediaItem> ready = new ArrayList<>();
            if (controller.getUid() != android.os.Process.myUid()) {
                return Futures.immediateFuture(ready); // others choose from the library, and give no addresses of their own
            }
            for (MediaItem item : items) {
                List<String> urls = urls(item);
                if (!urls.isEmpty()) {
                    ready.add(item.buildUpon().setUri(urls.get(0)).build());
                }
            }
            return Futures.immediateFuture(ready);
        }

        @Override
        public ListenableFuture<MediaSession.MediaItemsWithStartPosition> onPlaybackResumption(MediaSession session, MediaSession.ControllerInfo controller) {
            SharedPreferences last = getSharedPreferences("last", MODE_PRIVATE);
            try {
                List<MediaItem> items = items(PlayerService.this, last.getString("items", "[]"));
                if (!items.isEmpty()) {
                    int index = Math.min(last.getInt("index", 0), items.size() - 1);
                    return Futures.immediateFuture(new MediaSession.MediaItemsWithStartPosition(items, index, startOf(items.get(index))));
                }
            } catch (JSONException exc) {
                Log.w("Tuneport", "last", exc);
            }
            return Futures.immediateFailedFuture(new UnsupportedOperationException());
        }
    }

    private long startOf(MediaItem item) {
        String folder = folderOf(item);
        try {
            JSONObject place = new JSONObject(folder == null ? "{}" : place(this, folder));
            return place.optString("id").equals(item.mediaId) ? place.getLong("position") : C.TIME_UNSET;
        } catch (JSONException exc) {
            return C.TIME_UNSET; // never played
        }
    }

    private void tryAgain() {
        MediaItem item = player.getCurrentMediaItem();
        if (item == null || !player.getPlayWhenReady()) {
            retrying = false;
            return;
        }
        List<String> urls = urls(item);
        String url = urls.get(tries % urls.size());
        player.replaceMediaItem(player.getCurrentMediaItemIndex(), item.buildUpon().setUri(url).build());
        player.seekToDefaultPosition();
        player.prepare();
        retrying = false; // only now: until here the changed address must not count as a new station
    }

    private void forget() {
        handler.removeCallbacks(retry);
        retrying = false;
        tries = 0;
    }

    private class Watcher implements Player.Listener {
        private final Runnable settled = () -> tries = 0;

        @Override
        public void onEvents(Player changed, Player.Events events) {
            if (events.containsAny(Player.EVENT_MEDIA_METADATA_CHANGED, Player.EVENT_PLAYBACK_STATE_CHANGED, Player.EVENT_PLAY_WHEN_READY_CHANGED, Player.EVENT_MEDIA_ITEM_TRANSITION)) {
                Widget.show(PlayerService.this);
                WayBack.tell();
            }
        }

        @Override
        public void onPlayerError(PlaybackException error) {
            handler.removeCallbacks(settled);
            MediaItem item = player.getCurrentMediaItem();
            int addresses = item == null ? 0 : urls(item).size();
            if (!isRadio(item) || addresses == 0 || !player.getPlayWhenReady() || tries >= addresses + RETRIES) {
                retrying = false;
                tries = 0;
                return;
            }
            tries++;
            retrying = true;
            handler.removeCallbacks(retry);
            handler.postDelayed(retry, tries < addresses ? 0 : PAUSE);
        }

        @Override
        public void onIsPlayingChanged(boolean playing) {
            spectrum.playing(playing);
            if (playing) {
                Alarms.heard(PlayerService.this);
                if (risen == 0) {
                    risen = SystemClock.elapsedRealtime();
                    rise();
                }
            }
            // An address is good only after a while: some play a second and break.
            handler.removeCallbacks(settled);
            if (playing) {
                handler.postDelayed(settled, 15000);
            }
            keepPlace();
        }

        @Override
        public void onPlayWhenReadyChanged(boolean on, int reason) {
            if (!on) {
                paused = true;
                pausedAt = SystemClock.elapsedRealtime();
                forget();
            }
        }

        @Override
        public void onPlaybackStateChanged(int state) {
            if (state == Player.STATE_ENDED) {
                keepPlace();
            }
        }

        @Override
        public void onMediaItemTransition(MediaItem item, int reason) {
            if (isRadio(item) && (reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT || reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO)) {
                // The station closed the connection: the same one is opened again, though not in a mad loop.
                reopened = SystemClock.elapsedRealtime() - started < 5000 ? reopened + 1 : 0;
                started = SystemClock.elapsedRealtime();
                if (reopened > 5) {
                    reopened = 0;
                    player.pause();
                }
                if (player.getCurrentMediaItemIndex() != current) {
                    player.seekToDefaultPosition(current);
                }
                return;
            }
            if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK || !isRadio(item)) {
                endRecording();
                timeShift.stop();
            }
            current = player.getCurrentMediaItemIndex();
            getSharedPreferences("last", MODE_PRIVATE).edit().putInt("index", current).apply();
            if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK || (reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED && !retrying)) {
                forget();
            }
            started = SystemClock.elapsedRealtime();
            leveler.next(isRadio(item));
            useModes();
            dress();
        }

        // The song told by the station goes to the notification, with the station under it.
        @Override
        public void onMetadata(Metadata metadata) {
            MediaItem item = player.getCurrentMediaItem();
            for (int place = 0; place < metadata.length(); place++) {
                if (metadata.get(place) instanceof IcyInfo && isRadio(item)) {
                    String song = Songs.clean(songOf((IcyInfo) metadata.get(place)), String.valueOf(item.mediaMetadata.station));
                    CharSequence station = item.mediaMetadata.station;
                    MediaMetadata.Builder changed = item.mediaMetadata.buildUpon();
                    boolean named = song.isEmpty() || song.equalsIgnoreCase(String.valueOf(station)) || Songs.isStuck(PlayerService.this, item.mediaId, song);
                    if (!named && song.contentEquals(String.valueOf(item.mediaMetadata.title))) {
                        continue; // told again
                    }
                    String title = named ? String.valueOf(station) : song;
                    changed.setTitle(title).setArtist(named ? null : station);
                    // The cover stays until the next one is found, or the whole background of a car would blink at each song.
                    if (Pictures.is(item.mediaMetadata.artworkUri, "song") && options.getBoolean(SONG_COVERS, true)) {
                        handler.postDelayed(() -> dropCover(item.mediaId, title), COVER_STAYS);
                    } else {
                        changed.setArtworkUri(stationArt(item));
                    }
                    player.replaceMediaItem(player.getCurrentMediaItemIndex(), item.buildUpon().setMediaMetadata(changed.build()).build());
                    if (!named) {
                        Songs.left(PlayerService.this, item.mediaId, song); // its time runs from now
                        newSong(item, song);
                    }
                }
            }
        }
    }

    // Older Polish stations send titles in Windows-1250, newer ones in UTF-8.
    private static String songOf(IcyInfo info) {
        String text;
        try {
            text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(info.rawMetadata)).toString();
        } catch (CharacterCodingException exc) {
            text = new String(info.rawMetadata, Charset.forName("windows-1250"));
        }
        Matcher found = SONG.matcher(text);
        String song = found.find() ? found.group(1).trim() : "";
        // Leftovers such as " - " or an advert marker are not a song.
        return song.replaceAll("[\\W_]", "").isEmpty() && !song.codePoints().anyMatch(Character::isLetter) ? "" : song;
    }

    static MediaMetadata.Builder describe(boolean radio, ArrayList<String> urls) {
        Bundle extras = new Bundle();
        extras.putBoolean(RADIO, radio);
        extras.putStringArrayList(URLS, urls);
        return new MediaMetadata.Builder().setExtras(extras).setIsPlayable(true).setIsBrowsable(false);
    }

    static File coverFile(Context context, String folder) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(folder.getBytes(StandardCharsets.UTF_8));
            StringBuilder name = new StringBuilder();
            for (byte part : hash) {
                name.append(String.format("%02x", part));
            }
            return new File(new File(context.getFilesDir(), "covers"), name + ".jpg");
        } catch (NoSuchAlgorithmException exc) {
            throw new IllegalStateException(exc);
        }
    }

    static MediaItem itemOf(Context context, JSONObject entry) throws JSONException {
        boolean radio = "radio".equals(entry.optString("kind"));
        ArrayList<String> urls = new ArrayList<>();
        JSONArray given = entry.getJSONArray("urls");
        for (int place = 0; place < given.length(); place++) {
            urls.add(given.getString(place));
        }
        String name = entry.getString("name");
        MediaMetadata.Builder about = describe(radio, urls).setTitle(name);
        if (radio) {
            about.setStation(name);
            List<String> logos = new ArrayList<>();
            JSONArray spares = entry.optJSONArray("logos");
            logos.add(entry.optString("logo"));
            for (int place = 0; spares != null && place < spares.length(); place++) {
                logos.add(spares.getString(place));
            }
            logos.removeIf(String::isEmpty);
            Uri logo = Pictures.logo(context, logos);
            about.setArtworkUri(logo);
            Bundle extras = about.build().extras;
            extras.putString(LOGO, logo == null ? "" : logo.toString());
            extras.putString(LIGHT, entry.optString("light"));
        } else {
            about.setArtist(entry.optString("artist")).setAlbumTitle(entry.optString("album"));
            about.setArtworkUri(Pictures.cover(context, entry.optString("folder"), entry.optLong("track")));
        }
        return new MediaItem.Builder().setMediaId(entry.getString("id")).setUri(urls.get(0)).setMediaMetadata(about.build()).build();
    }

    static List<MediaItem> items(Context context, String json) throws JSONException {
        List<MediaItem> items = new ArrayList<>();
        JSONArray entries = new JSONArray(json);
        for (int place = 0; place < entries.length(); place++) {
            items.add(itemOf(context, entries.getJSONObject(place)));
        }
        return items;
    }

    // What played last, for the "play" of a car or headphones after the app was closed.
    static void remember(Context context, String json, int index) {
        context.getSharedPreferences("last", MODE_PRIVATE).edit().putString("items", json).putInt("index", index).apply();
    }
}
