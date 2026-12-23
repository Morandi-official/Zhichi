package com.unity3d.player;

/**
 * CloudSaveManager registers a callback during Awake. If invoked in a local
 * scene, promptly end its pending operation. No archive data leaves the game.
 */
public final class CloudSaveBridge {
    private CloudSaveBridge() {}
    public static void registerCallback() {}
    public static void saveToCloud(String archive, String ignored) {
        UnityPlayer.UnitySendMessage("CloudSaveManager", "OnCloudSaveError", "offline");
    }
    public static void saveToCloud(String archive, String ignored, boolean flag) {
        saveToCloud(archive, ignored);
    }
    public static void loadFromCloud(String ignored) {
        UnityPlayer.UnitySendMessage("CloudSaveManager", "OnCloudLoadError", "offline");
    }
    public static void deleteCloudArchive(String ignored) {
        UnityPlayer.UnitySendMessage("CloudSaveManager", "OnCloudDeleteResult", "error|0|offline");
    }
}
