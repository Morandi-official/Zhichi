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
    private final Handler main=new Handler(Looper.getMainLooper());
    private final FrameLayout box;
    private final TextView label;
    private final Surface near,far;
    private JSONObject last;
    private boolean disposed;
    private float radius;
    private long from;
    private int frames;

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
            if(this==far&&from>0)frames++;
        }
        @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture s) {
            if(closed)return true;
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
        owner=web;
        box=new FrameLayout(web.getContext());
        box.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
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
    VideoSink local(){return near;}
    VideoSink remote(){return far;}
    void meter(boolean enabled){
        if(enabled==(from!=0))return;
        from=enabled?SystemClock.elapsedRealtime():0;
        frames=0;
    }
    int visibleFps(){
        long t=SystemClock.elapsedRealtime();
        if(from==0||far.getVisibility()!=View.VISIBLE||!far.isShown()||t-from<400)return -1;
        int fps=Math.round(1000f*frames/(t-from));
        frames=0;from=t;
        return fps;
    }
    private void detach(){
        if(box.getParent() instanceof ViewGroup)((ViewGroup)box.getParent()).removeView(box);
        frames=0;
        if(from!=0)from=SystemClock.elapsedRealtime();
    }
    @Override public void onViewDetachedFromWindow(View v){
        // A ViewGroup may still be iterating its children. Never remove
        // the sibling in the middle of that traversal.
        box.setVisibility(View.GONE);
        main.post(()->{
            if(disposed)return;
            if(owner.isAttachedToWindow())relayout();else detach();
        });
    }
    @Override public void onViewAttachedToWindow(View v){owner.post(this::relayout);}
    @Override public void onLayoutChange(View v,int l,int t,int r,int b,int a,int c,int d,int e){
        if(l!=a||t!=c||r!=d||b!=e)owner.post(this::relayout);
    }
    private void relayout(){if(!disposed&&last!=null)layout(last);}
    private static int pixel(JSONObject data,String key,int span){
        return Math.round((float)Math.max(-1,Math.min(1,data.optDouble(key,0)))*span);
    }
    void layout(JSONObject data) {
        if(disposed)return;
        last=data;
        if(!owner.isAttachedToWindow()||!(owner.getParent() instanceof FrameLayout)){detach();return;}
        FrameLayout host=(FrameLayout)owner.getParent();
        int w=owner.getWidth(),h=owner.getHeight();
        int width=pixel(data,"w",w),height=pixel(data,"h",h);
        if(width<=1||height<=1){box.setVisibility(View.GONE);return;}
        int x=pixel(data,"x",w),y=pixel(data,"y",h);
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(width,height,Gravity.TOP|Gravity.LEFT);
        lp.leftMargin=owner.getLeft()+x;lp.topMargin=owner.getTop()+y;
        if(box.getParent()!=host){detach();host.addView(box,lp);}
        else {
            FrameLayout.LayoutParams prev=(FrameLayout.LayoutParams)box.getLayoutParams();
            if(prev.width!=width||prev.height!=height||prev.leftMargin!=lp.leftMargin||prev.topMargin!=lp.topMargin)box.setLayoutParams(lp);
        }
        box.setVisibility(View.VISIBLE);
        radius=Math.max(0,pixel(data,"radius",w));
        box.invalidateOutline();
        android.graphics.Rect crop=new android.graphics.Rect(Math.max(0,pixel(data,"left",w)-x),
            Math.max(0,pixel(data,"top",h)-y),Math.min(width,pixel(data,"right",w)-x),
            Math.min(height,pixel(data,"bottom",h)-y));
        box.setClipBounds(crop);
        far.setVisibility(data.optBoolean("remote")?View.VISIBLE:View.GONE);
        near.setVisibility(data.optBoolean("local")?View.VISIBLE:View.GONE);
        if(near.getVisibility()==View.VISIBLE){
            FrameLayout.LayoutParams p=new FrameLayout.LayoutParams(Math.max(1,pixel(data,"mw",w)),Math.max(1,pixel(data,"mh",h)),Gravity.TOP|Gravity.LEFT);
            p.leftMargin=pixel(data,"mx",w);p.topMargin=pixel(data,"my",h);
            near.setLayoutParams(p);near.renderer.setMirror(data.optBoolean("mirror"));
        }
        String text=data.optString("label","");
        label.setText(text.substring(0,Math.min(28,text.length())));
        label.setVisibility(text.isEmpty()?View.GONE:View.VISIBLE);
    }
    void dispose(){
        if(disposed)return;
        disposed=true;
        owner.removeOnAttachStateChangeListener(this);
        owner.removeOnLayoutChangeListener(this);
        detach();near.dispose();far.dispose();
    }
}
