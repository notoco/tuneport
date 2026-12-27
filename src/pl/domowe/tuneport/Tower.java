package pl.domowe.tuneport;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;

/**
 * The cover of a station in the car: the display of a hi-fi tower with its name. A car draws the player itself and takes only a picture from us,
 * so the bars stand still; each station has its own.
 */
class Tower {
    private static final int SIDE = 640;
    private static final int EDGE = 44;
    private static final int LINES = 3;
    private static final int ROWS = 10; // of dots: two for the mark over a letter, seven, one under it
    private static final int BARS = 11;
    private static final int PIECES = 12;
    private static final int RED = 3;
    // The same letters as in panel.js: a sign and its five columns of dots, the lowest bit at the top.
    private static final String SIGNS = " 0000000000!00005f0000\"0007000700#147f147f14$242a7f2a12%2313086462&3649562050'0005030000(001c224100)0041221c00*2a1c7f1c2a"
            + "+08083e0808,0050300000-0808080808.0060600000/201008040203e5149453e100427f40002724949494632141494d3341814127f1052745454539"
            + "63c4a49493174121110907836494949369464949291e:0000140000;0040340000<0008142241=1414141414>0041221408?0201590906@3e415d594e"
            + "A7c1211127cB7f49494936C3e41414122D7f4141413eE7f49494941F7f09090901G3e41415173H7f0808087fI00417f4100J2040413f01K7f08142241"
            + "L7f40404040M7f021c027fN7f0408107fO3e4141413eP7f09090906Q3e4151215eR7f09192946S2649494932T01017f0101U3f4040403fV1f2040201f"
            + "W3f4038403fX6314081463Y0304780403Z6151494543Ł107f484440";
    private static final Map<Character, int[]> GLYPHS = new HashMap<>();

    static {
        for (int at = 0; at < SIGNS.length(); at += 11) {
            int[] columns = new int[5];
            for (int across = 0; across < 5; across++) {
                columns[across] = Integer.parseInt(SIGNS.substring(at + 1 + across * 2, at + 3 + across * 2), 16) << 2;
            }
            GLYPHS.put(SIGNS.charAt(at), columns);
        }
    }

    private Tower() {
    }

    /** As in app.css: lit, unlit, the red end lit and unlit. */
    static int[] colors(String glow) {
        return switch (glow) {
            case "ice" -> new int[]{0xff9fb4c4, 0xff171d23, 0xffff5a3c, 0xff2b1411};
            case "amber" -> new int[]{0xffffb02e, 0xff2b1d08, 0xffff5a3c, 0xff2b1411};
            case "green" -> new int[]{0xff7dff6b, 0xff10290d, 0xffff5a3c, 0xff2b1411};
            case "red" -> new int[]{0xffff5d4d, 0xff2b100d, 0xffffd0c4, 0xff2e1c18};
            case "blue" -> new int[]{0xff72b8ff, 0xff0f1f30, 0xffff5a3c, 0xff2b1411};
            default -> new int[]{0xff5ff2e0, 0xff0f2826, 0xffff5a3c, 0xff2b1411};
        };
    }

    static Bitmap draw(String name, String glow) {
        int[] colors = colors(glow);
        Bitmap picture = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(picture);
        canvas.drawColor(0xff050b0b);
        List<String> lines = lines(name);
        int signs = 5;
        for (String line : lines) {
            signs = Math.max(signs, line.length());
        }
        float room = SIDE * .49f; // next to the map the car cuts off the sides
        float pitch = Math.min(room / (signs * 6 - 1), 300f / (lines.size() * ROWS));
        float top = EDGE + 24 - pitch;
        for (String line : lines) {
            letters(canvas, line, (SIDE - (line.length() * 6 - 1) * pitch) / 2, top, pitch, colors[0]);
            top += pitch * ROWS;
        }
        bars(canvas, name, top + 28, SIDE - EDGE, colors);
        return picture;
    }

    /** Words in at most three lines, as even as they come. */
    static List<String> lines(String name) {
        String[] words = forDots(name).trim().split("\\s+");
        for (int width = 6; ; width++) {
            List<String> lines = new ArrayList<>();
            StringBuilder line = new StringBuilder();
            boolean fits = true;
            for (String word : words) {
                fits &= word.length() <= width;
                if (line.length() > 0 && line.length() + 1 + word.length() > width) {
                    lines.add(line.toString());
                    line.setLength(0);
                }
                line.append(line.length() > 0 ? " " : "").append(word);
            }
            lines.add(line.toString());
            if (fits && lines.size() <= LINES) {
                return lines;
            }
            if (width >= 14) { // smaller letters could not be read
                lines.replaceAll((one) -> one.substring(0, Math.min(14, one.length())));
                return new ArrayList<>(lines.subList(0, Math.min(LINES, lines.size())));
            }
        }
    }

    private static String forDots(String name) {
        StringBuilder text = new StringBuilder();
        for (char sign : name.toUpperCase(Locale.ROOT).replaceAll("[–—]", "-").replaceAll("[’‘`]", "'").replaceAll("[„”“]", "\"").toCharArray()) {
            char base = Normalizer.normalize(String.valueOf(sign), Normalizer.Form.NFD).charAt(0);
            text.append(GLYPHS.containsKey(sign) || "ĄĘĆŃÓŚŹŻ".indexOf(sign) >= 0 ? sign : GLYPHS.containsKey(base) ? base : ' ');
        }
        return text.toString();
    }

    private static int[] glyph(char sign) {
        int[] columns = GLYPHS.get(GLYPHS.containsKey(sign) ? sign : Normalizer.normalize(String.valueOf(sign), Normalizer.Form.NFD).charAt(0)).clone();
        if ("ĄĘ".indexOf(sign) >= 0) {
            columns[3] |= 1 << 9;
            columns[4] |= 1 << 9;
        } else if ("ĆŃÓŚŹ".indexOf(sign) >= 0) {
            columns[2] |= 2;
            columns[3] |= 1;
        } else if (sign == 'Ż') {
            columns[2] |= 1;
        }
        return columns;
    }

    private static void letters(Canvas canvas, String text, float left, float top, float pitch, int color) {
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(color);
        paint.setShadowLayer(pitch * 1.6f, 0, 0, Color.argb(110, Color.red(color), Color.green(color), Color.blue(color)));
        float size = pitch * .82f;
        for (int place = 0; place < text.length(); place++) {
            int[] columns = glyph(text.charAt(place));
            for (int across = 0; across < 5; across++) {
                for (int row = 0; row < ROWS; row++) {
                    if ((columns[across] >> row & 1) == 1) {
                        float x = left + (place * 6 + across) * pitch;
                        float y = top + row * pitch;
                        canvas.drawRect(x, y, x + size, y + size, paint);
                    }
                }
            }
        }
    }

    // A likely spectrum: strong bass, less and less towards the highs, and a peak hanging over some of the bars.
    private static void bars(Canvas canvas, String name, float top, float bottom, int[] colors) {
        Random random = new Random(name.hashCode());
        Paint paint = new Paint();
        float step = (SIDE - 2f * EDGE + 10) / BARS;
        float piece = (bottom - top) / PIECES;
        for (int bar = 0; bar < BARS; bar++) {
            int level = Math.max(2, Math.min(PIECES, Math.round(PIECES * (.86f - .045f * bar + .2f * (random.nextFloat() * 2 - 1)))));
            int peak = Math.min(PIECES - 1, level + random.nextInt(3));
            for (int row = 0; row < PIECES; row++) {
                boolean lit = row < level || row == peak;
                paint.setColor(colors[(row >= PIECES - RED ? 2 : 0) + (lit ? 0 : 1)]);
                float left = EDGE + bar * step;
                float low = bottom - row * piece;
                canvas.drawRect(left, low - piece * .72f, left + step - 10, low, paint);
            }
        }
    }
}
