package pl.domowe.tuneport;

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;

/** The icon of the app on the home screen: each one is an entry of its own in the manifest, and one of them is on. */
final class Icons {
    private static final String PLACE = "pl.domowe.tuneport.";
    private static final String BARS = PLACE + "MainActivity";
    private static final String RADIO = PLACE + "RadioIcon";

    private Icons() {
    }

    static boolean radio(Context context) {
        return context.getPackageManager().getComponentEnabledSetting(new ComponentName(context, RADIO)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    /** The new one goes on first, so the app is never without an entry. */
    static void choose(Context context, boolean radio) {
        if (radio != radio(context)) {
            turn(context, radio ? RADIO : BARS, true);
            turn(context, radio ? BARS : RADIO, false);
        }
    }

    private static void turn(Context context, String name, boolean on) {
        context.getPackageManager().setComponentEnabledSetting(new ComponentName(context, name),
                on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
    }
}
