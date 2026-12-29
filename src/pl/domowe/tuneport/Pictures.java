package pl.domowe.tuneport;

import android.content.ContentUris;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Rect;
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
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.UnaryOperator;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Pictures for the notification, the lock screen and the car: the same ones as in the app. */
@UnstableApi
class Pictures implements BitmapLoader {
    private static final int SIDE = 640;
    private static final String SIGN = "&k=";
    static volatile boolean inCar; // the phone shows itself on the screen of a car
    private final Context context;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    Pictures(Context context) {
        this.context = context;
    }

    // Also the car asks for them (CarPictures), so the address is signed: nobody else can make this app download anything.
    private static Uri signed(Context context, String kind, UnaryOperator<Uri.Builder> about) {
        Uri plain = about.apply(new Uri.Builder().scheme("content").authority(context.getPackageName() + ".pictures").appendPath(kind)).build();
        return Uri.parse(plain + SIGN + signature(context, plain.toString()));
    }

    static boolean isSigned(Context context, Uri uri) {
        String all = uri.toString();
        int cut = all.lastIndexOf(SIGN);
        return cut > 0 && MessageDigest.isEqual(signature(context, all.substring(0, cut)).getBytes(StandardCharsets.US_ASCII), all.substring(cut + SIGN.length()).getBytes(StandardCharsets.US_ASCII));
    }

    /** Also of what the service may be told to play, as it is open to every app. */
    static synchronized String signature(Context context, String text) {
        SharedPreferences kept = context.getSharedPreferences("pictures", Context.MODE_PRIVATE);
        String secret = kept.getString("secret", "");
        if (secret.isEmpty()) {
            byte[] random = new byte[32];
            new SecureRandom().nextBytes(random);
            secret = Bytes.hex(random, random.length);
            kept.edit().putString("secret", secret).apply();
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.US_ASCII), "HmacSHA256"));
            return Bytes.hex(mac.doFinal(text.getBytes(StandardCharsets.UTF_8)), 16);
        } catch (GeneralSecurityException exc) {
            throw new IllegalStateException(exc);
        }
    }

    static boolean is(Uri uri, String kind) {
        return uri != null && kind.equals(uri.getLastPathSegment());
    }

    /** The address of a record's cover; it changes with the cover, as pictures are kept by address. */
    static Uri cover(Context context, String folder, long track) {
        return signed(context, "cover", (uri) -> uri.appendQueryParameter("folder", folder).appendQueryParameter("id", String.valueOf(track))
                .appendQueryParameter("v", String.valueOf(PlayerService.coverFile(context, folder).lastModified())));
    }

    static Uri logo(Context context, List<String> addresses) {
        return addresses.isEmpty() ? null : signed(context, "logo", (uri) -> {
            addresses.forEach((address) -> uri.appendQueryParameter("url", address));
            return uri;
        });
    }

    /** For the car, whose whole background it is: the logo of a station on a calm ground, or the ground alone. */
    static Uri calm(Context context, Uri logo) {
        return signed(context, "calm", (uri) -> {
            if (logo.isHierarchical()) {
                logo.getQueryParameters("url").forEach((one) -> uri.appendQueryParameter("url", one));
            }
            return uri;
        });
    }

    /** The cover of a song on the radio, with the logo of the station in its corner. */
    static Uri song(Context context, String address, Uri logo) {
        return signed(context, "song", (uri) -> {
            uri.appendQueryParameter("url", address);
            if (logo.isHierarchical()) {
                logo.getQueryParameters("url").forEach((one) -> uri.appendQueryParameter("logo", one));
            }
            return uri;
        });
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
        return Futures.submit(() -> load(context, uri), worker);
    }

    /** Since Android 13 the player among the notifications cuts a wide strip out of the picture and blows it up: what matters has to lie within it, between the title and the key. */
    static Bitmap loadForStrip(Context context, Uri uri) throws IOException {
        Bitmap picture = load(context, uri);
        return is(uri, "calm") ? picture : framed(picture, !is(uri, "logo"), .3f, .665f);
    }

    static Bitmap load(Context context, Uri uri) throws IOException {
        return is(uri, "cover") ? cover(context, uri) : is(uri, "song") ? song(context, uri)
                : is(uri, "calm") ? onCalm(context, uri) : logo(context, uri.getQueryParameters("url"), SIDE);
    }

    private static Bitmap onCalm(Context context, Uri uri) {
        try {
            return framed(logo(context, uri.getQueryParameters("url"), SIDE), false, .42f, .5f);
        } catch (IOException exc) {
            return framed(null, false, 0, 0);
        }
    }

    // A picture of the given part of the side, on graphite or on its own colours blurred and dimmed.
    static Bitmap framed(Bitmap picture, boolean colours, float part, float middle) {
        Bitmap whole = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(whole);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        if (picture == null || !colours) {
            paint.setShader(new LinearGradient(0, 0, 0, SIDE, 0xff2c2f34, 0xff121316, Shader.TileMode.CLAMP));
            canvas.drawPaint(paint);
        } else {
            Bitmap soft = picture;
            for (int side : new int[]{160, 40, 10, 6, 40}) { // in steps, as each looks only at the nearest points
                soft = Bitmap.createScaledBitmap(soft, side, side, true);
            }
            canvas.drawBitmap(soft, null, new Rect(0, 0, SIDE, SIDE), paint);
            canvas.drawColor(0x73000000);
        }
        if (picture != null) {
            int least = Math.min(picture.getWidth(), picture.getHeight()); // the middle of one that is not square
            float side = SIDE * part;
            Matrix place = new Matrix();
            place.setTranslate((least - picture.getWidth()) / 2f, (least - picture.getHeight()) / 2f);
            place.postScale(side / least, side / least);
            BitmapShader shader = new BitmapShader(picture, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
            shader.setLocalMatrix(place);
            paint.setShader(shader);
            canvas.translate(SIDE * middle - side / 2, (SIDE - side) / 2);
            canvas.drawRoundRect(0, 0, side, side, side * .08f, side * .08f, paint);
        }
        return whole;
    }

    // One chosen or downloaded, else the one in the files or their folder.
    private static Bitmap cover(Context context, Uri uri) throws IOException {
        File file = PlayerService.coverFile(context, uri.getQueryParameter("folder"));
        if (file.exists()) {
            return decoded(java.nio.file.Files.readAllBytes(file.toPath()));
        }
        Uri track = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, Long.parseLong(uri.getQueryParameter("id")));
        return context.getContentResolver().loadThumbnail(track, new Size(SIDE, SIDE), null);
    }

    private static Bitmap song(Context context, Uri uri) throws IOException {
        Bitmap cover = decoded(Screen.bytes(uri.getQueryParameter("url"), Screen.PICTURE_LIMIT));
        Bitmap logo;
        try {
            logo = logo(context, uri.getQueryParameters("logo"), Math.round(Math.min(cover.getWidth(), cover.getHeight()) * .21f));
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

    private static Bitmap logo(Context context, List<String> addresses, int side) throws IOException {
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

    static boolean isPicture(byte[] data) {
        try {
            decoded(data);
            return true;
        } catch (IOException exc) {
            return false;
        }
    }

    static Bitmap decoded(byte[] data) throws IOException {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, options);
        // A small file may hold a picture that would fill the whole memory, also a long and narrow one.
        int times = Math.max(Math.min(options.outWidth, options.outHeight) / SIDE, Math.max(options.outWidth, options.outHeight) / (4 * SIDE));
        options.inSampleSize = Math.max(1, Integer.highestOneBit(Math.max(1, times)));
        options.inJustDecodeBounds = false;
        Bitmap picture = BitmapFactory.decodeByteArray(data, 0, data.length, options);
        if (picture == null) {
            throw new IOException("to nie obraz");
        }
        return picture;
    }
}
