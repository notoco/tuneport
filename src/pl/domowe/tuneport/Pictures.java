package pl.domowe.tuneport;

import android.content.ContentUris;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Size;
import androidx.media3.common.util.BitmapLoader;
import androidx.media3.common.util.UnstableApi;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.io.IOException;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Pictures for the notification, the lock screen and the car: the same ones as in the app. */
@UnstableApi
class Pictures implements BitmapLoader {
    private static final int SIDE = 640;
    private final Context context;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    Pictures(Context context) {
        this.context = context;
    }

    /** The address of a record's cover; it changes with the cover, as pictures are kept by address. */
    static Uri cover(Context context, String folder, long track) {
        return new Uri.Builder().scheme("tuneport").authority("cover").appendQueryParameter("folder", folder).appendQueryParameter("id", String.valueOf(track))
                .appendQueryParameter("v", String.valueOf(PlayerService.coverFile(context, folder).lastModified())).build();
    }

    static Uri logo(List<String> addresses) {
        Uri.Builder all = new Uri.Builder().scheme("tuneport").authority("logo");
        addresses.forEach((address) -> all.appendQueryParameter("url", address));
        return addresses.isEmpty() ? null : all.build();
    }

    static Uri song(String address) {
        return new Uri.Builder().scheme("tuneport").authority("song").appendQueryParameter("url", address).build();
    }

    void close() {
        worker.shutdownNow();
    }

    @Override
    public boolean supportsMimeType(String type) {
        return type.startsWith("image/");
    }

    @Override
    public ListenableFuture<Bitmap> decodeBitmap(byte[] data) {
        return Futures.submit(() -> decoded(data), worker);
    }

    @Override
    public ListenableFuture<Bitmap> loadBitmap(Uri uri) {
        return Futures.submit(() -> switch (String.valueOf(uri.getAuthority())) {
            case "cover" -> cover(uri);
            case "song" -> decoded(MainActivity.bytes(uri.getQueryParameter("url"), MainActivity.PICTURE_LIMIT));
            default -> logo(uri);
        }, worker);
    }

    // One chosen or downloaded, else the one in the files or their folder.
    private Bitmap cover(Uri uri) throws IOException {
        File file = PlayerService.coverFile(context, uri.getQueryParameter("folder"));
        if (file.exists()) {
            return decoded(java.nio.file.Files.readAllBytes(file.toPath()));
        }
        Uri track = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, Long.parseLong(uri.getQueryParameter("id")));
        return context.getContentResolver().loadThumbnail(track, new Size(SIDE, SIDE), null);
    }

    // The first logo that can be shown, on a white square: many are drawn for a white page or are not square.
    private Bitmap logo(Uri uri) throws IOException {
        IOException last = new IOException("brak logo");
        for (String address : uri.getQueryParameters("url")) {
            try {
                Bitmap logo = decoded(MainActivity.bytes(address, MainActivity.PICTURE_LIMIT));
                Bitmap page = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888);
                float scale = SIDE * .84f / Math.max(logo.getWidth(), logo.getHeight());
                int width = Math.round(logo.getWidth() * scale);
                int height = Math.round(logo.getHeight() * scale);
                int left = (SIDE - width) / 2;
                int top = (SIDE - height) / 2;
                Canvas canvas = new Canvas(page);
                canvas.drawColor(Color.WHITE);
                canvas.drawBitmap(logo, null, new Rect(left, top, left + width, top + height), new Paint(Paint.FILTER_BITMAP_FLAG));
                return page;
            } catch (IOException exc) {
                last = exc;
            }
        }
        throw last;
    }

    private static Bitmap decoded(byte[] data) throws IOException {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, options);
        options.inSampleSize = Math.max(1, Integer.highestOneBit(Math.max(1, Math.min(options.outWidth, options.outHeight) / SIDE)));
        options.inJustDecodeBounds = false;
        Bitmap picture = BitmapFactory.decodeByteArray(data, 0, data.length, options);
        if (picture == null) {
            throw new IOException("to nie obraz");
        }
        return picture;
    }
}
