package cn.twoplay.arcade;

import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.RectF;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import org.json.JSONArray;
import java.util.function.Consumer;

/** Local, opt-in native game layer. The WebView stays in the same foreground
 * activity so the existing partner, permissions and call tracks are retained. */
final class SandHost implements SandFrames.Listener {
    interface Engine {
        View view();
        boolean windowActive();
        boolean keyFocus();
        void bootSize(int width,int height);
        void retrySurface();
        void abortSceneWait();
        void focus(boolean value);
        void changed(Configuration config);
        void resumePlay();
        void pausePlay();
        void dispose();
        void measure(boolean enabled);
        int measured();
        void quality(int hz,int percent);
        void lowMemory();
        void sync(boolean first,Consumer<int[]> callback);
        void commit(int prevCoins,int prevMagnets,int coins,int magnets,Consumer<int[]> callback);
    }

    private final MainActivity home;
    private final RectF call = new RectF(), dock=new RectF(), bondBar=new RectF(), bondPrompt=new RectF();
    private WebView ui;
    private SandMenu panel;
    private boolean panelGesture;
    private int passTotal;
    private int passSerial,passUsed=-1,passRetries;
    private boolean passPending;
    // Only the foreground, token-matched page may report a grant. A grant
    // is a ceiling, not the number of spends left. The saved Unity receipt
    // controls that number even if an entitlement is replayed or redelivered.
    private void checkPasses(){
        if(passTotal==0||!rendered||!resumed||blocked||passPending||panel==null||
                !panel.inAlbum()||passUsed>=0||!(engine instanceof SandProcess))return;
        passRequest(0,0,0);
    }
    private void passRequest(int level,int cleared,int serial){
        SandMenu menu=panel;
        Engine source=engine;
        if(passTotal==0||menu==null||!menu.inAlbum()||!resumed||blocked||!live()||passPending||
                !(source instanceof SandProcess)||level>0&&(passUsed<0||passUsed>=passTotal||serial!=passUsed+1)){
            if(menu!=null&&level>0)menu.passResult(false);
            return;
        }
        passPending=true;
        int epoch=++passSerial;
        ((SandProcess)source).voucher(level,cleared,serial,row->{
            if(passSerial!=epoch||engine!=source||panel!=menu)return;
            passPending=false;
            int count=row!=null&&row.length==1?row[0]:-1;
            if(count<0||count>SandPassport.MAX_GRANTS||level>0&&count!=serial){
                passUsed=-1;
                if(level>0)menu.passResult(false);
                if(++passRetries<=3)menu.postDelayed(()->{
                    if(passSerial==epoch&&engine==source&&panel==menu)checkPasses();
                },280L*passRetries);
                else menu.passes(0,0);
                return;
            }
            passUsed=count;
            passRetries=0;
            if(level>0)menu.passResult(true);
            menu.passes(passTotal,count);
        });
    }
    private long pressAt;
    void menu(Engine source,int tab,int cleared,int mask){
        if(!active()||engine!=source||!live())return;
        if(panel==null){
            if(tab==0&&mask==0)return;
            panel=new SandMenu(home,new SandMenu.Actions(){
                @Override public void chapter(int n){
                    if(engine==source&&resumed&&!blocked&&n>0&&n<=5&&source instanceof SandProcess)
                        ((SandProcess)source).album(n-1);
                }
                @Override public void travel(int level,int cleared,int serial){
                    if(engine==source)passRequest(level,cleared,serial);
                }
                @Override public void rank(boolean close){
                    if(engine==source&&resumed&&!blocked&&source instanceof SandProcess)
                        ((SandProcess)source).rank(close);
                }
                @Override public void social(int n){
                    if(engine!=source||!resumed||blocked||!live())return;
                    String selector=n==1?".playhead [data-action=emotes]":".playhead .sand-options button:last-child";
                    ui.evaluateJavascript("(()=>{const a=document.querySelector('#arena');if(a&&a.dataset.sandToken==='"
                        +token+"')a.parentElement.querySelector('"+selector+"')?.click()})()",null);
                }
                @Override public void press(float x,float y){if(engine==source)tapControl(source,x,y);}
                @Override public void layer(android.graphics.Bitmap b){
                    if(engine==source&&capture!=null)capture.menuLayer(b);
                }
            });
            // The web view (calls, exit and offers) is always the top layer.
            parent.addView(panel,parent.indexOfChild(ui),new FrameLayout.LayoutParams(width,height));
            layoutPanel();
        }
        panel.scene(tab,cleared,mask);
        displayPanel();
        if(tab==2){passRetries=0;checkPasses();}
    }
    boolean confirmOffer(Engine source,String title,String data,int cost,java.util.function.IntConsumer answer){
        return engine==source&&panel!=null&&active()&&live()&&resumed&&!blocked&&rendered&&
            panel.offer.show(title,data,cost,answer);
    }
    void dismissOffer(Engine source){
        if(engine==source&&panel!=null)panel.offer.cancel();
    }
    void purchaseNote(Engine source,String message){
        if(engine==source&&panel!=null&&active()&&live()&&resumed&&!blocked&&rendered)
            panel.offer.note(message);
    }
    boolean hud(Engine source,int level,int percent,int score,int combo,int flags,int fine,
                int popup,int reward,int until,boolean cleared){
        return active()&&source==engine&&live()&&panel!=null&&
            panel.hud(level,percent,score,combo,flags,fine,popup,reward,until,cleared);
    }
    boolean menuBack(){
        return panel!=null&&visible()&&!blocked&&panel.back();
    }
    private void layoutPanel(){
        if(panel==null)return;
        FrameLayout.LayoutParams params=new FrameLayout.LayoutParams(width,height);
        params.leftMargin=ui.getLeft()+left-parent.getPaddingLeft();
        params.topMargin=ui.getTop()+top-parent.getPaddingTop();
        panel.setLayoutParams(params);
    }
    // Dispatch to the real Unity buttons, leaving all listeners and storage
    // ownership in the original scene. Only hard-coded game controls use this.
    private void tapControl(Engine target,float nx,float ny){
        if(!resumed||!rendered||blocked||!live()||pressAt!=0)return;
        long t=android.os.SystemClock.uptimeMillis();
        float x=width*nx,y=height*ny;
        MotionEvent press=MotionEvent.obtain(t,t,MotionEvent.ACTION_DOWN,x,y,0);
        press.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
        pressAt=t;
        try{target.view().dispatchTouchEvent(press);}finally{press.recycle();}
        ui.postDelayed(()->{
            if(pressAt!=t||engine!=target)return;
            pressAt=0;
            int op=visible()&&resumed&&!blocked?MotionEvent.ACTION_UP:MotionEvent.ACTION_CANCEL;
            MotionEvent up=MotionEvent.obtain(t,android.os.SystemClock.uptimeMillis(),op,x,y,0);
            up.setSource(android.view.InputDevice.SOURCE_TOUCHSCREEN);
            try{target.view().dispatchTouchEvent(up);}finally{up.recycle();}
        },64);
    }
    private FrameLayout parent;
    private volatile String token;
    private SandFrames capture;
    private volatile Engine engine;
    private volatile boolean sampling;
    private SurfaceView surface;
    private volatile boolean foreground;
    private boolean held, sharing, calling, resumed, touching, laidOut, rendered;
    private int left, top, width, height, volume=100;

    private final SandLaunch launch;
    SandHost(MainActivity owner) {
        home=owner;
        launch=new SandLaunch(owner,this::timedOut,this::refreshSurface);
    }
    private void timedOut(int code){
        if(active())engineFailed(engine,code);
    }
    private void refreshSurface(){
        if(active()&&engine!=null&&resumed&&!rendered){
            engine.retrySurface();
            if(capture!=null)capture.retry();
        }
    }
    boolean takeDirect(){return SandLaunch.consumeDirect();}
    void detail(Engine source,int bits,int status){
        if(active()&&engine==source)launch.detail(bits,status);
    }
    void progress(Engine source,int code){
        if(active()&&engine==source)launch.mark(code);
    }
    boolean cancelLoading(){
        if(!active()||!launch.pending())return false;
        engineFailed(engine,launch.phase());return true;
    }
    boolean keyFocus(){return visible()&&engine!=null&&engine.keyFocus();}
    boolean ownsWindow(){return foreground&&windowActive();}
    @Override public void probe(int stage){if(active())launch.probe(stage);}
    boolean installed() { return SandProcess.installed(home); }
    boolean windowActive(){return active()&&engine!=null&&engine.windowActive();}
    boolean active() { return token != null; }
    boolean owns(String id) { return token != null && token.equals(id); }
    private boolean live() { return active() && home.visibleApp(ui); }
    private boolean visible() { return live() && foreground && laidOut && !held; }
    private void notifyWeb(String event) {
        if (live()) ui.evaluateJavascript("window.duoSandEvent&&window.duoSandEvent('"+token+"','"+event+"')", null);
    }

    void prepare(WebView web, FrameLayout container, String id, boolean inCall) {
        if(active() || id==null || !id.matches("[A-Za-z0-9]{8,40}") ||
           !home.visibleApp(web) || web.getParent()!=container || !installed())return;
        launch.begin();
        token=id;blocked=true; parent=container; ui=web; foreground=true; calling=inCall;
        // A frame-local bridge alone must not be able to open an Android game.
        web.evaluateJavascript("(function(){var n=document.getElementById('arena');return !!n&&n.dataset.sandToken==='"+id+"'})()",ok->{
            if(!owns(id))return;
            if(!"true".equals(ok)||!live()){stop();return;}
            try {
                launch.mark(34);
                if(engine==null)engine=new SandProcess(home,this);
                View player=engine.view();
                if(player.getParent()!=null)throw new IllegalStateException("Game already attached");
                player.setVisibility(View.INVISIBLE);
                parent.addView(player,0,new FrameLayout.LayoutParams(1,1));
                web.setBackgroundColor(Color.TRANSPARENT);
                if(laidOut)layout();
                findSurface(id,0);
                sync();
            } catch(RuntimeException | LinkageError failed) {
                engineFailed(engine,10);
            }
        });
    }
    private static SurfaceView child(View v) {
        if(v instanceof SurfaceView)return (SurfaceView)v;
        if(v instanceof ViewGroup){
            ViewGroup g=(ViewGroup)v;
            for(int i=0;i<g.getChildCount();i++){
                SurfaceView s=child(g.getChildAt(i));
                if(s!=null)return s;
            }
        }
        return null;
    }
    private void findSurface(String id,int attempt) {
        if(!owns(id)||engine==null)return;
        surface=child(engine.view());
        if(surface==null){
            if(attempt<80)ui.postDelayed(()->findSurface(id,attempt+1),100);
            else engineFailed(engine,17);
            return;
        }
        capture=new SandFrames(surface,this);sync();
    }
    void bounds(String id,String json) {
        if(!owns(id)||json==null||json.length()>400)return;
        try{
            JSONArray a=new JSONArray(json);
            if(a.length()!=8&&a.length()!=12&&a.length()!=20)return;
            int w=ui.getWidth(), h=ui.getHeight();
            float[] b=new float[a.length()];
            for(int i=0;i<b.length;i++){
                double n=a.getDouble(i);
                if(!Double.isFinite(n)||n<-.01||n>1.01)return;
                b[i]=(float)n*((i&1)==0?w:h);
            }
            if(b[2]<80||b[3]<128||b[0]+b[2]>w+3||b[1]+b[3]>h+3)return;
            call.set(b[4],b[5],b[4]+b[6],b[5]+b[7]);
            if(b.length>=12)dock.set(b[8],b[9],b[8]+b[10],b[9]+b[11]);else dock.setEmpty();
            if(b.length==20){
                bondBar.set(b[12],b[13],b[12]+b[14],b[13]+b[15]);
                bondPrompt.set(b[16],b[17],b[16]+b[18],b[17]+b[19]);
            }else{bondBar.setEmpty();bondPrompt.setEmpty();}
            int x=Math.round(b[0]),y=Math.round(b[1]),pw=Math.round(b[2]),ph=Math.round(b[3]);
            if(laidOut&&x==left&&y==top&&width==pw&&height==ph)return;
            left=x;top=y;width=pw;height=ph;laidOut=true;
            if(engine!=null && engine.view().getParent()==parent){layout();sync();}
        }catch(org.json.JSONException ignored){}
    }
    private void layout() {
        FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(width,height);
        p.leftMargin=ui.getLeft()+left-parent.getPaddingLeft();
        p.topMargin=ui.getTop()+top-parent.getPaddingTop();
        engine.bootSize(width,height);
        engine.view().setLayoutParams(p);layoutPanel();
        engine.view().setVisibility(View.VISIBLE);
    }
    void state(String id,boolean pause,boolean cast,boolean diagnostics) {
        if(!owns(id))return;
        held=pause;launch.foreground(foreground&&!held);sharing=cast;sampling=cast&&diagnostics;sync();
    }
    void activity(boolean value){foreground=value;launch.foreground(value&&!held);sync();}
    void call(boolean value){calling=value;sync();}
    void focus(boolean value){if(resumed&&engine!=null)engine.focus(value);}
    void changed(Configuration c){if(engine!=null)engine.changed(c);}
    void trim(){if(engine!=null)engine.lowMemory();}
    void volume(String id,int value){
        if(!owns(id)||value<0||value>100)return;
        volume=value;
        if(engine!=null)engine.quality(0,volume);
    }
    @SuppressWarnings("deprecation")
    void rate(boolean fast) {
        if(surface==null||!resumed||!rendered)return;
        PowerManager power=home.getSystemService(PowerManager.class);
        boolean limited=power==null||power.isPowerSaveMode()||
                (Build.VERSION.SDK_INT>=29&&power.getCurrentThermalStatus()>=PowerManager.THERMAL_STATUS_MODERATE);
        int target=fast?60:30;
        try{
            float hz=home.getWindowManager().getDefaultDisplay().getRefreshRate();
            if(fast&&!limited)target=hz>=119?120:hz>=89&&hz<=91?90:60;
            Surface s=surface.getHolder().getSurface();
            if(Build.VERSION.SDK_INT>=30&&s.isValid())
                s.setFrameRate(target,Surface.FRAME_RATE_COMPATIBILITY_DEFAULT);
        }catch(RuntimeException unavailable){/* compositor chooses */}
        engine.quality(target,volume);
    }
    // Re-evaluate supported modes after display changes and thermal throttling.
    private final Runnable recheck=new Runnable(){
        @Override public void run(){
            if(!active()||!rendered||!resumed)return;
            rate(home.fastGame());ui.postDelayed(this,8000);
        }
    };
    // The original grid renders into a different Surface. Submit the
    // chapter cards first, then release the original tab in Unity. No
    // waiting on the UI thread, no extra latency on board gestures.
    private AlbumRelease releasing;
    private final class AlbumRelease implements Runnable{
        final Engine target=engine;
        final SandMenu menu=panel;
        final MotionEvent event;
        AlbumRelease(MotionEvent up){event=MotionEvent.obtain(up);}
        void schedule(){
            releasing=this;
            if(Build.VERSION.SDK_INT>=29&&menu.isHardwareAccelerated()
                    &&menu.getViewTreeObserver().isAlive()){
                menu.getViewTreeObserver().registerFrameCommitCallback(this);
            }else menu.postOnAnimation(()->menu.postOnAnimation(this));
            // Protect Android versions that omit callbacks on a skipped frame.
            menu.postDelayed(this,180);
            menu.invalidate();
        }
        public void run(){finish(false);}
        void finish(boolean cancel){
            if(releasing!=this)return;
            releasing=null;
            menu.removeCallbacks(this);
            try{
                if(target!=engine||panel!=menu)return;
                if(cancel||!resumed||blocked||!menu.enteringAlbum())event.setAction(MotionEvent.ACTION_CANCEL);
                else menu.albumReleased();
                target.view().dispatchTouchEvent(event);
            }finally{event.recycle();}
        }
    }
    private void displayPanel(){
        // The WebView pause/leave sheet is transparent. Keep the same
        // board under it while Unity is paused, never during a transfer
        // to another game, loss of the foreground, or a detached surface.
        boolean shown=rendered&&!blocked&&foreground&&laidOut&&live();
        panel.display(shown&&!held,sharing,shown&&held);
    }
    private void sync() {
        boolean start=visible();
        if(releasing!=null&&(!start||blocked))releasing.finish(true);
        if(panel!=null)displayPanel();
        if(!start||!sharing||!rendered)clearBinary();
        if(capture!=null)capture.configure(start,start&&sharing&&rendered,calling);
        if(engine!=null)engine.measure(start&&sampling&&sharing&&rendered);
        if(engine==null||start==resumed)return;
        if(start && engine.view().getParent()!=parent)return;
        resumed=start;
        if(start){
            // Stage even a saved zero before PLAY. Unity still applies it
            // only once the live scene exists, never during bootstrap.
            engine.quality(0,volume);
            engine.resumePlay();
            checkPasses();
            engine.focus(home.hasWindowFocus());
            rate(home.fastGame());
            if(rendered){ui.removeCallbacks(recheck);ui.postDelayed(recheck,8000);}
        }else{
            if(ui!=null)ui.removeCallbacks(recheck);
            if(passPending){
                ++passSerial;passPending=false;passUsed=-1;
                if(panel!=null){panel.passResult(false);panel.passes(0,0);}
            }
            touching=panelGesture=false;engine.focus(false);engine.pausePlay();
        }
    }
    // Preserve the Android MotionEvent timestamps, history and pointer IDs.
    // Keep a drag with its original target, even after it crosses the call tile.
    boolean dispatch(MotionEvent e) {
        if(!resumed||!rendered||engine==null)return false;
        int action=e.getActionMasked();
        if(action==MotionEvent.ACTION_DOWN){
            if(releasing!=null)releasing.run();
            int[] p=new int[2];ui.getLocationInWindow(p);
            float x=e.getX()-p[0],y=e.getY()-p[1];
            touching=x>=left&&x<left+width&&y>=top&&y<top+height&&!call.contains(x,y)&&!dock.contains(x,y)
                    &&!bondBar.contains(x,y)&&!bondPrompt.contains(x,y);
        }
        if(!touching)return false;
        if(blocked){touching=false;return !launch.pending();}
        if(pressAt!=0){touching=false;return true;}
        MotionEvent local=MotionEvent.obtain(e);
        try{
            int[] p=new int[2];engine.view().getLocationInWindow(p);
            local.offsetLocation(-p[0],-p[1]);
            if(action==MotionEvent.ACTION_DOWN)panelGesture=panel!=null&&panel.touch(local);
            else if(panelGesture&&panel!=null)panel.touch(local);
            else if(panel!=null&&(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL))panel.observeUp(local);
            if(!panelGesture){
                if(action==MotionEvent.ACTION_UP&&panel!=null&&panel.enteringAlbum())
                    new AlbumRelease(local).schedule();
                else engine.view().dispatchTouchEvent(local);
            }
        }finally{
            local.recycle();
            if(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL)touching=false;
        }
        return true;
    }
    @Override public void rendered() {
        if(!active()||rendered)return;
        launch.picture();rendered=true;notifyWeb("rendered");rate(home.fastGame());sync();
        ui.removeCallbacks(recheck);ui.postDelayed(recheck,1800);
    }
    // Only one frame can be awaiting the WebView. Keep the original bytes
    // until ACK so an unsupported or failed local fetch need not lose an IDR.
    private byte[] binary;
    private int binaryId,binaryW,binaryH,binaryCost;
    private boolean binaryKey;
    private long binaryAt,inlineUntil;
    private void clearBinary(){
        if(binary==null)return;
        binary=null;binaryId=0;
        home.clearSandFrames();
    }
    @Override public void video(int id,byte[] raw,boolean key,int w,int h,int ms){
        if(!visible()||!sharing||!rendered){if(capture!=null)capture.ack(id,true);return;}
        clearBinary();
        long now=SystemClock.uptimeMillis();
        // Avoid a separate WebView request on small deltas.
        String ref=raw.length>=4096&&now>=inlineUntil?home.offerSand(ui,token,raw):null;
        if(ref==null){
            SandFrames.Listener.super.video(id,raw,key,w,h,ms);
            return;
        }
        binary=raw;binaryId=id;binaryW=w;binaryH=h;binaryKey=key;binaryAt=now;binaryCost=ms;
        String session=token;
        String js="!!(window.duoSandFrame&&window.duoSandFrame.binary&&"+
                "(window.duoSandFrame('"+session+"',"+id+",'"+ref+"',"+w+","+h+","+ms+",'"+(key?"K":"D")+"'),true))";
        ui.evaluateJavascript(js,ok->{if(!"true".equals(ok))ack(session,-id,true);});
    }
    @Override public void frame(int id,String jpeg,int w,int h,int ms) {
        if(!visible()||!sharing||!rendered){if(capture!=null)capture.ack(id,true);return;}
        ui.evaluateJavascript("window.duoSandFrame&&window.duoSandFrame('"+token+"',"+id+",'"+jpeg+"',"+w+","+h+","+ms+")",null);
    }
    private boolean blocked;
    void codec(String id,boolean hardware){
        if(owns(id)&&capture!=null){
            if(!hardware)clearBinary();
            capture.codec(hardware);
        }
    }
    void wallet(String id,int ticket,String command,int a,int b,int c,int d){
        if(!owns(id)||!live())return;
        if(ticket==0&&"passes".equals(command)&&a>=1&&a<=SandPassport.MAX_GRANTS&&b==0&&c==0&&d==0){
            // Older replies cannot revoke newer grants or reset the Unity serial.
            if(a>passTotal){
                passTotal=a;
                if(panel!=null&&passUsed>=0)panel.passes(passTotal,passUsed);
            }
            checkPasses();return;
        }
        if(ticket<1||ticket>1000000)return;
        Consumer<int[]> reply=data->{
            if(!owns(id)||!live())return;
            String payload=data!=null&&(data.length==6||data.length==7)?java.util.Arrays.toString(data):"null";
            ui.evaluateJavascript("window.duoSandWallet&&window.duoSandWallet('"+id+"',"+ticket+","+payload+",1)",null);
        };
        if("touch".equals(command)){
            if(rendered){launch.finish(0);blocked=false;sync();checkPasses();}
            return;
        }
        if("block".equals(command)){blocked=true;sync();return;}
        if(engine==null||!resumed||!rendered){reply.accept(null);return;}
        if(!blocked&&!passPending&&engine instanceof SandProcess&&command!=null&&
                ("brief".equals(command)||command.matches("mail:[0-9a-f]{32}"))){
            ((SandProcess)engine).mail(command,a,b,c,d,reply);return;
        }
        if("read".equals(command)||"init".equals(command)){
            engine.sync("init".equals(command),reply);
        }else if("return".equals(command)&&blocked&&a>=0&&b>=0&&c>=0&&d>=0&&
                a<=9999999&&c<=9999999&&b<=99999&&d<=99999){
            engine.commit(a,b,c,d,reply);
        }else reply.accept(null);
    }
    void ack(String id,int frame,boolean congested) {
        if(!owns(id)||capture==null)return;
        if(frame<0){
            if(binary==null||-frame!=binaryId)return;
            byte[] raw=binary;
            clearBinary();
            long now=SystemClock.uptimeMillis();
            inlineUntil=now+30000;
            int age=binaryCost+(int)(now-binaryAt);
            if(age<155&&visible()&&sharing&&rendered){
                SandFrames.Listener.super.video(-frame,raw,binaryKey,binaryW,binaryH,age);
            }else{
                capture.codec(true);
                capture.ack(-frame,true);
            }
            return;
        }
        if(frame==binaryId){
            if(SystemClock.uptimeMillis()-binaryAt>24)inlineUntil=SystemClock.uptimeMillis()+5000;
            clearBinary();
        }
        capture.ack(frame,congested);
    }
    int measured(String id){
        Engine e=engine;
        return owns(id)&&sampling&&e!=null?e.measured():-1;
    }
    int lastFault(){return launch.latest();}
    void engineFailed(Engine source,int reason) {
        if(engine!=source)return;
        // S32 can follow a positive wallet read at the temporary size.
        // Notify the private process before PAUSE or DETACH can block.
        if(reason==32&&source!=null)source.abortSceneWait();
        launch.finish(reason);
        if(active()&&home.trusted(ui)){
            ui.evaluateJavascript("window.duoSandEvent&&window.duoSandEvent('"+token+"','error',"+reason+")",null);
        }
        stop();
        if(engine!=null){engine.dispose();engine=null;}
    }
    void stop() {
        if(!active())return;
        launch.finish(0);
        ++passSerial;passPending=false;passTotal=0;passUsed=-1;passRetries=0;
        if(releasing!=null)releasing.finish(true);
        if(panel!=null){panel.close();parent.removeView(panel);panel=null;}
        pressAt=0;panelGesture=false;
        if(capture!=null)capture.close();
        capture=null;surface=null;held=true;sharing=sampling=false;sync();
        if(engine!=null&&engine.view().getParent()==parent)parent.removeView(engine.view());
        ui.removeCallbacks(recheck);ui.setBackgroundColor(0xff101127);
        if(engine!=null){engine.dispose();engine=null;}
        token=null;ui=null;parent=null;volume=100;rendered=laidOut=held=touching=false;call.setEmpty();dock.setEmpty();bondBar.setEmpty();bondPrompt.setEmpty();
    }
    void destroy(){stop();if(engine!=null){engine.dispose();engine=null;}}
}
