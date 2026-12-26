package cn.twoplay.arcade;

import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.os.Build;

import java.lang.ref.WeakReference;
import java.lang.reflect.Field;
import java.util.HashMap;
import java.util.Map;

/**
 * Optional, paired-only Media3 measurements. The session calls this on the
 * player's UI thread after the usual public-media and ad checks. No media
 * identity, filenames, renderer objects or codec labels leave the adapter.
 */
final class BtPlayback {
    private static final String VOD = "com.chinasoul.bt.NativePlayerActivity";
    private static final String LIVE = "com.chinasoul.bt.LivePlayerActivity";
    private static volatile Map<String,Integer> decoders;
    private static boolean checking;

    // Never query the system codec registry while drawing the player.
    private static synchronized void inspectCodecs() {
        if (checking || Build.VERSION.SDK_INT < 29) return;
        checking = true;
        Thread worker = new Thread(() -> {
            Map<String,Integer> result = new HashMap<>();
            try {
                for (MediaCodecInfo c : new MediaCodecList(MediaCodecList.ALL_CODECS).getCodecInfos()) {
                    if (c.isEncoder()) continue;
                    boolean hw = c.isHardwareAccelerated(), sw = c.isSoftwareOnly();
                    if (hw != sw) result.put(c.getName(), hw ? 2 : 3);
                }
            } catch (RuntimeException | LinkageError unavailable) { /* Unknown is valid. */ }
            decoders = result;
        }, "BT-DecoderInfo");
        worker.setDaemon(true);
        worker.start();
    }

    // Resolve fields once. None of these is required for playback.
    private static final class Fields {
        final Class<?> activity;
        final Field player, format, counters, width, height, rate, rendered, skipped, dropped, decoder;
        Fields(Class<?> type) throws ReflectiveOperationException {
            activity = type;
            boolean live = LIVE.equals(type.getName());
            if (!live && !VOD.equals(type.getName())) throw new NoSuchFieldException();
            player = type.getField(live ? "l" : "k");
            if (!"a.gl".equals(player.getType().getName())) throw new NoSuchFieldException();
            format = player.getType().getField("d0");
            counters = player.getType().getField("n0");
            if (!"a.uo".equals(format.getType().getName()) ||
                    !"a.af".equals(counters.getType().getName())) throw new NoSuchFieldException();
            width = format.getType().getField("w");
            height = format.getType().getField("x");
            rate = format.getType().getField("B");
            rendered = counters.getType().getField("e");
            skipped = counters.getType().getField("f");
            dropped = counters.getType().getField("g");
            Field name = null;
            if (!live) try { name = type.getField("I4"); }
            catch (NoSuchFieldException unavailable) { /* no hardware evidence */ }
            decoder = name;
        }
        int hardware(Object owner) throws IllegalAccessException {
            if (decoder == null) return 0;
            Object name = decoder.get(owner);
            if (!(name instanceof String)) return 0;
            Map<String,Integer> available = decoders;
            if (available == null) { inspectCodecs(); return 0; }
            return available.getOrDefault(name, 0);
        }
    }

    private Fields fields;
    private WeakReference<Object> previous, previousFormat;
    private long at;
    private int frames, skips, drops;
    private boolean unsupported;

    void clear() {
        at = 0;
        previous = previousFormat = null;
    }

    // Small numeric array sent as a separate local callback argument. Do
    // not add these values to media JSON, which is synchronized to the peer.
    String read(Object owner, long now, boolean playing) {
        if (!playing || owner == null || unsupported) { clear(); return null; }
        if (at != 0 && now - at < 400) return null;
        try {
            if (fields == null || fields.activity != owner.getClass()) fields = new Fields(owner.getClass());
            Fields f = fields;
            Object player = f.player.get(owner);
            Object buffer = player == null ? null : f.counters.get(player);
            Object format = player == null ? null : f.format.get(player);
            if (buffer == null || format == null) { clear(); return null; }
            int w = f.width.getInt(format), h = f.height.getInt(format);
            float hz = f.rate.getFloat(format);
            int source = hz > 0 && hz <= 480 ? Math.round(hz * 10) : 0;
            if (w < 1 || h < 1 || w > 8192 || h > 8192) { clear(); return null; }
            int render = f.rendered.getInt(buffer), skip = f.skipped.getInt(buffer), drop = f.dropped.getInt(buffer);
            int dr = render - frames, ds = skip - skips, dd = drop - drops;
            long span = now - at;
            boolean same = previous != null && previous.get() == buffer && previousFormat.get() == format;
            if (!same) {
                previous = new WeakReference<>(buffer);
                previousFormat = new WeakReference<>(format);
            }
            at = now; frames = render; skips = skip; drops = drop;
            int hw = f.hardware(owner);
            if (!same || span > 1200 || dr < 0 || dr > 600 || ds < 0 || dd < 0 || ds > 65535 || dd > 65535)
                return null;
            return "["+w+","+h+","+source+","+hw+","+span+","+dr+","+ds+","+dd+"]";
        } catch (ReflectiveOperationException | RuntimeException | LinkageError incompatible) {
            unsupported = true;
            clear();
            return null;
        }
    }
}
