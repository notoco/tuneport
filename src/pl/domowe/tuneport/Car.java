package pl.domowe.tuneport;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioManager;
import android.os.BatteryManager;
import android.provider.Settings;
import android.util.Log;

/** The app comes to the front in a car: when the chosen Bluetooth device is connected and the phone is on a charger. */
final class Car {
    static final String FRONT = "front"; // the option, and the extra of the intent that opens the display
    static final String VOLUME = "carVolume"; // the option: how loud the phone starts in the car, in percent; 0 leaves it
    private static volatile boolean here; // the chosen device is connected
    static volatile Runnable left; // the screen that shows over the lock wants to know when the car is gone

    private Car() {
    }

    static void connected(Context context) {
        here = true;
        show(context);
    }

    static boolean near() {
        return here;
    }

    static void gone() {
        here = false;
        WayBack.hide();
        Runnable listener = left;
        if (listener != null) {
            listener.run();
        }
    }

    /** Is the car really there: any app may start the screen with the extra. */
    static boolean came(Context context) {
        return here && context.getSharedPreferences("options", Context.MODE_PRIVATE).getBoolean(FRONT, false);
    }

    /** Asked at the connection and, as long as the radio plays, when a charger is plugged in. */
    static void show(Context context) {
        if (!here || !context.getSharedPreferences("options", Context.MODE_PRIVATE).getBoolean(FRONT, false) || !allowed(context) || !charged(context)) {
            return;
        }
        try {
            context.startActivity(new Intent(context, Screen.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(FRONT, true));
        } catch (RuntimeException exc) {
            Log.w("Tuneport", "front", exc);
        }
    }

    // Android lets an app open itself from the background only with this consent.
    static boolean allowed(Context context) {
        return Settings.canDrawOverlays(context);
    }

    /**
     * Many a radio turns only its own amplifier and tells the phone nothing, so a quiet phone leaves its knob little to do.
     * Called when the sound already goes to the car. Android keeps the volume of each Bluetooth device apart, so headphones stay as they were.
     */
    static void setVolume(Context context, AudioManager audio) {
        int part = Math.min(100, context.getSharedPreferences("options", Context.MODE_PRIVATE).getInt(VOLUME, 0));
        if (here && part > 0 && !audio.isVolumeFixed()) {
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, Math.max(1, Math.round(audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC) * part / 100f)), 0);
        }
    }

    static Intent battery(Context context) {
        return context.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
    }

    static boolean charged(Context context) {
        Intent battery = battery(context);
        return battery != null && battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
    }
}
