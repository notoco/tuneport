package pl.domowe.tuneport;

import android.Manifest;
import android.annotation.TargetApi;
import android.app.Activity;
import android.app.NotificationManager;
import android.app.ActivityManager;
import android.app.KeyguardManager;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.RectF;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.util.Log;
import android.util.Size;
import android.view.HapticFeedbackConstants;
import android.view.OrientationEventListener;
import android.view.View;
import android.view.DisplayCutout;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * One WebView showing the bundled page, on the fake origin app.local. Assets come from the APK; besides them:
 * /guide the programme of the stations, /fetch?url= text from the services in HOSTS, /logo?url= a picture from the net, /art?folder=&id= the cover of a record.
 * The sound is in PlayerService, driven through a MediaController.
 */
@UnstableApi
public class Screen extends Activity {
    private static final String TAG = "Tuneport";
    private static final String GROUND = "ground"; // the colour behind the page the last time
    private static final String HOME = "https://app.local/index.html";
    private static final List<String> HOSTS = List.of("raw.githubusercontent.com", "api.github.com", "api.deezer.com", "itunes.apple.com", "lrclib.net");
    private static final String AUDIO = Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
    private static final int PICK_BACKUP = 1;
    private static final int ASK_MUSIC = 2;
    private static final int ASK_BLUETOOTH = 3;
    private static final int ASK_NOTES = 4;
    private static final int TEXT_LIMIT = 12_000_000;
    static final int PICTURE_LIMIT = 4_000_000;

    private volatile boolean waking; // opened by the alarm clock
    private volatile boolean inCar; // opened by the connection with the car
    private boolean shown; // between onStart and onStop
    private Turning turning;
    private boolean whole; // the page fills the screen as a display
    private boolean withKeys; // the display leaves Android its keys
    private boolean pale; // the case of the display is of light metal
    private boolean onCase; // Android's keys lie on that case, not under the page
    private boolean dark = true; // the page is dark
    private WebView web;
    private FrameLayout root;
    private ListenableFuture<MediaController> connecting;
    private MediaController player;
    private volatile String told = "{\"id\":null}"; // the last state given to the page
    private boolean askedInSettings;
    private volatile boolean askedFront;
    private volatile boolean askedLight;
    private volatile Back afterHiding; // null: no switch then
    private String lcdOnLock = ""; // "", "car" or "always", and "" again when the page shows anything but the display
    private boolean overLock; // the display stays over the lock

    private final CarVolume carVolume = new CarVolume();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        wakeFor(getIntent());
        web = new WebView(this);
        root = new FrameLayout(this);
        root.addView(web);
        int ground = getSharedPreferences("options", MODE_PRIVATE).getInt(GROUND, 0xff17181b);
        root.setBackgroundColor(ground);
        web.setBackgroundColor(ground); // until the page is there
        root.setOnApplyWindowInsetsListener((View view, WindowInsets insets) -> {
            if (Build.VERSION.SDK_INT < 30) {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
                return insets.consumeSystemWindowInsets();
            }
            Insets taken = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            // The case of the display goes to the very sides, under the camera too; the page keeps its keys and its pane off them.
            int strip = whole && taken.left + taken.right == 0 ? taken.top : 0; // upright the camera is over the display
            view.setPadding(whole ? 0 : taken.left, taken.top - strip, whole ? 0 : taken.right, taken.bottom);
            float dense = getResources().getDisplayMetrics().density;
            RectF eye = whole ? camera(insets) : new RectF();
            web.evaluateJavascript("window.setSides?.(" + (whole ? taken.left / dense : 0) + "," + (whole ? taken.right / dense : 0) + ","
                    + eye.centerX() / dense + "," + (eye.top - taken.top + strip) / dense + "," + eye.height() / dense + "," + strip / dense + ")", null);
            onCase = whole && insets.getInsets(WindowInsets.Type.navigationBars()).bottom == 0;
            colourKeys();
            return WindowInsets.CONSUMED;
        });
        setContentView(root);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarContrastEnforced(false);

        // Only the test build (./build.sh test) can be driven from a computer.
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        web.setWebViewClient(new Client());
        // Only the app's own page runs in this WebView, so the bridge is safe.
        web.addJavascriptInterface(new Bridge(), "App");
        Updates.listener = (news) -> runOnUiThread(() -> {
            if (web != null) {
                web.evaluateJavascript("window.updateTold?.('" + news + "')", null);
            }
        });
        Car.left = () -> runOnUiThread(() -> {
            if (inCar && !waking) {
                inCar = false;
                setShowWhenLocked(false);
                setTurnScreenOn(false);
                turnInCar();
            }
        });
        web.loadUrl(HOME);
        web.requestFocus(); // the lit frame shows only in a chosen window

        connecting = new MediaController.Builder(this, new SessionToken(this, new ComponentName(this, PlayerService.class))).buildAsync();
        connecting.addListener(() -> {
            try {
                player = connecting.get();
            } catch (Exception exc) {
                Log.w(TAG, "player", exc);
                return;
            }
            player.addListener(new Player.Listener() {
                @Override
                public void onEvents(Player changed, Player.Events events) {
                    // While the sound fades the volume changes many times a second.
                    if (events.size() > 1 || !events.contains(Player.EVENT_VOLUME_CHANGED)) {
                        tell();
                        watchLock();
                    }
                }
            });
            tell();
        }, getMainExecutor());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (wakeFor(intent)) {
            web.evaluateJavascript("window.alarmRings?.()", null);
        } else if (inCar && intent.getBooleanExtra(Car.FRONT, false)) {
            web.evaluateJavascript("window.carCame?.()", null);
        }
    }

    // The alarm clock lights the screen and shows the LCD over the lock, until it is answered.
    private boolean wakeFor(Intent intent) {
        waking = intent != null && intent.getBooleanExtra(Alarms.SCREEN, false) && Alarms.on(this);
        inCar = Car.came(this) && (inCar || intent != null && intent.getBooleanExtra(Car.FRONT, false)); // also when opened again on the way, from the notification
        if (waking || inCar) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
        turnInCar();
        return waking;
    }

    // In a car the screen turns with the phone, also over the lock and after it has been put in its holder.
    private void turnInCar() {
        if (!inCar) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        } else if (turning == null || !turning.running) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR); // until the first reading, and on a tablet
        }
        boolean needed = inCar && shown && getResources().getConfiguration().smallestScreenWidthDp < 600;
        if (needed && turning == null) {
            turning = new Turning();
        }
        if (turning != null) {
            turning.run(needed);
        }
    }

    /**
     * Android asks a sensor that speaks only when the phone is turned. On some phones it stays silent after the screen has been
     * woken up, so a phone that already lay in its holder was taken for an upright one for the whole way. This one reads all the time.
     */
    private final class Turning extends OrientationEventListener {
        private static final int NEAR = 30; // degrees from a side of the phone; between them the screen stays as it is
        private static final int SURE = 3; // readings in a row, about half a second: a bump on the road is no turn
        private boolean running;
        private int side = -1;
        private int seen;

        Turning() {
            super(Screen.this);
        }

        void run(boolean needed) {
            if (needed == running) {
                return;
            }
            running = needed && canDetectOrientation();
            side = -1;
            if (running) {
                enable();
            } else {
                disable();
            }
        }

        @Override
        public void onOrientationChanged(int degrees) {
            if (!running || degrees == ORIENTATION_UNKNOWN) { // it lies flat
                return;
            }
            int nearest = (degrees + 45) / 90 % 4;
            int off = Math.abs(degrees - nearest * 90);
            if (Math.min(off, 360 - off) > NEAR) {
                return;
            }
            seen = nearest == side ? seen + 1 : 1;
            side = nearest;
            if (seen == SURE) {
                setRequestedOrientation(switch (side) {
                    case 1 -> ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE;
                    case 2 -> ActivityInfo.SCREEN_ORIENTATION_REVERSE_PORTRAIT;
                    case 3 -> ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE;
                    default -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
                });
            }
        }
    }

    private void tell() {
        try {
            MediaItem item = player.getCurrentMediaItem();
            JSONObject state = new JSONObject();
            state.put("ready", true);
            state.put("id", item == null ? JSONObject.NULL : item.mediaId);
            boolean radio = PlayerService.isRadio(item);
            int stage = player.getPlaybackState();
            boolean failed = player.getPlayerError() != null && !PlayerService.retrying;
            state.put("muted", PlayerService.muted);
            state.put("error", failed);
            state.put("playing", player.getPlayWhenReady() && !failed && stage != Player.STATE_ENDED);
            state.put("waiting", stage == Player.STATE_BUFFERING || PlayerService.retrying);
            MediaMetadata about = item == null ? MediaMetadata.EMPTY : item.mediaMetadata;
            state.put("song", radio && about.artist != null ? about.title : "");
            Uri art = about.artworkUri;
            state.put("art", Pictures.is(art, "song") ? art.getQueryParameter("url") : "");
            state.put("next", player.hasNextMediaItem());
            state.put("previous", player.hasPreviousMediaItem());
            state.put("position", Math.max(0, player.getCurrentPosition()));
            state.put("duration", radio || player.getDuration() == C.TIME_UNSET ? 0 : player.getDuration());
            told = state.toString();
            web.evaluateJavascript("window.playerState?.(" + told + ")", null);
        } catch (JSONException exc) {
            Log.w(TAG, "state", exc);
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        shown = true;
        turnInCar();
        carVolume.listen(this);
        WayBack.hide();
    }

    @Override
    protected void onStop() {
        super.onStop();
        shown = false;
        turnInCar();
        carVolume.stop(this);
        // Hidden while it plays: a switch that leads back. Not when only the screen went dark, as the app is still there after it.
        PlayerService.Now now = PlayerService.now();
        boolean playing = now != null && now.playing();
        Back back = afterHiding;
        if (!getSystemService(PowerManager.class).isInteractive()) {
            keepOverLock(belongsOverLock());
        } else if (back != null && playing && (!back.onlyInCar || Car.near())) {
            WayBack.show(this, back.look, back.song, back.key);
        }
    }

    // The screen that goes dark on the display while it plays lights up with it, without unlocking. Android has to know it
    // before the screen goes dark: told only then, it had the lock over the display already.
    private boolean belongsOverLock() {
        PlayerService.Now now = PlayerService.now();
        return now != null && now.playing() && (lcdOnLock.equals("always") || lcdOnLock.equals("car") && Car.near());
    }

    private void watchLock() {
        if (belongsOverLock()) {
            keepOverLock(true);
        } else if (lcdOnLock.isEmpty() || !getSystemService(KeyguardManager.class).isKeyguardLocked()) { // a pause over the lock leaves it there
            keepOverLock(false);
        }
    }

    private void keepOverLock(boolean on) {
        if (on != overLock) {
            overLock = on;
            if (!waking && !inCar) { // these two have the same for themselves
                setShowWhenLocked(on);
            }
        }
    }

    private record Back(boolean onlyInCar, String look, boolean song, boolean key) {
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (player != null) {
            tell();
        }
        if (askedFront) {
            askedFront = false;
            web.evaluateJavascript("window.frontAsked?.()", null);
        }
        if (askedLight) {
            askedLight = false;
            web.evaluateJavascript("window.lightAsked?.()", null);
        }
        if (askedInSettings) {
            askedInSettings = false;
            web.evaluateJavascript("window.musicChanged?.()", null);
        }
    }

    // Back from the shade, where the alarm may have been turned off.
    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) {
            web.evaluateJavascript("window.lookAtAlarm?.()", null);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
    }

    @Override
    protected void onDestroy() {
        Updates.listener = null;
        Car.left = null;
        // Taken off the list of open apps. The service is told too, but on one phone it once played on.
        if (!isChangingConfigurations() && !listed()) {
            PlayerService.halt();
        }
        MediaController.releaseFuture(connecting);
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }

    // "Back" of older Androids closes this screen too, but leaves the app on the list, and then it plays on.
    private boolean listed() {
        for (ActivityManager.AppTask task : getSystemService(ActivityManager.class).getAppTasks()) {
            if (task.getTaskInfo().taskId == getTaskId()) {
                return true;
            }
        }
        return false;
    }

    @Override
    public void onConfigurationChanged(Configuration changed) {
        super.onConfigurationChanged(changed);
        web.evaluateJavascript("applyOptions()", null);
    }

    /** Android's keys are dark on what is light. */
    @TargetApi(30)
    private void colourKeys() {
        int flag = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        getWindow().getInsetsController().setSystemBarsAppearance((onCase ? pale : !dark) ? flag : 0, flag);
    }

    /** Where the camera is on the screen; empty when there is none, or it is not told. */
    @TargetApi(30)
    private static RectF camera(WindowInsets insets) {
        RectF place = new RectF();
        DisplayCutout cutout = insets.getDisplayCutout();
        if (cutout != null && Build.VERSION.SDK_INT >= 31 && cutout.getCutoutPath() != null) {
            cutout.getCutoutPath().computeBounds(place, true); // the hole itself; the rectangles below reach to the side of the screen
        } else if (cutout != null && !cutout.getBoundingRects().isEmpty()) {
            place.set(cutout.getBoundingRects().get(0));
        }
        return place;
    }

    /** Has Android its three keys on the screen; with gestures there is only a line, which is better hidden. */
    @TargetApi(30)
    private boolean hasKeys() {
        WindowInsets insets = root.getRootWindowInsets();
        Insets keys = insets == null ? Insets.NONE : insets.getInsetsIgnoringVisibility(WindowInsets.Type.tappableElement());
        return keys.left + keys.right + keys.bottom > 0;
    }

    @Override
    public void onBackPressed() {
        if (whole) {
            // This screen may have come by itself, and WebView may pass over a page that no touch opened.
            web.evaluateJavascript("goBack()", null);
        } else if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] names, int[] results) {
        boolean given = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (request == ASK_BLUETOOTH && given) {
            web.evaluateJavascript("window.bluetoothGiven?.()", null);
        } else if (request == ASK_BLUETOOTH && results.length > 0 && !shouldShowRequestPermissionRationale(names[0])) {
            startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
        }
        if (request == ASK_NOTES && given) {
            web.evaluateJavascript("window.notesGiven?.()", null);
        } else if (request == ASK_NOTES && results.length > 0 && !shouldShowRequestPermissionRationale(names[0])) {
            startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
        }
        if (request != ASK_MUSIC) {
            return;
        }
        if (!given && !shouldShowRequestPermissionRationale(AUDIO)) {
            // Refused twice: Android does not ask any more, only its settings can change that.
            askedInSettings = true;
            startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
            return;
        }
        web.evaluateJavascript("window.musicChanged?.()", null);
    }

    private void toast(String text) {
        runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_LONG).show());
    }

    private boolean musicGranted() {
        return checkSelfPermission(AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    private class Bridge {
        @JavascriptInterface
        public String version() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (PackageManager.NameNotFoundException exc) {
                return "";
            }
        }

        @JavascriptInterface
        public boolean tv() {
            // Many boxes have the Android of a phone, so what they lack counts too.
            Configuration device = getResources().getConfiguration();
            return getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK) || (device.uiMode & Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION
                    || device.touchscreen == Configuration.TOUCHSCREEN_NOTOUCH;
        }

        // Tells the page how it goes by window.updateTold.
        @JavascriptInterface
        public void update(String address) {
            Updates.install(getApplicationContext(), address);
        }

        @JavascriptInterface
        public boolean nightMode() {
            return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        }

        // The page's background behind the system bars, with icons that can be seen on it.
        @JavascriptInterface
        public void bars(boolean night, int ground) {
            int color = 0xff000000 | ground;
            getSharedPreferences("options", MODE_PRIVATE).edit().putInt(GROUND, color).apply();
            runOnUiThread(() -> {
                dark = night;
                root.setBackgroundColor(color);
                web.setBackgroundColor(color);
                getWindow().setStatusBarColor(color);
                if (Build.VERSION.SDK_INT < 30) {
                    root.setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
                    return;
                }
                int flag = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
                getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : flag, flag);
                colourKeys();
            });
        }

        // The language of the page, "pl" or "en", at each opening.
        @JavascriptInterface
        public void speak(String language) {
            SharedPreferences options = getSharedPreferences("options", MODE_PRIVATE);
            if (!language.equals(options.getString(Words.LANGUAGE, ""))) {
                options.edit().putString(Words.LANGUAGE, language).apply();
                Widget.show(Screen.this);
            }
        }

        // Where the sound goes: "bluetooth", "headphones" or "speaker".
        @JavascriptInterface
        public String output() {
            AudioManager audio = getSystemService(AudioManager.class);
            List<AudioDeviceInfo> devices = Build.VERSION.SDK_INT >= 33
                    ? audio.getAudioDevicesForAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    : List.of(audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS));
            String found = "speaker";
            for (AudioDeviceInfo device : devices) {
                switch (device.getType()) {
                    case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:
                    case AudioDeviceInfo.TYPE_BLE_HEADSET:
                    case AudioDeviceInfo.TYPE_BLE_SPEAKER:
                    case AudioDeviceInfo.TYPE_BLE_BROADCAST:
                    case AudioDeviceInfo.TYPE_HEARING_AID:
                        return "bluetooth";
                    case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
                    case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                    case AudioDeviceInfo.TYPE_USB_HEADSET:
                    case AudioDeviceInfo.TYPE_USB_DEVICE:
                    case AudioDeviceInfo.TYPE_LINE_ANALOG:
                        found = "headphones";
                        break;
                    default:
                }
            }
            return found;
        }

        // The charge of the phone: {charge, charging}.
        @JavascriptInterface
        public String battery() throws JSONException {
            Intent battery = Car.battery(Screen.this);
            if (battery == null || !battery.getBooleanExtra(BatteryManager.EXTRA_PRESENT, true)) {
                return "null"; // a TV
            }
            return new JSONObject().put("charge", battery.getIntExtra(BatteryManager.EXTRA_LEVEL, 0) / (double) battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100))
                    .put("charging", battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0).toString();
        }

        @JavascriptInterface
        public String volume() throws JSONException {
            if (carVolume.step >= 0 && output().equals("bluetooth")) {
                return new JSONObject().put("step", carVolume.step).put("steps", carVolume.steps).toString();
            }
            AudioManager audio = getSystemService(AudioManager.class);
            return new JSONObject().put("step", audio.getStreamVolume(AudioManager.STREAM_MUSIC)).put("steps", audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)).toString();
        }

        @JavascriptInterface
        public String format() throws JSONException {
            return PlayerService.format();
        }

        @JavascriptInterface
        public void phone() {
            try {
                startActivity(new Intent(Intent.ACTION_DIAL));
            } catch (RuntimeException exc) {
                toast(Words.of(Screen.this, "Nie znalazłem telefonu", "No phone app found"));
            }
        }

        // The app with maps chosen in the settings: "google" or "mapy".
        @JavascriptInterface
        public void map(String which) {
            Intent open = getPackageManager().getLaunchIntentForPackage(which.equals("mapy") ? "cz.seznam.mapy" : "com.google.android.apps.maps");
            if (open == null) {
                toast(Words.of(Screen.this, "Nie ma tych map w telefonie", "These maps are not on the phone"));
                runOnUiThread(WayBack::hide);
                return;
            }
            startActivity(open);
        }

        // Asked just before the maps are opened: a switch over them that leads back here.
        @JavascriptInterface
        public void wayBack(boolean onlyInCar, String look, boolean song, boolean key) {
            if (!onlyInCar || Car.near()) {
                runOnUiThread(() -> WayBack.show(Screen.this, look, song, key));
            }
        }

        /** The switch after the app is hidden: "", "car" or "always", and its look. */
        @JavascriptInterface
        public void wayBackHide(String when, String look, boolean song, boolean key) {
            afterHiding = when.isEmpty() ? null : new Back(when.equals("car"), look, song, key);
        }

        /** When the display stays over the lock; anything else of the app never does, so leaving the display locks the phone again. */
        @JavascriptInterface
        public void lcdOnLock(String when) {
            runOnUiThread(() -> {
                lcdOnLock = when;
                watchLock();
            });
        }

        /** Whether the app may come to the front by itself. */
        @JavascriptInterface
        public boolean mayFront() {
            return Car.allowed(Screen.this);
        }

        // Switched on without the consent, it opens the place in the settings of Android where it is given.
        @JavascriptInterface
        public void front(boolean on) {
            getSharedPreferences("options", MODE_PRIVATE).edit().putBoolean(Car.FRONT, on).apply();
            if (on) {
                askFront();
            }
        }

        // The consent to come to the front and to show the switch over the maps is the same one.
        @JavascriptInterface
        public void askFront() {
            if (!mayFront()) {
                askedFront = true;
                startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.fromParts("package", getPackageName(), null)));
            }
        }

        /** Does Android keep that consent locked for an app installed from a file, until it is unlocked on the page of the app. */
        @JavascriptInterface
        public boolean locksFront() {
            return Build.VERSION.SDK_INT >= 35;
        }

        @JavascriptInterface
        public void aboutApp() {
            askedFront = true;
            startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
        }

        /** May the alarm clock light the screen; since Android 14 it can be taken away. */
        @JavascriptInterface
        public boolean mayLight() {
            return Build.VERSION.SDK_INT < 34 || getSystemService(NotificationManager.class).canUseFullScreenIntent();
        }

        @JavascriptInterface
        public void askLight() {
            if (!mayLight()) {
                askedLight = true;
                startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.fromParts("package", getPackageName(), null)));
            }
        }

        @JavascriptInterface
        public boolean inCar() {
            return inCar;
        }

        @JavascriptInterface
        public String state() {
            return told;
        }

        @JavascriptInterface
        public void play(String json, int index, double position) {
            List<MediaItem> items;
            try {
                items = PlayerService.items(Screen.this, json);
            } catch (JSONException exc) {
                Log.w(TAG, "play", exc);
                return;
            }
            PlayerService.remember(Screen.this, json, index);
            onPlayer(() -> {
                player.setMediaItems(items, index, position > 0 ? (long) position : C.TIME_UNSET);
                player.prepare();
                player.play();
            });
        }

        @JavascriptInterface
        public void toggle() {
            onPlayer(() -> {
                if (player.getPlayWhenReady() && player.getPlaybackState() != Player.STATE_ENDED) {
                    player.pause();
                    return;
                }
                if (player.getPlaybackState() == Player.STATE_ENDED) {
                    player.seekToDefaultPosition(0); // the record from the start
                } else if (player.getPlaybackState() == Player.STATE_IDLE) {
                    player.prepare();
                }
                player.play();
            });
        }

        // Silence for the sound of the laser.
        @JavascriptInterface
        public void hush() {
            onPlayer(() -> player.pause());
        }

        @JavascriptInterface
        public void next() {
            onPlayer(() -> {
                player.seekToNextMediaItem();
                wake();
            });
        }

        // The button goes first to the beginning of the song; a swipe always to the one before.
        @JavascriptInterface
        public void before() {
            onPlayer(() -> {
                player.seekToPreviousMediaItem();
                wake();
            });
        }

        @JavascriptInterface
        public void previous() {
            onPlayer(() -> {
                player.seekToPrevious();
                wake();
            });
        }

        @JavascriptInterface
        public void seek(double place) {
            onPlayer(() -> player.seekTo((long) place));
        }

        // What the player has to know also when the page is closed.
        @JavascriptInterface
        public void options(boolean light, boolean level, boolean songCovers, boolean shuffle, int repeat, String sound, boolean timeShift, boolean stock, boolean recording) {
            getSharedPreferences("options", MODE_PRIVATE).edit().putBoolean(PlayerService.SAVE_DATA, light).putBoolean(PlayerService.LEVEL, level)
                    .putBoolean(PlayerService.SONG_COVERS, songCovers).putBoolean(PlayerService.SHUFFLE, shuffle).putInt(PlayerService.REPEAT, repeat)
                    .putString(PlayerService.SOUND, sound).putBoolean(PlayerService.TIME_SHIFT, timeShift).putBoolean(PlayerService.STOCK, stock)
                    .putBoolean(PlayerService.RECORDING, recording).apply();
            Widget.show(Screen.this);
        }

        // [ms behind the live sound, ms it can go back], or "" when it cannot.
        @JavascriptInterface
        public String shifted() {
            long[] told = PlayerService.shifted;
            return told == null ? "" : "[" + told[0] + "," + told[1] + "]";
        }

        @JavascriptInterface
        public int stocked() {
            return PlayerService.stocked;
        }

        @JavascriptInterface
        public void shift(double behind) {
            onPlayer(() -> PlayerService.shift((long) behind));
        }

        // Paired devices that play sound: [[address, name], …], or null when Android has to be asked first.
        @JavascriptInterface
        public String devices() {
            if (Build.VERSION.SDK_INT >= 31 && checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> requestPermissions(new String[] {Manifest.permission.BLUETOOTH_CONNECT}, ASK_BLUETOOTH));
                return "null";
            }
            JSONArray found = new JSONArray();
            BluetoothAdapter adapter = getSystemService(BluetoothManager.class).getAdapter();
            for (BluetoothDevice device : adapter == null ? Set.<BluetoothDevice>of() : adapter.getBondedDevices()) {
                BluetoothClass kind = device.getBluetoothClass();
                // A computer may be a loudspeaker too, and says so among its services.
                if (kind == null || kind.getMajorDeviceClass() == BluetoothClass.Device.Major.AUDIO_VIDEO || kind.hasService(BluetoothClass.Service.RENDER)) {
                    found.put(new JSONArray().put(device.getAddress()).put(String.valueOf(device.getName())));
                }
            }
            return found.toString();
        }

        /** May it show notifications; if not, the user is asked, and notesGiven() tells the page. */
        @JavascriptInterface
        public boolean mayTell() {
            boolean given = Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
            if (!given) {
                runOnUiThread(() -> requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTES));
            }
            return given;
        }

        @JavascriptInterface
        public boolean alarmTurnedOff() {
            return Alarms.turnedOff(Screen.this);
        }

        @JavascriptInterface
        public boolean alarming() {
            return waking;
        }

        // The page left the LCD of the alarm: a locked phone is locked again.
        @JavascriptInterface
        public void alarmDone() {
            runOnUiThread(() -> {
                waking = false;
                setShowWhenLocked(false);
                setTurnScreenOn(false);
                if (getSystemService(KeyguardManager.class).isKeyguardLocked()) {
                    moveTaskToBack(true);
                }
            });
        }

        @JavascriptInterface
        public void answerAlarm(boolean later) {
            Alarms.answer(getApplicationContext(), later);
        }

        @JavascriptInterface
        public void alarms(String json) {
            runOnUiThread(() -> Alarms.set(getApplicationContext(), json));
        }

        @JavascriptInterface
        public void playAfter(String address) {
            getSharedPreferences("options", MODE_PRIVATE).edit().putString(PlayerService.CAR, address).apply();
        }

        @JavascriptInterface
        public boolean radioIcon() {
            return Icons.radio(Screen.this);
        }

        @JavascriptInterface
        public void chooseIcon(boolean radio) {
            Icons.choose(Screen.this, radio);
        }

        @JavascriptInterface
        public void carVolume(int part) {
            getSharedPreferences("options", MODE_PRIVATE).edit().putInt(Car.VOLUME, part).apply();
        }

        // The lists for the car: "stations" or "own", see Library.
        @JavascriptInterface
        public void library(String name, String json) {
            new Thread(() -> {
                try {
                    Library.keep(Screen.this, name, json);
                    runOnUiThread(PlayerService::libraryChanged);
                    Widget.show(Screen.this);
                } catch (IOException exc) {
                    Log.w(TAG, "library", exc);
                }
            }).start();
        }

        // What plays may have been chosen in the car: {items, index}.
        @JavascriptInterface
        public String last() {
            SharedPreferences last = getSharedPreferences("last", MODE_PRIVATE);
            return "{\"items\":" + last.getString("items", "[]") + ",\"index\":" + last.getInt("index", 0) + "}";
        }

        @JavascriptInterface
        public void record(boolean on) {
            onPlayer(() -> PlayerService.record(on));
        }

        // [can it be recorded, ms recorded or -1, recordings ended, was the last one saved]
        @JavascriptInterface
        public String recorded() {
            return "[" + PlayerService.recordable + "," + PlayerService.recordedFor + "," + PlayerService.recordings + "," + PlayerService.recordingKept + "]";
        }

        // Works for files made by this app; those from before it was installed anew belong to nobody.
        @JavascriptInterface
        public boolean removeRecording(double id) {
            try {
                return getContentResolver().delete(ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, (long) id), null, null) > 0;
            } catch (RuntimeException exc) {
                Log.w(TAG, "remove", exc);
                return false;
            }
        }

        // on: the screen does not go off; full: it is the display; keys: Android's own stay beside it.
        @JavascriptInterface
        public void awake(boolean on, boolean full, boolean keys, boolean light) {
            runOnUiThread(() -> {
                whole = full;
                withKeys = keys;
                pale = light;
                root.requestApplyInsets();
                if (on) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
                if (Build.VERSION.SDK_INT < 30) {
                    return; // the bar stays
                }
                WindowInsetsController bars = getWindow().getInsetsController();
                if (whole && !(withKeys && hasKeys())) {
                    bars.hide(WindowInsets.Type.navigationBars());
                } else {
                    bars.show(WindowInsets.Type.navigationBars());
                }
            });
        }

        @JavascriptInterface
        public void mute(boolean on) {
            onPlayer(() -> player.setVolume(on ? 0 : 1));
        }

        @JavascriptInterface
        public String spectrum() {
            return PlayerService.spectrum.now();
        }

        @JavascriptInterface
        public void tick() {
            runOnUiThread(() -> web.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS));
        }

        // The player on a phone lying on its side has little height, so the status bar gives its place back.
        @JavascriptInterface
        public void statusBar(boolean shown) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT < 30) {
                    return;
                }
                WindowInsetsController bars = getWindow().getInsetsController();
                bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                if (shown) {
                    bars.show(WindowInsets.Type.statusBars());
                } else {
                    bars.hide(WindowInsets.Type.statusBars());
                }
            });
        }

        // The look, for the widget: see Look.java.
        @JavascriptInterface
        public void look(String json) {
            getSharedPreferences("options", MODE_PRIVATE).edit().putString(Look.LOOK, json).apply();
            Widget.show(Screen.this);
        }

        @JavascriptInterface
        public boolean canPin() {
            return Widget.canPin(Screen.this);
        }

        // Android asks where to put the widget.
        @JavascriptInterface
        public void pin() {
            Widget.pin(Screen.this);
        }

        @JavascriptInterface
        public String place(String folder) {
            return PlayerService.place(Screen.this, folder);
        }

        @JavascriptInterface
        public String songs() {
            return Songs.list(Screen.this);
        }

        @JavascriptInterface
        public void clearSongs() {
            Songs.clear(Screen.this);
        }

        @JavascriptInterface
        public void copy(String text) {
            getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("", text));
        }

        @JavascriptInterface
        public void open(String address) {
            if (!address.startsWith("https://")) {
                return;
            }
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(address)));
            } catch (RuntimeException exc) {
                toast(Words.of(Screen.this, "Nie znalazłem przeglądarki", "No browser found"));
            }
        }

        @JavascriptInterface
        public void share(String text) {
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
            startActivity(Intent.createChooser(send, null));
        }

        @JavascriptInterface
        public boolean musicAllowed() {
            return musicGranted();
        }

        @JavascriptInterface
        public void askMusic() {
            runOnUiThread(() -> requestPermissions(new String[] {AUDIO}, ASK_MUSIC));
        }

        // All music known to Android: [{id, url, title, artist, album, number, duration, file, folder}].
        @JavascriptInterface
        public String tracks() {
            JSONArray found = new JSONArray();
            if (!musicGranted()) {
                return found.toString();
            }
            String[] columns = {MediaStore.Audio.Media._ID, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST, MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.TRACK,
                MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.RELATIVE_PATH};
            try (Cursor rows = getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, columns, MediaStore.Audio.Media.IS_MUSIC + " != 0", null, null)) {
                while (rows != null && rows.moveToNext()) {
                    long id = rows.getLong(0);
                    found.put(new JSONObject().put("id", id).put("url", ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id).toString())
                            .put("title", known(rows.getString(1))).put("artist", known(rows.getString(2))).put("album", known(rows.getString(3)))
                            .put("number", rows.getInt(4)).put("duration", rows.getLong(5)).put("file", known(rows.getString(6))).put("folder", known(rows.getString(7))));
                }
            } catch (JSONException | RuntimeException exc) {
                Log.w(TAG, "tracks", exc);
            }
            return found.toString();
        }

        private String known(String text) {
            return text == null || text.equals(MediaStore.UNKNOWN_STRING) ? "" : text;
        }

        @JavascriptInterface
        public void saveCover(String folder, String address) {
            new Thread(() -> {
                boolean done = false;
                try {
                    byte[] picture = bytes(address, PICTURE_LIMIT);
                    if (Pictures.isPicture(picture)) {
                        File file = PlayerService.coverFile(Screen.this, folder);
                        File part = new File(file.getPath() + ".part");
                        Files.createDirectories(file.getParentFile().toPath());
                        try (OutputStream out = new FileOutputStream(part)) {
                            out.write(picture);
                        }
                        Files.move(part.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING);
                        done = true;
                    }
                } catch (IOException | RuntimeException exc) {
                    Log.w(TAG, "cover", exc);
                }
                if (done) {
                    onPlayer(() -> newCover(folder));
                }
                String call = "window.coverSaved?.(" + JSONObject.quote(folder) + "," + done + ")";
                runOnUiThread(() -> web.evaluateJavascript(call, null));
            }).start();
        }

        @JavascriptInterface
        public void save(String json) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, "tuneport-" + LocalDate.now() + ".json");
            values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            try {
                Uri item = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                try (OutputStream out = getContentResolver().openOutputStream(item)) {
                    out.write(json.getBytes(StandardCharsets.UTF_8));
                }
                toast(Words.of(Screen.this, "Kopia jest w Pobranych", "The backup is in Downloads"));
            } catch (IOException | RuntimeException exc) {
                Log.w(TAG, "copy", exc);
                toast(Words.of(Screen.this, "Nie udało się zapisać kopii", "The backup could not be saved"));
            }
        }

        @JavascriptInterface
        public void pick() {
            Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    .putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri(
                            "com.android.externalstorage.documents", "primary:" + Environment.DIRECTORY_DOWNLOADS));
            runOnUiThread(() -> {
                try {
                    startActivityForResult(open, PICK_BACKUP);
                } catch (ActivityNotFoundException exc) {
                    web.evaluateJavascript("toast(" + JSONObject.quote(Words.of(Screen.this, "Na tym urządzeniu nie ma wyboru plików", "This device has no file picker")) + ")", null);
                }
            });
        }
    }

    // The record may be playing just now: its notification gets the new cover, and the sound goes on.
    private void newCover(String folder) {
        for (int place = 0; place < player.getMediaItemCount(); place++) {
            MediaItem item = player.getMediaItemAt(place);
            Uri art = item.mediaMetadata.artworkUri;
            if (Pictures.is(art, "cover") && folder.equals(art.getQueryParameter("folder"))) {
                Uri changed = Pictures.cover(this, folder, Long.parseLong(art.getQueryParameter("id")));
                player.replaceMediaItem(place, item.buildUpon().setMediaMetadata(item.mediaMetadata.buildUpon().setArtworkUri(changed).build()).build());
            }
        }
    }

    // The buttons work also after a failure or when paused: another station plays at once.
    private void wake() {
        if (player.getPlaybackState() == Player.STATE_IDLE) {
            player.prepare();
        }
        player.play();
    }

    private void onPlayer(Runnable action) {
        connecting.addListener(() -> {
            if (player != null) {
                action.run();
            }
        }, getMainExecutor());
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_BACKUP || result != RESULT_OK || data == null || data.getData() == null) {
            return;
        }
        try (InputStream in = getContentResolver().openInputStream(data.getData())) {
            String json = new String(Bytes.read(in, TEXT_LIMIT), StandardCharsets.UTF_8);
            web.evaluateJavascript("restoreBackup(" + JSONObject.quote(json) + ")", null);
        } catch (IOException | RuntimeException exc) {
            toast(Words.of(Screen.this, "Nie udało się odczytać pliku", "The file could not be read"));
        }
    }

    // ---- what the page asks for ----

    private static WebResourceResponse reply(String type, String cache, InputStream body) {
        return new WebResourceResponse(type, "utf-8", 200, "OK", Map.of("Cache-Control", cache), body);
    }

    private static WebResourceResponse error(int status, String text) {
        return new WebResourceResponse("text/plain", "utf-8", status, "Error", Map.of("Cache-Control", "no-store"), new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)));
    }

    static byte[] bytes(String address, int limit) throws IOException {
        URL url = new URL(address);
        // Java does not follow a change from http to https by itself.
        for (int step = 0; step < 5; step++) {
            if (!url.getProtocol().equals("http") && !url.getProtocol().equals("https")) {
                throw new IOException("adres");
            }
            HttpURLConnection connection = (HttpURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("User-Agent", "Tuneport/1.0");
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(20000);
            try {
                int status = connection.getResponseCode();
                String next = connection.getHeaderField("Location");
                if (status >= 300 && status < 400 && next != null) {
                    url = new URL(url, next);
                    continue;
                }
                if (status != 200) {
                    throw new IOException("HTTP " + status);
                }
                try (InputStream in = connection.getInputStream()) {
                    byte[] body = Bytes.read(in, limit + 1);
                    if (body.length > limit) {
                        throw new IOException("za duże");
                    }
                    return body;
                }
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException("przekierowania");
    }

    // What an address typed by the user is: {name} of a stream or {list} with the text of a playlist.
    private WebResourceResponse stream(String address) {
        HttpURLConnection connection = null;
        try {
            URL url = new URL(address);
            for (int hop = 0; ; hop++) {
                connection = (HttpURLConnection) url.openConnection();
                connection.setConnectTimeout(8000);
                connection.setReadTimeout(8000);
                connection.setInstanceFollowRedirects(false); // it would not go between http and https
                connection.setRequestProperty("User-Agent", "Tuneport");
                connection.setRequestProperty("Icy-MetaData", "0");
                String next = connection.getResponseCode() / 100 == 3 ? connection.getHeaderField("Location") : null;
                if (next == null || hop == 5) {
                    break;
                }
                connection.disconnect();
                url = new URL(url, next);
                if (!url.getProtocol().startsWith("http")) {
                    return error(400, Words.of(Screen.this, "To nie jest adres radia.", "This is not a radio address."));
                }
            }
            int code = connection.getResponseCode();
            if (code != HttpURLConnection.HTTP_OK) {
                return error(502, Words.of(Screen.this, "Serwer odpowiada błędem ", "The server answers with the error ") + code + ".");
            }
            String type = String.valueOf(connection.getContentType()).toLowerCase(Locale.ROOT);
            JSONObject told = new JSONObject();
            String name = connection.getHeaderField("icy-name");
            // Headers come as Latin letters, but stations send UTF-8.
            told.put("name", name == null ? "" : new String(name.getBytes(StandardCharsets.ISO_8859_1), StandardCharsets.UTF_8).trim());
            boolean listed = type.contains("mpegurl") || type.contains("scpls") || url.getPath().toLowerCase(Locale.ROOT).matches(".*\\.(m3u8?|pls)");
            if (listed) {
                byte[] start = new byte[262_144];
                int size = 0;
                try (InputStream in = connection.getInputStream()) {
                    for (int count; size < start.length && (count = in.read(start, size, start.length - size)) > 0; ) {
                        size += count;
                    }
                }
                String text = new String(start, 0, size, StandardCharsets.UTF_8).replace("\uFEFF", "");
                if (!text.contains("#EXT-X-")) { // with it, the list is a stream itself
                    told.put("list", text);
                }
            } else if (!type.startsWith("audio/") && !type.startsWith("video/") && !type.contains("ogg") && !type.contains("octet-stream")) {
                return error(415, Words.of(Screen.this, "Pod tym adresem nie ma radia, tylko ", "There is no radio at this address, only ") + (type.startsWith("text/html") ? Words.of(Screen.this, "strona internetowa.", "a web page.") : Words.of(Screen.this, "plik innego rodzaju.", "another kind of file.")));
            }
            return reply("application/json", "no-store", new ByteArrayInputStream(told.toString().getBytes(StandardCharsets.UTF_8)));
        } catch (IOException | JSONException | RuntimeException exc) {
            Log.w(TAG, "stream", exc);
            return error(502, Words.of(Screen.this, "Serwer nie odpowiada.", "The server does not answer."));
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    private WebResourceResponse guide() {
        try {
            return reply("application/json", "no-store", new ByteArrayInputStream(Guide.read(this)));
        } catch (IOException exc) {
            Log.w(TAG, "guide", exc);
            return error(502, "Nie ma programu.");
        }
    }

    private WebResourceResponse fetch(String address) {
        Uri uri = Uri.parse(address == null ? "" : address);
        String host = uri.getHost() == null ? "" : uri.getHost();
        if (!"https".equals(uri.getScheme()) || !(HOSTS.contains(host) || host.endsWith(".api.radio-browser.info"))) {
            return error(403, "adres spoza listy");
        }
        try {
            return reply("text/plain", "no-store", new ByteArrayInputStream(bytes(address, TEXT_LIMIT)));
        } catch (IOException | RuntimeException exc) {
            return error(502, String.valueOf(exc.getMessage()));
        }
    }

    // The type is guessed by Chromium from the bytes, except for SVG, which has to be named.
    // A logo of a station is told on what page it will be: dark or light. Covers come without it, as they are.
    private WebResourceResponse logo(String address, String on) {
        try {
            byte[] picture = on == null ? bytes(address, PICTURE_LIMIT) : Logos.onPage(this, address, on.equals("dark"));
            return reply(Logos.isSvg(picture) ? "image/svg+xml" : "image/png", "max-age=2592000", new ByteArrayInputStream(picture));
        } catch (IOException | RuntimeException exc) {
            return error(404, "brak");
        }
    }

    // A cover chosen or downloaded, else the one in the files or their folder.
    // A tiny one, or a banner instead of a cover, is given only when asked for: the page looks for a better one in the net first.
    private WebResourceResponse art(String folder, String id, boolean any) {
        try {
            File file = PlayerService.coverFile(Screen.this, folder);
            if (file.exists()) {
                return reply("image/jpeg", "no-store", Files.newInputStream(file.toPath()));
            }
            Uri track = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, Long.parseLong(id));
            Bitmap picture = getContentResolver().loadThumbnail(track, new Size(700, 700), null);
            int shorter = Math.min(picture.getWidth(), picture.getHeight());
            if (!any && (shorter < 200 || Math.max(picture.getWidth(), picture.getHeight()) > shorter * 1.4)) {
                return error(404, "kiepska");
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            picture.compress(Bitmap.CompressFormat.JPEG, 88, out);
            return reply("image/jpeg", "no-store", new ByteArrayInputStream(out.toByteArray()));
        } catch (IOException | RuntimeException exc) {
            return error(404, "brak");
        }
    }

    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String path = uri.getPath() == null ? "" : uri.getPath();
            if (!"app.local".equals(uri.getHost())) {
                return error(403, "adres spoza listy");
            }
            switch (path) {
                case "/fetch": return fetch(uri.getQueryParameter("url"));
                case "/guide": return guide();
                case "/stream": return stream(uri.getQueryParameter("url"));
                case "/logo": return logo(uri.getQueryParameter("url"), uri.getQueryParameter("on"));
                case "/art": return art(uri.getQueryParameter("folder"), uri.getQueryParameter("id"), uri.getQueryParameter("any") != null);
                default:
            }
            String type = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".json") ? "application/json" : path.endsWith(".ttf") ? "font/ttf" : path.endsWith(".svg") ? "image/svg+xml" : "text/css";
            try {
                return reply(type, "no-store", getAssets().open(path.substring(1)));
            } catch (IOException | RuntimeException exc) {
                return error(404, "brak pliku");
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !"app.local".equals(request.getUrl().getHost());
        }
    }
}
