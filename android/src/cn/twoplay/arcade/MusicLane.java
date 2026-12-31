package cn.twoplay.arcade;

import android.os.Handler;
import android.os.SystemClock;
import java.nio.ByteBuffer;
import java.util.concurrent.atomic.AtomicInteger;
import org.webrtc.DataChannel;
import org.webrtc.PeerConnection;

/**
 * Short-lived video-only lane on the existing authenticated native call.
 * Never send until the foreground viewer echoes the exact follow lease.
 * No tracks, playback URLs or credentials. Failure must not fail the call.
 * DataChannel calls are confined to the engine thread, not WebRTC callbacks.
 */
final class MusicLane implements DataChannel.Observer {
    interface Sink { void show(String session,byte[] packet); }
    private static final int LIMIT=96*1024, HEADER=31, ACK=65, FRAME=86;
    private static final int DEPTH=5;
    private final Handler owner;
    private final AtomicInteger incoming=new AtomicInteger(),outgoing=new AtomicInteger();
    private final Flow flow=new Flow();
    private DataChannel wire;
    private String sid="";
    private boolean viewing;
    private Sink sink;
    private volatile Runnable notifyHost;
    void changed(Runnable task){notifyHost=task;}
    private void refresh(){
        Runnable work=notifyHost;
        if(work!=null&&!closed)work.run();
    }
    private volatile boolean closed;
    private volatile long until,ready,painted;
    private volatile int request,rate;
    private int seq,acknowledged;
    private final int epoch=java.util.concurrent.ThreadLocalRandom.current().nextInt(1,Integer.MAX_VALUE);
    private long lastRepair=-1000,burstUntil;
    private int burstBytes;
    private boolean waiting=true,protect;
    void pressure(boolean on){
        protect=on;
        if(on){flow.observe(SystemClock.elapsedRealtime(),true);rate=flow.hz;}
    }

    MusicLane(Handler handler){owner=handler;}
    void open(PeerConnection pc){
        try{
            DataChannel.Init init=new DataChannel.Init();
            init.id=12;init.negotiated=true;init.ordered=true;init.maxRetransmits=1;
            wire=pc.createDataChannel("zhichi.music.avc.1",init);
            if(wire!=null)wire.registerObserver(this);
        }catch(RuntimeException|LinkageError unavailable){close();}
    }
    void close(){
        closed=true;ready=painted=until=0;sink=null;notifyHost=null;
        DataChannel old=wire;wire=null;
        if(old==null)return;
        try{old.unregisterObserver();}catch(RuntimeException ignored){}
        try{old.dispose();}catch(RuntimeException ignored){}
    }
    int rate(){return !closed&&SystemClock.elapsedRealtime()<Math.min(until,ready)?rate:0;}
    int key(){return request;}
    boolean live(){return rate()>0&&SystemClock.elapsedRealtime()<painted;}

    // The receipts describe actual rendered pictures, never merely SCTP delivery.
    // Slow arrival reduces bitrate/cadence before the call is starved.
    static final class Flow {
        int hz=60;
        long until;
        void observe(long now,boolean pressure){
            if(pressure){hz=hz>45?45:30;until=now+1600;}
            else if(now>=until&&hz<60){hz=hz<45?45:60;until=now+1000;}
        }
        boolean full(long queue,long age){
            return queue>24576||age>100;
        }
    }
    private ByteBuffer header(int type,String session,int n,int size){
        ByteBuffer b=ByteBuffer.allocate(size);
        b.put((byte)type);
        for(int i=0;i<32;i+=2)b.put((byte)Integer.parseInt(session.substring(i,i+2),16));
        return b.putInt(type==ACK?1:epoch).putInt(n);
    }
    private boolean matches(ByteBuffer b){
        for(int i=0;i<32;i+=2)
            if((b.get()&255)!=Integer.parseInt(sid.substring(i,i+2),16))return false;
        return b.getInt()>0;
    }
    private boolean send(ByteBuffer bytes){
        try{
            bytes.flip();
            return wire!=null&&wire.state()==DataChannel.State.OPEN&&
                    wire.send(new DataChannel.Buffer(bytes,true));
        }catch(RuntimeException ignored){return false;}
    }
    void scope(String session,Sink target,int ack,boolean slow){
        if(closed)return;
        final long at=SystemClock.elapsedRealtime();
        owner.post(()->{
            if(closed)return;
            long now=SystemClock.elapsedRealtime();
            if(!session.equals(sid)||viewing!=(target!=null)||until<=now){
                ready=painted=0;waiting=true;rate=0;acknowledged=seq;
                sid=session;viewing=target!=null;
            }
            until=sid.isEmpty()?0:at+2700;
            sink=target;
            if(viewing&&now<until&&sid.length()==32){
                send(header(ACK,sid,ack,26).put((byte)(slow?1:0)));
            }
        });
    }
    private void repair(long now){
        waiting=true;
        if(now-lastRepair>=175){lastRepair=now;request++;}
    }
    void publish(String session,byte[] avc,int width,int height,int fps,boolean idr,int age){
        if(rate()==0)return;
        long start=SystemClock.elapsedRealtime()-age;
        if(outgoing.incrementAndGet()>DEPTH){
            outgoing.decrementAndGet();
            owner.post(()->repair(SystemClock.elapsedRealtime()));
            return;
        }
        if(!owner.post(()->{
            try{
                if(closed||wire==null||viewing||!sid.equals(session)||rate()==0)return;
                long now=SystemClock.elapsedRealtime();
                // A large IDR can still be draining at the very next tick.
                // Discount only a shrinking tail for at most two frames.
                long backlog=wire.bufferedAmount();
                if(now<burstUntil&&backlog<burstBytes){
                    burstBytes=(int)backlog;
                    backlog=Math.max(0,backlog-32768);
                }
                if(avc==null||avc.length<5||avc.length>LIMIT-HEADER||
                        flow.full(backlog,now-start)){
                    flow.observe(now,true);rate=flow.hz;repair(now);return;
                }
                if(waiting&&!idr){repair(now);return;}
                ByteBuffer b=header(FRAME,sid,++seq,HEADER+avc.length);
                b.put((byte)(idr?1:0)).putShort((short)width).putShort((short)height)
                    .put((byte)fps).put(avc);
                if(send(b)){
                    waiting=false;
                    if(idr&&avc.length>32768){burstUntil=now+35;burstBytes=avc.length;}
                }else repair(now);
            }catch(RuntimeException ignored){repair(SystemClock.elapsedRealtime());}
            finally{outgoing.decrementAndGet();}
        }))outgoing.decrementAndGet();
    }
    @Override public void onBufferedAmountChange(long old){}
    @Override public void onStateChange(){
        owner.post(()->{
            if(closed||wire==null)return;
            try{if(wire.state()==DataChannel.State.OPEN)return;}
            catch(RuntimeException ignored){}
            ready=painted=0;acknowledged=seq;waiting=true;refresh();
        });
    }
    @Override public void onMessage(DataChannel.Buffer message){
        int n=message.data.remaining();
        if(!message.binary||closed||n>LIMIT||n<26)return;
        if(incoming.incrementAndGet()>DEPTH){incoming.decrementAndGet();return;}
        byte[] bytes=new byte[n];
        message.data.get(bytes);
        long at=SystemClock.elapsedRealtime();
        if(!owner.post(()->{
            try{
                long now=SystemClock.elapsedRealtime();
                if(closed||now>=until||now-at>100||sid.length()!=32)return;
                ByteBuffer b=ByteBuffer.wrap(bytes);
                int type=b.get();
                if(!matches(b))return;
                int number=b.getInt();
                if(!viewing&&type==ACK&&n==26){
                    if(number < -1||number>seq)return;
                    int old=request,hz=rate();
                    boolean before=live();
                    if(ready<=now||number<0)repair(now);
                    ready=now+1600;
                    if(number>acknowledged&&number>seq-25){
                        painted=now+1150;acknowledged=number;
                    }
                    flow.observe(now,protect||b.get()!=0);rate=flow.hz;
                    if(hz!=rate||old!=request||before!=live())refresh();
                }else if(viewing&&type==FRAME&&n>=HEADER+5&&number>0&&sink!=null){
                    int flag=b.get(),w=b.getShort(),h=b.getShort(),hz=b.get();
                    if((flag==0||flag==1)&&w>=64&&h>=64&&Math.max(w,h)<=1920&&
                       Math.min(w,h)<=1280&&hz>=1&&hz<=60)sink.show(sid,bytes);
                }
            }finally{incoming.decrementAndGet();}
        }))incoming.decrementAndGet();
    }
}
