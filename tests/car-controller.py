"""Exercise actual CarSession playback methods offline. Uses only virtual, empty controllers."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import os

ecj=Path(os.environ.get('ECJ','tools/ecj.jar')).resolve(strict=True)
session=Path('android/src/cn/twoplay/arcade/CarSession.java').read_text()
begin=session.index('public final class CarSession {')
end=session.index('    // Per-launch lifecycle',begin)
controller=session.index('    private String lease=')
# The Activity lifecycle and RN display classes are not instantiated.
real=session[begin:end]+session[controller:]
source=r'''
import java.util.*;
class SystemClock {
    static long now=100000;
    static long elapsedRealtime(){return now;}
}
class Build {static class VERSION {static int SDK_INT=35;}}
class ComponentName {
    String pkg,name;
    ComponentName(String p,String n){pkg=p;name=n;}
}
class ComponentInfo {
    boolean enabled=true,exported=false;
    String packageName="test.arcade",processName=packageName+".music";
}
class PackageManager {
    static class NameNotFoundException extends Exception {private static final long serialVersionUID=1;}
    ComponentInfo activity=new ComponentInfo(),service=new ComponentInfo();
    boolean missing;
    ComponentInfo getActivityInfo(ComponentName n,int flags)throws NameNotFoundException{return activity;}
    ComponentInfo getServiceInfo(ComponentName n,int flags)throws NameNotFoundException{
        if(missing)throw new NameNotFoundException();
        assert n.name.endsWith(".AutomotiveService");
        return service;
    }
}
class Activity {
    final PackageManager pm=new PackageManager();
    final ArrayDeque<Runnable> queue=new ArrayDeque<>();
    final ArrayList<MediaBrowser> browsers=new ArrayList<>();
    String getPackageName(){return "test.arcade";}
    PackageManager getPackageManager(){return pm;}
    void runOnUiThread(Runnable r){queue.addLast(r);}
    void flush(){while(!queue.isEmpty())queue.removeFirst().run();}
    MediaBrowser last(){flush();return browsers.get(browsers.size()-1);}
}
class Bundle extends HashMap<String,String> {
    private static final long serialVersionUID=1;
    void putString(String key,String value){put(key,value);}
}
// Minimal deterministic JSON output for these ASCII keys and decimal values.
class JSONObject {
    final StringJoiner values=new StringJoiner(",","{","}");
    JSONObject put(String key,Object value){
        values.add("\""+key+"\":"+(value instanceof String?"\""+value+"\"":value.toString()));return this;
    }
    public String toString(){return values.toString();}
}
class org {static class json {static class JSONArray {
    final StringJoiner values=new StringJoiner(",","[","]");
    JSONArray put(Object value){values.add(value.toString());return this;}
    public String toString(){return values.toString();}
}}}
class MediaMetadata {
    static final String METADATA_KEY_MEDIA_ID="id",METADATA_KEY_DURATION="duration";
    String id;long duration;
    String getString(String key){assert key.equals(METADATA_KEY_MEDIA_ID);return id;}
    long getLong(String key){assert key.equals(METADATA_KEY_DURATION);return duration;}
}
class PlaybackState {
    static final int STATE_STOPPED=1,STATE_PAUSED=2,STATE_PLAYING=3,STATE_BUFFERING=6,STATE_CONNECTING=8;
    static final long ACTION_PAUSE=2,ACTION_PLAY=4,ACTION_SEEK_TO=256;
    long pos,updated,actions;
    int state;
    float speed=1;
    int getState(){return state;}
    long getPosition(){return pos;}
    long getLastPositionUpdateTime(){return updated;}
    float getPlaybackSpeed(){return speed;}
    long getActions(){return actions;}
}
class MediaBrowser {
    static class ConnectionCallback {
        public void onConnected(){}
        public void onConnectionFailed(){}
        public void onConnectionSuspended(){}
    }
    final ConnectionCallback cb;
    String root="nm_root",pkg="test.arcade";
    boolean connected,disconnected;
    final MediaMetadata meta=new MediaMetadata();
    final PlaybackState state=new PlaybackState();
    final Controls controls=new Controls();
    MediaBrowser(Activity a,ComponentName component,ConnectionCallback callback,Bundle b){
        assert component.pkg.equals(a.getPackageName())&&component.name.endsWith(".AutomotiveService");
        cb=callback;a.browsers.add(this);
    }
    void connect(){}
    void ready(){connected=true;cb.onConnected();}
    void disconnect(){disconnected=true;connected=false;}
    boolean isConnected(){return connected;}
    String getRoot(){return root;}
    MediaBrowser getSessionToken(){return this;}
    void sample(String id,int s,long pos){meta.id=id;meta.duration=90000;state.state=s;state.pos=pos;state.updated=0;}
}
class Controls {
    List<String> issued=new ArrayList<>();
    boolean denied;
    void sendCustomAction(String command,Bundle b){
        assert command.equals("play_by_id_action")&&b.size()==1&&b.containsKey("songs");
        if(denied)throw new SecurityException();
        issued.add(b.get("songs"));
    }
    void play(){issued.add("play");}
    void pause(){issued.add("pause");}
    void seekTo(long pos){issued.add("seek:"+pos);}
}
class MediaController {
    final MediaBrowser source;
    MediaController(Activity a,MediaBrowser src){source=src;}
    String getPackageName(){return source.pkg;}
    Controls getTransportControls(){return source.controls;}
    PlaybackState getPlaybackState(){return source.state;}
    MediaMetadata getMetadata(){return source.meta;}
}
''' + real + r'''
class Test {
    static final String A="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",B="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    static final String X="9100000000000000123",Y="9100000000000000124";
    final Activity a=new Activity();
    final CarSession c=new CarSession(a,a.getPackageName());
    MediaBrowser join(String sid,boolean follow){
        assert c.renew(sid,follow);MediaBrowser b=a.last();b.ready();return b;
    }
    void unavailable(){
        assert !c.load(A,X)&&!c.same(A,X)&&!c.control("play",X,0)&&c.status().isEmpty();
        assert !c.renew("wrong",true)&&!c.renew(A.toUpperCase(Locale.ROOT),true);
        a.pm.service.exported=true;assert !c.renew(A,true);
        a.pm.service.exported=false;a.pm.service.processName="other";assert !c.renew(A,true);
        a.pm.service.processName=a.getPackageName()+".music";
        a.pm.missing=true;assert !c.renew(A,true);a.pm.missing=false;
        a.flush();assert a.browsers.isEmpty();
        for(boolean other:new boolean[]{false,true}){
            assert c.renew(A,true);MediaBrowser b=a.last();
            if(other)b.pkg="other";else b.root="wrong";
            b.ready();a.flush();assert b.disconnected&&!c.load(A,X);
        }
        MediaBrowser host=join(A,false);host.sample(X,3,123);
        assert c.status().contains(X)&&!c.load(A,Y)&&!c.same(A,X);
        assert c.select(X)&&!c.control("pause",X,0)&&host.controls.issued.isEmpty();
        c.close();a.flush();assert host.disconnected;
    }
    void follow(){
        MediaBrowser b=join(A,true);
        List<String> sent=b.controls.issued;
        assert !c.load(B,X)&&!c.same(B,X);
        for(String bad:new String[]{"","0","01","-2","3.0","8/9","id:4","9223372036854775808","1e5"," 7"}){
            assert !c.load(A,bad);b.sample(bad,3,100);assert c.status().isEmpty();
        }
        assert sent.isEmpty();
        b.sample(Y,2,1000);assert c.load(A,X);
        assert sent.equals(Arrays.asList("[{\"id\":\""+X+"\"}]"));
        assert !c.load(A,X)&&!c.same(A,X)&&!c.control("play",X,0);
        b.sample(X,6,500);
        assert c.status().contains("\"buffering\":true")&&!c.same(A,X);
        b.sample(X,2,500);
        assert c.same(A,X)&&!c.control("play",Y,0);
        b.state.actions=PlaybackState.ACTION_PAUSE;
        assert !c.control("play",X,0);
        b.state.actions=0;assert c.control("play",X,0);
        b.sample(X,3,1234);b.state.updated=SystemClock.now-250;
        assert c.status().equals("{\"id\":\""+X+"\",\"duration\":90000,\"playing\":true,\"pos\":1484,\"buffering\":false,\"ended\":false}");
        assert !c.control("seek",X,2000)&&!c.control("seek",X,90000)&&!c.control("seek",X,-1);
        assert c.control("seek",X,10000)&&!c.control("seek",X,17000);
        assert c.control("pause",X,0)&&!c.control("unknown",X,0);
        b.meta.duration=80000;
        assert !c.control("pause",X,0);
        b.sample(X,1,90000);assert c.status().contains("\"ended\":true")&&!c.same(A,X);
        b.sample(X,3,1000);assert c.same(A,X);
        b.sample(Y,3,1000);assert !c.control("pause",X,0);
        c.close();assert !c.load(A,X)&&!c.control("pause",Y,0)&&c.status().isEmpty();
        assert sent.equals(Arrays.asList("[{\"id\":\""+X+"\"}]","play","seek:10000","pause"));
    }
    void recover(){
        assert c.renew(A,true);c.close();a.flush();assert a.browsers.isEmpty();
        assert c.renew(A,true);MediaBrowser late=a.last();
        assert !c.load(A,X);
        SystemClock.now+=3000;assert c.renew(A,true);
        SystemClock.now+=2200;assert c.renew(A,true);
        MediaBrowser live=a.last();assert late!=live&&late.disconnected;live.ready();
        late.ready();late.cb.onConnectionFailed();
        live.sample(X,2,700);assert c.same(A,X);
        assert c.control("play",X,0)&&late.controls.issued.isEmpty();
        assert c.renew(B,true);MediaBrowser next=a.last();assert live.disconnected;
        next.sample(X,2,700);next.ready();
        assert !c.control("play",X,0)&&!c.load(A,X)&&!c.same(A,X);
        assert c.same(B,X);
        SystemClock.now+=4801;
        assert !c.load(B,Y)&&!c.same(B,X)&&!c.control("play",X,0);
        MediaBrowser renewed=join(B,true);assert renewed!=next&&next.disconnected;
        renewed.controls.denied=true;assert !c.load(B,Y)&&renewed.controls.issued.isEmpty();
        renewed.cb.onConnectionSuspended();assert !c.load(B,X);
        MediaBrowser recovered=join(B,true);assert c.load(B,X);
        assert !c.load(B,Y);SystemClock.now+=1201;assert c.load(B,Y);
        recovered.cb.onConnectionFailed();assert c.status().isEmpty();
        assert renewed.disconnected&&recovered.controls.issued.size()==2;
    }
    void readinessAndThrottle(){
        MediaBrowser b=join(A,true);
        b.sample(Y,2,4000);assert c.load(A,X);
        for(int n=0;n<4;n++){
            SystemClock.now+=2700;
            assert c.renew(A,true)&&!c.load(A,X);
        }
        SystemClock.now+=1200;
        assert c.load(A,X)&&b.controls.issued.size()==2;
        b.sample(X,3,1000);assert c.load(A,X)&&b.controls.issued.size()==2;
        b.meta.duration=0;assert c.status().isEmpty()&&!c.same(A,X);
        b.meta.duration=86400001;assert c.status().isEmpty();
        b.sample(X,2,-1);assert c.status().isEmpty()&&!c.same(A,X);
        b.sample(X,2,90000);assert !c.same(A,X);
        b.sample(X,3,4000);assert c.same(A,X);
        b.state.actions=PlaybackState.ACTION_PLAY;
        assert !c.control("pause",X,0)&&!c.control("seek",X,12000);
        c.close();a.flush();assert b.controls.issued.size()==2;
    }
    void boundaries(){
        MediaBrowser b=join(A,true);b.sample(X,3,2000);
        assert c.same(A,X)&&c.control("seek",X,10000);
        SystemClock.now+=275;
        assert c.same(A,X);
        assert !c.control("seek",X,12000);
        SystemClock.now+=4801;
        assert !c.load(A,Y)&&!c.same(A,X)&&!c.control("pause",X,0);
        assert c.status().isEmpty();
        c.close();assert c.status().isEmpty();
    }
    public static void main(String[] args){
        new Test().unavailable();new Test().follow();new Test().recover();
        new Test().readinessAndThrottle();new Test().boundaries();
        System.out.println("PASS isolated media browser, owner checks, host vs follower, exact decimal ID action, "+
            "metadata confirmation, playback controls, lease expiry, stale callbacks, denial, reconnect and close");
    }
}
'''
with TemporaryDirectory() as tmp:
    path=Path(tmp)/'CarSession.java'
    path.write_text(source)
    run(['java','-Xmx160m','-jar',ecj,'-source','8','-target','8','-proc:none','-warn:-unusedPrivate',
         '-d',tmp,path],check=True,cwd=tmp)
    run(['java','-ea','-cp',tmp,'Test'],check=True)
