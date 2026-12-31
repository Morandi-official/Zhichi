package cn.twoplay.arcade;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.SurfaceTexture;
import android.os.*;
import android.view.*;
import android.widget.PopupWindow;
import android.widget.FrameLayout;
import java.io.ByteArrayOutputStream;
import java.util.zip.CRC32;

/**
 * Runs only in the embedded player's process. PixelCopy samples the resumed
 * RN window, never the display, a dialog, the separate camera popup or audio.
 * One in-flight read. A stopped activity and an expired lease cannot publish.
 */
final class CarWindow {
    static final int READY=701, PICTURE=702, PANEL=703, CONFIG=704, HIDE=705, PANEL_SIZE=706, PANEL_SAMPLE=707, MOTION=708;
    static final String KEY="cn.twoplay.arcade.MUSIC_PREVIEW";
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ResultReceiver owner;
    private Activity current;
    private PopupWindow popup;
    private HandlerThread thread;
    private Handler worker;
    private boolean wantCall,closed,talking;
    private final RoomLink.Binding dependency=new RoomLink.Binding(main);
    private volatile long leaseEnd;
    private volatile int generation;
    private String sid="";
    private volatile long lastPublication;private long lastChange;
    private final ByteArrayOutputStream jpeg=new ByteArrayOutputStream(65536);
    private static final int[] QUALITIES={79,60,40,25};
    private final CRC32 crc=new CRC32();
    private byte[] samples;
    private int[] line;
    private volatile long lastHash=-1;
    private Bitmap bitmap;
    private boolean reading,scheduled;
    private CarMotion motion;
    private int hz,repair;
    private boolean playing;
    private final Runnable next=()->{scheduled=false;capture();};
    // All scheduling is owned by the UI thread, including API 26-28.
    private void schedule(long delay){
        if(!scheduled)scheduled=main.postDelayed(next,delay);
    }
    private final ResultReceiver input=new ResultReceiver(main){
        @Override protected void onReceiveResult(int code,Bundle b){
            if(closed||code!=CONFIG||b==null)return;
            wantCall=b.getBoolean("call");
            talking=b.getBoolean("talking");
            int epoch=wantCall?b.getInt("epoch"):0;
            if(epoch!=measureEpoch){
                measureEpoch=epoch;
                if(panel!=null)panel.meter();
            }
            String room=b.getString("sid","");
            if(!room.isEmpty()&&!room.matches("[0-9a-f]{32}"))return;
            leaseEnd=room.isEmpty()?0:SystemClock.elapsedRealtime()+5000;
            if(!room.equals(sid)){revoke();sid=room;}
            hz=wantCall?b.getInt("hz"):0;
            repair=b.getInt("repair");playing=b.getBoolean("playing");
            if(hz==0)endMotion();
            update();
        }
    };
    CarWindow(ResultReceiver owner){
        this.owner=owner;
        Bundle b=new Bundle();b.putParcelable("control",CarStage.endpoint(input));owner.send(READY,b);
    }
    // The RN activity reflows in place. A rotation can finish while the worker
    // is encoding a frame of the old shape. Drop that result and request a
    // fresh one, without touching the room lease or the call surface.
    private View watched;
    private boolean waitingFocus;
    private Integer savedRotation;
    // Ask for in-place rotation only while the live call covers CarHome.
    // This does not change orientation policy, system bars, or FLAG_SECURE.
    // The platform can decline the hint (e.g. in multi-window mode).
    private void rotation(boolean on){
        if(watched==null||current==null||on==(savedRotation!=null))return;
        try{
            Window w=current.getWindow();
            WindowManager.LayoutParams p=w.getAttributes();
            int before=p.rotationAnimation;
            int seamless=WindowManager.LayoutParams.ROTATION_ANIMATION_SEAMLESS;
            if(on){
                if(before!=seamless){
                    p.rotationAnimation=seamless;
                    w.setAttributes(p);
                }
                savedRotation=before;
            }else if(before==seamless&&savedRotation!=seamless){
                // A newer preference set by the player takes precedence.
                p.rotationAnimation=savedRotation;
                w.setAttributes(p);
            }
        }catch(RuntimeException ignored){ /* window already detached */ }
        finally{if(!on)savedRotation=null;}
    }
    private int surfaceMisses;
    // A transient window-focus gap can cover the only layout callback of a
    // rotation. Wake the normal privacy-checked path instead of waiting 240ms.
    private final ViewTreeObserver.OnWindowFocusChangeListener focus=focused->{
        if(!focused||!waitingFocus||!active()||reading)return;
        waitingFocus=false;
        main.removeCallbacks(next);scheduled=false;
        schedule(0);
    };
    // A newly resized surface may have no buffer yet. Retry only the first
    // image, without publishing, extending its deadline or overlapping reads.
    private boolean retrySurface(int g){
        if(g!=generation||!active()||lastHash!=-1||surfaceMisses>=3)return false;
        reading=false;
        schedule(16L<<surfaceMisses++);
        return true;
    }
    private final View.OnLayoutChangeListener resize=(v,l,t,r,b,ol,ot,or,ob)->{
        if(v!=watched||!active()||(r-l==or-ol&&b-t==ob-ot))return;
        generation++;
        surfaceMisses=0;
        lastHash=-1;
        main.removeCallbacks(next);scheduled=false;
        if(!reading)schedule(0);
    };
    void show(Activity a){
        if(current!=a){
            hide(current);current=a;
            // The reader also uses CarWindow but owns a different lifecycle.
            if("cn.twoplay.arcade.CarHome".equals(a.getClass().getName())){
                watched=a.getWindow().getDecorView();
                watched.addOnLayoutChangeListener(resize);
                watched.getViewTreeObserver().addOnWindowFocusChangeListener(focus);
            }
        }
        update();
    }
    void hide(Activity a){
        if(current==null||a!=current)return;
        if(watched!=null){
            rotation(false);
            watched.removeOnLayoutChangeListener(resize);
            ViewTreeObserver tree=watched.getViewTreeObserver();
            if(tree.isAlive())tree.removeOnWindowFocusChangeListener(focus);
            watched=null;
        }
        dependency.release();
        current=null;revoke();dismiss();
    }
    void close(){
        closed=true;hide(current);main.removeCallbacks(next);scheduled=false;
        if(thread!=null)thread.quitSafely();
        thread=null;worker=null;
    }
    private void endMotion(){
        if(motion!=null){motion.close();motion=null;}
    }
    private void revoke(){
        endMotion();hz=0;playing=false;
        waitingFocus=false;surfaceMisses=0;
        generation++;lastHash=-1;main.removeCallbacks(next);scheduled=false;
        if(!sid.isEmpty())owner.send(HIDE,null);
    }
    private boolean active(){return !closed&&current!=null&&!sid.isEmpty()&&SystemClock.elapsedRealtime()<leaseEnd;}
    private void update(){
        if(closed||current==null)return;
        rotation(talking);
        dependency.update(current,talking,leaseEnd);
        View root=current.getWindow().getDecorView();
        if(wantCall&&popup==null)root.post(this::showPanel);
        else if(!wantCall)dismiss();
        if(!active())return;
        if(thread==null){
            // Keep foreground sharing below UI priority, out of the background
            // scheduling group that can starve a pending resize on a busy call.
            thread=new HandlerThread("MusicPreview",android.os.Process.THREAD_PRIORITY_LESS_FAVORABLE);
            thread.start();worker=new Handler(thread.getLooper());
        }
        if(hz>0&&wantCall&&watched!=null){
            if(motion==null)motion=new CarMotion(current,worker,owner,sid,()->active()&&safe(current));
            motion.configure(hz,repair);
        }
        // Refreshing the grant must not advance a pending capture.
        if(!reading)schedule(0);
    }
    private boolean safe(Activity a){
        if(a==null||a.isFinishing()||a.isDestroyed()||!a.hasWindowFocus())return false;
        Window w=a.getWindow();
        if(w==null||(w.getAttributes().flags&WindowManager.LayoutParams.FLAG_SECURE)!=0)return false;
        View focus=a.getCurrentFocus();
        return focus==null||!focus.onCheckIsTextEditor();
    }
    // Same 96 x 54 BGR fingerprint, one bulk CRC update instead of
    // 15,552 single-byte calls. Used exclusively by the preview worker.
    private long fingerprint(Bitmap src){
        int width=src.getWidth(),height=src.getHeight(),i=0;
        if(line==null||line.length<width)line=new int[width];
        if(samples==null)samples=new byte[96*54*3];
        for(int y=0;y<54;y++){
            src.getPixels(line,0,width,0,(2*y+1)*height/108,width,1);
            for(int x=0;x<96;x++){
                int col=line[(2*x+1)*width/192];
                samples[i++]=(byte)col;
                samples[i++]=(byte)(col>>>8);
                samples[i++]=(byte)(col>>>16);
            }
        }
        crc.reset();crc.update(samples);
        return crc.getValue();
    }
    private boolean fresh(int g,long deadline){
        return g==generation&&SystemClock.elapsedRealtime()<Math.min(deadline,leaseEnd);
    }
    private void capture(){
        if(!active()){endMotion();return;}
        if(reading)return;
        Activity a=current;
        View decor=a.getWindow().getDecorView();
        int w=decor.getWidth(),h=decor.getHeight();
        waitingFocus=!a.hasWindowFocus();
        if(w<96||h<96||!safe(a)||!decor.isShown()){
            if(lastHash!=-1){lastHash=-1;owner.send(HIDE,null);}
            schedule(240);return;
        }
        if(motion!=null&&playing&&motion.sending()){
            schedule(180);return;
        }
        int max=Math.max(w,h);
        float scale=Math.min(1f,1152f/max);
        w=Math.round(scale*w);h=Math.round(scale*h);
        long start=SystemClock.elapsedRealtime();
        // Do not keep recompressing a stale scrolling frame. Leave extra
        // time for the first image and an idle full-quality refresh.
        long deadline=start+(lastHash==-1||start-lastPublication>=1700?440:200);
        int g=generation;
        try{
            if(bitmap==null||bitmap.getWidth()!=w||bitmap.getHeight()!=h)
                bitmap=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            reading=true;
            final Bitmap src=bitmap;
            PixelCopy.request(a.getWindow(),src,status->{
                byte[] bytes=null;long hash=-1;
                try{
                    if(status==PixelCopy.SUCCESS&&fresh(g,deadline)){
                        hash=fingerprint(src);
                        if(hash!=lastHash||start-lastPublication>=1700){
                            for(int quality:QUALITIES){
                                if(!fresh(g,deadline))break;
                                jpeg.reset();
                                if(src.compress(Bitmap.CompressFormat.JPEG,quality,jpeg)&&jpeg.size()<=96*1024-17){
                                    if(fresh(g,deadline))bytes=jpeg.toByteArray();
                                    break;
                                }
                            }
                        }
                    }
                }catch(RuntimeException|OutOfMemoryError ignored){}
                final byte[] data=bytes;final long fingerprint=hash;
                main.post(()->{
                    if(status==PixelCopy.ERROR_SOURCE_NO_DATA&&retrySurface(g))return;
                    done(g,start,deadline,data,fingerprint);
                });
            },worker);
        }catch(RuntimeException|OutOfMemoryError ignored){
            reading=false;bitmap=null;
            if(!(ignored instanceof IllegalArgumentException&&retrySurface(g)))schedule(450);
        }
    }
    private void done(int g,long start,long deadline,byte[] data,long fingerprint){
        reading=false;if(!active())return;
        if(g!=generation){schedule(0);return;}
        long now=SystemClock.elapsedRealtime();
        int sent=0;
        if(data!=null&&now<deadline&&safe(current)){
            if(lastHash!=fingerprint)lastChange=now;
            lastHash=fingerprint;lastPublication=now;
            Bundle b=new Bundle();b.putString("sid",sid);b.putByteArray("jpeg",data);
            owner.send(PICTURE,b);
            sent=data.length+17;
        }
        // The relay allows 540 bytes/ms per music preview stream. Keep
        // small frames responsive and space large frames without reducing
        // the settled image's dimensions or quality.
        long interval=Math.max(now-lastChange>850?200:86,(sent+519)/520);
        schedule(Math.max(12,interval-(now-start)));
    }

    // A separate non-focusable application window prevents recursive capture.
    // The receiving process renders decoded WebRTC textures onto our Surface.
    private Panel panel;
    private int measureEpoch,panelSerial;
    private void showPanel(){
        Activity a=current;
        if(a==null||closed||popup!=null||!wantCall||a.isFinishing()||a.isDestroyed())return;
        View root=a.getWindow().getDecorView();
        if(root.getWidth()==0||root.getHeight()==0||!root.isAttachedToWindow()){
            root.postDelayed(this::showPanel,100);return;
        }
        panel=new Panel(a,root);
        popup=panel.win;
        panel.show();
    }
    private final class Panel implements View.OnLayoutChangeListener,TextureView.SurfaceTextureListener {
        private final View root;
        private final FrameLayout box;
        private final PopupWindow win;
        private final float density;
        private int x,y,width,height,spaceX,spaceY;
        private float dragX,dragY;
        private boolean moved,visible;
        private SurfaceTexture published;
        private int serial;
        private Sample sample;
        // One small aggregate per second. Use only actual texture updates,
        // including the elapsed wait across windows with no new frames.
        private final class Sample implements Runnable {
            final int[] gaps=new int[256];
            long from=SystemClock.elapsedRealtime(),previous;
            int frames,count,peak;
            void frame(long now){
                if(previous!=0){
                    int gap=(int)Math.min(60000,now-previous);
                    peak=Math.max(peak,gap);gaps[count++%gaps.length]=gap;
                }
                frames++;previous=now;
            }
            public void run(){
                if(panel!=Panel.this||sample!=this||published==null||measureEpoch==0)return;
                long now=SystemClock.elapsedRealtime();
                // Do not infer a stall before the first remote image.
                if(previous!=0){
                    int n=Math.min(count,gaps.length);
                    java.util.Arrays.sort(gaps,0,n);
                    Bundle b=new Bundle();
                    b.putInt("epoch",measureEpoch);b.putInt("target",serial);
                    b.putInt("fps",Math.round(frames*1000f/Math.max(1,now-from)));
                    b.putInt("p95",n>0?gaps[(95*n-1)/100]:-1);
                    b.putInt("max",Math.max(peak,(int)Math.min(60000,now-previous)));
                    b.putLong("at",now);
                    owner.send(PANEL_SAMPLE,b);
                }
                from=now;frames=count=peak=0;
                main.postDelayed(this,1000);
            }
        }
        private void meter(){
            if(sample!=null){main.removeCallbacks(sample);sample=null;}
            if(published!=null&&measureEpoch!=0)main.postDelayed(sample=new Sample(),1000);
        }
        private long lastFrame;
        private final Runnable expire=this::checkFrames;
        Panel(Activity a,View root){
            this.root=root;
            density=a.getResources().getDisplayMetrics().density;
            box=new FrameLayout(a);
            TextureView texture=new TextureView(a);
            texture.setOpaque(false);
            box.setOutlineProvider(new ViewOutlineProvider(){
                @Override public void getOutline(View v,Outline o){
                    o.setRoundRect(0,0,v.getWidth(),v.getHeight(),density*16);
                }
            });
            box.setClipToOutline(true);
            box.addView(texture,new FrameLayout.LayoutParams(-1,-1));
            computeSize(root.getWidth(),root.getHeight());
            win=new PopupWindow(box,width,height,false);
            win.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.TRANSPARENT));
            win.setClippingEnabled(true);
            win.setOutsideTouchable(false);
            // A zero-alpha TextureView may stop receiving texture callbacks.
            // Keep the empty surface composited but transparent and pass all
            // touches through until a decoded picture has actually arrived.
            box.setAlpha(.005f);
            win.setTouchable(false);
            texture.setSurfaceTextureListener(this);
            win.setOnDismissListener(()->{if(panel==this)dismiss();});
            box.setContentDescription("视频通话，拖动改变位置");
            box.setOnTouchListener((v,e)->{
                if(e.getActionMasked()==MotionEvent.ACTION_DOWN){
                    dragX=e.getRawX()-x;dragY=e.getRawY()-y;
                }else if(e.getActionMasked()==MotionEvent.ACTION_MOVE&&panel==this){
                    moved=true;
                    x=Math.max(0,Math.min(spaceX,Math.round(e.getRawX()-dragX)));
                    y=Math.max(0,Math.min(spaceY,Math.round(e.getRawY()-dragY)));
                    place();
                }
                return true;
            });
        }
        private void computeSize(int w,int h){
            width=Math.round(Math.min(w*.27f,Math.min(152*density,h*.43f)));
            height=Math.round(width*.72f);
            int dx=Math.max(0,w-width),dy=Math.max(0,h-height);
            int edge=Math.round(12*density);
            x=moved&&spaceX>0?Math.round((float)x/spaceX*dx):Math.max(0,dx-edge);
            y=moved&&spaceY>0?Math.round((float)y/spaceY*dy):Math.min(edge,dy);
            spaceX=dx;spaceY=dy;
        }
        void show(){
            if(width<40){dismiss();return;}
            root.addOnLayoutChangeListener(this);
            try{win.showAtLocation(root,Gravity.TOP|Gravity.LEFT,x,y);}
            catch(RuntimeException ignored){dismiss();}
        }
        private void place(){
            if(panel!=this)return;
            if(width<40||!root.isAttachedToWindow()){dismiss();return;}
            try{win.update(x,y,width,height);}
            catch(RuntimeException ignored){dismiss();}
        }
        @Override public void onLayoutChange(View v,int l,int t,int r,int b,int ol,int ot,int or,int ob){
            if(panel!=this||(r-l==or-ol&&b-t==ob-ot))return;
            computeSize(r-l,b-t);
            place();
        }
        private void reveal(boolean show){
            if(visible==show||panel!=this)return;
            visible=show;
            box.setAlpha(show?1f:.005f);
            win.setTouchable(show);
            try{win.update();}catch(RuntimeException ignored){dismiss();return;}
            main.removeCallbacks(expire);
            if(show)main.postDelayed(expire,3000);
        }
        private void checkFrames(){
            if(!visible||panel!=this)return;
            long wait=3000-(SystemClock.elapsedRealtime()-lastFrame);
            if(wait>0)main.postDelayed(expire,wait);else reveal(false);
        }
        @Override public void onSurfaceTextureUpdated(SurfaceTexture t){
            if(panel!=this||t!=published)return;
            lastFrame=SystemClock.elapsedRealtime();
            if(sample!=null)sample.frame(lastFrame);
            reveal(true);
        }
        @Override public void onSurfaceTextureSizeChanged(SurfaceTexture t,int w,int h){
            if(panel!=this||t!=published||w<=0||h<=0)return;
            // Android resizes the existing buffer queue. Sending a new
            // Surface through Binder would give it a new Java identity and
            // unnecessarily tear down and initialize EGL on the main thread.
            Bundle b=new Bundle();b.putInt("w",w);b.putInt("h",h);
            b.putInt("target",serial);
            owner.send(PANEL_SIZE,b);
        }
        @Override public void onSurfaceTextureAvailable(SurfaceTexture t,int w,int h){
            if(panel!=this||w<=0||h<=0)return;
            if(t==published){onSurfaceTextureSizeChanged(t,w,h);return;}
            Surface output=new Surface(t);
            try{
                Bundle b=new Bundle();b.putParcelable("output",output);b.putInt("w",w);b.putInt("h",h);
                published=t;
                b.putInt("target",serial=++panelSerial);
                meter();
                owner.send(PANEL,b);
            }finally{output.release();}
        }
        private void unpublish(){
            if(published!=null){published=null;meter();owner.send(PANEL,null);}
        }
        @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture t){
            if(panel==this&&t==published){reveal(false);unpublish();}
            return true;
        }
        void stop(){
            root.removeOnLayoutChangeListener(this);
            main.removeCallbacks(expire);
            unpublish();
            win.setOnDismissListener(null);
            try{win.dismiss();}catch(RuntimeException ignored){}
        }
    }
    private void dismiss(){
        Panel old=panel;
        panel=null;popup=null;
        if(old!=null)old.stop();
    }
}
