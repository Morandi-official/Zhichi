package cn.twoplay.arcade;

import java.util.Locale;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;
import org.webrtc.RTCStats;
import org.webrtc.RTCStatsReport;

/**
 * One selected audio stream, one primary video stream per direction.
 * Never export candidate data, track IDs, implementation strings, SDP or RTP
 * reports. Retain only scalar counters needed to compute the next interval.
 */
final class RtcMeter {
    private static final class Window {
        String stream;
        double stamp,frames,sent=Double.NaN,bytes,cost,delays,target,minimum,emitted,packets,sendDelay,lost,nack,pli,freezes;
    }
    private final Window transmit=new Window(),receive=new Window(),voice=new Window();
    private long lastTime,local,remote;
    // Count delivery at the receive sink, independently of the local camera,
    // the requested tier and the optional diagnostic upload. A single burst
    // after an ICE/network stall must not cause a renderer switch.
    private int fastWindows;
    boolean fastRemote(){return fastWindows>=2;}
    final static int SOFTWARE=3;
    int reason,implementation;
    double sourceFps,txFps;
    boolean voiceArrived,voicePressure;
    // Only outbound video counters can limit the sender. Inbound NACKs,
    // the peer's slow camera and audio jitter do not describe this queue.
    private int elevated,calm;
    private long holdUntil,expire;
    boolean easing(long now){return now<expire;}
    private int queueBudget;
    int budget(long now,int normal,boolean busy){
        if(!easing(now))return busy?normal*4/5:normal;
        return Math.min(normal*4/5,queueBudget);
    }
    private void observeQueue(long now,double delay,double kbps){
        if(!(delay>=0)){
            elevated=calm=0;
            holdUntil=expire=0;
            return;
        }
        elevated=delay>=80?Math.min(2,elevated+1):0;
        if(delay>=250||elevated>=2){
            // A 20% cut relative to the 1080p maximum is ineffective
            // when the path only carries e.g. 2 Mb/s. Leave room for
            // speech relative to actually transmitted bytes. Latch once
            // per congestion event, never ratchet down every second.
            if(!easing(now)){
                queueBudget=kbps>=200 && kbps<=20000?
                        Math.max(400000,(int)(kbps*.85/50)*50000):Integer.MAX_VALUE;
            }
            voicePressure=true;
            holdUntil=now+4500;
            expire=now+8500;
            calm=0;
        }else if(easing(now)){
            calm=delay<30?calm+1:0;
            if(calm>=3&&now>=holdUntil)expire=0;
        }
    }
    private double bestRTT=Double.POSITIVE_INFINITY;

    private static int hardware(Object value) {
        if (!(value instanceof String)) return 0;
        String name=((String)value).toLowerCase(Locale.ROOT);
        if (name.startsWith("c2.android.") || name.startsWith("omx.google.") || name.startsWith("libvpx")
                || name.startsWith("openh264") || name.startsWith("libaom") || name.startsWith("dav1d")
                || name.startsWith("libdav1d") || name.startsWith("ffmpeg") || name.startsWith("software")) return 3;
        if (name.matches("(?:c2|omx)\\.(?:mtk|qcom|qti|exynos|amlogic|hisi)\\.(?!.*(?:software|\\bsw\\b)).*(?:enc|dec).*")
                || name.startsWith("hardwarevideo")) return 2;
        return 0;
    }
    private static int codec(String mime) {
        if (mime==null) return 0;
        switch (mime.toLowerCase(Locale.ROOT)) {
            case "video/h264":return 1;
            case "video/vp8":return 2;
            case "video/vp9":return 4;
            case "video/av1":return 5;
            case "video/h265":case "video/hevc":return 6;
            default:return 0;
        }
    }
    private static double number(Map<String,Object> m,String key) {
        Object value=m.get(key);
        return value instanceof Number?((Number)value).doubleValue():Double.NaN;
    }
    private static void put(JSONObject out,String key,double n) throws JSONException {
        if (out!=null && n>=0 && n<=200000) out.put(key,Math.round(n*10.0)/10.0);
    }
    private static double delta(boolean valid,double a,double b) {
        return valid && a>=b?a-b:Double.NaN;
    }
    private static String mime(Map<String,RTCStats> all,RTCStats stats) {
        RTCStats c=all.get(stats.getMembers().get("codecId"));
        return c==null?"":String.valueOf(c.getMembers().get("mimeType"));
    }
    private static boolean better(RTCStats item,RTCStats previous,boolean tx) {
        if (previous==null) return true;
        Map<String,Object> a=item.getMembers(),b=previous.getMembers();
        boolean moving=number(a,"framesPerSecond")>0;
        if (moving!=(number(b,"framesPerSecond")>0)) return moving;
        String k=tx?"framesEncoded":"framesDecoded";
        return number(a,k)>number(b,k);
    }
    private static boolean interval(Window prev,RTCStats current) {
        double dt=(current.getTimestampUs()-prev.stamp)/1000;
        boolean valid=current.getId().equals(prev.stream) && dt>=500 && dt<4500;
        prev.stream=current.getId();
        prev.stamp=current.getTimestampUs();
        return valid;
    }
    private void jitter(JSONObject out,Window prev,Map<String,Object> m,boolean valid,String key) throws JSONException {
        double delay=number(m,"jitterBufferDelay"),emitted=number(m,"jitterBufferEmittedCount");
        double count=delta(valid,emitted,prev.emitted);
        if(count>0)put(out,key,1000*delta(valid,delay,prev.delays)/count);
        if(prev==receive){
            double goal=number(m,"jitterBufferTargetDelay"),min=number(m,"jitterBufferMinimumDelay");
            if(count>0){
                put(out,"cJgoal",1000*delta(valid,goal,prev.target)/count);
                put(out,"cJmin",1000*delta(valid,min,prev.minimum)/count);
            }
            prev.target=goal;prev.minimum=min;
        }
        prev.emitted=emitted;prev.delays=delay;
    }
    private void video(JSONObject out,RTCStats current,Map<String,RTCStats> all,boolean tx,long now) throws JSONException {
        if (current==null) return;
        Window prev=tx?transmit:receive;
        String prefix=tx?"cTx":"cRx";
        Map<String,Object> m=current.getMembers();
        double dt=(current.getTimestampUs()-prev.stamp)/1000;
        boolean valid=interval(prev,current);
        double total=number(m,tx?"framesEncoded":"framesDecoded");
        double frames=delta(valid,total,prev.frames);
        double fps=Double.isNaN(frames)?number(m,"framesPerSecond"):frames*1000/dt;
        // Sent frames can lag the encoder during congestion. Keep encode
        // cost per encoded frame, but use delivery to the RTP sender for fps.
        if (tx) {
            double sent=number(m,"framesSent");
            double n=delta(valid,sent,prev.sent);
            if (n>=0 && n*1000<=dt*120) fps=n*1000/dt;
            prev.sent=sent;
        }
        double bytes=number(m,tx?"bytesSent":"bytesReceived");
        double cost=number(m,tx?"totalEncodeTime":"totalDecodeTime");
        int hw=hardware(m.get(tx?"encoderImplementation":"decoderImplementation"));
        put(out,prefix+"W",number(m,"frameWidth"));put(out,prefix+"H",number(m,"frameHeight"));
        put(out,prefix+"Hw",hw);put(out,prefix+"Codec",codec(mime(all,current)));
        if (fps<=120) put(out,prefix+"Fps",fps);
        if (frames>0) put(out,prefix+"Ms",1000*delta(valid,cost,prev.cost)/frames);
        double kbps=8*delta(valid,bytes,prev.bytes)/dt;
        put(out,prefix+"Kbps",kbps);
        prev.frames=total;prev.bytes=bytes;prev.cost=cost;
        double nack=number(m,"nackCount"),pli=number(m,"pliCount");
        if (tx) {
            txFps=fps;implementation=hw;
            Object limit=m.get("qualityLimitationReason");
            reason="none".equals(limit)?0:"cpu".equals(limit)?1:"bandwidth".equals(limit)?2:3;
            if (limit!=null) put(out,"cLimit",reason);
            double packets=number(m,"packetsSent"),delay=number(m,"totalPacketSendDelay");
            double count=delta(valid,packets,prev.packets);
            double queue=count>0?1000*delta(valid,delay,prev.sendDelay)/count:Double.NaN;
            put(out,"cQMs",queue);
            observeQueue(now,count>=12&&dt<=2500?queue:Double.NaN,kbps);
            prev.packets=packets;prev.sendDelay=delay;
        } else {
            jitter(out,prev,m,valid,"cJbuf");
            put(out,"cJitter",1000*number(m,"jitter"));
            double packets=number(m,"packetsReceived"),lost=number(m,"packetsLost");
            double got=delta(valid,packets,prev.packets),missing=delta(valid,lost,prev.lost);
            if (got+missing>0) put(out,"cLost",1000*missing/(got+missing));
            double freezes=number(m,"freezeCount");
            put(out,"cFreezeN",delta(valid,freezes,prev.freezes));
            put(out,"cNackN",delta(valid,nack,prev.nack));put(out,"cPliN",delta(valid,pli,prev.pli));
            prev.freezes=freezes;prev.packets=packets;prev.lost=lost;
        }
        prev.nack=nack;prev.pli=pli;
    }
    private static boolean relay(Map<String,RTCStats> all,Object id) {
        RTCStats c=all.get(id);
        return c!=null && "relay".equals(c.getMembers().get("candidateType"));
    }

    JSONObject sample(RTCStatsReport report,long now,long captured,long received,boolean enabled) throws JSONException {
        JSONObject out=enabled?new JSONObject():null;
        Map<String,RTCStats> all=report.getStatsMap();
        RTCStats tx=null,rx=null;
        txFps=sourceFps=Double.NaN;implementation=0;reason=3;voicePressure=false;
        long elapsed=now-lastTime;
        long arrived=received-remote;
        boolean steady=lastTime>0 && elapsed>=750 && elapsed<=2200 &&
                arrived*1000L>=48L*elapsed && arrived*1000L<=90L*elapsed;
        fastWindows=steady?Math.min(2,fastWindows+1):0;
        if (lastTime>0 && elapsed>=500 && elapsed<4500) {
            sourceFps=(captured-local)*1000.0/elapsed;
            put(out,"cSrcFps",sourceFps);
            // Counts distinct remote sink deliveries, not repeated screen refreshes.
            put(out,"cViewFps",arrived*1000.0/elapsed);
        }
        lastTime=now;local=captured;remote=received;
        for (RTCStats s:all.values()) {
            Map<String,Object> m=s.getMembers();
            boolean outbound="outbound-rtp".equals(s.getType());
            if ("transport".equals(s.getType())) {
                RTCStats pair=all.get(m.get("selectedCandidatePairId"));
                if (pair!=null) {
                    Map<String,Object> p=pair.getMembers();
                    double rtt=number(p,"currentRoundTripTime");
                    if (rtt>0) {
                        bestRTT=Math.min(rtt,bestRTT+.003);
                        if (rtt>.24 && rtt>bestRTT+.16) voicePressure=true;
                    }
                    put(out,"cRtt",1000*rtt);
                    put(out,"cIce",relay(all,p.get("localCandidateId")) || relay(all,p.get("remoteCandidateId"))?2:1);
                }
            } else if ("remote-inbound-rtp".equals(s.getType()) && "audio".equals(m.get("kind"))) {
                if (number(m,"jitter")>.075 || number(m,"fractionLost")>.055) voicePressure=true;
            } else if (outbound || "inbound-rtp".equals(s.getType())) {
                if (!outbound && "audio".equals(m.get("kind"))) {
                    if (number(m,"packetsReceived")>0) voiceArrived=true;
                    if (number(m,"jitter")>.075) voicePressure=true;
                    jitter(out,voice,m,interval(voice,s),"cAJbuf");
                }
                if (!"video".equals(m.get("kind")) || Boolean.FALSE.equals(m.get("active"))) continue;
                String mime=mime(all,s).toLowerCase(Locale.ROOT);
                if (mime.endsWith("/rtx") || mime.endsWith("/red") || mime.contains("fec")) continue;
                if (outbound && better(s,tx,true)) tx=s;
                if (!outbound && better(s,rx,false)) rx=s;
            }
        }
        if(tx==null)observeQueue(now,Double.NaN,Double.NaN);
        video(out,tx,all,true,now);video(out,rx,all,false,now);
        return out;
    }
}
