package cn.elder.news;

/** Count actual foreground play only. Jumps in the seek bar do not add watch time. */
final class WatchTime {
    private long previous=-1,elapsed;
    private boolean counted;
    void pause(){previous=-1;}
    void reset(){pause();elapsed=0;counted=false;}
    boolean sample(long now,boolean playing,long duration){
        if(!playing||counted){pause();return false;}
        if(previous>=0)elapsed+=Math.max(0,Math.min(1000,now-previous));
        previous=now;
        long target=duration>0?Math.min(12000L,Math.max(3000L,duration*3/4)):12000L;
        if(elapsed<target)return false;
        counted=true;
        return true;
    }
}
