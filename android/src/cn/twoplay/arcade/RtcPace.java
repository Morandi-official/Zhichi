package cn.twoplay.arcade;

/**
 * Sender limits for a single high-rate Camera2 session. A healthy encoder
 * following a slower sensor is not a reason to reduce resolution. All changes
 * apply to the RTP sender without stopping Camera2, EGL, or incoming audio.
 * Called on the engine thread, once for each new local stats report.
 */
final class RtcPace {
    private static final int FULL=0, LIGHT=1, STEADY=2;
    private int level, slow, good;
    private long previous, changed, retry;
    private final int[] misses=new int[3];

    // Use a fraction of Android's nominal upstream link only at call
    // creation. This is not a speed test; cellular and metered paths use
    // a lower ceiling. An unknown or slow uplink retains WebRTC's default.
    static int startBps(int height,int captureFps,int upstreamKbps,boolean fixed,boolean cellular){
        if(height<720 || upstreamKbps<3000)return 0;
        // On 30 fps HD cameras the default 300 kbps can cause four resizes
        // before the first usable frame and four more on the way back up.
        // Start below the first adaptation step's recovery rate. A mobile
        // estimate must have more than 10x headroom. This is never a floor.
        if(captureFps==30){
            if(fixed && upstreamKbps>=6000)return 1500000;
            if(cellular && upstreamKbps>=9600)return 850000;
            return 0;
        }
        if(captureFps<58)return 0;
        int cap=fixed?(height>=1080?2400:1500):850;
        return 1000*Math.min(cap,upstreamKbps/(fixed?4:6));
    }

    void reset(long now) {
        level=FULL;
        slow=good=0;
        previous=retry=0;
        changed=now;
        misses[LIGHT]=misses[STEADY]=0;
    }

    int height(int input) { return level==FULL?input:Math.min(input,720); }
    int fps(int input) { return level==STEADY?Math.min(input,30):input; }

    boolean sample(long now, int height, int nominal, double source, double sent,
                   int reason, boolean software, boolean pressure) {
        long dt=now-previous;
        previous=now;
        // Discard startup, old samples and stream resets. The sender is
        // single-layer. A new camera or user selection starts at FULL.
        if (nominal<58 || height<=0 || now-changed<4000 || dt<500 || dt>3500 ||
                !(source>0 && source<=120 && sent>=0 && sent<=120)) {
            slow=good=0;
            return false;
        }
        // When the HAL supplies 30 despite advertising 60, retain every
        // available pixel if WebRTC is already delivering those frames.
        boolean tracked=sent>0 && sent>=source-Math.max(2.0,source*.08);
        // A sustained encoder bottleneck around 45 fps at 1080p is
        // recoverable at 720p60. Never demote 45 to 30 on that evidence.
        boolean cpuBound=level==FULL && height>720 && source>=55 && sent<49 &&
                (software || reason==1);
        boolean shortfall=(sent<41 || cpuBound) && !tracked;
        // Give bandwidth adaptation first refusal. A mild bandwidth dip
        // must not preempt a healthy 60 fps source with a fixed 30 fps cap.
        boolean constrained=reason!=2 || software || sent<25;
        if (level!=STEADY && shortfall && constrained) {
            good=0;
            if (++slow<4) return false;
            // Reduce the number of pixels before reducing the frame rate.
            // There is no 720p step if the camera is already at or below it.
            int next=level==FULL && height>720?LIGHT:STEADY;
            int attempts=misses[next];
            misses[next]=Math.min(3,attempts+1);
            long delay=next==LIGHT?20000L:30000L;
            retry=now+Math.min(180000L,delay<<attempts);
            change(now,next);
            return true;
        }
        slow=0;
        // Do not promote on one good report or during audio/game pressure.
        // Unknown limitation reports are usable when measured rates are
        // healthy. Never infer a 60 fps source from a nominal API setting.
        boolean ready=!pressure && reason!=1 && reason!=2 && source>=50 &&
                sent>=(level==STEADY?28:51);
        good=ready?Math.min(120,good+1):0;
        if (good>=60 && now-changed>=60000) {
            if (level==FULL) misses[LIGHT]=0;
            if (level!=STEADY) misses[STEADY]=0;
        }
        if (level==FULL || good<8 || now<retry) return false;
        if (level==STEADY && height>720) {
            // Recover motion at 720p first, then make a separate HD probe.
            change(now,LIGHT);
            retry=now+20000;
        } else change(now,FULL);
        return true;
    }

    private void change(long now,int next) {
        level=next;
        slow=good=0;
        changed=now;
    }
}
