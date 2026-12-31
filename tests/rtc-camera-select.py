"""Run production Camera2 format ranking and recovery with a fake HAL.
No device enumeration and no claims about a handset's supported modes."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import subprocess

root = Path(__file__).resolve().parents[1]
camera = (root/'android/src/cn/twoplay/arcade/RtcCamera.java').read_text()
methods = camera[camera.index('    private static final class Mode'):camera.index('    long frames()')]
methods += camera[camera.index('    int fps()'):camera.index('    @SuppressLint')]
methods += camera[camera.index('    private void retry(int token)'):camera.index('    void stop()')]
source = r"""
import java.util.*;
class Range<T>{
 T low,high;
 Range(T a,T b){low=a;high=b;}
 T getLower(){return low;}T getUpper(){return high;}
}
record Size(int w,int h){
 int getWidth(){return w;}int getHeight(){return h;}
}
class SurfaceTexture{}
class CaptureRequest{static final int CONTROL_AF_MODE_CONTINUOUS_VIDEO=3;}
class StreamConfigurationMap{
 long full,hd;
 Size[] getOutputSizes(Class<?> kind){
  assert kind==SurfaceTexture.class;
  return new Size[]{new Size(1920,1080),new Size(1280,720),new Size(960,540)};
 }
 long getOutputMinFrameDuration(Class<?> kind,Size size){
  return size.h()==1080?full:hd;
 }
}
class CameraCharacteristics{
 static final int LENS_FACING_FRONT=0,LENS_FACING_BACK=1;
 static class Key<T>{}
 static final Key<Integer> LENS_FACING=new Key<>(),SENSOR_ORIENTATION=new Key<>();
 static final Key<StreamConfigurationMap> SCALER_STREAM_CONFIGURATION_MAP=new Key<>();
 static final Key<Range<Integer>[]> CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES=new Key<>();
 static final Key<int[]> CONTROL_AF_AVAILABLE_MODES=new Key<>();
 Map<Key<?>,Object> map=new HashMap<>();
 <T> T get(Key<T> key){return (T)map.get(key);}
 CameraCharacteristics(int low,long full,long hd){
  map.put(LENS_FACING,0);map.put(SENSOR_ORIENTATION,90);
  StreamConfigurationMap timing=new StreamConfigurationMap();timing.full=full;timing.hd=hd;
  map.put(SCALER_STREAM_CONFIGURATION_MAP,timing);
  map.put(CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES,new Range[]{
    new Range<>(15,30),new Range<>(30,30),new Range<>(low,60),new Range<>(30,120)});
 }
}
class Clock{static long elapsedRealtime(){return 800;}}
class Check{
 int errors,ceiling,generation=10,failures;
 long opening=100,latestFrame;
 boolean fast720;
 Check service=this,owner=this,events=this;
 Mode mode;
 Map<String,CameraCharacteristics> lenses=new LinkedHashMap<>();
 String[] getCameraIdList(){return lenses.keySet().toArray(String[]::new);}
 CameraCharacteristics getCameraCharacteristics(String id){return lenses.get(id);}
 void stop(){generation++;mode=null;}
 Runnable task;
 void postDelayed(Runnable next,long delay){assert delay==350;task=next;}
 void failed(){failures++;}
 void open(boolean front,int h,int fps){
   try{mode=choose(front,h,fps);}catch(Exception e){throw new AssertionError(e);}
 }
""" + methods.replace('android.os.SystemClock','Clock') + r"""
 static Check test(long full,long hd){
  Check c=new Check();c.lenses.put("front",new CameraCharacteristics(60,full,hd));c.open(true,1080,60);return c;
 }
 public static void main(String[] argv){
  long rapid=16666667,slow=33333333;
  Check c=test(rapid,rapid);
  assert c.height()==1080&&c.width()==1920&&c.fps()==60&&c.fastHeight()==1080&&c.onPrimaryRequest();
  c.retry(10,true);assert c.generation==11&&!c.onPrimaryRequest();
  c.task.run();assert c.height()==720&&c.fps()==60&&!c.onPrimaryRequest();
  c.retry(11,true);c.task.run();assert c.height()==720&&c.fps()==30&&!c.onPrimaryRequest();
  c.retry(12,true);assert c.failures==1;
  c=test(rapid,rapid);c.retry(10);c.task.run();assert c.fps()==30;
  c=test(rapid,rapid);c.latestFrame=750;c.retry(10,true);c.task.run();assert c.fps()==30;
  c=test(rapid,rapid);c.opening=-2100;c.retry(10,true);c.task.run();assert c.fps()==30;
  c=test(rapid,rapid);c.retry(10,true);c.stop();c.task.run();assert c.mode==null;
  c=test(rapid,slow);c.retry(10,true);c.task.run();assert c.fps()==30;
  c=test(slow,rapid);assert c.height()==720&&c.fps()==60&&c.fastHeight()==720;
  c=test(slow,slow);assert c.height()==1080&&c.fps()==30&&c.fastHeight()==0;
  c=test(0,0);assert c.fps()==60&&c.fastHeight()==0;
  c=new Check();c.lenses.put("variable",new CameraCharacteristics(15,rapid,rapid));
  c.lenses.put("unknown",new CameraCharacteristics(60,0,0));
  c.lenses.put("fixed",new CameraCharacteristics(60,rapid,rapid));
  c.open(true,1080,60);assert c.mode.id.equals("fixed")&&c.mode.ae.getLower()==60;
  c.open(true,720,30);assert c.height()==720&&c.fps()==30&&c.mode.ae.getLower()==30;
  c.open(false,1080,60);assert c.mode==null;
  System.out.println("PASS Camera2 timed/fixed 1080p60, 720p60, 30, unknown timing, refusal, timeout and stale retry");
 }
}
"""
with TemporaryDirectory() as tmp:
    path = Path(tmp)/'Check.java'
    path.write_text(source)
    ecj = Path(os.environ.get('ECJ_JAR', root/'tools/ecj.jar')).resolve()
    subprocess.run(['java','-Xmx120m','-jar',ecj,'-17','-proc:none','-warn:none','-d',tmp,path],check=True,timeout=45)
    subprocess.run(['java','-ea','-cp',tmp,'Check'],check=True,timeout=20)
