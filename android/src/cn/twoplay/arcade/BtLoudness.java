package cn.twoplay.arcade;

import android.media.audiofx.LoudnessEnhancer;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.function.LongSupplier;

// A per-player effect. Session 0 affects every source (including the call)
// and is never allowed. Binder operations run outside playback and UI.
final class BtLoudness {
    private static final Executor WORK=Executors.newSingleThreadExecutor(task->{
        Thread worker=new Thread(task,"BT-media-level");
        worker.setDaemon(true);
        return worker;
    });
    private final Executor queue;
    private final LongSupplier clock;
    private static final class Request {
        final int session,gain;
        volatile int status;
        volatile long retryAt=Long.MAX_VALUE;
        int failures;
        Request(int id,int amount){session=id;gain=amount;status=id==0?0:-1;}
    }
    private volatile Request requested=new Request(0,0);
    // Only the serial audio worker may access the following fields.
    private int attached;
    private LoudnessEnhancer effect;

    BtLoudness(){this(WORK);}
    BtLoudness(Executor serial){this(serial,()->System.nanoTime()/1000000L);}
    BtLoudness(Executor serial,LongSupplier time){queue=serial;clock=time;}
    int status(){return requested.status;}
    void set(int session,int percent){
        // The final fifth of the fader adds at most 6 dB with limiting.
        int gain=session>0&&percent>80&&percent<=100?(percent-80)*30:0;
        int target=gain>0?session:0;
        Request r=requested;
        if(r.session==target&&r.gain==gain){
            // Media3 can publish its session before AudioTrack is ready.
            // The normal player sampler retries, never a new repeating timer.
            if(r.retryAt==Long.MAX_VALUE||clock.getAsLong()<r.retryAt)return;
            r.retryAt=Long.MAX_VALUE;
        }else requested=r=new Request(target,gain);
        final Request next=r;
        queue.execute(()->apply(next));
    }
    private void apply(Request r){
        if(requested!=r)return;
        if(attached!=r.session)detach();
        if(r.session==0)return;
        try{
            if(effect==null){
                effect=new LoudnessEnhancer(r.session);
                attached=r.session;
            }
            effect.setTargetGain(r.gain);
            if(requested!=r){detach();return;}
            if(effect.setEnabled(true)==0&&effect.getEnabled()){
                r.status=1;
                return;
            }
        }catch(RuntimeException|LinkageError unsupported){}
        detach();
        r.status=2;
        if(++r.failures<=3)r.retryAt=clock.getAsLong()+(r.failures==1?500:r.failures==2?1500:4000);
    }
    void clear(){set(0,0);}
    private void detach(){
        if(effect==null)return;
        try{effect.release();}catch(RuntimeException|LinkageError ignored){}
        effect=null;attached=0;
    }
}
