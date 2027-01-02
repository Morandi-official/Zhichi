package cn.twoplay.arcade;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Surface;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.webrtc.*;
import org.webrtc.PeerConnection.*;

/** Diagnostic video sessions only, with no room or audio. Camera input is
 * restricted to two in-process peers. The USB peer takes synthetic input only. */
final class LabCall {
    final Handler main=new Handler(Looper.getMainLooper());
    final LabStats stats;
    final int width,height,hz;
    final EglBase.Context egl;
    final RtcWindow window;
    VideoSink remote;
    boolean observe=true,stamp,preview=true;
    int seedKbps;
    LabLink link;
    boolean cameraInput;
    private volatile CapturerObserver cameraSink;
    private long nextNs,lastNs;
    private int nonMonotonic;
    void onCameraFrame(VideoFrame f,boolean limit){
        CapturerObserver input=cameraSink;
        if(!cameraInput||input==null||closed||link!=null)return;
        long now=f.getTimestampNs();
        if(now<=0||now<=lastNs){nonMonotonic++;return;}
        lastNs=now;
        if(limit){
            // Use only original sensor frames. Do not play back missed slots.
            long step=1000000000L/hz;
            if(now+step/8<nextNs)return;
            if(nextNs==0||now-nextNs>=step)nextNs=now;
            nextNs+=step;
        }
        stats.source.tick();
        input.onFrameCaptured(f);
    }
    private long readAt;
    private int lastCode=-1,invalid,repeat;
    private android.graphics.Bitmap marker;
    private void sampleMark(){
        long now=System.nanoTime();
        if(!stats.timed||now<readAt)return;
        readAt=now+240000000L;
        android.view.TextureView view=window.syntheticOutput();
        if(!view.isAvailable()||view.getWidth()<64||view.getHeight()<16)return;
        if(marker==null)marker=android.graphics.Bitmap.createBitmap(160,90,android.graphics.Bitmap.Config.ARGB_8888);
        if(view.getBitmap(marker)==null){invalid++;return;}
        int bits=0;
        for(int j=0;j<20;j++){
            int a=Color.red(marker.getPixel(j*8+4,4)),b=Color.red(marker.getPixel(j*8+4,12));
            if(Math.abs(a-b)<115){invalid++;return;}
            if(a>b)bits|=1<<j;
        }
        int code=bits&65535;
        if((bits>>16)!=(link==null?10:LabLink.check(code))){invalid++;return;}
        if(code==lastCode){repeat++;return;}
        lastCode=code;
        if(link!=null){
            int delta=(link.millis(now)-code)&65535;
            if(delta>30000){invalid++;return;}
            stats.visible.observedMs(delta);
        }else stats.visible.leave(code,now);
        LabStats.line("PROBE t="+stats.time()+" mono="+now+" code="+code);
    }
    final Runnable first;
    final Runnable error;
    final Paint paint=new Paint();
    final int[] colors={0xff357ece,0xff2b9e96,0xffeed7a6,0xff86448b};
    final Side sourcePeer=new Side(true),targetPeer=new Side(false);
    PeerConnectionFactory factory;
    VideoSource source;
    VideoTrack video;
    SurfaceTextureHelper texture;
    Surface surface;
    RtpSender sender;
    volatile boolean closed;
    int frame;
    long origin;
    boolean seen;
    LabCall(LabStats counters,EglBase.Context egl,RtcWindow window,int w,int h,int fps,Runnable first,Runnable error){
        this.stats=counters;this.egl=egl;this.window=window;
        remote=window.remote();width=w;height=h;hz=fps;this.first=first;this.error=error;
    }
    void start(boolean host){
        if(cameraInput&&(link!=null||stamp))throw new IllegalArgumentException();
        factory=PeerConnectionFactory.builder()
            .setFieldTrials("WebRTC-JitterEstimatorConfig/nack_count_timeout:8000ms/")
            .setVideoEncoderFactory(observe?LabFactories.encoder(egl,stats):new DefaultVideoEncoderFactory(egl,true,true))
            .setVideoDecoderFactory(observe?LabFactories.decoder(egl,stats):new DefaultVideoDecoderFactory(egl))
            .createPeerConnectionFactory();
        if(stamp)window.remoteUpdate=()->{stats.display.tick();sampleMark();};
        source=factory.createVideoSource(false);
        video=factory.createVideoTrack("lab-video",source);
        if(preview)video.addSink(window.local());
        sourcePeer.open(targetPeer);
        if(link==null)targetPeer.open(sourcePeer);
        sender=sourcePeer.peer.addTrack(video,Collections.singletonList("lab"));
        if(!host&&link==null){
            targetPeer.peer.addTransceiver(MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO,
                new RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.RECV_ONLY));
        }
        sourcePeer.preferAvc();
        if(link==null)targetPeer.preferAvc();
        if(seedKbps>0){
            // Local A/B only. Set an initial estimate once, leaving both
            // bounds unset and the regular congestion controller in charge.
            int bps=Math.min(seedKbps*1000,height>=1080?3000000:1800000);
            boolean ok=sourcePeer.peer.setBitrate(null,bps,null);
            LabStats.line("SEED bps="+bps+" ok="+(ok?1:0)+" age="+stats.age());
        }
        if(host||link==null)(host?sourcePeer:targetPeer).offer();
        if(cameraInput){
            CapturerObserver input=source.getCapturerObserver();
            input.onCapturerStarted(true);
            cameraSink=input;
            return;
        }
        texture=SurfaceTextureHelper.create("LabSynthetic",egl);
        texture.setTextureSize(width,height);
        surface=new Surface(texture.getSurfaceTexture());
        CapturerObserver sink=source.getCapturerObserver();
        sink.onCapturerStarted(true);
        texture.startListening(f->{
            if(closed)return;
            stats.texture.tick();
            stats.source.tick();sink.onFrameCaptured(f);
        });
        origin=SystemClock.uptimeMillis();draw.run();
    }
    void accept(SessionDescription desc){
        if(closed||link==null)return;
        sourcePeer.peer.setRemoteDescription(sourcePeer.new Step(desc,true),desc);
    }
    private final Runnable draw=new Runnable(){
        @Override public void run(){
            if(closed)return;
            try{
                long now=SystemClock.uptimeMillis();
                int n=Math.max(frame,(int)((now-origin)*hz/1000L));
                long created=System.nanoTime();
                int code=link==null?n&65535:link.millis(created);
                if(stamp&&stats.timed&&link==null)stats.visible.enter(code,created);
                Canvas c=surface.lockHardwareCanvas();
                try{
                    c.drawColor(0xff112235);
                    for(int j=0;j<50;j++){
                        paint.setColor(colors[j%4]);
                        int x=(j*283+n*(2+j%8))%(width+160)-160,y=j*167%height;
                        c.drawRect(x,y,x+85+j%5*15,y+30+j%8*10,paint);
                    }
                    int markerCode=((link==null?10:LabLink.check(code))<<16)|code;
                    for(int j=0;j<20;j++){
                        boolean on=((markerCode>>j)&1)==1;
                        paint.setColor(on?Color.WHITE:Color.BLACK);
                        c.drawRect(j*width/20f,0,(j+1)*width/20f,height/10f,paint);
                        paint.setColor(on?Color.BLACK:Color.WHITE);
                        c.drawRect(j*width/20f,height/10f,(j+1)*width/20f,height/5f,paint);
                    }
                }finally{surface.unlockCanvasAndPost(c);}
                frame=n+1;
                main.postAtTime(this,Math.max(SystemClock.uptimeMillis()+1,origin+frame*1000L/hz));
            }catch(RuntimeException e){if(!closed)error.run();}
        }
    };
    void configure(boolean sharing){
        if(closed||sender==null)return;
        RtpParameters p=sender.getParameters();
        if(p==null||p.encodings.isEmpty())return;
        RtpParameters.Encoding enc=p.encodings.get(0);
        p.degradationPreference=RtpParameters.DegradationPreference.MAINTAIN_FRAMERATE;
        enc.maxFramerate=hz;
        int max=height>=1080?(hz>30?6200000:3600000):(hz>30?3200000:1900000);
        enc.maxBitrateBps=sharing?max*4/5:max;
        enc.scaleResolutionDownBy=1.0;
        LabStats.line("PLAN success="+(sender.setParameters(p)?1:0)+" share="+(sharing?1:0)+" rate="+hz);
    }
    void sample(int n){
        if(closed)return;
        if(link!=null){
            sourcePeer.peer.getStats(s->{
                if(!closed){stats.counters(s,true,n);stats.counters(s,false,n);}
            });
            return;
        }
        sourcePeer.peer.getStats(s->{if(!closed)stats.counters(s,true,n);});
        targetPeer.peer.getStats(s->{if(!closed)stats.counters(s,false,n);});
    }
    private final class Side implements PeerConnection.Observer{
        final boolean upstream;
        Side other;
        PeerConnection peer;
        VideoTrack incoming;
        boolean ready,localSet,iceDone,sentDescription;
        final ArrayList<IceCandidate> pending=new ArrayList<>();
        final VideoSink sink=f->{
            if(closed)return;
            stats.decoded.tick();
            remote.onFrame(f);
            if(!seen){seen=true;main.post(()->{if(!closed)first.run();});}
        };
        Side(boolean upstream){this.upstream=upstream;}
        void open(Side other){
            this.other=other;
            RTCConfiguration config=new RTCConfiguration(link==null?Collections.emptyList():
                Collections.singletonList(link.server()));
            if(link!=null)config.iceTransportsType=IceTransportsType.RELAY;
            config.sdpSemantics=SdpSemantics.UNIFIED_PLAN;
            config.bundlePolicy=BundlePolicy.MAXBUNDLE;
            config.rtcpMuxPolicy=RtcpMuxPolicy.REQUIRE;
            if(link==null)config.continualGatheringPolicy=ContinualGatheringPolicy.GATHER_CONTINUALLY;
            peer=factory.createPeerConnection(config,this);
            if(peer==null)throw new IllegalStateException();
            peer.setAudioRecording(false);
        }
        void offer(){peer.createOffer(new Step(null,false),new MediaConstraints());}
        final class Step implements SdpObserver {
            final SessionDescription description;
            final boolean remote;
            Step(SessionDescription d,boolean r){description=d;remote=r;}
            @Override public void onCreateSuccess(SessionDescription d){
                main.post(()->{if(!closed)peer.setLocalDescription(new Step(d,false),d);});
            }
            @Override public void onSetSuccess(){
                main.post(()->{
                    if(closed)return;
                    if(!remote){
                        if(link!=null){localSet=true;sendWhenReady();return;}
                        other.peer.setRemoteDescription(other.new Step(description,true),description);
                        return;
                    }
                    ready=true;
                    for(IceCandidate c:pending)peer.addIceCandidate(c);
                    pending.clear();
                    if((!upstream||link!=null)&&incoming==null){
                        for(RtpReceiver receiver:peer.getReceivers()){
                            MediaStreamTrack track=receiver.track();
                            if(track instanceof VideoTrack){incoming=(VideoTrack)track;incoming.addSink(sink);break;}
                        }
                    }
                    if(description.type==SessionDescription.Type.OFFER){
                        preferAvc();
                        peer.createAnswer(new Step(null,false),new MediaConstraints());
                    }else configure(false);
                });
            }
            @Override public void onCreateFailure(String ignored){main.post(error);}
            @Override public void onSetFailure(String ignored){main.post(error);}
        }
        private void sendWhenReady(){
            if(closed||link==null||!localSet||!iceDone||sentDescription)return;
            SessionDescription d=peer.getLocalDescription();
            if(d==null){error.run();return;}
            sentDescription=true;
            link.send(d);
        }
        @Override public void onIceCandidate(IceCandidate c){
            if(link!=null)return;
            main.post(()->{
                if(closed)return;
                if(other.ready)other.peer.addIceCandidate(c);
                else if(other.pending.size()<96)other.pending.add(c);
            });
        }
        @Override public void onConnectionChange(PeerConnectionState state){
            main.post(()->{
                if(closed)return;
                if(state==PeerConnectionState.CONNECTED){stats.connections++;if(upstream)configure(false);}
                if(state==PeerConnectionState.DISCONNECTED)stats.drops++;
                if(state==PeerConnectionState.FAILED){stats.drops++;error.run();}
            });
        }
        @Override public void onSignalingChange(SignalingState state){}
        @Override public void onIceConnectionChange(IceConnectionState state){}
        @Override public void onIceConnectionReceivingChange(boolean receiving){}
        @Override public void onIceGatheringChange(IceGatheringState state){
            if(link!=null&&state==IceGatheringState.COMPLETE)
                main.post(()->{iceDone=true;sendWhenReady();});
        }
        @Override public void onIceCandidatesRemoved(IceCandidate[] candidates){}
        @Override public void onAddStream(MediaStream stream){}
        @Override public void onRemoveStream(MediaStream stream){}
        @Override public void onDataChannel(DataChannel channel){}
        @Override public void onRenegotiationNeeded(){}

        private void preferAvc(){
            try {
                // Keep feedback, RTX and all alternate codecs negotiated.
                List<RtpCapabilities.CodecCapability> list=new ArrayList<>(
                        factory.getRtpSenderCapabilities(MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO).codecs);
                Collections.sort(list,(a,b)->Integer.compare(rank(a),rank(b)));
                for (RtpTransceiver t:peer.getTransceivers()) {
                    if (t.getMediaType()==MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO) t.setCodecPreferences(list);
                }
            } catch(RuntimeException ignored) { /* negotiate the platform's default order */ }
        }
        void stop(){
            if(incoming!=null)incoming.removeSink(sink);
            if(peer!=null){peer.close();peer.dispose();}
            pending.clear();
        }
    }
    private static int rank(RtpCapabilities.CodecCapability item){
        if (!"H264".equalsIgnoreCase(item.name)) return 2;
        return item.parameters!=null && "1".equals(item.parameters.get("packetization-mode"))?0:1;
    }
    void stop(){
        if(closed)return;
        closed=true;cameraSink=null;main.removeCallbacks(draw);
        if(link!=null)link.stop();
        if(cameraInput)LabStats.line("PROBE kind=sourcepts rejected="+nonMonotonic);
        if(stamp){
            window.remoteUpdate=null;
            if(marker!=null)marker.recycle();
            LabStats.line("MARK invalid="+invalid+" repeated="+repeat);
        }
        if(texture!=null)texture.stopListening();
        if(surface!=null)surface.release();
        if(texture!=null)texture.dispose();
        if(source!=null)source.getCapturerObserver().onCapturerStopped();
        targetPeer.stop();sourcePeer.stop();
        if(video!=null)video.dispose();
        if(source!=null)source.dispose();
        if(factory!=null)factory.dispose();
    }
}
