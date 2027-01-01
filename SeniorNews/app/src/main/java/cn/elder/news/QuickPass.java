package cn.elder.news;

/** One weak signal per intentional flick, never one per row passed during a fling. */
final class QuickPass {
    private Object top,candidate;
    private long visibleSince,start;
    private int position;
    void visible(Object row,long now){
        if(top!=row){top=row;visibleSince=now;}
    }
    void down(int index,long now){
        long dwell=now-visibleSince;
        position=index;
        start=now;
        candidate=dwell>=250&&dwell<=2200?top:null;
    }
    void cancel(){candidate=null;}
    int position(){return position;}
    Object finish(Object rowAtStartIndex,int firstVisible,long now,float upDp,float acrossDp){
        Object result=candidate;
        cancel();
        long duration=now-start;
        if(result==null||rowAtStartIndex!=result||firstVisible<=position||duration<40||duration>480
                ||upDp<96||upDp<Math.abs(acrossDp)*1.5f||upDp<duration*.5f)return null;
        return result;
    }
}
