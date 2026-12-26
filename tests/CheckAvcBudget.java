package cn.twoplay.arcade;

import static cn.twoplay.arcade.BtEncoder.*;

/** Pure policy checks; a device is required to exercise actual MediaCodec. */
public final class CheckAvcBudget {
    private static void check(boolean condition) {
        if (!condition) throw new AssertionError();
    }

    private static void cadence(int panel, int rate) {
        Cadence pacing = new Cadence();
        long start = 1_000_000_000L;
        int accepted = 0, previous = -1;
        for (int i=0; i<panel*10; ++i) {
            long time = start + i*1_000_000_000L / panel;
            if (!pacing.ready(time)) continue;
            if (previous >= 0 && panel % rate == 0)
                check(i-previous == panel/rate);
            previous = i;
            ++accepted;
            pacing.advance(time,rate);
            check(!pacing.ready(time));
        }
        check(accepted == rate*10);
        long live = start + 11_000_000_000L;
        check(pacing.ready(live));
        pacing.advance(live,rate);
        check(!pacing.ready(live + 1_000_000L));
        check(pacing.ready(live + 1_000_000_000L/rate));
        pacing.defer(live + 90_000_000L);
        check(!pacing.ready(live + 80_000_000L));
        pacing.reset();
        check(pacing.ready(live));
    }

    public static void main(String[] args) {
        check(!useBinary(false, 120*1024));
        check(!useBinary(true, 12*1024-1));
        check(useBinary(true, 12*1024));
        check(useBinary(true, 270*1024));
        check(!useBinary(true, 270*1024+1));
        check(combinedFps(1920,1080,60,60) == 120);
        check(combinedFps(1920,1080,120,60) == 180);
        check(combinedHeight(1920,1080,60,60) == 2176);
        setCallActive(true);
        setCameraBudget(60);
        check(budget(120,90,60) == 60);
        setCallActive(false);
        check(budget(120,90,60) == 120);
        setCallActive(true);
        check(budget(120,90,60) == 90);
        setCallActive(false);
        // 1080p is 68 rows of 16, not 67.5. Either of these points can
        // represent the total workload, depending on the OEM's fps cap.
        check(combinedFps(1920,1080,120) == 150);
        check(combinedHeight(1920,1080,120) == 1360);
        check(combinedFps(1280,720,120) == 83);
        check(combinedFps(720,1280,120) == 83);
        check(combinedFps(1920,1280,60) == 86);
        check(combinedHeight(1920,1280,60) == 1824);
        for (int fps : new int[]{30,60,90,120}) {
            for (int w = 320; w <= 1920; w += 16) {
                int h = (w*9+15)/16;
                int screen = ((w+15)/16) * ((h+15)/16);
                int total = screen * fps + 8160 * 30;
                int rate = combinedFps(w,h,fps), height = combinedHeight(w,h,fps);
                int size = Math.max(screen,8160);
                check(rate*size >= total && (rate-1)*size < total);
                check(height%16 == 0 && 120*(height/16)*fps >= total);
                check(120*(height/16-1)*fps < total);
            }
        }
        check(rank(DUAL,2,90,true) < rank(SOLO,2,120,true));
        check(rank(UNKNOWN,2,120,true) < rank(DUAL,1,120,true));
        check(rank(DUAL,2,60,true) < rank(UNKNOWN,2,120,true));
        check(rank(SOLO,2,60,true) < rank(DUAL,2,30,true));
        check(rank(SOLO,2,120,false) == rank(DUAL,2,90,false));

        check(quality(1808,1280,60) > quality(1280,912,120));
        check(quality(1664,1184,90) > quality(1808,1280,60));
        check(quality(1808,1280,120) > quality(1664,1184,120));
        check(quality(1808,1280,120) > quality(1808,1280,90));
        check(adapted(8000000,0) == 8000000);
        check(adapted(8000000,1) == 6240000);
        check(adapted(8000000,2) == 4720000);
        check(adapted(8000000,3) == 3440000);
        check(adapted(1800000,3) == 1400000);
        check(adapted(1250000,2) == 1250000);
        check(adapted(2500000,7) == 2500000);
        check(targetBitrate(60,1808,1280,20_000_000) == 8_678_400);
        check(targetBitrate(60,1280,912,20_000_000) == 6_160_000);
        check(targetBitrate(45,1808,1280,20_000_000) == 4_720_000);
        check(targetBitrate(120,1920,1280,20_000_000) == 12_000_000);
        check(targetBitrate(120,1920,1280,7_000_000) == 7_000_000);
        Backlog queue = new Backlog();
        check(!queue.skip(32,120) && queue.skip(33,120));
        check(!queue.skip(55,120)); // a busy worker still sends the replacement
        check(!queue.skip(33,60) && queue.skip(34,60));
        check(!queue.skip(-1,60)); // requested sync frame
        check(!queue.skip(60,30) && queue.skip(61,30));
        for (int hz:new int[]{60,90,120,144})
            for (int fps:new int[]{24,30,45,60,90,120})
                if (fps<=hz) cadence(hz,fps);

        setCallActive(true);
        check(budget(120,90) == 90);
        setCallActive(false);
        check(budget(120,90) == 120);
        setCallActive(true);
        check(budget(120,120) == 120);
        setCallActive(false);

        Load load = new Load();
        load.observe(100,95,120);
        check(load.ceiling(105) == 120);
        load.observe(500,85,120);
        check(load.ceiling(510) == 120);
        load.observe(520,95,120);
        check(load.ceiling(530) == 90);
        load.observe(540,87,120);
        load.observe(560,83,120);
        check(load.ceiling(570) == 90);
        check(load.ceiling(2920) == 120);
        load.observe(3000,181,60);
        check(load.ceiling(3001) == 45);

        Path old = new Path("a"), next = new Path("b"), third = new Path("c");
        check(activeCodec().isEmpty());
        old.started(); next.started(); old.stopped();
        check(activeCodec().equals("b"));
        third.started();
        check(activeCodec().equals("c"));
        third.stopped();
        check(activeCodec().equals("b"));
        next.stopped();
        check(activeCodec().isEmpty());
        System.out.println("AVC tablet quality, 24–120 Hz scheduling, concurrent budget, stale input, recovery and codec lifetime passed");
    }
}
