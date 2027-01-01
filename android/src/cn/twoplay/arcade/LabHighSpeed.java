package cn.twoplay.arcade;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.hardware.camera2.*;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.os.Handler;
import android.util.Range;
import android.util.Size;
import android.view.Surface;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.webrtc.EglBase;
import org.webrtc.SurfaceTextureHelper;

/** Fixed-rate timing test with an optional in-process video consumer.
 * Camera samples never go to the signalling fixture or any other endpoint. */
final class LabHighSpeed {
    private final LabStats stats;
    private final Handler main;
    private final EglBase.Context egl;
    private final Runnable ready,error;
    private CameraDevice device;
    private CameraCaptureSession session;
    private SurfaceTextureHelper texture;
    private Surface output;
    private volatile boolean closed,seen;
    private boolean listening;
    private int sensor;
    private android.view.Display display;
    interface Receiver { void frame(org.webrtc.VideoFrame frame); }
    Receiver receiver;
    LabHighSpeed(LabStats stats,Handler main,EglBase.Context egl,Runnable ready,Runnable error){
        this.stats=stats;this.main=main;this.egl=egl;this.ready=ready;this.error=error;
    }
    @SuppressLint("MissingPermission")
    void open(Activity context,int h){
        try{
            CameraManager service=context.getSystemService(CameraManager.class);
            Size size=new Size(h*16/9,h);
            Range<Integer> rate=new Range<>(120,120);
            for(String id:service.getCameraIdList()){
                CameraCharacteristics a=service.getCameraCharacteristics(id);
                if(!Integer.valueOf(CameraCharacteristics.LENS_FACING_FRONT).equals(a.get(CameraCharacteristics.LENS_FACING)))continue;
                StreamConfigurationMap map=a.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                if(map==null||!Arrays.asList(map.getHighSpeedVideoSizes()).contains(size)||
                    !Arrays.asList(map.getHighSpeedVideoFpsRangesFor(size)).contains(rate))continue;
                Integer degrees=a.get(CameraCharacteristics.SENSOR_ORIENTATION);
                sensor=degrees==null?0:degrees;
                display=context.getWindowManager().getDefaultDisplay();
                texture=SurfaceTextureHelper.create("LabHighSpeed",egl);
                texture.setTextureSize(size.getWidth(),size.getHeight());
                output=new Surface(texture.getSurfaceTexture());
                service.openCamera(id,new CameraDevice.StateCallback(){
                    @Override public void onOpened(CameraDevice d){
                        if(closed){d.close();return;}
                        device=d;
                        try{
                            d.createConstrainedHighSpeedCaptureSession(Collections.singletonList(output),
                                new CameraCaptureSession.StateCallback(){
                                    @Override public void onConfigured(CameraCaptureSession s){
                                        if(closed){s.close();return;}
                                        session=s;
                                        configure((CameraConstrainedHighSpeedCaptureSession)s,size,rate);
                                    }
                                    @Override public void onConfigureFailed(CameraCaptureSession s){
                                        if(!closed)error.run();
                                    }
                                },main);
                        }catch(Exception e){error.run();}
                    }
                    @Override public void onDisconnected(CameraDevice d){d.close();if(!closed)error.run();}
                    @Override public void onError(CameraDevice d,int code){d.close();if(!closed)error.run();}
                },main);
                return;
            }
            LabStats.line("HIGH supported=0");
            error.run();
        }catch(Exception e){error.run();}
    }
    private void configure(CameraConstrainedHighSpeedCaptureSession s,Size size,Range<Integer> rate){
        try{
            CaptureRequest.Builder r=device.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
            r.addTarget(output);
            r.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE,rate);
            List<CaptureRequest> batch=s.createHighSpeedRequestList(r.build());
            LabStats.line("HIGH supported=1 w="+size.getWidth()+" h="+size.getHeight()+" fps="+rate.getUpper()+" batch="+batch.size());
            android.graphics.Matrix transform=new android.graphics.Matrix();
            transform.preTranslate(.5f,.5f);
            transform.preScale(-1,1);
            transform.preRotate(-sensor);
            transform.preTranslate(-.5f,-.5f);
            texture.startListening(frame->{
                if(closed)return;
                stats.texture.tick();
                stats.textureClock.tick(frame.getTimestampNs());
                if(!seen){seen=true;main.post(()->{if(!closed)ready.run();});}
                if(receiver!=null){
                    org.webrtc.VideoFrame.TextureBuffer raw=(org.webrtc.VideoFrame.TextureBuffer)frame.getBuffer();
                    org.webrtc.VideoFrame out=new org.webrtc.VideoFrame(
                        raw.applyTransformMatrix(transform,raw.getWidth(),raw.getHeight()),
                        (sensor+90*display.getRotation())%360,frame.getTimestampNs());
                    try{receiver.frame(out);}finally{out.release();}
                }
            });
            listening=true;
            s.setRepeatingBurst(batch,new CameraCaptureSession.CaptureCallback(){
                @Override public void onCaptureCompleted(CameraCaptureSession s,CaptureRequest r,TotalCaptureResult result){
                    if(closed)return;
                    Long time=result.get(CaptureResult.SENSOR_TIMESTAMP),duration=result.get(CaptureResult.SENSOR_FRAME_DURATION);
                    if(time!=null)stats.sensor.tick(time);
                    if(duration!=null)stats.frameNs=duration;
                }
            },main);
        }catch(Exception e){error.run();}
    }
    void stop(){
        closed=true;
        if(session!=null)session.close();
        if(device!=null)device.close();
        if(listening)texture.stopListening();
        if(output!=null)output.release();
        if(texture!=null)texture.dispose();
    }
}
