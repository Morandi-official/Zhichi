package cn.twoplay.arcade;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Matrix;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.OutputConfiguration;
import android.hardware.camera2.params.SessionConfiguration;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.os.Build;
import android.os.Handler;
import android.os.Process;
import android.util.Range;
import android.util.Size;
import android.view.Surface;
import java.util.Collections;
import java.util.concurrent.atomic.AtomicLong;
import org.webrtc.CapturerObserver;
import org.webrtc.EglBase;
import org.webrtc.SurfaceTextureHelper;
import org.webrtc.VideoFrame;

/**
 * Regular Camera2 feeds WebRTC directly. Only an explicit front motion
 * selection may open a supported 720p recording surface, without a bitmap
 * or YUV readback. Camera failures fall back to the ordinary session.
 * Camera/session callbacks run on the engine thread. The only camera frame
 * callback runs on the texture thread, fenced by stopListening on release.
 */
final class RtcCamera {
    interface FrameTimes {
        void completed(long timestamp,long duration);
        void metadata(CaptureRequest request,android.hardware.camera2.TotalCaptureResult result);
    }
    interface Events {
        void started(boolean front,int height,int fps,int fastHeight);
        void failed();
    }
    private final Activity activity;
    private final Handler owner;
    // Open may complete after the call thread has exited. Keep a live
    // recipient for the device so it can always be closed in that race.
    private final Handler callbacks=new Handler(android.os.Looper.getMainLooper());
    private final Events events;
    private final CapturerObserver observer;
    private final EglBase.Context egl;
    private final CameraManager service;
    private final AtomicLong frames=new AtomicLong();
    private CameraDevice camera;
    private CameraCaptureSession session;
    private SurfaceTextureHelper texture;
    private Surface surface;
    private int generation;
    private boolean listening,announced;
    private volatile long latestFrame;
    private Mode mode;
    private long opening;
    private int ceiling;
    private int errors;
    private boolean fast720;
    private boolean preferMotion,canRecord;
    private RtcRecordSurface recording;

    RtcCamera(Activity activity, Handler owner, EglBase.Context egl,
              CapturerObserver observer, Events events) {
        this.activity=activity;
        this.owner=owner;
        this.egl=egl;
        this.observer=observer;
        this.events=events;
        service=activity.getSystemService(CameraManager.class);
    }

    private static final class Mode {
        final String id;
        final Size size;
        final int sensor;
        final boolean front,autofocus;
        final Range<Integer> ae;
        final int fps;
        final long cost;
        Mode(String id, Size size, int sensor, boolean front, boolean autofocus,
             Range<Integer> ae, int fps, long cost) {
            this.id=id;
            this.size=size;
            this.sensor=sensor;
            this.front=front;
            this.autofocus=autofocus;
            this.ae=ae;
            this.fps=fps;
            this.cost=cost;
        }
    }

    // Some HALs list both [15,30] and [30,30]. A wide AE interval can drop
    // a 30 fps call to 15 for its entire duration in ordinary indoor light.
    private static Range<Integer> rate(Range<Integer>[] ranges,int target) {
        Range<Integer> best=null;
        for (Range<Integer> r:ranges) {
            if (r.getLower()>target || r.getUpper()>target || r.getLower()<=0) continue;
            if (best==null || r.getUpper()>best.getUpper()
                    || (r.getUpper().equals(best.getUpper()) && r.getLower()>best.getLower())) best=r;
        }
        return best;
    }

    private Mode choose(boolean front,int height,int target) throws Exception {
        Mode best=null;
        ceiling=0;
        fast720=false;
        for (String id:service.getCameraIdList()) {
            CameraCharacteristics c;
            try { c=service.getCameraCharacteristics(id); }
            catch (Exception inaccessible) { continue; }
            Integer facing=c.get(CameraCharacteristics.LENS_FACING);
            if (facing==null || facing!=(front?CameraCharacteristics.LENS_FACING_FRONT:
                    CameraCharacteristics.LENS_FACING_BACK)) continue;
            StreamConfigurationMap map=c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Range<Integer>[] ranges=c.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
            Integer angle=c.get(CameraCharacteristics.SENSOR_ORIENTATION);
            if (map==null || ranges==null || angle==null) continue;
            Size[] sizes=map.getOutputSizes(SurfaceTexture.class);
            if (sizes==null) continue;
            boolean focus=false;
            int[] modes=c.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES);
            if (modes!=null) for (int m:modes) if (m==CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO) focus=true;
            Range<Integer> normal=rate(ranges,30), high=rate(ranges,60);
            for (Size size:sizes) {
                int h=size.getHeight(),w=size.getWidth();
                if (w<h || h>1080 || w>1920 || h<144 || (w&1)!=0 || (h&1)!=0) continue;
                // A rejected 1080p60 request must not select the same
                // oversize stream on a lower-resolution retry.
                if (errors==1 && (w>1280 || h>720)) continue;
                long ns;
                try { ns=map.getOutputMinFrameDuration(SurfaceTexture.class,size); }
                catch (RuntimeException ignored) { ns=0; }
                boolean fast=h>=720 && high!=null && high.getUpper()==60 && ns<=17000000L;
                if (fast && w<=1280 && h==720) fast720=true;
                // A zero duration means the HAL did not disclose timing.
                // We can still try the requested AE range, but must not
                // report unverified formats as known fast sensor outputs.
                if (fast && ns>0) ceiling=Math.max(ceiling,h>=1080?1080:720);
                Range<Integer> ae=fast && target==60?high:normal;
                if (ae==null) continue;
                int fps=ae.getUpper();
                // A format with a long minimum exposure must not win on
                // pixel count alone. Prefer sustained motion at 720p60.
                double achievable=ns>0?Math.min(fps,1e9/ns):fps;
                long cost=30L*Math.abs(h-height)+6L*Math.abs(w-(height*16/9))
                        +Math.abs(9L*w-16L*h)+Math.round(Math.max(0,target-achievable-1)*1100);
                // Prefer an equally sized, timed stream with a fixed
                // 60/60 interval over a first-listed 15/60 selfie lens.
                if (fps==60) cost+=(ns>0?0:300)+4L*(60-ae.getLower());
                if (best==null || cost<best.cost) best=new Mode(id,size,angle,front,focus,ae,fps,cost);
            }
        }
        return best;
    }

    long frames(){return frames.get();}
    int fps(){return mode==null?0:mode.fps;}
    int height(){return mode==null?0:mode.size.getHeight();}
    int width(){return mode==null?0:mode.size.getWidth();}
    int fastHeight(){return ceiling;}
    // This stays false during the watchdog delay and its recovery retries.
    boolean onPrimaryRequest(){return mode!=null && errors==0;}

    @SuppressLint("MissingPermission")
    void start(boolean front,int height,int fps) {start(front,height,fps,false);}

    void start(boolean front,int height,int fps,boolean prefer){
        errors=0;
        preferMotion=prefer&&front&&height==720&&fps==60;
        open(front,height,fps);
    }
    boolean motionOffered(){return canRecord;}
    boolean recording(){return recording!=null;}
    private boolean allowsMotion(Mode m){
        if(!m.front||m.fps==60||fast720||Build.VERSION.SDK_INT<29)return false;
        try{
            return RtcRecordSurface.offered(service.getCameraCharacteristics(m.id))&&
                RtcRecordSurface.supported();
        }catch(Exception|LinkageError unavailable){return false;}
    }

    @SuppressLint("MissingPermission")
    private void open(boolean front,int height,int fps) {
        stop();
        final int token=generation;
        try {
            Mode normal=choose(front,height,fps);
            if(normal==null){events.failed();return;}
            canRecord=allowsMotion(normal);
            boolean use=preferMotion&&errors==0&&canRecord&&RtcRecordSurface.cool(activity)&&
                RtcRecordSurface.SIZE.equals(normal.size)&&normal.fps<60;
            final Mode selected=use?new Mode(normal.id,RtcRecordSurface.SIZE,normal.sensor,true,
                    false,RtcRecordSurface.RANGE,60,0):normal;
            mode=selected;
            texture=SurfaceTextureHelper.create("ZhichiCamera",egl);
            if (texture==null) throw new IllegalStateException("camera surface");
            texture.getHandler().post(()->Process.setThreadPriority(Process.THREAD_PRIORITY_DISPLAY));
            texture.setTextureSize(width(),height());
            surface=new Surface(texture.getSurfaceTexture());
            opening=android.os.SystemClock.elapsedRealtime();
            if(use){
                recording=new RtcRecordSurface(()->owner.post(()->retry(token)));
                if(events instanceof RtcRecordSurface.Trace)recording.trace=(RtcRecordSurface.Trace)events;
                recording.open(surface);
            }
            service.openCamera(mode.id,new CameraDevice.StateCallback(){
                @Override public void onOpened(CameraDevice device) {
                    if(!owner.post(()->{
                        if(token!=generation){device.close();return;}
                        if(use)highSpeed(device,token,selected);
                        else configure(device,token,selected);
                    }))device.close();
                }
                @Override public void onDisconnected(CameraDevice device){device.close();owner.post(()->retry(token));}
                @Override public void onError(CameraDevice device,int error){device.close();owner.post(()->retry(token));}
            },callbacks);
            owner.postDelayed(()->watch(token),4000);
        } catch(Exception|LinkageError e){retry(token);}
    }

    @SuppressWarnings("deprecation")
    private void highSpeed(CameraDevice device,int token,Mode selected){
        camera=device;
        try{
            Surface target=recording.input();
            device.createConstrainedHighSpeedCaptureSession(Collections.singletonList(target),
                new CameraCaptureSession.StateCallback(){
                    @Override public void onConfigured(CameraCaptureSession s){
                        if(token!=generation){s.close();return;}
                        session=s;
                        try{
                            CaptureRequest.Builder r=device.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
                            r.addTarget(target);
                            r.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE,RtcRecordSurface.RANGE);
                            android.hardware.camera2.CameraConstrainedHighSpeedCaptureSession fast=
                                (android.hardware.camera2.CameraConstrainedHighSpeedCaptureSession)s;
                            fast.setRepeatingBurst(fast.createHighSpeedRequestList(r.build()),timing(token),owner);
                            listen(selected,token,true);
                        }catch(Exception e){retry(token);}
                    }
                    @Override public void onConfigureFailed(CameraCaptureSession s){s.close();retry(token);}
                },owner);
        }catch(Exception e){retry(token);}
    }

    // Some camera HALs choose the sensor mode as they configure outputs.
    // Supply the same AE range up front only if it is a declared session key.
    // This is still a regular one-surface call, never a high-speed session.
    @android.annotation.TargetApi(28)
    private static final class FastSession {
        static boolean create(CameraManager service,CameraDevice device,Mode mode,Surface surface,
                              Handler owner,CameraCaptureSession.StateCallback callback) throws Exception {
            java.util.List<CaptureRequest.Key<?>> keys=service.getCameraCharacteristics(mode.id)
                    .getAvailableSessionKeys();
            if(keys==null || !keys.contains(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE))return false;
            SessionConfiguration config=new SessionConfiguration(SessionConfiguration.SESSION_REGULAR,
                    Collections.singletonList(new OutputConfiguration(surface)),owner::post,callback);
            CaptureRequest.Builder request=device.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
            request.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE,mode.ae);
            config.setSessionParameters(request.build());
            device.createCaptureSession(config);
            return true;
        }
    }

    private int attempt;
    private void configure(CameraDevice device,int token,Mode selected){
        if(token!=generation){device.close();return;}
        camera=device;
        configure(device,token,selected,Build.VERSION.SDK_INT>=28 && selected.fps==60);
    }

    private void configure(CameraDevice device,int token,Mode selected,boolean hint){
        final int ticket=++attempt;
        CameraCaptureSession.StateCallback callback=new CameraCaptureSession.StateCallback(){
            @Override public void onConfigured(CameraCaptureSession current) {
                if(token!=generation || ticket!=attempt){current.close();return;}
                session=current;
                try {begin(selected,token);}
                catch(Exception e) {retry(token,true);}
            }
            @Override public void onConfigureFailed(CameraCaptureSession current){
                if(token!=generation || ticket!=attempt)return;
                // Retry the original 60 fps path before any 720p30 fallback.
                if(hint)configure(device,token,selected,false);
                else retry(token,true);
            }
        };
        if(hint){
            try {if(FastSession.create(service,device,selected,surface,owner,callback))return;}
            catch(Exception ignored) { /* vendor rejected the optional hint */ }
            configure(device,token,selected,false);
            return;
        }
        try {device.createCaptureSession(Collections.singletonList(surface),callback,owner);}
        catch(Exception e) {retry(token,true);}
    }

    private void begin(final Mode selected, int token) throws Exception {
        CaptureRequest.Builder request=camera.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
        request.addTarget(surface);
        request.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE,selected.ae);
        request.set(CaptureRequest.CONTROL_AE_MODE,CaptureRequest.CONTROL_AE_MODE_ON);
        if (selected.autofocus)
            request.set(CaptureRequest.CONTROL_AF_MODE,CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO);
        session.setRepeatingRequest(request.build(),timing(token),owner);
        listen(selected,token,false);
    }

    private CameraCaptureSession.CaptureCallback timing(int token) {
        if(!(events instanceof FrameTimes))return null;
        final CameraDevice opened=camera;
        final CameraCaptureSession active=session;
        return new CameraCaptureSession.CaptureCallback(){
            private long last=-1;
            @Override public void onCaptureCompleted(CameraCaptureSession s,CaptureRequest request,
                    android.hardware.camera2.TotalCaptureResult result){
                // A constrained session can dispatch with its wrapped session.
                // Fence on the registered lifetime and device, not wrapper identity.
                if(token!=generation||active!=session||opened!=camera||s.getDevice()!=opened)return;
                ((FrameTimes)events).metadata(request,result);
                Long at=result.get(android.hardware.camera2.CaptureResult.SENSOR_TIMESTAMP);
                if(at==null||at<=last)return;
                last=at;
                Long duration=result.get(android.hardware.camera2.CaptureResult.SENSOR_FRAME_DURATION);
                ((FrameTimes)events).completed(at,duration==null?0L:duration);
            }
        };
    }

    private void listen(Mode selected,int token,boolean converted) {
        // A decoder texture has already left Camera2. It carries sensor-space
        // pixels with no preview transform, only the rotation metadata below.
        Matrix transform=new Matrix();
        if(!converted){
            transform.preTranslate(.5f,.5f);
            if (selected.front) transform.preScale(-1,1);
            transform.preRotate(-selected.sensor);
            transform.preTranslate(-.5f,-.5f);
        }
        observer.onCapturerStarted(true);
        announced=true;
        final android.view.Display display=activity.getWindowManager().getDefaultDisplay();
        texture.startListening(frame->{
            int degrees=90*display.getRotation();
            int rotation=(selected.sensor+(selected.front?degrees:360-degrees))%360;
            VideoFrame.TextureBuffer raw=(VideoFrame.TextureBuffer)frame.getBuffer();
            VideoFrame.TextureBuffer corrected=raw.applyTransformMatrix(transform,raw.getWidth(),raw.getHeight());
            VideoFrame out=new VideoFrame(corrected,rotation,frame.getTimestampNs());
            try {
                if (latestFrame==0) owner.post(()->{
                    if (token==generation) events.started(selected.front,height(),fps(),ceiling);
                });
                latestFrame=android.os.SystemClock.elapsedRealtime();
                frames.incrementAndGet();
                observer.onFrameCaptured(out);
            } finally { out.release(); }
        });
        listening=true;
    }

    private void watch(int token){
        if (token!=generation || mode==null) return;
        long now=android.os.SystemClock.elapsedRealtime(), last=latestFrame;
        // Protect the additional codec pair even before peer stats arrive.
        if (now-Math.max(last,opening)>3300 || recording!=null&&!RtcRecordSurface.cool(activity)) retry(token);
        else owner.postDelayed(()->watch(token),1800);
    }

    private void retry(int token){retry(token,false);}
    private void retry(int token,boolean formatRejected) {
        if (generation!=token) return;
        boolean front=mode!=null && mode.front;
        boolean known=mode!=null;
        // Only add the intermediate step on a prompt format refusal.
        // A watchdog timeout or a busy camera keeps the short recovery.
        boolean motion=formatRejected && errors==0 && fast720 && fps()==60 && height()>720 &&
                latestFrame==0 && android.os.SystemClock.elapsedRealtime()-opening<1000;
        stop();
        if (known && errors<2) {
            errors=motion?1:2;
            int expected=generation;
            owner.postDelayed(()->{if (generation==expected) open(front,720,motion?60:30);},350);
        } else events.failed();
    }

    void stop(){
        generation++;
        if (session!=null) {try {session.close();} catch(RuntimeException ignored){} session=null;}
        if (camera!=null) {try {camera.close();} catch(RuntimeException ignored){} camera=null;}
        if (texture!=null && listening) texture.stopListening();
        listening=false;
        if(recording!=null){recording.close();recording=null;}
        canRecord=false;
        if (announced) observer.onCapturerStopped();
        announced=false;
        if (surface!=null) {surface.release();surface=null;}
        if (texture!=null) {texture.dispose();texture=null;}
        mode=null;latestFrame=0;
    }
}
