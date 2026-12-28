package pl.domowe.tuneport;

import android.net.Uri;
import android.util.Log;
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
 * from the end, or from an earlier place after a jump. When the network breaks, the player goes on from the memory, and a new connection is joined to it. Only for MP3 and AAC, which can be played from any place; others go straight to the player.
 */
@UnstableApi
class TimeShift implements DataSource.Factory {
    static final long KEPT = 3 * 60_000; // ms; a few megabytes
    private static final long HELD = 60_000; // when it cannot be turned back: only for holes in the network and for recording
    private static final int PIECE = 1 << 16;
    private static final int TITLE_EVERY = 16000; // bytes of sound between the titles, as the player is told
    private static final long HEAD_START = 1000; // ms
    private static final int SAME = 1024; // bytes that must agree to join two connections
    private static final int SILENCE = 1500; // ms without any sound, then a second connection is tried
    private static final int CONNECTING = 6000;
    private static final int SETTLED = 1500; // ms in which a new connection sends its stock
    private static final int GIVE_UP = 60_000; // ms with nothing to play
    private static final int USUAL = 128; // kbit/s, when the station does not tell

    /** Gets the sound alone, without the titles between its pieces. */
    interface Tap {
        void sound(byte[] data, int offset, int count);
    }

    private final DataSource.Factory net;
    private volatile Tap tap;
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

    /** The phone has another network now: the old connection is probably dead, though it does not know yet. */
    synchronized void moved() {
        if (current != null) {
            current.moved();
        }
    }

    /** Frees the memory: at another station, at the end, and when switched off. */
    synchronized void stop() {
        keep(null);
        from = -1;
        kind = null;
    }

    /** From so many bytes before the newest one: the player always has a stock it has not played yet. Null ends it. */
    synchronized void record(Tap next, long back) {
        tap = next;
        if (current != null) {
            current.tapFrom(next, current.written() - back);
        }
    }

    /** The next opening goes back to this byte of what is remembered. */
    synchronized void startFrom(long place) {
        from = place;
    }

    /** Bytes in a second of the station of now, as it tells. */
    synchronized int bytesPerSecond() {
        return current != null ? current.bytesPerSecond : USUAL * 125;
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
        private final DataSource.Factory net;
        private final DataSpec asked;
        private final String kind;
        private Line active; // whose sound is remembered now
        private boolean dead; // it broke off
        private Line spare; // a new connection, until it is joined to what is remembered
        private boolean moved; // the phone changed its network
        private int tries;
        private long triedAt;
        private long heardAt = System.nanoTime();
        private long usualGap; // ms between the pieces a station sends
        /** Other addresses of the same station. */
        volatile List<String> spares = List.of();
        /** ms of sound the player still has. */
        volatile long left = Long.MAX_VALUE;
        private long written;
        private long read; // by the player
        private Object reader; // the last who opened it: one being closed may still read for a while
        private boolean ended;
        private Tap tap;
        private IOException failure;
        int joined;
        int holes; // of those joined
        long base = -1; // ms: how far behind the newest byte the sound is when it is "live"
        boolean turned; // back by the user or by a pause; any other delay is only a stock and is not shown
        final long since = System.nanoTime();

        Recording(DataSource source, int metaint, int kilobits, long kept, DataSource.Factory net, DataSpec asked, String kind) {
            this.net = net;
            this.asked = asked;
            this.kind = kind;
            active = new Line(this, source, metaint);
            headers = headers(source);
            if (metaint > 0) {
                headers.put("icy-metaint", List.of(String.valueOf(TITLE_EVERY)));
            }
            uri = source.getUri();
            bytesPerSecond = kilobits * 125;
            pieces = new byte[(int) (kept / 1000 * bytesPerSecond / PIECE) + 2][];
            size = (long) (pieces.length - 1) * PIECE;
        }

        Uri asked() {
            return asked.uri;
        }

        void begin() {
            active.start();
            Thread keeper = new Thread(this::watch, "opiekun radia");
            keeper.setDaemon(true);
            keeper.start();
        }

        // ---- a drop of the network: a second connection next to the first, joined where both have the same sound ----

        private static long since(long nanos) {
            return (System.nanoTime() - nanos) / 1_000_000;
        }

        private synchronized void watch() {
            while (!ended) {
                try {
                    wait(500);
                } catch (InterruptedException exc) {
                    end();
                }
                boolean silent = dead || moved || since(heardAt) > Math.max(SILENCE, Math.min(5000, usualGap * 3 / 2));
                if (spare != null && spare.count == 0 && since(triedAt) > CONNECTING) {
                    spare = null; // it hangs
                }
                // The old one plays on, and the two do not agree: kept longer, the spare would only fill the memory.
                if (spare != null && spare.count > 0 && !silent && since(spare.firstAt) > CONNECTING) {
                    spare = null;
                }
                if (spare == null && silent && since(triedAt) > (left < 2000 ? 1000 : Math.min(2500, 1000 + tries * 100L))) {
                    triedAt = System.nanoTime();
                    // Now and then another address, as also a server may be the one that broke.
                    List<String> others = spares;
                    boolean other = ++tries % 3 == 0 && !others.isEmpty();
                    DataSpec spec = other ? asked.withUri(Uri.parse(others.get(tries / 3 % others.size()))) : asked;
                    spare = new Line(this, net.createDataSource(), spec);
                    spare.start();
                }
                // The old connection may still bring what is missing, so the hole is accepted only when nothing else is left.
                if (spare != null && spare.count > 0 && since(spare.firstAt) > (left < 2000 ? 400 : SETTLED) && (dead || moved || left < 6000)) {
                    join(true);
                }
                if (dead && written <= read && since(heardAt) > GIVE_UP) {
                    end();
                }
            }
        }

        synchronized void moved() {
            moved = true;
            if (spare != null && spare.count == 0) {
                spare = null;
            }
            triedAt = 0;
            notifyAll();
        }

        /** A piece of sound from a connection; false when it is not needed any more. */
        private synchronized boolean heard(Line line, byte[] data, int count) {
            if (ended) {
                return false;
            }
            if (line == active) {
                long gap = since(heardAt);
                usualGap = gap < 5000 ? Math.max(usualGap, gap) : usualGap;
                heardAt = System.nanoTime();
                if (!write(data, 0, count)) {
                    end();
                    return false;
                }
            } else if (line == spare) {
                line.keep(data, count);
            } else {
                return false;
            }
            if (spare != null) {
                join(false);
            }
            return !ended;
        }

        private synchronized void named(Line line, byte[] text) {
            if (line == active) {
                titles.add(new Title(written, text));
            } else if (line == spare) {
                line.titles.add(new Title(line.count, text));
            }
        }

        private synchronized void gone(Line line, IOException exc) {
            if (line == active) {
                dead = true;
                failure = exc;
            } else if (line == spare) {
                spare = null;
            }
            notifyAll();
        }

        // Servers send the last seconds again to everyone who connects, the same to a byte: so the newest bytes are looked for in the new connection.
        private void join(boolean anyway) {
            Line next = spare;
            byte[] end = new byte[(int) Math.min(SAME, written)];
            for (int at = 0; at < end.length; at++) {
                long place = written - end.length + at;
                end[at] = pieces[(int) (place / PIECE % pieces.length)][(int) (place % PIECE)];
            }
            int found = end.length < SAME ? -1 : find(next.stock, next.count, end);
            if (found < 0 && !anyway) {
                return;
            }
            int from = found < 0 ? frame(next.stock, next.count) : found + end.length;
            long shift = written - from;
            Title before = null;
            for (Title title : next.titles) {
                if (title.place >= from) {
                    titles.add(new Title(title.place + shift, title.text));
                } else {
                    before = title;
                }
            }
            if (found < 0 && before != null) {
                titles.add(new Title(written, before.text));
            }
            active = next;
            spare = null;
            dead = moved = false;
            failure = null;
            tries = 0;
            heardAt = System.nanoTime();
            byte[] sound = next.stock;
            next.stock = null;
            if (!write(sound, from, next.count - from)) {
                end();
            }
            joined++;
            holes += found < 0 ? 1 : 0;
            Log.i("Tuneport", found < 0 ? "radio joined with a hole" : "radio joined without a loss");
        }

        private static int find(byte[] all, int count, byte[] part) {
            for (int at = 0; at <= count - part.length; at++) {
                int same = 0;
                while (same < part.length && all[at + same] == part[same]) {
                    same++;
                }
                if (same == part.length) {
                    return at;
                }
            }
            return -1;
        }

        // Where a frame of MP3 or AAC begins.
        private static int frame(byte[] all, int count) {
            for (int at = 0; at < count - 1; at++) {
                if ((all[at] & 255) == 255 && (all[at + 1] & 0xe0) == 0xe0) {
                    return at;
                }
            }
            return 0;
        }

        // False when nobody listens any more, or paused for so long that the sound waiting would be lost.
        private synchronized boolean write(byte[] data, int offset, int count) {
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
                System.arraycopy(data, offset + done, pieces[piece], place, part);
                written += part;
                done += part;
            }
            if (tap != null) {
                tap.sound(data, offset, count);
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

    /** One connection with the station. */
    private static class Line extends Thread {
        private final Recording recording;
        private final DataSource source;
        private final DataSpec asked; // null: already open
        private int metaint;
        // Of a spare one: its sound until it is joined.
        private byte[] stock = new byte[1 << 16];
        private int count;
        private long firstAt;
        private final List<Recording.Title> titles = new ArrayList<>();

        Line(Recording recording, DataSource source, int metaint) {
            super("radio");
            this.recording = recording;
            this.source = source;
            this.metaint = metaint;
            asked = null;
        }

        Line(Recording recording, DataSource source, DataSpec asked) {
            super("radio, zapasowe");
            this.recording = recording;
            this.source = source;
            this.asked = asked;
        }

        // Called with the recording locked.
        private void keep(byte[] data, int size) {
            firstAt = count == 0 ? System.nanoTime() : firstAt;
            if (count + size > stock.length) {
                stock = java.util.Arrays.copyOf(stock, Math.max(stock.length * 2, count + size));
            }
            System.arraycopy(data, 0, stock, count, size);
            count += size;
        }

        @Override
        public void run() {
            IOException failure = null;
            try {
                if (asked == null || opened()) {
                    listen();
                }
            } catch (IOException exc) {
                failure = exc;
            } finally {
                recording.gone(this, failure);
                try {
                    source.close();
                } catch (IOException exc) {
                    // It is closed one way or another.
                }
            }
        }

        // Another address may give another kind of sound, which cannot be joined.
        private boolean opened() throws IOException {
            source.open(asked);
            Map<String, List<String>> headers = headers(source);
            metaint = number(first(headers, "icy-metaint"), 0);
            return recording.kind.equals(kindOf(headers)) && kilobits(headers) * 125 == recording.bytesPerSecond;
        }

        private void listen() throws IOException {
            byte[] buffer = new byte[8192];
            int left = metaint > 0 ? metaint : Integer.MAX_VALUE;
            while (true) {
                int count = source.read(buffer, 0, Math.min(buffer.length, left));
                if (count == C.RESULT_END_OF_INPUT || !recording.heard(this, buffer, count)) {
                    return;
                }
                left = metaint > 0 ? left - count : left;
                if (left == 0) {
                    byte[] text = title();
                    if (text == null) {
                        return;
                    }
                    if (text.length > 0) {
                        recording.named(this, text);
                    }
                    left = metaint;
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
            Map<String, List<String>> headers = headers(opened);
            kind = length == C.LENGTH_UNSET ? kindOf(headers) : null;
            boolean known = kind != null;
            if (!known) {
                keep(null);
                return length;
            }
            Recording started = new Recording(opened, number(first(headers, "icy-metaint"), 0), kilobits(headers), on ? KEPT : HELD, net, asked, kind);
            plain = null;
            started.tap = tap;
            keep(started);
            use(started, 0);
            started.begin();
            // The sound starts a moment later than it could, and this moment stays as a stock.
            try {
                Thread.sleep(HEAD_START);
            } catch (InterruptedException exc) {
                Thread.currentThread().interrupt();
                throw new java.io.InterruptedIOException();
            }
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
                return plain.read(target, offset, length);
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

    private static Map<String, List<String>> headers(DataSource source) {
        Map<String, List<String>> headers = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        source.getResponseHeaders().forEach((name, value) -> {
            if (name != null) {
                headers.put(name, value);
            }
        });
        return headers;
    }

    private static String kindOf(Map<String, List<String>> headers) {
        String type = first(headers, "Content-Type").toLowerCase(java.util.Locale.ROOT);
        return !type.matches("audio/(mpeg|mp3|aac|aacp|x-aac)\\b.*") ? null : type.contains("aac") ? "aac" : "mp3";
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
