package cn.twoplay.arcade;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Picture;
import android.graphics.SurfaceTexture;
import android.media.MediaCodec;
import android.media.MediaFormat;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.view.Choreographer;
import android.view.Gravity;
import android.view.Surface;
import android.view.TextureView;
import android.widget.FrameLayout;
import java.nio.ByteBuffer;
import java.util.ArrayDeque;

/** Production BtEncoder with a deterministic synthetic Picture, followed by
 * an isolated local decoder. Never accepts a View, captured pixels or files
 * as its source. This only measures the codec path, not a service session. */
final class LabBrowse implements BtEncoder.Listener,BtEncoder.FrameClock,Choreographer.FrameCallback,TextureView.SurfaceTextureListener {
    private final LabStats stats;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final HandlerThread thread=new HandlerThread("LabBrowseDecode");
    private final Handler worker;
    private final android.view.View view;
    private final boolean independent;
    private final LabPanel panel;
    private int appliedCut=-1;
    private boolean binaryOn=true;
    private final FrameLayout root;
    private final BtEncoder.Cadence cadence=new BtEncoder.Cadence();
    private final Paint ink=new Paint();
    private final Choreographer choreographer=Choreographer.getInstance();
    private final int target;
    private final Runnable error;
    private final int callRate;
    private final boolean local,clocked,twins;
    private final int slotMs;
    private android.view.WindowManager secondary;
    private FrameLayout subWindow;
    private android.view.SurfaceControl child;
    private long lastPts;
    private long lastSubmitNs;
    boolean followVsync,priority;
    private int full,blocked,sparse;
    // Compare immediate release with hardware display timestamps. No decoded
    // image is retained here. All samples are arrival deltas in nanoseconds.
    private final long[] lag=new long[48],sorted=new long[48];
    private int cursor,count;
    private volatile int early,late,steps;
    private long offset,anchor,period=16666667L;
    private int schedule;
    private long due(long sourceNs){
        long now=System.nanoTime(),age=now-sourceNs;
        if(age<0||age>110000000L){
            offset=anchor=0;cursor=count=0;late++;
            return now;
        }
        lag[cursor++%lag.length]=age;
        count=Math.min(lag.length,count+1);
        if(count<12)return now;
        if(offset==0||cursor%16==0){
            System.arraycopy(lag,0,sorted,0,count);
            java.util.Arrays.sort(sorted,0,count);
            // Align the high end of observed hardware delay to a display
            // tick. Limit advance to the current or next two display ticks.
            long p90=sorted[((count*9+9)/10)-1];
            int next=(int)Math.max(1,Math.min(5,(p90+period-1)/period));
            if(next!=steps||offset==0){steps=next;offset=steps*period;anchor=0;}
        }
        long release=sourceNs+offset;
        if(schedule==19&&anchor>0){
            long error=release-(anchor+period);
            if(Math.abs(error)<period/2)release=anchor+period+error/8;
        }
        if(release<=now){anchor=0;late++;return now;}
        early++;anchor=Math.min(release,now+period*2);
        return anchor;
    }
    private BtEncoder encoder;
    private volatile boolean closed;
    private boolean force=true,logged;
    private int limit;
    private Surface surface;
    private SurfaceTexture owned;
    private MediaCodec decoder;
    private final ArrayDeque<Integer> free=new ArrayDeque<>();
    private final ArrayDeque<Packet> waiting=new ArrayDeque<>();
    private static final class Packet {
        final byte[] data;
        final long pts;
        Packet(byte[] data,long pts){this.data=data;this.pts=pts;}
    }
    LabBrowse(FrameLayout root,LabStats stats,int rate,int fps,boolean local,int slot,boolean independent,boolean twins,boolean separate,int phase,LabPanel panel,Runnable error){
        this.root=root;this.stats=stats;this.error=error;
        this.callRate=rate;this.target=fps;this.local=local;this.slotMs=slot;this.clocked=slot>0;this.twins=twins;
        thread.start();worker=new Handler(thread.getLooper());
        this.panel=panel;
        if(separate&&slot==0&&(phase==18||phase==19)){
            schedule=phase;
            float hz=root.getDisplay().getRefreshRate();
            if(hz>=55&&hz<=125)period=Math.round(1000000000.0/hz);
        }
        this.independent=independent;
        if(panel!=null){
            view=null;
            main.post(this::startEncoder);
            return;
        }
        if(independent){
            android.view.SurfaceView target=new android.view.SurfaceView(root.getContext());
            view=target;
            target.setSecure(true);
            target.getHolder().addCallback(new android.view.SurfaceHolder.Callback(){
                @Override public void surfaceCreated(android.view.SurfaceHolder holder){
                    if(closed)return;
                    surface=holder.getSurface();
                    if(android.os.Build.VERSION.SDK_INT>=30){
                        try{surface.setFrameRate(fps,Surface.FRAME_RATE_COMPATIBILITY_FIXED_SOURCE);}
                        catch(RuntimeException ignored){}
                    }
                    LabStats.line("PROBE kind=overlay partner=0");
                    startEncoder();
                }
                @Override public void surfaceChanged(android.view.SurfaceHolder holder,int format,int w,int h){}
                @Override public void surfaceDestroyed(android.view.SurfaceHolder holder){
                    if(!closed)failed();
                }
            });
        }else{
            TextureView target=new TextureView(root.getContext());
            target.setSurfaceTextureListener(this);
            view=target;
        }
        int w=Math.max(240,root.getWidth()*3/4),h=Math.max(320,root.getHeight()/2);
        if(separate){
            // Give the *real* BLAST SurfaceView an unambiguous name. The
            // noninteractive panel is attached to this activity's token
            // and is torn down with it. It cannot outlive the test window.
            android.view.WindowManager.LayoutParams params=new android.view.WindowManager.LayoutParams(
                w,h,android.view.WindowManager.LayoutParams.TYPE_APPLICATION_PANEL,
                android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|
                android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE|
                android.view.WindowManager.LayoutParams.FLAG_SECURE,
                android.graphics.PixelFormat.OPAQUE);
            params.token=root.getWindowToken();
            params.gravity=Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL;
            params.setTitle("ZhichiLabShareStage");
            subWindow=new FrameLayout(root.getContext());
            subWindow.addView(view,new FrameLayout.LayoutParams(-1,-1));
            secondary=root.getContext().getSystemService(android.view.WindowManager.class);
            try{secondary.addView(subWindow,params);}
            catch(RuntimeException e){secondary=null;failed();}
        }else root.addView(view,new FrameLayout.LayoutParams(w,h,Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL));
    }
    @Override public void onSurfaceTextureAvailable(SurfaceTexture s,int width,int height){
        if(closed)return;
        surface=new Surface(s);
        owned=s;
        startEncoder();
    }
    @Override public void submitted(long start){
        long t=System.nanoTime();
        stats.gpu.tick(t);
        if(stats.timed){stats.compression.enter(start,t);stats.recordTime.leave(start,t);}
    }
    @Override public void encoded(long start){
        long t=System.nanoTime();
        stats.compressed.tick(t);
        if(stats.timed){stats.compression.leave(start,t);stats.dispatch.enter(start,t);}
    }
    @Override public void posted(long start){
        if(stats.timed)stats.dispatch.leave(start,System.nanoTime());
    }
    // A named child layer lets SurfaceFlinger distinguish shared synthetic
    // pictures from the peer SurfaceView, even across a new activity instance.
    private void nameSurface(int w,int h){
        android.view.SurfaceView container=(android.view.SurfaceView)view;
        android.view.SurfaceControl parent=container.getSurfaceControl();
        if(parent==null||!parent.isValid())throw new IllegalStateException();
        child=new android.view.SurfaceControl.Builder().setParent(parent)
            .setName("ZhichiLabShare").setBufferSize(w,h).build();
        try(android.view.SurfaceControl.Transaction tx=new android.view.SurfaceControl.Transaction()){
            tx.setScale(child,container.getWidth()/(float)w,container.getHeight()/(float)h)
                .setLayer(child,1).setVisibility(child,true).apply();
        }
        surface=new Surface(child);
    }
    private void startEncoder(){
        if(encoder!=null||closed)return;
        BtEncoder.setCallActive(callRate>0);
        if(callRate>0)BtEncoder.setCameraBudget(callRate);
        int hz=Math.round(root.getDisplay().getRefreshRate());
        encoder=new BtEncoder(root.getWidth(),root.getHeight(),Math.min(target,hz),hz,this);
        encoder.binary(true);
        if(priority)encoder.measurePriority();
    }
    @Override public void onSurfaceTextureSizeChanged(SurfaceTexture s,int w,int h){}
    @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture s){
        if(!closed)failed();
        return s!=owned;
    }
    @Override public void onSurfaceTextureUpdated(SurfaceTexture s){
        if(closed)return;
        long at=System.nanoTime();
        stats.bView.tick(at);
        // Match the actual updated texture by its PTS, without reading pixels.
        if(stats.timed)stats.bVisible.leave(s.getTimestamp()/1000L,at);
    }
    @Override public void ready(){
        if(closed)return;
        if(twins)try{nameSurface(encoder.width,encoder.height);}
        catch(RuntimeException|LinkageError unavailable){failed();return;}
        LabStats.line("PROBE kind=shareConfig named="+(twins?1:0)+" slot="+slotMs);
        LabStats.line("BROWSE w="+encoder.width+" h="+encoder.height+" capacity="+encoder.capacity+
            " fps="+encoder.rate(target)+" local="+(local?1:0));
        choreographer.postFrameCallback(this);
    }
    @Override public void redraw(long t){if(!closed)stats.bSkip++;}
    @Override public void failed(){if(!closed)main.post(()->{if(!closed)error.run();});}
    @Override public void doFrame(long ns){
        if(closed)return;
        choreographer.postFrameCallback(this);
        if(panel!=null){
            if(panel.key())force=true;
            if(appliedCut!=panel.cut()){appliedCut=panel.cut();encoder.bandwidth(appliedCut);}
            if(binaryOn!=panel.binary()){binaryOn=panel.binary();encoder.binary(binaryOn);}
        }
        int fps=encoder.rate(panel!=null?Math.min(target,panel.target()):target);
        if(fps!=limit){limit=fps;LabStats.line("BUDGET t="+(stats.timed?stats.time():0)+" fps="+fps);}
        stats.vblank.tick(ns);
        // Timing control only. For matched display/stream clocks use each
        // distinct display tick, rejecting early, back-to-back callbacks.
        boolean matched=followVsync&&fps==60&&root.getDisplay()!=null&&
            Math.abs(root.getDisplay().getRefreshRate()-fps)<.15f;
        if(matched){
            if(ns-lastSubmitNs<15000000L)return;
        }else if(!cadence.ready(ns)){if(stats.timed)sparse++;return;}
        if(!encoder.available()){
            if(stats.timed){
                stats.bBusy++;
                if(encoder.atCapacity())full++;
                if(encoder.inDraw())blocked++;
            }
            return;
        }
        cadence.advance(ns,fps);
        lastSubmitNs=ns;
        int w=encoder.width,h=encoder.height;
        long now=SystemClock.uptimeMillis();
        if(stats.timed)stats.recordTime.enter(now,System.nanoTime());
        Picture picture=new Picture();
        Canvas c=picture.beginRecording(w,h);
        try{
            c.drawColor(0xff11304a);
            int cell=Math.max(16,h/10),shift=(int)(ns/1700000L%(13*cell));
            for(int i=0;i<13;i++){
                int y=(cell*i+shift)%(cell*13)-cell;
                ink.setColor(0xff26465c);c.drawRoundRect(10,y,w-10,y+cell-8,12,12,ink);
                ink.setColor(0xff36926a+i*9497);c.drawRect(20,y+8,w*.26f,y+cell-16,ink);
                ink.setColor(0xffeef4fa);
                for(int j=1;j<=4;j++)c.drawRect(w*.32f,y+cell*j/6f,w*(.98f-j*.08f),y+cell*j/6f+6,ink);
            }
        }finally{picture.endRecording();}
        stats.bIn.tick();
        encoder.submit(picture,now,fps,force);
        force=false;
    }
    @Override public void frame(String text,byte[] raw,boolean key,int w,int h,int fps,int age){
        if(closed)return;
        if(!logged){
            LabStats.line("BENC impl="+LabStats.impl(BtEncoder.activeCodec().split(" ")[0]));
            logged=true;
        }
        stats.bOut.tick();
        long n=System.nanoTime();
        long started=n-age*1000000L;
        // Use one monotonic time base. A sequential synthetic PTS with zero
        // origin is not a clock reading, even in onFrameRendered.
        long pts=Math.max(lastPts+1,started/1000L+slotMs*1000L);
        lastPts=pts;
        if(stats.timed){
            if(raw!=null)stats.bBytes+=raw.length;
            else if(text!=null)stats.bBytes+=text.length()/4*3-(text.endsWith("==")?2:text.endsWith("=")?1:0);
            stats.bAge.enter(pts,n-age*1000000L);
            stats.bAge.leave(pts,n);
            stats.bLatency.enter(pts,started);
            if(local)stats.toRender.enter(pts,started);
            stats.bVisible.enter(pts,started);
        }
        if(panel!=null){panel.send(text,raw,key,w,h,fps,age);return;}
        if(!local)return;
        Packet packet=new Packet(raw==null?Base64.decode(text,Base64.NO_WRAP):raw,pts);
        worker.post(()->{
            if(closed)return;
            try{
                if(decoder==null){
                    if(!key)return;
                    MediaFormat format=MediaFormat.createVideoFormat("video/avc",w,h);
                    format.setInteger(MediaFormat.KEY_LOW_LATENCY,1);
                    decoder=MediaCodec.createDecoderByType("video/avc");
                    LabStats.line("BDEC impl="+LabStats.impl(decoder.getName()));
                    decoder.setCallback(callback,worker);
                    decoder.configure(format,surface,null,0);
                    decoder.setOnFrameRenderedListener((codec,stamp,at)->{
                        if(!closed&&stats.timed){
                            long delivered=System.nanoTime();
                            if(at>0){
                                stats.renderStamp.tick(at);
                                stats.toRender.leave(stamp,at);
                            }
                            stats.bPresent.tick(delivered);
                            stats.bLatency.leave(stamp,delivered);
                        }
                    },worker);
                    decoder.start();
                }
                if(waiting.size()>=12){failed();return;}
                waiting.addLast(packet);pump();
            }catch(Exception e){failed();}
        });
    }
    private void pump(){
        if(closed)return;
        while(!free.isEmpty()&&!waiting.isEmpty()){
            int index=free.removeFirst();
            Packet packet=waiting.removeFirst();
            ByteBuffer buffer=decoder.getInputBuffer(index);
            buffer.clear();buffer.put(packet.data);
            stats.bDecodeIn.tick();
            decoder.queueInputBuffer(index,0,packet.data.length,packet.pts,0);
        }
    }
    private final MediaCodec.Callback callback=new MediaCodec.Callback(){
        @Override public void onInputBufferAvailable(MediaCodec c,int i){
            if(closed)return;
            try{free.addLast(i);pump();}catch(RuntimeException e){failed();}
        }
        @Override public void onOutputBufferAvailable(MediaCodec c,int i,MediaCodec.BufferInfo info){
            if(closed)return;
            try{
                stats.bDecodeOut.tick();
                if(schedule!=0)c.releaseOutputBuffer(i,due(info.presentationTimeUs*1000L));
                else if(clocked)c.releaseOutputBuffer(i,info.presentationTimeUs*1000L);
                else c.releaseOutputBuffer(i,true);
            }catch(RuntimeException e){failed();}
        }
        @Override public void onOutputFormatChanged(MediaCodec c,MediaFormat f){}
        @Override public void onError(MediaCodec c,MediaCodec.CodecException ex){failed();}
    };
    void stop(){
        if(closed)return;
        closed=true;
        if(schedule!=0)LabStats.line("PROBE kind=releaseclock mode="+schedule+" steps="+steps+" early="+early+" late="+late);
        LabStats.line("PROBE kind=btbusy full="+full+" drawing="+blocked+" notDue="+sparse);
        choreographer.removeFrameCallback(this);
        if(encoder!=null)encoder.close();
        BtEncoder.setCallActive(false);
        if(secondary!=null){
            try{secondary.removeViewImmediate(subWindow);}catch(IllegalArgumentException ignored){}
            secondary=null;subWindow=null;
        }else if(view!=null)root.removeView(view);
        worker.post(()->{
            try{if(decoder!=null)decoder.release();}
            finally{
                if(surface!=null&&(!independent||child!=null))surface.release();
                if(child!=null){
                    try(android.view.SurfaceControl.Transaction tx=new android.view.SurfaceControl.Transaction()){
                        tx.reparent(child,null).apply();
                    }catch(RuntimeException ignored){}
                    child.release();
                }
                if(owned!=null)owned.release();
                thread.quitSafely();
            }
        });
    }
}
