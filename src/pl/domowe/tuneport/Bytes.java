package pl.domowe.tuneport;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** What Java has for this comes only with Android 13 and 14. */
class Bytes {
    private Bytes() {
    }

    /** To the end, but no more than the limit. */
    static byte[] read(InputStream from, int limit) throws IOException {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        byte[] part = new byte[16_384];
        for (int count; all.size() < limit && (count = from.read(part, 0, Math.min(part.length, limit - all.size()))) >= 0; ) {
            all.write(part, 0, count);
        }
        return all.toByteArray();
    }

    static String hex(byte[] bytes, int count) {
        StringBuilder text = new StringBuilder(count * 2);
        for (int index = 0; index < count; index++) {
            text.append(Character.forDigit(bytes[index] >> 4 & 15, 16)).append(Character.forDigit(bytes[index] & 15, 16));
        }
        return text.toString();
    }
}
