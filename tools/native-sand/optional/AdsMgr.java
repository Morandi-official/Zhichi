package com.unity3d.player;

import android.app.Activity;
import android.view.HapticFeedbackConstants;

/**
 * Small JNI surface for PlatformAndroid in the offline game.
 * Keep the Unity request/response pairs intact for cancel/unavailable paths.
 * Local requests use the offline coin checkout before any gameplay action.
 */
public final class AdsMgr {
    private AdsMgr() {}

    // Existing gameplay calls these even on a scene with no ad surfaces.
    public static void InitSdk(String ignored) {}
    public static void TrackEvent(String ignored, String unused, String attributes) {}
    public static void ShowBanner(String ignored) {}
    public static void HideBanner(String ignored) {}
    public static void CancelInsert(String ignored) {}
    public static void OpenPersonalizedAd(String ignored) {}
    public static void ShowRateBox(String ignored) {}

    public static void ShowInsert(String request) {
        if (request != null) {
            UnityPlayer.UnitySendMessage("UIRoot", "OnInsert", request + "|false");
        }
    }

    public static void ShowRewardVideo(String ignored) {
        LocalGame.offer();
    }

    // The engine only calls Shake when local haptic feedback is enabled.
    // Respect Android's haptic feedback setting without requesting permissions.
    public static void Shake(String ignored) {
        final Activity host = UnityPlayer.currentActivity;
        if (host == null) return;
        host.runOnUiThread(() -> {
            if (host == UnityPlayer.currentActivity && !host.isFinishing() && !host.isDestroyed()
                    && host.hasWindowFocus()) {
                host.getWindow().getDecorView().performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
            }
        });
    }

    public static void UploadCloudSave(String archive, String ignored) {
        CloudSaveBridge.saveToCloud(archive, ignored);
    }
}
