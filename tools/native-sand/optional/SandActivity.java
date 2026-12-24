package cn.twoplay.arcade;

import android.app.Activity;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.Window;
import android.view.WindowManager.LayoutParams;

/**
 * The engine needs a real, framework-attached Activity in its own process.
 * The first Unity surface may take window focus, never touch input. Return
 * focus to MainActivity as soon as display ownership moves to the host.
 */
public final class SandActivity extends Activity {
    private SandPlayerService service;
    private boolean bootFocus;
    // Resolve the platform directories on the Activity thread before constructing
    // the player. Native initialization also runs from threads other than UnityMain.
    // Only this Activity, and only until the first render, returns these snapshots.
    private final java.util.concurrent.atomic.AtomicInteger storage=new java.util.concurrent.atomic.AtomicInteger();
    private volatile java.io.File internalRoot,externalRoot;
    private volatile boolean starting;
    int storageStatus(){return storage.get();}
    private void observed(int value){
        int old;
        do{old=storage.get();}while(!storage.compareAndSet(old,old|value));
    }
    private final class GameDirectory extends java.io.File {
        private final int accessed;
        private final String parent;
        GameDirectory(java.io.File dir,int accessed){
            super(dir,".");
            this.accessed=accessed;
            parent=dir.getPath();
        }
        @Override public String getPath(){
            observed(accessed);
            return super.getPath();
        }
        @Override public String getParent(){
            observed(64);
            return parent;
        }
    }
    // The same native Context also requests the package path. Ignore the
    // Activity thread's constructor preflight. Never retain any path text.
    private Thread owner;
    @Override public String getPackageCodePath(){
        if(starting&&Thread.currentThread()!=owner)observed(128);
        return super.getPackageCodePath();
    }
    private java.io.File prepare(boolean external){
        try{
            java.io.File dir=external?super.getExternalFilesDir(null):super.getFilesDir();
            if(dir==null||!dir.isAbsolute()||!dir.isDirectory()||!dir.canWrite())return null;
            observed(external?1:2);
            return dir;
        }catch(RuntimeException unavailable){return null;}
    }
    void prepareStorage(){
        internalRoot=prepare(false);
        externalRoot=prepare(true);
        owner=Thread.currentThread();
        starting=true;
    }
    void finishStorage(){
        starting=false;
    }
    @Override public java.io.File getFilesDir(){
        if(!starting)return super.getFilesDir();
        observed(8);
        java.io.File root=internalRoot;
        return root==null?super.getFilesDir():new GameDirectory(root,32);
    }
    @Override public java.io.File getExternalFilesDir(String type){
        if(type!=null||!starting)return super.getExternalFilesDir(type);
        observed(4);
        java.io.File root=externalRoot;
        return root==null?super.getExternalFilesDir(null):new GameDirectory(root,16);
    }
    // Android can give this translucent window the Back key after handoff.
    // NOT_TOUCHABLE blocks touch, but accessibility still subtracts a focused
    // app window's full input region. The WebView underneath owns all controls.
    // Change only this window's region, never its bounds or key focus.
    private static final class HostControls {
        static void expose(Window w){
            android.view.AttachedSurfaceControl root=w.getDecorView().getRootSurfaceControl();
            if(root==null)return;
            w.addFlags(LayoutParams.FLAG_NOT_TOUCH_MODAL);
            root.setTouchableRegion(new android.graphics.Region());
        }
    }
    void exposeHostControls(){
        if(android.os.Build.VERSION.SDK_INT<33||isFinishing()||isDestroyed())return;
        try{HostControls.expose(getWindow());}
        catch(RuntimeException|LinkageError unavailable){/* keep existing key and touch routing */}
    }
    private Runnable removeBack;
    private static final class ModernBack {
        static Runnable install(SandActivity screen){
            android.window.OnBackInvokedCallback cb=screen::onBackPressed;
            android.window.OnBackInvokedDispatcher keys=screen.getOnBackInvokedDispatcher();
            keys.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,cb);
            return ()->keys.unregisterOnBackInvokedCallback(cb);
        }
    }
    void bootFocus(boolean enable){
        if(bootFocus==enable)return;
        bootFocus=enable;
        // Never take touch input away from the host SurfaceView.
        if(enable){
            if(android.os.Build.VERSION.SDK_INT>=33)removeBack=ModernBack.install(this);
            getWindow().clearFlags(LayoutParams.FLAG_NOT_FOCUSABLE);
        }else{
            if(removeBack!=null){removeBack.run();removeBack=null;}
            getWindow().addFlags(LayoutParams.FLAG_NOT_FOCUSABLE);
        }
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        if(bootFocus&&service!=null)service.bootFocusChanged(this,focused);
    }
    @Override public boolean dispatchKeyEvent(KeyEvent event){
        if(bootFocus&&event.getKeyCode()==KeyEvent.KEYCODE_BACK){
            if(event.getAction()==KeyEvent.ACTION_UP&&!event.isCanceled())onBackPressed();
            return true;
        }
        return super.dispatchKeyEvent(event);
    }
    @Override public void onBackPressed(){
        if(bootFocus&&service!=null)service.bootBack(this);
        else super.onBackPressed();
    }

    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        Window w=getWindow();
        w.addFlags(LayoutParams.FLAG_NOT_FOCUSABLE | LayoutParams.FLAG_NOT_TOUCHABLE);
        w.clearFlags(LayoutParams.FLAG_DIM_BEHIND);
        w.setBackgroundDrawableResource(android.R.color.transparent);
        w.setWindowAnimations(0);
        service=SandPlayerService.claim(this,getIntent().getIntExtra("launch",0));
        if(service==null)finish();
    }
    // The initial private Unity view and the later external display use
    // the same player container for layout, View.post and window callbacks.
    void mount(LocalPlayer player,int w,int h){
        if(player.getParent()==null){
            setContentView(player,new android.widget.FrameLayout.LayoutParams(w,h));
            player.requestFocus();
            return;
        }
        // Keep the parent's concrete params. Unlike addView, setLayoutParams
        // does not convert them before FrameLayout measures the next frame.
        android.view.ViewGroup.LayoutParams p=player.getLayoutParams();
        if(p.width==w&&p.height==h)return;
        p.width=w;
        p.height=h;
        player.setLayoutParams(p);
    }
    void unmount(LocalPlayer player){
        // displayChanged(0,null) restores Unity's own SurfaceView. Detach
        // the container first so no second rendering surface can appear.
        if(player.getParent() instanceof android.view.ViewGroup)
            ((android.view.ViewGroup)player.getParent()).removeView(player);
    }
    @Override protected void onResume(){
        super.onResume();
        if(service!=null)service.windowResumed(this,true);
    }
    @Override protected void onPause(){
        if(service!=null)service.windowResumed(this,false);
        super.onPause();
    }
    @Override public void setRequestedOrientation(int ignored){ /* MainActivity owns rotation. */ }
    @Override protected void onDestroy(){
        bootFocus(false);
        if(service!=null)service.windowClosed(this);
        service=null;
        super.onDestroy();
    }
}
