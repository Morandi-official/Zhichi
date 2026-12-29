package cn.twoplay.arcade;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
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
    private boolean refused,finished,stopping;
    private int round,up,down,off,opened,stats,shown,encoded,decoded,phase;
    private boolean picture,voice;
    private final AtomicInteger captured=new AtomicInteger(),received=new AtomicInteger();

    private final Intervals inputGaps=new Intervals(),decodedGaps=new Intervals();
    private static final class Intervals {
        private long last,max;
        private int n,slow;
        private boolean recording;
        synchronized void start(){last=max=n=slow=0;recording=true;}
        synchronized void add(){
            if(!recording)return;
            long now=android.os.SystemClock.elapsedRealtime();
            if(last!=0){long gap=now-last;max=Math.max(max,gap);if(gap>=200)slow++;}
            last=now;n++;
        }
        synchronized String stop(){recording=false;return n+" max="+max+" ge200="+slow;}
    }

    private boolean granted(String name){return checkSelfPermission(name)==PackageManager.PERMISSION_GRANTED;}
    private static JSONObject fields(Object... args) {
        JSONObject o=new JSONObject();
        try { for (int i=0;i<args.length;i+=2) o.put((String)args[i],args[i+1]); }
        catch(Exception e){throw new AssertionError(e);}
        return o;
    }

    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout root=stage=new FrameLayout(this);
        view=new WebView(this);
        root.addView(view,new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        refused=!granted(Manifest.permission.CAMERA)||!granted(Manifest.permission.RECORD_AUDIO);
        ui.postDelayed(()->fail("watchdog"),refused?15000:113000);
        view.post(this::begin);
    }

    private void begin(){
        if (finished) return;
        round++;
        up=down=off=opened=stats=shown=encoded=decoded=phase=0;
        picture=voice=stopping=false;
        captured.set(0);received.set(0);
        RtcEngine.initialize(this);
        egl=EglBase.create();
        if (!refused) {
            window=new RtcWindow(view,egl.getEglBaseContext());
            window.layout(fields("x",0,"y",0,"w",1,"h",1,"left",0,"top",0,"right",1,
                    "bottom",1,"local",false,"remote",true,"mirror",false));
            window.meter(true);
        }
        for (int i=0;i<(refused?1:2);i++){
            final int index=i;
            VideoSink local=f->{if(index==0){inputGaps.add();captured.incrementAndGet();}};
            VideoSink remote=f->{
                if(index==1) {
                    decodedGaps.add();received.incrementAndGet();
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
                        stats|=1;encoded=data.optInt("cTxCodec");
                        if (phase==6) Log.i(TAG,"MEASURE tx height="+data.optInt("cTxH")+" fps="+data.optInt("cTxFps")+" hw="+data.optInt("cTxHw"));
                    }
                    if(index==1 && data.optDouble("cRxFps",0)>0) {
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
                if (round==1) ui.postDelayed(RtcProbe.this::begin,1200);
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
            phase=6;
            inputGaps.start();decodedGaps.start();
            for(int i=0;i<4;i++){
                final int height=i%2==0?0:1080;
                ui.postDelayed(()->{
                    if(!finished&&phase==6)peers[0].update(fields("height",height,"busy",true));
                },900+2000*i);
            }
            ui.postDelayed(()->{if(!finished&&phase==6)phase=7;},9400);
        } else if(phase==7){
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
    private void clear(){
        if(window!=null){window.dispose();window=null;}
        if(egl!=null){egl.release();egl=null;}
    }
    private void fail(String reason){
        if(finished)return;
        finished=true;
        Log.e(TAG,"FAIL native pair "+reason);
        for (RtcEngine e:peers) if(e!=null)e.close();
        finish();
    }
    @Override public void onDestroy(){
        ui.removeCallbacksAndMessages(null);
        for (RtcEngine e:peers) if(e!=null)e.close();
        super.onDestroy();
    }
}
