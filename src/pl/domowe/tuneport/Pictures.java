package pl.domowe.tuneport;

import android.content.ContentUris;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Shader;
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

    /** The cover of a song on the radio, with the logo of the station in its corner. */
    static Uri song(String address, Uri logo) {
        Uri.Builder all = new Uri.Builder().scheme("tuneport").authority("song").appendQueryParameter("url", address);
        if (logo != null) {
            logo.getQueryParameters("url").forEach((one) -> all.appendQueryParameter("logo", one));
        }
        return all.build();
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
            case "song" -> song(uri);
            default -> logo(uri.getQueryParameters("url"), SIDE);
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

    private Bitmap song(Uri uri) throws IOException {
        Bitmap cover = decoded(MainActivity.bytes(uri.getQueryParameter("url"), MainActivity.PICTURE_LIMIT));
        Bitmap logo;
        try {
            logo = logo(uri.getQueryParameters("logo"), Math.round(Math.min(cover.getWidth(), cover.getHeight()) * .21f));
        } catch (IOException exc) {
            return cover;
        }
        Bitmap both = cover.copy(Bitmap.Config.ARGB_8888, true);
        int side = logo.getWidth();
        float gap = side * .15f;
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setShader(new BitmapShader(logo, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        Canvas canvas = new Canvas(both);
        canvas.translate(both.getWidth() - side - gap, both.getHeight() - side - gap);
        canvas.drawRoundRect(0, 0, side, side, side * .22f, side * .22f, paint);
        return both;
    }

    private Bitmap logo(List<String> addresses, int side) throws IOException {
        boolean dark = (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        IOException last = new IOException("brak logo");
        for (String address : addresses) {
            try {
                return Logos.square(Logos.kept(context, address), dark, side);
            } catch (IOException exc) {
                last = exc;
            }
        }
        throw last;
    }

    static Bitmap decoded(byte[] data) throws IOException {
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
