package cn.twoplay.arcade;

import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.SurfaceTexture;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.os.Handler;
import android.os.Looper;
import android.view.ViewOutlineProvider;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;

import org.json.JSONObject;
import org.webrtc.EglBase;
import org.webrtc.EglRenderer;
import org.webrtc.GlRectDrawer;
import org.webrtc.VideoFrame;
import org.webrtc.VideoSink;

/** A noninteractive native layer over the same hit targets as the call controls.
 * A TextureView follows the local WebView between activities. No decoded frames
 * are marshalled across the JS bridge or read back to the CPU. */
final class RtcWindow implements View.OnAttachStateChangeListener, View.OnLayoutChangeListener {
    private final WebView owner;
    private final EglBase.Context context;
    // Video callbacks are on the decoder thread. View changes are main-thread only.
    private volatile EglRenderer music;
    // Only the UI thread computes visibility. The camera thread must not
    // touch Views or retain a texture for a hidden/clipped preview pass.
    private volatile boolean previewVisible;
    private android.view.Surface musicOutput;
    private volatile int aspect;
    private boolean compact;
    private int boxWidth,boxHeight;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final FrameLayout box;
    private final TextView label;
    private final Surface near,far;
    private volatile org.webrtc.SurfaceViewRenderer independent;
    private volatile boolean layered;
    private boolean layerFailed,remoteFast;
    private long layerInvalidAt;
    private volatile long checkLayerAt;
    private JSONObject last;
    private boolean disposed;
    private float radius;
    private long from;
    private int frames;
    // UI-thread TextureView callbacks, not frames delivered by the decoder.
    // Retain only durations. No per-frame allocation, sorting or bridge calls.
    private final int[] intervals=new int[256];
    private long previous;
    private int gapCount,peak;
    int viewMax=-1,viewP95=-1;
    private long musicAt;
    private int musicFps=-1,musicP95=-1,musicMax=-1;
    void resetMusicSample(){musicFps=musicP95=musicMax=-1;}
    void musicSample(android.view.Surface target,int fps,int p95,int max){
        if(from==0||music==null||target!=musicOutput)return;
        long now=SystemClock.elapsedRealtime();
        if(now-musicAt>=2000)resetMusicSample();
        musicAt=now;musicFps=fps;musicP95=p95;musicMax=Math.max(musicMax,max);
    }
    private void restartMeter(){
        previous=0;
        frames=gapCount=peak=0;
        viewMax=viewP95=-1;
        if(from!=0)from=SystemClock.elapsedRealtime();
    }
    // Enabled only for the temporary synthetic measurement activity.
    Runnable remoteUpdate,previewUpdate;
    TextureView syntheticOutput(){return far;}
    private void presented(){
        if(from==0||music!=null||box.getAlpha()==0||box.getVisibility()!=View.VISIBLE||
                far.getVisibility()!=View.VISIBLE)return;
        long t=SystemClock.elapsedRealtime();
        if(previous!=0){
            int gap=(int)Math.min(60000,t-previous);
            intervals[gapCount++%intervals.length]=gap;
            peak=Math.max(peak,gap);
        }
        previous=t;
        frames++;
    }

    private final class Surface extends TextureView implements VideoSink, TextureView.SurfaceTextureListener {
        final EglRenderer renderer;
        volatile boolean closed;
        Surface(String tag,EglBase.Context egl) {
            super(owner.getContext());
            renderer=new EglRenderer(tag);
            renderer.init(egl,EglBase.CONFIG_PLAIN,new GlRectDrawer());
            setSurfaceTextureListener(this);
            setOpaque(true);
            setVisibility(GONE);
        }
        @Override public void onFrame(VideoFrame f){
            if(!closed)renderer.onFrame(f);
        }
        @Override public void onSurfaceTextureAvailable(SurfaceTexture s,int w,int h) {
            if(closed)return;
            renderer.setLayoutAspectRatio((float)w/Math.max(1,h));
            renderer.createEglSurface(s);
        }
        @Override public void onSurfaceTextureSizeChanged(SurfaceTexture s,int w,int h) {
            if(!closed)renderer.setLayoutAspectRatio((float)w/Math.max(1,h));
        }
        @Override public void onSurfaceTextureUpdated(SurfaceTexture s) {
            if(this==far)presented();
            Runnable update=this==far?remoteUpdate:previewUpdate;
            if(update!=null&&music==null&&box.getVisibility()==View.VISIBLE&&box.getAlpha()>0
                    &&getVisibility()==View.VISIBLE)update.run();
        }
        @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture s) {
            if(closed)return true;
            if(this==far)restartMeter();
            renderer.releaseEglSurface(s::release);
            return false;
        }
        void dispose(){
            closed=true;
            setSurfaceTextureListener(null);
            renderer.release();
        }
    }

    RtcWindow(WebView web,EglBase.Context egl) {
        owner=web;context=egl;
        box=new FrameLayout(web.getContext());
        box.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        box.setClipChildren(true);
        box.setClipToOutline(true);
        box.setOutlineProvider(new ViewOutlineProvider(){
            @Override public void getOutline(View v,Outline o){o.setRoundRect(0,0,v.getWidth(),v.getHeight(),radius);}
        });
        far=new Surface("Partner",egl);
        try{near=new Surface("Preview",egl);}
        catch(RuntimeException|LinkageError e){far.dispose();throw e;}
        box.addView(far,new FrameLayout.LayoutParams(-1,-1));
        near.setClipToOutline(true);
        near.setOutlineProvider(new ViewOutlineProvider(){
            @Override public void getOutline(View v,Outline o){o.setRoundRect(0,0,v.getWidth(),v.getHeight(),radius*.55f);}
        });
        box.addView(near,new FrameLayout.LayoutParams(1,1));
        label=new TextView(web.getContext());
        label.setTextColor(Color.WHITE);
        label.setBackgroundColor(0xaf101426);
        label.setPadding(6,1,6,1);
        label.setTextSize(10);
        box.addView(label,new FrameLayout.LayoutParams(-2,-2,Gravity.BOTTOM|Gravity.START));
        web.addOnAttachStateChangeListener(this);
        web.addOnLayoutChangeListener(this);
    }
    // A player/reader popup replaces the covered call window and contains
    // only the remote video. Don't retain the camera texture for another
    // EGL pass under that activity. The WebRTC sender keeps its own sink.
    VideoSink local(){return frame->{if(previewVisible&&music==null)near.onFrame(frame);};}
    VideoSink remote(){return this::display;}
    private void display(VideoFrame f){
        int ratio=Math.round(10000f*f.getRotatedWidth()/Math.max(1,f.getRotatedHeight()));
        if(aspect!=ratio){
            aspect=ratio;
            main.post(()->{if(!disposed)fitRemote();});
        }
        // When the player covers the room, deliver the same decoded frame to
        // its Surface instead of continuing to paint the invisible WebView.
        EglRenderer output=music;
        if(output!=null){output.onFrame(f);return;}
        org.webrtc.SurfaceViewRenderer current=layered?independent:null;
        if(current==null){far.onFrame(f);return;}
        current.onFrame(f);
        // Check a newly created or lost Surface only while frames arrive.
        // The decoder thread must never query Android View or Surface state.
        long now=SystemClock.elapsedRealtime();
        if(now>=checkLayerAt){
            checkLayerAt=now+200;
            main.post(()->checkLayer(current));
        }
    }
    private void checkLayer(org.webrtc.SurfaceViewRenderer target){
        if(!layered||disposed||independent!=target||!target.isShown()||
                !owner.isAttachedToWindow()||target.getHolder().getSurface().isValid()){
            layerInvalidAt=0;
            return;
        }
        long now=SystemClock.elapsedRealtime();
        if(layerInvalidAt==0){layerInvalidAt=now;return;}
        if(now-layerInvalidAt<400)return;
        layerFailed=true;
        chooseLayer(false,true);
        fitRemote();
    }
    // The independent surface stays inside the original hit-free box.
    // Keep a TextureView for partial visibility, old APIs and player handoff.
    // Never put this surface above the application window or its controls.
    private void chooseLayer(boolean available,boolean show){
        boolean enable=available&&show&&android.os.Build.VERSION.SDK_INT>=31&&
            !disposed&&!layerFailed&&music==null;
        if(enable&&independent==null){
            org.webrtc.SurfaceViewRenderer next=null;
            try{
                next=new org.webrtc.SurfaceViewRenderer(owner.getContext());
                next.setVisibility(View.GONE);
                next.setSecure(true);
                next.setZOrderMediaOverlay(true);
                next.init(context,null);
                box.addView(next,0,new FrameLayout.LayoutParams(-1,-1,Gravity.CENTER));
                independent=next;
            }catch(RuntimeException|LinkageError unavailable){
                layerFailed=true;
                if(next!=null)try{next.release();}catch(RuntimeException|LinkageError ignored){}
                enable=false;
            }
        }
        if(independent!=null){
            if(enable)independent.setScalingType(compact?
                org.webrtc.RendererCommon.ScalingType.SCALE_ASPECT_FILL:
                org.webrtc.RendererCommon.ScalingType.SCALE_ASPECT_FIT);
            independent.setVisibility(enable?View.VISIBLE:View.GONE);
        }
        if(layered!=enable){restartMeter();layerInvalidAt=checkLayerAt=0;}
        layered=enable;
        far.setVisibility(show&&!enable&&music==null?View.VISIBLE:View.GONE);
    }
    boolean usesLayer(){return layered;}
    // Receive policy lasts for this window only. It cannot override a crop,
    // an active player surface or a prior Surface creation failure.
    void preferRemoteLayer(){
        if(disposed||layerFailed||remoteFast||android.os.Build.VERSION.SDK_INT<31)return;
        remoteFast=true;
        if(!layered&&music==null)relayout();
    }
    private void fitRemote(){
        if(boxWidth<1||boxHeight<1)return;
        int w=boxWidth,h=boxHeight,a=aspect;
        // Match the web video object's contain policy when expanded; cropping
        // a vertical camera to the entire landscape stage can cut off a face.
        if(!compact&&a>0){
            w=Math.min(w,Math.max(1,Math.round(boxHeight*(a/10000f))));
            h=Math.min(h,Math.max(1,Math.round(boxWidth*(10000f/a))));
        }
        FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)far.getLayoutParams();
        if(w!=p.width||h!=p.height)
            far.setLayoutParams(new FrameLayout.LayoutParams(w,h,Gravity.CENTER));
        if(independent!=null&&layered){
            FrameLayout.LayoutParams lp=(FrameLayout.LayoutParams)independent.getLayoutParams();
            if(lp.width!=w||lp.height!=h)independent.setLayoutParams(
                new FrameLayout.LayoutParams(w,h,Gravity.CENTER));
        }
    }
    // The Binder recipient transfers ownership of this Surface. Only the
    // optional preview is affected if the player process has already exited.
    void musicSurface(android.view.Surface output,int width,int height){
        boolean usable=!disposed&&output!=null&&output.isValid()&&width>0&&height>0;
        if(usable&&musicOutput==output&&music!=null){
            music.setLayoutAspectRatio((float)width/height);
            return;
        }
        resetMusicSample();
        EglRenderer old=music;
        music=null;
        if(old!=null)releaseMusic(old);
        android.view.Surface previous=musicOutput;
        musicOutput=null;
        if(previous!=null)previous.release();
        restartMeter();
        if(!usable){
            if(output!=null&&output!=previous)output.release();
            if(!disposed)relayout();
            return;
        }
        EglRenderer next=null;
        try{
            next=new EglRenderer("MusicPartner");
            next.init(context,EglBase.CONFIG_PLAIN,new GlRectDrawer());
            next.setLayoutAspectRatio((float)width/height);
            next.createEglSurface(output);
            musicOutput=output;
            music=next;
            if(layered)chooseLayer(false,false);
        }catch(RuntimeException|LinkageError ignored){
            if(next!=null)releaseMusic(next);
            output.release();
            if(!disposed)relayout();
        }
    }
    private static void releaseMusic(EglRenderer renderer){
        try{renderer.release();}catch(RuntimeException|LinkageError ignored){}
    }
    void meter(boolean enabled){
        if(enabled==(from!=0))return;
        resetMusicSample();
        from=enabled?SystemClock.elapsedRealtime():0;
        restartMeter();
    }
    int visibleFps(){
        long t=SystemClock.elapsedRealtime();
        viewMax=viewP95=-1;
        if(music!=null){
            if(from==0||musicFps<0||t-musicAt>=2000)return -1;
            int value=musicFps;
            viewP95=musicP95;viewMax=musicMax;
            resetMusicSample();
            return value;
        }
        // SurfaceView has no per-buffer View update callback. Do not
        // report decoder delivery as a displayed frame.
        if(layered||from==0||box.getAlpha()==0||box.getVisibility()!=View.VISIBLE||
                far.getVisibility()!=View.VISIBLE||!far.isShown()){
            restartMeter();return -1;
        }
        if(t-from<400)return -1;
        // A freeze can cross two polls or contain no callbacks at all.
        // Its observed lower bound belongs in max, never in the percentile.
        if(previous>0)viewMax=Math.max(peak,(int)Math.min(60000,t-previous));
        if(gapCount>0){
            int count=Math.min(gapCount,intervals.length);
            java.util.Arrays.sort(intervals,0,count);
            viewP95=intervals[(count*95-1)/100];
        }
        gapCount=peak=0;
        int fps=Math.round(1000f*frames/(t-from));
        frames=0;from=t;
        return fps;
    }
    private void detach(){
        previewVisible=false;
        if(layered)chooseLayer(false,false);
        if(box.getParent() instanceof ViewGroup)((ViewGroup)box.getParent()).removeView(box);
        restartMeter();
    }
    @Override public void onViewDetachedFromWindow(View v){
        // A ViewGroup may still be iterating its children. Never remove
        // the sibling in the middle of that traversal.
        previewVisible=false;
        box.setVisibility(View.GONE);restartMeter();
        main.post(()->{
            if(disposed)return;
            if(owner.isAttachedToWindow())relayout();else detach();
        });
    }
    @Override public void onViewAttachedToWindow(View v){owner.post(this::relayout);}
    @Override public void onLayoutChange(View v,int l,int t,int r,int b,int a,int c,int d,int e){
        if(l!=a||t!=c||r!=d||b!=e){
            if(last!=null&&!matchesViewport(last,r-l,b-t)){previewVisible=false;if(layered)chooseLayer(false,false);box.setAlpha(0f);}
            owner.post(this::relayout);
        }
    }
    private void relayout(){if(!disposed&&last!=null)layout(last);}
    private static int pixel(JSONObject data,String key,int span){
        return Math.round((float)Math.max(-1,Math.min(1,data.optDouble(key,0)))*span);
    }
    private static int tileSpan(JSONObject data,String origin,String size,String end,int start,int screen){
        int width=pixel(data,size,screen);
        // CSS sends each coordinate rounded to five decimals. Rounding
        // position + extent independently can overshoot an unclipped
        // right/bottom edge by one pixel. Shrink to that edge only when
        // all three CSS values agree. Never enlarge the visible area.
        int visible=pixel(data,end,screen)-start;
        if(visible==width-1 && Math.abs(data.optDouble(origin,0)+data.optDouble(size,0)
                -data.optDouble(end,0))<=.00001501)return visible;
        return width;
    }
    private static boolean matchesViewport(JSONObject data,int w,int h){
        double vw=data.optDouble("vw",0),vh=data.optDouble("vh",0);
        if(w<=1||h<=1)return false;
        if(!(vw>0&&vh>0))return true;
        // The CSS viewport may round each edge by one CSS pixel. Do not
        // stretch a pre-rotation rectangle over the new WebView in the gap
        // between Android layout and delivery of the new web coordinates.
        return Math.abs(w*vh-h*vw)<=2.0*(w+h)+.01*w*vh;
    }
    void layout(JSONObject data) {
        if(disposed)return;
        last=data;
        if(!owner.isAttachedToWindow()||!(owner.getParent() instanceof FrameLayout)){detach();return;}
        FrameLayout host=(FrameLayout)owner.getParent();
        int w=owner.getWidth(),h=owner.getHeight();
        if(!matchesViewport(data,w,h)){previewVisible=false;if(layered)chooseLayer(false,false);box.setAlpha(0f);return;}
        int x=pixel(data,"x",w),y=pixel(data,"y",h);
        int width=tileSpan(data,"x","w","right",x,w),height=tileSpan(data,"y","h","bottom",y,h);
        if(width<=1||height<=1){previewVisible=false;if(layered)chooseLayer(false,false);box.setVisibility(View.GONE);return;}
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(width,height,Gravity.TOP|Gravity.LEFT);
        // getX/getY already include the host padding. FrameLayout adds it
        // once more to margins. Cancel it here, including after reparenting.
        lp.leftMargin=Math.round(owner.getX())-host.getPaddingLeft()+x;
        lp.topMargin=Math.round(owner.getY())-host.getPaddingTop()+y;
        if(box.getParent()!=host){detach();host.addView(box,lp);}
        else {
            FrameLayout.LayoutParams prev=(FrameLayout.LayoutParams)box.getLayoutParams();
            if(prev.width!=width||prev.height!=height||prev.leftMargin!=lp.leftMargin||prev.topMargin!=lp.topMargin)box.setLayoutParams(lp);
        }
        // Clip the native layer to the intersection of the inner shell,
        // stage and viewport. A scrolled-away stage must leave no stale tile.
        int left=Math.max(0,Math.max(-x,pixel(data,"left",w)-x));
        int top=Math.max(0,Math.max(-y,pixel(data,"top",h)-y));
        int right=Math.min(width,Math.min(w-x,pixel(data,"right",w)-x));
        int bottom=Math.min(height,Math.min(h-y,pixel(data,"bottom",h)-y));
        if(right<=left||bottom<=top){previewVisible=false;if(layered)chooseLayer(false,false);box.setAlpha(0f);return;}
        if(box.getAlpha()==0||box.getVisibility()!=View.VISIBLE||
                data.optBoolean("remote")!=(layered||far.getVisibility()==View.VISIBLE))restartMeter();
        box.setClipBounds(new android.graphics.Rect(left,top,right,bottom));
        box.setVisibility(View.VISIBLE);
        box.setAlpha(1f);
        radius=Math.min(Math.min(width,height)/2f,Math.max(0,pixel(data,"radius",w)));
        box.invalidateOutline();
        near.invalidateOutline();
        boxWidth=width;boxHeight=height;compact=data.optBoolean("mini");
        chooseLayer((remoteFast||data.optBoolean("layer"))&&left==0&&top==0&&right==width&&bottom==height,
            data.optBoolean("remote"));
        fitRemote();
        int mx=Math.max(0,pixel(data,"mx",w)),my=Math.max(0,pixel(data,"my",h));
        int mw=Math.min(width-mx,pixel(data,"mw",w)),mh=Math.min(height-my,pixel(data,"mh",h));
        boolean preview=data.optBoolean("local")&&mw>0&&mh>0;
        previewVisible=preview && mx<right && my<bottom && mx+mw>left && my+mh>top;
        near.setVisibility(preview?View.VISIBLE:View.GONE);
        if(preview){
            FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)near.getLayoutParams();
            if(p.width!=mw||p.height!=mh||p.leftMargin!=mx||p.topMargin!=my){
                p=new FrameLayout.LayoutParams(mw,mh,Gravity.TOP|Gravity.LEFT);
                p.leftMargin=mx;p.topMargin=my;
                near.setLayoutParams(p);
            }
            near.renderer.setMirror(data.optBoolean("mirror"));
        }
        String text=data.optString("label","");
        label.setText(text.substring(0,Math.min(28,text.length())));
        label.setVisibility(text.isEmpty()?View.GONE:View.VISIBLE);
    }
    void dispose(){
        if(disposed)return;
        disposed=true;
        musicSurface(null,0,0);
        owner.removeOnAttachStateChangeListener(this);
        owner.removeOnLayoutChangeListener(this);
        detach();
        if(independent!=null){
            try{independent.release();}catch(RuntimeException|LinkageError ignored){}
            independent=null;
        }
        near.dispose();far.dispose();
    }
}
