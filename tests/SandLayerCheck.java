package cn.twoplay.arcade;

// Compile with SandBoard.java and android.jar. Only geometry runs, no device.
public final class SandLayerCheck {
    // Last nonempty row (exclusive) of each original 718x368 texture.
    private static final int[] FIRST={105,100,93,89,88,0,79,110,78,83};
    private static final int[] END={334,331,328,350,357,322,316,358,344,368};
    private static void check(int w, int h, int gate, int bucket, int belt) {
        float k=Math.min(w/750f,h/1334f);
        float bottom=h*.5f-32*k;
        float size=Math.max(.35f*556*k,Math.min(556*k,bottom-213*k));
        float unit=size/556f;
        float top=bottom-size+13*unit;
        // Only the opaque animal and its title can overlap the upper part
        // of the picture. The lower three edges are entirely in the scene.
        for(int theme=1;theme<=10;theme++){
            float ratio=SandBoard.headScale(theme,top/unit);
            float first=top+(SandBoard.headTop(theme)+FIRST[theme-1])*ratio*unit;
            if(first<5.99f*unit || ratio>1 || ratio<.63f)
                throw new AssertionError("Cropped decoration "+theme+" at "+w+"x"+h);
            if(theme==6){
                float ear=SandBoard.earTop(top/unit);
                if(ear*unit+top<-.001f || ear+45>SandBoard.headTop(6)+SandBoard.BROW)
                    throw new AssertionError("Ear/brow overlap "+w+"x"+h);
                ratio=1;
            }
            float last=top+Math.max(0,SandBoard.headTop(theme)+END[theme-1])*unit*ratio;
            if(last>top+24*unit || last>=h*.5f-96*k)
                throw new AssertionError("Header crosses picture: "+w+"x"+h);
            if(gate>0 && (Math.ceil(last)>=gate || last>=bucket || last>=belt))
                throw new AssertionError("Conveyor obscured at "+w+"x"+h);
        }
        // 580x600 behind 530x530, centre 4 units up, all share one scale.
        float floor=top+530*unit, rim=top+(265+300-4)*unit;
        if(rim<=floor+15*unit || rim>=h*.5f)
            throw new AssertionError("Open lower border");
    }
    public static void main(String[] args) {
        for(int i=1;i<=2500;i++)if(SandBoard.themeFor(i)!=(i-1)%50/5+1)
            throw new AssertionError("Wrong game theme: "+i);
        check(540,1200,537,563,582);
        check(530,750,326,346,361);
        check(2120,3000,0,0,0);
        check(3000,2120,0,0,0);
        for(int h=320;h<=3500;h+=9)
            for(int w=320;w<=3500;w+=11) check(w,h,0,0,0);
        System.out.println("Sand artwork: 2500 levels, 10 themes, header and native rim geometry OK");
    }
}
