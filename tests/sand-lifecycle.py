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
    MainActivity sand=this,calls=this,cinema=this,dayVoice=this,dayMedia=this;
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
        int pauses,resumes;
        void onResume(){resumes++;}
        void onPause(){pauses++;}
    }
    Game game=new Game();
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
        assert pauses==4&&stops==3&&starts==3&&resumes==4;
        System.out.println("Window handoff, real background, visible return, permissions and TV lifecycle passed");
    }
    public static void main(String[] args){new MainActivity().check();}
}
"""
Path('lab').mkdir(exist_ok=True)
with TemporaryDirectory(dir='lab') as d:
    f=Path(d)/'MainActivity.java'
    f.write_text(harness+methods+checks)
    run(['java','-Xmx160m','-jar','tools/ecj.jar','-source','8','-target','8','-proc:none','-d',d,f],check=True)
    run(['java','-ea','-cp',d,'MainActivity'],check=True)
