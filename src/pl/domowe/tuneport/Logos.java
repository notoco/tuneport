package pl.domowe.tuneport;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

/** Logos of the stations, kept on the phone after the first download. Android may clear them when it runs out of space. */
class Logos {
    private static final int KEPT_SIDE = 480;
    private static final long DAY = 24 * 3600_000L;
    private static final long FRESH = 30 * DAY; // then it is downloaded again; the old one serves when that fails
    private static final long MISSING = 2 * DAY; // an address without a picture is not asked again so soon
    private static final long FORGOTTEN = 120 * DAY;
    private static final ExecutorService LATER = Executors.newSingleThreadExecutor();
    private static boolean cleaned;

    private Logos() {
    }

    /** The picture as it is kept: a smaller PNG, or an SVG as it came. */
    static byte[] kept(Context context, String address) throws IOException {
        Path folder = context.getCacheDir().toPath().resolve("logos");
        Files.createDirectories(folder);
        clean(folder);
        Path file = folder.resolve(name(address));
        byte[] old = Files.exists(file) ? Files.readAllBytes(file) : null;
        long age = old == null ? 0 : System.currentTimeMillis() - Files.getLastModifiedTime(file).toMillis();
        if (old != null && age < (old.length == 0 ? MISSING : FRESH)) {
            return some(old);
        }
        byte[] fresh;
        try {
            fresh = small(MainActivity.bytes(address, MainActivity.PICTURE_LIMIT));
        } catch (IOException exc) {
            if (old != null && old.length > 0) {
                return old;
            }
            // Without the network nothing is known about the address.
            if (String.valueOf(exc.getMessage()).startsWith("HTTP 4")) {
                write(folder, file, new byte[0]);
            }
            throw exc;
        }
        write(folder, file, fresh);
        return some(fresh);
    }

    private static byte[] some(byte[] picture) throws IOException {
        if (picture.length == 0) {
            throw new IOException("brak obrazu");
        }
        return picture;
    }

    // Two at once may write the same logo, so each writes its own file and puts it in place whole.
    private static void write(Path folder, Path file, byte[] picture) throws IOException {
        Path part = Files.createTempFile(folder, "nowe", ".part");
        try {
            Files.write(part, picture);
            Files.move(part, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } finally {
            Files.deleteIfExists(part);
        }
    }

    private static synchronized void clean(Path folder) throws IOException {
        if (cleaned) {
            return;
        }
        cleaned = true;
        FileTime oldest = FileTime.fromMillis(System.currentTimeMillis() - FORGOTTEN);
        try (Stream<Path> all = Files.list(folder)) {
            for (Path one : (Iterable<Path>) all::iterator) {
                if (Files.getLastModifiedTime(one).compareTo(oldest) < 0) {
                    Files.deleteIfExists(one);
                }
            }
        }
    }

    private static String name(String address) {
        try {
            return Bytes.hex(MessageDigest.getInstance("SHA-256").digest(address.getBytes(StandardCharsets.UTF_8)), 16);
        } catch (NoSuchAlgorithmException exc) {
            throw new IllegalStateException(exc);
        }
    }

    static boolean isSvg(byte[] picture) {
        return new String(picture, 0, Math.min(400, picture.length), StandardCharsets.UTF_8).contains("<svg");
    }

    /** Empty when it is no picture. */
    private static byte[] small(byte[] picture) {
        if (isSvg(picture)) {
            return picture;
        }
        Bitmap logo;
        try {
            logo = Pictures.decoded(picture);
        } catch (IOException exc) {
            return new byte[0];
        }
        float scale = (float) KEPT_SIDE / Math.max(logo.getWidth(), logo.getHeight());
        if (scale < 1) {
            logo = Bitmap.createScaledBitmap(logo, Math.max(1, Math.round(logo.getWidth() * scale)), Math.max(1, Math.round(logo.getHeight() * scale)), true);
        }
        return empty(logo) ? new byte[0] : png(logo);
    }

    // A square of one colour: some sites have such an icon.
    private static boolean empty(Bitmap logo) {
        int[] pixels = new int[logo.getWidth() * logo.getHeight()];
        logo.getPixels(pixels, 0, logo.getWidth(), 0, 0, logo.getWidth(), logo.getHeight());
        for (int pixel : pixels) {
            if (Math.abs((pixel >>> 24) - (pixels[0] >>> 24)) + Math.abs((pixel >> 16 & 255) - (pixels[0] >> 16 & 255)) + Math.abs((pixel >> 8 & 255) - (pixels[0] >> 8 & 255)) + Math.abs((pixel & 255) - (pixels[0] & 255)) > 40) {
                return false;
            }
        }
        return true;
    }

    private static byte[] png(Bitmap picture) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        picture.compress(Bitmap.CompressFormat.PNG, 100, out);
        return out.toByteArray();
    }

    /** A square with the logo on a colour on which it can be seen. */
    static Bitmap square(byte[] picture, boolean dark, int side) throws IOException {
        Bitmap logo = BitmapFactory.decodeByteArray(picture, 0, picture.length);
        if (logo == null) {
            throw new IOException("to nie obraz");
        }
        int[] pixels = new int[logo.getWidth() * logo.getHeight()];
        logo.getPixels(pixels, 0, logo.getWidth(), 0, 0, logo.getWidth(), logo.getHeight());
        LogoPlan plan = new LogoPlan(pixels, logo.getWidth(), logo.getHeight(), dark);
        double scale = side * plan.share / Math.max(plan.right - plan.left, plan.bottom - plan.top);
        int width = (int) Math.round((plan.right - plan.left) * scale);
        int height = (int) Math.round((plan.bottom - plan.top) * scale);
        int left = (side - width) / 2;
        int top = (side - height) / 2;
        Bitmap page = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(page);
        canvas.drawColor(plan.ground);
        canvas.drawBitmap(logo, new Rect(plan.left, plan.top, plan.right, plan.bottom), new Rect(left, top, left + width, top + height), new Paint(Paint.FILTER_BITMAP_FLAG));
        return page;
    }

    /** For the page, drawn once and kept: the start of the app needs dozens of them at the same moment. An old one is given at once and renewed later. */
    static byte[] onPage(Context context, String address, boolean dark) throws IOException {
        Path folder = context.getCacheDir().toPath().resolve("logos");
        Path file = folder.resolve(name(address) + (dark ? "-dark" : "-light"));
        if (!Files.exists(file)) {
            return draw(context, address, dark, folder, file);
        }
        byte[] ready = Files.readAllBytes(file);
        if (System.currentTimeMillis() - Files.getLastModifiedTime(file).toMillis() > FRESH) {
            LATER.execute(() -> {
                try {
                    draw(context, address, dark, folder, file);
                } catch (IOException | RuntimeException exc) {
                    Log.w("Tuneport", "logo", exc);
                }
            });
        }
        return ready;
    }

    private static byte[] draw(Context context, String address, boolean dark, Path folder, Path file) throws IOException {
        byte[] page = forPage(kept(context, address), dark);
        write(folder, file, page);
        return page;
    }

    /** For the page. Android does not draw SVG, so that one gets the white page it was made for. */
    private static byte[] forPage(byte[] picture, boolean dark) throws IOException {
        if (isSvg(picture)) {
            return ("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 100 100\"><rect width=\"100\" height=\"100\" fill=\"#fff\"/><image x=\"8\" y=\"8\" width=\"84\" height=\"84\" href=\"data:image/svg+xml;base64,"
                    + Base64.getEncoder().encodeToString(picture) + "\"/></svg>").getBytes(StandardCharsets.UTF_8);
        }
        return png(square(picture, dark, 400));
    }
}
