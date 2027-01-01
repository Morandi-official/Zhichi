"""Exercise the native Camera2 session setup and fallback with a fake HAL."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import subprocess

root = Path(__file__).resolve().parents[1]
camera = (root/'android/src/cn/twoplay/arcade/RtcCamera.java').read_text()
chunk = camera[camera.index('    private static final class FastSession'):
               camera.index('    private void begin(')]
chunk += camera[camera.index('    private CameraCaptureSession.CaptureCallback timing('):
                camera.index('    private void listen(')].replace('android.hardware.camera2.', '')
source = r"""
import java.util.*;
import java.util.concurrent.Executor;
class Build {static class VERSION{static int SDK_INT=35;}}
class Handler {boolean post(Runnable r){r.run();return true;}}
class Surface {}
class OutputConfiguration {
 final Surface target;
 OutputConfiguration(Surface s){target=s;}
}
class CaptureRequest {
 static class Key<T>{}
 static final Key<Integer> CONTROL_AE_TARGET_FPS_RANGE=new Key<>();
 static class Builder{
  final CaptureRequest request=new CaptureRequest();
  void set(Key<Integer> key,int value){assert key==CONTROL_AE_TARGET_FPS_RANGE;request.rate=value;}
  CaptureRequest build(){return request;}
 }
 int rate;
}
class CameraManager {
 int reads;
 List<CaptureRequest.Key<?>> keys=List.of(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE);
 CameraManager getCameraCharacteristics(String id){assert "front".equals(id);reads++;return this;}
 List<CaptureRequest.Key<?>> getAvailableSessionKeys(){return keys;}
}
class CameraCaptureSession {
 abstract static class CaptureCallback {
  public abstract void onCaptureCompleted(CameraCaptureSession s,CaptureRequest request,TotalCaptureResult result);
 }
 CameraDevice device;
 CameraDevice getDevice(){return device;}
 abstract static class StateCallback {
  public abstract void onConfigured(CameraCaptureSession s);
  public abstract void onConfigureFailed(CameraCaptureSession s);
 }
 boolean closed; void close(){closed=true;}
}
class CaptureResult {static final int SENSOR_TIMESTAMP=1,SENSOR_FRAME_DURATION=2;}
class TotalCaptureResult {
 Long stamp,duration;
 TotalCaptureResult(Long stamp,Long duration){this.stamp=stamp;this.duration=duration;}
 Long get(int key){return key==CaptureResult.SENSOR_TIMESTAMP?stamp:duration;}
}
interface FrameTimes {void completed(long at,long duration);}
class SessionConfiguration {
 static final int SESSION_REGULAR=0;
 Surface surface;int rate;
 CameraCaptureSession.StateCallback callback;
 SessionConfiguration(int type,List<OutputConfiguration> outputs,Executor ex,CameraCaptureSession.StateCallback cb){
  assert type==SESSION_REGULAR&&outputs.size()==1;
  surface=outputs.get(0).target;callback=cb;
 }
 void setSessionParameters(CaptureRequest p){rate=p.rate;}
}
class CameraDevice {
 static final int TEMPLATE_RECORD=3;
 int plain,fast;boolean refuse,fail,closed;
 SessionConfiguration config;
 CameraCaptureSession.StateCallback legacy;
 CaptureRequest.Builder createCaptureRequest(int type){assert type==TEMPLATE_RECORD;return new CaptureRequest.Builder();}
 void createCaptureSession(SessionConfiguration c){
  fast++;config=c;
  if(refuse)throw new IllegalArgumentException();
 }
 void createCaptureSession(List<Surface> outputs,CameraCaptureSession.StateCallback cb,Handler owner){
  plain++;legacy=cb;
  if(fail)throw new IllegalArgumentException();
 }
 void close(){closed=true;}
}
class Mode {final String id="front";int fps=60,ae=60;}
class Check {
 final Handler owner=new Handler();
 final CameraManager service=new CameraManager();
 final Surface surface=new Surface();
 final Mode selected=new Mode();
 final CameraDevice device=new CameraDevice();
 CameraDevice camera;CameraCaptureSession session;
 Object events;
 int generation=10,starts,retries;
 void begin(Mode mode,int token){assert generation==token&&selected==mode;starts++;}
 void retry(int token,boolean format){assert generation==token&&format;retries++;}
 void go(){configure(device,generation,selected);}
""" + chunk + r"""
 public static void main(String[] args){
  Check first=new Check();first.go();
  SessionConfiguration config=first.device.config;
  assert first.device.fast==1&&first.device.plain==0&&config.rate==60&&config.surface==first.surface;
  config.callback.onConfigured(new CameraCaptureSession());assert first.starts==1;
  assert first.timing(first.generation)==null;
  List<Long> sensor=new ArrayList<>();
  first.events=(FrameTimes)(stamp,duration)->{sensor.add(stamp);sensor.add(duration);};
  CameraCaptureSession.CaptureCallback timing=first.timing(first.generation);
  CameraCaptureSession wrapped=new CameraCaptureSession();wrapped.device=first.device;
  timing.onCaptureCompleted(wrapped,null,new TotalCaptureResult(15L,7L));
  timing.onCaptureCompleted(wrapped,null,new TotalCaptureResult(null,8L));
  timing.onCaptureCompleted(wrapped,null,new TotalCaptureResult(15L,9L));
  timing.onCaptureCompleted(wrapped,null,new TotalCaptureResult(10L,9L));
  timing.onCaptureCompleted(wrapped,null,new TotalCaptureResult(25L,null));
  wrapped.device=new CameraDevice();
  timing.onCaptureCompleted(wrapped,null,new TotalCaptureResult(26L,1L));
  wrapped.device=first.device;
  first.session=new CameraCaptureSession();
  timing.onCaptureCompleted(wrapped,null,new TotalCaptureResult(27L,1L));
  timing=first.timing(first.generation++);
  timing.onCaptureCompleted(wrapped,null,new TotalCaptureResult(28L,1L));
  assert sensor.equals(List.of(15L,7L,25L,0L));
  System.out.println("PASS wrapped camera callback, missing/duplicate timestamps, stale session, device and generation");
  for(int i=0;i<4;i++){
   Check c=new Check();Build.VERSION.SDK_INT=i==0?27:35;
   if(i==1)c.selected.fps=c.selected.ae=30;
   if(i==2)c.service.keys=null;
   if(i==3)c.service.keys=List.of();
   c.go();
   assert c.device.plain==1&&c.device.fast==0&&c.service.reads==(i<2?0:1);
   c.device.legacy.onConfigured(new CameraCaptureSession());assert c.starts==1;
  }
  for(boolean synchronous:new boolean[]{true,false}){
   Check c=new Check();c.device.refuse=synchronous;c.go();
   CameraCaptureSession.StateCallback old=c.device.config.callback;
   if(!synchronous)old.onConfigureFailed(new CameraCaptureSession());
   assert c.device.plain==1&&c.device.fast==1&&c.retries==0;
   CameraCaptureSession late=new CameraCaptureSession();
   old.onConfigured(late);old.onConfigureFailed(late);
   assert late.closed&&c.starts==0&&c.device.plain==1&&c.retries==0;
   c.device.legacy.onConfigured(new CameraCaptureSession());
   assert c.starts==1&&c.selected.fps==60;
  }
  Check cancel=new Check();cancel.go();cancel.generation++;
  CameraCaptureSession stale=new CameraCaptureSession();
  cancel.device.config.callback.onConfigureFailed(stale);cancel.device.config.callback.onConfigured(stale);
  assert stale.closed&&cancel.starts==0&&cancel.device.plain==0&&cancel.retries==0;
  Check bad=new Check();bad.device.fail=bad.device.refuse=true;bad.go();
  assert bad.retries==1&&bad.device.plain==1&&bad.device.fast==1;
  System.out.println("PASS declared AE session key, API/30fps guards, null keys, synchronous/async refusal, stale callbacks and retry");
 }
}
"""
with TemporaryDirectory() as tmp:
    path = Path(tmp)/'Check.java'
    path.write_text(source)
    ecj = Path(os.environ.get('ECJ_JAR', root/'tools/ecj.jar')).resolve()
    subprocess.run(['java','-Xmx120m','-jar',ecj,'-17','-proc:none','-d',tmp,path],check=True,timeout=45)
    subprocess.run(['java','-ea','-cp',tmp,'Check'],check=True,timeout=20)
