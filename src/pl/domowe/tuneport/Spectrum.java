package pl.domowe.tuneport;

import androidx.media3.common.C;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.audio.BaseAudioProcessor;
import androidx.media3.common.util.UnstableApi;
import java.nio.ByteBuffer;
import java.util.ArrayDeque;

/**
 * Looks at the sound on its way to the speaker and tells how loud each part of it is, from bass to treble.
 * The sound comes here earlier than it is heard, so every picture waits for its moment. It counts only while somebody watches.
 */
@UnstableApi
class Spectrum extends BaseAudioProcessor {
    static final int BANDS = 28;
    private static final int WINDOW = 2048;
    private static final int PER_SECOND = 30;
    private static final double LOWEST = 50; // Hz
    private static final double HIGHEST = 15000;
    private static final double RANGE = 42; // dB from an empty bar to a full one
    private static final double TILT = 3; // dB an octave: music has less of the high tones
    private static final long WATCHED = 1_000_000_000L; // ns since the last question
    private static final int TOP = 90;

    private static final double[] HANN = new double[WINDOW];
    static {
        for (int place = 0; place < WINDOW; place++) {
            HANN[place] = 0.5 - 0.5 * Math.cos(2 * Math.PI * place / WINDOW);
        }
    }

    private record Picture(long at, String bars) {
    }

    private final ArrayDeque<Picture> waiting = new ArrayDeque<>();
    private volatile long asked = Long.MIN_VALUE / 2;
    private long end; // when what has come so far will have been heard, ns
    private long left = -1; // to be heard yet, when paused
    private String shown = "";

    volatile int channels; // of the decoded sound
    volatile int rate;

    private final double[] last = new double[WINDOW];
    private int place;
    private int counted;
    private final double[] energy = new double[2]; // left and right, since the last picture
    private double peak = 0.05; // the loudest of late: the needles stand near 0 VU at it
    private double loudest = -30; // dB, follows the music, so quiet songs fill the bars too

    /** The bars to be seen now, one sign for each: a space is empty, 90 signs further is full. "" when nothing plays. */
    synchronized String now() {
        long now = System.nanoTime();
        asked = now;
        while (!waiting.isEmpty() && waiting.peek().at <= now) {
            shown = waiting.poll().bars;
        }
        return left >= 0 ? "" : shown;
    }

    synchronized void playing(boolean on) {
        long now = System.nanoTime();
        if (!on && left < 0) {
            left = Math.max(0, end - now);
        } else if (on && left >= 0) {
            long moved = now + left - end;
            end += moved;
            ArrayDeque<Picture> later = new ArrayDeque<>();
            waiting.forEach((one) -> later.add(new Picture(one.at + moved, one.bars)));
            waiting.clear();
            waiting.addAll(later);
            left = -1;
        }
    }

    @Override
    protected AudioProcessor.AudioFormat onConfigure(AudioProcessor.AudioFormat format) {
        channels = format.channelCount;
        rate = format.sampleRate;
        return format.encoding == C.ENCODING_PCM_16BIT ? format : AudioProcessor.AudioFormat.NOT_SET;
    }

    @Override
    public void queueInput(ByteBuffer input) {
        // The shared empty buffer comes too, and it cannot be put into itself.
        if (!input.hasRemaining()) {
            return;
        }
        int channels = inputAudioFormat.channelCount;
        int rate = inputAudioFormat.sampleRate;
        int position = input.position();
        int frames = input.remaining() / (2 * channels);
        long now = System.nanoTime();
        long start;
        synchronized (this) {
            start = Math.max(end, now);
            end = start + frames * 1_000_000_000L / rate;
        }
        if (now - asked < WATCHED) {
            int step = rate / PER_SECOND;
            for (int frame = 0; frame < frames; frame++) {
                double sum = 0;
                for (int channel = 0; channel < channels; channel++) {
                    double one = input.getShort(position + 2 * (frame * channels + channel));
                    sum += one;
                    if (channel < 2) {
                        energy[channel] += one * one;
                    }
                }
                last[place] = sum / channels / 32768;
                place = (place + 1) % WINDOW;
                if (++counted >= step) {
                    counted = 0;
                    Picture picture = new Picture(start + (frame - WINDOW / 2) * 1_000_000_000L / rate, bars(rate) + needles(step, channels));
                    synchronized (this) {
                        waiting.add(picture);
                        while (waiting.size() > 4 * PER_SECOND) {
                            waiting.poll();
                        }
                    }
                }
            }
        }
        ByteBuffer output = replaceOutputBuffer(input.remaining());
        output.put(input);
        output.flip();
    }

    /** Two signs more, left and right: a space is -30 VU and less, 90 signs further is +3. */
    private String needles(int frames, int channels) {
        double left = Math.sqrt(energy[0] / frames) / 32768;
        double right = channels > 1 ? Math.sqrt(energy[1] / frames) / 32768 : left;
        energy[0] = energy[1] = 0;
        peak = Math.max(0.002, Math.max(Math.max(left, right), peak * Math.pow(10, -1.0 / 20 / PER_SECOND)));
        return "" + needle(left) + needle(right);
    }

    private char needle(double loud) {
        double level = 20 * Math.log10(loud / peak + 1e-6) + 2;
        return (char) (' ' + Math.round(Math.max(0, Math.min(1, (level + 30) / 33)) * TOP));
    }

    private String bars(int rate) {
        double[] real = new double[WINDOW];
        double[] other = new double[WINDOW];
        for (int one = 0; one < WINDOW; one++) {
            real[one] = last[(place + one) % WINDOW] * HANN[one];
        }
        transform(real, other);
        double[] levels = new double[BANDS];
        double most = -120;
        double ratio = Math.pow(HIGHEST / LOWEST, 1.0 / BANDS);
        for (int band = 0; band < BANDS; band++) {
            double from = LOWEST * Math.pow(ratio, band) * WINDOW / rate;
            double to = from * ratio;
            double power = 0;
            // The lowest bands are narrower than one line of the transform, so lines are shared by their parts.
            for (int line = (int) Math.round(from); line <= Math.round(to) && line < WINDOW / 2; line++) {
                double part = Math.min(to, line + 0.5) - Math.max(from, line - 0.5);
                power += Math.max(0, part) * (real[line] * real[line] + other[line] * other[line]);
            }
            double octaves = Math.log(LOWEST * Math.pow(ratio, band + 0.5) / 1000) / Math.log(2);
            // Per octave each band gets a wider piece of the scale, which already gives the 3 dB.
            levels[band] = 10 * Math.log10(power / (WINDOW * WINDOW / 16.0) + 1e-12) + (TILT - 1.5) * octaves;
            most = Math.max(most, levels[band]);
        }
        loudest = Math.max(-55, Math.max(most, loudest - 6.0 / PER_SECOND));
        StringBuilder bars = new StringBuilder(BANDS);
        for (double level : levels) {
            double part = Math.max(0, Math.min(1, (level - loudest + RANGE) / RANGE));
            bars.append((char) (' ' + Math.round(part * TOP)));
        }
        return bars.toString();
    }

    /** The fast Fourier transform, in place. */
    private static void transform(double[] real, double[] other) {
        int size = real.length;
        for (int one = 1, two = 0; one < size; one++) {
            int bit = size >> 1;
            for (; (two & bit) != 0; bit >>= 1) {
                two ^= bit;
            }
            two ^= bit;
            if (one < two) {
                double kept = real[one];
                real[one] = real[two];
                real[two] = kept;
            }
        }
        for (int length = 2; length <= size; length <<= 1) {
            double stepReal = Math.cos(-2 * Math.PI / length);
            double stepOther = Math.sin(-2 * Math.PI / length);
            for (int from = 0; from < size; from += length) {
                double turnReal = 1;
                double turnOther = 0;
                for (int one = from; one < from + length / 2; one++) {
                    int two = one + length / 2;
                    double r = real[two] * turnReal - other[two] * turnOther;
                    double o = real[two] * turnOther + other[two] * turnReal;
                    real[two] = real[one] - r;
                    other[two] = other[one] - o;
                    real[one] += r;
                    other[one] += o;
                    double next = turnReal * stepReal - turnOther * stepOther;
                    turnOther = turnReal * stepOther + turnOther * stepReal;
                    turnReal = next;
                }
            }
        }
    }

    @Override
    protected void onFlush() {
        synchronized (this) {
            waiting.clear();
            shown = "";
            end = 0;
            left = left < 0 ? -1 : 0;
        }
        counted = 0;
        energy[0] = energy[1] = 0;
    }
}
