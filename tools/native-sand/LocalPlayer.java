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
    // libunity calls Activity.getPackageCodePath nonvirtually. A window
    // context or a wrapped service has no Activity receiver in native code.
    private static Activity requireActivity(SandActivity a){
        if(a==null||a.isFinishing()||a.isDestroyed()||a.getWindow()==null||
           a.getIntent()==null||a.getComponentName()==null||a.getPackageCodePath()==null)
            throw new IllegalStateException("Missing Android game activity");
        return a;
    }
    void release(SandActivity a){
        try{destroy();}
        finally{
            if(currentActivity==a)currentActivity=null;
            if(currentContext==a)currentContext=null;
        }
    }
    static void endSession(){
        // Unity quit is terminal. Never reuse IL2CPP globals after a full
        // release. The lobby/call process has a different exact process name.
        if(android.os.Build.VERSION.SDK_INT>=28&&
                "cn.twoplay.arcade.unity:sand".equals(android.app.Application.getProcessName()))
            System.exit(0);
    }
    @Override protected void kill(){ /* The bound service owns this player. */ }
    @Override protected boolean isUaaLUseCase(){return true;}
    void resumePlay(){onStart();onResume();game.active(true);}
    void pausePlay(){game.active(false);onPause();onStop();}
}
