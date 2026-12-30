package pl.domowe.tuneport;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.PixelFormat;
import android.graphics.drawable.Drawable;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.media3.common.MediaItem;
import androidx.media3.common.util.UnstableApi;

/** A small switch over the maps opened from the LCD: a touch leads back to it. It can be moved, and remembers its place upright and lying. */
@UnstableApi
@SuppressLint("ViewConstructor") // made only here
final class WayBack extends LinearLayout {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final int LATER = 700; // ms, until the maps have covered the LCD
    private static final int EDGE = 8; // dp
    private static final int BELOW = 118; // dp: under the directions of the maps when upright
    @SuppressLint("StaticFieldLeak") // holds only the context of the application, and goes away with the radio
    private static WayBack shown;

    private final WindowManager windows;
    private final WindowManager.LayoutParams place;
    private final SharedPreferences places;
    private final boolean display; // the station, not only a key
    private final boolean wide; // the song beside it
    private final TextView name;
    private final TextView song;
    private final ImageView rest; // pause and play at the end of the display, or null
    private float fromX;
    private float fromY;
    private int startX;
    private int startY;
    private boolean moved;

    static void show(Context context, String look, boolean withSong, boolean withKey) {
        Context app = context.getApplicationContext();
        hide();
        MAIN.postDelayed(() -> {
            if (!Car.allowed(app) || PlayerService.now() == null) {
                return;
            }
            try {
                WayBack made = new WayBack(app, look, withSong, withKey);
                made.windows.addView(made, made.place);
                shown = made;
            } catch (RuntimeException exc) {
                Log.w("Tuneport", "way back", exc);
            }
        }, LATER);
    }

    static void hide() {
        MAIN.removeCallbacksAndMessages(null);
        if (shown != null) {
            shown.windows.removeView(shown);
            shown = null;
        }
    }

    /** Another song or station, or a pause. */
    static void tell() {
        if (shown != null) {
            shown.write();
            if (shown.display && !shown.wide && !shown.moved) { // as wide as the name, and not under a finger
                shown.settle();
                shown.windows.updateViewLayout(shown, shown.place);
            }
        }
    }

    private WayBack(Context context, String kind, boolean withSong, boolean withKey) {
        super(context);
        windows = context.getSystemService(WindowManager.class);
        places = context.getSharedPreferences("wayback", Context.MODE_PRIVATE);
        display = !kind.equals("pill") && !kind.equals("round");
        wide = display && withSong;
        Look look = new Look(context);
        setGravity(Gravity.CENTER);
        setMinimumHeight(dp(48));
        setMinimumWidth(dp(48));
        setElevation(dp(4));
        setBackground(look.floating(display));
        setContentDescription(Words.of(context, "Wróć do radia", "Back to the radio"));
        ImageView icon = new ImageView(context);
        Drawable radio = context.getDrawable(R.drawable.tab_radio).mutate();
        radio.setTint(look.sign(display));
        icon.setImageDrawable(radio);
        addView(icon, new LayoutParams(dp(24), dp(24)));
        name = letters(look, false);
        song = letters(look, true);
        if (!kind.equals("round")) {
            setPadding(dp(14), 0, dp(16), 0);
            addView(name, new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT));
        }
        if (wide) {
            addView(song, new LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
        }
        rest = display && withKey ? new ImageView(context) : null;
        if (rest != null) {
            setPadding(dp(14), 0, 0, 0);
            View line = new View(context);
            line.setBackgroundColor(look.sign(true) & 0xffffff | 0x40000000);
            LayoutParams thin = new LayoutParams(dp(1), LayoutParams.MATCH_PARENT);
            thin.leftMargin = dp(12);
            addView(line, thin);
            rest.setScaleType(ImageView.ScaleType.CENTER);
            rest.setColorFilter(look.sign(true));
            rest.setOnClickListener((key) -> PlayerService.press());
            addView(rest, new LayoutParams(dp(56), LayoutParams.MATCH_PARENT));
        }
        if (!display) {
            name.setText("RADIO");
            name.setTextColor(look.sign(false));
        }
        place = new WindowManager.LayoutParams(LayoutParams.WRAP_CONTENT, dp(48), WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL, PixelFormat.TRANSLUCENT);
        place.gravity = Gravity.TOP | Gravity.LEFT;
        write();
        settle();
    }

    private TextView letters(Look look, boolean song) {
        TextView view = new TextView(getContext());
        view.setSingleLine(); // before the capitals, or it takes them away
        look.dress(view, song);
        view.setEllipsize(TextUtils.TruncateAt.END);
        view.setPadding(dp(10), 0, 0, 0);
        return view;
    }

    private void write() {
        PlayerService.Now now = PlayerService.now();
        if (!display || now == null) {
            return;
        }
        MediaItem item = now.item();
        boolean radio = PlayerService.isRadio(item);
        String title = String.valueOf(item.mediaMetadata.title);
        String station = String.valueOf(item.mediaMetadata.station);
        name.setText(radio ? station : title);
        if (rest != null) {
            rest.setImageResource(now.playing() ? R.drawable.widget_pause : R.drawable.widget_play);
            rest.setContentDescription(now.playing() ? Words.of(getContext(), "Pauza", "Pause") : Words.of(getContext(), "Graj", "Play"));
        }
        song.setText(!radio ? item.mediaMetadata.artist : Songs.isSong(title, station) ? title : "");
    }

    private boolean lying() {
        DisplayMetrics screen = getResources().getDisplayMetrics();
        return screen.widthPixels > screen.heightPixels;
    }

    // Where the listener has left it, else under the directions of the maps, and beside them when the phone lies.
    private void settle() {
        DisplayMetrics screen = getResources().getDisplayMetrics();
        boolean lying = lying();
        int room = screen.widthPixels - 2 * dp(EDGE);
        if (display) {
            int most = Math.min(dp(lying ? 380 : 420), lying ? room / 2 : room);
            place.width = wide ? most : LayoutParams.WRAP_CONTENT;
            name.setMaxWidth(most * (wide && rest != null ? 2 : 3) / 5);
        }
        measure(MeasureSpec.makeMeasureSpec(room, MeasureSpec.AT_MOST), MeasureSpec.makeMeasureSpec(dp(48), MeasureSpec.EXACTLY));
        int across = wide ? place.width : getMeasuredWidth();
        String side = lying ? "lying" : "upright";
        place.x = Math.round(places.getFloat(side + "X", -1) * screen.widthPixels);
        place.y = Math.round(places.getFloat(side + "Y", -1) * screen.heightPixels);
        if (place.x < 0) {
            place.x = lying ? screen.widthPixels - across - dp(EDGE) : (screen.widthPixels - across) / 2;
            place.y = dp(lying ? EDGE : BELOW);
        }
        keepIn(across);
    }

    private void keepIn(int across) {
        DisplayMetrics screen = getResources().getDisplayMetrics();
        place.x = Math.max(0, Math.min(screen.widthPixels - across, place.x));
        place.y = Math.max(0, Math.min(screen.heightPixels - dp(48), place.y));
    }

    @Override
    protected void onConfigurationChanged(Configuration now) {
        super.onConfigurationChanged(now);
        MAIN.post(() -> {
            if (shown == this) {
                settle();
                windows.updateViewLayout(this, place);
            }
        });
    }

    @Override
    public boolean onInterceptTouchEvent(MotionEvent event) {
        return true;
    }

    @Override
    @SuppressLint("ClickableViewAccessibility") // performClick is called below
    public boolean onTouchEvent(MotionEvent event) {
        float across = event.getRawX() - fromX;
        float down = event.getRawY() - fromY;
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                fromX = event.getRawX();
                fromY = event.getRawY();
                startX = place.x;
                startY = place.y;
                moved = false;
                return true;
            case MotionEvent.ACTION_MOVE:
                moved |= Math.hypot(across, down) > 2 * ViewConfiguration.get(getContext()).getScaledTouchSlop(); // a car shakes
                if (moved) {
                    place.x = startX + Math.round(across);
                    place.y = startY + Math.round(down);
                    keepIn(getWidth());
                    windows.updateViewLayout(this, place);
                }
                return true;
            case MotionEvent.ACTION_UP:
                if (moved) {
                    DisplayMetrics screen = getResources().getDisplayMetrics();
                    String side = lying() ? "lying" : "upright";
                    places.edit().putFloat(side + "X", (float) place.x / screen.widthPixels).putFloat(side + "Y", (float) place.y / screen.heightPixels).apply();
                    moved = false;
                } else if (rest != null && event.getX() >= rest.getLeft()) {
                    rest.performClick();
                } else {
                    performClick();
                }
                return true;
            default:
                return super.onTouchEvent(event);
        }
    }

    @Override
    public boolean performClick() {
        super.performClick();
        getContext().startActivity(new Intent(getContext(), Screen.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        return true;
    }

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }
}
