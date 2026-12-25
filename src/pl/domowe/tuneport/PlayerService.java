package pl.domowe.tuneport;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Metadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.extractor.metadata.icy.IcyInfo;
import androidx.media3.session.CacheBitmapLoader;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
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
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Plays in the background; Media3 adds the notification, the lock screen and the buttons of headphones. */
@UnstableApi
public class PlayerService extends MediaSessionService {
    static final String RADIO = "radio"; // extras of each item: is it a station
    static final String URLS = "urls"; // and its addresses, the first one and the spares
    private static final int RETRIES = 12; // after all of the addresses were tried; for a tunnel or a lift
    private static final long PAUSE = 5000;
    private static final Pattern SONG = Pattern.compile("StreamTitle='(.*?)';", Pattern.DOTALL);

    /** True between a failure and the next try, so that the page does not show an error yet. */
    static volatile boolean retrying;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable retry = this::tryAgain;
    private ExoPlayer player;
    private MediaSession session;
    private Pictures pictures;
    private int tries;
    private long started;
    private int current;
    private int reopened;

    @Override
    public void onCreate() {
        super.onCreate();
        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory().setAllowCrossProtocolRedirects(true)
                .setUserAgent("Tuneport/1.0").setConnectTimeoutMs(8000).setReadTimeoutMs(10000);
        player = new ExoPlayer.Builder(this)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(new DefaultDataSource.Factory(this, http)))
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
                .setHandleAudioBecomingNoisy(true)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .build();
        player.addListener(new Watcher());
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        pictures = new Pictures(this);
        session = new MediaSession.Builder(this, new LivePlayer(player)).setBitmapLoader(new CacheBitmapLoader(pictures)).setSessionActivity(open).setCallback(new Callback()).build();
    }

    // Started by "play" of a car or headphones with the app closed: the last station or record plays again.
    // Media3 has a way of its own for it (onPlaybackResumption below), but right after the start its command got lost.
    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        if (intent != null && Intent.ACTION_MEDIA_BUTTON.equals(intent.getAction()) && player.getMediaItemCount() == 0) {
            SharedPreferences last = getSharedPreferences("last", MODE_PRIVATE);
            try {
                List<MediaItem> items = items(this, last.getString("items", "[]"));
                if (!items.isEmpty()) {
                    addSession(session);
                    session.getPlayer().setMediaItems(items, Math.min(last.getInt("index", 0), items.size() - 1), C.TIME_UNSET);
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

    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controller) {
        return session;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        retrying = false;
        session.release();
        player.release();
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
    private static class LivePlayer extends ForwardingPlayer {
        private boolean paused;

        LivePlayer(Player player) {
            super(player);
        }

        @Override
        public void play() {
            if (paused && isRadio(getCurrentMediaItem())) {
                super.stop();
                super.seekToDefaultPosition();
                super.prepare();
            }
            paused = false;
            super.play();
        }

        @Override
        public void pause() {
            paused = true;
            super.pause();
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
        public void setMediaItems(List<MediaItem> items, int index, long position) {
            paused = false;
            super.setMediaItems(items, index, position);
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

    private class Callback implements MediaSession.Callback {
        // Addresses do not travel with items sent by a controller, so they are put back from the extras.
        @Override
        public ListenableFuture<List<MediaItem>> onAddMediaItems(MediaSession session, MediaSession.ControllerInfo controller, List<MediaItem> items) {
            List<MediaItem> ready = new ArrayList<>();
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
                    return Futures.immediateFuture(new MediaSession.MediaItemsWithStartPosition(items, Math.min(last.getInt("index", 0), items.size() - 1), C.TIME_UNSET));
                }
            } catch (JSONException exc) {
                Log.w("Tuneport", "last", exc);
            }
            return Futures.immediateFailedFuture(new UnsupportedOperationException());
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
            // An address is good only after a while: some play a second and break.
            handler.removeCallbacks(settled);
            if (playing) {
                handler.postDelayed(settled, 15000);
            }
        }

        @Override
        public void onPlayWhenReadyChanged(boolean on, int reason) {
            if (!on) {
                forget();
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
            current = player.getCurrentMediaItemIndex();
            getSharedPreferences("last", MODE_PRIVATE).edit().putInt("index", current).apply();
            if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK || (reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED && !retrying)) {
                forget();
            }
            started = SystemClock.elapsedRealtime();
            // Next after the last station is the first one. A record ends with its last song.
            player.setRepeatMode(isRadio(item) ? Player.REPEAT_MODE_ALL : Player.REPEAT_MODE_OFF);
        }

        // The song told by the station goes to the notification, with the station under it.
        @Override
        public void onMetadata(Metadata metadata) {
            MediaItem item = player.getCurrentMediaItem();
            for (int place = 0; place < metadata.length(); place++) {
                if (metadata.get(place) instanceof IcyInfo && isRadio(item)) {
                    String song = songOf((IcyInfo) metadata.get(place));
                    CharSequence station = item.mediaMetadata.station;
                    MediaMetadata.Builder changed = item.mediaMetadata.buildUpon();
                    boolean named = song.isEmpty() || song.equalsIgnoreCase(String.valueOf(station));
                    changed.setTitle(named ? station : song).setArtist(named ? null : station);
                    player.replaceMediaItem(player.getCurrentMediaItemIndex(), item.buildUpon().setMediaMetadata(changed.build()).build());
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

    private static MediaItem itemOf(Context context, JSONObject entry) throws JSONException {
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
            about.setArtworkUri(Pictures.logo(logos));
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
