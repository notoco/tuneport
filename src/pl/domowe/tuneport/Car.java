package pl.domowe.tuneport;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.provider.Settings;
import android.util.Log;

/** The app comes to the front in a car: when the chosen Bluetooth device is connected and the phone is on a charger. */
final class Car {
    static final String FRONT = "front"; // the option, and the extra of the intent that opens the display
    private static volatile boolean here; // the chosen device is connected
    static volatile Runnable left; // the screen that shows over the lock wants to know when the car is gone

    private Car() {
    }

    static void connected(Context context) {
        here = true;
        show(context);
    }

    static void gone() {
        here = false;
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
            context.startActivity(new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(FRONT, true));
        } catch (RuntimeException exc) {
            Log.w("Tuneport", "front", exc);
        }
    }

    // Android lets an app open itself from the background only with this consent.
    static boolean allowed(Context context) {
        return Settings.canDrawOverlays(context);
    }

    static Intent battery(Context context) {
        return context.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
    }

    static boolean charged(Context context) {
        Intent battery = battery(context);
        return battery != null && battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
    }
}
