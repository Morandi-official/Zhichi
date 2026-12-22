package cn.twoplay.arcade;

public class VitalsCheck {
    public static void main(String[] args) {
        SessionVitals.Window w=new SessionVitals.Window();
        assert SessionVitals.Window.milliWatts(-1000000,3990,true)==3990;
        assert SessionVitals.Window.milliWatts(Integer.MIN_VALUE,3990,true)==-1;
        assert SessionVitals.Window.milliWatts(-1000000,4100,false)==-1;
        assert w.add(250,402,3490,3).equals("[1,250,250,402,402,3490,3,3]");
        assert w.add(170,392,-1,1).equals("[2,170,250,392,402,3490,1,3]");
        for(int i=0;i<178;i++)w.add(120,340,-1,0);
        assert w.add(110,335,2875,0).equals("[180,110,170,335,392,2875,0,1]");
        System.out.println("Foreground power estimates, sentinels and 30 min window OK");
    }
}
