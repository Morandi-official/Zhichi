package cn.elder.news;

/** Accumulate only time for which a deliberately opened, loaded article is in focus. */
final class ReadingTime {
    private static final long[] MILESTONES={Interests.READ_MS,25000,55000};
    private static final int[] WEIGHTS={Interests.LIGHT,Interests.ENGAGED,Interests.FINISHED};
    private long since=-1,elapsed;
    private int stage;

    void reset(){since=-1;elapsed=0;stage=0;}
    int update(long now,boolean visible){
        if(since>=0)elapsed+=Math.max(0,now-since);
        since=visible?now:-1;
        int strength=0;
        while(stage<MILESTONES.length&&elapsed>=MILESTONES[stage])strength=WEIGHTS[stage++];
        return strength;
    }
    long nextDelay(){
        return since<0||stage==MILESTONES.length?-1:MILESTONES[stage]-elapsed;
    }
}
