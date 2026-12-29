package pl.domowe.tuneport;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.util.Log;
import androidx.media3.common.util.UnstableApi;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.OutputStream;

/** Gives covers and logos to those who draw them themselves and can read only such addresses: the car and the player among the notifications. */
@UnstableApi
public class CarPictures extends ContentProvider {
    private static final int SIDE = 480;

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public String getType(Uri uri) {
        return "image/png";
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        Context context = getContext();
        if (!"r".equals(mode) || !Pictures.isSigned(context, uri)) {
            throw new FileNotFoundException("not ours");
        }
        try {
            Bitmap whole = picture(context, uri, Build.VERSION.SDK_INT >= 33 && "com.android.systemui".equals(getCallingPackage()));
            float scale = Math.min(1, (float) SIDE / Math.max(whole.getWidth(), whole.getHeight()));
            Bitmap picture = Bitmap.createScaledBitmap(whole, Math.max(1, Math.round(whole.getWidth() * scale)), Math.max(1, Math.round(whole.getHeight() * scale)), true);
            return openPipeHelper(uri, "image/png", null, picture, (pipe, from, type, options, one) -> {
                try (OutputStream out = new ParcelFileDescriptor.AutoCloseOutputStream(pipe)) {
                    one.compress(Bitmap.CompressFormat.PNG, 100, out);
                } catch (IOException exc) {
                    Log.i("Tuneport", "the car did not wait for a picture");
                }
            });
        } catch (IOException | RuntimeException exc) {
            throw new FileNotFoundException(String.valueOf(exc.getMessage()));
        }
    }

    // The car leaves a hole where there is no picture.
    private static Bitmap picture(Context context, Uri uri, boolean strip) throws IOException {
        try {
            return strip ? Pictures.loadForStrip(context, uri) : Pictures.load(context, uri);
        } catch (IOException exc) {
            Bitmap empty = Pictures.framed(null, false, 0, 0);
            Canvas canvas = new Canvas(empty);
            int side = empty.getWidth();
            Drawable note = context.getDrawable(Pictures.is(uri, "cover") ? R.drawable.tab_music : R.drawable.tab_radio);
            note.setBounds(side * 3 / 8, side * 3 / 8, side * 5 / 8, side * 5 / 8);
            note.setAlpha(110);
            note.draw(canvas);
            return empty;
        }
    }

    @Override
    public Cursor query(Uri uri, String[] columns, String selection, String[] values, String order) {
        return null;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] values) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] arguments) {
        return 0;
    }
}
