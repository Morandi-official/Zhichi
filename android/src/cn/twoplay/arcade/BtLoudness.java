package cn.twoplay.arcade;

import android.media.audiofx.LoudnessEnhancer;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

// A per-player effect. Session 0 affects every source (including the call)
// and is never allowed. Binder operations run outside playback and UI.
final class BtLoudness {
    private static final Executor WORK=Executors.newSingleThreadExecutor(task->{
        Thread worker=new Thread(task,"BT-media-level");
        worker.setDaemon(true);
        return worker;
    });
    private final Executor queue;
    private int requestedSession, requestedGain;
    private volatile int generation;
    // Only the serial audio worker may access the following fields.
    private int attached;
    private LoudnessEnhancer effect;

    BtLoudness(){this(WORK);}
    BtLoudness(Executor serial){queue=serial;}
    void set(int session,int percent){
        // Last fifth of the fader adds a soft-limited 0..6 dB for quiet
        // programmes. Keep the existing player fader and mute semantics.
        int gain=session>0&&percent>80&&percent<=100?(percent-80)*30:0;
        int target=gain>0?session:0;
        if(requestedSession==target && requestedGain==gain)return;
        requestedSession=target;requestedGain=gain;
        int ticket=++generation;
        queue.execute(()->{
            if(ticket!=generation)return;
            if(attached!=target)detach();
            if(target==0)return;
            try{
                if(effect==null){
                    effect=new LoudnessEnhancer(target);
                    attached=target;
                }
                effect.setTargetGain(gain);
                if(ticket!=generation || effect.setEnabled(true)!=0)detach();
            }catch(RuntimeException|LinkageError unsupported){detach();}
        });
    }
    void clear(){set(0,0);}
    private void detach(){
        if(effect==null)return;
        try{effect.release();}catch(RuntimeException|LinkageError ignored){}
        effect=null;attached=0;
    }
}
