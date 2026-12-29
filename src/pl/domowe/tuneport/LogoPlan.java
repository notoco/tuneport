package pl.domowe.tuneport;

import java.util.Arrays;

/** How to put a logo on a square: which part of it, how big, and on what colour it can be seen. */
class LogoPlan {
    static final int WHITE = 0xffffffff;
    static final int DARK = 0xff202226;
    private static final double SEEN = 1.9; // contrast; less is a pale mark on a pale ground
    private static final double BADGE = 0.75; // of its box filled: a disc or a square with round corners
    private static final double ENOUGH = 0.85; // of the logo to be seen

    int left;
    int top;
    int right; // not in it any more
    int bottom;
    int ground;
    double share = 0.84; // of the square

    /** The pixels are ARGB, not premultiplied; dark tells the look of the app, used when the logo is seen on both. */
    LogoPlan(int[] pixels, int width, int height, boolean dark) {
        trim(pixels, width, height);
        if (right <= left) { // nothing is drawn
            left = top = 0;
            right = width;
            bottom = height;
            ground = WHITE;
            return;
        }
        if (edge(pixels, width)) {
            return;
        }
        double all = 0;
        double onWhite = 0;
        double onDark = 0;
        for (int y = top; y < bottom; y++) {
            for (int x = left; x < right; x++) {
                int pixel = pixels[y * width + x];
                int alpha = pixel >>> 24;
                if (alpha < 40) {
                    continue;
                }
                double light = light(pixel);
                all += alpha;
                onWhite += contrast(light, 1) >= SEEN ? alpha : 0;
                onDark += contrast(light, light(DARK)) >= SEEN ? alpha : 0;
            }
        }
        // A badge has its own ground, so white corners around it would only stand out on a dark page.
        if (dark && all >= BADGE * 255 * (right - left) * (bottom - top) && whole(pixels, width)) {
            ground = DARK;
            share = 0.92;
            return;
        }
        double wanted = dark ? onDark : onWhite;
        double other = dark ? onWhite : onDark;
        ground = (wanted >= ENOUGH * all || wanted >= other) == dark ? DARK : WHITE;
    }

    private void trim(int[] pixels, int width, int height) {
        left = width;
        top = height;
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                if (pixels[y * width + x] >>> 24 >= 16) {
                    left = Math.min(left, x);
                    right = Math.max(right, x + 1);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y + 1);
                }
            }
        }
    }

    /** A logo with its own ground goes to the very edges, and its colour fills what is left of the square. */
    private boolean edge(int[] pixels, int width) {
        int[] around = new int[2 * (right - left) + 2 * (bottom - top)];
        int count = 0;
        for (int x = left; x < right; x++) {
            around[count++] = pixels[top * width + x];
            around[count++] = pixels[(bottom - 1) * width + x];
        }
        for (int y = top; y < bottom; y++) {
            around[count++] = pixels[y * width + left];
            around[count++] = pixels[y * width + right - 1];
        }
        if (Arrays.stream(around).filter((pixel) -> pixel >>> 24 > 200).count() < 0.93 * count) {
            return false;
        }
        int middle = 0xff000000;
        for (int shift = 0; shift <= 16; shift += 8) {
            int by = shift;
            int[] one = Arrays.stream(around).map((pixel) -> pixel >> by & 255).sorted().toArray();
            middle |= one[count / 2] << shift;
        }
        int colour = middle;
        boolean even = Arrays.stream(around).filter((pixel) -> Math.abs((pixel >> 16 & 255) - (colour >> 16 & 255)) + Math.abs((pixel >> 8 & 255) - (colour >> 8 & 255))
                + Math.abs((pixel & 255) - (colour & 255)) < 60).count() > 0.85 * count;
        ground = colour;
        // White is a page around the logo, so it keeps the margin; a picture has its edges as they are.
        share = even && light(colour) > 0.9 ? 0.92 : 1;
        return true;
    }

    /** One shape, not letters: nothing shows through between the first and the last pixel of a row. */
    private boolean whole(int[] pixels, int width) {
        int inside = 0;
        int through = 0;
        for (int y = top; y < bottom; y++) {
            int first = left;
            int last = right - 1;
            while (first < last && pixels[y * width + first] >>> 24 < 128) {
                first++;
            }
            while (last > first && pixels[y * width + last] >>> 24 < 128) {
                last--;
            }
            for (int x = first; x <= last; x++) {
                inside++;
                through += pixels[y * width + x] >>> 24 < 128 ? 1 : 0;
            }
        }
        return through < 0.02 * inside;
    }

    private static double light(int pixel) {
        return 0.2126 * linear(pixel >> 16 & 255) + 0.7152 * linear(pixel >> 8 & 255) + 0.0722 * linear(pixel & 255);
    }

    private static double linear(int value) {
        return Math.pow(value / 255.0, 2.2);
    }

    private static double contrast(double one, double two) {
        return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
    }
}
