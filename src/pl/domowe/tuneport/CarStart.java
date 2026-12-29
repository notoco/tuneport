package pl.domowe.tuneport;

import android.bluetooth.BluetoothA2dp;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothProfile;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.SystemClock;
import android.util.Log;
import androidx.media3.common.util.UnstableApi;

/** The chosen Bluetooth device, as a car, was connected: the last station or record plays. */
@UnstableApi
public class CarStart extends BroadcastReceiver {
    private static final long PATIENCE = 6000; // ms

    @Override
    public void onReceive(Context context, Intent intent) {
        BluetoothDevice device = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
        String chosen = context.getSharedPreferences("options", Context.MODE_PRIVATE).getString(PlayerService.CAR, "");
        if (!BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED.equals(intent.getAction()) || device == null || chosen.isEmpty() || !chosen.equals(device.getAddress())) {
            return;
        }
        int stage = intent.getIntExtra(BluetoothProfile.EXTRA_STATE, -1);
        if (stage == BluetoothProfile.STATE_DISCONNECTED) {
            Car.gone();
        }
        if (stage != BluetoothProfile.STATE_CONNECTED) {
            return;
        }
        Car.connected(context);
        SharedPreferences last = context.getSharedPreferences("last", Context.MODE_PRIVATE);
        boolean played = last.getString("items", "[]").length() >= 3;
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                AudioManager audio = context.getSystemService(AudioManager.class);
                if (!heard(audio)) {
                    return;
                }
                SystemClock.sleep(300); // Android has just given the device the volume it had the last time
                Car.setVolume(context, audio);
                if (played) {
                    context.startForegroundService(new Intent(context, PlayerService.class).setAction(PlayerService.PLAY_LAST));
                }
            } catch (RuntimeException exc) {
                Log.w("Tuneport", "car", exc);
            } finally {
                pending.finish();
            }
        }).start();
    }

    // The sound goes to the device a moment after it is connected; earlier the phone itself would play.
    private static boolean heard(AudioManager audio) {
        for (long end = SystemClock.elapsedRealtime() + PATIENCE; SystemClock.elapsedRealtime() < end; SystemClock.sleep(200)) {
            for (AudioDeviceInfo output : audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                if (output.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) {
                    return true;
                }
            }
        }
        return false;
    }
}
