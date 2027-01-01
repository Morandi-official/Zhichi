package cn.twoplay.arcade;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.hardware.camera2.*;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.hardware.camera2.params.DynamicRangeProfiles;
import android.hardware.camera2.params.OutputConfiguration;
import android.hardware.camera2.params.SessionConfiguration;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaFormat;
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
    // In a constrained session Android can deliver a slower preview than
    // the output meant for a video encoder. Count only distinct encoded PTS.
    // This sink never reads a buffer, writes a file or sends a packet.
    private MediaCodec sink;
    private LabFastTexture pipe;
    private SurfaceTextureHelper preview;
    private Surface decodedSurface;
    private Surface recordSurface;
    private android.os.HandlerThread codecThread;
    private long previousPts=Long.MIN_VALUE;
    private volatile int nonIncreasing;
    private volatile boolean outputReady;
    private void encoder(Size size,int fps,boolean smooth) throws Exception {
        if(android.os.Build.VERSION.SDK_INT<29)throw new IllegalStateException();
        int w=size.getWidth(),h=size.getHeight();
        String mime="video/avc";
        for(MediaCodecInfo codec:new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()){
            if(!codec.isEncoder()||!codec.isHardwareAccelerated()||codec.isAlias())continue;
            try{
                MediaCodecInfo.CodecCapabilities caps=codec.getCapabilitiesForType(mime);
                if(!caps.getVideoCapabilities().areSizeAndRateSupported(w,h,fps))continue;
                boolean supported=false;
                for(int color:caps.colorFormats)if(color==MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)supported=true;
                if(!supported)continue;
            }catch(IllegalArgumentException ignored){continue;}
            sink=MediaCodec.createByCodecName(codec.getName());
            break;
        }
        if(sink==null)throw new IllegalStateException();
        MediaFormat format=MediaFormat.createVideoFormat(mime,w,h);
        format.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        format.setInteger(MediaFormat.KEY_FRAME_RATE,fps);
        format.setInteger(MediaFormat.KEY_BIT_RATE,decodedSurface==null?9000000:12000000);
        if(decodedSurface!=null){
            format.setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER,(float)fps);
            format.setInteger(MediaFormat.KEY_LATENCY,0);
        }
        format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,2);
        format.setInteger(MediaFormat.KEY_PRIORITY,0);
        format.setInteger(MediaFormat.KEY_MAX_B_FRAMES,0);
        codecThread=new android.os.HandlerThread("BurstTiming");
        codecThread.start();
        Handler worker=new Handler(codecThread.getLooper());
        if(decodedSurface!=null)pipe=new LabFastTexture(worker,sink,decodedSurface,fps,smooth,stats,
            ()->main.post(()->{if(!closed)error.run();}));
        sink.setCallback(new MediaCodec.Callback(){
            @Override public void onInputBufferAvailable(MediaCodec c,int i){}
            @Override public void onOutputBufferAvailable(MediaCodec c,int i,MediaCodec.BufferInfo info){
                if(closed)return;
                try{
                    if(info.size>0&&(info.flags&(MediaCodec.BUFFER_FLAG_CODEC_CONFIG|MediaCodec.BUFFER_FLAG_PARTIAL_FRAME))==0){
                        if(info.presentationTimeUs>previousPts){
                            previousPts=info.presentationTimeUs;
                            stats.hwSensor.tick();
                            stats.hwClock.tick(previousPts*1000L);
                            if(pipe!=null){
                                if(stats.timed)stats.fastToTexture.enter(previousPts,System.nanoTime());
                                pipe.encoded(i,info);
                                return;
                            }
                            if(!outputReady){
                                outputReady=true;
                                main.post(()->{if(!closed)ready.run();});
                            }
                        }else nonIncreasing++;
                    }
                    c.releaseOutputBuffer(i,false);
                }catch(RuntimeException e){if(!closed)main.post(()->{if(!closed)error.run();});}
            }
            @Override public void onOutputFormatChanged(MediaCodec c,MediaFormat f){
                if(closed)return;
                if(pipe!=null)pipe.format(f);
                LabStats.line("PROBE kind=burstformat w="+f.getInteger(MediaFormat.KEY_WIDTH,0)+
                    " h="+f.getInteger(MediaFormat.KEY_HEIGHT,0)+" fps="+f.getInteger(MediaFormat.KEY_FRAME_RATE,0));
            }
            @Override public void onError(MediaCodec c,MediaCodec.CodecException e){
                main.post(()->{if(!closed)error.run();});
            }
        },worker);
        sink.configure(format,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);
        recordSurface=sink.createInputSurface();
        sink.start();
        LabStats.line("PROBE kind=burst impl="+LabStats.impl(sink.getName())+" hw=1");
    }
    private List<Surface> outputs(){
        if(recordSurface==null)return Collections.singletonList(output);
        return output==null?Collections.singletonList(recordSurface):Arrays.asList(output,recordSurface);
    }
    private static long minimum(StreamConfigurationMap map,Class<?> consumer,Size size){
        try{return map.getOutputMinFrameDuration(consumer,size);}catch(RuntimeException e){return -1;}
    }
    // Only public stream configurations and recording profiles. A profile
    // is evidence of a declaration, not of frames delivered to this app.
    private static Range<Integer> regularRate(String id,CameraCharacteristics a,StreamConfigurationMap map,
                                             Size size,int target){
        Range<Integer> best=null;
        Range<Integer>[] ranges=a.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
        if(ranges==null)return null;
        for(Range<Integer> r:ranges){
            LabStats.line("PROBE kind=normalrange min="+r.getLower()+" max="+r.getUpper());
            if(r.getUpper()>target)continue;
            if(best==null||r.getUpper()>best.getUpper()||
                (r.getUpper().equals(best.getUpper())&&r.getLower()>best.getLower()))best=r;
        }
        LabStats.line("PROBE kind=minframe h="+size.getHeight()+" texNs="+minimum(map,android.graphics.SurfaceTexture.class,size)+
            " codecNs="+minimum(map,MediaCodec.class,size)+" recorderNs="+minimum(map,android.media.MediaRecorder.class,size));
        for(Size v:map.getHighSpeedVideoSizes()){
            if(v.getHeight()!=720&&v.getHeight()!=1080)continue;
            for(Range<Integer> r:map.getHighSpeedVideoFpsRangesFor(v))
                LabStats.line("PROBE kind=fastrange w="+v.getWidth()+" h="+v.getHeight()+" min="+r.getLower()+" max="+r.getUpper());
        }
        if(android.os.Build.VERSION.SDK_INT>=31){
            for(int type:new int[]{android.media.CamcorderProfile.QUALITY_1080P,android.media.CamcorderProfile.QUALITY_720P,
                android.media.CamcorderProfile.QUALITY_HIGH_SPEED_1080P,android.media.CamcorderProfile.QUALITY_HIGH_SPEED_720P}){
                try{
                    android.media.EncoderProfiles profiles=android.media.CamcorderProfile.getAll(id,type);
                    if(profiles!=null)for(android.media.EncoderProfiles.VideoProfile v:profiles.getVideoProfiles())
                        LabStats.line("PROBE kind=profile type="+type+" w="+v.getWidth()+" h="+v.getHeight()+" fps="+v.getFrameRate());
                }catch(RuntimeException ignored){}
            }
        }
        return best;
    }
    private static void sdr(CaptureRequest.Builder r,Range<Integer> rate){
        r.set(CaptureRequest.CONTROL_MODE,CaptureRequest.CONTROL_MODE_AUTO);
        r.set(CaptureRequest.CONTROL_SCENE_MODE,CaptureRequest.CONTROL_SCENE_MODE_DISABLED);
        r.set(CaptureRequest.CONTROL_AE_MODE,CaptureRequest.CONTROL_AE_MODE_ON);
        r.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE,rate);
        r.set(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE,CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE_OFF);
    }
    private void standard(CameraDevice d,CameraCharacteristics a,Range<Integer> rate,
                          CameraCaptureSession.StateCallback state) throws CameraAccessException{
        if(android.os.Build.VERSION.SDK_INT<33)throw new UnsupportedOperationException();
        java.util.ArrayList<OutputConfiguration> configurations=new java.util.ArrayList<>();
        for(Surface target:outputs()){
            OutputConfiguration out=new OutputConfiguration(target);
            out.setDynamicRangeProfile(DynamicRangeProfiles.STANDARD);
            configurations.add(out);
        }
        SessionConfiguration config=new SessionConfiguration(SessionConfiguration.SESSION_REGULAR,
            configurations,main::post,state);
        List<CaptureRequest.Key<?>> keys=a.getAvailableSessionKeys();
        if(keys!=null&&keys.contains(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE)){
            CaptureRequest.Builder init=d.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
            init.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE,rate);
            config.setSessionParameters(init.build());
        }
        d.createCaptureSession(config);
    }
    @SuppressLint("MissingPermission")
    void open(Activity context,int h,String path,boolean ordinary,int targetHz){
        try{
            CameraManager service=context.getSystemService(CameraManager.class);
            Size size=new Size(h*16/9,h);
            for(String id:service.getCameraIdList()){
                CameraCharacteristics a=service.getCameraCharacteristics(id);
                if(!Integer.valueOf(CameraCharacteristics.LENS_FACING_FRONT).equals(a.get(CameraCharacteristics.LENS_FACING)))continue;
                StreamConfigurationMap map=a.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                if(map==null)continue;
                final Range<Integer> rate=ordinary?regularRate(id,a,map,size,targetHz):new Range<>(120,120);
                if(rate==null)continue;
                if(!ordinary&&(!Arrays.asList(map.getHighSpeedVideoSizes()).contains(size)||
                    !Arrays.asList(map.getHighSpeedVideoFpsRangesFor(size)).contains(rate)))continue;
                Integer degrees=a.get(CameraCharacteristics.SENSOR_ORIENTATION);
                sensor=degrees==null?0:degrees;
                display=context.getWindowManager().getDefaultDisplay();
                boolean relay="burst".equals(path)||"paced".equals(path);
                if(relay&&(receiver==null||ordinary||size.getHeight()!=720))throw new IllegalArgumentException();
                if(!"direct".equals(path)){
                    texture=SurfaceTextureHelper.create("LabHighSpeed",egl);
                    texture.setTextureSize(size.getWidth(),size.getHeight());
                    if(relay){
                        decodedSurface=new Surface(texture.getSurfaceTexture());
                        // Track both Camera2 outputs. Retire preview frames
                        // immediately, without forwarding them to WebRTC.
                        preview=SurfaceTextureHelper.create("LabFastPreview",egl);
                        preview.setTextureSize(size.getWidth(),size.getHeight());
                        preview.startListening(f->stats.fastPreview.tick(f.getTimestampNs()));
                        output=new Surface(preview.getSurfaceTexture());
                    }else output=new Surface(texture.getSurfaceTexture());
                }
                if(relay||"mixed".equals(path)||"direct".equals(path)){
                    if(!relay&&receiver!=null)throw new IllegalArgumentException();
                    encoder(size,ordinary||relay?targetHz:rate.getUpper(),"paced".equals(path));
                }
                service.openCamera(id,new CameraDevice.StateCallback(){
                    @Override public void onOpened(CameraDevice d){
                        if(closed){d.close();return;}
                        device=d;
                        try{
                            CameraCaptureSession.StateCallback state=new CameraCaptureSession.StateCallback(){
                                    @Override public void onConfigured(CameraCaptureSession s){
                                        if(closed){s.close();return;}
                                        session=s;
                                        configure(s,size,rate,ordinary);
                                    }
                                    @Override public void onConfigureFailed(CameraCaptureSession s){
                                        if(!closed)error.run();
                                    }
                                };
                            if(ordinary)standard(d,a,rate,state);
                            else d.createConstrainedHighSpeedCaptureSession(outputs(),state,main);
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
    private void configure(CameraCaptureSession s,Size size,Range<Integer> rate,boolean ordinary){
        try{
            CaptureRequest.Builder r=device.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
            for(Surface target:outputs())r.addTarget(target);
            r.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE,rate);
            if(ordinary)sdr(r,rate);
            List<CaptureRequest> batch=ordinary?Collections.singletonList(r.build()):
                ((CameraConstrainedHighSpeedCaptureSession)s).createHighSpeedRequestList(r.build());
            LabStats.line((ordinary?"CAM front=1 primary=1 sdr=1":"HIGH supported=1")+" w="+size.getWidth()+" h="+size.getHeight()+" fps="+rate.getUpper()+" batch="+batch.size()+
                " direct="+(recordSurface==null?0:1)+" preview="+(output==null?0:1));
            if(texture!=null){
                android.graphics.Matrix transform=new android.graphics.Matrix();
                transform.preTranslate(.5f,.5f);
                transform.preScale(-1,1);
                transform.preRotate(-sensor);
                transform.preTranslate(-.5f,-.5f);
                texture.startListening(frame->{
                    if(closed)return;
                    stats.texture.tick();
                    stats.textureClock.tick(frame.getTimestampNs());
                    if(pipe!=null&&stats.timed)stats.fastToTexture.leave(frame.getTimestampNs()/1000L,System.nanoTime());
                    if(!seen&&(recordSurface==null||pipe!=null)){seen=true;main.post(()->{if(!closed)ready.run();});}
                    if(receiver!=null){
                        org.webrtc.VideoFrame.TextureBuffer raw=(org.webrtc.VideoFrame.TextureBuffer)frame.getBuffer();
                        org.webrtc.VideoFrame out=new org.webrtc.VideoFrame(
                            raw.applyTransformMatrix(transform,raw.getWidth(),raw.getHeight()),
                            (sensor+90*display.getRotation())%360,frame.getTimestampNs());
                        try{receiver.frame(out);}finally{out.release();}
                    }
                });
                listening=true;
            }
            CameraCaptureSession.CaptureCallback callback=new CameraCaptureSession.CaptureCallback(){
                boolean reported;
                @Override public void onCaptureCompleted(CameraCaptureSession s,CaptureRequest r,TotalCaptureResult result){
                    if(closed)return;
                    Long time=result.get(CaptureResult.SENSOR_TIMESTAMP),duration=result.get(CaptureResult.SENSOR_FRAME_DURATION);
                    if(time!=null)stats.sensor.tick(time);
                    if(duration!=null)stats.frameNs=duration;
                    if(!reported){
                        Range<Integer> ae=result.get(CaptureResult.CONTROL_AE_TARGET_FPS_RANGE);
                        Integer scene=result.get(CaptureResult.CONTROL_SCENE_MODE);
                        Integer eis=result.get(CaptureResult.CONTROL_VIDEO_STABILIZATION_MODE);
                        LabStats.line("PROBE kind=result min="+(ae==null?-1:ae.getLower())+
                            " max="+(ae==null?-1:ae.getUpper())+" scene="+(scene==null?-1:scene)+" eis="+(eis==null?-1:eis));
                        reported=true;
                    }
                }
            };
            if(ordinary)s.setRepeatingRequest(batch.get(0),callback,main);
            else s.setRepeatingBurst(batch,callback,main);
        }catch(Exception e){error.run();}
    }
    void stop(){
        closed=true;
        if(session!=null)session.close();
        if(device!=null)device.close();
        if(pipe!=null)pipe.close();
        if(sink!=null){
            try{sink.release();}finally{
                if(recordSurface!=null)recordSurface.release();
                if(codecThread!=null)codecThread.quitSafely();
            }
            LabStats.line("PROBE kind=burstdone repeated="+nonIncreasing);
        }
        if(listening)texture.stopListening();
        if(preview!=null){preview.stopListening();preview.dispose();}
        if(decodedSurface!=null)decodedSurface.release();
        if(output!=null)output.release();
        if(texture!=null)texture.dispose();
    }
}
