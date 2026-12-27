package pl.domowe.tuneport;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Shader;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;
import androidx.media3.common.MediaItem;
import androidx.media3.common.util.UnstableApi;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The display and the keys of the tower on the home screen; a higher one has favorites under them, each a touch from playing. */
@UnstableApi
public class Widget extends AppWidgetProvider {
    private static final int[] FAVORITES = {R.id.favorite1, R.id.favorite2, R.id.favorite3, R.id.favorite4, R.id.favorite5};
    private static final int HIGH = 110; // dp, enough for the favorites
    private static final int WIDE = 250; // dp, enough for the logo and all the keys
    private static final int SIDE = 168; // px of a logo
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor();
    private static final Object SOON = new Object();
    private static final Object NEXT = new Object(); // the end of the programme that is shown
    private static final Map<String, Bitmap> LOGOS = new LinkedHashMap<>(16, .75f, true) {
        @Override
        protected boolean removeEldestEntry(Entry<String, Bitmap> eldest) {
            return size() > 12;
        }
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        gather(context.getApplicationContext(), goAsync());
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        show(context);
    }

    // The keys of a player that plays. What starts playing goes straight to the service.
    @Override
    public void onReceive(Context context, Intent intent) {
        if (PlayerService.REST.equals(intent.getAction()) || PlayerService.STEP.equals(intent.getAction())) {
            PlayerService.press(intent.getAction(), intent.getIntExtra("step", 0));
            show(context); // also when the player is no more
        } else {
            super.onReceive(context, intent);
        }
    }

    /** Something has changed. Changes come in groups, so it is drawn a moment later, once. */
    static void show(Context context) {
        Context app = context.getApplicationContext();
        MAIN.removeCallbacksAndMessages(SOON);
        MAIN.postDelayed(() -> gather(app, null), SOON, 200);
    }

    private static int[] ids(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context); // a TV has none
        return manager == null ? new int[0] : manager.getAppWidgetIds(new ComponentName(context, Widget.class));
    }

    private static void gather(Context context, PendingResult done) {
        int[] ids = ids(context);
        PlayerService.Now now = ids.length == 0 ? null : PlayerService.now();
        WORKER.execute(() -> {
            try {
                if (ids.length > 0) {
                    draw(context, ids, now);
                }
            } catch (JSONException | RuntimeException exc) {
                Log.w("Tuneport", "widget", exc);
            } finally {
                if (done != null) {
                    done.finish();
                }
            }
        });
    }

    private static void draw(Context context, int[] ids, PlayerService.Now playing) throws JSONException {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        PlayerService.Now now = playing != null ? playing : new PlayerService.Now(last(context), false, false);
        Library library = new Library(context);
        Look look = new Look(context);
        for (int id : ids) {
            Bundle size = manager.getAppWidgetOptions(id);
            manager.updateAppWidget(id, views(context, now, library, look, size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, WIDE), size.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, HIGH)));
        }
    }

    private static MediaItem last(Context context) throws JSONException {
        SharedPreferences last = context.getSharedPreferences("last", Context.MODE_PRIVATE);
        JSONArray items = new JSONArray(last.getString("items", "[]"));
        JSONObject item = items.optJSONObject(Math.min(last.getInt("index", 0), items.length() - 1));
        return item == null ? null : PlayerService.itemOf(context, item);
    }

    private static RemoteViews views(Context context, PlayerService.Now now, Library library, Look look, int width, int height) throws JSONException {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget);
        MediaItem item = now.item();
        boolean radio = PlayerService.isRadio(item);
        boolean wide = width >= WIDE;
        String name = item == null ? "Tuneport" : String.valueOf(radio ? item.mediaMetadata.station : item.mediaMetadata.title);
        String under = under(now, library);
        float room = Math.max(40, width - 2 * 7 - (wide ? 56 : 0) - 2 * 7 - 4 - (wide ? 142 : 100)); // as in widget.xml
        views.setInt(android.R.id.background, "setBackgroundResource", look.ground());
        views.setInt(R.id.screen, "setBackgroundResource", look.screen());
        views.setImageViewBitmap(R.id.name, look.name(name, room));
        views.setContentDescription(R.id.name, name);
        views.setImageViewBitmap(R.id.song, look.song(under, room));
        views.setContentDescription(R.id.song, under);
        views.setViewVisibility(R.id.logo, wide ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.before, wide ? View.VISIBLE : View.GONE);
        picture(context, views, R.id.logo, item == null ? null : radio ? Uri.parse(item.mediaMetadata.extras.getString(PlayerService.LOGO, "")) : item.mediaMetadata.artworkUri, R.drawable.icon, look, false);
        views.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));

        views.setImageViewBitmap(R.id.play, look.key(now.playing() ? R.drawable.widget_pause : R.drawable.widget_play, 58, 52, true));
        views.setImageViewBitmap(R.id.before, look.key(R.drawable.widget_before, 42, 52, false));
        views.setImageViewBitmap(R.id.next, look.key(R.drawable.widget_next, 42, 52, false));
        views.setContentDescription(R.id.play, now.playing() ? Words.of(context, "Pauza", "Pause") : Words.of(context, "Graj", "Play"));
        views.setOnClickPendingIntent(R.id.play, now.playing() ? press(context, PlayerService.REST, 0) : start(context, 1, new Intent(PlayerService.PLAY_LAST)));
        views.setOnClickPendingIntent(R.id.before, now.playing() ? press(context, PlayerService.STEP, -1) : start(context, 2, new Intent(PlayerService.PLAY_LAST).putExtra("step", -1)));
        views.setOnClickPendingIntent(R.id.next, now.playing() ? press(context, PlayerService.STEP, 1) : start(context, 3, new Intent(PlayerService.PLAY_LAST).putExtra("step", 1)));

        List<JSONObject> favorites = library.favorites();
        views.setViewVisibility(R.id.favorites, height < HIGH || favorites.isEmpty() ? View.GONE : View.VISIBLE);
        for (int place = 0; height >= HIGH && place < FAVORITES.length; place++) {
            boolean there = place < favorites.size() && (wide || place < 4);
            views.setViewVisibility(FAVORITES[place], there ? View.VISIBLE : wide ? View.INVISIBLE : View.GONE);
            if (there) {
                MediaItem station = PlayerService.itemOf(context, favorites.get(place));
                picture(context, views, FAVORITES[place], station.mediaMetadata.artworkUri, R.drawable.tab_radio, look, item != null && item.mediaId.equals(station.mediaId));
                views.setContentDescription(FAVORITES[place], station.mediaMetadata.title);
                views.setInt(FAVORITES[place], "setBackgroundResource", look.tile());
                views.setOnClickPendingIntent(FAVORITES[place], start(context, 10 + place, new Intent(PlayerService.PLAY_FAVORITE).putExtra("id", station.mediaId)));
            }
        }
        return views;
    }

    // The song, or what is on the air.
    private static String under(PlayerService.Now now, Library library) {
        MAIN.removeCallbacksAndMessages(NEXT);
        MediaItem item = now.item();
        if (item == null) {
            return Words.of(library.context(), "Wybierz stację", "Choose a station");
        }
        if (!PlayerService.isRadio(item)) {
            return item.mediaMetadata.artist == null ? "" : item.mediaMetadata.artist.toString();
        }
        if (now.waiting()) {
            return Words.of(library.context(), "Łączę…", "Connecting…");
        }
        String song = String.valueOf(item.mediaMetadata.title);
        if (now.playing() && Songs.isSong(song, String.valueOf(item.mediaMetadata.station))) {
            return song;
        }
        long time = System.currentTimeMillis();
        JSONArray programme = library.programme(item.mediaId);
        for (int place = 0; programme != null && place < programme.length(); place++) {
            JSONArray one = programme.optJSONArray(place);
            if (one != null && one.optLong(0) <= time && time < one.optLong(1)) {
                Context app = library.context();
                MAIN.postDelayed(() -> show(app), NEXT, one.optLong(1) - time + 1000);
                return one.optString(2);
            }
        }
        return now.playing() ? Words.of(library.context(), "Na żywo", "Live") : Words.of(library.context(), "Zatrzymane", "Stopped");
    }

    private static PendingIntent press(Context context, String action, int step) {
        return PendingIntent.getBroadcast(context, step, new Intent(context, Widget.class).setAction(action).putExtra("step", step), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent start(Context context, int code, Intent what) {
        return PendingIntent.getForegroundService(context, code, what.setClass(context, PlayerService.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void picture(Context context, RemoteViews views, int into, Uri address, int spare, Look look, boolean chosen) {
        Bitmap found = address == null || address.toString().isEmpty() ? null : LOGOS.get(address.toString());
        if (found == null && address != null && !address.toString().isEmpty()) {
            try {
                found = rounded(Pictures.load(context, address));
                LOGOS.put(address.toString(), found);
            } catch (Exception exc) {
                Log.i("Tuneport", "widget logo", exc);
            }
        }
        if (found == null) {
            views.setImageViewResource(into, spare);
            if (spare != R.drawable.icon) {
                views.setInt(into, "setColorFilter", look.amp ? 0xff8a3d12 : look.accent);
            }
        } else {
            views.setImageViewBitmap(into, chosen ? look.chosen(found) : found);
        }
    }

    private static Bitmap rounded(Bitmap picture) {
        Bitmap made = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888);
        float scale = (float) SIDE / Math.min(picture.getWidth(), picture.getHeight());
        Matrix place = new Matrix();
        place.setScale(scale, scale);
        place.postTranslate((SIDE - picture.getWidth() * scale) / 2, (SIDE - picture.getHeight() * scale) / 2);
        BitmapShader shader = new BitmapShader(picture, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        shader.setLocalMatrix(place);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        paint.setShader(shader);
        new Canvas(made).drawRoundRect(0, 0, SIDE, SIDE, SIDE * .1f, SIDE * .1f, paint);
        return made;
    }

    // ---- put on the home screen from the settings of the app ----

    static boolean canPin(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        return manager != null && manager.isRequestPinAppWidgetSupported();
    }

    static void pin(Context context) {
        AppWidgetManager.getInstance(context).requestPinAppWidget(new ComponentName(context, Widget.class), null, null);
    }
}
