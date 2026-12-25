package pl.domowe.tuneport;

import androidx.media3.common.C;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.audio.BaseAudioProcessor;
import androidx.media3.common.util.UnstableApi;
import java.nio.ByteBuffer;

/**
 * Brings stations and songs to a similar loudness. It measures the mean loudness since the start of a song
 * (of the last half a minute on the radio) and changes the volume slowly, so quiet parts of a song stay quiet.
 */
@UnstableApi
class Leveler extends BaseAudioProcessor {
    private static final double TARGET = 0.13; // mean level wanted, about -18 dB
    private static final double SILENCE = 0.004; // pauses do not count
    private static final double LEAST = 0.25;
    private static final double MOST = 2.8;
    private static final float CEILING = 0.96f;
    private static final int RADIO_BLOCKS = 75; // of 0.4 s

    private volatile boolean on;
    private volatile boolean radio;
    private volatile boolean fresh;

    private double energy; // sum in the block being measured
    private int counted;
    private double mean;
    private int blocks;
    private float gain = 1;
    private float wanted = 1;
    private float limit = 1;

    void turn(boolean on) {
        this.on = on;
    }

    void next(boolean radio) {
        this.radio = radio;
        fresh = true;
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
        if (fresh) {
            fresh = false;
            energy = mean = 0;
            counted = blocks = 0;
        }
        float slow = 1f / (rate * 0.8f);
        float release = 1f / (rate * 0.15f);
        int position = input.position();
        for (int frame = 0; frame < frames; frame++) {
            float peak = 0;
            for (int channel = 0; channel < channels; channel++) {
                float sample = input.getShort(position + 2 * channel) / 32768f;
                energy += sample * sample;
                peak = Math.max(peak, Math.abs(sample));
            }
            if (++counted >= rate * 2 / 5) {
                measure(channels);
            }
            gain += ((on ? wanted : 1) - gain) * slow;
            limit += (1 - limit) * release;
            // Turned off, it gives back exactly what came.
            boolean idle = !on && Math.abs(gain - 1) < 0.001f;
            if (!idle && peak * gain * limit > CEILING) {
                limit = CEILING / (peak * gain);
            }
            float total = idle ? 1 : gain * limit;
            for (int channel = 0; channel < channels; channel++) {
                short sample = input.getShort(position + 2 * channel);
                output.putShort(idle ? sample : (short) Math.max(-32768, Math.min(32767, Math.round(sample * total))));
            }
            position += 2 * channels;
        }
        input.position(input.limit());
        output.flip();
    }

    private void measure(int channels) {
        double level = energy / counted / channels;
        energy = 0;
        counted = 0;
        if (level < SILENCE * SILENCE) {
            return;
        }
        // Much quieter than the rest is an ending or a pause, not a quiet recording.
        if (blocks > 5 && level < mean / 30) {
            return;
        }
        blocks = Math.min(blocks + 1, radio ? RADIO_BLOCKS : Integer.MAX_VALUE - 1);
        mean += (level - mean) / blocks;
        if (blocks >= 3) {
            wanted = (float) Math.max(LEAST, Math.min(MOST, TARGET / Math.sqrt(mean)));
        }
    }

    @Override
    protected void onReset() {
        gain = wanted = limit = 1;
        fresh = true;
    }
}
