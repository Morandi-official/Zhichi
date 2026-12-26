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
        void travel(int level,int cleared,int serial);
        void press(float x,float y);
        void social(int n);
        void rank(boolean close);
        void layer(Bitmap b);
    }
    private final Actions actions;
    private final SandAlbum album;
    private final SandPassport passport;
    boolean inAlbum(){return page==2;}
    void passes(int total,int used){passport.available(total,used);}
    void passResult(boolean spent){
        if(passport.finish(spent)&&active&&inAlbum())returnToBeach();
    }
    private void returnToBeach(){
        float k=Math.min(getWidth()/750f,getHeight()/1334f);
        if(k>0)actions.press(.5f,1-82*k/getHeight());
    }
    private final SandBeach beach;
    private final SandBoard board;
    private final SandStory story;
    private final SandEnd ending;
    private final SandSettings settings;
    private final SandPrize prize;
    final SandOffer offer;
    private boolean boardPaused,propSheet;
    // A modal over a level is still part of that level. Only an actual
    // scene change replaces the animal frame and its last live counters.
    private boolean gameSettings(){return page==0&&(mask&24)==24;}
    void offerChanged(){
        if(offer.blocking()){
            tabDown=launchDown=false;pendingAlbumUntil=0;
            prize.cancel();passport.cancel();
        }
        present();
    }
    private boolean card;
    private boolean boardVisible,launchDown;
    private long transition=-1,leaveAt=-1;
    private int launchPage,modal;
    private boolean goingHome;
    private long exitTime(){
        // The safety limit is presentation only. Never alter the engine's
        // startup deadline, activate a scene, or fabricate a ready event.
        if(leaveAt>=0)return leaveAt;
        return transition+((page==1||modal==6||modal==7)?1390:6500);
    }
    private int page, mask, progress;
    private boolean active, stream, tabDown, heldBoard;
    // A dismissing Unity modal can hide the Android layer for the
    // entire next tap. Keep only an intent, never swallow a board touch.
    private long pendingAlbumUntil;
    private long lastMirror;
    private final Bitmap[] layers=new Bitmap[2];
    private int write;
    private boolean pending;
    private final Runnable update=()->{pending=false;invalidate();};
    SandMenu(Context context,Actions actions){
        super(context);
        this.actions=actions;
        board=new SandBoard(this);
        story=new SandStory(this);
        ending=new SandEnd(this);
        settings=new SandSettings(this,actions);
        offer=new SandOffer(this,settings);
        prize=new SandPrize(this,settings,actions);
        setClickable(false);
        setFocusable(false);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        album=new SandAlbum(this,actions::chapter);
        passport=new SandPassport(this,actions,settings);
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
        if(page!=next&&(!album.previewing()||next==0&&bits!=0))actions.layer(null);
        if(next!=0||bits!=0){
            if(next==1&&goingHome&&transition>=0){
                if(leaveAt<0)leaveAt=Math.max(transition+720,SystemClock.uptimeMillis());
            }else if(next!=1||page!=1)transition=-1;
            modal=0;
            if(next!=0||(bits&24)!=24)clearBoard();
            ending.hide();
        }
        if(next!=2)passport.hide();
        page=next;mask=bits;
        card=page==0 && (mask>=16 || mask>=1&&mask<=11) && settings.warm();
        if(card && mask>=16)settings.show(mask);else settings.hide();
        prize.show(card&&mask<=11?mask:0);
        if(page==0&&mask!=0){tabDown=false;pendingAlbumUntil=0;}
        if(next>0){
            progress=cleared;
            if(next!=2){
                if(SystemClock.uptimeMillis()<pendingAlbumUntil)album.confirm(progress);
                else if(tabDown)album.preview(progress);
            }
            pendingAlbumUntil=0;
        }
        if(page==2)album.show(cleared);
        else{
            // The engine may report the old tab, then no tab, during the
            // transition. Do not expose its flat grid between those frames.
            if(!album.previewing()||page==0&&mask!=0)album.hide();
            if(page==1||page==3)album.warm(progress);
        }
        if(page==1){beach.show(bits);postDelayed(prime,240);}
        else{beach.hide();removeCallbacks(prime);}
        present();
    }
    private final Runnable prime=this::primeAssets;
    private void primeAssets(){
        if(active&&page==1){story.warm();settings.warm();}
    }
    private void clearBoard(){
        boardVisible=boardPaused=propSheet=false;
        board.clear();
    }
    boolean hud(int level,int percent,int score,int combo,int flags,int fine,
                int popup,int reward,int until,boolean cleared){
        boolean stage=(flags&8)!=0;
        flags&=7;
        if(heldBoard)return level>0&&board.showing(level)&&popup==modal;
        // Settings also owns a MENU message. Do not let its HUD reset
        // packet or a delayed board sample erase or move the paused layer.
        if(gameSettings()&&active&&popup==0&&level>0){
            // A newly attached surface can first see an already paused
            // session. Only seed a missing layer from its paused sample.
            if(!boardVisible&&(flags&6)!=0){
                boardVisible=board.update(level,percent,score,combo,flags,fine);
                present();
            }
            return board.showing(level);
        }
        if(page!=0||mask!=0)return false;
        boolean live=level>0&&active;
        // A missing settlement sprite must not invalidate a valid board.
        // SandEnd can paint all three cards even without its bitmap atlas.
        boolean over=live&&(popup==6||popup==7||popup==12);
        modal=over?popup:0;
        if(over&&popup==7){
            boolean known=reward>=0x40000000;
            ending.resources(known?reward&0xffffff:-1,known?(reward>>>24)&63:-1);
            reward=-1;
        }
        if(over)ending.show(popup,percent,reward,until,cleared,level);else ending.hide();
        // Repaint immediately with the last reported values, including
        // the winning score. 'cleared' only means Unity has finished hiding
        // its old popup. It must never control the level artwork beneath it.
        if(live){
            // The running-stage handshake never carries a modal bit.
            // A confirmed Unity tool card must occlude the score, combo
            // and wooden slot badge on the host and the spectator layer.
            propSheet=stage&&(flags&4)!=0&&popup==0;
            boardPaused=(flags&6)!=0||popup!=0;
            boardVisible=board.update(level,percent,score,combo,flags,fine);
        }else clearBoard();
        if(stage&&live&&popup==0&&(flags&6)==0){
            // Loading the art is the ACK, not permission to draw over
            // the native labels still on screen. Keep the transition.
            boolean loaded=boardVisible;
            boardVisible=false;
            present();
            return loaded;
        }
        if(transition>=0&&live){
            if(over&&(popup==6||popup==7)&&launchPage==popup)return true;
            if(over||(flags&6)!=0)transition=-1;
            else if(leaveAt<0)leaveAt=Math.max(transition+495,SystemClock.uptimeMillis());
        }
        present();
        return popup==0?boardVisible:over;
    }
    private boolean homeHit(MotionEvent e){
        if(page!=0||(modal!=6&&modal!=7))return false;
        float w=getWidth(),h=getHeight(),k=Math.min(w/750f,h/1334f);
        if(k<=0)return false;
        float x=(e.getX()-w*.5f)/k,y=(e.getY()-h*.5f)/k;
        return modal==7
            ? Math.abs(x+270)<34&&Math.abs(y+429)<34||Math.abs(x)<190&&Math.abs(y-406)<46
            : Math.abs(x+268)<30&&Math.abs(y+442)<30;
    }
    private boolean startHit(MotionEvent e){
        float w=getWidth(),h=getHeight(),k=Math.min(w/750f,h/1334f);
        // mask is the five native shortcut sprites on the beach. The
        // mask is non-zero exactly when all the original art loaded.
        if(album.previewing()||k<=0)return false;
        float x=Math.abs((e.getX()-w*.5f)/k),y=(e.getY()-h*.5f)/k;
        return page==1&&x<179&&Math.abs(y-273)<85
            ||page==0&&modal==6&&x<140&&Math.abs(y-405)<49
            ||page==0&&modal==7&&x<190&&Math.abs(y-290)<49||homeHit(e);
    }
    private void animatedLaunch(){
        if(!story.warm())return;
        launchPage=modal==6||modal==7?modal:1;
        transition=SystemClock.uptimeMillis();leaveAt=-1;
        present();
    }
    private boolean hasBoardLayer(){return offer.visible()||card||boardVisible||ending.visible()||transition>=0;}
    void display(boolean on,boolean cast){display(on,cast,false);}
    void display(boolean on,boolean cast,boolean held){
        heldBoard=held&&!on&&boardVisible&&page==0;
        active=on;
        if(!on)prize.cancel();
        if(!on){passport.cancel();transition=-1;launchDown=false;tabDown=false;pendingAlbumUntil=0;if(album.previewing())album.hide();}
        if(stream!=cast){stream=cast;lastMirror=0;}
        present();
    }
    private void present(){
        board.freeze(boardVisible&&(!active||boardPaused||gameSettings()||offer.blocking()));
        boolean on=active&&(page>0||album.previewing()||hasBoardLayer());
        if(!on||!stream){
            actions.layer(null);layers[0]=layers[1]=null;
            removeCallbacks(update);pending=false;
        }
        setVisibility(on||heldBoard&&boardVisible?VISIBLE:INVISIBLE);
        invalidate();
    }
    void close(){
        offer.cancel();tabDown=false;album.hide();scene(0,0,0);display(false,false);
        removeCallbacks(prime);board.release();story.release();ending.release();settings.release();
    }
    boolean back(){
        if(!active)return false;
        if(offer.back())return true;
        if(card)return mask>=16?settings.back():prize.back();
        if(page==0&&mask==1){actions.rank(true);return true;}
        return page==2&&(passport.back()||album.back());
    }
    private boolean onAlbum(MotionEvent e){
        float w=getWidth(),h=getHeight(),k=Math.min(w/750f,h/1334f);
        return e.getY()>h-165f*k&&e.getY()<h&&e.getX()>=0&&e.getX()<w/3f;
    }
    // Observe the real Unity tab press without taking ownership of it.
    void observeUp(MotionEvent event){
        if(launchDown){
            launchDown=false;
            if(event.getActionMasked()==MotionEvent.ACTION_UP&&startHit(event)
                    &&goingHome==homeHit(event))animatedLaunch();
        }
        if(!tabDown)return;
        tabDown=false;
        if(event.getActionMasked()==MotionEvent.ACTION_UP&&onAlbum(event)){
            if(page==2)album.back();
            else if(page>0||album.previewing())album.confirm(progress);
            else pendingAlbumUntil=SystemClock.uptimeMillis()+2400;
        }else if(album.previewing())album.hide();
    }
    boolean touch(MotionEvent event){
        if(!active||getWidth()<=0||getHeight()<=0)return false;
        if(offer.touch(event))return true;
        // Keep the reward sheet's whole-screen listener and any unrelated
        // Unity gestures intact. Never dispatch both a raw and a mapped tap.
        if(card)return mask>=16?settings.touch(event):prize.touch(event);
        if(page==2&&album.chapter()==0&&passport.touch(event,progress))return true;
        if(event.getActionMasked()==MotionEvent.ACTION_DOWN){
            pendingAlbumUntil=0;
            // A real touch on the new board can always dismiss a trailing
            // animation. It remains a regular, undelayed Unity gesture.
            if(transition>=0){transition=-1;present();}
            launchDown=startHit(event);
            goingHome=launchDown&&homeHit(event);
            tabDown=onAlbum(event);
            if(tabDown){
                if(page==1||page==3)album.preview(progress);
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
    boolean enteringAlbum(){
        return active&&(page==1||page==3)&&album.previewing();
    }
    void albumReleased(){
        // Budget Unity's load from the actual release, excluding time spent
        // submitting the first frame on Android's render thread.
        if(enteringAlbum())album.confirm(progress);
    }
    private void paintMenu(Canvas c){
        // Draw the exact same layers in this order on the host and mirror.
        // Unity dims the whole Surface behind native Settings and prompts.
        // Only tint our sprites in those cases. SandEnd draws its own scrim.
        if(boardVisible){
            boolean sheet=gameSettings();
            board.draw(c,sheet||boardPaused&&!ending.visible(),sheet&&!card,propSheet&&!sheet);
        }
        if(card){
            if(mask>=16)settings.draw(c);else prize.draw(c);
        }else if(page==2||album.previewing()){
            if(!passport.open())album.draw(c);
            if(page==2&&album.chapter()==0)passport.draw(c,progress);
        }
        else if(page==1)beach.draw(c);
        else{
            if(ending.visible())ending.draw(c,active);
        }
        if(transition>=0){
            long now=SystemClock.uptimeMillis();
            long exit=exitTime();
            story.drawTransition(c,now-transition,Math.max(0,(now-exit)/367f));
        }
        offer.draw(c);
    }
    @Override protected void onDraw(Canvas c){
        if(getWidth()==0||getHeight()==0)return;
        if(!active){
            if(heldBoard&&boardVisible)paintMenu(c);
            return;
        }
        if(transition>=0){
            long exit=exitTime();
            if(SystemClock.uptimeMillis()>=exit+367){transition=-1;present();}
            else postInvalidateOnAnimation();
        }
        paintMenu(c);
        // Spectators receive the isolated in-game artwork only, composited
        // onto their existing game stream. No extra stream in solo sessions.
        if(!stream)return;
        if((page==3||page==0)&&!hasBoardLayer()&&!album.previewing()){actions.layer(null);return;}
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
