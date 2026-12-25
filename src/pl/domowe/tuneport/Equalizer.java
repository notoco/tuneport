package pl.domowe.tuneport;

import androidx.media3.common.C;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.audio.BaseAudioProcessor;
import androidx.media3.common.util.UnstableApi;
import java.nio.ByteBuffer;
import java.util.Arrays;

/** Seven bands from bass to treble, each made louder or quieter by some decibels. Set flat, it gives back exactly what came. */
@UnstableApi
class Equalizer extends BaseAudioProcessor {
    private static final double[] PLACES = {60, 150, 400, 1000, 2400, 6000, 15000}; // Hz: a shelf at each end, hills between
    static final int BANDS = PLACES.length;
    private static final double WIDTH = 1.1; // of the hills (Q), so that neighbours meet
    private static final int STEP = 64; // frames between changes of the filters
    private static final double RAMP = 0.02; // seconds, so a change does not click
    private static final float CEILING = 0.98f;

    private volatile float[] wanted = new float[BANDS];

    private final double[] now = new double[BANDS];
    private final double[][] filters = new double[BANDS][5];
    private double[][] memory = new double[0][]; // for each band and channel: x1, x2, y1, y2
    private double before = 1; // turned down, so what is made louder has room
    private double told; // the same in dB
    private float limit = 1;

    void set(float[] bands) {
        wanted = bands;
    }

    @Override
    protected AudioProcessor.AudioFormat onConfigure(AudioProcessor.AudioFormat format) {
        return format.encoding == C.ENCODING_PCM_16BIT ? format : AudioProcessor.AudioFormat.NOT_SET;
    }

    @Override
    public void queueInput(ByteBuffer input) {
        int channels = inputAudioFormat.channelCount;
        int rate = inputAudioFormat.sampleRate;
        int frames = input.remaining() / (2 * channels);
        ByteBuffer output = replaceOutputBuffer(frames * 2 * channels);
        if (memory.length != BANDS * channels) {
            memory = new double[BANDS * channels][4];
        }
        float release = 1f / (rate * 0.15f);
        double[] mixed = new double[channels];
        int position = input.position();
        for (int from = 0; from < frames; from += STEP) {
            int count = Math.min(STEP, frames - from);
            boolean flat = !approach(rate);
            for (int frame = 0; frame < count; frame++, position += 2 * channels) {
                double peak = 0;
                for (int channel = 0; channel < channels; channel++) {
                    double sample = input.getShort(position + 2 * channel) / 32768.0 * before;
                    for (int band = 0; band < BANDS; band++) {
                        if (now[band] == 0) {
                            continue;
                        }
                        sample = filtered(filters[band], memory[band * channels + channel], sample);
                    }
                    mixed[channel] = sample;
                    peak = Math.max(peak, Math.abs(sample));
                }
                limit += (1 - limit) * release;
                if (!flat && peak * limit > CEILING) {
                    limit = (float) (CEILING / peak);
                }
                for (int channel = 0; channel < channels; channel++) {
                    output.putShort(flat ? input.getShort(position + 2 * channel)
                            : (short) Math.max(-32768, Math.min(32767, Math.round(mixed[channel] * limit * 32768))));
                }
            }
        }
        input.position(input.limit());
        output.flip();
    }

    /** Moves the filters towards what is wanted; false when they are flat. */
    private boolean approach(int rate) {
        float[] goal = wanted;
        double part = Math.min(1, STEP / (rate * RAMP));
        boolean any = false;
        double most = 0;
        for (int band = 0; band < BANDS; band++) {
            if (now[band] != goal[band]) {
                now[band] = Math.abs(goal[band] - now[band]) < 0.02 ? goal[band] : now[band] + (goal[band] - now[band]) * part;
                design(band, Math.min(PLACES[band], rate * 0.4) / rate);
                if (now[band] == 0) { // left out from now on
                    for (int channel = 0; channel < memory.length / BANDS; channel++) {
                        memory[band * memory.length / BANDS + channel] = new double[4];
                    }
                }
            }
            any |= now[band] != 0;
            most = Math.max(most, now[band]);
        }
        double room = -0.7 * most;
        if (room != told) {
            told = room;
            before = Math.pow(10, room / 20);
        }
        return any;
    }

    // The usual formulas of R. Bristow-Johnson.
    private void design(int band, double place) {
        double a = Math.pow(10, now[band] / 40);
        double cos = Math.cos(2 * Math.PI * place);
        double sin = Math.sin(2 * Math.PI * place);
        double[] to = filters[band];
        if (band > 0 && band < BANDS - 1) {
            double wide = sin / (2 * WIDTH);
            put(to, 1 + wide * a, -2 * cos, 1 - wide * a, 1 + wide / a, -2 * cos, 1 - wide / a);
            return;
        }
        double slope = 2 * Math.sqrt(a) * sin / 2 * Math.sqrt(2);
        double side = band == 0 ? 1 : -1;
        put(to, a * ((a + 1) - side * (a - 1) * cos + slope), side * 2 * a * ((a - 1) - side * (a + 1) * cos), a * ((a + 1) - side * (a - 1) * cos - slope),
                (a + 1) + side * (a - 1) * cos + slope, -side * 2 * ((a - 1) + side * (a + 1) * cos), (a + 1) + side * (a - 1) * cos - slope);
    }

    private static void put(double[] to, double b0, double b1, double b2, double a0, double a1, double a2) {
        to[0] = b0 / a0;
        to[1] = b1 / a0;
        to[2] = b2 / a0;
        to[3] = a1 / a0;
        to[4] = a2 / a0;
    }

    private static double filtered(double[] by, double[] past, double x) {
        double y = by[0] * x + by[1] * past[0] + by[2] * past[1] - by[3] * past[2] - by[4] * past[3];
        past[1] = past[0];
        past[0] = x;
        past[3] = past[2];
        past[2] = Math.abs(y) < 1e-15 ? 0 : y;
        return y;
    }

    @Override
    protected void onFlush() {
        Arrays.fill(now, 0); // the sample rate may be new
        memory = new double[0][];
        limit = 1;
    }
}
