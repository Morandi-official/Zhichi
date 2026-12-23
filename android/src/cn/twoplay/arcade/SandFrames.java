package cn.twoplay.arcade;

import android.graphics.Bitmap;
import android.graphics.Rect;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.Process;
import android.os.SystemClock;
import android.util.Base64;
import android.view.PixelCopy;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;

import java.io.ByteArrayOutputStream;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Samples only Unity's own Surface. Call controls, camera video, WebView and
 * system overlays are separate layers and must never be a capture source.
 * Public operations and listener callbacks run on the UI thread. Each
 * capture lifetime has its own worker; revocation drops even in-flight copies.
 */
final class SandFrames implements SurfaceHolder.Callback {
    interface Listener {
        void rendered();
        void frame(int id, String base64Jpeg, int width, int height, int elapsedMs);
    }

    // Spectate F/1 packets have an eight-byte header and a 96 KiB total cap.
    private static final int LIMIT = 98304 - 8;
    private static final AtomicInteger IDS = new AtomicInteger();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final SurfaceView source;
    private final Listener listener;
    private final Runnable take = this::capture;
    private Worker worker;
    private boolean visible, sharing, calling, ready, closed;
    private int pending, colorful, fps, count;
    private long sampleAt, lastSent, nextAt;
    private final Rate rate = new Rate();
    private final Runnable expired = () -> ack(pending, true);

    SandFrames(SurfaceView unitySurface, Listener listener) {
        this.source = unitySurface;
        this.listener = listener;
        unitySurface.getHolder().addCallback(this);
    }

    void configure(boolean visible, boolean spectating, boolean calling) {
        if (closed) return;
        this.calling = calling;
        if (this.visible == visible && sharing == spectating) return;
        this.visible = visible;
        sharing = spectating;
        reset();
    }

    void ack(int id, boolean congested) {
        if (closed || id == 0 || id != pending) return;
        main.removeCallbacks(expired);
        pending = 0;
        long now = SystemClock.uptimeMillis();
        if (congested || now - lastSent > 100) {
            rate.slow(now);
            nextAt = Math.max(nextAt, now + 50);
        }
        schedule(nextAt);
    }

    // Measures spectator capture, never approximates the local game's FPS.
    int getCapturedFps() {
        return visible && sharing && SystemClock.uptimeMillis() - lastSent < 1200 ? fps : 0;
    }

    void close() {
        if (closed) return;
        closed = true;
        source.getHolder().removeCallback(this);
        stop();
    }

    @Override public void surfaceCreated(SurfaceHolder holder) { reset(); }
    @Override public void surfaceChanged(SurfaceHolder holder, int format, int w, int h) { reset(); }
    @Override public void surfaceDestroyed(SurfaceHolder holder) { stop(); }

    private void stop() {
        main.removeCallbacks(take);
        main.removeCallbacks(expired);
        pending = count = fps = colorful = 0;
        if (worker != null) {
            worker.release();
            worker = null;
        }
    }

    private void reset() {
        stop();
        if (!closed && visible && (!ready || sharing)) {
            sampleAt = SystemClock.uptimeMillis();
            main.post(take);
        }
    }

    private void schedule(long when) {
        if (!closed && visible && pending == 0 && (!ready || sharing))
            main.postAtTime(take, when);
    }

    private void capture() {
        if (closed || !visible || pending != 0 || (ready && !sharing)) return;
        SurfaceHolder holder = source.getHolder();
        Surface surface = holder.getSurface();
        Rect rect = holder.getSurfaceFrame();
        long now = SystemClock.uptimeMillis();
        if (!source.isShown() || surface == null || !surface.isValid() || rect.width() < 2 || rect.height() < 2) {
            schedule(now + 160);
            return;
        }
        if (worker == null) worker = new Worker();
        // Prior to validation only a tiny local probe is allowed. Once rendered,
        // solo play has no worker, source bitmap, encoding or recurring callbacks.
        int w = 36, h = 48;
        if (ready) {
            int ceiling = rate.height(now, calling);
            float scale = Math.min(1f, Math.min(ceiling / (float) rect.height(), 720f / rect.width()));
            w = Math.max(160, Math.round(rect.width() * scale) & ~1);
            h = Math.max(120, Math.round(rect.height() * scale) & ~1);
        }
        worker.start(surface, w, h, ready ? rate.quality : 0, now);
    }

    private void finished(Worker delivered, int w, int h, long started,
                          boolean success, String jpeg, int bytes) {
        if (delivered != worker || closed || !visible) return;
        long now = SystemClock.uptimeMillis();
        if (!ready) {
            colorful = success ? colorful + 1 : 0;
            if (colorful < 2) {
                schedule(now + 220);
                return;
            }
            ready = true;
            if (!sharing) stop();
            else {
                sampleAt = now;
                schedule(now);
            }
            listener.rendered();
            return;
        }
        if (!sharing) return;
        if (!success || jpeg == null || now - started > 220) {
            rate.slow(now);
            schedule(now + (success ? 40 : 160));
            return;
        }
        int elapsed = (int) (now - started);
        nextAt = Math.max(now + 3, started + rate.interval(now, bytes, elapsed, calling));
        count++;
        if (now - sampleAt >= 1000) {
            fps = Math.round(count * 1000f / (now - sampleAt));
            count = 0;
            sampleAt = now;
        }
        lastSent = now;
        pending = IDS.incrementAndGet();
        if (pending == 0) pending = IDS.incrementAndGet();
        // The JS bridge must consume or drop this frame before the next copy.
        // If an activity transition swallows its ACK, recover at reduced load.
        main.postDelayed(expired, 650);
        listener.frame(pending, jpeg, w, h, elapsed);
    }

    static final class Rate {
        private static final int[] HEIGHT = {432, 540, 640, 720, 840, 960};
        int quality = 76, level = 3, healthy;
        long pressure, reduced;

        int height(long now, boolean call) {
            int max = now < pressure ? 2 : call ? 3 : HEIGHT.length - 1;
            return HEIGHT[Math.min(level, max)];
        }

        void slow(long now) {
            pressure = now + 2000;
            healthy = 0;
            quality = Math.max(45, quality - 5);
            if (now >= reduced) {
                level = Math.max(0, level - 1);
                reduced = now + 550;
            }
        }

        int interval(long now, int bytes, int cost, boolean call) {
            // B/ms incl. headroom for voice and camera. The relay admits up
            // to 1400; never build a queue to compensate for a missed tick.
            int budget = now < pressure ? 270 : call ? 515 : 870;
            int gap = now < pressure ? 50 : 33;
            int target = budget * gap;
            if (cost > 34 || bytes > target * 17 / 10) {
                slow(now);
            } else if (bytes > target * 11 / 10) {
                healthy = 0;
                quality = Math.max(46, quality - 3);
                if (quality < 51 && level > 0 && now >= reduced) {
                    level--;
                    reduced = now + 1000;
                    quality = 60;
                }
            } else if (now >= pressure && cost < 22 && bytes < target * 9 / 10) {
                if (++healthy >= 25) {
                    healthy = 0;
                    if (quality >= 70 && level < (call ? 3 : HEIGHT.length - 1)) level++;
                    else quality = Math.min(82, quality + 3);
                }
            } else healthy = 0;
            return Math.max(gap, Math.max((bytes + budget - 1) / budget, cost * 3 / 2));
        }
    }

    private static final class Jpeg extends ByteArrayOutputStream {
        Jpeg() { super(32768); }
        String encode() { return Base64.encodeToString(buf, 0, count, Base64.NO_WRAP); }
    }

    private final class Worker {
        private final HandlerThread thread = new HandlerThread("UnitySurfaceCopy",
                Process.THREAD_PRIORITY_DEFAULT + 3);
        private final Handler handler;
        private volatile boolean stopped;
        // Everything below is confined to the worker looper.
        private Bitmap pixels;
        private Jpeg bytes;
        private boolean copying;

        Worker() {
            thread.start();
            handler = new Handler(thread.getLooper());
        }

        void start(Surface surface, int w, int h, int q, long started) {
            handler.post(() -> {
                if (stopped) return;
                try {
                    if (pixels == null || pixels.getWidth() != w || pixels.getHeight() != h) {
                        if (pixels != null) pixels.recycle();
                        pixels = null;
                        pixels = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                    }
                    copying = true;
                    // The Surface overload avoids reading View state off main.
                    PixelCopy.request(surface, pixels, code -> process(code, w, h, q, started), handler);
                } catch (RuntimeException | OutOfMemoryError e) {
                    process(PixelCopy.ERROR_UNKNOWN, w, h, q, started);
                }
            });
        }

        private void process(int code, int w, int h, int q, long started) {
            copying = false;
            if (stopped) { dispose(); return; }
            boolean ok = code == PixelCopy.SUCCESS;
            String payload = null;
            int length = 0;
            try {
                if (ok && q == 0) ok = looksRendered(pixels);
                else if (ok) {
                    if (bytes == null) bytes = new Jpeg();
                    bytes.reset();
                    ok = pixels.compress(Bitmap.CompressFormat.JPEG, q, bytes);
                    length = bytes.size();
                    if (ok && length > 0 && length <= LIMIT && !stopped) payload = bytes.encode();
                }
            } catch (RuntimeException | OutOfMemoryError e) {
                ok = false;
            }
            final String data = payload;
            final boolean success = ok;
            final int size = length;
            if (!stopped) main.post(() -> finished(this, w, h, started, success, data, size));
        }

        void release() {
            stopped = true;
            handler.post(() -> { if (!copying) dispose(); });
        }

        private void dispose() {
            if (pixels != null) pixels.recycle();
            pixels = null;
            bytes = null;
            thread.quitSafely();
        }
    }

    // Reject blank buffers, solid fill and the monochrome engine splash.
    // A rendered surface alone does not establish that a stage is playable.
    private static boolean looksRendered(Bitmap bitmap) {
        int[] rgb = new int[36 * 48];
        bitmap.getPixels(rgb, 0, 36, 0, 0, 36, 48);
        int low = 255, high = 0, colored = 0;
        long bins = 0;
        for (int pixel : rgb) {
            int r = (pixel >> 16) & 255, g = (pixel >> 8) & 255, b = pixel & 255;
            int light = (r + g + b) / 3;
            low = Math.min(low, light);
            high = Math.max(high, light);
            if (Math.max(Math.max(r,g),b) - Math.min(Math.min(r,g),b) > 28) colored++;
            bins |= 1L << ((r >> 6) * 16 + (g >> 6) * 4 + (b >> 6));
        }
        return colored > rgb.length / 30 && high - low > 30 && Long.bitCount(bins) >= 6;
    }
}
