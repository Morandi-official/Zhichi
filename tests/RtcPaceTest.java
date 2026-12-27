package cn.twoplay.arcade;

import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;
import org.webrtc.RTCStats;
import org.webrtc.RTCStatsReport;

/** Synthetic one-second Android WebRTC measurements. No device or playback. */
public final class RtcPaceTest {
    private final RtcPace p=new RtcPace();
    private int height=1080, nominal=60, changes;
    private long now;
    private void expect(int h,int f) {
        if (p.height(height)!=h || p.fps(nominal)!=f) throw new AssertionError(
                now+": "+p.height(height)+"p"+p.fps(nominal)+" expected "+h+"p"+f);
    }
    private void feed(int n,double src,double sent,int limitation,boolean busy) {
        for (int i=0;i<n;i++) if (p.sample(now+=1000,height,nominal,src,sent,limitation,false,busy)) changes++;
    }
    private static void check(boolean result) { if(!result)throw new AssertionError(); }
    private static void steady() {
        for(int fps:new int[]{15,24,30,45,60}){
            RtcPaceTest t=new RtcPaceTest();
            t.feed(300,fps,fps,0,false);
            t.expect(1080,60);check(t.changes==0);
        }
        RtcPaceTest t=new RtcPaceTest();
        t.nominal=30;t.feed(120,30,20,1,false);t.expect(1080,30);
        t.nominal=60;t.feed(3,60,25,1,false);t.expect(1080,60);
        t.feed(5,60,32,2,false);t.expect(1080,60);
        t.feed(3,60,20,1,false);t.now+=6000;
        t.feed(3,60,25,1,false);t.expect(1080,60);
        t.feed(1,60,Double.NaN,1,false);t.feed(3,60,25,1,false);t.expect(1080,60);
        t.feed(1,60,25,1,false);t.expect(720,60);
        t.p.reset(t.now);t.expect(1080,60);
        System.out.println("PASS source-bound calls, 30 fps camera, mild link limits, stale and partial measurements");
    }
    private static void progression() {
        RtcPaceTest t=new RtcPaceTest();
        t.feed(6,60,35,1,false);t.expect(1080,60);
        t.feed(1,60,35,1,false);t.expect(720,60);
        t.feed(6,60,22,1,false);t.expect(720,60);
        t.feed(1,60,22,1,false);t.expect(720,30);
        t.feed(45,60,30,0,true);t.expect(720,30);
        t.feed(20,60,30,2,false);t.expect(720,30);
        t.feed(20,30,30,0,false);t.expect(720,30);
        t.feed(7,60,30,0,false);t.expect(720,30);
        t.feed(1,60,30,0,false);t.expect(720,60);
        t.feed(19,60,58,0,false);t.expect(720,60);
        t.feed(1,60,58,0,false);t.expect(1080,60);
        check(t.changes==4);
        t.feed(4,60,58,0,false);t.feed(4,60,26,1,false);t.expect(720,60);
        t.feed(30,60,58,0,false);t.expect(720,60);
        t.feed(10,60,58,0,false);t.expect(1080,60);
        t.height=720;t.p.reset(t.now);
        t.feed(7,60,20,2,false);t.expect(720,30);
        t.feed(30,60,30,0,false);t.expect(720,60);
        System.out.println("PASS resolution first, cadence second, pressure guard, motion-first recovery, retry backoff");
    }
    private static JSONObject sample(RtcMeter meter,int i,Long sent,boolean enabled)throws Exception {
        Map<String,Object> m=new HashMap<>();
        m.put("kind","video");m.put("framesEncoded",60*i);m.put("totalEncodeTime",i*.3);
        if(sent!=null)m.put("framesSent",sent);
        Map<String,RTCStats> data=new HashMap<>();
        data.put("out",new RTCStats(i*1000000L,"outbound-rtp","out",m));
        return meter.sample(new RTCStatsReport(i*1000000L,data),1000L*i,60L*i,0,enabled);
    }
    public static void main(String[] args) throws Exception {
        steady();progression();
        RtcMeter meter=new RtcMeter();
        sample(meter,1,60L,true);
        JSONObject b=sample(meter,2,95L,true);
        check(b.getInt("cTxFps")==35 && b.getInt("cTxMs")==5);
        check(sample(meter,3,95L,false)==null&&meter.txFps==0);
        check(sample(meter,4,5L,true).getInt("cTxFps")==60);
        check(sample(meter,5,null,true).getInt("cTxFps")==60);
        check(sample(meter,6,251L,true).getInt("cTxFps")==60);
        check(sample(meter,7,307L,true).getInt("cTxFps")==56);
        System.out.println("PASS actual outbound frame deltas, stalled delivery, counters reset and telemetry opt-out");
    }
}
