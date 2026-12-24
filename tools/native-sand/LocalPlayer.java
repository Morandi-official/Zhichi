package cn.twoplay.arcade;

import android.app.Activity;
import com.unity3d.player.UnityPlayer;
import com.unity3d.player.LocalGame;
import com.unity3d.player.IUnityPlayerLifecycleEvents;

/** Only loaded in the private :sand process. No reference to the host Activity. */
public final class LocalPlayer extends UnityPlayer {
    final LocalGame game;
    LocalPlayer(SandActivity activity,SandPlayerService host){
        super(requireActivity(activity),new IUnityPlayerLifecycleEvents(){
            public void onUnityPlayerUnloaded(){host.playerClosed();}
            public void onUnityPlayerQuitted(){host.playerClosed();}
        });
        game=new LocalGame(this,host);
    }
    // MainActivity.fitScreen already excludes the physical cutout before
    // the WebView places the game. The private Unity window has no input
    // and its logical surface is local to that safe rectangle. Do not
    // reserve space for the very same camera hole inside the board again.
    @Override public android.view.WindowInsets dispatchApplyWindowInsets(android.view.WindowInsets insets){
        if(android.os.Build.VERSION.SDK_INT>=28&&insets.getDisplayCutout()!=null)
            insets=insets.consumeDisplayCutout();
        return super.dispatchApplyWindowInsets(insets);
    }
    // libunity calls Activity.getPackageCodePath nonvirtually. A window
    // context or a wrapped service has no Activity receiver in native code.
    private static Activity requireActivity(SandActivity a){
        if(a==null||a.isFinishing()||a.isDestroyed()||a.getWindow()==null||
           a.getIntent()==null||a.getComponentName()==null||a.getPackageCodePath()==null)
            throw new IllegalStateException("Missing Android game activity");
        return a;
    }
    // In this player, displayChanged(0, surface) runs M0.removeView on
    // the UI thread BEFORE it queues L0.nativeRecreateGfxState on UnityMain.
    // The first nativeRender return is not a GPU presentation fence. Keep
    // just that bootstrap child alive until the host observes real pixels.
    private android.view.View bootstrap;
    private boolean switchingOutput;
    boolean showOutput(android.view.Surface next,boolean handoff){
        switchingOutput=handoff||bootstrap!=null;
        try{return displayChanged(0,next);}
        finally{switchingOutput=false;}
    }
    @Override public void removeView(android.view.View child){
        if(switchingOutput&&child!=null&&child.getParent()==this&&
                (bootstrap==null||bootstrap==child)){
            bootstrap=child;
            return;
        }
        super.removeView(child);
    }
    boolean handoffPending(){return bootstrap!=null;}
    void releaseBootstrap(){
        android.view.View previous=bootstrap;
        bootstrap=null;
        if(previous!=null&&previous.getParent()==this)super.removeView(previous);
    }
    void release(SandActivity a){
        try{destroy();}
        finally{
            if(currentActivity==a)currentActivity=null;
            if(currentContext==a)currentContext=null;
        }
    }
    static boolean privateProcess(){
        return android.os.Build.VERSION.SDK_INT>=28&&
                "cn.twoplay.arcade.unity:sand".equals(android.app.Application.getProcessName());
    }
    static void endSession(){
        // Unity quit is terminal. Never reuse IL2CPP globals after a full
        // release. The lobby/call process has a different exact process name.
        if(privateProcess())System.exit(0);
    }
    @Override protected void kill(){ /* The bound service owns this player. */ }
    @Override protected boolean isUaaLUseCase(){return true;}
    void resumePlay(){onStart();onResume();game.active(true);}
    void pausePlay(){game.active(false);onPause();onStop();}
}
