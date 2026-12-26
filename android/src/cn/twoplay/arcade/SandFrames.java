package cn.twoplay.arcade;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaFormat;
import android.os.Build;
import android.os.Bundle;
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
import java.nio.ByteBuffer;
import java.util.ArrayDeque;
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
        void probe(int stage);
        void frame(int id, String packet, int width, int height, int elapsedMs);
        default void video(int id, byte[] raw, boolean key, int w, int h, int ms) {
            frame(id, (key ? "K:" : "D:") + Base64.encodeToString(raw, Base64.NO_WRAP), w, h, ms);
        }
    }

    // Spectate F/1 packets have an eight-byte header and a 96 KiB total cap.
    private static final int LIMIT = 98304 - 8;
    private static final AtomicInteger IDS = new AtomicInteger();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final SurfaceView source;
    private final Listener listener;
    private final Runnable take = this::capture;
    private final Runnable probeDeadline = this::probeTimedOut;
    // Only the game controls are drawn here by SandMenu. Never sample a
    // parent View, the WebView, system overlays or the video call bubble.
    private volatile Bitmap decor;
    void menuLayer(Bitmap layer){decor=layer;}
    private void composite(Canvas canvas,int width,int height){
        Bitmap paint=decor;
        if(paint==null)return;
        int n=canvas.save();
        canvas.scale((float)width/paint.getWidth(),(float)height/paint.getHeight());
        canvas.drawBitmap(paint,0f,0f,null);
        canvas.restoreToCount(n);
    }
    private Surface observed;
    private int lastProbe;
    private boolean probing, recovered;
    private Worker worker;
    private Hardware hardware;
    private boolean requested, noHardware;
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
        if (hardware != null) hardware.call = calling;
        if (this.visible == visible && sharing == spectating) return;
        this.visible = visible;
        sharing = spectating;
        reset();
    }

    void codec(boolean on) {
        if (closed) return;
        boolean desired = on && Build.VERSION.SDK_INT >= 29;
        if (desired == requested) {
            if (hardware != null) hardware.ask();
            return;
        }
        requested = desired;
        if (ready && sharing && !noHardware) reset();
    }

    void ack(int id, boolean congested) {
        if (closed || id == 0 || id != pending) return;
        main.removeCallbacks(expired);
        pending = 0;
        long now = SystemClock.uptimeMillis();
        if (hardware != null) {
            hardware.consumed(congested || now - lastSent > 100);
            return;
        }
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

    int probeStage() { return lastProbe; }

    private void report(int stage) {
        // Do not replace the last completed copy result with "pending"
        // during every subsequent sample, especially near the deadline.
        if (lastProbe == stage || (stage == 41 && lastProbe != 0 && lastProbe != 40)) return;
        lastProbe = stage;
        listener.probe(stage);
    }

    void retry() {
        if (ready || closed || !visible || probing) return;
        main.removeCallbacks(take);
        main.post(take);
    }

    private void probeTimedOut() {
        if (!probing || ready || closed || !visible) return;
        report(44);
        if (!recovered) {
            // Replace a blocked worker once per launch. Its late reply is
            // rejected by identity, and its destination is never reused.
            recovered = true;
            reset();
        }
    }

    void close() {
        if (closed) return;
        closed = true;
        source.getHolder().removeCallback(this);
        stop();
    }

    @Override public void surfaceCreated(SurfaceHolder holder) {
        observed = holder.getSurface();
        reset();
    }
    @Override public void surfaceChanged(SurfaceHolder holder, int format, int w, int h) {
        Surface current = holder.getSurface();
        // The probe always scales the entire buffer to 36 x 48. Insets and
        // repeated layout callbacks must not revoke a copy of the same surface.
        // Spectator encoders still have to follow actual surface dimensions.
        if (!ready && observed == current && current != null && current.isValid()) return;
        observed = current;
        reset();
    }
    @Override public void surfaceDestroyed(SurfaceHolder holder) {
        observed = null;
        stop();
        if (visible && !ready && !closed) report(40);
    }

    private void stop() {
        main.removeCallbacks(take);
        main.removeCallbacks(expired);
        main.removeCallbacks(probeDeadline);
        probing = false;
        pending = count = fps = colorful = 0;
        if (hardware != null) {
            hardware.close();
            hardware = null;
        }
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
        if (closed || !visible || probing || pending != 0 || (ready && !sharing)) return;
        SurfaceHolder holder = source.getHolder();
        Surface surface = holder.getSurface();
        Rect rect = holder.getSurfaceFrame();
        long now = SystemClock.uptimeMillis();
        if (!source.isShown() || surface == null || !surface.isValid() || rect.width() < 2 || rect.height() < 2) {
            if (!ready) report(40);
            schedule(now + 160);
            return;
        }
        if (ready && requested && !noHardware) {
            float scale = Math.min(1f, Math.min(960f/rect.height(),720f/rect.width()));
            int w = Math.max(160, Math.round(rect.width()*scale/16f)*16);
            int h = Math.max(128, Math.round(rect.height()*scale/16f)*16);
            hardware = new Hardware(surface, w, h, calling);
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
        } else {
            probing = true;
            report(41);
            main.postDelayed(probeDeadline, 1500);
        }
        worker.start(surface, w, h, ready ? rate.quality : 0, now);
    }

    private void finished(Worker delivered, int w, int h, long started,
                          boolean success, String jpeg, int bytes, int result, int confidence) {
        if (delivered != worker || closed || !visible) return;
        long now = SystemClock.uptimeMillis();
        if (!ready) {
            main.removeCallbacks(probeDeadline);
            if (result == PixelCopy.ERROR_TIMEOUT) probeTimedOut();
            if (delivered != worker) return;
            probing = false;
            if (result == PixelCopy.ERROR_SOURCE_NO_DATA) report(42);
            else if (result == PixelCopy.ERROR_SOURCE_INVALID) report(43);
            else if (result == PixelCopy.ERROR_TIMEOUT) report(44);
            else if (result != PixelCopy.SUCCESS) report(45);
            else report(confidence > 0 ? 46 : 38);
            colorful = success ? colorful + confidence : 0;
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
        listener.frame(beginDelivery(), jpeg, w, h, elapsed);
    }

    private int beginDelivery() {
        long now = SystemClock.uptimeMillis();
        count++;
        if (now - sampleAt >= 1000) {
            fps = Math.round(count * 1000f / (now - sampleAt));
            count = 0;
            sampleAt = now;
        }
        lastSent = now;
        // Negative acknowledgements request a one-time inline retry.
        do { pending = IDS.incrementAndGet() & Integer.MAX_VALUE; } while (pending == 0);
        // The JS bridge must consume or drop this frame before the next delivery.
        // If an activity transition swallows its ACK, recover at reduced load.
        main.postDelayed(expired, 650);
        return pending;
    }

    // Observe actual capture-to-bridge latency. A video call reserves bitrate
    // and a hardware encoder instance, but is not itself proof of overload.
    static final class Cadence {
        private long pressure, reduced;
        private int misses;
        void observe(long now, long cost, boolean slow) {
            if (slow || cost > 95) {
                pressure = now + 2400;
                reduced = pressure + 1500;
                misses = 0;
            } else if (cost > 38) {
                if (++misses >= 3) { reduced = now + 2600; misses = 0; }
            } else if (misses > 0) misses--;
        }
        int rate(long now, int max) {
            return now < pressure ? 24 : now < reduced ? 30 : max;
        }
        int bitrate(long now, int max, boolean call) {
            switch (rate(now, max)) {
                case 24: return call ? 930000 : 1300000;
                case 30: return call ? 2100000 : 2600000;
                default: return call ? 3200000 : 3800000;
            }
        }
    }

    // Keep game input, Unity rendering, webcam and the WebView off this
    // thread. The copy source is always the engine's own surface. No window
    // readback, display projection, second JPEG encode or second network path.
    private final class Hardware {
        private final HandlerThread thread = new HandlerThread("Sand-AVC", Process.THREAD_PRIORITY_DEFAULT + 1);
        private final Handler handler;
        private final Surface source;
        private final int width, height;
        private final Runnable work = this::pump;
        private final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        private final BtEncoder.Units units = new BtEncoder.Units();
        private final ArrayDeque<Long> submitted = new ArrayDeque<>();
        private volatile boolean stopped;
        private volatile boolean call;
        // Below this point, only the worker looper reads or writes fields.
        private Bitmap buffer;
        private MediaCodec codec;
        private Surface input;
        private boolean copying, awaiting, needKey = true, failed;
        private int maxFps, bitrate, errors, oversize;
        private final Cadence cadence = new Cadence();
        private long due, deliveredAt, copyAt, keyAt, keyDeadline;
        private int remainder;

        Hardware(Surface surface, int w, int h, boolean inCall) {
            source = surface;
            width = w; height = h; call = inCall;
            thread.start();
            handler = new Handler(thread.getLooper());
            handler.post(this::open);
        }

        void ask() {
            handler.post(() -> {
                if (!stopped && !needKey) {
                    needKey = true;
                    keyDeadline = SystemClock.uptimeMillis() + 1700;
                }
            });
        }

        void consumed(boolean slow) {
            handler.post(() -> {
                if (stopped || !awaiting) return;
                awaiting = false;
                long now = SystemClock.uptimeMillis();
                cadence.observe(now, now - deliveredAt, slow);
                pump();
            });
        }

        private void open() {
            try {
                String mime = MediaFormat.MIMETYPE_VIDEO_AVC;
                for (MediaCodecInfo i : new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()) {
                    if (stopped) return;
                    if (!i.isEncoder() || i.isAlias() || !i.isHardwareAccelerated()) continue;
                    MediaCodecInfo.CodecCapabilities caps;
                    try {
                        caps = i.getCapabilitiesForType(mime);
                        // Reserve a hardware instance for the partner camera,
                        // including when the call starts after the invitation.
                        if (caps.getMaxSupportedInstances() <= 1) continue;
                        boolean drawable = false;
                        for (int c : caps.colorFormats)
                            if (c == MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface) drawable = true;
                        if (!drawable) continue;
                        MediaCodecInfo.VideoCapabilities video = caps.getVideoCapabilities();
                        if (!video.areSizeAndRateSupported(width, height, 30)) continue;
                        maxFps = video.areSizeAndRateSupported(width, height, 60) ? 60 : 30;
                    } catch (RuntimeException unsupported) { continue; }
                    for (int attempt = 0; attempt < 2 && !stopped; attempt++) {
                        try {
                            MediaFormat f = MediaFormat.createVideoFormat(mime, width, height);
                            f.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
                            f.setInteger(MediaFormat.KEY_FRAME_RATE, maxFps);
                            f.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);
                            bitrate = cadence.bitrate(SystemClock.uptimeMillis(), maxFps, call);
                            f.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
                            f.setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline);
                            if (attempt == 0) {
                                f.setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0);
                                f.setInteger(MediaFormat.KEY_LATENCY, 0);
                                int cbr = MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR;
                                if (caps.getEncoderCapabilities().isBitrateModeSupported(cbr))
                                    f.setInteger(MediaFormat.KEY_BITRATE_MODE, cbr);
                            }
                            codec = MediaCodec.createByCodecName(i.getName());
                            codec.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
                            input = codec.createInputSurface();
                            codec.start();
                            keyDeadline = SystemClock.uptimeMillis() + 1700;
                            buffer = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
                            pump();
                            return;
                        } catch (Exception rejected) {
                            disposeCodec();
                            if (rejected instanceof MediaCodec.CodecException &&
                                ((MediaCodec.CodecException) rejected).getErrorCode()
                                == MediaCodec.CodecException.ERROR_INSUFFICIENT_RESOURCE) break;
                        }
                    }
                }
            } catch (RuntimeException | LinkageError | OutOfMemoryError ignored) {}
            fail();
        }

        private void schedule(long when) {
            handler.removeCallbacks(work);
            if (!stopped && !failed) handler.postAtTime(work, when);
        }

        // Cap queue depth at two. New input starts when due, never in bursts
        // to catch up after a missed slot. Poll only with real work in flight.
        private void pump() {
            if (stopped || failed) return;
            try {
                long now = SystemClock.uptimeMillis();
                if (needKey && now >= keyDeadline) { fail(); return; }
                if (!awaiting) drain(now);
                // Overlap one capture/encode with the WebView ACK. Never
                // enqueue a second bridge delivery or poll while it is busy.
                if (awaiting && (copying || !submitted.isEmpty())) return;
                if ((!submitted.isEmpty() && now - submitted.peekFirst() > 600) ||
                        (copying && now - copyAt > 600)) { fail(); return; }
                if (!copying && submitted.size() < 2 && now >= due) {
                    int fps = cadence.rate(now, maxFps);
                    // Fractional cadence without a drifting 16 ms vsync.
                    remainder += 1000;
                    due = Math.max(now-2,Math.min(due,now)) + remainder/fps;
                    remainder %= fps;
                    copying = true;
                    copyAt = now;
                    try {
                        PixelCopy.request(source, buffer, this::copied, handler);
                    } catch (RuntimeException e) { copying = false; throw e; }
                }
                if (!awaiting || !copying)
                    schedule(now + (submitted.isEmpty() ? copying ? 650 : Math.max(1, due-now) : 2));
            } catch (RuntimeException | LinkageError | OutOfMemoryError invalid) { fail(); }
        }

        private void copied(int result) {
            copying = false;
            if (stopped) { dispose(); return; }
            if (failed) return;
            long now = SystemClock.uptimeMillis();
            if (result != PixelCopy.SUCCESS || now-copyAt > 100) {
                if (++errors >= 4) { fail(); return; }
                schedule(now + 24);
                return;
            }
            errors = 0;
            try {
                int target = cadence.bitrate(now, maxFps, call);
                if (bitrate != target || needKey && now >= keyAt) {
                    Bundle updates = new Bundle();
                    if (bitrate != target)
                        updates.putInt(MediaCodec.PARAMETER_KEY_VIDEO_BITRATE, target);
                    if (needKey && now >= keyAt) {
                        updates.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
                        keyAt = now + 260;
                    }
                    codec.setParameters(updates);
                    bitrate = target;
                }
                Canvas c = input.lockHardwareCanvas();
                try { c.drawBitmap(buffer, 0, 0, null); composite(c,buffer.getWidth(),buffer.getHeight()); }
                finally { input.unlockCanvasAndPost(c); }
                submitted.addLast(copyAt);
                pump();
            } catch (RuntimeException | LinkageError | OutOfMemoryError unsupported) { fail(); }
        }

        private boolean drain(long now) {
            if (submitted.isEmpty()) return false;
            for (int n = 0; n < 4 && !submitted.isEmpty(); n++) {
                int index = codec.dequeueOutputBuffer(info, 0);
                if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    MediaFormat format = codec.getOutputFormat();
                    units.config(format.getByteBuffer("csd-0"));
                    units.config(format.getByteBuffer("csd-1"));
                    continue;
                }
                if (index < 0) return false;
                byte[] raw;
                try {
                    if (info.size == 0) continue;
                    if (info.size > 4 * LIMIT || (info.flags & MediaCodec.BUFFER_FLAG_PARTIAL_FRAME) != 0)
                        throw new IllegalStateException();
                    ByteBuffer bytes = codec.getOutputBuffer(index);
                    bytes.limit(info.offset + info.size);
                    bytes.position(info.offset);
                    raw = new byte[info.size];
                    bytes.get(raw);
                } finally { codec.releaseOutputBuffer(index, false); }
                byte[] frame = units.packet(raw);
                if (frame == null) continue;
                long start = submitted.removeFirst();
                if (frame.length > LIMIT-8 || now-start > 165) {
                    if (++oversize >= 3) throw new IllegalStateException();
                    if (!needKey) keyDeadline = now + 1700;
                    needKey = true;
                    cadence.observe(now, now - start, true);
                    continue;
                }
                if (needKey && !units.key) continue;
                if (units.key) { needKey = false; oversize = 0; }
                final boolean key = units.key;
                deliveredAt = start;
                awaiting = true;
                main.post(() -> {
                    if (hardware != this || closed || !visible || !sharing) return;
                    long age = SystemClock.uptimeMillis() - start;
                    if (age > 180) { ask(); consumed(true); return; }
                    listener.video(beginDelivery(), frame, key, width, height, (int) age);
                });
                return true;
            }
            return false;
        }

        private void fail() {
            if (stopped || failed) return;
            failed = true;
            main.post(() -> {
                if (hardware != this) return;
                noHardware = true;
                reset();
            });
        }
        private void disposeCodec() {
            if (codec != null) {
                try { codec.stop(); } catch (RuntimeException ignored) {}
                try { codec.release(); } catch (RuntimeException ignored) {}
                codec = null;
            }
            if (input != null) { input.release(); input = null; }
        }
        private void dispose() {
            disposeCodec();
            if (!copying) {
                if (buffer != null) { buffer.recycle(); buffer = null; }
                thread.quitSafely();
            }
        }
        void close() {
            stopped = true;
            handler.removeCallbacks(work);
            handler.post(this::dispose);
        }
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
            int picture = 0;
            try {
                if (ok && q == 0) {
                    picture = pictureConfidence(pixels);
                    ok = picture > 0;
                }
                else if (ok) {
                    if(decor!=null)composite(new Canvas(pixels),w,h);
                    if (bytes == null) bytes = new Jpeg();
                    bytes.reset();
                    ok = pixels.compress(Bitmap.CompressFormat.JPEG, q, bytes);
                    length = bytes.size();
                    if (ok && length > 0 && length <= LIMIT && !stopped) payload = bytes.encode();
                }
            } catch (RuntimeException | OutOfMemoryError e) {
                ok = false;
                code = PixelCopy.ERROR_UNKNOWN;
            }
            final String data = payload;
            final boolean success = ok;
            final int size = length;
            final int result = code, confidence = picture;
            if (!stopped) main.post(() ->
                    finished(this, w, h, started, success, data, size, result, confidence));
        }

        void release() {
            stopped = true;
            handler.post(() -> {
                if (!copying) dispose();
                // A driver may drop the completion callback. Don't leak its
                // looper or recycle pixels while the GPU can still own them.
                else handler.postDelayed(() -> thread.quitSafely(), 1800);
            });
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
    private static int pictureConfidence(Bitmap bitmap) {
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
        int variety = Long.bitCount(bins);
        // A richly colored scene can advance immediately to the independent
        // home/board + wallet check. Marginal samples still need confirmation.
        if (colored > rgb.length / 4 && high - low > 80 && variety >= 16) return 2;
        return colored > rgb.length / 30 && high - low > 30 && variety >= 6 ? 1 : 0;
    }
}
