package pl.domowe.tuneport;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.util.Log;
import android.webkit.MimeTypeMap;
import java.io.ByteArrayOutputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/** Saves the sound of a station to a file just as it comes, so nothing is lost: MP3 or AAC. Android lists it as any other music. */
class Recorder implements TimeShift.Tap {
    static final String FOLDER = Environment.DIRECTORY_MUSIC + "/Nagrania z radia/";
    private static final Uri MUSIC = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
    private static final int TAG = 1024; // bytes kept at the start for the names, which are known only at the end
    private static final int SEARCHED = 1 << 14;

    private record Song(String name, long at) {
    }

    private final ContentResolver files;
    private final String station;
    private final String kind;
    private final String programme; // or null: named after the song
    private final LocalDateTime began;
    private final ExecutorService writer = Executors.newSingleThreadExecutor(); // the network and the player never wait for the disk
    private final List<Song> songs = new ArrayList<>(); // only for the writer
    private ByteArrayOutputStream start = new ByteArrayOutputStream(); // until the first whole frame is found
    private Uri file;
    private ParcelFileDescriptor opened;
    private FileChannel out;
    private volatile long size; // of the sound
    private volatile boolean failed;

    Recorder(ContentResolver files, String station, String kind, long before, String programme) {
        this.programme = programme == null ? null : programme.replaceAll("\\s+[-–—]\\s+", ", "); // a dash divides an artist from a title
        this.files = files;
        this.station = station;
        this.kind = kind;
        began = LocalDateTime.now().minusSeconds(before / 1000);
        writer.execute(this::create);
    }

    private void create() {
        try {
            ContentValues about = new ContentValues();
            about.put(MediaStore.MediaColumns.DISPLAY_NAME, nameOf(null) + "." + kind);
            about.put(MediaStore.MediaColumns.MIME_TYPE, "mp3".equals(kind) ? "audio/mpeg" : MimeTypeMap.getSingleton().getMimeTypeFromExtension(kind));
            about.put(MediaStore.MediaColumns.RELATIVE_PATH, FOLDER);
            about.put(MediaStore.MediaColumns.IS_PENDING, 1);
            file = files.insert(MUSIC, about);
            opened = files.openFileDescriptor(file, "rw");
            out = new FileOutputStream(opened.getFileDescriptor()).getChannel();
            put(tag(station, station, "Nagrania z radia", TAG));
        } catch (IOException | RuntimeException exc) {
            fail(exc);
        }
    }

    @Override
    public void sound(byte[] data, int offset, int count) {
        byte[] copy = java.util.Arrays.copyOfRange(data, offset, offset + count);
        write(() -> {
            if (failed) {
                return;
            }
            try {
                if (start == null) {
                    put(copy);
                    size += copy.length;
                    return;
                }
                start.write(copy);
                byte[] first = start.toByteArray();
                int from = "aac".equals(kind) ? firstFrame(first) : 0;
                if (from >= 0 || first.length > SEARCHED) {
                    from = Math.max(0, from);
                    start = null;
                    put(java.util.Arrays.copyOfRange(first, from, first.length));
                    size += first.length - from;
                }
            } catch (IOException exc) {
                fail(exc);
            }
        });
    }

    // A piece on its way when the recording was ended comes too late.
    private void write(Runnable work) {
        try {
            writer.execute(work);
        } catch (RejectedExecutionException exc) {
            Log.i("Tuneport", "after the end");
        }
    }

    void song(String name) {
        write(() -> songs.add(new Song(name, size)));
    }

    long size() {
        return size;
    }

    boolean failed() {
        return failed;
    }

    /** Ends the file; cut: bytes at the end that were not heard yet. Then tells if there is a recording. */
    void finish(long cut, Consumer<Boolean> done) {
        writer.execute(() -> done.accept(close(cut)));
        writer.shutdown();
    }

    void await() {
        try {
            writer.awaitTermination(3, TimeUnit.SECONDS);
        } catch (InterruptedException exc) {
            Thread.currentThread().interrupt();
        }
    }

    private boolean close(long cut) {
        if (file == null) {
            return false;
        }
        boolean kept = false;
        try {
            if (out != null) {
                if (cut > 0 && cut < size) {
                    size -= cut;
                    out.truncate(TAG + size);
                }
                String song = mainSong();
                String[] parts = song == null ? null : song.split("\\s+[-–—]\\s+", 2);
                String day = began.format(DateTimeFormatter.ofPattern("d.MM.yyyy H:mm"));
                out.position(0);
                put(parts == null || parts.length < 2 ? tag(programme != null ? programme + ", " + day : station + ", " + day, station, "Nagrania z radia", TAG) : tag(parts[1], parts[0], "Nagrania z radia", TAG));
            }
            shut();
            if (size > 0) {
                ContentValues about = new ContentValues();
                about.put(MediaStore.MediaColumns.DISPLAY_NAME, nameOf(mainSong()) + "." + kind);
                about.put(MediaStore.MediaColumns.IS_PENDING, 0);
                files.update(file, about, null, null);
                kept = true;
            } else {
                files.delete(file, null, null);
            }
        } catch (IOException | RuntimeException exc) {
            fail(exc);
        } finally {
            shut(); // also when the phone is full
        }
        return kept;
    }

    private void shut() {
        try {
            if (out != null) {
                out.close();
            }
            if (opened != null) {
                opened.close();
            }
        } catch (IOException exc) {
            fail(exc);
        }
    }

    // The song that fills most of the recording gives it its name; a long one is of the station.
    private String mainSong() {
        if (programme != null) {
            return programme;
        }
        for (int place = 0; place < songs.size(); place++) {
            long end = place + 1 < songs.size() ? songs.get(place + 1).at : size;
            if (Math.min(end, size) - songs.get(place).at > size * .6) {
                return songs.get(place).name;
            }
        }
        return null;
    }

    private String nameOf(String song) {
        String name = began.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH.mm")) + " " + station + (song == null ? "" : " - " + song);
        name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}\\s]+", " ").trim();
        return name.length() > 110 ? name.substring(0, 110).trim() : name;
    }

    private void put(byte[] data) throws IOException {
        ByteBuffer left = ByteBuffer.wrap(data);
        while (left.hasRemaining()) {
            out.write(left);
        }
    }

    private void fail(Exception exc) {
        Log.w("Tuneport", "recording", exc);
        failed = true;
    }

    /** ID3v2.4 with a title, an artist and an album, always of the same size. */
    static byte[] tag(String title, String artist, String album, int room) {
        ByteBuffer tag = ByteBuffer.allocate(room);
        tag.put(new byte[] {'I', 'D', '3', 4, 0, 0});
        size(tag, room - 10);
        String[][] frames = {{"TIT2", title}, {"TPE1", artist}, {"TALB", album}};
        for (String[] frame : frames) {
            String text = frame[1].codePointCount(0, frame[1].length()) > 70 ? frame[1].substring(0, frame[1].offsetByCodePoints(0, 70)) : frame[1];
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            tag.put(frame[0].getBytes(StandardCharsets.US_ASCII));
            size(tag, bytes.length + 1);
            tag.put(new byte[] {0, 0, 3}).put(bytes);
        }
        return tag.array();
    }

    private static void size(ByteBuffer tag, int size) {
        tag.put((byte) (size >> 21 & 127)).put((byte) (size >> 14 & 127)).put((byte) (size >> 7 & 127)).put((byte) (size & 127));
    }

    /** Where the first ADTS frame begins, known by two more that follow it; -1 when not found yet. Android does not know a file that begins in the middle of one. */
    static int firstFrame(byte[] data) {
        for (int from = 0; from < data.length; from++) {
            int at = from;
            for (int frames = 0; frames < 3; frames++) {
                if (at + 6 > data.length) {
                    at = -1;
                    break;
                }
                int length = (data[at + 3] & 3) << 11 | (data[at + 4] & 255) << 3 | (data[at + 5] & 255) >> 5;
                if ((data[at] & 255) != 255 || (data[at + 1] & 0xF6) != 0xF0 || length < 7) {
                    at = -1;
                    break;
                }
                at += length;
            }
            if (at >= 0) {
                return from;
            }
        }
        return -1;
    }

    /** Files left open when the app was killed in the middle of recording: what they hold can be played. */
    static void rescue(ContentResolver files) {
        Bundle asked = new Bundle();
        asked.putInt(MediaStore.QUERY_ARG_MATCH_PENDING, MediaStore.MATCH_ONLY);
        asked.putString(ContentResolver.QUERY_ARG_SQL_SELECTION, MediaStore.MediaColumns.RELATIVE_PATH + " = ?");
        asked.putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, new String[] {FOLDER});
        try (Cursor rows = files.query(MUSIC, new String[] {MediaStore.MediaColumns._ID}, asked, null)) {
            while (rows != null && rows.moveToNext()) {
                ContentValues about = new ContentValues();
                about.put(MediaStore.MediaColumns.IS_PENDING, 0);
                files.update(ContentUris.withAppendedId(MUSIC, rows.getLong(0)), about, null, null);
            }
        } catch (RuntimeException exc) {
            Log.w("Tuneport", "rescue", exc);
        }
    }
}
