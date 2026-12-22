package cn.twoplay.arcade;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Picture;
import android.graphics.Rect;
import android.graphics.RectF;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.text.InputType;
import android.text.method.PasswordTransformationMethod;
import android.util.Base64;
import android.util.LruCache;
import android.view.SurfaceView;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.TextView;

import java.io.ByteArrayOutputStream;
import java.util.regex.Pattern;
import java.util.zip.CRC32;

/**
 * Only draw an allowlisted BT browser's own content subtree. The call, system
 * UI, dialogs and other activities are never a source. A player uses the
 * separate time/position protocol, never this browser preview.
 *
 * bind() is for a resumed activity after both parties have agreed. stop()
 * revokes the source synchronously. All callbacks run on the main looper.
 */
final class BtBrowse {
    interface Sink {
        void frame(String jpegBase64);
        void privacy(boolean blocked);
        void stall(boolean unavailable);
    }

    private static final String BT = "com.chinasoul.bt.";
    private static final String HOME = BT + "NativeMainActivity";
    private static final int MAX_BYTES = 116 * 1024;
    private static final int DETAIL_BYTES = 288 * 1024;
    private static final long REFRESH = 1900;
    private static final Pattern PRIVATE = Pattern.compile(
        "二维码|二維碼|扫码|掃碼|扫描登录|扫描登入|确认登录|网页登录|登錄確認|密码|密碼|验证码|驗證碼|"
        + "私信列表|消息中心|私钥|支付密码|备份密钥|\\b(?:qr[ -]?code|password|cookie|"
        + "passcode|verification code|access token|sign in with|scan to input|scan to log)\\b",
        Pattern.CASE_INSENSITIVE);

    private final Sink sink;
    private final Handler main = new Handler(Looper.getMainLooper());
    private HandlerThread thread;
    private Handler worker;
    private final LruCache<Bitmap,Bitmap> copies = new LruCache<Bitmap,Bitmap>(8 * 1024 * 1024) {
        @Override protected int sizeOf(Bitmap key, Bitmap value) {
            return value.getAllocationByteCount();
        }
    };
    private final Runnable tick = new Runnable() {
        @Override public void run() { capture(); }
    };
    private Activity source;
    private int generation;
    private boolean sending, disposed, legacy, detail;
    // Only the encoder thread owns this small fingerprint. Full-size bitmaps
    // never survive the frame. A periodic full encode catches fine changes.
    private final int[] probe = new int[112 * 72];
    private int previousGeneration = -1, motionQuality = 75;
    private long previousFingerprint, motionAt;
    private boolean sharp;
    private Boolean blocked;
    private boolean waiting;
    private long lastHash = -1, lastSent, changed, slowUntil;
    private int visitCount;

    BtBrowse(Sink sink) {
        this.sink = sink;
    }

    void bind(Activity activity) {
        stop();
        if (disposed || activity == null) return;
        String name = activity.getClass().getName();
        if (!HOME.equals(name) && !(BT + "VideoDetailActivity").equals(name)
                && !(BT + "PgcDetailActivity").equals(name)
                && !(BT + "UpSpaceActivity").equals(name)
                && !(BT + "DynamicDetailActivity").equals(name)) {
            privacy(true);
            return;
        }
        if (thread == null) {
            thread = new HandlerThread("BT-preview");
            thread.start();
            worker = new Handler(thread.getLooper());
        }
        source = activity;
        schedule(0);
    }

    void stop() {
        main.removeCallbacks(tick);
        generation++;
        source = null;
        blocked = null;
        waiting = false;
        copies.evictAll();
        lastHash = -1;
        lastSent = changed = 0;
    }

    void dispose() {
        stop();
        disposed = true;
        if (thread != null) thread.quitSafely();
    }

    void detail(boolean enabled) {
        if (detail == enabled) return;
        detail = enabled;
        generation++;
        lastHash = -1; lastSent = changed = slowUntil = 0;
        schedule(0);
    }

    void pressure(boolean busy) {
        slowUntil = busy ? SystemClock.uptimeMillis() + 2400 : 0;
    }

    private void schedule(long delay) {
        if (source == null || sending) return;
        main.removeCallbacks(tick);
        main.postDelayed(tick, Math.max(0, delay));
    }

    private void stall(boolean value) {
        if (waiting == value) return;
        waiting = value;
        if (value) lastHash = -1;
        sink.stall(value);
    }

    private void privacy(boolean value) {
        if (blocked == null || blocked != value) {
            blocked = value;
            if (value) { lastHash = -1; copies.evictAll(); }
            sink.privacy(value);
        }
    }

    private static boolean sensitive(TextView text) {
        if (text.getTransformationMethod() instanceof PasswordTransformationMethod) return true;
        int type = text.getInputType() & (InputType.TYPE_MASK_CLASS | InputType.TYPE_MASK_VARIATION);
        if (type == (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD)
                || type == (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD)
                || type == (InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD)
                || type == (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)) {
            return true;
        }
        CharSequence label = text.getText(), hint = text.getHint();
        // A plain login shortcut on a public page is not a login form.
        return (label != null && label.length() <= 180 && PRIVATE.matcher(label).find())
                || (hint != null && PRIVATE.matcher(hint).find());
    }

    private boolean safe(View view, View redacted, int depth) {
        if (view.getVisibility() != View.VISIBLE || view == redacted) return true;
        // Login UI is private even while the QR text/images are changing.
        if ("a.Ly".equals(view.getClass().getName())) return false;
        if (depth > 64 || ++visitCount > 4096 || view instanceof WebView
                || view instanceof SurfaceView || view instanceof TextureView) return false;
        if (view instanceof TextView && sensitive((TextView)view)) return false;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup)view;
            for (int i = 0; i < group.getChildCount(); ++i) {
                if (!safe(group.getChildAt(i), redacted, depth + 1)) return false;
            }
        }
        return true;
    }

    private boolean visible(Activity a) {
        return a != null && !a.isFinishing() && !a.isDestroyed() && a.hasWindowFocus()
            && (a.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) == 0;
    }

    private View content(Activity a, Rect hide) throws ReflectiveOperationException {
        if (!visible(a)) return null;
        View root = a.findViewById(android.R.id.content);
        if (root == null || !root.isShown() || !root.isAttachedToWindow()
                || root.getWidth() < 64 || root.getHeight() < 64) return null;
        View redacted = null;
        if (HOME.equals(a.getClass().getName())) {
            // Public tab index & views in the pinned 0.9.45 build. Refuse an
            // unknown layout, history, profile (including sign-in), settings,
            // and transitions where a private tab is still attached and visible.
            int tab = a.getClass().getField("E").getInt(a);
            View[] pages = (View[])a.getClass().getField("I").get(a);
            if (tab < 0 || tab > 7 || tab == 3 || tab == 6 || pages == null
                    || pages.length != 9 || pages[tab] == null || !pages[tab].isShown()) return null;
            for (int i = 0; i < pages.length; ++i) {
                if (i != tab && pages[i] != null && pages[i].isShown()) return null;
            }
            if (tab == 7) {
                // The search keyboard includes a persistent LAN QR panel.
                // Cover the whole panel, including the host's local address.
                View search = pages[tab];
                redacted = (View)search.getClass().getField("b0").get(search);
                if (redacted == null) return null;
                if (redacted.isShown() && redacted.getWidth() > 0 && redacted.getHeight() > 0) {
                    Rect parent = new Rect();
                    if (!root.getGlobalVisibleRect(parent)) return null;
                    if (redacted.getGlobalVisibleRect(hide)) {
                        hide.offset(-parent.left, -parent.top);
                        hide.inset(-8,-8);
                    } else hide.setEmpty();
                }
            }
        }
        visitCount = 0;
        return safe(root, redacted, 0) ? root : null;
    }

    private void capture() {
        if (sending || source == null) return;
        final int rev = generation;
        final long started = SystemClock.uptimeMillis();
        final boolean slow = started < slowUntil, hd = detail;
        try {
            // A transient Android dialog or an activity transition is not
            // a tap on Pause. Do not capture anything without focus.
            if (!source.hasWindowFocus()) {
                stall(true);
                schedule(115);
                return;
            }
            Rect hide = new Rect();
            View root = content(source, hide);
            if (root == null) {
                privacy(true);
                schedule(170);
                return;
            }
            int x = root.getWidth(), y = root.getHeight();
            int maxWidth = hd ? (slow ? 1152 : 1728) : (slow ? 704 : 1024);
            int maxHeight = hd ? (slow ? 816 : 1224) : (slow ? 448 : 720);
            float scale = Math.min(1f, Math.min((float)maxWidth/x, (float)maxHeight/y));
            int w = Math.max(1, Math.round(x * scale)), h = Math.max(1, Math.round(y * scale));
            // Record only view drawing operations on the UI thread. Android 9+
            // replays hardware-backed images correctly via createBitmap(Picture).
            Picture picture = Build.VERSION.SDK_INT >= 28 && !legacy ? new Picture() : null;
            Bitmap pixels = picture == null ? Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888) : null;
            Canvas canvas = picture == null ? new Software(pixels) : picture.beginRecording(w, h);
            try {
                canvas.drawColor(0xff111327);
                canvas.scale(scale, scale);
                if (!hide.isEmpty()) canvas.clipOutRect(hide);
                root.draw(canvas);
            } finally {
                if (picture != null) picture.endRecording();
            }
            if (rev != generation) return;
            long avoid = started - lastSent < REFRESH ? lastHash : -1;
            sending = true;
            worker.post(new Runnable() {
                @Override public void run() { encode(picture, pixels, w, h, started, rev, slow, hd, avoid); }
            });
        } catch (ReflectiveOperationException | RuntimeException | OutOfMemoryError failure) {
            legacy = true;
            stall(true);
            schedule(400);
        }
    }

    private void encode(Picture picture, Bitmap pixels, int width, int height,
                        long started, int rev, boolean slow, boolean hd, long avoid) {
        long hash = -1;
        String jpeg = null;
        try {
            if (picture != null && Build.VERSION.SDK_INT >= 28) {
                pixels = Bitmap.createBitmap(picture, width, height, Bitmap.Config.ARGB_8888);
            }
            boolean moving = false, skip = false;
            if (hd) {
                Bitmap small = Bitmap.createScaledBitmap(pixels, 112, 72, true);
                small.getPixels(probe, 0, 112, 0, 0, 112, 72);
                if (small != pixels) small.recycle();
                long fingerprint = width * 31L + height;
                for (int color : probe) fingerprint = fingerprint * 31 + color;
                boolean different = previousGeneration != rev || fingerprint != previousFingerprint;
                if (different) motionAt = started;
                moving = started - motionAt < 185;
                skip = !different && avoid != -1 && (moving || sharp);
                previousGeneration = rev;
                previousFingerprint = fingerprint;
                sharp = !moving;
            }
            if (skip) {
                hash = avoid;
            } else {
                // During scrolling favor cadence. Once settled, replace the
                // preview with a sharper image once, even on a slow route.
                int limit = !hd ? MAX_BYTES : !moving ? DETAIL_BYTES : slow ? 88000 : 144000;
                int quality = !hd ? (slow ? 53 : 69) : !moving ? 90 : slow ? 66 : motionQuality;
                if (hd && moving && !slow) {
                    Bitmap original = pixels;
                    int nw = Math.max(1, width * 5 / 6), nh = Math.max(1, height * 5 / 6);
                    pixels = Bitmap.createScaledBitmap(original, nw, nh, true);
                    if (pixels != original) original.recycle();
                }
                ByteArrayOutputStream bytes = new ByteArrayOutputStream(limit);
                // Very dense covers can exceed the budget even at low quality.
                // Retry at a smaller size, avoiding a capture error / black frame.
                for (int pass = 0; pass < 6; ++pass) {
                    if (pass == 3 || pass == 5) {
                        Bitmap original = pixels;
                        pixels = Bitmap.createScaledBitmap(original, Math.max(1, original.getWidth()*2/3),
                                Math.max(1, original.getHeight()*2/3), true);
                        if (pixels != original) original.recycle();
                    }
                    int q = Math.max(28, quality - (pass < 3 ? pass*12 : pass == 3 ? 10 : 24));
                    bytes.reset();
                    if (!pixels.compress(Bitmap.CompressFormat.JPEG, q, bytes)) break;
                    if (bytes.size() > limit) continue;
                    if (hd && moving && !slow) {
                        motionQuality = Math.max(45,Math.min(79,q+(bytes.size()<98000?4:0)));
                    }
                    byte[] data = bytes.toByteArray();
                    CRC32 crc = new CRC32();
                    crc.update(data);
                    hash = crc.getValue();
                    if (hash != avoid) jpeg = Base64.encodeToString(data, Base64.NO_WRAP);
                    break;
                }
            }
        } catch (RuntimeException | OutOfMemoryError unavailable) {
            hash = -1;
        } finally {
            if (pixels != null) pixels.recycle();
        }
        final long check = hash;
        final String result = jpeg;
        main.post(new Runnable() {
            @Override public void run() { finish(rev, started, check, result); }
        });
    }

    private void finish(int rev, long started, long hash, String jpeg) {
        sending = false;
        if (source == null) return;
        if (rev != generation) {
            schedule(0);
            return;
        }
        long now = SystemClock.uptimeMillis();
        if (hash < 0 || !visible(source)) {
            if (hash < 0) { legacy = true; pressure(true); }
            if (source != null && (source.getWindow().getAttributes().flags
                    & WindowManager.LayoutParams.FLAG_SECURE) != 0) privacy(true);
            else stall(true);
            schedule(190);
            return;
        }
        if (now - started < 440 && jpeg != null) {
            if (hash != lastHash) changed = now;
            lastHash = hash;
            lastSent = now;
            stall(false);
            privacy(false);
            if (rev == generation) sink.frame(jpeg);
        }
        boolean active = now - changed < 620;
        long interval = detail ? (active ? (now < slowUntil ? 95 : 55) : 120)
            : (now < slowUntil ? 225 : active ? 120 : 240);
        schedule(interval - (now - started));
    }

    // Android 8 cannot draw hardware bitmaps into a software canvas. Convert
    // those draw calls in isolation instead of copying a whole window.
    private final class Software extends Canvas {
        Software(Bitmap bitmap) { super(bitmap); }
        private Bitmap read(Bitmap b) {
            if (b.getConfig() != Bitmap.Config.HARDWARE) return b;
            if ((long)b.getWidth() * b.getHeight() > 4000000L) throw new IllegalStateException();
            // Immutable hardware thumbnails recur on every scroll frame.
            Bitmap cached = copies.get(b);
            if (cached == null) {
                cached = b.copy(Bitmap.Config.ARGB_8888, false);
                copies.put(b, cached);
            }
            return cached;
        }
        @Override public void drawBitmap(Bitmap b, float x, float y, Paint paint) {
            super.drawBitmap(read(b), x, y, paint);
        }
        @Override public void drawBitmap(Bitmap b, Rect src, Rect dst, Paint paint) {
            super.drawBitmap(read(b), src, dst, paint);
        }
        @Override public void drawBitmap(Bitmap b, Rect src, RectF dst, Paint paint) {
            super.drawBitmap(read(b), src, dst, paint);
        }
        @Override public void drawBitmap(Bitmap b, Matrix m, Paint paint) {
            super.drawBitmap(read(b), m, paint);
        }
    }
}
