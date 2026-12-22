package cn.twoplay.arcade;

import android.graphics.Canvas;
import android.graphics.Picture;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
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

/**
 * Android 10+ hardware AVC for one resumed, consented browser view.
 * No display projection, screenshots or CPU readback. The caller supplies
 * only drawing commands already filtered on the UI thread. Keep both GPU
 * submission and codec calls off that thread, including shutdown.
 */
final class BtEncoder {
    interface Listener {
        void ready();
        void frame(String base64, boolean key, int w, int h, int fps, int age);
        void failed();
    }

    private static final String MIME = "video/avc";
    private static final int LIMIT = 270 * 1024;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final HandlerThread thread = new HandlerThread("BT-AVC");
    private final Handler worker;
    private final Listener listener;
    final int sourceWidth, sourceHeight;
    private final int initialRate, displayRate;
    private volatile boolean closed, drawing;
    // Published once through the handler on ready().
    int width, height, capacity;
    private int pending;
    private int localCeiling = 120;
    private long overloadedUntil;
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
    boolean available() {
        return !closed && capacity > 0 && !drawing && pending < 4;
    }

    int rate(int target) {
        return Math.min(Math.min(capacity, target),
                SystemClock.uptimeMillis() < overloadedUntil ? localCeiling : 120);
    }

    void submit(Picture picture, long started, int fps, boolean force) {
        if (closed) return;
        if (pending++ == 0) {
            main.postDelayed(watchdog, 780);
        }
        drawing = true;
        worker.post(() -> draw(picture, started, fps, force));
    }

    private void complete(Timing stamp, String data, boolean key) {
        if (closed) return;
        long now = SystemClock.uptimeMillis();
        main.removeCallbacks(watchdog);
        if (--pending > 0) {
            main.postDelayed(watchdog, 780);
        }
        int age = (int)Math.max(0, Math.min(5000, now - stamp.started));
        if (age > 80) {
            localCeiling = Math.max(24, stamp.fps > 60 ? 60 : 30);
            overloadedUntil = now + 2400;
        }
        if (data != null) listener.frame(data, key, width, height, stamp.fps, age);
    }

    void close() {
        if (closed) return;
        closed = true;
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
    private final Units units = new Units();
    private final ArrayDeque<Timing> submitted = new ArrayDeque<>();
    private final class Timing {
        final long started;
        final int fps;
        Timing(long t, int f) { started = t; fps = f; }
    }

    private int targetBitrate(int fps) {
        int target = Math.max(2200000, Math.min(12000000, 400000 + fps * 96000));
        // Static tablet text benefits from a little extra detail. Do
        // not raise the peak rate allocated for concurrent calls.
        if (Math.max(width, height) > 1664 && fps >= 60)
            target = Math.min(12000000, target + 950000);
        return Math.min(target, maximumBitrate);
    }

    // Reserve the highest *supported* input cadence. Changes in the frame
    // budget subsequently only change submissions and bitrate, not the GOP.
    private void open() {
        try {
            MediaCodecInfo[] list = new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos();
            // Prefer 120 Hz at 1280 over 60 Hz at 1664 on a fast panel.
            // Avoid reserving 120 Hz resources for 60 Hz-only hosts.
            int[][] modes = {{120,1920}, {120,1664}, {120,1280}, {90,1920}, {90,1664}, {90,1280},
                             {60,1920}, {60,1664}, {60,1280}, {60,960}, {30,960}};
            for (int[] choice : modes) {
                int fps = choice[0], bound = choice[1];
                if (fps > displayRate) continue;
                float scale = Math.min(1f, Math.min((float)bound / Math.max(sourceWidth, sourceHeight),
                        (bound == 1920 ? 1280f : 1200f) / Math.min(sourceWidth, sourceHeight)));
                int w = Math.max(64, Math.round(sourceWidth * scale / 16f) * 16);
                int h = Math.max(64, Math.round(sourceHeight * scale / 16f) * 16);
                for (MediaCodecInfo info : list) {
                    if (closed) return;
                    if (!info.isEncoder() || !info.isHardwareAccelerated() || info.isAlias()) continue;
                    MediaCodecInfo.CodecCapabilities caps;
                    try { caps = info.getCapabilitiesForType(MIME); }
                    catch (IllegalArgumentException otherCodec) { continue; }
                    boolean drawable = false;
                    for (int color : caps.colorFormats)
                        if (color == MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface) drawable = true;
                    if (!drawable) continue;
                    MediaCodecInfo.VideoCapabilities video = caps.getVideoCapabilities();
                    maximumBitrate = video.getBitrateRange().getUpper();
                    if (!video.areSizeAndRateSupported(w, h, fps)) continue;
                    try {
                        configure(info, caps, w, h, fps);
                        main.post(() -> {
                            if (closed) return;
                            main.removeCallbacks(watchdog);
                            width = w;
                            height = h;
                            capacity = fps;
                            listener.ready();
                        });
                        return;
                    } catch (Exception rejected) {
                        release();
                    }
                }
            }
        } catch (RuntimeException | LinkageError | OutOfMemoryError unsupported) {
            // Fall through to JPEG, never a software AVC codec.
        }
        main.post(this::fail);
    }

    private void configure(MediaCodecInfo info, MediaCodecInfo.CodecCapabilities caps,
                           int w, int h, int fps) throws Exception {
        MediaFormat f = MediaFormat.createVideoFormat(MIME, w, h);
        f.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        f.setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline);
        f.setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0);
        f.setInteger(MediaFormat.KEY_FRAME_RATE, fps);
        f.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);
        f.setInteger(MediaFormat.KEY_PRIORITY, 0);
        f.setInteger(MediaFormat.KEY_LATENCY, 0);
        bitrate = targetBitrate(Math.min(fps, initialRate));
        f.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
        int cbr = MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR;
        if (caps.getEncoderCapabilities().isBitrateModeSupported(cbr))
            f.setInteger(MediaFormat.KEY_BITRATE_MODE, cbr);
        codec = MediaCodec.createByCodecName(info.getName());
        codec.setCallback(callback, worker);
        codec.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        surface = codec.createInputSurface();
        codec.start();
        configuredRate = fps;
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

    private void draw(Picture picture, long started, int fps, boolean force) {
        try {
            if (closed) return;
            int next = targetBitrate(Math.min(configuredRate, fps));
            if (next != bitrate || force) {
                Bundle change = new Bundle();
                if (next != bitrate) change.putInt(MediaCodec.PARAMETER_KEY_VIDEO_BITRATE, next);
                if (force) change.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
                codec.setParameters(change);
                bitrate = next;
            }
            Canvas canvas = surface.lockHardwareCanvas();
            try {
                canvas.drawPicture(picture);
            } finally {
                surface.unlockCanvasAndPost(canvas);
            }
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
                if (frame.length > LIMIT) {
                    if (++oversize >= 3) throw new IllegalStateException();
                    maximumBitrate = Math.max(1800000, bitrate * 2 / 3);
                    waitKey = true;
                    Bundle sync = new Bundle();
                    sync.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
                    owner.setParameters(sync);
                } else if (key) {
                    waitKey = false;
                    oversize = 0;
                }
                String text = waitKey ? null : Base64.encodeToString(frame, Base64.NO_WRAP);
                main.post(() -> complete(stamp, text, key));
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
