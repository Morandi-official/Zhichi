"""Offline capture restart regression using RtcEngine's actual update and capture methods."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import subprocess

root = Path(__file__).resolve().parents[1]
java = root/'android/src/cn/twoplay/arcade'
engine = (java/'RtcEngine.java').read_text()
camera = (java/'RtcCamera.java').read_text()
methods = engine[engine.index('    private void read(JSONObject'):engine.index('    private void applyRate()')]
methods += engine[engine.index('    private void adapt(long now)'):engine.rindex('}')]
state = camera[camera.index('    int fastHeight()'):camera.index('    @SuppressLint',camera.index('    int fastHeight()'))]
definition = """
import java.util.*;
class JSONObject extends HashMap<String,Object>{
 private static final long serialVersionUID=1;
 boolean optBoolean(String k, boolean v){return (boolean)getOrDefault(k,v);}
 double optDouble(String k, double v){return (double)getOrDefault(k,v);}
 int optInt(String k, int v){return (int)getOrDefault(k,v);}
}
class PlaybackLevel{static double receiver(double n,double fallback){return n;}}
class Manifest{static class permission{static String CAMERA="cam";}}
class SystemClock{static long elapsedRealtime(){return 1;}}
class RtcRecordSurface{
 static boolean available=true;
 static boolean cool(Object activity){return available;}
}
class RtcMeter{
 static final int SOFTWARE=3;
 boolean voicePressure;
 int implementation,reason;
 double sourceFps=Double.NaN,txFps=Double.NaN;
 boolean easing(long time){return false;}
}
class Camera{
 Object mode;
 int ceiling,errors,starts,stops,h,fps;
 boolean front,motion;
 void start(boolean front,int h,int fps,boolean motion){
  this.motion=motion;
  starts++; mode=new Object();errors=0;this.front=front;this.h=h;this.fps=fps;
 }
 boolean recording(){return motion&&mode!=null;}
 int fps(){return fps;}int height(){return h;}
 void stop(){stops++;mode=null;}
""" + state + """
}
class Check{
 boolean muted,hot,busy,stats,video=true,front=true,motion,motionBlocked;
 int motionPressure;
 boolean remoteSet=true;
 Object activity=new Object();
 RtcMeter meter=new RtcMeter();
 void sample(long time,int height,int fps,double source,double sent,int reason,boolean software,boolean pressure){}
 int fps(int n){return n;}
 double volume=1;
 int requested,qualityEpoch,appliedFps,plans;
 String lastPlan;
 Camera camera=new Camera();
 Check outgoing=this,peer=this,mic=this,speaker=this,pace=this;
 void post(Runnable r){r.run();}
 void setEnabled(boolean value){}
 void setAudioRecording(boolean value){}
 void setVolume(double value){}
 void reset(long now){}
 void emit(String type,Object o){}
 Object object(Object... kv){return null;}
 boolean allowed(String p){return true;}
 void fail(String reason){throw new AssertionError(reason);}
 void applyRate(){plans++;}
 void set(String k,Object v){JSONObject o=new JSONObject();o.put(k,v);update(o);}
""" + methods + """
 public static void main(String[] args){
  Check e=new Check();Camera c=e.camera;
  e.capture();assert c.starts==1&&c.h==1080&&c.fps==60;
  e.set("height",1080);e.set("height",0);
  assert c.starts==1&&e.qualityEpoch==1 : "auto / 1080 restarted "+(c.starts-1)+" times";
  e.set("busy",true);e.set("mute",true);e.set("stats",true);
  assert c.starts==1&&e.plans==6&&e.muted&&e.busy&&e.stats;
  e.set("height",720);assert c.starts==2&&c.h==720&&c.fps==60;
  e.set("hot",true);assert c.starts==3&&c.h==720&&c.fps==30;
  e.set("height",1080);e.set("height",0);assert c.starts==3;
  e.set("hot",false);assert c.starts==4&&c.h==1080&&c.fps==60;
  e.set("front",false);assert c.starts==5&&!c.front;
  e.set("video",false);assert c.stops==1;
  e.set("height",360);e.set("front",true);assert c.starts==5;
  e.set("video",true);assert c.starts==6&&c.front&&c.h==360&&c.fps==30;
  e.set("hot",true);e.set("hot",false);assert c.starts==6;
  e.set("height",1080);assert c.starts==7;
  // Watchdog backoff must not be interrupted by unrelated changes.
  // Explicit user changes can still retry a failed or degraded camera.
  c.errors=1;c.mode=null;e.set("busy",false);assert c.starts==7;
  e.set("height",0);assert c.starts==8;
  c.errors=1;c.h=720;c.fps=30;e.set("height",1080);
  assert c.starts==9&&c.h==1080&&c.fps==60;
  e.capture();assert c.starts==10;
  Check f=new Check();f.set("height",720);
  assert !f.camera.motion;
  f.set("motion",true);assert f.camera.motion&&f.camera.starts==2;
  f.set("motion",true);assert f.camera.starts==2;
  f.set("hot",true);assert !f.camera.motion&&f.motionBlocked;
  int afterFallback=f.camera.starts;
  f.set("motion",false);assert f.camera.starts==afterFallback;
  f.set("hot",false);assert !f.camera.motion;
  f.set("motion",false);f.set("motion",true);assert f.camera.motion;
  f.set("front",false);assert !f.camera.motion&&!f.motion;
  f.set("motion",true);assert !f.camera.motion&&!f.motion;
  f.set("front",true);assert !f.camera.motion;
  f.set("motion",true);assert f.camera.motion;
  f.set("video",false);assert f.camera.stops==1&&!f.motion;
  f.set("video",true);assert !f.camera.motion;
  f.set("height",1080);f.set("motion",true);assert !f.camera.motion;
  Check g=new Check();g.set("height",720);g.set("motion",true);
  g.meter.voicePressure=true;g.adapt(1);g.adapt(2);
  assert g.camera.motion;
  g.meter.voicePressure=false;g.adapt(3);assert g.motionPressure==0;
  g.meter.implementation=RtcMeter.SOFTWARE;g.adapt(4);g.adapt(5);g.adapt(6);
  assert g.motionBlocked&&!g.camera.motion&&g.camera.starts==3;
  g.adapt(7);g.set("motion",false);assert g.camera.starts==3;
  g.set("motion",true);assert g.camera.motion;
  RtcRecordSurface.available=false;g.adapt(8);
  assert g.motionBlocked&&!g.camera.motion;
  System.out.println("PASS transient pressure, sustained software fallback, acknowledgement, retry and thermal protection");
  Check fresh=new Check();fresh.capture();assert fresh.camera.starts==1;
  System.out.println("PASS equivalent capture, heat transitions, flip, stop/start, fallback retry and new session");
 }
}
"""
with TemporaryDirectory() as tmp:
    src = Path(tmp)/'Check.java'
    src.write_text(definition)
    ecj = Path(os.environ.get('ECJ_JAR', root/'tools/ecj.jar')).resolve()
    subprocess.run(['java','-Xmx120m','-jar',ecj,'-17','-proc:none','-d',tmp,src],check=True,timeout=45)
    subprocess.run(['java','-ea','-cp',tmp,'Check'],check=True,timeout=20)
