package cn.twoplay.arcade;

import android.content.Context;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaFormat;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.PowerManager;
import android.util.Range;
import android.util.Size;
import android.view.Surface;
import java.util.Arrays;

/**
 * Optional front motion path for HALs that expose high rates only to a
 * recording surface. Request 120 fps from Camera2 and select original
 * frames at up to 60/s, then hand the decoded EGL textures
 * to the normal WebRTC sender. No files, CPU images or audio. This extra
 * local codec pair is never opened by Auto, HD, a rear lens or a hot phone.
 */
final class RtcRecordSurface {
    static final Size SIZE=new Size(1280,720);
    static final Range<Integer> RANGE=new Range<>(120,120);
    private static final String MIME="video/avc";
    private final Runnable error;
    private volatile boolean closed;
    private final HandlerThread thread=new HandlerThread("RtcMotionCodec");
    private MediaCodec encoder;
    private RtcAvcTexture output;
    private Surface input;
    private long previous=-1;
    interface Trace {
        void opened(String name);
        void packet(long pts);
        void configured(String name,int low,boolean paced);
        void decoded();
        void output();
        void dropped(int count);
    }
    Trace trace;

    static boolean cool(Context context){
        if(Build.VERSION.SDK_INT<29)return false;
        try{
            PowerManager power=context.getSystemService(PowerManager.class);
            return power!=null&&!power.isPowerSaveMode()&&
                power.getCurrentThermalStatus()<PowerManager.THERMAL_STATUS_MODERATE;
        }catch(RuntimeException unavailable){return false;}
    }
    static boolean offered(CameraCharacteristics c){
        if(Build.VERSION.SDK_INT<29)return false;
        try{
            if(!Integer.valueOf(CameraCharacteristics.LENS_FACING_FRONT).equals(c.get(CameraCharacteristics.LENS_FACING)))return false;
            int[] caps=c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES);
            boolean burst=false;
            if(caps!=null)for(int cap:caps)
                if(cap==CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_CONSTRAINED_HIGH_SPEED_VIDEO)burst=true;
            if(!burst)return false;
            StreamConfigurationMap map=c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            return map!=null&&Arrays.asList(map.getOutputSizes(android.graphics.SurfaceTexture.class)).contains(SIZE)&&
                Arrays.asList(map.getHighSpeedVideoSizes()).contains(SIZE)&&
                Arrays.asList(map.getHighSpeedVideoFpsRangesFor(SIZE)).contains(RANGE);
        }catch(RuntimeException unavailable){return false;}
    }
    private static String findHardware(){
        if(Build.VERSION.SDK_INT<29)return null;
        String enc=null;boolean dec=false;
        for(MediaCodecInfo c:new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()){
            if(!c.isHardwareAccelerated()||c.isAlias())continue;
            try{
                MediaCodecInfo.CodecCapabilities caps=c.getCapabilitiesForType(MIME);
                if(caps.getMaxSupportedInstances()<2||!caps.getVideoCapabilities().areSizeAndRateSupported(1280,720,60))continue;
                if(!c.isEncoder()){dec=true;continue;}
                if(enc!=null)continue;
                for(int color:caps.colorFormats)if(color==MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface){
                    enc=c.getName();break;
                }
            }catch(IllegalArgumentException ignored){}
        }
        return dec?enc:null;
    }
    static boolean supported(){
        try{return findHardware()!=null;}catch(RuntimeException e){return false;}
    }
    RtcRecordSurface(Runnable error){this.error=error;}
    void open(Surface target) throws Exception{
        String name=findHardware();
        if(name==null)throw new IllegalStateException();
        thread.start();
        Handler worker=new Handler(thread.getLooper());
        encoder=MediaCodec.createByCodecName(name);
        output=new RtcAvcTexture(worker,encoder,target,error);
        output.trace=trace;
        MediaFormat f=MediaFormat.createVideoFormat(MIME,1280,720);
        f.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        f.setInteger(MediaFormat.KEY_FRAME_RATE,60);
        f.setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER,60f);
        f.setInteger(MediaFormat.KEY_LATENCY,0);
        f.setInteger(MediaFormat.KEY_BIT_RATE,12000000);
        f.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,2);
        f.setInteger(MediaFormat.KEY_PRIORITY,0);
        f.setInteger(MediaFormat.KEY_MAX_B_FRAMES,0);
        encoder.setCallback(callback,worker);
        encoder.configure(f,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);
        input=encoder.createInputSurface();
        encoder.start();
        if(trace!=null)trace.opened(encoder.getName());
    }
    Surface input(){return input;}
    private final MediaCodec.Callback callback=new MediaCodec.Callback(){
        @Override public void onInputBufferAvailable(MediaCodec c,int index){}
        @Override public void onOutputFormatChanged(MediaCodec c,MediaFormat format){
            if(!closed)output.format(format);
        }
        @Override public void onError(MediaCodec c,MediaCodec.CodecException ex){if(!closed)error.run();}
        @Override public void onOutputBufferAvailable(MediaCodec c,int index,MediaCodec.BufferInfo info){
            if(closed)return;
            try{
                if(info.size<=0||(info.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)!=0||info.presentationTimeUs<=previous){
                    c.releaseOutputBuffer(index,false);return;
                }
                if((info.flags&MediaCodec.BUFFER_FLAG_PARTIAL_FRAME)!=0){
                    c.releaseOutputBuffer(index,false);error.run();return;
                }
                previous=info.presentationTimeUs;
                if(trace!=null)trace.packet(previous);
                output.encoded(index,info);
            }catch(RuntimeException e){if(!closed)error.run();}
        }
    };
    void close(){
        if(closed)return;
        closed=true;
        // The decoder may be using a live encoder ByteBuffer. Even on a
        // shutdown timeout, keep both releases on its worker in that order.
        Runnable release=()->{
            try{if(encoder!=null)encoder.release();}catch(RuntimeException ignored){}
            if(input!=null)input.release();
            if(thread.isAlive())thread.quitSafely();
        };
        if(output!=null)output.close(release);
        else release.run();
    }
}
