"""Exercise DayMedia's actual input and permission handlers without a microphone."""
from pathlib import Path
import subprocess
import tempfile

directory = Path('android/src/cn/twoplay/arcade')
src = (directory/'DayMedia.java').read_text()


def section(start, end):
    i = src.index(start)
    return src[i:src.index(end, i)]


fixture = """
package cn.twoplay.arcade;
import java.io.RandomAccessFile;
import java.util.ArrayList;
import java.util.concurrent.Executor;
final class DayMedia {
    static final int MIC_REQUEST=2910;
    static final String MIC="microphone";
    static class PackageManager { static final int PERMISSION_GRANTED=0; }
    static class MainActivity {
        int grant=-1,requests;
        boolean available=true;
        boolean dayMediaAvailable(boolean photo){return photo||available;}
        int checkSelfPermission(String permission){return grant;}
        void requestPermissions(String[] permissions,int request){
            assert permissions.length==1 && permissions[0].equals(MIC) && request==MIC_REQUEST;
            requests++;
        }
    }
    static class MediaRecorder {}
    static class Handler {
        final ArrayList<Runnable> delayed=new ArrayList<>();
        void postDelayed(Runnable job,int delay){assert delay==350;delayed.add(job);}
        void removeCallbacksAndMessages(Object token){delayed.clear();}
        void tick(){while(!delayed.isEmpty())delayed.remove(0).run();}
    }
    private final MainActivity activity;
    private final Handler main=new Handler();
    private final Executor audio=Runnable::run;
    int recordings,releases,photos;
    String state;
    void pick(Job j){photos++;picker=1;}
    void record(Job j){assert !j.photo;recordings++;j.recording=true;}
    void stop(Job j){j.stopping=true;finish(j,"result","");}
    void release(Job j){releases++;}
    void send(String id,String next,String text,String mime,int seconds,String data){state=id+"/"+next;}
""" + section('    private final DayVoice hold=', '    // Android may deliver either callback') + section(
    '    private void finish(Job', '    private void send(') + section(
    '    void pause()', '    void destroy()') + """
    public static void main(String[] args){
        MainActivity host=new MainActivity();
        DayMedia m=new DayMedia(host);
        int key=DayVoice.KEY,touch=DayVoice.TOUCH;
        m.action("record","late");
        assert "late/cancel".equals(m.state) && host.requests==0;
        m.press(touch);m.action("record","first");
        assert m.prompting() && host.requests==1;
        m.cancelHold();m.pause();
        m.permission(MIC_REQUEST,new int[]{0});
        assert "first/error".equals(m.state) && !m.prompting() && m.recordings==0;
        m.press(touch);m.action("record","second");
        m.permission(MIC_REQUEST,new int[]{-1});
        assert "second/error".equals(m.state) && !m.prompting() && m.recordings==0;
        m.releasePress(touch);host.grant=0;
        m.press(touch);m.releasePress(touch);m.action("record","delayed");
        assert "delayed/cancel".equals(m.state) && m.recordings==0;
        host.available=false;
        m.press(touch);m.action("record","call");
        assert "call/error".equals(m.state) && m.recordings==0;
        m.releasePress(touch);host.available=true;
        m.press(touch);m.action("record","good");
        m.action("stop","stale");
        assert m.active.recording;
        m.releasePress(touch);m.action("stop","good");m.main.tick();
        assert "good/result".equals(m.state) && m.recordings==1;
        m.press(touch);m.action("record","slide");m.releasePress(touch);
        m.action("cancel","slide");m.main.tick();
        assert "slide/cancel".equals(m.state) && m.active==null;
        m.press(touch);m.action("record","dropped");m.releasePress(touch);
        m.main.tick();
        assert "dropped/cancel".equals(m.state) && m.active==null;
        m.press(key);m.action("record","away");m.pause();
        assert "away/cancel".equals(m.state) && m.active==null;
        m.press(touch);m.action("record","latePermission");
        m.permission(MIC_REQUEST,new int[]{-1});assert m.active.recording;
        m.cancelHold();assert "latePermission/cancel".equals(m.state);
        host.available=false;m.action("photo","picker");m.cancelHold();m.pause();
        assert m.photos==1 && m.active.photo && m.prompting();
        System.out.println("DayMedia controls: permission, release, slide, interruption, stale and missing events, photo picker passed");
    }
}
"""
with tempfile.TemporaryDirectory() as folder:
    test = Path(folder)/'DayMedia.java'
    test.write_text(fixture)
    subprocess.run(['java', '-Xmx128m', '-jar', 'tools/ecj.jar', '-8', '-proc:none',
                    '-warn:none', '-d', folder, directory/'DayVoice.java', test], check=True)
    subprocess.run(['java', '-ea', '-cp', folder, 'cn.twoplay.arcade.DayMedia'], check=True)
