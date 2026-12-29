package cn.twoplay.arcade;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.SurfaceTexture;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.TextureView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.FrameLayout;
import java.nio.ByteBuffer;
import java.util.Arrays;
import org.json.JSONArray;
import org.json.JSONObject;
import org.webrtc.CapturerObserver;
import org.webrtc.EglBase;
import org.webrtc.JavaI420Buffer;
import org.webrtc.VideoFrame;
import org.webrtc.VideoSink;

/**
 * Independent Android 15 emulator run. Ingress is the Camera2 callback
 * immediately before delivery to WebRTC. Output is the first TextureView
 * update that independently decodes the same marker. Both use the same
 * elapsedRealtimeNanos clock; neither RTP nor frame timestamps are clocks.
 *
 * Never reads an input pixel. Every camera frame is replaced by synthetic
 * I420 bars; original camera textures are never sent or copied. No file,
 * external signalling or image logs. Not part of the app or rate benchmark.
 */
public final class RtcProbe extends Activity {
    private static final String TAG="RtcProof";
    private static final int COUNT=24, SIDE=32;
    private static final long NS=1000000L, PERIOD=950*NS;
    private static long now(){return SystemClock.elapsedRealtimeNanos();}
    private static void measure(String record){
        if(record.matches("[a-zA-Z0-9 .,=_-]{1,152}"))Log.i(TAG,"MEASURE "+record);
    }

    // 8 x 8 balanced black/white targets, including calibration target zero.
    // The minimum distance over all rotations and reflections is 19 bits.
    private static final long[] WORDS={
        0x0057101def3c8efcL,0x052d3beeac8875efL,0x7a177925c88483e4L,
        0x965179c14ec364d6L,0x463bb39b81c52669L,0xfa5dd0c6b3c0c132L,
        0xa92e05e46db888d2L,0x1c0ad2df2abe85f1L,0x8fe7168433e8cb02L,
        0x5104d2d66fd6eb12L,0xc15a4ede0be61b32L,0x6735231d6c88fce9L,
        0x60b24dcef7168b11L,0x5d9b4e6816a7c70cL,0xfbe4672753993448L,
        0xd4203e771187f9b0L,0xe333474131549297L,0x64664ddd53c99715L,
        0x7689678e497106b8L,0x3cfb5b7151707404L,0x580fa697214fefcaL,
        0x74f4c085da2221eeL,0xeec40f38322beba1L,0x3447b2216365d2a5L,
        0xda91eb0cf2b40702L
    };
    private static final long[][] ORIENTED=orientations();
    private static long[][] orientations(){
        long[][] out=new long[WORDS.length][8];
        for(int id=0;id<WORDS.length;id++){
            long word=WORDS[id];
            for(int j=0;j<4;j++){
                out[id][2*j]=word;
                long next=0,mirror=0;
                for(int y=0;y<8;y++)for(int x=0;x<8;x++){
                    long bit=(word>>>(y*8+x))&1;
                    mirror|=bit<<(y*8+7-x);next|=bit<<(x*8+7-y);
                }
                out[id][2*j+1]=mirror;word=next;
            }
        }
        return out;
    }
    private static int decode(int[] argb){
        long word=0;int weak=0;
        for(int y=0;y<8;y++)for(int x=0;x<8;x++){
            int offset=(4*y+1)*SIDE+4*x+1;
            int level=((argb[offset]>>>8)&255)+((argb[offset+1]>>>8)&255)
                    +((argb[offset+SIDE]>>>8)&255)+((argb[offset+SIDE+1]>>>8)&255);
            if(level>4*80&&level<4*175)weak++;
            if(level>=4*128)word|=1L<<(8*y+x);
        }
        return weak>6?-1:match(word);
    }
    private static int match(long word){
        for(int id=0;id<ORIENTED.length;id++)
            for(long pattern:ORIENTED[id])if(Long.bitCount(pattern^word)<=5)return id;
        return -1;
    }
    private static JavaI420Buffer make(int id,int w,int h){
        JavaI420Buffer b=JavaI420Buffer.allocate(w,h);
        ByteBuffer y=b.getDataY(),u=b.getDataU(),v=b.getDataV();
        byte[] row=new byte[w];
        Arrays.fill(row,(byte)128);
        for(int i=0;i<(h+1)/2;i++){
            u.position(i*b.getStrideU());u.put(row,0,(w+1)/2);
            v.position(i*b.getStrideV());v.put(row,0,(w+1)/2);
        }
        for(int r=0;r<8;r++){
            for(int c=0;c<8;c++){
                boolean light=((WORDS[id]>>>(8*r+c))&1)!=0;
                Arrays.fill(row,c*w/8,(c+1)*w/8,(byte)(light?235:16));
            }
            for(int i=r*h/8;i<(r+1)*h/8;i++){
                y.position(i*b.getStrideY());y.put(row);
            }
        }
        return b;
    }

    // The stage experiment is optional. The original measurement retains
    // the same camera and display-only sampling path by default.
    private static final class Stages {
        private long first,last;
        private int inputs;
        private final long[] decoded=new long[COUNT+1],yCost=new long[COUNT+1],viewCost=new long[COUNT+1];
        private final int[] camSize=new int[COUNT+1],sinkSize=new int[COUNT+1],panelSize=new int[COUNT+1];
        private int planar,texture,other,yReads,weakY,gated,decCount;
        private volatile int newest=-1;
        private volatile boolean direct;
        // RtcMeter samples are interval statistics, not per-marker delays.
        private final int[][] rx=new int[96][5];
        private int reports;
        private final double[][] durations=new double[96][3];
        void sample(JSONObject d){
            if(reports>=rx.length||!d.has("cRxCodec"))return;
            int[] a=rx[reports++];
            a[0]=d.optInt("cRxCodec",-1);a[1]=d.optInt("cRxHw",-1);
            double[] ms=durations[reports-1];
            ms[0]=d.optDouble("cRxMs",-1);ms[1]=d.optDouble("cJbuf",-1);ms[2]=d.optDouble("cJgoal",-1);
            a[2]=d.optInt("cRxW",-1);
            a[3]=d.optInt("cRxH",-1);a[4]=d.optInt("cRxFps",-1);
        }
        void input(int id,int w,int h,long at){
            // Callback count including both endpoints, from first marker
            // through first emission of COUNT. No pre-roll or final wait.
            if(id<=0||camSize[COUNT]!=0)return;
            if(first==0)first=at;
            inputs++;last=at;
            if(camSize[id]==0)camSize[id]=(w<<16)|h;
        }
        private static int luminance(VideoFrame.I420Buffer p){
            // Sample 64 points of an existing CPU Y plane. Never use toI420,
            // force an OES readback, retain a frame, or touch either UV plane.
            ByteBuffer y=p.getDataY();
            int stride=p.getStrideY(),left=y.position(),w=p.getWidth(),h=p.getHeight();
            if(w<16||h<16||stride<w||y.remaining()<(h-1L)*stride+w)return -1;
            long word=0;
            int weak=0;
            for(int row=0;row<8;row++){
                int base=left+((2*row+1)*h/16)*stride;
                for(int col=0;col<8;col++){
                    int level=y.get(base+(2*col+1)*w/16)&255;
                    if(level>80&&level<175)weak++;
                    if(level>=128)word|=1L<<(row*8+col);
                }
            }
            return weak>6?-1:match(word);
        }
        void frame(VideoFrame.Buffer b,long at,Sender source){
            int limit=source.sent;
            if(b instanceof VideoFrame.TextureBuffer){texture++;direct=false;return;}
            if(!(b instanceof VideoFrame.I420Buffer)){other++;direct=false;return;}
            planar++;
            if(direct&&newest==limit)return;
            int found;
            yReads++;
            try{found=luminance((VideoFrame.I420Buffer)b);}
            catch(RuntimeException unavailable){found=-1;}
            if(found<0||found>limit||at<source.starts[found]){
                weakY++;direct=false;return;
            }
            if(found>newest){
                decoded[found]=at;
                sinkSize[found]=(b.getWidth()<<16)|b.getHeight();
                yCost[found]=now()-at;
                newest=found;
                if(found>0)decCount++;
            }
            direct=true;
        }
        boolean waitForDecode(int displayed){
            if(!direct||newest>displayed)return false;
            gated++;return true;
        }
        void shown(int id,int w,int h,long cost){
            panelSize[id]=(w<<16)|h;viewCost[id]=cost;
        }
        private static String dims(int value){
            return value==0?"none":(value>>>16)+"x"+(value&65535);
        }
        private static long us(long ns){return ns<0?-1:Math.round(ns/1e3);}
        private static void dist(String stage,long[] times,int n){
            Arrays.sort(times,0,n);
            measure("stageUs name="+stage+" n="+n+" p50="+percentile(times,n,50)
                    +" p95="+percentile(times,n,95)+" max="+percentile(times,n,100));
        }
        void report(Sender source,long[] displayed,int target){
            long span=last-first;
            measure("markerCamera requestedH="+target+" callbacks="+inputs+" spanUs="+us(span)
                    +" milliFps="+(span>0?Math.round((inputs-1)*1e12/span):-1));
            measure("markerBuffers texture="+texture+" i420="+planar+" other="+other
                    +" yReads="+yReads+" unknown="+weakY+" skippedViews="+gated+" decoded="+decCount);
            for(int i=0;i<reports;i++){
                int[] a=rx[i];double[] ms=durations[i];
                measure("markerRx sample="+i+" cRxCodec="+a[0]+" cRxHw="+a[1]+" cRxMs="+ms[0]
                        +" cJbuf="+ms[1]+" cJgoal="+ms[2]+" w="+a[2]+" h="+a[3]+" fps="+a[4]);
            }
            int n=0,pairs=0,m=0;
            long[] ingress=new long[COUNT],output=new long[COUNT],y=new long[COUNT],ui=new long[COUNT];
            for(int i=1;i<=source.sent;i++){
                long d=decoded[i]==0?-1:decoded[i]-source.starts[i];
                long total=displayed[i]>0?displayed[i]:-1;
                long after=d>=0&&total>=d?total-d:-1;
                if(d>=0){y[n]=yCost[i];ingress[n++]=d;}
                if(after>=0)output[pairs++]=after;
                if(total>=0)ui[m++]=viewCost[i];
                measure("markerUs id="+i+" toDecode="+us(d)+" decodeToView="+us(after)+" total="+us(total)
                        +" make="+us(source.makeTimes[i])+" yRead="+us(d<0?-1:yCost[i])
                        +" viewRead="+us(total<0?-1:viewCost[i]));
                measure("markerSize id="+i+" camera="+dims(camSize[i])+" decoded="+dims(sinkSize[i])
                        +" panel="+dims(panelSize[i])+" read="+SIDE+"x"+SIDE);
            }
            dist("inputToDecode",ingress,n);dist("decodeToView",output,pairs);
            dist("lumaRead",y,n);dist("confirmedViewRead",ui,m);
        }
    }

    private Stages stages;
    private int targetHeight=1080;
    private static volatile Sender active;
    // This call replaces the single delivery line only in a scratch copy
    // of RtcCamera.java. A missing or closed test never forwards the input.
    static void inject(CapturerObserver observer,VideoFrame input){
        long at=now();
        Sender s=active;
        if(s!=null)s.put(observer,input,at);
    }
    private static final class Sender {
        Stages stages;
        volatile long arm;
        volatile int sent;
        final long[] starts=new long[COUNT+1],makeTimes=new long[COUNT+1];
        private JavaI420Buffer picture;
        private boolean closed;
        synchronized void put(CapturerObserver observer,VideoFrame input,long at){
            if(closed)return;
            int w=input.getBuffer().getWidth(),h=input.getBuffer().getHeight();
            int id=sent;
            long armed=arm;
            if(armed>0&&at>=armed&&id<COUNT&&(id==0||at-starts[id]>=PERIOD))id++;
            if(stages!=null)stages.input(id,w,h,at);
            if(picture==null||id!=sent||picture.getWidth()!=w||picture.getHeight()!=h){
                if(picture!=null)picture.release();
                picture=make(id,w,h);
            }
            if(id!=sent){
                starts[id]=at;
                makeTimes[id]=now()-at;
                sent=id;
            }
            picture.retain();
            VideoFrame test=new VideoFrame(picture,input.getRotation(),input.getTimestampNs());
            try{observer.onFrameCaptured(test);}finally{test.release();}
        }
        synchronized void close(){
            closed=true;
            if(picture!=null){picture.release();picture=null;}
        }
    }

    private final Handler main=new Handler(Looper.getMainLooper());
    private final Sender source=new Sender();
    private final RtcEngine[] peers=new RtcEngine[2];
    private final int[] pixels=new int[SIDE*SIDE];
    private final long[] delays=new long[COUNT+1],readTimes=new long[512];
    private int connected,unloaded,highest=-1,reads,unreadable,matched,early,reordered;
    private volatile int sinkW,sinkH;
    private int codec,hw,camW,camH;
    private boolean picture,reading,ending,reported;
    private long ready;
    private String failure;
    private EglBase egl;
    private RtcWindow window;
    private WebView view;
    private FrameLayout root;
    private Tap tap;
    private Bitmap small;
    private final class Tap implements TextureView.SurfaceTextureListener {
        final TextureView tv;
        final TextureView.SurfaceTextureListener next;
        Tap(TextureView v){tv=v;next=v.getSurfaceTextureListener();v.setSurfaceTextureListener(this);}
        void close(){if(tv.getSurfaceTextureListener()==this)tv.setSurfaceTextureListener(next);}
        public void onSurfaceTextureAvailable(SurfaceTexture t,int w,int h){next.onSurfaceTextureAvailable(t,w,h);}
        public void onSurfaceTextureSizeChanged(SurfaceTexture t,int w,int h){next.onSurfaceTextureSizeChanged(t,w,h);}
        public boolean onSurfaceTextureDestroyed(SurfaceTexture t){return next.onSurfaceTextureDestroyed(t);}
        public void onSurfaceTextureUpdated(SurfaceTexture t){
            long at=now();
            next.onSurfaceTextureUpdated(t);
            int id=source.sent;
            if(reading||ending||highest==id||!tv.isShown()||!hasWindowFocus()||!tv.isAvailable())return;
            if(stages!=null&&stages.waitForDecode(highest))return;
            // Skip all later callbacks of an already-recognized marker.
            reading=true;
            int seen=-1;
            long readCost;
            try{
                if(tv.getBitmap(small)!=null){
                    small.getPixels(pixels,0,SIDE,0,0,SIDE,SIDE);
                    seen=decode(pixels);
                }
            }catch(RuntimeException ignored){}finally{
                reading=false;
                readCost=now()-at;
                if(reads<readTimes.length)readTimes[reads]=readCost;
                reads++;
            }
            if(seen<0){unreadable++;return;}
            if(seen>id||seen>0&&source.starts[seen]>at){early++;return;}
            if(seen<highest){reordered++;return;}
            if(seen==highest)return;
            highest=seen;
            if(seen==0){ready=at;return;}
            if(stages!=null)stages.shown(seen,tv.getWidth(),tv.getHeight(),readCost);
            delays[seen]=at-source.starts[seen];matched++;
        }
    }
    private void attach(View node){
        if(tap!=null||node==view||!node.isShown())return;
        if(node instanceof TextureView){
            TextureView t=(TextureView)node;
            if(t.isAvailable()&&t.getSurfaceTextureListener()!=null)tap=new Tap(t);
        }else if(node instanceof ViewGroup){
            ViewGroup group=(ViewGroup)node;
            for(int i=0;i<group.getChildCount();i++)attach(group.getChildAt(i));
        }
    }
    private static JSONObject args(Object... pairs){
        JSONObject o=new JSONObject();
        try{for(int i=0;i<pairs.length;i+=2)o.put((String)pairs[i],pairs[i+1]);}
        catch(Exception e){throw new AssertionError(e);}
        return o;
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        root=new FrameLayout(this);view=new WebView(this);
        root.addView(view,new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        small=Bitmap.createBitmap(SIDE,SIDE,Bitmap.Config.ARGB_8888);
        view.post(this::start);
        main.postDelayed(()->{
            if(!ending)stop("timeout");
        },92000);
    }
    private void start(){
        if(ending)return;
        RtcEngine.initialize(this);egl=EglBase.create();
        window=new RtcWindow(view,egl.getEglBaseContext());
        window.layout(args("x",0,"y",0,"w",1,"h",1,"left",0,"top",0,"right",1,
                "bottom",1,"local",false,"remote",true,"mirror",false));
        if(getIntent().getBooleanExtra("staged",false)){
            stages=new Stages();source.stages=stages;
            int h=getIntent().getIntExtra("markerHeight",1080);
            if(h==720||h==540||h==360)targetHeight=h;
        }
        active=source;
        final VideoSink remote=window.remote();
        for(int i=0;i<2;i++){
            final int index=i;
            peers[i]=new RtcEngine(this,egl.getEglBaseContext(),f->{},f->{
                if(index!=1)return;
                if(stages!=null)stages.frame(f.getBuffer(),now(),source);
                sinkW=f.getBuffer().getWidth();sinkH=f.getBuffer().getHeight();
                remote.onFrame(f);
            },new RtcEngine.Listener(){
                public void event(String op,JSONObject d){
                    if(ending)return;
                    switch(op){
                    case "offer":case "answer":case "ice":peers[1-index].signal(op,d);break;
                    case "failure":stop("engine");break;
                    case "connected":connected|=1<<index;break;
                    case "picture":if(index==1)picture=true;break;
                    case "stats":
                        if(index==1&&stages!=null&&source.sent>0&&source.sent<COUNT)stages.sample(d);
                        if(index==0&&d.optInt("cTxCodec")>0){
                            codec=d.optInt("cTxCodec");hw=d.optInt("cTxHw");
                            camW=d.optInt("cCamW");camH=d.optInt("cCamH");
                        }
                        break;
                    default:break;
                    }
                }
                public void released(){
                    unloaded|=1<<index;
                    if(!ending)stop("early-release");
                    if(unloaded==3)finishRun();
                }
            });
        }
        peers[1].start(false,new JSONArray(),args("video",false,"mute",true,"volume",0,"stats",true,"height",targetHeight));
        peers[0].start(true,new JSONArray(),args("video",true,"front",true,"mute",true,"volume",0,"height",targetHeight,"stats",true));
        main.postDelayed(this::check,150);
    }
    private void check(){
        if(ending)return;
        if(tap==null)attach(root);
        long at=now();
        if(source.arm==0&&connected==3&&picture&&ready!=0&&at-ready>=3000*NS){
            source.arm=at+250*NS;
        }
        if(source.sent==COUNT&&at-source.starts[COUNT]>=2400*NS){stop(null);return;}
        main.postDelayed(this::check,125);
    }
    private static long percentile(long[] sorted,int n,int p){
        if(n==0)return -1;
        return Math.round(sorted[(n*p-1)/100]/1e3);
    }
    private void summary(){
        int n=0,fast=0,generated=source.sent;
        long[] times=new long[COUNT],fill=new long[COUNT];
        for(int i=1;i<=generated;i++){
            if(delays[i]>0){
                times[n++]=delays[i];if(delays[i]<200*NS)fast++;
            }
            fill[i-1]=source.makeTimes[i];
        }
        Arrays.sort(times,0,n);Arrays.sort(fill,0,generated);
        int sampled=Math.min(reads,readTimes.length);
        Arrays.sort(readTimes,0,sampled);
        measure("markers target="+COUNT+" sent="+generated+" matched="+n+" missed="+(generated-n)
                +" under200ms="+fast+" allUnder200="+(fast==COUNT));
        measure("latencyUs p50="+percentile(times,n,50)+" p95="+percentile(times,n,95)
                +" max="+percentile(times,n,100)+" makeP95="+percentile(fill,generated,95));
        measure("reads n="+reads+" sampled="+sampled+" readP95Us="+percentile(readTimes,sampled,95)
                +" invalid="+unreadable+" early="+early+" reordered="+reordered);
        measure("markerMedia camW="+camW+" camH="+camH+" decodedW="+sinkW+" decodedH="+sinkH+" codec="+codec+" hw="+hw);
        if(stages!=null){
            measure("markerTx cTxCodec="+codec+" cTxHw="+hw);
            stages.report(source,delays,targetHeight);
        }
        if(failure==null&&(generated!=COUNT||n<22||n!=matched||reordered!=0))failure="insufficient-coverage";
    }
    private void stop(String reason){
        if(ending)return;
        ending=true;failure=reason;active=null;
        if(tap!=null){tap.close();tap=null;}
        // Stop retaining the last synthetic picture even if factory
        // disposal stalls. Every frame in WebRTC owns a separate retain.
        source.close();
        for(RtcEngine p:peers)if(p!=null)p.close();
        main.postDelayed(()->{
            if(!reported){
                measure("teardown releasedMask="+unloaded);
                summary();
                Log.e(TAG,"FAIL native marker teardown");
            }
        },12000);
    }
    private void finishRun(){
        if(reported)return;
        reported=true;main.removeCallbacksAndMessages(null);
        measure("teardown releasedMask="+unloaded);
        if(window!=null){window.dispose();window=null;}
        if(egl!=null){egl.release();egl=null;}
        summary();
        if(failure==null)Log.i(TAG,"PASS native marker measurement");
        else Log.e(TAG,"FAIL native marker "+failure);
        finish();
    }
    @Override public void onDestroy(){
        if(!ending)stop("activity");
        super.onDestroy();
    }
}
