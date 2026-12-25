package com.unity3d.player;

import android.os.Looper;
import java.util.ArrayDeque;
import static android.os.Looper.tick;

// The production LocalGame is compiled against this isolated queue. Drain
// jobs explicitly, so a JNI call on the input/UI path fails immediately.
final class UnityPlayer {
    final ArrayDeque<Runnable> jobs=new ArrayDeque<>();
    static boolean draining;
    static int state,root,calls;
    static int inspect(){
        assert draining:"scene traversal escaped UnityMain";
        calls++;
        return state;
    }
    void queueGLThreadEvent(Runnable r){jobs.add(r);}
    void drain(){
        assert jobs.size()==1:"expected exactly one Unity job, got "+jobs.size();
        draining=true;
        try{jobs.remove().run();}finally{draining=false;}
    }
    void sendSurfaceChangedEvent(){}
    static void UnitySendMessage(String a,String b,String c){}
}

public class SandHomeCheck {
    static final UnityPlayer player=new UnityPlayer();
    static final LocalGame game=new LocalGame(player,null);
    static void idle(int ms){tick(ms);assert player.jobs.isEmpty();}
    static void probe(int ms,int state){
        idle(ms-1);
        tick(1);
        int before=UnityPlayer.calls;
        UnityPlayer.state=state;
        player.drain();tick(0);
        assert UnityPlayer.calls==before+1;
    }
    static void tabs(int state){
        for(int delay=150; delay<=2400; delay*=2)probe(delay,state);
        idle(60000);
    }
    static void wallet(int stage){
        UnityPlayer.root=stage;
        game.sync(-1,-1,-1,-1,-1,row->{assert row!=null&&row[5]==stage;});
        player.drain();tick(0);
    }
    public static void main(String[] args){
        Looper.reset();
        game.active(true);
        game.homeMayChange();idle(5000);
        wallet(0);game.homeMayChange();idle(5000);
        wallet(2);idle(5000);
        for(int i=0;i<60;i++){idle(70);game.homeMayChange();}
        probe(96,1);tabs(1);
        game.homeMayChange();
        probe(96,0);probe(1400,0);idle(60000);
        game.homeMayChange();
        probe(96,2);tabs(2);
        game.homeMayChange();
        probe(96,0);probe(1400,2);tabs(1);
        // A slow page can still report the old home before the new one.
        game.homeMayChange();
        probe(96,1);probe(150,2);probe(300,2);probe(600,1);
        probe(1200,1);probe(2400,1);idle(60000);
        // More input while the engine is stalled produces just one follow-up.
        game.homeMayChange();tick(96);
        for(int i=0;i<10;i++){game.homeMayChange();tick(700);}
        player.drain();tick(0);
        probe(96,1);tabs(1);
        // Pause cancels timers and invalidates already posted jobs and replies.
        game.homeMayChange();tick(95);game.active(false);idle(60000);
        game.active(true);game.homeMayChange();tick(96);game.active(false);
        int before=UnityPlayer.calls;
        game.active(true);player.drain();idle(60000);
        assert UnityPlayer.calls==before:"previous session reached JNI";
        game.homeMayChange();tick(96);UnityPlayer.state=2;player.drain();
        game.active(false);game.active(true);game.homeMayChange();
        probe(96,1);tabs(1);
        assert UnityPlayer.calls==before+7;
        game.active(false);game.homeMayChange();idle(60000);
        System.out.println("Home refresh: wallet gate, Unity queue, debounce, bounded retries, tail, pause and stale jobs passed.");
    }
}
