package cn.twoplay.arcade;

import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaFormat;
import android.os.Bundle;
import android.os.Handler;
import android.os.SystemClock;
import android.view.Surface;
import java.nio.ByteBuffer;
import java.util.ArrayDeque;

/**
 * Local diagnostics only. Constrained capture may supply 120 fps to an
 * encoder and only 30 fps to the preview. Return that hardware stream to an
 * EGL consumer so the ordinary RTC codec, rate control and receiver can be
 * exercised. No muxer, file, bridge, readback or software codec.
 * All calls and callbacks run on the same codec thread except close().
 */
final class LabFastTexture {
    private final Handler worker;
    private final MediaCodec input;
    private final Surface texture;
    private final LabStats stats;
    private final Runnable error;
    private final int hz;
    private final boolean smooth;
    private final ArrayDeque<Integer> free=new ArrayDeque<>();
    private final ArrayDeque<Frame> waiting=new ArrayDeque<>();
    private MediaCodec decoder;
    private volatile boolean closed;
    private boolean needKey=true;
    private long basePts=-1,baseNs,lastPts=-1;
    private int scheduled,skipped;
    private static final class Frame {
        final int id,size,offset,flags;
        final long key;
        Frame(int index,MediaCodec.BufferInfo info){
            id=index;key=info.presentationTimeUs;size=info.size;offset=info.offset;
            flags=info.flags&MediaCodec.BUFFER_FLAG_KEY_FRAME;
        }
    }
    LabFastTexture(Handler worker,MediaCodec input,Surface texture,int hz,boolean smooth,LabStats stats,Runnable error){
        this.worker=worker;this.input=input;this.texture=texture;this.hz=hz;
        this.smooth=smooth;this.stats=stats;this.error=error;
    }
    void format(MediaFormat actual){
        if(closed||decoder!=null)return;
        try{
            String mime="video/avc";
            int w=actual.getInteger(MediaFormat.KEY_WIDTH),h=actual.getInteger(MediaFormat.KEY_HEIGHT);
            if(w!=1280||h!=720)throw new IllegalStateException();
            MediaFormat target=MediaFormat.createVideoFormat(mime,w,h);
            for(String k:new String[]{"csd-0","csd-1"}){
                ByteBuffer data=actual.getByteBuffer(k);
                if(data!=null)target.setByteBuffer(k,data.duplicate());
            }
            target.setInteger(MediaFormat.KEY_PRIORITY,0);
            target.setInteger(MediaFormat.KEY_FRAME_RATE,hz);
            target.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE,1024*1024);
            for(MediaCodecInfo c:new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()){
                if(c.isEncoder()||!c.isHardwareAccelerated()||c.isAlias())continue;
                try{
                    MediaCodecInfo.CodecCapabilities caps=c.getCapabilitiesForType(mime);
                    if(!caps.getVideoCapabilities().areSizeAndRateSupported(w,h,hz))continue;
                    if(android.os.Build.VERSION.SDK_INT>=30&&caps.isFeatureSupported(
                            MediaCodecInfo.CodecCapabilities.FEATURE_LowLatency))
                        target.setInteger(MediaFormat.KEY_LOW_LATENCY,1);
                    decoder=MediaCodec.createByCodecName(c.getName());
                    break;
                }catch(IllegalArgumentException ignored){}
            }
            if(decoder==null)throw new IllegalStateException();
            LabStats.line("PROBE kind=fastdecode impl="+LabStats.impl(decoder.getName())+
                " hw=1 low="+target.getInteger(MediaFormat.KEY_LOW_LATENCY,0)+" smooth="+(smooth?1:0));
            decoder.setCallback(callback,worker);
            decoder.configure(target,texture,null,0);
            decoder.start();
        }catch(Exception e){if(!closed)error.run();}
    }
    // Take ownership of the codec index. Never copy compressed payloads to
    // Java arrays. If the destination stalls, discard through the next IDR.
    void encoded(int index,MediaCodec.BufferInfo info){
        if(closed)return;
        Frame frame=new Frame(index,info);
        if(decoder==null){input.releaseOutputBuffer(index,false);error.run();return;}
        if(waiting.size()>=3){
            while(!waiting.isEmpty()){input.releaseOutputBuffer(waiting.removeFirst().id,false);skipped++;}
            needKey=true;
            Bundle request=new Bundle();
            request.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME,0);
            input.setParameters(request);
        }
        if(needKey&&frame.flags==0){
            skipped++;input.releaseOutputBuffer(index,false);return;
        }
        needKey=false;
        waiting.addLast(frame);
        pump();
    }
    private void pump(){
        while(!closed&&!free.isEmpty()&&!waiting.isEmpty()){
            Frame packet=waiting.removeFirst();
            int index=free.removeFirst();
            try{
                ByteBuffer src=input.getOutputBuffer(packet.id),dst=decoder.getInputBuffer(index);
                if(src==null||dst==null||packet.size>dst.capacity())throw new IllegalStateException();
                src.position(packet.offset);src.limit(packet.offset+packet.size);
                dst.clear();dst.put(src);
                decoder.queueInputBuffer(index,0,packet.size,packet.key,packet.flags);
            }finally{input.releaseOutputBuffer(packet.id,false);}
        }
    }
    private void release(MediaCodec c,int index,long pts){
        if(closed||c!=decoder)return;
        try{
            if(pts<=lastPts){skipped++;c.releaseOutputBuffer(index,false);return;}
            lastPts=pts;
            stats.fastRelease.tick();
            c.releaseOutputBuffer(index,true);
        }catch(RuntimeException e){if(!closed)error.run();}
    }
    private void display(MediaCodec c,int index,long pts){
        long now=System.nanoTime();
        if(!smooth){release(c,index,pts);return;}
        // Hardware can return a complete batch in a few milliseconds.
        // Spread its original timestamps without manufacturing empty slots.
        long ahead=(pts-basePts)*1000L+baseNs-now;
        if(basePts<0||ahead< -34000000L||ahead>44000000L){
            basePts=pts;baseNs=now;ahead=0;
        }
        if(scheduled>=3){skipped++;c.releaseOutputBuffer(index,false);return;}
        if(ahead<=1000000L&&scheduled==0){release(c,index,pts);return;}
        scheduled++;
        worker.postAtTime(()->{
            scheduled--;
            release(c,index,pts);
        },SystemClock.uptimeMillis()+Math.max(1,(ahead+500000L)/1000000L));
    }
    private final MediaCodec.Callback callback=new MediaCodec.Callback(){
        @Override public void onInputBufferAvailable(MediaCodec c,int index){
            if(closed)return;
            try{free.addLast(index);pump();}catch(RuntimeException e){if(!closed)error.run();}
        }
        @Override public void onOutputBufferAvailable(MediaCodec c,int i,MediaCodec.BufferInfo info){
            if(closed)return;
            try{
                if(info.size<=0){c.releaseOutputBuffer(i,false);return;}
                stats.fastDecoded.tick();
                display(c,i,info.presentationTimeUs);
            }catch(RuntimeException e){if(!closed)error.run();}
        }
        @Override public void onOutputFormatChanged(MediaCodec c,MediaFormat f){}
        @Override public void onError(MediaCodec c,MediaCodec.CodecException ex){if(!closed)error.run();}
    };
    void close(){
        closed=true;
        // Do not release the encoder while an outstanding copy is in flight.
        java.util.concurrent.CountDownLatch done=new java.util.concurrent.CountDownLatch(1);
        worker.post(()->{
            try{
                if(decoder!=null)decoder.release();
                LabStats.line("PROBE kind=faststop skipped="+skipped);
            }finally{done.countDown();}
        });
        try{done.await(800,java.util.concurrent.TimeUnit.MILLISECONDS);}
        catch(InterruptedException e){Thread.currentThread().interrupt();}
    }
}
