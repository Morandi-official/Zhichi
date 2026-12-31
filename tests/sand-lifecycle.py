"""Run the real MainActivity lifecycle methods with simulated calls and windows."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
src=Path('android/src/cn/twoplay/arcade/MainActivity.java').read_text()
start=src.index('    @Override protected void onStart()')
end=src.index('    @Override protected void onDestroy()',start)
methods=src[start:end]
harness="""
class Base {
    int starts,pauses,stops,resumes;
    protected void onStart(){starts++;}
    protected void onStop(){stops++;}
    protected void onPause(){pauses++;}
    protected void onResume(){resumes++;}
}
class MainActivity extends Base {
    MainActivity sand=this,calls=this,cinema=this,dayMedia=this;
    static class DayGesture { int resets; void clear(){resets++;} }
    final DayGesture dayGesture=new DayGesture();
    long musicTouch,readerTouch;
    boolean musicAway,inCall;
    MainActivity musicFrames=this;
    static class MusicLane {
        int revoked;
        void changed(Runnable change){}
        void scope(String sid,Object view,int n,boolean slow){assert sid.isEmpty();revoked++;}
    }
    static class Room {
        MusicLane lane=new MusicLane();
        MusicLane musicLane(){return lane;}
        boolean musicVideo(){return true;}
    }
    static class SystemClock {static long elapsedRealtime(){return 100;}}
    String offer(String sid,byte[] bytes,long now){return "handle";}
    Runnable pendingFrame;
    void runOnUiThread(Runnable task){pendingFrame=task;}
    final Room rtcRoom=new Room();
    int clears;
    void clear(){clears++;}
    final Music music = new Music(),readerCall = new Music();
    static class Music {
        boolean open,preview;
        void video(boolean enable){preview=enable;}
        boolean switching(){return open;}
        boolean visible(){return open;}
        void home(){open=false;}
        void miniClose(){}
        void close(){open=false;}
    }
    static class JSONObject {static String quote(String s){return s;}}
    boolean trusted(Game g){return g!=null;}
    final Voice readerVoice=new Voice();
    static class Voice { int stopped; void stop(){stopped++;} }
    void dayEvent(String json){}
    static class DayReminders { static void rearm(MainActivity a){} }
    void pause(){}
    Object storageOwner;
    boolean foreground,paused,playing,visible,window,prompt,watch;
    int ended;
    boolean windowActive(){return window;}
    boolean prompting(){return prompt;}
    boolean active(){return watch;}
    void activity(boolean enabled){playing=enabled;}
    void visibility(boolean hidden){visible=!hidden;}
    void gameRefresh(){}
    void immersive(){}
    void resumeCallAudio(){}
    void resume(){}
    void resumePanel(){}
    void pausePanel(){}
    void endCall(){ended++;}
    static class Game {
        int frames;
        void evaluateJavascript(String code, Object cb){if(code.contains("duoMusicMotion"))frames++;}
        int pauses,resumes;
        void onResume(){resumes++;}
        void onPause(){pauses++;}
    }
    Game game=new Game(),musicPage=game;
"""
checks="""
    void check(){
        onStart();assert !foreground;
        onResume();assert visible&&foreground;
        window=true;onPause();assert visible&&foreground&&playing&&!paused;
        assert game.pauses==0&&ended==0;
        onStop();assert !visible&&!foreground&&!playing&&paused;
        assert game.pauses==1&&ended==1;
        // The translucent Activity is resumed. The main UI only gets onStart.
        onStart();assert visible&&foreground&&playing&&!paused;
        assert game.resumes==2;
        window=false;onResume();
        assert visible&&ended==1;
        onPause();assert !visible&&!playing&&ended==2;
        onStop();assert ended==2;
        // The preexisting permission and TV paths must remain unchanged.
        onStart();onResume();prompt=true;onPause();
        assert visible&&!foreground&&ended==2;
        prompt=false;onResume();watch=true;onPause();onStop();
        assert visible&&!foreground&&ended==2;
        assert readerVoice.stopped==pauses;
        assert dayGesture.resets==pauses;
        assert pauses==4&&stops==3&&starts==3&&resumes==4;
        System.out.println("Window handoff, real background, visible return, permissions and TV lifecycle passed");
    }
    void checkMusic(){
        onStart();onResume();music.open=true;
        onPause();onStop();
        assert visible && ended==0;
        musicEvent("shown");assert !music.preview && clears==0;
        inCall=true;musicEvent("shown");assert music.preview && ended==0;
        music.open=false;musicEvent("background");assert clears==1;
        assert !visible && ended==1 && paused;
        onStart();onResume();
        assert !musicAway && visible && !paused && ended==1;
        assert rtcRoom.lane.revoked>0;
        motionGuest(rtcRoom.lane,"test",new byte[5]);pendingFrame.run();
        assert game.frames==1;
        motionGuest(rtcRoom.lane,"test",new byte[5]);
        rtcRoom.lane=new MusicLane();pendingFrame.run();
        assert game.frames==1;
        motionGuest(rtcRoom.lane,"test",new byte[5]);foreground=false;pendingFrame.run();
        assert game.frames==1;
        System.out.println("Music share revoked, old call and background frames discarded");
    }
    void checkReader(){
        onStart();onResume();inCall=true;readerCall.open=true;musicVideo();
        assert readerCall.preview;
        onPause();onStop();assert visible&&ended==0&&!paused;
        onStart();onResume();assert visible&&ended==0&&!readerCall.open;
        onPause();onStop();assert !visible&&ended==1;
        System.out.println("Owned reader call handoff and subsequent true background passed");
    }
    public static void main(String[] args){new MainActivity().checkReader();new MainActivity().check();new MainActivity().checkMusic();}
}
"""
Path('lab').mkdir(exist_ok=True)
with TemporaryDirectory(dir='lab') as d:
    f=Path(d)/'MainActivity.java'
    f.write_text(harness+methods+checks)
    run(['java','-Xmx160m','-jar','tools/ecj.jar','-source','8','-target','8','-proc:none','-d',d,f],check=True)
    run(['java','-ea','-cp',d,'MainActivity'],check=True)
