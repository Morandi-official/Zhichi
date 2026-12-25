package cn.twoplay.arcade;

// Compile with SandBoard.java and android.jar. Only geometry runs, no device.
public final class SandLayerCheck {
    private static void check(int w, int h, int gate, int bucket, int belt) {
        float k=Math.min(w/750f,h/1334f);
        float bottom=h*.5f-32*k;
        float size=Math.max(.35f*556*k,Math.min(556*k,bottom-213*k));
        float unit=size/556f;
        float top=bottom-size+13*unit;
        float end=SandBoard.railEnd(h,k,top,unit);
        float screenY=top+end*unit;
        if(end<=40 || end>=530 || screenY>h*.5f-90*k)
            throw new AssertionError("Invalid side rails for "+w+"x"+h+" at "+screenY);
        if(gate>0 && (Math.ceil(screenY)>=gate || screenY>=bucket || screenY>=belt))
            throw new AssertionError("Native conveyor obscured at "+w+"x"+h);
    }
    public static void main(String[] args) {
        // First occupied scan lines in ci.111 trial 1 bucket-7 on each device.
        check(540,1200,537,563,582);
        check(530,750,326,346,361);
        check(2120,3000,0,0,0);
        check(3000,2120,0,0,0);
        for(int h=320;h<=3500;h+=9)
            for(int w=320;w<=3500;w+=11) check(w,h,0,0,0);
        System.out.println("Sand layer bounds OK");
    }
}
