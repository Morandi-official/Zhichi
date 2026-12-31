package cn.twoplay.arcade;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.MediaCodecInfo;
import android.util.Size;
import android.graphics.BitmapFactory;
import android.os.ResultReceiver;
import android.os.SystemClock;
import android.view.Surface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.FrameLayout;

import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONArray;
import org.json.JSONObject;
import org.webrtc.EglBase;
import org.webrtc.VideoSink;

/**
 * Isolated emulator-only activity. The native library, EGL texture layer,
 * microphone, Camera2 session, codecs, SDP, ICE and RTP are real. Signaling
 * is exchanged in-process. No relay credentials, persistent profiles or
 * application assets are used. Never included in a distributed APK.
 */
public final class RtcProbe extends Activity {
    private static final String TAG="RtcProof";
    private final Handler ui=new Handler(Looper.getMainLooper());
    private EglBase egl;
    private WebView view;
    private RtcWindow window;
    private final RtcEngine[] peers=new RtcEngine[2];
    private boolean refused,finished,stopping,soak;
    private int round,up,down,off,opened,stats,shown,encoded,decoded,phase;
    private boolean picture,voice;
    private final AtomicInteger captured=new AtomicInteger(),received=new AtomicInteger();

    private final Intervals inputGaps=new Intervals(),decodedGaps=new Intervals();
    private static final class Intervals {
        private long last,max;
        private int n,slow,stalls;
        private boolean recording;
        synchronized void start(){last=max=n=slow=stalls=0;recording=true;}
        synchronized void add(){
            if(!recording)return;
            long now=android.os.SystemClock.elapsedRealtime();
            if(last!=0){long gap=now-last;max=Math.max(max,gap);if(gap>=200)slow++;if(gap>=400)stalls++;}
            last=now;n++;
        }
        synchronized String stop(){recording=false;return n+" max="+max+" ge200="+slow;}
        synchronized String total(){
            long gap=last>0?SystemClock.elapsedRealtime()-last:0;
            return " n="+n+" maxMs="+Math.max(max,gap)+" ge200="+slow+" ge400="+stalls;
        }
    }

    // CI allows only bounded, ASCII MEASURE records. No camera identifiers,
    // implementation names, hardware IDs, exception strings or frames.
    private static void cap(String text){
        if(text.length()<=152&&text.matches("[a-zA-Z0-9 .,=_-]+"))Log.i(TAG,"MEASURE "+text);
    }
    @SuppressWarnings("deprecation")
    private void environment(){
        try{
            android.os.PowerManager p=getSystemService(android.os.PowerManager.class);
            android.app.ActivityManager a=getSystemService(android.app.ActivityManager.class);
            cap("env api="+android.os.Build.VERSION.SDK_INT+" cpus="+Runtime.getRuntime().availableProcessors()
                    +" lowRam="+a.isLowRamDevice()+" powerSave="+p.isPowerSaveMode()
                    +" thermal="+(android.os.Build.VERSION.SDK_INT>=29?p.getCurrentThermalStatus():-1)
                    +" accelerated="+view.isHardwareAccelerated());
            android.view.Display d=android.os.Build.VERSION.SDK_INT>=30?getDisplay():getWindowManager().getDefaultDisplay();
            android.view.Display.Mode m=d.getMode();
            float peak=0;
            for(android.view.Display.Mode s:d.getSupportedModes())
                if(s.getPhysicalWidth()==m.getPhysicalWidth()&&s.getPhysicalHeight()==m.getPhysicalHeight())
                    peak=Math.max(peak,s.getRefreshRate());
            cap("display w="+m.getPhysicalWidth()+" h="+m.getPhysicalHeight()
                    +" density="+getResources().getDisplayMetrics().densityDpi
                    +" appMilliHz="+Math.round(d.getRefreshRate()*1000)
                    +" modeMilliHz="+Math.round(m.getRefreshRate()*1000)+" maxMilliHz="+Math.round(peak*1000));
        }catch(RuntimeException unavailable){cap("env unavailable=1");}
        try{
            android.hardware.camera2.CameraManager manager=getSystemService(android.hardware.camera2.CameraManager.class);
            String[] cameras=manager.getCameraIdList();
            cap("cameraCount="+cameras.length);
            for(int i=0;i<cameras.length;i++){
                try{camera(i,manager.getCameraCharacteristics(cameras[i]));}
                catch(Exception unavailable){cap("lens n="+i+" unavailable=1");}
            }
        }catch(Exception unavailable){cap("cameraCount=-1");}
        try{codecs();}catch(RuntimeException unavailable){cap("codecCount=-1");}
    }
    private static void camera(int n,CameraCharacteristics c){
        Integer f=c.get(CameraCharacteristics.LENS_FACING);
        String face=f==null?"unknown":f==CameraCharacteristics.LENS_FACING_FRONT?"front":
            f==CameraCharacteristics.LENS_FACING_BACK?"back":"external";
        android.util.Range<Integer>[] rates=c.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
        cap("lens n="+n+" facing="+face+" level="+c.get(CameraCharacteristics.INFO_SUPPORTED_HARDWARE_LEVEL)
                +" aeCount="+(rates==null?-1:rates.length));
        // Normal AE ranges are camera-wide. Do not infer 1080p60 from AE
        // alone, nor from a constrained high-speed session the app never uses.
        String row="";
        if(rates!=null)for(android.util.Range<Integer> r:rates){
            if(row.length()>90){cap("ae n="+n+" fps="+row);row="";}
            row+=(row.isEmpty()?"":",")+r.getLower()+"-"+r.getUpper();
        }
        if(!row.isEmpty())cap("ae n="+n+" fps="+row);
        StreamConfigurationMap map=c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
        Size[] sizes=map==null?null:map.getOutputSizes(android.graphics.SurfaceTexture.class);
        if(sizes==null){cap("texture n="+n+" available=-1");return;}
        Size best=null,hd=null,full=null;
        for(Size s:sizes){
            int w=s.getWidth(),h=s.getHeight();
            if(w==1920&&h==1080)full=s;
            if(w==1280&&h==720)hd=s;
            if(w>=h&&w<=1920&&h<=1080&&h>=144&&((w|h)&1)==0
                    &&(best==null||w*h>best.getWidth()*best.getHeight()))best=s;
        }
        stream(n,map,full,1920,1080);
        stream(n,map,hd,1280,720);
        if(best!=null&&best!=full&&best!=hd)stream(n,map,best,best.getWidth(),best.getHeight());
    }
    private static void stream(int n,StreamConfigurationMap map,Size s,int w,int h){
        long ns=-1;
        if(s!=null)try{
            ns=map.getOutputMinFrameDuration(android.graphics.SurfaceTexture.class,s);
        }catch(RuntimeException ignored){}
        // A zero min duration means absent timing metadata, not infinite FPS.
        cap("texture n="+n+" w="+w+" h="+h+" present="+(s!=null)
                +" minNs="+ns+" durationMilliFps="+(ns>0?Math.round(1e12/ns):-1));
    }
    private static void codecs(){
        MediaCodecInfo[] entries=new android.media.MediaCodecList(
                android.media.MediaCodecList.REGULAR_CODECS).getCodecInfos();
        int count=0,hwEnc=0,hwDec=0;
        for(MediaCodecInfo entry:entries){
            if(android.os.Build.VERSION.SDK_INT>=29&&entry.isAlias())continue;
            for(String mime:entry.getSupportedTypes()){
                String codec;
                switch(mime){
                    case "video/avc":codec="avc";break;
                    case "video/x-vnd.on2.vp8":codec="vp8";break;
                    case "video/x-vnd.on2.vp9":codec="vp9";break;
                    case "video/av01":codec="av1";break;
                    case "video/hevc":codec="hevc";break;
                    default:continue;
                }
                boolean enc=entry.isEncoder();
                String impl=android.os.Build.VERSION.SDK_INT<29?"unknown":entry.isHardwareAccelerated()?"hw":
                        entry.isSoftwareOnly()?"sw":"unknown";
                if("hw".equals(impl)){if(enc)hwEnc++;else hwDec++;}
                int n=count++;
                String prefix="codec n="+n+" kind="+codec+" dir="+(enc?"enc":"dec")+" impl="+impl;
                try{
                    MediaCodecInfo.CodecCapabilities c=entry.getCapabilitiesForType(mime);
                    MediaCodecInfo.VideoCapabilities v=c.getVideoCapabilities();
                    boolean surface=false;
                    for(int color:c.colorFormats)if(color==MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)surface=true;
                    cap(prefix+" surface="+surface+" instances="+c.getMaxSupportedInstances()
                            +" fhd30="+v.areSizeAndRateSupported(1920,1080,30)
                            +" fhd60="+v.areSizeAndRateSupported(1920,1080,60)
                            +" hd60="+v.areSizeAndRateSupported(1280,720,60));
                    if(!v.isSizeSupported(1920,1080))continue;
                    double limit=v.getSupportedFrameRatesFor(1920,1080).getUpper();
                    android.util.Range<Double> estimated=null;
                    try{estimated=v.getAchievableFrameRatesFor(1920,1080);}catch(RuntimeException ignored){}
                    cap("codecRate n="+n+" fhdMax="+Math.round(limit)
                            +" estimatedLow="+(estimated==null?-1:Math.round(estimated.getLower()))
                            +" estimatedHigh="+(estimated==null?-1:Math.round(estimated.getUpper()))
                            +" portrait60="+v.areSizeAndRateSupported(1080,1920,60));
                }catch(RuntimeException unavailable){cap(prefix+" unavailable=1");}
            }
        }
        cap("codecCount="+count+" hwEncEntries="+hwEnc+" hwDecEntries="+hwDec);
    }
    // App callbacks during the live call, distinct from the active display
    // mode and the independent capture, RTP and video presentation counters.
    private void sampleVsync(){
        final android.view.Choreographer clock=android.view.Choreographer.getInstance();
        clock.postFrameCallback(new android.view.Choreographer.FrameCallback(){
            long start=-1,prev,max;
            int intervals;
            @Override public void doFrame(long ns){
                if(finished||stopping)return;
                if(start<0)start=ns;
                else{intervals++;max=Math.max(max,ns-prev);}
                prev=ns;
                if(ns-start<2500000000L){clock.postFrameCallback(this);return;}
                cap("vsync intervals="+intervals+" spanMs="+Math.round((ns-start)/1e6)
                        +" observedMilliHz="+Math.round(intervals*1e12/(ns-start))+" maxGapMs="+Math.round(max/1e6));
            }
        });
    }

    // This counter runs only inside the measured window, independently of
    // the startup, camera toggle, view replacement and shutdown checks.
    // One callback corresponds to a delivered track frame, not a panel vsync.
    // Keep actual buffer sizes (before display rotation), never pixel data.
    private static final class TrackRate {
        private final int[] sizes=new int[16],counts=new int[16];
        private int distinct,other,portrait,n;
        private long start,end;
        synchronized void start(){
            distinct=other=portrait=n=0;
            end=0;start=SystemClock.elapsedRealtimeNanos();
        }
        synchronized void take(org.webrtc.VideoFrame frame){
            if(start==0||end!=0)return;
            n++;
            org.webrtc.VideoFrame.Buffer b=frame.getBuffer();
            int w=b.getWidth(),h=b.getHeight();
            if(frame.getRotation()%180==0?h>w:w>h)portrait++;
            int key=(w<<16)|h;
            for(int i=0;i<distinct;i++)if(key==sizes[i]){counts[i]++;return;}
            if(distinct==sizes.length){other++;return;}
            sizes[distinct]=key;counts[distinct++]=1;
        }
        synchronized void stop(){end=SystemClock.elapsedRealtimeNanos();}
        void report(String stage,String run){
            // The open and close instants are independent of callbacks.
            // Count all events in this window, including any final silence.
            rate(stage,run,n,end-start);
            for(int i=0;i<distinct;i++)cap("pixels stage="+stage+" run="+run+" w="+(sizes[i]>>>16)
                    +" h="+(sizes[i]&65535)+" frames="+counts[i]);
            cap("pixels stage="+stage+" run="+run+" portrait="+portrait+" other="+other);
        }
    }
    private static void rate(String stage,String run,long frames,long elapsedNs){
        if(elapsedNs<=0||frames<0){cap("rate stage="+stage+" run="+run+" unavailable=1");return;}
        long fps=Math.round(frames*1e12/elapsedNs);
        cap("rate stage="+stage+" run="+run+" frames="+frames+" spanUs="+Math.round(elapsedNs/1e3)
                +" milliFps="+fps+" gap60MilliFps="+Math.max(0,60000-fps));
    }
    private final TrackRate localRate=new TrackRate(),remoteRate=new TrackRate();
    private long panelStart;
    private int panelFrames;
    private PanelTap panelTap;
    // Short test only. Layout disables local preview, so the sole visible
    // TextureView outside the WebView is the remote sink. Preserve ownership.
    private final class PanelTap implements android.view.TextureView.SurfaceTextureListener {
        final android.view.TextureView tv;
        final android.view.TextureView.SurfaceTextureListener original;
        PanelTap(android.view.TextureView v){
            tv=v;original=v.getSurfaceTextureListener();v.setSurfaceTextureListener(this);
        }
        void close(){if(tv.getSurfaceTextureListener()==this)tv.setSurfaceTextureListener(original);}
        public void onSurfaceTextureAvailable(android.graphics.SurfaceTexture s,int w,int h){original.onSurfaceTextureAvailable(s,w,h);}
        public void onSurfaceTextureSizeChanged(android.graphics.SurfaceTexture s,int w,int h){original.onSurfaceTextureSizeChanged(s,w,h);}
        public boolean onSurfaceTextureDestroyed(android.graphics.SurfaceTexture s){return original.onSurfaceTextureDestroyed(s);}
        public void onSurfaceTextureUpdated(android.graphics.SurfaceTexture s){
            original.onSurfaceTextureUpdated(s);
            if(panelTap==this&&tv.isShown())panelFrames++;
        }
    }
    private void watchPanel(android.view.View node){
        if(node==view||panelTap!=null||!node.isShown())return;
        if(node instanceof android.view.TextureView){
            android.view.TextureView tv=(android.view.TextureView)node;
            if(tv.getSurfaceTextureListener()!=null)panelTap=new PanelTap(tv);
        }else if(node instanceof android.view.ViewGroup){
            android.view.ViewGroup g=(android.view.ViewGroup)node;
            for(int i=0;i<g.getChildCount();i++)watchPanel(g.getChildAt(i));
        }
    }
    // Only in this test APK: read our own RtcCamera's monotonic input
    // counter twice. Never inspect platform internals or modify the engine.
    private RtcCamera source;
    private long sourceFrom,sourceBefore;
    private void startRates(){
        source=null;
        try{
            java.lang.reflect.Field field=RtcEngine.class.getDeclaredField("camera");
            field.setAccessible(true);
            source=(RtcCamera)field.get(peers[0]);
        }catch(ReflectiveOperationException|RuntimeException unavailable){source=null;}
        panelFrames=0;
        if(!soak)watchPanel(stage);
        sourceBefore=source==null?0:source.frames();
        sourceFrom=panelStart=SystemClock.elapsedRealtimeNanos();
        localRate.start();remoteRate.start();
    }
    private void stopRates(Bundle summary){
        localRate.stop();remoteRate.stop();
        long end=SystemClock.elapsedRealtimeNanos();
        long raw=source==null?-1:source.frames()-sourceBefore;
        source=null;
        String run=soak?"soak":"pair"+round;
        rate("camera2",run,raw,end-sourceFrom);
        if(soak){
            // The player starts on its first TextureView update. That update
            // is the left boundary, not a completed interval. Include the
            // final gap to END; don't use the nominal 600 s or binder time.
            long panel=summary.getInt("panelTotal",-1);
            rate("popup",run,panel-1,1000000L*summary.getLong("ms",-1));
        }else if(panelTap!=null){
            panelTap.close();panelTap=null;
            rate("display",run,panelFrames,end-panelStart);
        }else cap("rate stage=display unavailable=1");
        localRate.report("localTrack",run);remoteRate.report("decoded",run);
    }

    private boolean granted(String name){return checkSelfPermission(name)==PackageManager.PERMISSION_GRANTED;}
    private static JSONObject fields(Object... args) {
        JSONObject o=new JSONObject();
        try { for (int i=0;i<args.length;i+=2) o.put((String)args[i],args[i+1]); }
        catch(Exception e){throw new AssertionError(e);}
        return o;
    }

    private boolean compare;
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        compare=getIntent().getBooleanExtra("rotationAB",false);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout root=stage=new FrameLayout(this);
        view=new WebView(this);
        root.addView(view,new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        refused=!granted(Manifest.permission.CAMERA)||!granted(Manifest.permission.RECORD_AUDIO);
        soak=!refused&&getIntent().getBooleanExtra("soak",false);
        ui.postDelayed(()->fail("watchdog"),refused?15000:soak?(compare?CarHome.AB_DURATION:CarHome.DURATION)+70000:113000);
        view.post(this::begin);
    }

    private void begin(){
        if (finished) return;
        round++;
        up=down=off=opened=stats=shown=encoded=decoded=phase=0;
        picture=voice=stopping=false;
        captured.set(0);received.set(0);
        if(!refused&&round==1)environment();
        RtcEngine.initialize(this);
        egl=EglBase.create();
        if (!refused) {
            window=new RtcWindow(view,egl.getEglBaseContext());
            window.layout(fields("x",0,"y",0,"w",1,"h",1,"left",0,"top",0,"right",1,
                    "bottom",1,"local",soak,"remote",true,"mirror",false,
                    "mx",.64,"my",.05,"mw",.30,"mh",.24));
            window.meter(true);
        }
        final VideoSink preview=soak?window.local():null;
        for (int i=0;i<(refused?1:2);i++){
            final int index=i;
            VideoSink local=f->{if(index==0){
                localRate.take(f);inputGaps.add();captured.incrementAndGet();
                if(preview!=null)preview.onFrame(f);
            }};
            VideoSink remote=f->{
                if(index==1) {
                    remoteRate.take(f);decodedGaps.add();received.incrementAndGet();
                    window.remote().onFrame(f);
                }
            };
            peers[i]=new RtcEngine(this,egl.getEglBaseContext(),local,remote,new Peer(index));
        }
        if (!refused) {
            // Only one physical microphone and one camera. The two roles
            // exchange on the second negotiation, reusing the same lens.
            peers[1].start(round==2,new JSONArray(),fields("video",false,"mute",true,
                    "volume",0.2,"stats",true,"height",1080));
        }
        peers[0].start(round==1,new JSONArray(),fields("video",true,"front",true,
                "mute",false,"volume",0.1,"height",1080,"stats",true));
        if(!refused) ui.postDelayed(this::check,1250);
    }
    private final class Peer implements RtcEngine.Listener {
        final int index;
        Peer(int i){index=i;}
        @Override public void event(String op,JSONObject data){
            if (finished||stopping) return;
            if (refused) {
                if ("failure".equals(op)&&"permission".equals(data.optString("reason"))) phase=1;
                else fail("permission");
                return;
            }
            switch(op){
                case "offer":case "answer":case "ice":
                    if (data.toString().length()>("ice".equals(op)?4096:48000)) {fail("oversize");break;}
                    peers[1-index].signal(op,data);
                    break;
                case "connected":up|=1<<index;break;
                case "picture":if(index==1)picture=true;break;
                case "voice":if(index==1)voice=true;break;
                case "failure":fail("engine-"+index+"-"+data.optString("reason"));break;
                case "camera":
                    if (index==0) {
                        if (data.optBoolean("video")){
                            opened++;
                            Log.i(TAG,"MEASURE camera height="+data.optInt("height")+" nominal="+data.optInt("fps"));
                        }
                        else off++;
                    }
                    break;
                case "stats":
                    for(java.util.Iterator<String> keys=data.keys();keys.hasNext();){
                        String k=keys.next();
                        if(!k.startsWith("c") || !(data.opt(k) instanceof Number)) {
                            fail("stats-shape");return;
                        }
                    }
                    if(index==0 && data.optDouble("cSrcFps",0)>0 && data.optDouble("cTxFps",0)>0) {
                        if((stats&1)==0)cap("capture w="+data.optInt("cCamW",-1)+" h="+data.optInt("cCamH",-1)
                                +" srcFps="+data.optInt("cSrcFps",-1)+" nominal="+data.optInt("cCamFps",-1)
                                +" txTarget="+data.optInt("cWantFps",-1));
                        if((stats&1)==0)cap("active txCodec="+data.optInt("cTxCodec")+" txHw="+data.optInt("cTxHw")
                                +" srcFps="+data.optInt("cSrcFps")+" txFps="+data.optInt("cTxFps")
                                +" w="+data.optInt("cTxW")+" h="+data.optInt("cTxH"));
                        stats|=1;encoded=data.optInt("cTxCodec");
                        if (soak) {
                            txHeight=Math.min(data.optInt("cTxW"),data.optInt("cTxH"));
                            txFps=data.optInt("cTxFps");hw=data.optInt("cTxHw");
                        }
                        if (phase==6) Log.i(TAG,"MEASURE tx height="+data.optInt("cTxH")+" fps="+data.optInt("cTxFps")+" hw="+data.optInt("cTxHw"));
                    }
                    if(index==1 && data.optDouble("cRxFps",0)>0) {
                        if((stats&2)==0)cap("active rxCodec="+data.optInt("cRxCodec")+" rxHw="+data.optInt("cRxHw")
                                +" rxFps="+data.optInt("cRxFps")+" w="+data.optInt("cRxW")+" h="+data.optInt("cRxH"));
                        stats|=2;decoded=data.optInt("cRxCodec");
                    }
                    break;
                default:break;
            }
        }
        @Override public void released(){
            peers[index]=null;
            down|=1<<index;
            if (finished) return;
            if (refused) {
                if(phase!=1){fail("missing-refusal");return;}
                clear();
                finished=true;
                Log.i(TAG,"PASS denied permissions");
                finish();
            } else if (down==3) {
                clear();
                if (!stopping) {fail("early-release");return;}
                if (soak){
                    finished=true;
                    Log.i(TAG,compare?"PASS native rotation comparison 16 turns":"PASS native car soak 600s two peers 38 rotations return and teardown");
                    finish();
                }else if (round==1) ui.postDelayed(RtcProbe.this::begin,1200);
                else {
                    finished=true;
                    Log.i(TAG,"PASS native pair Camera2 EGL audio video restart teardown");
                    finish();
                }
            }
        }
    }
    // Keep both native peers and their media tracks alive while the app view
    // changes parents, then output to the player/reader Surface and back.
    private FrameLayout stage;
    private int playerFrames;
    private android.view.TextureView external;
    private void reparent(){
        FrameLayout parent=(FrameLayout)view.getParent();
        FrameLayout host=new FrameLayout(this);
        stage.addView(host,new FrameLayout.LayoutParams(-1,-1));
        parent.removeView(view);
        host.addView(view,new FrameLayout.LayoutParams(-1,-1));
        if(parent!=stage)stage.removeView(parent);
        shown=0;received.set(0);
    }
    private void inPlayer(){
        playerFrames=0;
        external=new android.view.TextureView(this);
        external.setSurfaceTextureListener(new android.view.TextureView.SurfaceTextureListener(){
            public void onSurfaceTextureAvailable(android.graphics.SurfaceTexture s,int w,int h){
                if(!finished&&window!=null)window.musicSurface(new android.view.Surface(s),w,h);
            }
            public void onSurfaceTextureSizeChanged(android.graphics.SurfaceTexture s,int w,int h){}
            public boolean onSurfaceTextureDestroyed(android.graphics.SurfaceTexture s){return true;}
            public void onSurfaceTextureUpdated(android.graphics.SurfaceTexture s){playerFrames++;}
        });
        stage.addView(external,new FrameLayout.LayoutParams(196,248));
    }
    // Pair-only synthetic bytes over the production negotiated SCTP lane.
    // Timestamp from sender enqueue through the guest's validated callback.
    // No WebCodecs playback, camera pixels, user media or room credentials.
    private MusicProof musicProof;
    private final class MusicProof implements MusicLane.Sink,Runnable {
        private final MusicLane host=peers[0].music,guest=peers[1].music;
        private final String sid="1000000000000000000000000000000"+round;
        private final int[] delays=new int[1024];
        private final long start=SystemClock.elapsedRealtime();
        private long due,renew,lastAck;
        private int offered,received,highest,invalid,late,requested=-1;
        private boolean closed,confirmed;
        @Override public void run(){
            if(finished||stopping||phase!=6||closed)return;
            long now=SystemClock.elapsedRealtime();
            if(now>=renew){
                host.scope(sid,null,0,false);
                guest.scope(sid,this,0,false);
                renew=now+400;
            }
            int hz=host.rate();
            confirmed|=host.live();
            if(hz<=0){ui.postDelayed(this,25);return;}
            int repair=host.key();
            boolean idr=repair!=requested||offered%60==0;
            requested=repair;
            // A small multi-fragment packet, with occasional larger bursts.
            // Never catch up with a train of stale access units.
            java.nio.ByteBuffer b=java.nio.ByteBuffer.allocate(idr?12000:2048);
            b.putInt(0x4d555331).putInt(++offered).putLong(now);
            b.putInt(b.capacity()-4,offered^0x5a5a);
            host.publish(sid,b.array(),1280,720,hz,idr,0);
            long at=SystemClock.uptimeMillis();
            due=Math.max(at*1000,due)+1000000L/hz;
            ui.postAtTime(this,due/1000);
        }
        @Override public synchronized void show(String session,byte[] packet){
            if(closed)return;
            long now=SystemClock.elapsedRealtime();
            if(!sid.equals(session)||packet==null||packet.length<47){invalid++;return;}
            java.nio.ByteBuffer b=java.nio.ByteBuffer.wrap(packet);
            int seq=b.getInt(21),number=b.getInt(35);
            long ms=now-b.getLong(39);
            if(number<=highest||ms<0||b.getInt(31)!=0x4d555331||
                    packet.length!=(b.get(25)==1?12031:2079)||
                    b.getInt(packet.length-4)!=(number^0x5a5a)||received>=delays.length){
                invalid++;return;
            }
            highest=number;
            delays[received++]=(int)ms;
            if(ms>=200)late++;
            if(received==1||now-lastAck>=95){
                lastAck=now;
                guest.scope(sid,this,seq,false);
            }
        }
        synchronized void finishProof(){
            closed=true;
            ui.removeCallbacks(this);
            confirmed|=host.live();
            host.scope("",null,0,false);
            guest.scope("",null,0,false);
            java.util.Arrays.sort(delays,0,received);
            int p95=received==0?-1:delays[(95*received-1)/100];
            int max=received==0?-1:delays[received-1];
            cap("music round="+round+" offered="+offered+" received="+received+
                    " live="+(confirmed?1:0)+" p95Ms="+p95+" maxMs="+max+" ge200="+late+
                    " invalid="+invalid+" spanMs="+(SystemClock.elapsedRealtime()-start));
        }
    }
    private void check(){
        if(finished||stopping)return;
        int fps=window.visibleFps();
        if(fps>0)shown++;
        Log.i(TAG,"round="+round+" phase="+phase+" connected="+up+" video="+picture+
                " audio="+voice+" stats="+stats+" camera="+opened+" displayed="+fps+
                " source="+captured.get()+" decoded="+received.get());
        if (phase==0 && up==3 && voice && picture && stats==3 && shown>0 &&
                opened==1 && captured.get()>=4 && received.get()>=3){
            if (encoded!=decoded || encoded==0){fail("codec");return;}
            if(round==1&&!soak)sampleVsync();
            if(soak){startSoak();return;}
            phase=6;
            musicProof=new MusicProof();musicProof.run();
            inputGaps.start();decodedGaps.start();startRates();
            for(int i=0;i<4;i++){
                final int height=i%2==0?0:1080;
                ui.postDelayed(()->{
                    if(!finished&&phase==6)peers[0].update(fields("height",height,"busy",true));
                },900+2000*i);
            }
            ui.postDelayed(()->{if(!finished&&phase==6)phase=7;},9400);
        } else if(phase==9){
            if(hasWindowFocus()&&shown>0&&received.get()>=4&&captured.get()>=4&&stats==3&&up==3&&down==0){
                Log.i(TAG,"MEASURE returned=1 fps="+fps+" source="+captured.get()+" decoded="+received.get());
                if(bad>0||opened!=1||surfaces==0){fail("soak-segment");return;}
                stopping=true;
                for(RtcEngine e:peers)e.close();
                return;
            }
        } else if(phase==7){
            stopRates(null);
            musicProof.finishProof();musicProof=null;
            Log.i(TAG,"MEASURE round="+round+" opens="+opened+" source="+inputGaps.stop()+" sink="+decodedGaps.stop());
            if(opened!=1){fail("redundant-open");return;}
            phase=1;
            peers[0].update(fields("video",false,"mute",true,"stats",false));
            peers[1].update(fields("volume",0));
        } else if (phase==1 && off==1) {
            phase=2;
            shown=stats=0;received.set(0);captured.set(0);
            peers[0].update(fields("video",true,"mute",false,"stats",true));
            peers[1].update(fields("volume",0.25));
        } else if (phase==2 && opened>=2 && stats==3 && shown>0 &&
                captured.get()>=4 && received.get()>=3){
            phase=3;shown=0;reparent();
        } else if (phase==3 && shown>0 && received.get()>=4){
            phase=4;playerFrames=0;inPlayer();
        } else if (phase==4 && playerFrames>=4){
            phase=5;shown=0;
            window.musicSurface(null,0,0);
            stage.removeView(external);external=null;
            reparent();
        } else if (phase==5 && shown>0 && received.get()>=4 && up==3 && down==0){
            Log.i(TAG,"PASS round "+round+" decoded camera, audio, EGL, reopen, two view transfers and player surface frames="+playerFrames);
            stopping=true;
            for(RtcEngine e:peers)e.close();
            return;
        }
        ui.postDelayed(this::check,1250);
    }
    // Long mode uses the same peers and a real cross-process Surface.
    // The only pixels in the popup are the decoded remote camera frames.
    private static final String SID="0123456789abcdef0123456789abcdef";
    private CarStage car;
    private Surface output;
    private int samples,priorSamples,importance,live,peakMs;
    private int surfaces,resizes,segment=-1,bad,priorIn,priorOut,match,txHeight,txFps,hw;
    private long mark,first,firstJpegAt=-1;
    private final Intervals shared=new Intervals(),slice=new Intervals();
    private final ResultReceiver reports=new ResultReceiver(ui){
        @Override protected void onReceiveResult(int code,Bundle b){
            if(finished||stopping||phase!=8||b==null)return;
            if(code==CarHome.START){
                if(segment!=-1||!b.getBoolean("separate")){fail("wrong-process");return;}
                inputGaps.start();decodedGaps.start();shared.start();startRates();
                Log.i(TAG,compare?"MEASURE rotationAB=1 separate=1":"MEASURE soak=600 separate=1");
            }else{
                if(segment<0||segment!=b.getInt("seg")){fail("segment-order");return;}
                if(code==CarHome.END)stopRates(b);
                int in=captured.get(),out=received.get();
                if(in<=priorIn||out<=priorOut||match<3||b.getInt("match")<3)bad++;
                android.app.ActivityManager.RunningAppProcessInfo state=new android.app.ActivityManager.RunningAppProcessInfo();
                android.app.ActivityManager.getMyMemoryState(state);
                importance=Math.max(importance,state.importance);
                if(samples==priorSamples||state.importance>=400)bad++;
                priorSamples=samples;
                Log.i(TAG,"MEASURE seg="+segment+" source="+(in-priorIn)+" sink="+(out-priorOut)+
                        " txH="+txHeight+" fps="+txFps+" hw="+hw+" publish="+surfaces+" resizes="+resizes);
                if(segment>0)CarHome.reportPreview(segment,b,firstJpegAt);
                Log.i(TAG,"MEASURE seg="+segment+" jpegMatch="+match+" firstMs="+first+slice.total());
                if(code==CarHome.END){
                    if(segment!=(compare?CarHome.AB_TURNS:CarHome.ROTATIONS)||
                            b.getLong("ms")<(compare?CarHome.AB_DURATION:CarHome.DURATION))bad++;
                    totals();
                    phase=9;
                    car.close();car=null;output=null;
                    shown=stats=0;received.set(0);captured.set(0);
                    window.meter(false);window.meter(true);
                    ui.postDelayed(RtcProbe.this::check,1100);
                    return;
                }
            }
            segment++;mark=SystemClock.elapsedRealtime();first=-1;firstJpegAt=-1;match=0;
            priorIn=captured.get();priorOut=received.get();
            slice.start();
        }
    };
    private void grant(){
        if(finished||car==null)return;
        car.follow(SID);
        ui.postDelayed(this::grant,900);
    }
    private void startSoak(){
        phase=8;
        car=new CarStage(new CarStage.Output(){
            public boolean measuring(){return true;}
            public void timing(Surface s,int fps,int p95,int max){
                if(s==null||s!=output||phase!=8){bad++;return;}
                window.musicSample(s,fps,p95,max);
                if(window.visibleFps()!=fps||window.viewMax!=max||window.viewP95!=p95)bad++;
                samples++;if(fps>0)live++;peakMs=Math.max(peakMs,max);
            }
            public void panel(Surface s,int w,int h){
                if(s!=null){
                    if(output==s)resizes++;else surfaces++;
                }
                output=s;
                window.musicSurface(s,w,h);
            }
            public void picture(String sid,byte[] jpeg){
                if(phase!=8||segment<0||!SID.equals(sid))return;
                BitmapFactory.Options o=new BitmapFactory.Options();
                o.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(jpeg,0,jpeg.length,o);
                if(o.outWidth<1||o.outHeight<1||!"image/jpeg".equals(o.outMimeType)){bad++;return;}
                shared.add();slice.add();
                if((segment&1)==0?o.outHeight>o.outWidth:o.outWidth>o.outHeight){
                    if(match++==0){firstJpegAt=SystemClock.elapsedRealtime();first=firstJpegAt-mark;}
                }
            }
        });
        car.call(true);grant();
        startActivity(new Intent(this,CarHome.class)
                .putExtra("rotationAB",compare)
                .putExtra(CarWindow.KEY,CarStage.endpoint(car))
                .putExtra("proof",CarStage.endpoint(reports)));
    }
    private void totals(){
        Log.i(TAG,"MEASURE source"+inputGaps.total());
        Log.i(TAG,"MEASURE sink"+decodedGaps.total());
        Log.i(TAG,"MEASURE jpeg"+shared.total());
        Log.i(TAG,"MEASURE popupSamples="+samples+" live="+live+" peakMs="+peakMs+" worstImportance="+importance);
        Log.i(TAG,"MEASURE segment="+segment+" bad="+bad+" opens="+opened+" publish="+surfaces+
                " resizes="+resizes+" replacements="+Math.max(0,surfaces-1));
    }
    private void detachCar(){
        if(car!=null){car.close();car=null;output=null;}
    }
    private void clear(){
        if(panelTap!=null){panelTap.close();panelTap=null;}
        detachCar();
        if(window!=null){window.dispose();window=null;}
        if(egl!=null){egl.release();egl=null;}
    }
    private void fail(String reason){
        if(finished)return;
        finished=true;
        if(soak){totals();detachCar();}
        Log.e(TAG,"FAIL native pair "+reason);
        for (RtcEngine e:peers) if(e!=null)e.close();
        finish();
    }
    @Override public void onDestroy(){
        detachCar();
        ui.removeCallbacksAndMessages(null);
        for (RtcEngine e:peers) if(e!=null)e.close();
        super.onDestroy();
    }
}
