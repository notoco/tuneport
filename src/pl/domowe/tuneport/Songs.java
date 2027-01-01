package pl.domowe.tuneport;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;
import androidx.media3.common.util.UnstableApi;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Songs told by the stations: the list of those heard, and their covers from Deezer. */
@UnstableApi
class Songs {
    private static final int KEPT = 300;
    private static final long SAME = 15 * 60_000;
    private static final long DAY = 24 * 60 * 60_000;
    private static final long LONGEST = 10 * 60_000; // hardly any song on the radio is longer
    private static final Pattern CODE = Pattern.compile("\\\\u([0-9a-fA-F]{4})");

    private Songs() {
    }

    /** Stations send also slogans, adverts and their own names; a song is "artist - title". */
    static boolean isSong(String text, String station) {
        String[] parts = text.split("\\s+[-–—]\\s+", 2);
        return parts.length == 2 && text.length() <= 140 && !words(parts[0]).isEmpty() && !words(parts[1]).isEmpty()
                && !plain(text).contains(plain(station)) && !text.contains("http") && !plain(text).contains("reklam");
    }

    /** Some stations put their name first: "Eska ROCK: Lombard - Gołębi puch". */
    static String clean(String told, String station) {
        // ESKA writes an apostrophe as a code, a backslash and u0027.
        Matcher code = CODE.matcher(told);
        StringBuffer read = new StringBuffer(); // a StringBuilder needs Android 14 here
        while (code.find()) {
            code.appendReplacement(read, Matcher.quoteReplacement(String.valueOf((char) Integer.parseInt(code.group(1), 16))));
        }
        String text = code.appendTail(read).toString();
        int colon = text.indexOf(": ");
        if (colon < 0) {
            return text;
        }
        List<String> name = words(station);
        name.removeIf((word) -> word.matches("fm|polskie|\\d+"));
        boolean own = words(text.substring(0, colon)).stream().anyMatch(name::contains);
        return own && colon < 40 && !text.substring(0, colon).matches(".*\\s[-–—]\\s.*") ? text.substring(colon + 2).trim() : text;
    }

    static synchronized void heard(Context context, String song, String station) {
        try {
            JSONArray before = new JSONArray(list(context));
            // Coming back to a station, or reconnecting, tells the same song again.
            for (int place = 0; place < before.length(); place++) {
                JSONObject last = before.getJSONObject(place);
                if (last.optString("station").equals(station)) {
                    if (last.optString("song").equals(song) && System.currentTimeMillis() - last.optLong("time") < SAME) {
                        return;
                    }
                    break;
                }
            }
            JSONArray all = new JSONArray().put(new JSONObject().put("song", song).put("station", station).put("time", System.currentTimeMillis()));
            for (int place = 0; place < Math.min(before.length(), KEPT - 1); place++) {
                all.put(before.get(place));
            }
            store(context).edit().putString("list", all.toString()).apply();
        } catch (JSONException exc) {
            Log.w("Tuneport", "songs", exc);
        }
    }

    /**
     * Some stations get stuck on one title for days. How long a song may still be told, in ms: 0 when it was told too long already.
     * It is kept for each station, as turning it off and on must not start the time again.
     */
    static long left(Context context, String station, String song) {
        SharedPreferences told = told(context);
        String[] last = told.getString(station, "").split(" ", 2); // since when, and the song
        long now = System.currentTimeMillis();
        if (last.length < 2 || !last[1].equals(song) || Long.parseLong(last[0]) > now) {
            told.edit().putString(station, now + " " + song).apply();
            return LONGEST;
        }
        return Math.max(0, Long.parseLong(last[0]) + LONGEST - now);
    }

    /**
     * Only a title with a cover is surely a song; without one it may be a programme, which lasts for hours.
     * A station may have a few servers, each stuck on a title of its own, so all of them are kept, for a day.
     */
    static void stuck(Context context, String station, String song) {
        long now = System.currentTimeMillis();
        SharedPreferences told = told(context);
        SharedPreferences.Editor changed = told.edit();
        told.getAll().forEach((name, since) -> {
            if (since instanceof Long && Math.abs(now - (Long) since) > DAY) {
                changed.remove(name);
            }
        });
        changed.putLong(station + " " + song, now).apply();
    }

    static boolean isStuck(Context context, String station, String song) {
        return Math.abs(System.currentTimeMillis() - told(context).getLong(station + " " + song, 0)) < DAY;
    }

    private static SharedPreferences told(Context context) {
        return context.getSharedPreferences("told", Context.MODE_PRIVATE);
    }

    static String list(Context context) {
        return store(context).getString("list", "[]");
    }

    static void clear(Context context) {
        store(context).edit().clear().apply();
    }

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("songs", Context.MODE_PRIVATE);
    }

    /** The address of the cover, or null when no answer fits both the artist and the title. */
    static String cover(String song) throws IOException, JSONException {
        String[] parts = song.split("\\s+[-–—]\\s+", 2);
        String query = String.join(" ", words(parts[0])) + " " + String.join(" ", words(parts[1]));
        byte[] reply = Screen.bytes("https://api.deezer.com/search?limit=8&q=" + Uri.encode(query), 2_000_000);
        JSONArray found = new JSONObject(new String(reply, StandardCharsets.UTF_8)).optJSONArray("data");
        for (int place = 0; found != null && place < found.length(); place++) {
            JSONObject one = found.getJSONObject(place);
            String cover = one.getJSONObject("album").optString("cover_big");
            // Some stations tell the title first.
            String artist = one.getJSONObject("artist").getString("name");
            String title = one.getString("title");
            if (cover.startsWith("https://") && (fits(parts[0], artist) && fits(parts[1], title) || fits(parts[1], artist) && fits(parts[0], title))) {
                return cover;
            }
        }
        return null;
    }

    private static boolean fits(String wanted, String found) {
        List<String> one = words(wanted);
        List<String> two = words(found);
        long shared = two.stream().filter(one::contains).count();
        return shared > 0 && shared >= 0.6 * Math.min(one.size(), two.size());
    }

    static String plain(String text) {
        return Normalizer.normalize(text.toLowerCase(Locale.ROOT).replace('ł', 'l'), Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
    }

    private static List<String> words(String text) {
        List<String> words = new ArrayList<>();
        for (String word : plain(text).replaceAll("\\(.*?\\)|\\[.*?\\]", " ").replaceAll("['’`]", "").replaceAll("(?<=\\p{L})!(?=\\p{L})", "i").split("[^\\p{L}\\p{N}]+")) {
            if (!word.isEmpty() && !word.matches("the|a|an|feat|ft|featuring|and|i|x|vs|remix|edit|radio|version")) {
                words.add(word);
            }
        }
        return words;
    }
}
