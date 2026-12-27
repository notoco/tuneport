package pl.domowe.tuneport;

import android.content.Context;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.session.MediaConstants;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What a car shows: favorites, stations by category, records and recordings, no deeper than needed, as the driver has no time to search.
 * The page leaves its lists here in two files, so the car has them also when the app is closed. Before the first run there are only the stations shipped with the app.
 */
@UnstableApi
class Library {
    static final String ROOT = "car";
    static final String STATIONS = "stations"; // {stations: […], cats: [[id, name], …]}
    static final String OWN = "own"; // {favorites: […], records: [{folder, name, artist, items: […]}]}
    static final String AIR = "air"; // {id of a station: [[from, to, title], …]}, for the widget; empty when the guide is off
    private static final String FAVORITES = "car/favorites";
    private static final String RADIO = "car/radio";
    private static final String MUSIC = "car/music";
    private static final String TAPES = "car/tapes";
    private static final char IN = '\n'; // between the list and its item
    private static final int LONGEST = 100;
    private static final int AROUND = 100;

    /** Items to play, as the page gives them, and which goes first. */
    record Picked(JSONArray items, int index) {
    }

    private final Context context;
    private final Map<String, JSONObject> read = new HashMap<>();
    private final Map<String, Long> readAt = new HashMap<>();

    Library(Context context) {
        this.context = context;
    }

    private static Path file(Context context, String name) {
        return new File(context.getFilesDir(), "car-" + name + ".json").toPath();
    }

    static void keep(Context context, String name, String json) throws IOException {
        if (!List.of(STATIONS, OWN, AIR).contains(name)) {
            return;
        }
        Path part = Files.createTempFile(context.getFilesDir().toPath(), "car", ".part");
        try {
            Files.write(part, json.getBytes(StandardCharsets.UTF_8));
            Files.move(part, file(context, name), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } finally {
            Files.deleteIfExists(part);
        }
    }

    private JSONObject lists(String name) {
        try {
            Path file = file(context, name);
            long at = Files.exists(file) ? Files.getLastModifiedTime(file).toMillis() : 0;
            if (!read.containsKey(name) || readAt.get(name) != at) {
                read.put(name, at > 0 ? new JSONObject(new String(Files.readAllBytes(file), StandardCharsets.UTF_8)) : name.equals(STATIONS) ? shipped() : new JSONObject());
                readAt.put(name, at);
            }
        } catch (IOException | JSONException exc) {
            Log.w("Tuneport", "library", exc);
        }
        return read.getOrDefault(name, new JSONObject());
    }

    Context context() {
        return context;
    }

    synchronized List<JSONObject> favorites() {
        return playable(FAVORITES);
    }

    synchronized JSONArray programme(String station) {
        return lists(AIR).optJSONArray(station);
    }

    /** A favorite with the others around it; null when it is not one any more. */
    synchronized Picked favorite(String id) throws JSONException {
        return pick(FAVORITES + IN + id);
    }

    private JSONObject shipped() throws IOException, JSONException {
        try (InputStream all = context.getAssets().open("stations.json")) {
            return new JSONObject().put("stations", new JSONArray(new String(Bytes.read(all, Integer.MAX_VALUE), StandardCharsets.UTF_8)));
        }
    }

    private static List<JSONObject> list(JSONObject from, String name) {
        List<JSONObject> found = new ArrayList<>();
        JSONArray all = from.optJSONArray(name);
        for (int place = 0; all != null && place < all.length(); place++) {
            found.add(all.optJSONObject(place));
        }
        return found;
    }

    private List<JSONObject> stations(String category) {
        List<JSONObject> found = new ArrayList<>();
        for (JSONObject station : list(lists(STATIONS), "stations")) {
            JSONArray cats = station.optJSONArray("cats");
            boolean fits = category.isEmpty();
            for (int place = 0; !fits && cats != null && place < cats.length(); place++) {
                fits = category.equals(cats.optString(place));
            }
            if (fits) {
                found.add(station);
            }
        }
        return found;
    }

    private List<JSONObject> records(boolean tapes) {
        List<JSONObject> found = list(lists(OWN), "records");
        found.removeIf((record) -> tapes != Recorder.FOLDER.equals(record.optString("folder")));
        return found;
    }

    /** The items of a list that can be played, or null when it holds other lists. */
    private List<JSONObject> playable(String id) {
        if (id.equals(FAVORITES)) {
            return list(lists(OWN), "favorites");
        }
        if (id.startsWith(RADIO + "/")) {
            String category = id.substring(RADIO.length() + 1);
            if (category.equals("*")) {
                return stations(""); // found with the search
            }
            List<JSONObject> all = stations(category);
            return all.subList(0, Math.min(LONGEST, all.size()));
        }
        if (id.equals(TAPES)) {
            List<JSONObject> tapes = new ArrayList<>();
            records(true).forEach((record) -> tapes.addAll(0, list(record, "items")));
            java.util.Collections.reverse(tapes); // the newest first
            return tapes;
        }
        if (id.startsWith(MUSIC + "/")) {
            for (JSONObject record : records(false)) {
                if (record.optString("folder").equals(id.substring(MUSIC.length() + 1))) {
                    return list(record, "items");
                }
            }
            return List.of();
        }
        return null;
    }

    MediaItem root() {
        return folder(ROOT, "Tuneport", null, null, false);
    }

    synchronized List<MediaItem> children(String id) throws JSONException {
        List<MediaItem> found = new ArrayList<>();
        List<JSONObject> items = playable(id);
        if (items != null) {
            for (JSONObject item : items) {
                found.add(entry(id, item));
            }
        } else if (id.equals(ROOT)) { // four at most
            if (!playable(FAVORITES).isEmpty()) {
                found.add(folder(FAVORITES, Words.of(context, "Ulubione", "Favourites"), null, icon("tab_heart"), true));
            }
            found.add(folder(RADIO, "Radio", null, icon("tab_radio"), false));
            if (!records(false).isEmpty()) {
                found.add(folder(MUSIC, Words.of(context, "Muzyka", "Music"), null, icon("tab_music"), true));
            }
            if (!playable(TAPES).isEmpty()) {
                found.add(folder(TAPES, Words.of(context, "Nagrania", "Recordings"), null, icon("tab_tape"), false));
            }
        } else if (id.equals(RADIO)) {
            found.add(folder(RADIO + "/", Words.of(context, "Popularne", "Popular"), null, null, true));
            JSONArray cats = lists(STATIONS).optJSONArray("cats");
            for (int place = 0; cats != null && place < cats.length(); place++) {
                JSONArray cat = cats.getJSONArray(place);
                found.add(folder(RADIO + "/" + cat.getString(0), cat.getString(1), null, null, true));
            }
        } else if (id.equals(MUSIC)) {
            for (JSONObject record : records(false)) {
                JSONObject first = record.getJSONArray("items").getJSONObject(0);
                found.add(folder(MUSIC + "/" + record.getString("folder"), record.getString("name"), record.optString("artist"), Pictures.cover(context, record.getString("folder"), first.optLong("track")), false));
            }
        }
        return found;
    }

    synchronized MediaItem item(String id) throws JSONException {
        if (id.equals(ROOT)) {
            return root();
        }
        int cut = id.indexOf(IN);
        String list = cut < 0 ? id.startsWith(RADIO + "/") ? RADIO : id.startsWith(MUSIC + "/") ? MUSIC : ROOT : id.substring(0, cut);
        for (MediaItem one : children(list)) {
            if (one.mediaId.equals(id)) {
                return one;
            }
        }
        return null;
    }

    static boolean isOurs(String id) {
        return id.startsWith(ROOT + "/");
    }

    /** What was chosen in the car, with what stands around it, for the buttons "next" and "previous". */
    synchronized Picked pick(String id) throws JSONException {
        int cut = id.indexOf(IN);
        List<JSONObject> items = playable(cut < 0 ? id : id.substring(0, cut));
        return items == null ? null : around(items, cut < 0 ? 0 : placeOf(items, id.substring(cut + 1)));
    }

    private static int placeOf(List<JSONObject> items, String id) {
        for (int place = 0; place < items.size(); place++) {
            if (items.get(place).optString("id").equals(id)) {
                return place;
            }
        }
        return -1;
    }

    private static Picked around(List<JSONObject> items, int index) throws JSONException {
        if (index < 0 || index >= items.size()) {
            return null;
        }
        int from = Math.max(0, index - AROUND);
        JSONArray near = new JSONArray();
        for (JSONObject item : items.subList(from, Math.min(items.size(), index + AROUND))) {
            near.put(ready(item));
        }
        return new Picked(near, index - from);
    }

    // Stations on the list have no kind, those among the favorites do.
    private static JSONObject ready(JSONObject item) throws JSONException {
        return item.has("kind") ? item : item.put("kind", "radio");
    }

    private static boolean fits(String query, String... names) {
        String all = String.join(" ", names);
        List<String> words = words(all + " " + all.replace(".", "")); // also "REM" for "R.E.M."
        List<String> asked = words(query);
        asked.removeIf((word) -> word.matches("radio|stacja|stacje|wlacz|graj|zagraj|pusc|play|muzyka|muzyke|plyta|plyte"));
        return !asked.isEmpty() && asked.stream().allMatch((word) -> words.stream().anyMatch((one) -> one.startsWith(word))) || plain(query).equals(plain(names[0]));
    }

    private static String plain(String text) {
        return Songs.plain(text).trim();
    }

    private static List<String> words(String text) {
        List<String> found = new ArrayList<>(List.of(plain(text).split("[^\\p{L}\\p{N}]+")));
        found.removeIf(String::isEmpty);
        return found;
    }

    /** Said to the assistant: a favorite first, then any station, a record, a song. */
    synchronized Picked asked(String query) throws JSONException {
        for (List<JSONObject> stations : List.of(playable(FAVORITES), stations(""))) {
            for (int place = 0; place < stations.size(); place++) {
                if (fits(query, stations.get(place).optString("name"))) {
                    return around(stations, place);
                }
            }
        }
        for (JSONObject record : records(false)) {
            if (fits(query, record.optString("name"), record.optString("artist"))) {
                return around(list(record, "items"), 0);
            }
        }
        for (JSONObject record : records(false)) {
            List<JSONObject> items = list(record, "items");
            for (int place = 0; place < items.size(); place++) {
                if (fits(query, items.get(place).optString("name"), items.get(place).optString("artist"))) {
                    return around(items, place);
                }
            }
        }
        return null;
    }

    synchronized List<MediaItem> search(String query) throws JSONException {
        List<MediaItem> found = new ArrayList<>();
        for (JSONObject station : stations("")) {
            if (found.size() < 30 && fits(query, station.optString("name"))) {
                found.add(entry(RADIO + "/*", station));
            }
        }
        for (JSONObject record : records(false)) {
            for (JSONObject item : list(record, "items")) {
                if (found.size() < 60 && fits(query, item.optString("name"), item.optString("artist"), record.optString("name"))) {
                    found.add(entry(MUSIC + "/" + record.getString("folder"), item));
                }
            }
        }
        return found;
    }

    private Uri icon(String name) {
        return Uri.parse("android.resource://" + context.getPackageName() + "/drawable/" + name);
    }

    private static MediaItem folder(String id, String title, String under, Uri picture, boolean tiles) {
        Bundle style = new Bundle();
        style.putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE, tiles ? MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM : MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM);
        style.putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE, tiles ? MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM : MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM);
        return new MediaItem.Builder().setMediaId(id).setMediaMetadata(new MediaMetadata.Builder().setTitle(title).setSubtitle(under).setArtworkUri(picture)
                .setIsBrowsable(true).setIsPlayable(false).setExtras(style).build()).build();
    }

    private MediaItem entry(String list, JSONObject item) throws JSONException {
        MediaItem whole = PlayerService.itemOf(context, ready(item));
        MediaMetadata about = whole.mediaMetadata;
        return new MediaItem.Builder().setMediaId(list + IN + whole.mediaId).setMediaMetadata(new MediaMetadata.Builder().setTitle(about.title).setSubtitle(about.artist).setArtist(about.artist)
                .setArtworkUri(about.artworkUri).setIsBrowsable(false).setIsPlayable(true).build()).build();
    }
}
