package pl.domowe.tuneport;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Shader;
import android.graphics.SweepGradient;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.fonts.Font;
import android.graphics.fonts.FontFamily;
import android.text.TextPaint;
import android.text.TextUtils;
import android.util.Log;
import android.util.TypedValue;
import android.widget.TextView;
import java.io.IOException;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The look chosen in the app, drawn for the widget: the same keys and letters as in the player of app.css. */
class Look {
    static final String LOOK = "look"; // in the preferences "options", as the page tells it: {theme, lit, song, light: [accent, on it], dark: […]}
    final boolean tower;
    final boolean amp;
    final boolean dark;
    final int accent;
    private final int onAccent;
    private final int ink;
    private final int lit;
    private final int song;
    private final float dp;
    private final Context context;
    private Typeface letters = Typeface.create("sans-serif-medium", Typeface.NORMAL);
    private Typeface small = Typeface.DEFAULT;

    Look(Context context) {
        this.context = context;
        dp = context.getResources().getDisplayMetrics().density;
        JSONObject told = new JSONObject();
        try {
            told = new JSONObject(context.getSharedPreferences("options", Context.MODE_PRIVATE).getString(LOOK, "{}"));
        } catch (JSONException exc) {
            Log.w("Tuneport", "look", exc);
        }
        String theme = told.optString("theme", "tower");
        tower = theme.equals("tower");
        amp = theme.equals("amp");
        boolean night = (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        dark = tower || theme.equals("dark") || (theme.equals("auto") && night);
        int litNow = color(told.optString("lit"), 0xff5ff2e0);
        JSONArray pair = told.optJSONArray(dark ? "dark" : "light");
        accent = tower || amp ? litNow : color(pair == null ? "" : pair.optString(0), dark ? 0xffa4dc9f : 0xff2f7040);
        onAccent = color(pair == null ? "" : pair.optString(1), dark ? 0xff10240f : 0xffffffff);
        ink = tower ? 0xffe3e5e8 : amp ? 0xff1f2427 : dark ? 0xffe9efe8 : 0xff18211b;
        lit = tower || amp ? litNow : ink;
        song = tower || amp ? color(told.optString("song"), 0xffffb347) : dark ? 0xff9eada1 : 0xff58655c;
        if (tower) {
            letters = small = font("handjet", 600);
        } else if (amp) {
            letters = small = font("michroma", 400);
        }
    }

    private static int color(String text, int spare) {
        try {
            return Color.parseColor(text);
        } catch (RuntimeException exc) {
            return spare;
        }
    }

    // Polish letters are in a file of their own.
    private Typeface font(String name, int weight) {
        try {
            FontFamily[] parts = new FontFamily[2];
            for (int part = 0; part < 2; part++) {
                parts[part] = new FontFamily.Builder(new Font.Builder(context.getAssets(), "fonts/" + name + (part == 0 ? "-latin-" : "-latin-ext-") + weight + "-normal.ttf").build()).build();
            }
            return new Typeface.CustomFallbackBuilder(parts[0]).addCustomFallback(parts[1]).setSystemFallback("sans-serif").build();
        } catch (IOException exc) {
            Log.w("Tuneport", "font", exc);
            return Typeface.DEFAULT;
        }
    }

    int ground() {
        return tower ? R.drawable.widget_tower : amp ? R.drawable.widget_amp : dark ? R.drawable.widget_dark : R.drawable.widget_light;
    }

    int screen() {
        return tower ? R.drawable.widget_tower_screen : amp ? R.drawable.widget_amp_screen : android.R.color.transparent;
    }

    int tile() {
        return tower ? R.drawable.widget_tower_key : amp ? R.drawable.widget_amp_key : dark ? R.drawable.widget_dark_key : R.drawable.widget_light_key;
    }

    // ---- the switch over the maps ----

    /** A display with the station, or a round key. */
    Drawable floating(boolean display) {
        if (display && (tower || amp)) {
            return context.getDrawable(screen());
        }
        int[] colors = tower ? new int[]{0xff2a2d32, 0xff141518} : amp ? new int[]{0xffeef1f3, 0xffb1b7bc} : dark ? new int[]{0xff121a14, 0xff121a14} : new int[]{0xffffffff, 0xffffffff};
        GradientDrawable shape = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, colors);
        shape.setCornerRadius((display ? 14 : 24) * dp);
        shape.setStroke(Math.round(dp), tower ? 0xff000000 : amp ? 0xff848c92 : 0x33808080);
        return shape;
    }

    int sign(boolean display) {
        return tower || amp && display ? lit : amp ? ink : accent;
    }

    void dress(TextView view, boolean second) {
        view.setTypeface(letters);
        view.setTextSize(TypedValue.COMPLEX_UNIT_DIP, tower ? 21 : amp ? 12 : 16);
        view.setTextColor(second ? song : lit);
        view.setAllCaps(tower);
    }

    // ---- letters ----

    Bitmap name(String text, float width) {
        return line(tower ? text.toUpperCase(Locale.ROOT) : text, letters, tower ? 21 : amp ? 13 : 16, lit, width);
    }

    Bitmap song(String text, float width) {
        return line(tower ? text.toUpperCase(Locale.ROOT) : text, small, tower ? 16.5f : amp ? 10 : 13, song, width);
    }

    // In one line; a long one gets a little smaller before it is cut.
    private Bitmap line(String text, Typeface face, float size, int color, float width) {
        TextPaint paint = new TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        paint.setTypeface(face);
        paint.setColor(color);
        paint.setTextSize(size * dp);
        float room = width * dp;
        paint.setTextSize(size * dp * Math.max(.78f, Math.min(1, room / Math.max(1, paint.measureText(text)))));
        String cut = TextUtils.ellipsize(text, paint, room, TextUtils.TruncateAt.END).toString();
        if (tower || amp) {
            paint.setShadowLayer(4 * dp, 0, 0, color & 0xffffff | 0x73000000);
        }
        Paint.FontMetrics metrics = paint.getFontMetrics();
        Bitmap made = Bitmap.createBitmap((int) Math.ceil(room), (int) Math.ceil(size * (tower ? 1.12f : 1.25f) * dp), Bitmap.Config.ARGB_8888);
        new Canvas(made).drawText(cut, 0, (made.getHeight() - metrics.ascent - metrics.descent) / 2, paint);
        return made;
    }

    // ---- keys ----

    /** Its width and height are in dp, with the room for the shadow. */
    Bitmap key(int picture, int width, int height, boolean main) {
        Bitmap made = Bitmap.createBitmap(Math.round(width * dp), Math.round(height * dp), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(made);
        canvas.scale(dp, dp);
        float across = width / 2f;
        float down = height / 2f;
        if (main && !tower) {
            circle(canvas, across, down, Math.min(across, down) - (amp ? 6 : 2));
        } else if (tower || amp) {
            plate(canvas, 2, 2, width - 2, height - 3, main);
        }
        Drawable icon = context.getDrawable(picture).mutate();
        icon.setTint(!main ? ink : tower ? lit : amp ? ink : onAccent);
        float side = main ? 26 : 23;
        icon.setBounds(0, 0, 240, 240);
        canvas.translate(across - side / 2, (tower || amp) && !(amp && main) ? down - .5f - side / 2 : down - side / 2);
        canvas.scale(side / 240, side / 240);
        icon.draw(canvas);
        return made;
    }

    private void plate(Canvas canvas, float left, float top, float right, float bottom, boolean main) {
        float round = tower ? 4.8f : 6.4f;
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(tower ? 0xff0b0c0d : 0xff848c92);
        paint.setShadowLayer(1.5f, 0, 1, tower ? 0xaa000000 : 0x55000000);
        canvas.drawRoundRect(left - 1, top - 1, right + 1, bottom + 1, round + 1, round + 1, paint);
        paint.clearShadowLayer();
        // The edges: the light above, the shade below, and the key itself between them.
        paint.setColor(tower ? 0xff6a6c71 : 0xffffffff);
        canvas.drawRoundRect(left, top, right, bottom, round, round, paint);
        if (tower) {
            paint.setColor(0xff0f1011);
            canvas.drawRoundRect(left, top + 1, right, bottom, round, round, paint);
        }
        int[] colors = !tower ? new int[]{0xffeef1f3, 0xffc8cdd1, 0xffb1b7bc} : main ? new int[]{0xff2a2d32, 0xff212327, 0xff181a1d} : new int[]{0xff45484e, 0xff2b2d31, 0xff232528};
        paint.setColor(0xff000000);
        paint.setShader(new LinearGradient(0, top, 0, bottom, colors, new float[]{0, tower && !main ? .55f : .5f, 1}, Shader.TileMode.CLAMP));
        canvas.drawRoundRect(left, top + 1, right, bottom - (tower ? 1 : 0), round, round, paint);
    }

    // The turned aluminium of an amplifier, or a circle in the chosen colour.
    private void circle(Canvas canvas, float across, float down, float radius) {
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        if (amp) {
            paint.setColor(0xffd8dcdf);
            paint.setShadowLayer(2, 0, 1, 0x77000000);
            canvas.drawCircle(across, down, radius + 3.5f, paint);
            paint.clearShadowLayer();
            paint.setColor(0xff848c92);
            canvas.drawCircle(across, down, radius + 1.5f, paint);
            SweepGradient turned = new SweepGradient(across, down, new int[]{0xfff6f8f9, 0xff9ca4aa, 0xffe9edef, 0xff8f979d, 0xffeff2f4, 0xff9fa7ad, 0xfff6f8f9}, null);
            Matrix turn = new Matrix();
            turn.setRotate(-70, across, down);
            turned.setLocalMatrix(turn);
            paint.setColor(0xff000000);
            paint.setShader(turned);
        } else {
            paint.setColor(accent);
        }
        canvas.drawCircle(across, down, radius, paint);
    }

    /** The logo of the station of now, lit around. */
    Bitmap chosen(Bitmap logo) {
        Bitmap made = logo.copy(Bitmap.Config.ARGB_8888, true);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setStyle(Paint.Style.STROKE);
        float line = made.getWidth() * .055f;
        paint.setStrokeWidth(line);
        paint.setColor(amp ? 0xff8a3d12 : accent);
        float round = made.getWidth() * .08f;
        new Canvas(made).drawRoundRect(line / 2, line / 2, made.getWidth() - line / 2, made.getHeight() - line / 2, round, round, paint);
        return made;
    }
}
