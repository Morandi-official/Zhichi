package cn.twoplay.arcade;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;

/** Window policy for BT, XT and Hongguo. Never change a device-wide setting. */
@SuppressWarnings("deprecation")
final class BtWindow {
    private BtWindow() {}

    static void orient(Activity a) {
        if (a.isFinishing() || a.isDestroyed()) return;
        int current = a.getRequestedOrientation();
        // BT 0.9.45 calls setRequestedOrientation *after* super.onCreate.
        // Recheck after its onCreate and before the first window is displayed.
        // Also cover package managers that resolved manifest values at install.
        if (current != ActivityInfo.SCREEN_ORIENTATION_USER)
            a.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_USER);
    }

    static void immersive(Activity a) {
        Window w=a.getWindow();
        if (w==null || a.isFinishing() || a.isDestroyed()) return;
        if (Build.VERSION.SDK_INT>=28) {
            WindowManager.LayoutParams p=w.getAttributes();
            int mode=Build.VERSION.SDK_INT>=30
                    ?WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    :WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            if (p.layoutInDisplayCutoutMode!=mode) {
                p.layoutInDisplayCutoutMode=mode;
                w.setAttributes(p);
            }
        }
        if (Build.VERSION.SDK_INT>=30) {
            w.setDecorFitsSystemWindows(false);
            WindowInsetsController bars=w.getInsetsController();
            if (bars!=null) {
                bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                // Keep the IME usable for search and sign-in.
                bars.hide(WindowInsets.Type.statusBars()|WindowInsets.Type.navigationBars());
            }
        } else {
            View root=w.getDecorView();
            root.setSystemUiVisibility(root.getSystemUiVisibility()
                    |View.SYSTEM_UI_FLAG_LAYOUT_STABLE|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    |View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_FULLSCREEN
                    |View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }
}
