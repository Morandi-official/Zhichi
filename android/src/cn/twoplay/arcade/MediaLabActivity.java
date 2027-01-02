package cn.twoplay.arcade;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.SurfaceTexture;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;
import org.json.JSONObject;
import org.webrtc.CapturerObserver;
import org.webrtc.EglBase;
import org.webrtc.VideoFrame;

/** Shell instrumentation only. Modes with camera input are strictly on-device.
 * No image readback for camera sessions and no recording or audio access. */
public final class MediaLabActivity extends Activity {
    private final Handler main=new Handler(Looper.getMainLooper());
    private final LabStats stats=new LabStats();
    private final LabState state=new LabState(this,stats);
    private int seconds,height,rate,browseRate,refresh;
    private int measureHz(){
        return Math.round(getWindowManager().getDefaultDisplay().getRefreshRate());
    }
    // A preference on this private test window only. The OS may decline.
    private void requestRate(){
        android.view.Display display=getWindowManager().getDefaultDisplay();
        android.view.Display.Mode current=display.getMode();
        int requested=opt("refresh").matches("60|90|120|144")?Integer.parseInt(opt("refresh")):0;
        for(android.view.Display.Mode option:display.getSupportedModes()){
            if(requested!=Math.round(option.getRefreshRate())||
                    current.getPhysicalHeight()!=option.getPhysicalHeight()||
                    current.getPhysicalWidth()!=option.getPhysicalWidth())continue;
            WindowManager.LayoutParams params=getWindow().getAttributes();
            params.preferredRefreshRate=option.getRefreshRate();
            if("panel".equals(opt("view")))params.preferredDisplayModeId=option.getModeId();
            getWindow().setAttributes(params);
            refresh=requested;
            break;
        }
        LabStats.line("PANEL requested="+requested+" matched="+refresh+" hz="+measureHz());
    }
    private String scenario;
    private boolean armed,stopped,done,paused,hasFocus;
    private BatteryManager battery;
    private EglBase egl;
    private RtcCamera camera;
    private LabHighSpeed high;
    private volatile LabCall call;
    private boolean frontCall,pairedLoad;
    private LabBrowse browse;
    private LabPanel panel;
    private boolean shareOnly;
    private LabRail rail;
    private boolean railTest(){return opt("scene").matches("bt|xt");}
    private WebView web;
    private RtcWindow window;
    private FrameLayout root;
    private TextView title;
    private TextureView player;
    private org.webrtc.SurfaceViewRenderer layer;
    // A single independent surface only, so the compositor's per-layer
    // presentation samples cannot be confused with the rest of the UI.
    private void partnerLayer(boolean small){
        if("1".equals(opt("stamp"))||scenario.matches("frontmusic|music|resume|frontleave|share")){
            throw new IllegalArgumentException();
        }
        layer=new org.webrtc.SurfaceViewRenderer(this);
        layer.setSecure(true);
        layer.setZOrderMediaOverlay(true);
        layer.init(egl.getEglBaseContext(),null);
        layer.setScalingType(org.webrtc.RendererCommon.ScalingType.SCALE_ASPECT_FIT);
        int w=root.getWidth(),h=root.getHeight();
        int displayWidth=small?Math.max(240,w/3):Math.max(480,w);
        int displayHeight=small?Math.max(200,h/4):Math.max(360,h*3/4);
        root.addView(layer,new FrameLayout.LayoutParams(displayWidth,displayHeight,
            small?Gravity.TOP|Gravity.END:Gravity.CENTER));
        call.remote=layer;
        LabStats.line("PROBE kind=overlay partner=1 small="+(small?1:0));
    }
    private View workload;
    private long origin;
    private final Runnable guard=()->fail("start");
    private String opt(String key){
        String s=getIntent().getStringExtra(key);
        return s==null?"":s;
    }
    @Override protected void onCreate(Bundle saved){
        super.onCreate(saved);
        if(MediaLabDriver.active==null){finish();return;}
        try{
            scenario=opt("mode");
            if(railTest()){
                if(!scenario.matches("frontdual|browse")||!opt("pair").isEmpty()||!opt("bridge").isEmpty()){
                    fail("scene");return;
                }
                setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
            }
            shareOnly="shareonly".equals(scenario);
            if(shareOnly&&(!opt("pair").isEmpty()||!opt("bridge").isEmpty()||
                    "1".equals(opt("stamp"))||!opt("scene").matches("|browser"))){
                fail("isolated");return;
            }
            if(!scenario.matches("camera|high|front|frontdual|frontrotate|frontmusic|frontleave|frontresume|frontswitch|pure|mini|share|music|flash|rotate|resume|soak|browse|shareonly|sender|route")){
                fail("mode");return;
            }
            frontCall=scenario.matches("front|frontdual|frontrotate|frontmusic|frontleave|frontresume|frontswitch");
            pairedLoad=scenario.matches("frontdual|frontleave|frontswitch|browse|shareonly|sender")||
                ("frontrotate".equals(scenario)&&"browser".equals(opt("scene")));
            if(("frontswitch".equals(scenario)&&!"browser".equals(opt("scene")))||("frontresume".equals(scenario)&&!opt("scene").isEmpty())){fail("scene");return;}
            if((frontCall||scenario.matches("camera|high"))&&(!opt("bridge").isEmpty()||!opt("pair").isEmpty()||"1".equals(opt("stamp")))){
                fail("private");return;
            }
            seconds=Math.max(5,Math.min(1260,Integer.parseInt(opt("seconds"))));
            if(scenario.matches("camera|high"))seconds=Math.min(seconds,90);
            height=opt("size").equals("720")?720:1080;
            rate=opt("rate").matches("30|60|90|120|144")?Integer.parseInt(opt("rate")):30;
            if("camera".equals(scenario)||frontCall)rate=Math.min(rate,60);
            if(rate>60)seconds=Math.min(seconds,300);
            browseRate=opt("load").matches("30|60|90|120")?Integer.parseInt(opt("load")):60;
            if("high".equals(scenario))rate=120;
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            root=new FrameLayout(this);
            root.setBackgroundColor(0xff182536);
            setContentView(root);
            if("frontrotate".equals(scenario)&&pairedLoad){
                root.addOnLayoutChangeListener((v,l,t,r,b,x,y,z,w)->{
                    if(stopped||!stats.timed||panel==null||browse==null||r<=l||b<=t)return;
                    root.postOnAnimation(()->{
                        if(stopped||!stats.timed||browse==null)return;
                        if(root.getWidth()==shareW&&root.getHeight()==shareH)return;
                        browse.stop();browse=null;
                        layoutCall(true);openShare();
                    });
                });
            }
            title=new TextView(this);
            title.setTextColor(Color.WHITE);
            title.setGravity(Gravity.CENTER);
            title.setText("Local video timing");
            root.addView(title,new FrameLayout.LayoutParams(-1,-1));
            battery=getSystemService(BatteryManager.class);
            LabStats.line("TEST mode="+scenario+" height="+height+" rate="+rate+" seconds="+seconds+
                " host="+(opt("host").equals("1")?1:0)+" hz="+Math.round(getWindowManager().getDefaultDisplay().getRefreshRate()));
            requestRate();
            state.network();
            RtcEngine.initialize(this);
            egl=EglBase.create();
            if(frontCall||scenario.matches("camera|high")){
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                title.setText(frontCall?"Front camera loopback on this device only":"Front camera timing only\nNo preview, recording or transmission");
                if(checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){
                    LabStats.line("PERMISSION camera=0");
                    requestPermissions(new String[]{Manifest.permission.CAMERA},71);
                }else main.post(this::openCamera);
            }else main.post(this::startCall);
        }catch(RuntimeException|LinkageError e){fail("setup");}
    }
    @Override public void onRequestPermissionsResult(int request,String[] names,int[] results){
        super.onRequestPermissionsResult(request,names,results);
        if(request!=71||stopped)return;
        if(results.length==1&&results[0]==PackageManager.PERMISSION_GRANTED)main.post(this::openCamera);
        else fail("permission");
    }
    private final class Signal implements RtcCamera.Events,RtcCamera.FrameTimes,RtcRecordSurface.Trace {
        @Override public void opened(String name){
            LabStats.line("PROBE kind=burst impl="+LabStats.impl(name)+" hw=1");
        }
        @Override public void configured(String name,int low,boolean paced){
            LabStats.line("PROBE kind=fastdecode impl="+LabStats.impl(name)+" hw=1 low="+low+" smooth="+(paced?1:0));
        }
        @Override public void decoded(){stats.fastDecoded.tick();}
        @Override public void output(){stats.fastRelease.tick();}
        @Override public void dropped(int count){LabStats.line("PROBE kind=faststop skipped="+count);}
        @Override public void packet(long pts){
            stats.hwSensor.tick();stats.hwClock.tick(pts*1000L);
            if(stats.timed)stats.fastToTexture.enter(pts,System.nanoTime());
        }
        @Override public void started(boolean front,int h,int fps,int fast){
            if(stopped)return;
            LabStats.line("CAM w="+camera.width()+" h="+h+" fps="+fps+" fast="+fast+
                " front="+(front?1:0)+" primary="+(camera.onPrimaryRequest()?1:0));
            LabStats.line("PROBE kind=motion offered="+(camera.motionOffered()?1:0)+" active="+(camera.recording()?1:0));
            if(!front){fail("lens");return;}
            if(frontCall){
                if(reopening&&"frontresume".equals(scenario)&&call!=null){
                    if(paused||!hasFocus||h!=height||fps!=rate){fail("resume");return;}
                    reopening=false;
                    LabStats.line("EVENT kind=reopened t="+stats.time());
                    return;
                }
                if(call!=null){fail("reopen");return;}
                height=h;rate=fps;
                startCall();
            }else ready();
        }
        @Override public void failed(){fail("camera");}
        @Override public void metadata(android.hardware.camera2.CaptureRequest request,
                android.hardware.camera2.TotalCaptureResult result){
            stats.sensorMeta.observe(request,result);
        }
        @Override public void completed(long sensorNs,long duration){
            stats.sensor.tick(sensorNs);
            stats.frameNs=duration;
        }
    }
    private void openCamera(){
        if(stopped||camera!=null||high!=null)return;
        if(paused||!hasFocus){main.postDelayed(this::openCamera,150);return;}
        try{
            main.postDelayed(guard,15000);
            if("high".equals(scenario)){
                high=new LabHighSpeed(stats,main,egl.getEglBaseContext(),this::ready,()->fail("high"));
                high.open(this,height);
                return;
            }
            camera=new RtcCamera(this,main,egl.getEglBaseContext(),new CapturerObserver(){
                @Override public void onCapturerStarted(boolean ok){}
                @Override public void onCapturerStopped(){}
                @Override public void onFrameCaptured(VideoFrame f){
                    stats.texture.tick();stats.textureClock.tick(f.getTimestampNs());
                    if(camera.recording()&&stats.timed)stats.fastToTexture.leave(f.getTimestampNs()/1000L,System.nanoTime());
                    LabCall c=call;
                    if(c!=null)c.onCameraFrame(f,false);
                }
            },new Signal());
            camera.start(true,height,rate,"motion".equals(opt("path")));
        }catch(RuntimeException|LinkageError e){fail("capture");}
    }
    private void startCall(){
        if(stopped)return;
        try{
            if(!frontCall)main.postDelayed(guard,18000);
            if("route".equals(scenario)&&(!opt("bridge").isEmpty()||!state.start())){
                fail("audioBusy");return;
            }
            web=new WebView(this);
            web.getSettings().setBlockNetworkLoads(true);
            web.setBackgroundColor(0xff142330);
            if(railTest())rail=new LabRail(this,root,web,"xt".equals(opt("scene")));
            else root.addView(web,new FrameLayout.LayoutParams(-1,-1));
            if(!shareOnly){
                window=new RtcWindow(web,egl.getEglBaseContext());
                window.remoteUpdate=stats.display::tick;
                window.previewUpdate=stats.preview::tick;
                window.meter(true);
            }
            boolean small=pairedLoad||scenario.matches("mini|share|music|flash|rotate|frontrotate|frontmusic");
            if(railTest()||"browser".equals(opt("scene"))){
                if(!pairedLoad||scenario.matches("sender|frontleave")||"share".equals(opt("view"))){
                    fail("scene");return;
                }
                int variant=opt("sweep").matches("[0-9]|1[0-7]|2[0-2]")?Integer.parseInt(opt("sweep")):0;
                if(variant>=6&&variant<10)variant=variant==6?0:variant==7?5:variant==8?1:2;
                String lane=opt("wire").isEmpty()?"good":opt("wire");
                panel=new LabPanel(web,stats,variant,lane,!shareOnly,()->fail("panel"));
            }else if(pairedLoad||scenario.matches("share|flash|music|rotate|frontrotate|frontmusic")){
                workload=new Motion(this);
                root.addView(workload,new FrameLayout.LayoutParams(-1,-1));
            }
            if(shareOnly){
                // No peer, local preview, RTC codec or call budget in the share-only control.
                LabStats.line("PROBE kind=sharealone active=1");
                root.post(this::ready);
                return;
            }
            layoutCall(small);
            if(scenario.matches("music|frontmusic"))playerSurface();
            call=new LabCall(stats,egl.getEglBaseContext(),window,height*16/9,height,rate,
                this::ready,()->fail("rtc"));
            if("layer".equals(opt("view")))partnerLayer(small);
            call.cameraInput=frontCall;
            if(opt("seed").matches("450|650|850|900|1200|1500|1800|2400|3000"))
                call.seedKbps=Integer.parseInt(opt("seed"));
            if(!opt("policy").isEmpty()){
                int seed=0;
                try{
                    if("device".equals(opt("policy")))
                        seed=RtcEngine.estimateFor(getSystemService(android.net.ConnectivityManager.class),height,rate);
                    else if("fixed".equals(opt("policy"))||"metered".equals(opt("policy")))
                        seed=RtcPace.startBps(height,rate,12000,"fixed".equals(opt("policy")),"metered".equals(opt("policy")));
                    else{fail("policy");return;}
                }catch(RuntimeException|LinkageError unavailable){seed=0;}
                LabStats.line("PROBE kind=policy bps="+seed);
                call.seedKbps=seed/1000;
            }
            call.preview=!"0".equals(opt("preview"));
            call.stamp="1".equals(opt("stamp"))&&"pure".equals(scenario);
            call.observe=!"plain".equals(opt("profile"));
            boolean offer="1".equals(opt("host"));
            if(!frontCall&&opt("pair").matches("[a-f0-9]{32}")){
                if(!opt("bridge").isEmpty()||"route".equals(scenario))throw new IllegalArgumentException();
                call.link=new LabLink(opt("pair"),()->fail("bridge"));
                call.link.open(call,offer);
            }else call.start(offer);
        }catch(RuntimeException|LinkageError e){fail("call");}
    }
    private void layoutCall(boolean small){
        try{
            JSONObject data=new JSONObject();
            data.put("remote",true).put("local",!small).put("mirror",true).put("mini",small);
            data.put("x",small?.63:0).put("y",small?.03:0).put("w",small?.34:1).put("h",small?.25:1);
            data.put("right",1).put("bottom",1).put("mx",.69).put("my",.025).put("mw",.28).put("mh",.22);
            if(opt("view").matches("native|twins|layers"))data.put("layer",true);
            window.layout(data);

        }catch(Exception e){fail("layout");}
    }
    private final class Motion extends View {
        final Paint paint=new Paint();
        int prior=-1;
        Motion(Context context){super(context);}
        @Override protected void onDraw(Canvas c){
            if(stopped)return;
            int hz="flash".equals(scenario)?30:browseRate;
            int n=(int)(SystemClock.uptimeMillis()*hz/1000L%1000000);
            if(n!=prior){stats.aux.tick();prior=n;}
            c.drawColor(0xff173348);
            for(int j=0;j<64;j++){
                int y=(j*105+n*7)%(getHeight()+150)-150;
                paint.setColor((j%2==0)?0xff489783:0xffe8b978);
                c.drawRoundRect(28,y,getWidth()-30-j%5*55,y+70,12,12,paint);
            }
            postInvalidateOnAnimation();
        }
    }
    private void playerSurface(){
        player=new TextureView(this);
        player.setSurfaceTextureListener(new TextureView.SurfaceTextureListener(){
            Surface target;
            @Override public void onSurfaceTextureAvailable(SurfaceTexture s,int w,int h){
                if(stopped||player==null)return;
                target=new Surface(s);
                window.musicSurface(target,w,h);
            }
            @Override public void onSurfaceTextureSizeChanged(SurfaceTexture s,int w,int h){
                if(!stopped&&target!=null)window.musicSurface(target,w,h);
            }
            @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture s){
                if(!stopped)window.musicSurface(null,0,0);
                target=null;
                return true;
            }
            @Override public void onSurfaceTextureUpdated(SurfaceTexture s){
                if(!stopped&&player!=null)stats.spare.tick();
            }
        });
        root.addView(player,new FrameLayout.LayoutParams(480,270,Gravity.TOP|Gravity.END));
    }
    private int seenLayer=-1;
    private void layerState(){
        if(shareOnly||window==null||!opt("view").matches("native|twins|layers"))return;
        int actual=window.usesLayer()?1:0;
        if(actual==seenLayer)return;
        seenLayer=actual;
        LabStats.line("PROBE kind=actualLayer t="+stats.time()+" active="+actual);
    }
    private boolean goingBack,restartCamera,reopening;
    private int shareW,shareH;
    private void openShare(){
        if(stopped||browse!=null)return;
        shareW=root.getWidth();shareH=root.getHeight();
        int slot=opt("slot").matches("0|8|12|16|20|24|28|32|36|40|48|56|65")?
            Integer.parseInt(opt("slot")):"clocked".equals(opt("path"))?65:0;
        boolean twins="twins".equals(opt("view"));
        boolean separate="layers".equals(opt("view"));
        int phase=opt("sweep").matches("18|19")?Integer.parseInt(opt("sweep")):0;
        if(separate&&(panel!=null||shareOnly||!pairedLoad)){fail("layers");return;}
        if(twins&&(panel!=null||android.os.Build.VERSION.SDK_INT<33||!pairedLoad)){fail("twins");return;}
        browse=new LabBrowse(root,stats,shareOnly?0:rate,browseRate,!"sender".equals(scenario)&&panel==null,
            slot,"share".equals(opt("view"))||twins||separate,twins,separate,phase,panel,()->fail("browse"));
        browse.followVsync=opt("sweep").matches("[6-9]|15");
        browse.priority="15".equals(opt("sweep"));
        if(stats.timed)LabStats.line("PROBE kind=newshare t="+stats.time()+" w="+shareW+" h="+shareH);
    }
    private void shareSwitch(boolean on){
        if(stopped||call==null||panel==null)return;
        if(!on&&browse!=null){browse.stop();browse=null;}
        panel.sharing(on,()->{
            if(stopped)return;
            LabStats.line("EVENT kind=change t="+stats.time()+" active="+(on?1:0));
            layoutCall(on);
            call.configure(on);
            if(on)openShare();
        });
    }
    private void restartIfFocused(){
        if(!restartCamera||paused||!hasFocus||stopped||!stats.timed)return;
        android.app.KeyguardManager lock=getSystemService(android.app.KeyguardManager.class);
        if(lock==null||lock.isKeyguardLocked()){fail("locked");return;}
        if(camera==null||call==null||!"frontresume".equals(scenario)){fail("resume");return;}
        restartCamera=false;reopening=true;
        LabStats.line("EVENT kind=reopening t="+stats.time());
        camera.start(true,height,rate,"motion".equals(opt("path")));
    }
    private void ready(){
        if(armed||stopped)return;
        armed=true;
        main.removeCallbacks(guard);
        LabStats.line("READY ok=1 age="+stats.age());
        if(call!=null&&(workload!=null||panel!=null))call.configure(true);
        if(pairedLoad)openShare();
        main.postDelayed(()->{
            if(stopped)return;
            origin=SystemClock.uptimeMillis();
            if(panel!=null)panel.begin();
            if(rail!=null){
                int[] turns={1,0,8,1};
                for(int i=0;i<turns.length;i++){
                    final int turn=turns[i],round=i;
                    long when=origin+i*seconds*250L;
                    main.postAtTime(()->{if(!stopped)setRequestedOrientation(turn);},when);
                    main.postAtTime(()->{if(!stopped)rail.sample(round);},when+1150);
                }
            }
            if(stopped)return;
            stats.begin();
            layerState();
            if(call!=null&&call.link!=null)call.link.window(seconds);
            if(call!=null)call.sample(0);
            main.postAtTime(this::sample,origin+1000);
            if(scenario.matches("rotate|frontrotate")){
                int[] seq={0,8,1,0,8,1};
                for(int k=0;k<seq.length;k++){
                    final int orientation=seq[k];
                    main.postAtTime(()->{
                        if(!stopped)setRequestedOrientation(orientation);
                    },origin+(k+1)*seconds*1000L/7);
                }
            }
            if("frontswitch".equals(scenario)){
                for(int k=1;k<=4;k++){
                    final boolean on=(k%2)==0;
                    main.postAtTime(()->shareSwitch(on),origin+k*seconds*200L);
                }
            }
            if(scenario.matches("resume|frontresume")){
                main.postAtTime(()->{
                    if(stopped)return;
                    goingBack="frontresume".equals(scenario);
                    if(!moveTaskToBack(true)){goingBack=false;fail("background");return;}
                    main.postDelayed(()->{
                        if(!stopped)startActivity(new Intent(this,MediaLabActivity.class)
                            .addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
                    },2200);
                },origin+seconds*1000L/3);
            }
            if(scenario.matches("share|music|flash|frontmusic|frontleave")){
                main.postAtTime(this::leaveShare,origin+seconds*700L);
            }
        },3000);
    }
    private void leaveShare(){
        if(stopped||call==null)return;
        LabStats.line("EVENT t="+stats.time()+" kind=leave");
        if(browse!=null){browse.stop();browse=null;}
        if(player!=null){
            window.musicSurface(null,0,0);
            root.removeView(player);
            player=null;
        }
        if(workload!=null){root.removeView(workload);workload=null;}
        layoutCall(false);
        call.configure(false);
    }
    private void sample(){
        if(stopped)return;
        if(android.os.Build.VERSION.SDK_INT>=29){
            android.os.PowerManager power=getSystemService(android.os.PowerManager.class);
            if(power!=null&&power.getCurrentThermalStatus()>=android.os.PowerManager.THERMAL_STATUS_SEVERE){
                fail("thermal");return;
            }
        }
        if(stats.second%5==0){
            Intent b=registerReceiver(null,new android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if(b!=null&&b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE,0)>=420){fail("battery");return;}
        }
        layerState();
        stats.sample(battery);
        if(stats.second%4==0)state.network();
        if("route".equals(scenario))state.audio(1);
        LabStats.line("PANEL t="+stats.time()+" requested="+refresh+" hz="+measureHz());
        if(call!=null)call.sample(stats.second);
        if(stats.time()+15<seconds*1000L){
            main.postAtTime(this::sample,origin+(stats.second+1)*1000L);
            return;
        }
        if("frontresume".equals(scenario)&&(restartCamera||reopening||goingBack)){fail("resume");return;}
        if("route".equals(scenario))state.stop();
        if(panel!=null)panel.finish();
        stats.finish();
        main.postDelayed(()->close(true),350);
    }
    private void fail(String why){
        if(stopped)return;
        LabStats.line("FAIL code="+why);
        close(false);
    }
    private void close(boolean success){
        if(stopped)return;
        stopped=true;
        main.removeCallbacksAndMessages(null);
        stats.timed=false;
        try{
            state.stop();
            if("route".equals(scenario))state.audio(3);
            if(camera!=null)camera.stop();
            if(high!=null)high.stop();
            if(browse!=null)browse.stop();
            if(panel!=null)panel.close();
            if(rail!=null)rail.close();
            if(call!=null)call.stop();
            if(layer!=null){layer.release();root.removeView(layer);layer=null;}
            if(window!=null)window.dispose();
            if(web!=null){
                if(web.getParent() instanceof android.view.ViewGroup)
                    ((android.view.ViewGroup)web.getParent()).removeView(web);
                web.destroy();
            }
            if(egl!=null)egl.release();
            done=success;
        }catch(RuntimeException|LinkageError e){LabStats.line("FAIL code=close");}
        LabStats.line("CLOSED ok="+(done?1:0));
        finish();
    }
    @Override public void onConfigurationChanged(Configuration c){
        super.onConfigurationChanged(c);
        if(stats.timed)LabStats.line("EVENT t="+stats.time()+" kind=rotate orientation="+
            getWindowManager().getDefaultDisplay().getRotation());
    }
    @Override public void onWindowFocusChanged(boolean focus){
        super.onWindowFocusChanged(focus);hasFocus=focus;
        if(focus)restartIfFocused();
    }
    @Override protected void onResume(){
        super.onResume();paused=false;
        restartIfFocused();
        if(stats.timed)LabStats.line("EVENT t="+stats.time()+" kind=resume");
    }
    @Override public boolean onKeyDown(int key,android.view.KeyEvent e){
        if(key==android.view.KeyEvent.KEYCODE_BACK){if(!stopped)fail("cancelled");return true;}
        return super.onKeyDown(key,e);
    }
    @Override protected void onPause(){
        paused=true;
        if(stats.timed)LabStats.line("EVENT t="+stats.time()+" kind=pause");
        if(goingBack&&"frontresume".equals(scenario)&&camera!=null&&stats.timed&&!stopped){
            // Close every camera resource before allowing the isolated task
            // to leave the foreground. No background camera permission.
            goingBack=false;camera.stop();stats.sensorMeta.restart();
            restartCamera=true;hasFocus=false;
            LabStats.line("EVENT kind=released t="+stats.time());
        }else if((camera!=null||high!=null)&&!stopped)fail("background");
        super.onPause();
    }
    @Override protected void onDestroy(){
        if(!stopped)close(false);
        super.onDestroy();
        MediaLabDriver driver=MediaLabDriver.active;
        if(driver!=null)driver.done(done);
    }
}
