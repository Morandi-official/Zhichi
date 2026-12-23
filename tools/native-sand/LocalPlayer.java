package cn.twoplay.arcade;

import android.content.res.Configuration;
import android.view.View;
import com.unity3d.player.UnityPlayer;
import com.unity3d.player.LocalGame;
import com.unity3d.player.IUnityPlayerLifecycleEvents;

/** Optional dependency. Do not shut down the host process on player quit. */
public final class LocalPlayer extends UnityPlayer implements SandHost.Engine {
    private final LocalGame game;
    public LocalPlayer(MainActivity home){
        super(home, new IUnityPlayerLifecycleEvents(){
            public void onUnityPlayerUnloaded(){home.nativeSandClosed();}
            public void onUnityPlayerQuitted(){home.nativeSandClosed();}
        });
        game=new LocalGame(this,home);
    }
    @Override protected void kill(){ /* Android owns the process. */ }
    @Override protected boolean isUaaLUseCase(){return true;}
    @Override public View view(){return this;}
    @Override public void focus(boolean value){windowFocusChanged(value);}
    @Override public void changed(Configuration config){configurationChanged(config);}
    @Override public void resumePlay(){onStart();onResume();game.active(true);}
    @Override public void pausePlay(){game.active(false);onPause();onStop();}
    @Override public void measure(boolean enabled){game.measure(enabled);}
    @Override public int measured(){return game.measured();}
    @Override public void quality(int hz,int percent){game.qualityChanged(hz,percent);}
    @Override public void dispose(){game.active(false);destroy();}
}
