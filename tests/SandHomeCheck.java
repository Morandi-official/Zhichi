package com.unity3d.player;

import android.os.Looper;
import java.util.ArrayDeque;
import static android.os.Looper.tick;

// The production LocalGame is compiled against this isolated queue. Drain
// jobs explicitly, so a JNI call on the input/UI path fails immediately.
final class UnityPlayer {
    final ArrayDeque<Runnable> jobs=new ArrayDeque<>();
    static boolean draining;
    static int state,root,calls,selected=-1,scrollOK;
    static int ranks,used;
    static int pass(int target,int completed,int serial){
        assert draining:"pass used outside UnityMain";
        if(target==0)return used;
        assert target==811&&completed==500&&serial==used+1;
        return ++used;
    }
    static int rank(int close){
        assert draining:"ranking action escaped UnityMain";
        assert close==(ranks&1);
        ranks++;
        return 1;
    }
    static int scroll(int chapter){
        assert draining;
        selected=chapter;
        return scrollOK;
    }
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
    static int tab,passed,mask,updates;
    static final LocalGame.Host host=new LocalGame.Host(){
        public void note(String s){throw new AssertionError();}
        public void haptic(){throw new AssertionError();}
        public void request(int id,int price,String title,String s){throw new AssertionError();}
        public void menu(int page,int cleared,int bits){
            assert !UnityPlayer.draining;
            updates++;tab=page;passed=cleared;mask=bits;
        }
    };
    static final LocalGame game=new LocalGame(player,host);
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
    static int gain=-1,frameRate;
    static boolean during;
    static int mix(int hz,int level){
        assert UnityPlayer.draining:"mix escaped UnityMain";
        gain=level;frameRate=hz;
        if(during){
            during=false;
            game.qualityChanged(120,100); // while JNI is in progress
        }
        return 1;
    }
    static void volume(){
        Looper.reset();
        game.active(true);
        game.qualityChanged(60,0);
        player.drain();tick(0);
        assert frameRate==60&&gain==0;
        // Muted scene: recheck pooled sources. Don't accumulate GL jobs
        // if the engine is temporarily busy with other scene work.
        tick(5000);player.drain();tick(0);
        assert frameRate==0&&gain==0;
        for(int i=1;i<=22;i++)game.qualityChanged(90,i);
        during=true;
        player.drain();tick(0);
        assert frameRate==90&&gain==22;
        for(int n:new int[]{47,72,97,100}){
            if(n!=47)tick(16);
            player.drain();tick(0);
            assert gain==n&&frameRate==(n==47?120:0);
        }
        // Full volume is idle. A mute cancels a live ramp immediately.
        idle(5000);
        game.qualityChanged(120,5);
        player.drain();tick(0);
        assert gain==75;
        game.qualityChanged(120,0);
        player.drain();tick(0);
        assert gain==0;
        game.qualityChanged(120,100);
        game.active(false);game.active(true);
        player.drain();idle(5000);
        assert gain==0;
        game.qualityChanged(90,8);
        player.drain(); // pause before the old reply arrives
        game.active(false);game.active(true);
        game.qualityChanged(60,100);
        tick(0);player.drain();idle(5000);
        assert gain==100&&frameRate==60;
        game.qualityChanged(90,101);
        game.qualityChanged(90,-1);
        idle(5000);
        game.active(false);
        System.out.println("Sand volume: initial mute, final GL write, ramp, refresh, stale jobs and pause passed.");
    }
    public static void main(String[] args){
        volume();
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
        // A real initial home needs no input. Its icon mask is independent
        // of the level count. Subsequent page switches are coalesced.
        Looper.reset();
        LocalGame fresh=new LocalGame(player,host);
        fresh.active(true);UnityPlayer.root=1;
        fresh.sync(-1,-1,-1,-1,-1,row->{assert row[5]==1;});
        player.drain();tick(0);
        UnityPlayer.state=31<<16|500<<4|5;
        player.drain();tick(0);
        assert tab==1&&mask==31&&passed==500;
        int seen=updates;probe(150,UnityPlayer.state);assert updates==seen;
        fresh.homeMayChange();probe(16,500<<4|9);
        assert tab==2&&mask==0&&passed==500;
        fresh.voucher(0,0,0,r->{assert r[0]==0;});
        player.drain();tick(0);
        fresh.voucher(500,500,1,r->{assert r==null;});
        fresh.voucher(501,500,1,r->{assert r==null;});
        fresh.voucher(811,499,1,r->{assert r==null;});
        fresh.voucher(2501,500,1,r->{assert r==null;});
        fresh.voucher(811,500,10001,r->{assert r==null;});
        fresh.voucher(811,500,0,r->{assert r==null;});
        fresh.voucher(811,500,1,r->{assert r[0]==1;});
        fresh.voucher(811,500,1,r->{assert r==null;});
        player.drain();tick(0);
        assert UnityPlayer.used==1;
        UnityPlayer.used=2;
        for(int i=3;i<=7;i++){
            final int expected=i;
            fresh.voucher(811,500,i,r->{assert r[0]==expected;});
            player.drain();tick(0);
            assert UnityPlayer.used==i;
        }
        fresh.voucher(0,0,0,r->{assert r[0]==7;});
        player.drain();tick(0);
        UnityPlayer.used=10001;
        fresh.voucher(0,0,0,r->{assert r==null;});
        player.drain();tick(0);
        UnityPlayer.used=7;
        fresh.album(-1);fresh.album(2);fresh.album(5);idle(0);
        fresh.album(1);player.drain();tick(0);
        assert UnityPlayer.selected==1;
        UnityPlayer.selected=-1;
        fresh.homeMayChange();probe(16,2);
        assert tab==0;
        fresh.album(1);idle(27);
        assert UnityPlayer.selected==-1;
        probe(21,2500<<4|9);assert tab==2&&passed==2500;
        UnityPlayer.scrollOK=1;fresh.album(4);player.drain();tick(0);
        assert UnityPlayer.selected==4;
        fresh.homeMayChange();probe(16,2500<<4|13);
        assert tab==3&&mask==0;
        fresh.homeMayChange();probe(16,2501<<4|9);assert tab==0;
        // Explicit card masks are valid only with tab 0 and state 2.
        // Preserve all three switch bits even when every toggle is off.
        int delay=96;
        for(int card:new int[]{23,16,24,31,3,5,11,4,2,12}){
            fresh.homeMayChange();probe(delay,card<<16|2);
            assert tab==0&&passed==0&&mask==(card==12?0:card);
            delay=16;
        }
        fresh.homeMayChange();probe(96,23<<16|13);
        assert tab==3&&passed==0&&mask==0;
        fresh.homeMayChange();probe(16,2);
        assert tab==0&&mask==0;
        fresh.rank(true);fresh.rank(false);idle(1);
        fresh.homeMayChange();probe(96,5);
        for(int n=0;n<3;n++){
            fresh.rank(false);fresh.rank(false);player.drain();tick(0);
            probe(16,5); // the native popup is still opening
            fresh.rank(false);idle(1);
            probe(47,1<<16|2);assert tab==0&&mask==1;
            fresh.rank(false);idle(1);
            fresh.rank(true);fresh.rank(true);player.drain();tick(0);
            probe(16,5);assert tab==1&&mask==0;
        }
        assert UnityPlayer.ranks==6;
        fresh.rank(false);fresh.active(false);fresh.active(true);
        player.drain();assert UnityPlayer.ranks==6;
        fresh.active(false);idle(60000);
        System.out.println("Home refresh: wallet gate, Unity queue, debounce, bounded retries, tail, pause and stale jobs passed.");
    }
}
