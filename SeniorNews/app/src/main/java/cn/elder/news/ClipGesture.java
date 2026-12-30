package cn.elder.news;

/** Only a deliberate, predominantly vertical stroke can change playback. */
final class ClipGesture {
    enum Action { NONE, TAP, PREVIOUS, NEXT }
    private float x,y,slop,threshold,maxX,maxY;
    private boolean tracking;

    void start(float x,float y,float slop,float density,float height){
        tracking=true;
        this.x=x;this.y=y;this.slop=slop;
        threshold=Math.max(3*slop,Math.min(72*density,Math.max(46*density,height*.15f)));
        maxX=maxY=0;
    }
    void cancel(){tracking=false;}
    void move(float x,float y){
        if(!tracking)return;
        maxX=Math.max(maxX,Math.abs(x-this.x));
        maxY=Math.max(maxY,Math.abs(y-this.y));
    }
    Action end(float x,float y){
        if(!tracking)return Action.NONE;
        move(x,y);cancel();
        float dy=y-this.y;
        if(maxX<=slop&&maxY<=slop)return Action.TAP;
        if(Math.abs(dy)<threshold||Math.abs(dy)<maxX*1.5f)return Action.NONE;
        return dy<0?Action.NEXT:Action.PREVIOUS;
    }
}
