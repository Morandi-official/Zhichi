package cn.twoplay.arcade;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;

/** A game-only layer. No history, saves, reimplementation of game logic or
 * synthetic progress. Unity reports which of its panels is actually active.
 * Never sample the application Window or anything above the game. */
final class SandMenu extends View {
    interface Actions {
        void chapter(int n);
        void press(float x,float y);
        void social(int n);
        void rank(boolean close);
        void layer(Bitmap b);
    }
    private final Actions actions;
    private final SandAlbum album;
    private final SandBeach beach;
    private int page, mask, progress;
    private boolean active, stream, tabDown;
    // A modal removes the Android overlay. Unity can close it one or more
    // frames before the GL callback announces the underlying home again.
    private boolean gearOpen,closingHome;
    private long resumeTabsUntil;
    private long lastMirror;
    private final Bitmap[] layers=new Bitmap[2];
    private int write;
    private boolean pending;
    private final Runnable update=()->{pending=false;invalidate();};
    SandMenu(Context context,Actions actions){
        super(context);
        this.actions=actions;
        setClickable(false);
        setFocusable(false);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        album=new SandAlbum(this,actions::chapter);
        beach=new SandBeach(this,i->{
            if(i<=2)actions.social(i);
            else if(i==3)actions.rank(false);
            else {
                float w=getWidth(),h=getHeight(),k=Math.min(w/750f,h/1334f);
                if(k>0)actions.press(.5f+(SandBeach.x(i)-.5f)*750f*k/w,
                                     .5f+(SandBeach.y(i)-.5f)*1334f*k/h);
            }
        });
        setVisibility(INVISIBLE);
    }
    void scene(int next,int cleared,int bits){
        if(page!=next&&!album.previewing())actions.layer(null);
        page=next;mask=bits;
        if(page==0&&mask!=0)tabDown=false;
        if(next>0){
            progress=cleared;
            resumeTabsUntil=0;
            if(next!=1)gearOpen=false;
        }
        if(page==2)album.show(cleared);
        else{
            // The engine may report the old tab, then no tab, during the
            // transition. Do not expose its flat grid between those frames.
            if(!album.previewing()||page==0&&mask!=0)album.hide();
            if(page==1||page==3)album.warm(progress);
        }
        if(page==1)beach.show(bits);else beach.hide();
        present();
    }
    void display(boolean on,boolean cast){
        active=on;
        if(!on){tabDown=gearOpen=closingHome=false;resumeTabsUntil=0;if(album.previewing())album.hide();}
        if(stream!=cast){stream=cast;lastMirror=0;}
        present();
    }
    private void present(){
        boolean on=active&&(page>0||album.previewing());
        if(!on||!stream){
            actions.layer(null);layers[0]=layers[1]=null;
            removeCallbacks(update);pending=false;
        }
        setVisibility(on?VISIBLE:INVISIBLE);
        invalidate();
    }
    void close(){
        tabDown=false;album.hide();scene(0,0,0);display(false,false);
    }
    boolean back(){
        if(!active)return false;
        if(page==0&&mask==1){resumeTabsUntil=SystemClock.uptimeMillis()+15000;actions.rank(true);return true;}
        return page==2&&album.back();
    }
    private boolean onAlbum(MotionEvent e){
        float w=getWidth(),h=getHeight(),k=Math.min(w/750f,h/1334f);
        return e.getY()>h-165f*k&&e.getY()<h&&e.getX()>=0&&e.getX()<w/3f;
    }
    // Observe the real Unity tab press without taking ownership of it.
    void observeUp(MotionEvent event){
        if(closingHome){
            closingHome=false;
            if(event.getActionMasked()==MotionEvent.ACTION_UP&&closeButton(event)){
                gearOpen=false;
                resumeTabsUntil=SystemClock.uptimeMillis()+15000;
            }
        }
        if(!tabDown)return;
        tabDown=false;
        if(event.getActionMasked()==MotionEvent.ACTION_UP&&onAlbum(event)){
            if(page==2)album.back();else album.confirm(progress);
        }else if(album.previewing())album.hide();
    }
    private boolean closeButton(MotionEvent event){
        float k=Math.min(getWidth()/750f,getHeight()/1334f);
        return Math.abs(event.getX()-getWidth()*.5f-267*k)<67*k&&
               Math.abs(event.getY()-getHeight()*.5f+450*k)<72*k;
    }
    boolean touch(MotionEvent event){
        if(!active||getWidth()<=0||getHeight()<=0)return false;
        if(event.getActionMasked()==MotionEvent.ACTION_DOWN){
            tabDown=false;
            float k=Math.min(getWidth()/750f,getHeight()/1334f);
            if(page==1||page==0&&SystemClock.uptimeMillis()<resumeTabsUntil){
                gearOpen=Math.abs(event.getX()-getWidth()*.5f+313*k)<63*k&&event.getY()<134*k;
            }
            closingHome=(gearOpen||page==0&&mask==1)&&closeButton(event);
            // Only a verified home modal close may bridge an invisible page.
            // Never treat the same bottom-left coordinates on a board as tabs.
            boolean returning=SystemClock.uptimeMillis()<resumeTabsUntil;
            resumeTabsUntil=0;
            if(onAlbum(event)){
                tabDown=page>0||returning;
                if(page==1||page==3||returning&&page==0){
                    album.preview(progress);
                    present();
                }
                return false;
            }
            if(getVisibility()!=VISIBLE)return false;
            if(album.previewing()){
                if(event.getY()<getHeight()-177f*Math.min(getWidth()/750f,getHeight()/1334f)){
                    album.touch(event);
                    return true;
                }
                album.hide();
                return false;
            }
        }
        if(page==2||album.previewing())return album.touch(event);
        if(page==1)return beach.touch(event);
        return false;
    }
    private void paintMenu(Canvas c){
        if(page==2||album.previewing())album.draw(c);
        else if(page==1)beach.draw(c);
    }
    @Override protected void onDraw(Canvas c){
        if(!active||getWidth()==0||getHeight()==0)return;
        paintMenu(c);
        // Spectators receive the isolated in-game artwork only, composited
        // onto their existing game stream. No extra stream in solo sessions.
        if(!stream)return;
        if((page==3||page==0)&&!album.previewing()){actions.layer(null);return;}
        long now=SystemClock.uptimeMillis(),wait=40-(now-lastMirror);
        if(wait>0){if(!pending){pending=true;postDelayed(update,wait);}return;}
        lastMirror=now;
        int w=Math.min(540,getWidth()),h=Math.min(1200,Math.round((float)getHeight()*w/getWidth()));
        if(w<1||h<1)return;
        try{
            write^=1;
            Bitmap b=layers[write];
            if(b==null||b.getWidth()!=w||b.getHeight()!=h)
                layers[write]=b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            b.eraseColor(0);
            Canvas result=new Canvas(b);
            result.scale((float)w/getWidth(),(float)h/getHeight());
            paintMenu(result);actions.layer(b);
        }catch(OutOfMemoryError noPreview){actions.layer(null);stream=false;}
    }
}
