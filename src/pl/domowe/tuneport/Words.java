package pl.domowe.tuneport;

import android.content.Context;

import java.util.Locale;

/** Texts shown by Android and not by the page: in the language that the page told, or that of the phone. */
final class Words {
    static final String LANGUAGE = "language"; // in the preferences "options": "pl" or "en"

    private Words() {
    }

    static String of(Context context, String polish, String english) {
        return isPolish(context) ? polish : english;
    }

    static Locale locale(Context context) {
        return isPolish(context) ? new Locale("pl") : Locale.UK;
    }

    private static boolean isPolish(Context context) {
        return context.getSharedPreferences("options", Context.MODE_PRIVATE).getString(LANGUAGE, Locale.getDefault().getLanguage()).equals("pl");
    }
}
