package cn.twoplay.arcade;

/** Apply once, before Media3's audio-focus ducking. Keep in sync with the
 * WebView fader: additional quiet steps below halfway and unity at 100. */
final class PlaybackLevel {
    private PlaybackLevel() {}

    static float gain(int percent) {
        if (percent <= 0) return 0f;
        if (percent >= 100) return 1f;
        double x = percent / 100d;
        return (float) (x < .5 ? x * (2 * x) * (2 - 2 * x) : x);
    }

    // RTC already receives linear gain. Never curve it a second time.
    static double receiver(double gain, double previous) {
        return gain >= 0 && gain <= 1 ? gain : previous;
    }
}
