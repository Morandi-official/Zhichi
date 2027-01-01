package cn.elder.news;

import java.util.BitSet;

/** Distinct foreground video playback, in 100 ms slices. No positions are persisted. */
final class WatchTime {
    // The feed accepts videos up to 15 minutes. Ignore implausible decoder positions.
    private static final int SLICE=100, MAX_MS=900_000;
    private final BitSet watched=new BitSet();
    private long previous=-1,position,started=-1;
    private int frames,strength;
    private boolean exposed,interrupted;

    void reset(long offset){
        previous=started=-1;
        strength=0;
        exposed=false;
        interrupted=offset!=0;
        watched.clear();
    }
    void pause(){
        if(started>=0)interrupted=true;
        previous=-1;
    }
    void interrupt(){
        interrupted=true;
        previous=-1;
    }

    /** Only called while playing, focused, and visible. A slow tick cannot buy a completion. */
    int sample(long now,long pos,long duration,int rendered,boolean automatic){
        if(pos<0||pos>MAX_MS||rendered<=0){pause();return 0;}
        if(started<0)started=now;
        if(previous>=0){
            long wall=now-previous,advance=pos-position;
            if(wall>0&&wall<=1500&&rendered>frames&&advance>0&&advance<=wall+150){
                // Never infer viewing across a seek or count the same section twice.
                long from=Math.max(position,pos-Math.min(1000L,wall));
                watched.set((int)(from/SLICE),(int)(pos/SLICE));
            }else if(wall>150||advance<0||advance>wall+150)interrupted=true;
        }
        previous=now;position=pos;frames=rendered;
        int ms=watched.cardinality()*SLICE;
        double fraction=duration>0?(double)ms/duration:0;
        int next=0;
        if(ms>=4000&&fraction>=.85)next=automatic?Interests.AUTO:Interests.FINISHED;
        else if(!automatic){
            if(ms>=30000||ms>=4000&&fraction>=.55)next=Interests.ENGAGED;
            else if(ms>=8000||ms>=3000&&fraction>=.4)next=Interests.LIGHT;
        }
        if(next<=strength)return 0;
        strength=next;
        return next;
    }

    boolean takeExposure(){
        if(exposed||watched.cardinality()*SLICE<1000)return false;
        exposed=true;
        return true;
    }

    /** Only on an explicit forward switch with an available successor. */
    boolean quickSkip(long duration){
        return !interrupted&&started>=0&&previous-started<=3000&&strength==0
                &&duration>0&&position<=3000&&position*5<=duration&&watched.cardinality()*SLICE>=1000;
    }
}
