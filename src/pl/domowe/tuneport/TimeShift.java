package pl.domowe.tuneport;

import android.net.Uri;
import androidx.media3.common.C;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.TransferListener;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Remembers the last minutes of a station, so it can be turned back. The stream is downloaded once, to the memory, and the player reads it from there:
 * from the end, or from an earlier place after a jump. Only for MP3 and AAC, which can be played from any place; others go straight to the player.
 */
@UnstableApi
class TimeShift implements DataSource.Factory {
    static final long KEPT = 3 * 60_000; // ms; a few megabytes
    private static final int PIECE = 1 << 16;
    private static final int TITLE_EVERY = 16000; // bytes of sound between the titles, as the player is told
    private static final int USUAL = 128; // kbit/s, when the station does not tell

    /** Gets the sound alone, without the titles between its pieces. */
    interface Tap {
        void sound(byte[] data, int offset, int count);
    }

    private final DataSource.Factory net;
    private volatile Tap tap;
    private Tail tail; // when the last minutes are not remembered
    private volatile int plainRate = USUAL * 125;
    /** "mp3" or "aac" when the station of now can be recorded, else null. */
    volatile String kind;
    volatile boolean on;
    private Recording current;
    private long from = -1; // where the next opening starts, or -1: a new connection

    TimeShift(DataSource.Factory net) {
        this.net = net;
    }

    @Override
    public DataSource createDataSource() {
        return new Source();
    }

    synchronized Recording current() {
        return current;
    }

    /** Frees the memory: at another station, at the end, and when switched off. */
    synchronized void stop() {
        keep(null);
        from = -1;
        kind = null;
        tail = null;
    }

    /** From so many bytes before the newest one: the player always has a stock it has not played yet. Null ends it. */
    synchronized void record(Tap next, long back) {
        tap = next;
        if (current != null) {
            current.tapFrom(next, current.written() - back);
        } else if (tail != null) {
            tail.tapFrom(next, back);
        }
    }

    /** The next opening goes back to this byte of what is remembered. */
    synchronized void startFrom(long place) {
        from = place;
    }

    /** Bytes in a second of the station of now, as it tells. */
    synchronized int bytesPerSecond() {
        return current != null ? current.bytesPerSecond : plainRate;
    }

    private synchronized Tail follow(int kilobits) {
        plainRate = kilobits * 125;
        tail = new Tail(tap);
        return tail;
    }

    /** The last megabyte of a station that is not remembered: what the player still has to play, for a recording. */
    private static class Tail {
        private final byte[] ring = new byte[1 << 20];
        private long written;
        private Tap tap;

        Tail(Tap tap) {
            this.tap = tap;
        }

        synchronized void add(byte[] data, int offset, int count) {
            for (int done = 0; done < count;) {
                int place = (int) (written % ring.length);
                int part = Math.min(count - done, ring.length - place);
                System.arraycopy(data, offset + done, ring, place, part);
                written += part;
                done += part;
            }
            if (tap != null) {
                tap.sound(data, offset, count);
            }
        }

        synchronized void tapFrom(Tap next, long back) {
            tap = next;
            for (long at = written - Math.max(0, Math.min(back, Math.min(written, ring.length))); next != null && at < written;) {
                int place = (int) (at % ring.length);
                int count = (int) Math.min(ring.length - place, written - at);
                next.sound(ring, place, count);
                at += count;
            }
        }
    }

    private synchronized void keep(Recording next) {
        if (current != null) {
            current.end();
        }
        current = next;
    }

    private synchronized Source.Place taken() {
        Source.Place place = from >= 0 && current != null ? new Source.Place(current, from) : null;
        from = -1;
        return place;
    }

    /** The sound of one connection, without the titles, which are kept apart with their places. */
    static class Recording {
        private record Title(long place, byte[] text) {
        }

        private final byte[][] pieces;
        private final ArrayDeque<Title> titles = new ArrayDeque<>();
        final Map<String, List<String>> headers;
        final Uri uri;
        final int bytesPerSecond;
        final long size;
        private final DataSource source;
        private final int metaint;
        private long written;
        private long read; // by the player
        private Object reader; // the last who opened it: one being closed may still read for a while
        private boolean ended;
        private Tap tap;
        private IOException failure;
        long base = -1; // ms: how far behind the newest byte the sound is when it is "live"
        final long since = System.nanoTime();

        Recording(DataSource source, int metaint, int kilobits) {
            this.source = source;
            this.metaint = metaint;
            headers = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
            source.getResponseHeaders().forEach((name, value) -> {
                if (name != null) {
                    headers.put(name, value);
                }
            });
            if (metaint > 0) {
                headers.put("icy-metaint", List.of(String.valueOf(TITLE_EVERY)));
            }
            uri = source.getUri();
            bytesPerSecond = kilobits * 125;
            pieces = new byte[(int) (KEPT / 1000 * bytesPerSecond / PIECE) + 2][];
            size = (long) (pieces.length - 1) * PIECE;
        }

        private void run() {
            byte[] buffer = new byte[8192];
            int left = metaint > 0 ? metaint : Integer.MAX_VALUE;
            try {
                while (true) {
                    int count = source.read(buffer, 0, Math.min(buffer.length, left));
                    if (count == C.RESULT_END_OF_INPUT) {
                        break;
                    }
                    if (!write(buffer, count)) {
                        break;
                    }
                    left = metaint > 0 ? left - count : left;
                    if (left == 0) {
                        byte[] text = title();
                        if (text == null) {
                            break;
                        }
                        if (text.length > 0) {
                            synchronized (this) {
                                titles.add(new Title(written, text));
                            }
                        }
                        left = metaint;
                    }
                }
            } catch (IOException exc) {
                synchronized (this) {
                    failure = exc;
                }
            } finally {
                end();
                try {
                    source.close();
                } catch (IOException exc) {
                    // It is closed one way or another.
                }
            }
        }

        private byte[] title() throws IOException {
            byte[] length = new byte[1];
            if (!full(length)) {
                return null;
            }
            byte[] text = new byte[(length[0] & 255) * 16];
            return full(text) ? text : null;
        }

        private boolean full(byte[] target) throws IOException {
            for (int have = 0; have < target.length;) {
                int count = source.read(target, have, target.length - have);
                if (count == C.RESULT_END_OF_INPUT) {
                    return false;
                }
                have += count;
            }
            return true;
        }

        // False when nobody listens any more, or paused for so long that the sound waiting would be lost.
        private synchronized boolean write(byte[] data, int count) {
            if (ended || written + count - read > size - PIECE) {
                return false;
            }
            for (int done = 0; done < count;) {
                int piece = (int) (written / PIECE % pieces.length);
                int place = (int) (written % PIECE);
                int part = Math.min(count - done, PIECE - place);
                if (pieces[piece] == null) {
                    pieces[piece] = new byte[PIECE];
                }
                System.arraycopy(data, done, pieces[piece], place, part);
                written += part;
                done += part;
            }
            if (tap != null) {
                tap.sound(data, 0, count);
            }
            // The title from before the oldest byte is still needed: it tells what plays there.
            while (titles.size() > 1 && second().place <= oldest()) {
                titles.poll();
            }
            notifyAll();
            return true;
        }

        private Title second() {
            var each = titles.iterator();
            each.next();
            return each.next();
        }

        synchronized long oldest() {
            return Math.max(0, written - size);
        }

        synchronized long written() {
            return written;
        }

        synchronized long read() {
            return read;
        }

        synchronized boolean ended() {
            return ended;
        }

        synchronized void end() {
            ended = true;
            notifyAll();
        }

        synchronized byte[] titleAt(long place) {
            byte[] text = null;
            for (Title title : titles) {
                if (title.place <= place) {
                    text = title.text;
                }
            }
            return text;
        }

        /** Where the song heard at this place began, or the oldest byte when it is not remembered from its start. */
        synchronized long songStart(long place) {
            Title found = null;
            for (Title title : titles) {
                if (title.place <= place && (found == null || !java.util.Arrays.equals(found.text, title.text))) {
                    found = title;
                }
            }
            return found == null ? place : Math.max(oldest(), found.place);
        }

        synchronized void tapFrom(Tap next, long place) {
            tap = next;
            for (long at = Math.max(oldest(), place); next != null && at < written;) {
                int start = (int) (at % PIECE);
                int count = (int) Math.min(PIECE - start, written - at);
                next.sound(pieces[(int) (at / PIECE % pieces.length)], start, count);
                at += count;
            }
        }

        synchronized long startAt(Object who, long place) {
            reader = who;
            read = Math.max(oldest(), Math.min(written, place));
            return read;
        }

        /** Waits for the sound, when the end was reached. */
        synchronized int next(Object who, long from, byte[] target, int offset, int length) throws IOException {
            while (written <= from && !ended && reader == who) {
                try {
                    wait();
                } catch (InterruptedException exc) {
                    Thread.currentThread().interrupt();
                    throw new java.io.InterruptedIOException();
                }
            }
            if (reader != who) {
                return C.RESULT_END_OF_INPUT;
            }
            if (written <= from) {
                if (failure != null) {
                    throw failure;
                }
                return C.RESULT_END_OF_INPUT;
            }
            read = Math.max(from, oldest());
            int place = (int) (read % PIECE);
            int count = (int) Math.min(Math.min(length, PIECE - place), written - read);
            System.arraycopy(pieces[(int) (read / PIECE % pieces.length)], place, target, offset, count);
            read += count;
            return count;
        }
    }

    private class Source implements DataSource {
        record Place(Recording recording, long from) {
        }

        private final List<TransferListener> listeners = new ArrayList<>();
        private DataSource plain;
        private Recording recording;
        private long at;
        private int untilTitle;
        private byte[] block; // a title on its way to the player
        private int sent;
        private byte[] told;
        private int metaint; // of the plain one
        private int untilText;
        private int textLeft;
        private Tail follower;

        @Override
        public void addTransferListener(TransferListener listener) {
            listeners.add(listener);
        }

        @Override
        public long open(DataSpec asked) throws IOException {
            // Only a plain stream is asked for titles; lists of pieces (HLS) are not.
            boolean radio = "1".equals(asked.httpRequestHeaders.get("Icy-MetaData")) && asked.position == 0;
            Place place = radio && on ? taken() : null;
            if (place != null) {
                use(place.recording, place.from);
                return C.LENGTH_UNSET;
            }
            DataSource opened = net.createDataSource();
            if (!radio) {
                listeners.forEach(opened::addTransferListener);
            }
            plain = opened; // so close() closes it, also when it fails now
            long length = opened.open(asked);
            if (!radio) {
                return length;
            }
            Map<String, List<String>> headers = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
            opened.getResponseHeaders().forEach((name, value) -> {
                if (name != null) {
                    headers.put(name, value);
                }
            });
            String type = first(headers, "Content-Type").toLowerCase(java.util.Locale.ROOT);
            boolean known = length == C.LENGTH_UNSET && type.matches("audio/(mpeg|mp3|aac|aacp|x-aac)\\b.*");
            kind = !known ? null : type.contains("aac") ? "aac" : "mp3";
            if (!on || !known) {
                keep(null);
                metaint = untilText = number(first(headers, "icy-metaint"), 0);
                follower = known ? follow(kilobits(headers)) : null;
                return length;
            }
            Recording started = new Recording(opened, number(first(headers, "icy-metaint"), 0), kilobits(headers));
            plain = null;
            started.tap = tap;
            keep(started);
            use(started, 0);
            new Thread(started::run, "nagranie").start();
            return C.LENGTH_UNSET;
        }

        private void use(Recording chosen, long from) {
            recording = chosen;
            at = chosen.startAt(this, from);
            untilTitle = TITLE_EVERY;
        }

        @Override
        public int read(byte[] target, int offset, int length) throws IOException {
            if (recording == null) {
                int count = plain.read(target, offset, length);
                if (follower != null && count > 0) {
                    pass(target, offset, count);
                }
                return count;
            }
            if (length == 0) {
                return 0;
            }
            if (!recording.headers.containsKey("icy-metaint")) {
                return sound(target, offset, length);
            }
            if (untilTitle == 0 && block == null) {
                byte[] title = recording.titleAt(at);
                boolean fresh = title != null && title != told;
                block = new byte[fresh ? title.length + 1 : 1];
                if (fresh) {
                    block[0] = (byte) (title.length / 16);
                    System.arraycopy(title, 0, block, 1, title.length);
                    told = title;
                }
                sent = 0;
            }
            if (block != null) {
                int count = Math.min(length, block.length - sent);
                System.arraycopy(block, sent, target, offset, count);
                sent += count;
                if (sent == block.length) {
                    block = null;
                    untilTitle = TITLE_EVERY;
                }
                return count;
            }
            int count = sound(target, offset, Math.min(length, untilTitle));
            if (count > 0) {
                untilTitle -= count;
            }
            return count;
        }

        // The player takes the titles out by itself, and a recording must not have them.
        private void pass(byte[] data, int offset, int count) {
            for (int at = offset, end = offset + count; at < end;) {
                int part = end - at;
                if (textLeft > 0) {
                    part = Math.min(part, textLeft);
                    textLeft -= part;
                } else if (metaint > 0 && untilText == 0) {
                    part = 1;
                    textLeft = (data[at] & 255) * 16;
                    untilText = metaint;
                } else {
                    part = metaint > 0 ? Math.min(part, untilText) : part;
                    untilText -= part;
                    follower.add(data, at, part);
                }
                at += part;
            }
        }

        private int sound(byte[] target, int offset, int length) throws IOException {
            int count = recording.next(this, at, target, offset, length);
            at = count > 0 ? recording.read() : at;
            return count;
        }

        @Override
        public Uri getUri() {
            return recording != null ? recording.uri : plain == null ? null : plain.getUri();
        }

        @Override
        public Map<String, List<String>> getResponseHeaders() {
            return recording != null ? recording.headers : plain == null ? Map.of() : plain.getResponseHeaders();
        }

        // The recording goes on: the player closes this also to jump, or when it has enough for now.
        @Override
        public void close() throws IOException {
            recording = null;
            block = null;
            told = null;
            if (plain != null) {
                DataSource closed = plain;
                plain = null;
                closed.close();
            }
        }
    }

    private static int kilobits(Map<String, List<String>> headers) {
        return Math.max(24, Math.min(320, number(first(headers, "icy-br"), USUAL)));
    }

    private static String first(Map<String, List<String>> headers, String name) {
        List<String> values = headers.get(name);
        return values == null || values.isEmpty() ? "" : values.get(0).trim();
    }

    private static int number(String text, int otherwise) {
        try {
            return Integer.parseInt(text.split("[^0-9]", 2)[0]);
        } catch (NumberFormatException exc) {
            return otherwise;
        }
    }
}
