package com.unity3d.player;

/** The local build has no account service or ad provider configured. */
public final class ADConfig {
    private ADConfig() {}
    public static boolean isTapConfigured() { return false; }
    public static boolean isAdsConfigured() { return false; }
}
