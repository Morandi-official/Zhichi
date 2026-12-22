package cn.twoplay.arcade;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.view.View;
import android.view.ViewTreeObserver;
import android.widget.ImageView;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.util.Map;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/**
 * Only BT 0.9.45's web QR generation result is adapted. The native TV flow,
 * QR drawing, scan confirmation and session handling stay with BT.
 */
final class WebLogin extends Handler {
    private static final String HOME = "com.chinasoul.bt.NativeMainActivity";
    private static final String PANEL = "a.Ly";
    private static final String RESULT = "a.P4";
    private static final int WEB = 1;
    private static final String HOST = "passport.bilibili.com";
    private static final String BASE = "https://" + HOST + "/x/passport-login/web/qrcode/";
    private static final String RETRY = "网页二维码暂不可用，请刷新或使用 TV 登录";

    private final View panel;
    private final Field mode, link, current;
    private final Constructor<?> callback;
    private final ImageView image;
    private final TextView status;
    private final View expired;
    private final Map<?, ?> cache;
    private final Service service;
    private String previous = "";

    static void attach(Activity activity) {
        if (!HOME.equals(activity.getClass().getName())) return;
        try {
            // The account tab is created lazily. BT keeps a small fixed array
            // of tab roots, so discovering it doesn't require tree traversal.
            View[] tabs = (View[])activity.getClass().getField("I").get(activity);
            View root = activity.getWindow().getDecorView();
            root.getViewTreeObserver().addOnGlobalLayoutListener(
                new ViewTreeObserver.OnGlobalLayoutListener() {
                    private WebLogin adapter;
                    @Override public void onGlobalLayout() {
                        try {
                            for (View tab : tabs) {
                                if (tab == null || !PANEL.equals(tab.getClass().getName())) continue;
                                if (adapter == null || adapter.panel != tab) adapter = install(tab, WebLogin::request);
                                if (adapter != null) adapter.layout();
                                return;
                            }
                        } catch (Exception incompatible) {
                            root.getViewTreeObserver().removeOnGlobalLayoutListener(this);
                        }
                    }
                });
        } catch (Exception unsupported) { /* Keep the original login available. */ }
    }

    static WebLogin install(View tab, Service service) throws Exception {
        Field handler = tab.getClass().getField("n");
        Handler initial = (Handler)handler.get(tab);
        if (initial instanceof WebLogin) return (WebLogin)initial;
        if (initial.getClass() != Handler.class || initial.getLooper() != Looper.getMainLooper()) return null;
        WebLogin adapter = new WebLogin(tab, service);
        handler.setAccessible(true);
        handler.set(tab, adapter);
        return adapter;
    }

    private WebLogin(View tab, Service api) throws Exception {
        super(Looper.getMainLooper());
        panel = tab;
        service = api;
        Class<?> type = tab.getClass();
        mode = type.getField("M");
        current = type.getField("B");
        link = type.getField("C");
        image = (ImageView)type.getField("q").get(tab);
        status = (TextView)type.getField("s").get(tab);
        expired = (View)type.getField("r").get(tab);
        cache = (Map<?, ?>)type.getField("L0").get(null);
        callback = Class.forName(RESULT).getConstructor(type, int.class, long.class, String.class, String.class);
    }

    void layout() throws Exception {
        if (mode.getInt(panel) != WEB || !panel.isShown()) {
            // Don't reuse a web code from another tab visit. Never evict TV.
            cache.remove(WEB);
            return;
        }
        // The stock refresh path clears the URL, but leaves the previous
        // bitmap and poll identifier valid until the next request succeeds.
        if ("".equals(link.get(panel)) || expired.getVisibility() == View.VISIBLE) clear();
    }

    private void clear() throws Exception {
        String old = (String)current.get(panel);
        if (!old.isEmpty()) {
            previous = old;
            panel.getClass().getMethod("T").invoke(panel);
            current.set(panel, "");
        }
        link.set(panel, "");
        if (image.getDrawable() != null) image.setImageDrawable(null);
        cache.remove(WEB);
    }

    @Override public void dispatchMessage(Message msg) {
        Runnable action = msg.getCallback();
        if (action != null && RESULT.equals(action.getClass().getName())) {
            try {
                Class<?> type = action.getClass();
                if (type.getField("n").get(action) == panel && type.getField("l").getInt(action) == WEB) {
                    long serial = type.getField("m").getLong(action);
                    if (mode.getInt(panel) != WEB || !panel.isShown()) {
                        finish(serial, null);
                        return;
                    }
                    clear();
                    String url = (String)type.getField("o").get(action);
                    String key = (String)type.getField("p").get(action);
                    String old = previous;
                    status.setText("正在核验网页二维码…");
                    new Thread(() -> {
                        Ticket ticket = check(service, url, key, old);
                        post(() -> finish(serial, ticket));
                    }, "BT-QR-check").start();
                    return;
                }
            } catch (Exception unsupported) { /* Defer to BT on an incompatible ABI. */ }
        }
        super.dispatchMessage(msg);
    }

    private void finish(long serial, Ticket result) {
        try {
            boolean show = panel.isShown() && mode.getInt(panel) == WEB;
            boolean valid = show && result != null;
            // Deliver an empty result even after leaving the tab so BT can
            // release its in-flight request guard without caching an old QR.
            Runnable deliver = (Runnable)callback.newInstance(panel, WEB, serial,
                valid ? result.url : "", valid ? result.key : "");
            deliver.run();
            if (show && !valid) status.setText(RETRY);
        } catch (Exception ignored) { /* Never log any URL, key or server body. */ }
    }

    static final class Ticket {
        final String url, key;
        Ticket(String url, String key) { this.url = url; this.key = key; }
    }

    interface Service {
        JSONObject get(String operation, String key) throws Exception;
    }

    private static boolean matches(String url, String key) {
        if (url == null || url.length() > 4096 || key == null || !key.matches("[A-Za-z0-9._~-]{8,256}")) return false;
        try {
            URI uri = new URI(url);
            // The newer account page includes its own callback and source
            // parameters. Check the host/path pair and key, keep the exact
            // original URL for BT. Never follow the scanned URL here.
            boolean passport = HOST.equalsIgnoreCase(uri.getHost())
                && "/h5-app/passport/login/scan".equals(uri.getRawPath());
            boolean account = "account.bilibili.com".equalsIgnoreCase(uri.getHost())
                && "/h5/account-h5/auth/scan-web".equals(uri.getRawPath());
            if ((!passport && !account) || !"https".equalsIgnoreCase(uri.getScheme())
                    || uri.getUserInfo() != null || uri.getRawFragment() != null
                    || (uri.getPort() != -1 && uri.getPort() != 443) || uri.getRawQuery() == null) return false;
            int count = 0;
            for (String pair : uri.getRawQuery().split("&")) {
                String[] fields = pair.split("=", 2);
                if (!"qrcode_key".equals(URLDecoder.decode(fields[0], "UTF-8"))) continue;
                if (fields.length != 2 || !key.equals(URLDecoder.decode(fields[1], "UTF-8"))) return false;
                count++;
            }
            return count == 1;
        } catch (Exception invalid) { return false; }
    }

    // A QR is not displayed until the provider confirms it is waiting for
    // a scan. Never consume an already scanned or authorized session.
    static Ticket check(Service service, String url, String key, String old) {
        try {
            for (int attempt = 0; attempt < 2; ++attempt) {
                if (attempt == 1) {
                    JSONObject request = service.get("generate", "");
                    if (request == null || request.optInt("code", -1) != 0) break;
                    JSONObject data = request.optJSONObject("data");
                    if (data == null) break;
                    url = data.optString("url", "");
                    key = data.optString("qrcode_key", "");
                }
                if (!matches(url, key) || key.equals(old)) continue;
                JSONObject poll = service.get("poll", key);
                if (poll == null || poll.optInt("code", -1) != 0) break;
                JSONObject data = poll.optJSONObject("data");
                if (data == null) break;
                int code = data.optInt("code", -1);
                if (code == 86101) return new Ticket(url, key);
                if (code != 86038 && code != 86090 && code != 0) break;
                old = key;
            }
        } catch (Exception unavailable) { /* No response bodies in logs. */ }
        return null;
    }

    private static JSONObject request(String operation, String key) throws Exception {
        String query = "source=main-fe-header&_=" + System.nanoTime();
        if (operation.equals("poll")) query += "&qrcode_key=" + URLEncoder.encode(key, "UTF-8");
        else if (!operation.equals("generate")) throw new IllegalArgumentException();
        HttpsURLConnection connection = (HttpsURLConnection)new URI(BASE + operation + "?" + query).toURL().openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setRequestProperty("Cache-Control", "no-cache, no-store");
            connection.setRequestProperty("Pragma", "no-cache");
            connection.setConnectTimeout(3500);
            connection.setReadTimeout(3500);
            // Same request context as BT's web QR generator. This method only
            // supplies the public web client headers and device identifiers.
            Map<?, ?> headers = (Map<?, ?>)Class.forName("a.u4").getMethod("t").invoke(null);
            for (Map.Entry<?, ?> h : headers.entrySet())
                connection.setRequestProperty((String)h.getKey(), (String)h.getValue());
            if (connection.getResponseCode() != 200) return null;
            try (InputStream in = connection.getInputStream()) {
                ByteArrayOutputStream body = new ByteArrayOutputStream();
                byte[] buffer = new byte[1024];
                for (int n; (n = in.read(buffer)) != -1;) {
                    if (body.size() + n > 16384) return null;
                    body.write(buffer, 0, n);
                }
                return new JSONObject(body.toString("UTF-8"));
            }
        } finally { connection.disconnect(); }
    }
}
