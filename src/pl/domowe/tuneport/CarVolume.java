package pl.domowe.tuneport;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;

/** The volume of the car radio itself, told by the separate app Gałka when it is installed. Without it nothing ever comes. */
final class CarVolume extends BroadcastReceiver {
    private static final String HELPER = "pl.domowe.galka";

    volatile int step = -1; // not known
    volatile int steps = 1;

    void listen(Context context) {
        IntentFilter told = new IntentFilter("pl.domowe.galka.VOLUME");
        if (Build.VERSION.SDK_INT >= 33) {
            context.registerReceiver(this, told, Context.RECEIVER_EXPORTED);
        } else {
            context.registerReceiver(this, told);
        }
        context.sendBroadcast(new Intent("pl.domowe.galka.ASK").setPackage(HELPER));
    }

    void stop(Context context) {
        context.unregisterReceiver(this);
        step = -1;
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        steps = Math.max(1, intent.getIntExtra("steps", 1));
        step = Math.min(steps, intent.getIntExtra("step", -1));
    }
}
