package cn.twoplay.arcade;

import static cn.twoplay.arcade.BtEncoder.*;

/** Pure policy checks; a device is required to exercise actual MediaCodec. */
public final class CheckAvcBudget {
    private static void check(boolean condition) {
        if (!condition) throw new AssertionError();
    }

    public static void main(String[] args) {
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
        System.out.println("AVC concurrent budget, load recovery and active codec lifetime passed");
    }
}
