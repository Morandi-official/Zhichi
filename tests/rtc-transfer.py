"""Exercise the native-to-WebView capture grant across real RTC room transitions, offline."""
from pathlib import Path
from tempfile import TemporaryDirectory
import ast
import os
import subprocess

ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'android/src/cn/twoplay/arcade'
activity=(SRC/'MainActivity.java').read_text()
room=(SRC/'RtcRoom.java').read_text()
media=(SRC/'CallMedia.java').read_text()
# Share the event-driven fake engine, clock and WebView from the existing
# RTC handoff test without importing and running its top-level test suite.
fixture=ast.parse((ROOT/'tests/rtc-handoff.py').read_text())
stubs=next(ast.literal_eval(n.value) for n in fixture.body if isinstance(n,ast.Assign)
           and any(isinstance(t,ast.Name) and t.id=='stubs' for t in n.targets))
stubs=stubs[:stubs.index('class MainActivity{')]+stubs[stubs.index('class EglBase{'):]
stubs=stubs.replace('class SystemClock{','class SystemClock{static long uptimeMillis(){return now;}')
stubs=stubs.replace('class LocalSite{','class LocalSite{static boolean isAppOrigin(String s){return "local".equals(s);}')
# Keep the real Activity visibility and focus decisions. Only the Android
# window, system permissions and trusted-page identities are test doubles.
def methods(start,end):
    i=activity.index(start)
    return activity[i:activity.index(end,i)]
stubs+="""
class Manifest{static class permission{static String RECORD_AUDIO="A",CAMERA="V";}}
class PackageManager{static final int PERMISSION_GRANTED=0;}
class PermissionRequest {
    static final String RESOURCE_AUDIO_CAPTURE="mic", RESOURCE_VIDEO_CAPTURE="cam";
    final String[] resources;
    int grants,denials;
    String origin="local";
    PermissionRequest(String...r){resources=r;}
    String getOrigin(){return origin;}
    String[] getResources(){return resources;}
    void deny(){assert grants+denials==0;denials++;}
    void grant(String[] granted){
        assert grants+denials==0;
        assert Set.of(granted).equals(Set.of(resources));
        grants++;
    }
}
class CallAudioRoute {
    static CallAudioRoute start(MainActivity a){return new CallAudioRoute();}
    void close(){}
}
class MainActivity {
    static class Window {
        boolean on;
        boolean visible(){return on;}
        boolean keyFocus(){return on;}
    }
    final Window music=new Window(),readerCall=new Window(),cinema=new Window(),sand=new Window();
    final WebView page=new WebView();
    boolean foreground=true,focus=true,inCall,camera=true,mic=true;
    int dialogs;
    boolean trusted(WebView w){return w==page;}
    boolean choosingPhotos(){return false;}
    boolean atHome(){return foreground;}
    boolean hasWindowFocus(){return focus;}
    void musicVideo(){}
    int checkSelfPermission(String s){return ("A".equals(s)?mic:camera)?0:-1;}
    void requestPermissions(String[] p,int code){dialogs++;}
"""+methods('boolean visibleApp(', 'boolean mayPickPhotos(')+methods('boolean captureFocus()', 'void sandFocused()')+'}\n'

checks="""
class Check{
    final MainActivity a=new MainActivity();
    final WebView w=a.page;
    final CallMedia calls=new CallMedia(a);
    final RtcRoom room=new RtcRoom(a,calls);
    final String id="0123456789abcdef";
    void send(String op){room.command(w,id,op,"");}
    void open(boolean reader){
        calls.interaction();
        send("permit");
        assert w.count("permitted")==1;
        a.inCall=true;
        send("start");
        assert room.musicVideo();
        a.foreground=a.focus=false;
        (reader?a.readerCall:a.music).on=true;
        assert a.visibleApp(w)&&!a.captureFocus();
    }
    PermissionRequest request(String... resources){
        PermissionRequest p=new PermissionRequest(resources);
        calls.request(w,p);
        return p;
    }
    void transfer(boolean video){
        if(!video)room.command(w,id,"configure","off");
        send("transfer");
        assert RtcEngine.latest.closed;
        assert w.count("transferred")==0;
        assert request("mic","cam").denials==1;
        RtcEngine.latest.release();
        assert w.count("transferred")==1;
        // AndroidRtc.close() retires only the native leg, before getUserMedia.
        send("end");
    }
    void returned(){
        a.music.on=a.readerCall.on=false;
        a.foreground=a.focus=true;
        calls.resume();
        assert a.dialogs==0;
    }
    void visible(boolean reader){
        open(reader);
        transfer(true);
        PermissionRequest p=request("mic","cam");
        assert p.grants==1:"approved capture stuck behind the host focus gate";
        assert request("mic").denials==1&&request("cam").denials==1;
        returned();
        assert p.grants==1;
    }
    void normal(){
        calls.interaction();calls.arm(w,true,true);
        a.foreground=a.focus=false;a.music.on=a.inCall=true;
        PermissionRequest ordinary=request("mic","cam");
        assert ordinary.grants==0;
        calls.end();
        assert ordinary.denials==1;
        calls.interaction();calls.arm(w,true,true);
        assert request("mic","cam").denials==1;
        returned();
        calls.interaction();calls.arm(w,true,true);
        assert request("mic","cam").grants==1;
    }
    void split(){
        open(false);transfer(true);
        PermissionRequest remote=new PermissionRequest("mic");
        remote.origin="other";calls.request(w,remote);
        assert remote.denials==1;
        PermissionRequest wrong=new PermissionRequest("mic");
        calls.request(new WebView(),wrong);
        assert wrong.denials==1;
        assert request("unknown").denials==1;
        assert request("mic").grants==1;
        assert request("mic").denials==1;
        assert request("cam").grants==1;
        assert request("cam").denials==1;
    }
    void off(){
        open(true);transfer(false);
        assert request("cam").denials==1;
        assert request("mic").grants==1;
        assert request("cam").denials==1;
    }
    void refused(int mode){
        open(false);transfer(true);
        switch(mode){
            case 0: a.mic=false;break;
            case 1: a.camera=false;break;
            case 2: a.inCall=false;break;
            case 3: a.music.on=false;break;
            case 4: calls.end();break;
            case 5: Handler.step(8001);break;
        }
        PermissionRequest p=request("mic","cam");
        assert p.denials==1&&a.dialogs==0;
        returned();
        assert p.grants==0;
    }
    public static void main(String[] args){
        new Check().visible(false);new Check().visible(true);
        new Check().normal();new Check().split();new Check().off();
        for(int i=0;i<6;i++)new Check().refused(i);
        System.out.println("PASS RTC capture transfer: player, reader, release, focus, consent, origin, masks, revocation, hangup and expiry");
    }
}
"""
with TemporaryDirectory() as tmp:
    src=Path(tmp)/'Check.java'
    src.write_text('import java.util.*;\n'+stubs+media[media.index('final class CallMedia'):]
                   +room[room.index('final class RtcRoom'):].replace('android.view.Surface','Surface')+checks)
    ecj=Path(os.environ.get('ECJ_JAR',ROOT/'tools/ecj.jar')).resolve()
    subprocess.run(['java','-Xmx160m','-jar',ecj,'-17','-proc:none','-d',tmp,src],check=True,timeout=45)
    subprocess.run(['java','-ea','-cp',tmp,'Check'],check=True,timeout=20)
