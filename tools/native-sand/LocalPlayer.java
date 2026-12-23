package cn.twoplay.arcade;

import android.content.Context;
import com.unity3d.player.UnityPlayer;
import com.unity3d.player.LocalGame;
import com.unity3d.player.IUnityPlayerLifecycleEvents;

/** Only loaded in the private :sand process. No reference to the host Activity. */
public final class LocalPlayer extends UnityPlayer {
    final LocalGame game;
    LocalPlayer(Context context,SandPlayerService host){
        super(context,new IUnityPlayerLifecycleEvents(){
            public void onUnityPlayerUnloaded(){host.playerClosed();}
            public void onUnityPlayerQuitted(){host.playerClosed();}
        });
        game=new LocalGame(this,host);
    }
    @Override protected void kill(){ /* The bound service owns this player. */ }
    @Override protected boolean isUaaLUseCase(){return true;}
    void resumePlay(){onStart();onResume();game.active(true);}
    void pausePlay(){game.active(false);onPause();onStop();}
}
