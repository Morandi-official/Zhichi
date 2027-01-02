"""Compile the real RtcRoom against offline, event-driven Java fixtures."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import subprocess

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT/'android/src/cn/twoplay/arcade/RtcRoom.java').read_text()
room = source[source.index('final class RtcRoom'):].replace('android.view.Surface','Surface')
stubs = """
class Surface{void release(){}}
class Build{static String[] SUPPORTED_ABIS={"arm64-v8a"};}
class Uri{static Uri parse(String s){return new Uri();} String getHost(){return "localhost";}}
class LocalSite{static String SAND_EXIT="";}
class SystemClock{static long now=20;static long elapsedRealtime(){return now;}}
class Looper{static Looper getMainLooper(){return null;}}
class Handler{
 static Map<Runnable,Long> jobs=new LinkedHashMap<>();
 Handler(Looper loop){}
 void removeCallbacks(Runnable r){jobs.remove(r);}
 void postDelayed(Runnable r,long delay){jobs.put(r,SystemClock.now+delay);}
 static void step(long ms){
   long end=SystemClock.now+ms;
   while(!jobs.isEmpty()){
     var e=Collections.min(jobs.entrySet(),Map.Entry.comparingByValue());
     if(e.getValue()>end)break;
     SystemClock.now=e.getValue();jobs.remove(e.getKey());e.getKey().run();
   }
   SystemClock.now=end;
 }
}
// No remote data or media. These tokens represent the test options only.
class JSONException extends Exception{
 private static final long serialVersionUID=1L;
 JSONException(String s){super(s);}
}
class JSONObject{
 String body="";
 JSONObject(){}
 JSONObject(String text){body=text;}
 static String quote(String text){return text;}
 boolean optBoolean(String k){return optBoolean(k,false);}
 boolean optBoolean(String k,boolean fallback){
   if(k.equals("stats"))return body.startsWith("stats");
   if(k.equals("remoteVideo"))return body.endsWith("remote");
   return k.equals("video")&&body.equals("off")?false:fallback;
 }
 JSONArray getJSONArray(String k){return new JSONArray();}
 JSONObject getJSONObject(String k){return this;}
 String getString(String k){return body;}
 boolean getBoolean(String k){return true;}
 void remove(String k){}
 void put(String k,int n)throws JSONException{}
}
class JSONArray{int length(){return 0;} JSONObject getJSONObject(int i){return new JSONObject();}}
class WebView{
 final List<String> events=new ArrayList<>();
 void evaluateJavascript(String js,Object unused){events.add(js);}
 int count(String key){return (int)events.stream().filter(v->v.contains(key)).count();}
}
class MainActivity{
 boolean focused=true,trusted=true;
 boolean visibleApp(WebView v){return trusted&&focused;}
 boolean trusted(WebView v){return trusted;}
 void musicVideo(){}
}
class CallMedia{
 int grants,transfers;
 boolean camera,allowed=true;
 void arm(WebView v,boolean m,boolean c){}
 void prepareArrival(WebView v){}
 void nativeGrant(WebView v,java.util.function.Consumer<Boolean> result){grants++;result.accept(allowed);}
 boolean transfer(WebView v,boolean b){transfers++;camera=b;return allowed;}
 boolean allowResumeCamera(WebView v){return false;}
}
class EglBase{
 static EglBase create(){return new EglBase();}
 Object getEglBaseContext(){return null;}
 void release(){}
}
class RtcWindow{
 static int layouts,promotions;
 void preferRemoteLayer(){promotions++;}
 RtcWindow(WebView v,Object context){}
 void musicSurface(Surface s,int w,int h){}
 void layout(JSONObject d){layouts++;}
 void meter(boolean b){}
 static int panels;
 void resetMusicSample(){}
 void musicSample(Surface s,int fps,int p95,int max){panels++;}
 int viewMax=-1,viewP95=-1;
 int visibleFps(){return -1;}
 void dispose(){}
 Object local(){return null;}
 Object remote(){return null;}
}
class MusicLane{}
class RtcEngine{
 final MusicLane music=new MusicLane();
 static RtcEngine latest;
 List<String> signals=new ArrayList<>();
 boolean closed;
 interface Listener{void event(String t,JSONObject d);void released();}
 Listener listener;
 static void initialize(MainActivity a){}
 RtcEngine(MainActivity a,Object x,Object y,Object z,Listener l){listener=l;latest=this;}
 void start(boolean b,JSONArray a,JSONObject d){}
 void update(JSONObject d){}
 void signal(String op,JSONObject d){assert !closed;signals.add(op+"/"+d.body);}
 // Android completes release asynchronously on the main thread.
 void close(){closed=true;}
 void release(){listener.released();}
}
"""
checks = """
class Check {
 final MainActivity a=new MainActivity();
 final WebView web=new WebView();
 final CallMedia calls=new CallMedia();
 final RtcRoom room=new RtcRoom(a,calls);
 String sid="0011223344556677";
 void send(String op){room.command(web,sid,op,"");}
 void begin(){
   assert room.musicLane()==null;
   send("permit");assert room.musicLane()==null;
   send("start");assert room.musicVideo()&&room.musicLane()==RtcEngine.latest.music;
 }
 void signals(){
   a.focused=false;send("permit");assert calls.grants==0;
   a.focused=true;send("permit");a.focused=false;
   send("start");send("offer");send("ice");
   room.command(new WebView(),sid,"answer","");
   room.command(web,"other","answer","");
   for(int i=0;i<500;i++)send("position");
   Handler.step(300);assert !room.musicVideo()&&Handler.jobs.size()==1;
   a.focused=true;send("answer");Handler.step(200);
   assert RtcEngine.latest.signals.equals(List.of("offer/","ice/","answer/"));
   assert RtcWindow.layouts==1&&room.musicVideo()&&Handler.jobs.isEmpty();
   a.focused=false;send("ice");Handler.step(1350);a.focused=true;
   send("offer");assert RtcEngine.latest.signals.size()==4;
   a.focused=false;send("offer");send("end");assert Handler.jobs.isEmpty();
   RtcEngine old=RtcEngine.latest;a.focused=true;begin();old.release();Handler.step(1500);
   assert RtcEngine.latest.signals.isEmpty()&&room.musicVideo()&&calls.transfers==0;
   assert room.musicLane()==RtcEngine.latest.music&&room.musicLane()!=old.music;
 }
 void asynchronous(boolean startHidden){
   begin();RtcEngine old=RtcEngine.latest;
   a.focused=!startHidden;
   if(startHidden)room.command(web,sid,"configure","off");
   send("transfer");send("transfer");
   assert old.closed&&calls.transfers==0&&room.musicLane()==null;
   a.focused=false;old.release();Handler.step(360);
   assert calls.transfers==0&&web.count("transferred")==0;
   a.focused=true;Handler.step(1500);send("transfer");
   assert calls.transfers==1&&calls.camera!=startHidden&&web.count("transferred")==1&&Handler.jobs.isEmpty();
 }
 void interrupted(int mode){
   begin();RtcEngine old=RtcEngine.latest;
   a.focused=false;send("transfer");
   if(mode!=0)old.release();
   if(mode==2){Handler.step(1300);assert web.count("denied")==1;}
   if(mode==3){a.trusted=false;Handler.step(150);a.trusted=true;}
   room.end();a.focused=true;begin();
   if(mode==0)old.release();
   Handler.step(1500);
   assert room.musicVideo()&&calls.transfers==0&&web.count("transferred")==0&&Handler.jobs.isEmpty();
 }
 void limits(){
   calls.allowed=false;send("permit");send("start");send("transfer");
   assert !room.musicVideo()&&calls.transfers==0;
   room.end();calls.allowed=true;begin();
   a.focused=false;
   for(int i=0;i<70;i++)send("ice");
   assert RtcEngine.latest.closed&&web.count("failure")==1&&Handler.jobs.isEmpty();
 }
 void panel(){
   begin();
   RtcEngine owner=RtcEngine.latest;
   owner.listener.event("fastRemote",null);
   assert RtcWindow.promotions==1&&web.count("fastRemote")==0;
   Surface target=new Surface();
   room.musicSurface(target,640,360);
   for(String mode:new String[]{"off","remote","stats","stats-remote","off"}){
     room.command(web,sid,"configure",mode);
     int before=RtcWindow.panels;
     room.musicSample(target,30,34,50);
     assert RtcWindow.panels==before+(mode.equals("stats-remote")?1:0);
   }
   room.end();assert !room.musicMeasuring()&&room.musicLane()==null;
   owner.listener.event("fastRemote",null);assert RtcWindow.promotions==1;
 }
 public static void main(String[] args){
   new Check().panel();new Check().signals();
   new Check().asynchronous(true);new Check().asynchronous(false);
   for(int i=0;i<4;i++)new Check().interrupted(i);
   new Check().limits();
   System.out.println("PASS RTC switch: ordered SDP/ICE, visible transfer after release, camera off, expiry, end, stale owner, denial and queue bounds");
 }
}
"""
with TemporaryDirectory() as tmp:
    java = Path(tmp)/'RtcRoom.java'
    java.write_text('import java.util.*;\n'+room+stubs+checks)
    ecj = Path(os.environ.get('ECJ_JAR', ROOT/'tools/ecj.jar')).resolve()
    subprocess.run(['java','-Xmx160m','-jar',ecj,'-17','-proc:none','-d',tmp,java],check=True,timeout=45)
    subprocess.run(['java','-ea','-cp',tmp,'Check'],check=True,timeout=20)
