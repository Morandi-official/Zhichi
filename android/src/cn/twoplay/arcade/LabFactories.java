package org.webrtc;

/** Test build only. Observe the Java MediaCodec boundary without inspecting
 * buffers. Keep the SDK codec list and native software fallback order. */
public final class LabFactories {
    private LabFactories(){}
    public interface Timing {
        void frame(int stage,long timestamp);
        void init(boolean encoder,String implementation,int w,int h,int kbps,int fps);
    }

    public static VideoEncoderFactory encoder(EglBase.Context context,Timing clock){
        final VideoEncoderFactory hardware=new HardwareVideoEncoderFactory(context,true,true);
        return new DefaultVideoEncoderFactory(new VideoEncoderFactory(){
            @Override public VideoCodecInfo[] getSupportedCodecs(){return hardware.getSupportedCodecs();}
            @Override public VideoEncoder createEncoder(VideoCodecInfo info){
                VideoEncoder encoder=hardware.createEncoder(info);
                return encoder==null?null:new Encoder(encoder,clock);
            }
        });
    }
    public static VideoDecoderFactory decoder(EglBase.Context context,Timing clock){
        final VideoDecoderFactory hardware=new HardwareVideoDecoderFactory(context);
        final VideoDecoderFactory software=new SoftwareVideoDecoderFactory();
        final VideoDecoderFactory platform=new PlatformSoftwareVideoDecoderFactory(context);
        final VideoDecoderFactory original=new DefaultVideoDecoderFactory(context);
        return new VideoDecoderFactory(){
            @Override public VideoCodecInfo[] getSupportedCodecs(){return original.getSupportedCodecs();}
            @Override public VideoDecoder createDecoder(VideoCodecInfo info){
                VideoDecoder backup=software.createDecoder(info);
                VideoDecoder primary=hardware.createDecoder(info);
                if(backup==null)backup=platform.createDecoder(info);
                if(primary==null)return backup;
                VideoDecoder observed=new Decoder(primary,clock);
                return backup==null?observed:new VideoDecoderFallback(backup,observed);
            }
        };
    }
    private static final class Encoder implements VideoEncoder {
        final VideoEncoder delegate;final Timing clock;
        Encoder(VideoEncoder e,Timing c){delegate=e;clock=c;}
        @Override public long createNative(long env){return delegate.createNative(env);}
        @Override public boolean isHardwareEncoder(){return delegate.isHardwareEncoder();}
        @Override public VideoCodecStatus initEncode(Settings s,Callback cb){
            clock.init(true,getImplementationName(),s.width,s.height,s.startBitrate,s.maxFramerate);
            return delegate.initEncode(s,(image,info)->{
                clock.frame(1,image.captureTimeNs);
                cb.onEncodedFrame(image,info);
            });
        }
        @Override public VideoCodecStatus encode(VideoFrame frame,EncodeInfo info){
            clock.frame(0,frame.getTimestampNs());
            return delegate.encode(frame,info);
        }
        @Override public VideoCodecStatus release(){return delegate.release();}
        @Override public VideoCodecStatus setRateAllocation(BitrateAllocation a,int fps){
            return delegate.setRateAllocation(a,fps);
        }
        @Override public VideoCodecStatus setRates(RateControlParameters p){return delegate.setRates(p);}
        @Override public ScalingSettings getScalingSettings(){return delegate.getScalingSettings();}
        @Override public ResolutionBitrateLimits[] getResolutionBitrateLimits(){return delegate.getResolutionBitrateLimits();}
        @Override public String getImplementationName(){return delegate.getImplementationName();}
        @Override public EncoderInfo getEncoderInfo(){return delegate.getEncoderInfo();}
    }
    private static final class Decoder implements VideoDecoder {
        final VideoDecoder delegate;final Timing clock;
        Decoder(VideoDecoder d,Timing c){delegate=d;clock=c;}
        @Override public long createNative(long env){return delegate.createNative(env);}
        @Override public VideoCodecStatus initDecode(Settings s,Callback cb){
            clock.init(false,getImplementationName(),s.width,s.height,0,0);
            return delegate.initDecode(s,(frame,cost,qp)->{
                clock.frame(3,frame.getTimestampNs());
                cb.onDecodedFrame(frame,cost,qp);
            });
        }
        @Override public VideoCodecStatus decode(EncodedImage image,DecodeInfo info){
            clock.frame(2,image.captureTimeNs);
            return delegate.decode(image,info);
        }
        @Override public VideoCodecStatus release(){return delegate.release();}
        @Override public String getImplementationName(){return delegate.getImplementationName();}
    }
}
