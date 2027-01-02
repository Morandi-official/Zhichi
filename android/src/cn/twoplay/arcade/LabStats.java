package cn.twoplay.arcade;

import android.os.SystemClock;
import android.util.Log;
import java.util.Arrays;
import java.util.Map;
import java.util.Locale;
import org.webrtc.RTCStats;
import org.webrtc.RTCStatsReport;

/** Temporary lab. Only relative timing and aggregate counters are emitted. */
final class LabStats implements org.webrtc.LabFactories.Timing {
    static final String TAG="ZMediaLab";
    static void line(String s){Log.i(TAG,s);}
    // Read declarations once per actual codec name. They do not count as
    // observed frame rates. Wait until after the measurement to query media.
    private volatile String encoderName,decoderName;
    private void declared(String name,boolean enc){
        if(name==null||!name.startsWith("c2.")&&!name.startsWith("omx."))return;
        try{
            for(android.media.MediaCodecInfo info:new android.media.MediaCodecList(
                    android.media.MediaCodecList.REGULAR_CODECS).getCodecInfos()){
                if(info.isEncoder()!=enc || !name.equalsIgnoreCase(info.getName()))continue;
                android.media.MediaCodecInfo.VideoCapabilities v=info.getCapabilitiesForType("video/avc").getVideoCapabilities();
                for(int h:new int[]{720,1080}){
                    int w=h*16/9;
                    if(!v.isSizeSupported(w,h))continue;
                    int ceiling=v.getSupportedFrameRatesFor(w,h).getUpper().intValue();
                    android.util.Range<Double> observed=v.getAchievableFrameRatesFor(w,h);
                    int ach=observed==null?0:observed.getUpper().intValue();
                    int hw=android.os.Build.VERSION.SDK_INT>=29?(info.isHardwareAccelerated()?1:0):-1;
                    line("LIMIT enc="+(enc?1:0)+" impl="+name+" h="+h+" max="+ceiling+" hint="+ach+" hw="+hw);
                }
                return;
            }
        }catch(RuntimeException ignored){}
    }
    private final long created=SystemClock.elapsedRealtime();
    long age(){return SystemClock.elapsedRealtime()-created;}
    final Pulse fastDecoded=new Pulse("fastdec"),fastRelease=new Pulse("fastrelease"),fastPreview=new Pulse("fastpreview");
    final Delay fastToTexture=new Delay("fasttexture");
    final Pulse hwSensor=new Pulse("cameraenc"),hwClock=new Pulse("enctime");
    final Pulse textureClock=new Pulse("texclock");
    final Pulse sensor=new Pulse("sensor"), texture=new Pulse("texture"), source=new Pulse("submit"),
        preview=new Pulse("preview"), decoded=new Pulse("sink"), display=new Pulse("remote"),
        spare=new Pulse("surface"), aux=new Pulse("shared");
    final Pulse encIn=new Pulse("encin"),encOut=new Pulse("encout"),
        decIn=new Pulse("decin"),decOut=new Pulse("decout");
    final Pulse bIn=new Pulse("browsein"), bOut=new Pulse("browseout"),bDecodeIn=new Pulse("bindec"),
        bDecodeOut=new Pulse("boutdec"),bPresent=new Pulse("bpresent"),bView=new Pulse("bview");
    final Delay bAge=new Delay("bage"),bLatency=new Delay("blocal"),bVisible=new Delay("bvisible");
    final Pulse gpu=new Pulse("bgpu"), compressed=new Pulse("bavc"), bridgeIn=new Pulse("tojs"),
        bridgeOut=new Pulse("fromjs"),renderStamp=new Pulse("brenderstamp"),vblank=new Pulse("bvsync");
    final Delay recordTime=new Delay("recordtime");
    final Delay bridge=new Delay("bridge"),compression=new Delay("bcompress"),dispatch=new Delay("bdispatch"),
        toRender=new Delay("brender");
    int bBusy,bSkip;
    long bBytes;
    final Pulse[] stages={sensor,hwSensor,hwClock,fastPreview,fastDecoded,fastRelease,texture,textureClock,source,encIn,encOut,decIn,decOut,preview,decoded,display,spare,aux,bIn,bOut,bDecodeIn,bDecodeOut,bPresent,bView,gpu,compressed,bridgeIn,bridgeOut,renderStamp,vblank};
    final Delay encode=new Delay("encode"),decode=new Delay("decode"),visible=new Delay("visible");
    final class Delay {
        final String name;
        final long[] keys=new long[128],at=new long[128];
        final int[] samples=new int[90000];
        int count,slot,unmatched;
        Delay(String label){name=label;}
        synchronized void enter(long key,long now){
            int i=slot++&127;
            keys[i]=key;at[i]=now;
        }
        synchronized void observedMs(int ms){
            if(ms>=0&&ms<=30000&&count<samples.length)samples[count++]=ms*1000;
            else unmatched++;
        }
        synchronized void leave(long key,long now){
            for(int j=1;j<=128;j++){
                int i=(slot-j)&127;
                if(keys[i]!=key||at[i]==0)continue;
                if(now>=at[i]&&count<samples.length)samples[count++]=(int)Math.min(100000000L,(now-at[i])/1000);
                else unmatched++;
                at[i]=0;return;
            }
            unmatched++;
        }
        int q(int p){return samples[(count*p+99)/100-1];}
        synchronized void end(){
            if(count==0&&unmatched==0)return;
            String s="L stage="+name+" n="+count+" unmatched="+unmatched;
            if(count>0){
                long total=0;
                int late=0,veryLate=0;
                for(int i=0;i<count;i++){
                    total+=samples[i];
                    if(samples[i]>200000)late++;
                    if(samples[i]>400000)veryLate++;
                }
                s+=" meanus="+total/count+" gt200="+late+" gt400="+veryLate;
                Arrays.sort(samples,0,count);
                s+=" p50us="+q(50)+" p95us="+q(95)+" p99us="+q(99)+" maxus="+q(100);
            }
            line(s);
        }
    }
    @Override public void init(boolean isEncoder,String implementation,int w,int h,int kbps,int fps){
        if(isEncoder)encoderName=impl(implementation);else decoderName=impl(implementation);
        line("CODEC enc="+(isEncoder?1:0)+" impl="+impl(implementation)+" w="+w+" h="+h+
            " age="+age()+" kbps="+kbps+" fps="+fps);
    }
    @Override public void frame(int stage,long stamp){
        if(!timed){
            if(start==0){
                Pulse p=stage==0?encIn:stage==1?encOut:stage==2?decIn:decOut;
                p.tick();
            }
            return;
        }
        long t=System.nanoTime();
        // Codec presentation timestamps have microsecond precision.
        long key=stamp/1000;
        switch(stage){
            case 0:encIn.tick(t);encode.enter(key,t);break;
            case 1:encOut.tick(t);encode.leave(key,t);break;
            case 2:decIn.tick(t);decode.enter(key,t);break;
            case 3:decOut.tick(t);decode.leave(key,t);break;
        }
    }
    volatile long start,stop;
    volatile int connections,drops;
    volatile long frameNs;
    // Diagnostics only. Camera2 can report one metadata result for a batch.
    // Keep differences and aggregate ranges, never pixels, absolute timestamps
    // or identifiers. Count bad clock readings before RtcCamera filters them.
    final SensorMeta sensorMeta=new SensorMeta();
    final class SensorMeta {
        long number=-1,stamp=-1,advance;
        int count,ones,twos,fours,other,regress,invalid,repeated;
        int reqLo=-1,reqHi=-1,aeLo=-1,aeHi=-1,changes;
        synchronized void restart(){number=-1;stamp=-1;}
        synchronized void observe(android.hardware.camera2.CaptureRequest request,
                android.hardware.camera2.TotalCaptureResult result) {
            if(!timed)return;
            long next=result.getFrameNumber();
            if(number>=0){
                long d=next-number;
                if(d<=0)regress++;
                else{
                    advance+=d;
                    if(d==1)ones++;else if(d==2)twos++;else if(d==4)fours++;else other++;
                }
            }
            number=next;
            Long ns=result.get(android.hardware.camera2.CaptureResult.SENSOR_TIMESTAMP);
            if(ns==null||ns<=0)invalid++;
            else if(ns<=stamp)repeated++;
            else stamp=ns;
            android.util.Range<Integer> req=request.get(
                android.hardware.camera2.CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE);
            android.util.Range<Integer> got=result.get(
                android.hardware.camera2.CaptureResult.CONTROL_AE_TARGET_FPS_RANGE);
            int lo=got==null?-1:got.getLower(),hi=got==null?-1:got.getUpper();
            if(count>0&&(lo!=aeLo||hi!=aeHi))changes++;
            aeLo=lo;aeHi=hi;
            if(req!=null){reqLo=req.getLower();reqHi=req.getUpper();}
            count++;
        }
        synchronized void end(){
            if(count!=0)line("PROBE kind=sensorbatch n="+count+" advance="+advance+
                " one="+ones+" two="+twos+" four="+fours+" other="+other+" regress="+regress+
                " invalid="+invalid+" repeated="+repeated+" reqLo="+reqLo+" reqHi="+reqHi+
                " aeLo="+aeLo+" aeHi="+aeHi+" changes="+changes);
        }
    }
    volatile boolean timed;
    int second;
    long time(){return Math.max(0,SystemClock.elapsedRealtime()-start);}
    final class Pulse {
        final String name;
        final int[] gaps;
        int frames,prevCount,p,late,veryLate,worst,repeated;
        long prior,warmPrev,total,worstAt;
        int warmFrames,warmLate,warmVery,warmWorst,split;
        long firstTimed=-1;
        Pulse(String n){name=n;gaps=new int[n.equals("sensor")?156000:90000];}
        void tick(){tick(System.nanoTime());}
        synchronized void tick(long ns){
            if(!timed){
                if(start==0){
                    if(warmFrames==0)line("PROBE kind=first stage="+name+" age="+age());
                    if(warmPrev>0&&ns>warmPrev){
                        long d=ns-warmPrev;
                        warmWorst=Math.max(warmWorst,(int)Math.min(100000000L,d/1000));
                        if(d>200000000L)warmLate++;
                        if(d>400000000L)warmVery++;
                    }
                    warmPrev=ns;warmFrames++;
                }
                return;
            }
            if(firstTimed<0)firstTimed=time();
            if(prior!=0&&ns<=prior){repeated++;return;}
            if(prior!=0&&ns>prior){
                long value=ns-prior;
                int us=(int)Math.min(100000000L,value/1000);
                if(p<gaps.length){gaps[p++]=us;total+=us;if(time()<10000)split=p;}
                if(value>200000000L){
                    late++;
                    if(late<=240)line("HITCH stage="+name+" t="+time()+" gapus="+us);
                }
                if(value>400000000L)veryLate++;
                if(us>worst){worst=us;worstAt=time();}
            }
            frames++;
            prior=ns;
        }
        synchronized int delta(){int n=frames-prevCount;prevCount=frames;return n;}
        int q(int n){return p==0?0:gaps[(p*n+99)/100-1];}
        private void segment(int from,int until,int phase){
            int n=until-from;
            if(n<=0)return;
            Arrays.sort(gaps,from,until);
            int g200=0,g400=0;
            long sum=0;
            for(int i=from;i<until;i++){
                sum+=gaps[i];if(gaps[i]>200000)g200++;if(gaps[i]>400000)g400++;
            }
            line("PROBE kind=segment stage="+name+" phase="+phase+" n="+n+
                " meanus="+sum/n+" p50us="+gaps[from+(n*50+99)/100-1]+
                " p95us="+gaps[from+(n*95+99)/100-1]+" p99us="+gaps[from+(n*99+99)/100-1]+
                " maxus="+gaps[until-1]+" gt200="+g200+" gt400="+g400);
        }
        synchronized void end(long duration){
            if(warmFrames>0)line("COLD stage="+name+" n="+warmFrames+" maxus="+warmWorst+
                " gt200="+warmLate+" gt400="+warmVery);
            if(frames==0)return;
            segment(0,split,1);
            segment(split,p,2);
            Arrays.sort(gaps,0,p);
            line("G stage="+name+" n="+frames+" ms="+duration+" firstMs="+firstTimed+" repeated="+repeated+" gaps="+p+" meanus="+(p>0?total/p:0)+
                    " p50us="+q(50)+" p95us="+q(95)+" p99us="+q(99)+
                    " maxus="+worst+" maxAt="+worstAt+" gt200="+late+" gt400="+veryLate);
        }
    }
    void begin(){
        start=SystemClock.elapsedRealtime();
        timed=true;
        line("BEGIN elapsed="+start+" age="+age()+" mono="+System.nanoTime());
    }
    void sample(android.os.BatteryManager bat){
        StringBuilder s=new StringBuilder("S t=").append(time()).append(" sec=").append(++second);
        for(Pulse p:stages)s.append(" ").append(p.name).append("=").append(p.delta());
        if(bat!=null){
            int ua=bat.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CURRENT_NOW);
            int q=bat.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER);
            if(ua!=Integer.MIN_VALUE)s.append(" ua=").append(ua);
            if(q!=Integer.MIN_VALUE)s.append(" uah=").append(q);
        }
        line(s.append(" frameNs=").append(frameNs).toString());
    }
    void finish(){
        timed=false;stop=SystemClock.elapsedRealtime();
        sensorMeta.end();recordTime.end();
        for(Pulse p:stages)p.end(stop-start);
        bridge.end();compression.end();dispatch.end();toRender.end();
        encode.end();decode.end();visible.end();bAge.end();bLatency.end();bVisible.end();fastToTexture.end();
        declared(encoderName,true);declared(decoderName,false);
        line("END ms="+(stop-start)+" busy="+bBusy+" skip="+bSkip+" bBytes="+bBytes+" connected="+connections+" disconnect="+drops);
    }
    static String impl(Object value){
        if(value==null)return "unknown";
        String s=value.toString().toLowerCase(Locale.ROOT);
        if(s.matches("(?:c2|omx)\\.[a-z0-9_.-]{1,55}"))return s;
        for(String test:new String[]{"hardwarevideoencoder","hardwarevideodecoder","libvpx","libaom","openh264","ffmpeg","dav1d","software","mediacodec","externalencoder","externaldecoder"})
            if(s.startsWith(test))return test;
        return "unknown";
    }
    static String mime(Object value){
        if(value==null)return "unknown";
        String s=value.toString().toLowerCase(Locale.ROOT);
        return s.matches("video/(h264|h265|av1|vp8|vp9)")?s.substring(6):"unknown";
    }
    static double val(Map<String,Object> m,String k){
        Object v=m.get(k);return v instanceof Number?((Number)v).doubleValue():-1;
    }
    // Candidate identity is only compared in this process. Keep addresses,
    // ports, SDP and ICE configuration entirely out of diagnostics.
    private Object lastPair;
    private int switches;
    private synchronized int changes(Object next){
        if(next!=null){
            if(lastPair!=null&&!lastPair.equals(next))switches++;
            lastPair=next;
        }
        return switches;
    }
    void counters(RTCStatsReport report,boolean sending,int epoch){
        Map<String,RTCStats> all=report.getStatsMap();
        RTCStats chosen=null;
        for(RTCStats row:all.values()){
            Map<String,Object> m=row.getMembers();
            if(!"video".equals(m.get("kind"))&&!"video".equals(m.get("mediaType")))continue;
            if(sending&&row.getType().equals("media-source")){
                line("SRC t="+time()+" idx="+epoch+" frames="+(long)val(m,"frames")+
                    " w="+(long)val(m,"width")+" h="+(long)val(m,"height"));
            }
            if(!row.getType().equals(sending?"outbound-rtp":"inbound-rtp"))continue;
            String key=sending?"framesEncoded":"framesDecoded";
            if(chosen==null||val(m,key)>val(chosen.getMembers(),key))chosen=row;
        }
        if(chosen==null)return;
        Map<String,Object> data=chosen.getMembers();
        RTCStats type=all.get(data.get("codecId"));
        String codec=type==null?"unknown":mime(type.getMembers().get("mimeType"));
        StringBuilder sb=new StringBuilder(sending?"TX":"RX");
        sb.append(" t=").append(time()).append(" idx=").append(epoch).append(" codec=").append(codec)
          .append(" impl=").append(impl(data.get(sending?"encoderImplementation":"decoderImplementation")));
        String[] keys=sending?new String[]{"frameWidth","frameHeight","framesEncoded","framesSent","packetsSent",
                "totalEncodeTime","totalPacketSendDelay","retransmittedPacketsSent","bytesSent","keyFramesEncoded","targetBitrate","qpSum","framesPerSecond"}:
                new String[]{"frameWidth","frameHeight","framesReceived","framesDecoded","framesDropped","framesRendered",
                "totalDecodeTime","totalProcessingDelay","jitterBufferDelay","jitterBufferEmittedCount","jitter",
                "packetsLost","packetsReceived","freezeCount","nackCount","pliCount","bytesReceived","keyFramesDecoded","framesPerSecond","qpSum"};
        for(String key:keys){
            double v=val(data,key);
            if(Double.isNaN(v)||Double.isInfinite(v)||v<0)continue;
            if(key.startsWith("total")||key.equals("jitterBufferDelay")||key.equals("jitter"))
                sb.append(" ").append(key).append("Us=").append(Math.round(v*1e6));
            else sb.append(" ").append(key).append("=").append((long)v);
        }
        if(sending){
            Object reason=data.get("qualityLimitationReason");
            sb.append(" cause=").append("none".equals(reason)?0:"cpu".equals(reason)?1:"bandwidth".equals(reason)?2:-1);
            RTCStats transport=all.get(data.get("transportId"));
            RTCStats pair=transport==null?null:all.get(transport.getMembers().get("selectedCandidatePairId"));
            if(pair!=null){
                Map<String,Object> selected=pair.getMembers();
                RTCStats local=all.get(selected.get("localCandidateId"));
                RTCStats remote=all.get(selected.get("remoteCandidateId"));
                int via=local==null||remote==null?-1:("relay".equals(local.getMembers().get("candidateType"))||
                    "relay".equals(remote.getMembers().get("candidateType"))?1:0);
                sb.append(" swaps=").append(changes(transport.getMembers().get("selectedCandidatePairId")))
                  .append(" via=").append(via);
                double rtt=val(selected,"currentRoundTripTime");
                if(rtt>=0&&rtt<60)sb.append(" rttUs=").append(Math.round(rtt*1000000));
                for(String k:new String[]{"packetsDiscardedOnSend","bytesDiscardedOnSend","packetsSent","packetsReceived"}){
                    double n=val(selected,k);
                    if(n>=0)sb.append(" pair_").append(k).append("=").append((long)n);
                }
                double available=val(pair.getMembers(),"availableOutgoingBitrate");
                if(available>0)sb.append(" available=").append((long)available);
            }
        }
        line(sb.toString());
    }
}
