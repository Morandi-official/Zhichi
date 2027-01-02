package cn.twoplay.arcade;

import android.graphics.Canvas;
import android.graphics.Picture;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaCodecInfo.VideoCapabilities.PerformancePoint;
import android.media.MediaFormat;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.view.Surface;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

/**
 * Android 10+ hardware AVC for one resumed, consented browser view.
 * No display projection, screenshots or CPU readback. The caller supplies
 * only drawing commands already filtered on the UI thread. Keep both GPU
 * submission and codec calls off that thread, including shutdown.
 */
final class BtEncoder {
    interface FrameClock {
        void submitted(long start);
        void encoded(long start);
        void posted(long start);
    }
    interface Listener {
        void ready();
        void redraw(long skipped);
        void frame(String base64, byte[] binary, boolean key, int w, int h, int fps, int age);
        void failed();
    }

    private static final String MIME = "video/avc";
    private static final int LIMIT = 270 * 1024;
    // Hand-off between BT activities can briefly leave two encoders in flight.
    // Keep only non-sensitive labels here, never the activity or its listener.
    static final class Path {
        private static final ArrayDeque<Path> live = new ArrayDeque<>();
        private final String name;
        Path(String label) { name = label; }
        void started() { synchronized (live) { live.addLast(this); } }
        void stopped() { synchronized (live) { live.remove(this); } }
    }

    static String activeCodec() {
        synchronized (Path.live) {
            return Path.live.isEmpty() ? "" : Path.live.getLast().name;
        }
    }

    private static volatile boolean camera;
    private static volatile int cameraFps = 30;
    static void setCallActive(boolean active) {
        camera = active;
        if (!active) cameraFps = 30;
    }
    static void setCameraBudget(int requested) { cameraFps = requested >= 60 ? 60 : 30; }

    private final Handler main = new Handler(Looper.getMainLooper());
    private final HandlerThread thread = new HandlerThread("BT-AVC");
    private final Handler worker;
    private final Listener listener;
    final int sourceWidth, sourceHeight;
    private final int initialRate, displayRate;
    private volatile boolean closed, drawing, binary;
    void binary(boolean value) { binary = value; }
    // Small deltas are cheaper to send inline than via a resource callback.
    // Larger frames otherwise grow by 1/3 before JS parses the script.
    static boolean useBinary(boolean available, int bytes) {
        return available && bytes >= 12 * 1024 && bytes <= LIMIT;
    }
    // Published once through the handler on ready().
    int width, height, capacity;
    private int pending;
    private int concurrentRate, concurrentFast;
    private Path path;
    private boolean confirmed;
    private final Load load = new Load();
    private final Runnable watchdog = () -> {
        if (!closed) fail();
    };

    BtEncoder(int w, int h, int fps, int ceiling, Listener callback) {
        sourceWidth = w;
        sourceHeight = h;
        initialRate = fps;
        displayRate = ceiling;
        listener = callback;
        thread.start();
        worker = new Handler(thread.getLooper());
        main.postDelayed(watchdog, 1900);
        worker.post(this::open);
    }

    // Called before drawing. Skip redundant pre-draw callbacks rather than
    // queueing Pictures behind a busy surface or stale codec output.
    boolean inDraw() { return drawing; }
    boolean atCapacity() { return pending >= 4; }
    void measurePriority() {
        worker.post(() -> {
            try { android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_DISPLAY); }
            catch (IllegalArgumentException | SecurityException ignored) {}
        });
    }
    boolean available() {
        return !closed && capacity > 0 && !drawing && pending < 4;
    }

    static int budget(int capacity, int concurrentRate) {
        return camera ? concurrentRate : capacity;
    }

    static int budget(int capacity, int regular, int fast) {
        return budget(capacity, cameraFps >= 60 ? fast : regular);
    }
    int rate(int target) {
        return Math.min(Math.min(budget(capacity, concurrentRate, concurrentFast), target),
                load.ceiling(SystemClock.uptimeMillis()));
    }

    void submit(Picture picture, long started, int fps, boolean force) {
        if (closed) return;
        if (pending++ == 0) {
            main.postDelayed(watchdog, 780);
        }
        drawing = true;
        // Only count time waiting on the worker, not expensive UI layout.
        long queued = confirmed && !force ? SystemClock.uptimeMillis() : -1;
        worker.post(() -> draw(picture, started, fps, force, queued));
    }

    private void complete(Timing stamp, String data, byte[] raw, boolean key) {
        if (closed) return;
        long now = SystemClock.uptimeMillis();
        main.removeCallbacks(watchdog);
        if (--pending > 0) {
            main.postDelayed(watchdog, 780);
        }
        int age = (int)Math.max(0, Math.min(5000, now - stamp.started));
        load.observe(now, age, stamp.fps);
        if (data != null || raw != null) {
            if (!confirmed) { path.started(); confirmed = true; }
            listener.frame(data, raw, key, width, height, stamp.fps, age);
        }
    }

    void close() {
        if (closed) return;
        closed = true;
        if (confirmed) path.stopped();
        main.removeCallbacks(watchdog);
        worker.post(() -> {
            release();
            thread.quitSafely();
        });
    }

    private void fail() {
        if (closed) return;
        close();
        listener.failed();
    }

    // Codec thread only.
    private MediaCodec codec;
    private Surface surface;
    private int configuredRate, bitrate, maximumBitrate, oversize;
    private boolean waitKey = true;
    private boolean dynamic = true, forceSync = true;
    private final Units units = new Units();
    private final ArrayDeque<Timing> submitted = new ArrayDeque<>();
    private final class Timing {
        final long started;
        final int fps;
        Timing(long t, int f) { started = t; fps = f; }
    }

    // A local Binder consumer can accept raw bytes of every size.
    private volatile boolean rawOnly;
    void direct(){rawOnly=true;}
    private volatile int cut;
    void bandwidth(int value) {
        if (value >= 0 && value <= 3) cut = value;
    }
    // Dynamic bitrate changes preserve the codec session, the AVC
    // reference chain and small text. Keep the vendor limit authoritative.
    static int adapted(int normal, int cut) {
        if (cut < 1 || cut > 3) return normal;
        int percent = cut == 1 ? 78 : cut == 2 ? 59 : 43;
        return Math.min(normal, Math.max(1400000, normal / 100 * percent));
    }
    static int targetBitrate(int fps, int width, int height, int maximumBitrate) {
        int target = Math.max(2200000, Math.min(12000000, 400000 + fps * 96000));
        // Extra text and thumbnail detail on large tablet panels. Preserve
        // the lower rungs for congested connections and the 12 Mbps cap.
        if (Math.max(width, height) > 1664 && fps >= 60)
            target += 950000;
        if (fps >= 60)
            target = Math.max(target, width * height * fps / 16);
        return Math.min(Math.min(12000000, target), maximumBitrate);
    }

    // A pending Picture has no codec references yet. If the worker was
    // blocked for several refreshes, capture fresh content instead of
    // spending GPU time and upload bandwidth on old input. Never discard
    // encoded P-frames, a first picture or a requested sync this way.
    private final Backlog backlog = new Backlog();
    static final class Backlog {
        private boolean replacing;
        boolean skip(long delay, int fps) {
            // A continuously busy worker must still make progress. Never
            // drop the replacement as well. Negative means indispensable.
            replacing = !replacing && delay > Math.max(32, Math.min(60, 2000 / fps));
            return replacing;
        }
    }

    // Use Android's animation timestamp, ahead of layout and the call
    // overlay, to pace submitted frames. A late draw must not create a
    // backlog of overdue slots. Keep fractional cadence (90 on 120 Hz).
    static final class Cadence {
        private long due, period;
        void reset() { due = period = 0; }
        void defer(long time) { due = time; period = 0; }
        boolean ready(long time) { return time + 700000L >= due; }
        void advance(long time, int fps) {
            long step = 1000000000L / fps;
            if (period != step || time - due >= step || time + 700000L < due)
                due = time;
            period = step;
            due = Math.max(due + step, time + step / 3);
        }
    }

    // A single cold IDR or UI pause should not lock scrolling to 30 Hz.
    // React to repeated late frames, or immediately to a very stale frame.
    static final class Load {
        private long late = -1000, until;
        private int cap = 120;
        void observe(long now, int age, int fps) {
            if (age <= 80) return;
            if (age > 180 || now - late < 350) {
                if (now >= until || fps <= cap) {
                    cap = fps > 90 ? 90 : fps > 60 ? 60 : fps > 45 ? 45 : fps > 30 ? 30 : 24;
                    until = now + 2400;
                }
                late = -1000;
            } else late = now;
        }
        int ceiling(long now) { return now < until ? cap : 120; }
    }

    // 16x16 AVC macroblocks. Estimate aggregate throughput by expressing
    // both streams at the larger size or at the faster cadence. An UHD120
    // engine can have the bandwidth for FHD120 + FHD30 without exposing
    // FHD150 as an individual supported frame rate.
    static final int UNKNOWN = 0, OUTSIDE = 1, SOLO = 2, DUAL = 3;
    private static int blocks(int w, int h) { return ((w+15)/16) * ((h+15)/16); }
    static int combinedFps(int w, int h, int fps) { return combinedFps(w,h,fps,30); }
    static int combinedFps(int w, int h, int fps, int cameraRate) {
        int bt = blocks(w, h), call = blocks(1920, 1080), size = Math.max(bt, call);
        return (bt * fps + call * cameraRate + size - 1) / size;
    }

    static int combinedHeight(int w, int h, int fps) { return combinedHeight(w,h,fps,30); }
    static int combinedHeight(int w, int h, int fps, int cameraRate) {
        int work = blocks(w, h) * fps + blocks(1920, 1080) * cameraRate;
        int row = (1920 / 16) * Math.max(fps,cameraRate);
        return ((work + row - 1) / row) * 16;
    }

    private static int coverage(List<PerformancePoint> points, int w, int h, int fps, int cameraRate) {
        if (points == null || points.isEmpty()) return UNKNOWN;
        try {
            PerformancePoint screen = new PerformancePoint(w, h, fps);
            PerformancePoint cameraPoint = new PerformancePoint(1920, 1080, cameraRate);
            boolean larger = blocks(w, h) >= blocks(1920, 1080);
            PerformancePoint both = new PerformancePoint(larger ? w : 1920,
                    larger ? h : 1080, combinedFps(w, h, fps, cameraRate));
            PerformancePoint wider = new PerformancePoint(1920, combinedHeight(w, h, fps, cameraRate), Math.max(fps,cameraRate));
            int result = OUTSIDE;
            for (PerformancePoint p : points) {
                if (!p.covers(screen)) continue;
                if (p.covers(cameraPoint) && (p.covers(both) || p.covers(wider))) return DUAL;
                result = SOLO;
            }
            return result;
        } catch (RuntimeException invalidVendorTable) { return UNKNOWN; }
    }

    // Instances and performance points are hints, not a live count of free
    // engines. Never reject a hardware codec merely for missing metadata.
    static int rank(int fit, int instances, int fps, boolean calling) {
        int score = fit == OUTSIDE ? 5 : fit == UNKNOWN ? 1 : calling && fit == SOLO ? 2 : 0;
        if (instances == 1) score += calling ? 9 : 2;
        if (fps < 60) score += 3;
        return score;
    }

    // At equal hardware capability, keep at least 60 fps and favor
    // detail over tiny 120 Hz modes. An equal resolution still wins at
    // the faster cadence. 1664x1184@90 beats 1808x1280@60 on a 3K tablet.
    static int quality(int w, int h, int fps) {
        return w * h * (60 + fps);
    }

    private static final class Mode {
        final MediaCodecInfo info;
        final MediaCodecInfo.CodecCapabilities caps;
        final int w, h, fps, priority, withCamera, withFastCamera, score;
        Mode(MediaCodecInfo info, MediaCodecInfo.CodecCapabilities caps, List<PerformancePoint> points,
             int w, int h, int fps, int instances, boolean calling, boolean fast) {
            this.info = info; this.caps = caps;
            this.w = w; this.h = h; this.fps = fps;
            int normal = coverage(points,w,h,fps,30);
            int high = coverage(points,w,h,fps,60);
            int fit = fast ? high : normal;
            priority = rank(fit, instances, fps, calling);
            // If the camera opens later, adjust submissions without draining
            // the current reference chain. Below 60 Hz require real pressure.
            withCamera = concurrent(points, normal, 30);
            withFastCamera = concurrent(points, high, 60);
            score = quality(w, h, calling ? (fast ? withFastCamera : withCamera) : fps);
        }
        private int concurrent(List<PerformancePoint> points, int fit, int cameraRate) {
            if (fps <= 60 || fit == DUAL) return fps;
            // Missing performance metadata is common. Under a 60 fps call
            // avoid speculative 120 Hz work on a shared hardware engine.
            if (fit == UNKNOWN && cameraRate == 30) return fps;
            return fps > 90 && coverage(points,w,h,90,cameraRate) == DUAL ? 90 : 60;
        }
    }

    private void open() {
        try {
            MediaCodecInfo[] list = new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos();
            ArrayList<Mode> modes = new ArrayList<>();
            boolean calling = camera, fast = calling && cameraFps >= 60;
            for (MediaCodecInfo info : list) {
                if (closed) return;
                if (!info.isEncoder() || !info.isHardwareAccelerated() || info.isAlias()) continue;
                try {
                    MediaCodecInfo.CodecCapabilities caps = info.getCapabilitiesForType(MIME);
                    boolean drawable = false;
                    for (int color : caps.colorFormats)
                        if (color == MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface) drawable = true;
                    if (!drawable) continue;
                    MediaCodecInfo.VideoCapabilities video = caps.getVideoCapabilities();
                    List<PerformancePoint> points = null;
                    int instances = 0;
                    try { points = video.getSupportedPerformancePoints(); }
                    catch (RuntimeException ignored) {}
                    try { instances = caps.getMaxSupportedInstances(); }
                    catch (RuntimeException ignored) {}
                    for (int fps : new int[]{120, 90, 60, 30}) {
                        if (fps > displayRate) continue;
                        for (int bound : new int[]{1920, 1664, 1280, 960}) {
                            if (bound == 960 ? fps > 60 : fps < 60) continue;
                            float scale = Math.min(1f, Math.min((float)bound / Math.max(sourceWidth, sourceHeight),
                                    (bound == 1920 ? 1280f : 1200f) / Math.min(sourceWidth, sourceHeight)));
                            int w = Math.max(64, Math.round(sourceWidth * scale / 16f) * 16);
                            int h = Math.max(64, Math.round(sourceHeight * scale / 16f) * 16);
                            if (video.areSizeAndRateSupported(w, h, fps))
                                modes.add(new Mode(info, caps, points, w, h, fps, instances, calling, fast));
                        }
                    }
                } catch (RuntimeException unavailable) {
                    // Not AVC, or this entry's video capabilities are malformed.
                }
            }
            modes.sort((a,b) -> a.priority != b.priority ? a.priority - b.priority :
                    a.score != b.score ? b.score - a.score : b.fps - a.fps);
            for (Mode mode : modes) {
                for (int attempt = 0; attempt < 2; attempt++) {
                    if (closed) return;
                    try {
                        configure(mode, attempt == 0);
                        String label = codec.getName() + " · " + mode.w + "×" + mode.h;
                        main.post(() -> {
                            if (closed) return;
                            main.removeCallbacks(watchdog);
                            width = mode.w; height = mode.h;
                            capacity = mode.fps;
                            concurrentRate = mode.withCamera;
                            concurrentFast = mode.withFastCamera;
                            path = new Path(label);
                            listener.ready();
                        });
                        return;
                    } catch (Exception rejected) {
                        release();
                        if (rejected instanceof MediaCodec.CodecException &&
                            ((MediaCodec.CodecException)rejected).getErrorCode()
                                == MediaCodec.CodecException.ERROR_INSUFFICIENT_RESOURCE) break;
                    }
                }
            }
        } catch (RuntimeException | LinkageError | OutOfMemoryError unsupported) {
            // Fall through to JPEG, never a software AVC codec.
        }
        main.post(this::fail);
    }

    private void configure(Mode mode, boolean tuned) throws Exception {
        MediaFormat f = MediaFormat.createVideoFormat(MIME, mode.w, mode.h);
        f.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        f.setInteger(MediaFormat.KEY_FRAME_RATE, mode.fps);
        f.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);
        maximumBitrate = mode.caps.getVideoCapabilities().getBitrateRange().getUpper();
        bitrate = adapted(targetBitrate(Math.min(mode.fps, initialRate), mode.w, mode.h, maximumBitrate), cut);
        f.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
        // Some vendor components reject just one optional low-delay key.
        // Retry with standard AVC defaults on the same hardware first.
        if (tuned) {
            f.setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline);
            f.setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0);
            f.setInteger(MediaFormat.KEY_PRIORITY, 0);
            f.setInteger(MediaFormat.KEY_LATENCY, 0);
            int cbr = MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR;
            if (mode.caps.getEncoderCapabilities().isBitrateModeSupported(cbr))
                f.setInteger(MediaFormat.KEY_BITRATE_MODE, cbr);
        }
        codec = MediaCodec.createByCodecName(mode.info.getName());
        codec.setCallback(callback, worker);
        codec.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        surface = codec.createInputSurface();
        codec.start();
        configuredRate = mode.fps;
    }

    private void release() {
        MediaCodec previous = codec;
        codec = null;
        if (previous != null) {
            try { previous.stop(); } catch (RuntimeException ignored) {}
            try { previous.release(); } catch (RuntimeException ignored) {}
        }
        if (surface != null) {
            try { surface.release(); } catch (RuntimeException ignored) {}
            surface = null;
        }
    }

    private void requestSync() {
        if (!forceSync) return;
        Bundle sync = new Bundle();
        sync.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
        try { codec.setParameters(sync); }
        catch (IllegalArgumentException unsupported) { forceSync = false; }
    }

    private void draw(Picture picture, long started, int fps, boolean force, long queued) {
        try {
            if (closed) return;
            long delay = queued < 0 || waitKey ? -1 : SystemClock.uptimeMillis() - queued;
            if (backlog.skip(delay, fps)) {
                main.post(() -> {
                    if (closed) return;
                    complete(new Timing(started, fps), null, null, false);
                    listener.redraw(started);
                });
                return;
            }
            int next = adapted(targetBitrate(Math.min(configuredRate, fps), width, height, maximumBitrate), cut);
            if (dynamic && next != bitrate) {
                Bundle change = new Bundle();
                change.putInt(MediaCodec.PARAMETER_KEY_VIDEO_BITRATE, next);
                try { codec.setParameters(change); bitrate = next; }
                catch (IllegalArgumentException unsupported) { dynamic = false; }
            }
            if (force) requestSync();
            Canvas canvas = surface.lockHardwareCanvas();
            try {
                canvas.drawPicture(picture);
            } finally {
                surface.unlockCanvasAndPost(canvas);
            }
            if(listener instanceof FrameClock)((FrameClock)listener).submitted(started);
            submitted.addLast(new Timing(started, fps));
        } catch (RuntimeException | LinkageError | OutOfMemoryError failure) {
            main.post(this::fail);
        } finally {
            drawing = false;
        }
    }

    private final MediaCodec.Callback callback = new MediaCodec.Callback() {
        @Override public void onInputBufferAvailable(MediaCodec owner, int index) {}
        @Override public void onError(MediaCodec owner, MediaCodec.CodecException e) {
            if (owner == codec) main.post(BtEncoder.this::fail);
        }
        @Override public void onOutputFormatChanged(MediaCodec owner, MediaFormat format) {
            if (closed || owner != codec) return;
            try {
                units.config(format.getByteBuffer("csd-0"));
                units.config(format.getByteBuffer("csd-1"));
            } catch (RuntimeException | OutOfMemoryError invalid) {
                main.post(BtEncoder.this::fail);
            }
        }
        @Override public void onOutputBufferAvailable(MediaCodec owner, int index, MediaCodec.BufferInfo info) {
            if (closed || owner != codec) return;
            try {
                byte[] data = null;
                try {
                    if (info.size == 0) return;
                    if (info.size > 4 * LIMIT || (info.flags & MediaCodec.BUFFER_FLAG_PARTIAL_FRAME) != 0)
                        throw new IllegalArgumentException();
                    ByteBuffer b = owner.getOutputBuffer(index);
                    b.limit(info.offset + info.size);
                    b.position(info.offset);
                    data = new byte[info.size];
                    b.get(data);
                } finally {
                    owner.releaseOutputBuffer(index, false);
                }
                byte[] frame = units.packet(data);
                if (frame == null) return;
                boolean key = units.key;
                Timing stamp = submitted.removeFirst();
                if(listener instanceof FrameClock)((FrameClock)listener).encoded(stamp.started);
                if (frame.length > LIMIT) {
                    if (++oversize >= 3) throw new IllegalStateException();
                    maximumBitrate = Math.max(1800000, bitrate * 2 / 3);
                    waitKey = true;
                    requestSync();
                } else if (key) {
                    waitKey = false;
                    oversize = 0;
                }
                // The callback owns this byte array, not a MediaCodec buffer.
                byte[] raw = !waitKey && (rawOnly || useBinary(binary, frame.length)) ? frame : null;
                String text = waitKey || raw != null ? null : Base64.encodeToString(frame, Base64.NO_WRAP);
                main.post(() -> {
                    if(!closed&&listener instanceof FrameClock)((FrameClock)listener).posted(stamp.started);
                    complete(stamp, text, raw, key);
                });
            } catch (RuntimeException | OutOfMemoryError invalid) {
                main.post(BtEncoder.this::fail);
            }
        }
    };

    // Normalize codec-specific output to Annex B. A new receiver can start
    // at any IDR, including one sent after a dropped reference or rotation.
    static final class Units {
        private byte[] sps, pps;
        boolean key;

        void config(ByteBuffer src) {
            if (src == null) return;
            ByteBuffer b = src.duplicate();
            if (b.remaining() > 65536) throw new IllegalArgumentException();
            byte[] data = new byte[b.remaining()];
            b.get(data);
            if (data.length > 0) packet(data);
        }

        private static int marker(byte[] data, int p) {
            if (p + 3 > data.length || data[p] != 0 || data[p+1] != 0) return 0;
            if (data[p+2] == 1) return 3;
            return data[p+2] == 0 && p + 4 <= data.length && data[p+3] == 1 ? 4 : 0;
        }

        byte[] packet(byte[] data) {
            key = false;
            boolean vcl = false;
            int prefix = marker(data, 0);
            // The common Android P-frame already has exactly the desired
            // format. Avoid scanning and recopying it up to 120 times/sec.
            if (prefix != 0 && data.length > prefix && (data[prefix] & 31) == 1) return data;
            ByteArrayOutputStream body = new ByteArrayOutputStream(data.length + 32);
            boolean annex = prefix > 0;
            for (int pos = 0; pos < data.length;) {
                int start, end;
                if (annex) {
                    start = pos + marker(data, pos);
                    end = start + 1;
                    while (end < data.length && marker(data, end) == 0) end++;
                } else {
                    if (data.length - pos < 4) throw new IllegalArgumentException();
                    int len = ByteBuffer.wrap(data, pos, 4).getInt();
                    start = pos + 4;
                    if (len <= 0 || len > data.length - start) throw new IllegalArgumentException();
                    end = start + len;
                }
                if (end > data.length || start >= end) throw new IllegalArgumentException();
                int type = data[start] & 31;
                if (type == 7 || type == 8) {
                    if (end - start > 65536) throw new IllegalArgumentException();
                    byte[] part = new byte[4 + end - start];
                    part[3] = 1;
                    System.arraycopy(data, start, part, 4, end - start);
                    if (type == 7) sps = part;
                    else pps = part;
                } else if (type != 9 && type != 12) {
                    // Each WebSocket message already delimits an access unit.
                    if (type == 5) key = true;
                    if (type == 5 || type == 1) vcl = true;
                    body.write(0); body.write(0); body.write(0); body.write(1);
                    body.write(data, start, end - start);
                }
                pos = end;
            }
            if (!vcl) return null;
            if (!key) return body.toByteArray();
            if (sps == null || pps == null) throw new IllegalArgumentException();
            byte[] payload = body.toByteArray();
            byte[] result = new byte[sps.length + pps.length + payload.length];
            System.arraycopy(sps, 0, result, 0, sps.length);
            System.arraycopy(pps, 0, result, sps.length, pps.length);
            System.arraycopy(payload, 0, result, sps.length + pps.length, payload.length);
            return result;
        }
    }
}
