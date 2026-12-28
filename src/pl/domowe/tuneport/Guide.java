package pl.domowe.tuneport;

import android.content.Context;
import android.util.Log;
import android.util.Xml;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Iterator;
import java.util.zip.GZIPInputStream;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.xmlpull.v1.XmlPullParser;
import org.xmlpull.v1.XmlPullParserException;

/**
 * What is on the air, from epg.ovh: a small file GitHub makes of it once a day (test/make-guide.py), or without it the whole week in XMLTV.
 * Only today and tomorrow are kept:
 * {"at": ms, "stations": {name: [[start, end, title, about], ...]}}, times in minutes since 1970.
 */
class Guide {
    private static final String READY = "https://notoco.github.io/tuneport/guide-app.json";
    private static final String ADDRESS = "https://epg.ovh/pl/radio.gz";
    private static final long DAY = 24 * 3600 * 1000;
    private static final int PACKED = 4_000_000;
    private static final int UNPACKED = 40_000_000;

    private Guide() {
    }

    /** The kept one for a day, then a new one; when that fails, the kept one still has tomorrow. */
    static synchronized byte[] read(Context context) throws IOException {
        File file = new File(context.getCacheDir(), "guide.json");
        long age = System.currentTimeMillis() - file.lastModified();
        if (file.exists() && age >= 0 && age < DAY) {
            return Files.readAllBytes(file.toPath());
        }
        try {
            long from = LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toEpochSecond() / 60;
            byte[] made = load(from, from + 2 * 24 * 60).toString().getBytes("UTF-8");
            File part = new File(context.getCacheDir(), "guide.part");
            Files.write(part.toPath(), made);
            Files.move(part.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING);
            return made;
        } catch (IOException | XmlPullParserException | JSONException | RuntimeException exc) {
            if (file.exists()) {
                return Files.readAllBytes(file.toPath());
            }
            throw new IOException(exc);
        }
    }

    private static JSONObject load(long from, long to) throws IOException, XmlPullParserException, JSONException {
        try {
            return ready(new JSONObject(new String(MainActivity.bytes(READY, PACKED), "UTF-8")), from, to);
        } catch (IOException | JSONException | RuntimeException exc) {
            Log.w("Tuneport", "guide", exc);
        }
        return make(new GZIPInputStream(new ByteArrayInputStream(MainActivity.bytes(ADDRESS, PACKED))), from, to);
    }

    // An old file would end before tomorrow does, so then the source is asked.
    private static JSONObject ready(JSONObject file, long from, long to) throws IOException, JSONException {
        long now = System.currentTimeMillis();
        if (Math.abs(now - file.getLong("at")) > 30 * 3600 * 1000L) {
            throw new IOException("stary");
        }
        JSONObject all = file.getJSONObject("stations");
        JSONObject stations = new JSONObject();
        for (Iterator<String> names = all.keys(); names.hasNext(); ) {
            String name = names.next();
            JSONArray shows = all.getJSONArray(name);
            JSONArray kept = new JSONArray();
            for (int index = 0; index < shows.length(); index++) {
                JSONArray show = shows.getJSONArray(index);
                if (show.getLong(1) > from && show.getLong(0) < to) {
                    kept.put(new JSONArray().put(show.getLong(0)).put(show.getLong(1)).put(show.getString(2)).put(show.getString(3)));
                }
            }
            if (kept.length() > 0) {
                stations.put(name, kept);
            }
        }
        if (stations.length() == 0) {
            throw new IOException("pusty");
        }
        return new JSONObject().put("at", now).put("stations", stations);
    }

    private static JSONObject make(InputStream xml, long from, long to) throws IOException, XmlPullParserException, JSONException {
        JSONObject stations = new JSONObject();
        XmlPullParser parser = Xml.newPullParser();
        parser.setInput(new Limited(xml), "UTF-8");
        while (parser.next() != XmlPullParser.END_DOCUMENT) {
            if (parser.getEventType() != XmlPullParser.START_TAG || !parser.getName().equals("programme")) {
                continue;
            }
            String station = parser.getAttributeValue(null, "channel");
            long start = minutes(parser.getAttributeValue(null, "start"));
            long end = minutes(parser.getAttributeValue(null, "stop"));
            // Most of the week is not needed: passed over before its texts are read, as a TV is slow.
            if (station == null || start < 0 || end <= start || end <= from || start >= to) {
                continue;
            }
            String title = "";
            String about = "";
            int depth = parser.getDepth();
            while (parser.next() != XmlPullParser.END_TAG || parser.getDepth() > depth) {
                if (parser.getEventType() == XmlPullParser.END_DOCUMENT) {
                    throw new IOException("ucięty");
                }
                if (parser.getEventType() == XmlPullParser.START_TAG && parser.getName().equals("title")) {
                    title = cut(parser.nextText(), 120);
                } else if (parser.getEventType() == XmlPullParser.START_TAG && parser.getName().equals("desc")) {
                    about = cut(parser.nextText(), 400);
                }
            }
            if (title.isEmpty()) {
                continue;
            }
            JSONArray list = stations.optJSONArray(station);
            if (list == null) {
                list = new JSONArray();
                stations.put(station, list);
            }
            // One programme is often given in pieces, the last of them a minute long.
            JSONArray before = list.optJSONArray(list.length() - 1);
            if (before != null && before.getString(2).equals(title) && Math.abs(start - before.getLong(1)) <= 1) {
                before.put(1, end);
                if (before.getString(3).isEmpty()) {
                    before.put(3, about);
                }
            } else {
                list.put(new JSONArray().put(start).put(end).put(title).put(about));
            }
        }
        if (stations.length() == 0) {
            throw new IOException("pusty");
        }
        return new JSONObject().put("at", System.currentTimeMillis()).put("stations", stations);
    }

    // "20261228070000 +0100"; by hand, as DateTimeFormatter took most of the time.
    private static long minutes(String time) {
        try {
            int zone = Integer.parseInt(time.substring(15));
            return LocalDate.of(number(time, 0, 4), number(time, 4, 6), number(time, 6, 8)).toEpochDay() * 24 * 60 + number(time, 8, 10) * 60 + number(time, 10, 12) - (zone / 100 * 60 + zone % 100);
        } catch (RuntimeException exc) {
            return -1;
        }
    }

    private static int number(String text, int from, int to) {
        return Integer.parseInt(text.substring(from, to));
    }

    private static String cut(String text, int most) {
        String clean = text.trim().replaceAll("\\s+", " ");
        return clean.length() <= most ? clean : clean.substring(0, most - 1).trim() + "…";
    }

    /** A small packed file may hide a huge one. */
    private static class Limited extends FilterInputStream {
        private long left = UNPACKED;

        Limited(InputStream in) {
            super(in);
        }

        @Override
        public int read() throws IOException {
            byte[] one = new byte[1];
            return read(one, 0, 1) < 0 ? -1 : one[0] & 255;
        }

        @Override
        public int read(byte[] into, int start, int length) throws IOException {
            int count = super.read(into, start, length);
            left -= Math.max(0, count);
            if (left < 0) {
                throw new IOException("za duże");
            }
            return count;
        }
    }
}
