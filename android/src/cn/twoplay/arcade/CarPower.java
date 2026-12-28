package cn.twoplay.arcade;

import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Display;
import android.view.FrameMetrics;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;

/** Temporary cadence hint for the car React Native window on Android 15+.
 * No polling or synthetic redraws. Only reacts to real, sustained expensive work.
 * System, thermal and user display decisions take precedence. */
final class CarPower implements Window.OnFrameMetricsAvailableListener {
    private final Window window;
    private final View decor;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Budget budget = new Budget();
    private boolean attached, limited;
    private float previous;
    private long busyAt;
    private final Runnable idle = new Runnable() {
        @Override public void run() {
            if (!attached || !limited) return;
            long wait = busyAt + 3000 - SystemClock.uptimeMillis();
            if (wait > 0) main.postDelayed(this, wait);
            else release();
        }
    };

    CarPower(Window w) {
        window = w;
        decor = w.getDecorView();
    }

    void start() {
        if (attached) return;
        try {
            window.addOnFrameMetricsAvailableListener(this, main);
            attached = true;
        } catch (RuntimeException | LinkageError ignored) { /* platform cadence */ }
    }

    void stop() {
        if (!attached) return;
        attached = false;
        try { window.removeOnFrameMetricsAvailableListener(this); }
        catch (RuntimeException | LinkageError ignored) {}
        release();
    }

    private boolean canStepDown() {
        Display panel = decor.getDisplay();
        if (panel == null || panel.getRefreshRate() <= 90f || !decor.hasWindowFocus()) return false;
        Display.Mode mode = panel.getMode();
        for (Display.Mode m : panel.getSupportedModes()) {
            if (m.getPhysicalWidth() == mode.getPhysicalWidth()
                    && m.getPhysicalHeight() == mode.getPhysicalHeight()
                    && Math.abs(m.getRefreshRate() - 60f) < 1f) return true;
        }
        return false;
    }

    private void release() {
        main.removeCallbacks(idle);
        budget.reset(SystemClock.uptimeMillis());
        if (!limited) return;
        limited = false;
        try {
            if (decor.getRequestedFrameRate() == 60f) decor.setRequestedFrameRate(previous);
        } catch (RuntimeException | LinkageError ignored) {}
        try {
            WindowManager.LayoutParams p = window.getAttributes();
            if (p.preferredRefreshRate == 60f) {
                p.preferredRefreshRate = 0;
                window.setAttributes(p);
            }
        } catch (RuntimeException | LinkageError ignored) {}
    }

    @Override public void onFrameMetricsAvailable(Window w, FrameMetrics frame, int dropped) {
        if (!attached || w != window || frame == null
                || frame.getMetric(FrameMetrics.FIRST_DRAW_FRAME) != 0) return;
        long total = frame.getMetric(FrameMetrics.TOTAL_DURATION);
        if (total <= 0) return;
        // A busy main queue alone (e.g. startup I/O) is not a rendering overload.
        long cpu = frame.getMetric(FrameMetrics.ANIMATION_DURATION)
                + frame.getMetric(FrameMetrics.LAYOUT_MEASURE_DURATION)
                + frame.getMetric(FrameMetrics.DRAW_DURATION)
                + frame.getMetric(FrameMetrics.COMMAND_ISSUE_DURATION);
        long work = Math.max(cpu, frame.getMetric(FrameMetrics.GPU_DURATION));
        long now = SystemClock.uptimeMillis();
        busyAt = now;
        int change = budget.sample(now, frame.getMetric(FrameMetrics.INTENDED_VSYNC_TIMESTAMP),
                total, work, limited);
        if (change < 0) release();
        if (change <= 0) return;
        try {
            WindowManager.LayoutParams p = window.getAttributes();
            if (p.preferredDisplayModeId != 0 || p.preferredRefreshRate != 0 || !canStepDown()) return;
            previous = decor.getRequestedFrameRate();
            if (!Float.isNaN(previous) && previous != View.REQUESTED_FRAME_RATE_CATEGORY_HIGH) return;
            limited = true;
            decor.setRequestedFrameRate(60f);
            p.preferredRefreshRate = 60f;
            window.setAttributes(p);
            main.postDelayed(idle, 3000);
        } catch (RuntimeException | LinkageError ignored) { stop(); }
    }

    static final class Budget {
        private long last, changed, first;
        private int count, heavy, smooth;
        void reset(long now) {
            changed = now;
            last = 0;
            count = heavy = smooth = 0;
        }
        int sample(long now, long vsync, long duration, long work, boolean limited) {
            if (vsync <= last || vsync <= 0) return 0;
            if (vsync - last > 160000000L) count = heavy = smooth = 0;
            last = vsync;
            if (limited) {
                smooth = duration < 17000000L && work < 7500000L ? smooth + 1 : 0;
                return now - changed >= 3000 && smooth >= 24 ? -1 : 0;
            }
            if (now - changed < 6000 && changed != 0) return 0;
            if (count == 0) first = vsync;
            if (duration > 26000000L && work > 9000000L) heavy++;
            if (++count < 12) return 0;
            boolean loaded = heavy >= 7 && vsync - first <= 900000000L;
            count = heavy = 0;
            if (!loaded) return 0;
            changed = now;
            return 1;
        }
    }
}
