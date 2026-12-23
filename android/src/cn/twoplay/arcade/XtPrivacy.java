package cn.twoplay.arcade;

import android.app.Activity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.TextView;

import java.lang.reflect.Field;
import java.util.HashMap;
import java.util.List;

/**
 * Select the smallest public subtree in XT 0.2.16 before BtBrowse walks and
 * draws it. Only the UI thread accesses these fields. Never retain a view,
 * activity, account identifier, search keyword, or bitmap in this policy.
 */
final class XtPrivacy {
    private XtPrivacy() {}
    private static final String XT = "com.chinasoul.xt.";
    private static final String HOME = XT + "NativeMainActivity";
    private static final String NOTE = XT + "NoteDetailActivity";
    private static final String AUTHOR = XT + "AuthorProfileActivity";
    private static final String SERIES = XT + "HongguoDetailActivity";

    static boolean browser(String name) {
        return HOME.equals(name) || AUTHOR.equals(name) || NOTE.equals(name) || SERIES.equals(name);
    }

    // Text and input checks supplement BtBrowse's password / sensitive-label,
    // WebView, SurfaceView and TextureView checks within the selected tree.
    static boolean sensitive(TextView text) {
        if (text instanceof EditText) return true;
        CharSequence label = text.getText();
        if (label == null || label.length() == 0) return false;
        // Native error rows may contain a URL and a long diagnostic.
        String value=label.toString();
        if (value.startsWith("加载失败")) return true;
        if (value.indexOf('=')>=0 || value.indexOf(':')>=0) {
            String lower=value.toLowerCase(java.util.Locale.ROOT);
            if(lower.contains("xsec_token=") || lower.contains("xsectoken=")
                    || lower.contains("web_session=") || lower.contains("authorization:")) return true;
        }
        switch (label.charAt(0)) {
            case '观': return label.toString().startsWith("观看至第");
            case '搜': return "搜索历史".contentEquals(label);
            case '清': return "清空历史".contentEquals(label);
            case '手': return label.toString().startsWith("手机扫码输入");
            case '局': return label.toString().startsWith("局域网输入");
            default: return false;
        }
    }

    // Cache only the handful of public fields in this pinned release.
    private static final HashMap<Class<?>, HashMap<String,Field>> fields = new HashMap<>();
    private static Field field(Object owner, String name) throws NoSuchFieldException {
        Class<?> type = owner.getClass();
        HashMap<String,Field> map = fields.get(type);
        if (map == null) fields.put(type, map = new HashMap<>());
        Field f = map.get(name);
        if (f == null) map.put(name, f = type.getField(name));
        return f;
    }
    private static Object get(Object owner, String name) throws ReflectiveOperationException {
        return field(owner,name).get(owner);
    }

    static View publicContent(Activity a, View root) {
        try {
            String name = a.getClass().getName();
            if (!browser(name) || a.isFinishing() || a.isDestroyed() || !a.hasWindowFocus()
                    || (a.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0
                    || !(root instanceof ViewGroup) || ((ViewGroup)root).getChildCount() == 0) return null;
            // XT appends global notices and optional diagnostics as siblings
            // after setContentView(). Never draw those, even if still visible.
            View page = ((ViewGroup)root).getChildAt(0);
            if (HOME.equals(name)) {
                if (page != get(a,"j")) return null;
                page = home(a);
            } else if (NOTE.equals(name)) {
                // A note may turn into a video after its first layout.
                if (page != get(a,"f") || get(page,"c0") != null || get(page,"w1") != null)
                    return null;
                // XT keeps its muted live-photo player after swiping back to a
                // normal photo. Check the actual surface container visibility.
                View animation = (View)get(page,"R");
                if (animation != null && animation.isShown()) return null;
            } else if (AUTHOR.equals(name)) {
                // Show the author's posts, keep collections private.
                if (!"Y2".equals(page.getClass().getSimpleName())
                        || field(page,"x").getInt(page) != 0) return null;
            } else if (SERIES.equals(name)) {
                if (page != get(a,"z")) return null;
            }
            if (page == null || !page.isAttachedToWindow() || !page.isShown()
                    || page.getWidth() < 64 || page.getHeight() < 64) return null;
            View next = page;
            for (int depth = 0; depth < 12; depth++) {
                if (next == root) return page;
                if (!(next.getParent() instanceof View)) return null;
                next = (View)next.getParent();
            }
        } catch (ReflectiveOperationException | RuntimeException | LinkageError incompatible) {
            // Refuse unknown layouts. Never fall back to the entire window.
        }
        return null;
    }

    private static View home(Activity a) throws ReflectiveOperationException {
        // Fixed page IDs, independent of the user's sidebar order. The sidebar
        // itself contains the account avatar and unread count. Draw only the
        // selected panel, excluding that rail, popups and account notices.
        int index = field(a,"p").getInt(a);
        if (index != 0 && index != 2 && index != 5) return null;
        Object[] pages = (Object[])get(a,"h");
        if (pages.length != 6 || !(pages[index] instanceof View)) return null;
        View selected = (View)pages[index];
        String panel = index == 0 ? "Df" : index == 2 ? "gt" : "Cg";
        if (selected.getParent() != get(a,"i") || !panel.equals(selected.getClass().getSimpleName()))
            return null;
        for (Object page : pages)
            if (page != null && page != selected && ((View)page).isShown()) return null;
        if (index == 2) {
            // The keyboard also includes search history and a LAN QR code.
            View results = (View)get(selected,"N");
            if (!field(selected,"i").getBoolean(selected) || ((View)get(selected,"B")).isShown()
                    || results.getParent() != selected) return null;
            return results;
        }
        if (index == 5) {
            // Favorites, history, search and public categories reuse one
            // RecyclerView. The tab can switch before its adapter catches up.
            int tab = field(selected,"q").getInt(selected);
            int categories = field(selected,"n").getInt(selected);
            Object[] cached = (Object[])get(selected,"A");
            if (categories != 4 || cached.length != categories || tab < 0 || tab >= categories
                    || cached[tab] == null || ((View)get(selected,"s")).isShown()
                    || ((View)get(selected,"i")).isLayoutRequested()) return null;
            List<?> current = (List<?>)get(selected,"B");
            if (!current.equals(get(cached[tab],"a"))) return null;
        }
        return selected;
    }
}
