package cn.twoplay.arcade;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.view.View;
import java.io.IOException;
import java.io.InputStream;

/**
 * Paint for the supplied game's existing PanelExitLevel and PanelFailure.
 * Unity still owns button activation, rewards, lives, restart and exit. Keep
 * this helper independent of MotionEvent, storage and the economy.
 */
final class SandEnd {
    private static final int FAILURE=7, EXIT=12;
    private final View host;
    private final Rect src=new Rect();
    private final RectF dst=new RectF();
    private final Paint art=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    // Adjacent slices have a shared, axis-aligned edge. Anti-aliasing each
    // rectangle separately leaves a translucent line at fractional scales.
    private final Paint slice=new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private final RadialGradient dusk=new RadialGradient(0,-95,675,
            0xff463a49,0xff151625,Shader.TileMode.CLAMP);
    private Bitmap board,box,close,coin,pile,amber,green,cry,over,home,lock,track,fill;
    private int panel,progress=-1,reward=-1,until=-1;
    private String percent,amount,loss,remaining;
    private long since;
    private boolean missing,cleared,framePending;
    private final Runnable animate=this::nextFrame;

    SandEnd(View host){
        this.host=host;
        ink.setTextAlign(Paint.Align.CENTER);
        ink.setTypeface(Typeface.DEFAULT_BOLD);
        ink.setFakeBoldText(true);
        ink.setStrokeJoin(Paint.Join.ROUND);
    }

    private Bitmap load(String name)throws IOException{
        try(InputStream s=host.getContext().getAssets().open("sand_story/sand_end_"+name+".png")){
            Bitmap b=BitmapFactory.decodeStream(s);
            if(b==null)throw new IOException();
            b.setDensity(Bitmap.DENSITY_NONE);
            return b;
        }
    }

    /** Missing artwork leaves the whole original Unity panel usable. */
    boolean warm(){
        if(green!=null)return true;
        if(missing)return false;
        try{
            board=load("bg");box=load("box");close=load("cross");
            coin=load("coins");pile=load("pile");amber=load("orange");cry=load("cry");
            over=load("over");home=load("home");lock=load("padlock");
            track=load("bar");fill=load("fill");green=load("green");
            return true;
        }catch(IOException|RuntimeException|OutOfMemoryError failed){
            missing=true;
            release();
            return false;
        }
    }

    void release(){
        hide();
        // A display list may still contain the last submitted frame.
        board=box=close=coin=pile=amber=green=cry=over=home=lock=track=fill=null;
    }

    /** Use -1 when the engine cannot supply a value. Never simulate payouts. */
    void show(int id,int progress,int reward,int untilUnlock,boolean clear){
        if(id!=EXIT&&id!=FAILURE){hide();return;}
        if(!warm())return;
        if(progress<0||progress>100)progress=-1;
        if(reward<=0)reward=-1;
        if(untilUnlock<=0)untilUnlock=-1;
        if(cleared==clear&&panel==id&&this.progress==progress&&this.reward==reward&&until==untilUnlock)return;
        if(panel!=id)since=SystemClock.uptimeMillis();
        panel=id;cleared=clear;
        this.progress=progress;this.reward=reward;until=untilUnlock;
        percent=progress<0?null:progress+"%";
        amount=reward<0?null:Integer.toString(reward);
        loss=amount==null?null:"-"+amount;
        remaining=until<0?null:"玩法还剩"+until+"关";
        host.invalidate();
    }

    boolean visible(){return panel!=0;}
    void hide(){
        if(panel==0)return;
        if(framePending){host.removeCallbacks(animate);framePending=false;}
        panel=0;
        host.invalidate();
    }
    private void nextFrame(){
        framePending=false;
        if(panel==FAILURE&&host.isShown())host.invalidate();
    }

    private void image(Canvas c,Bitmap b,float x,float y,float w,float h){
        dst.set(x-w/2,y-h/2,x+w/2,y+h/2);
        c.drawBitmap(b,null,dst,art);
    }

    /** Stretch the central strips only, preserving Unity's bevels and corners. */
    private void panel(Canvas c,Bitmap b,float x,float y,float w,float h,int edge,int top,int bottom){
        float dx=x-w/2,dy=y-h/2;
        for(int j=0;j<3;j++){
            int sy=j==0?0:j==1?top:b.getHeight()-bottom;
            int hh=j==0?top:j==1?b.getHeight()-bottom-top:bottom;
            float dh=j==1?h-top-bottom:hh;
            float left=dx;
            for(int i=0;i<3;i++){
                int sx=i==0?0:i==1?edge:b.getWidth()-edge;
                int ww=i==1?b.getWidth()-2*edge:edge;
                float dw=i==1?w-2*edge:edge;
                src.set(sx,sy,sx+ww,sy+hh);
                dst.set(left,dy,left+dw,dy+dh);
                c.drawBitmap(b,src,dst,slice);
                left+=dw;
            }
            dy+=dh;
        }
    }

    private void text(Canvas c,String s,float x,float y,float size,int fg,int outline,float width){
        ink.setTextSize(size);
        float base=y-(ink.ascent()+ink.descent())*.5f;
        if(width>0){
            ink.setColor(outline);ink.setStyle(Paint.Style.STROKE);ink.setStrokeWidth(width);
            c.drawText(s,x,base+1.8f,ink);
            ink.setStyle(Paint.Style.FILL);
        }
        ink.setColor(fg);
        c.drawText(s,x,base,ink);
    }

    private void button(Canvas c,String s,float x,float y,float w,float h,float sz,boolean primary){
        Bitmap b=primary?green:amber;
        // Keep the border round even on the shorter Android buttons.
        int save=c.save();
        c.translate(x,y);
        c.scale(h/160f,h/160f);
        panel(c,b,0,0,w*160/h,160,80,65,65);
        c.restoreToCount(save);
        text(c,s,x,y-3,sz,0xffffffff,primary?0xff358e00:0xffca6306,5);
    }

    private void warning(Canvas c){
        if(percent!=null||amount!=null){
            ink.setColor(0xff1464ad);
            c.drawRoundRect(-173,-495,173,-417,40,40,ink);
            ink.setColor(0xff0e92ee);
            c.drawRoundRect(-170,-493,170,-422,37,37,ink);
            if(percent!=null){
                text(c,"关卡进度",amount!=null?-66:-41,-460,31,0xffffffff,0xff0065b5,3);
                text(c,percent,amount!=null?48:77,-459,31,0xffffee3f,0xff0065b5,3);
            }else text(c,"通关奖励",-36,-460,32,0xffffffff,0xff0065b5,3);
            if(amount!=null){
                image(c,pile,123,-472,89,72);
                text(c,amount,122,-440,29,0xffffffff,0xff9a4004,5);
            }
        }
        panel(c,board,0,-40,640,706,114,145,80);
        text(c,"退出关卡",0,-334,47,0xffffffff,0xffd27600,6);
        image(c,close,262,-324,72,72);
        panel(c,box,0,-59,548,326,30,27,27);
        text(c,"退出会中断连胜！",0,-170,39,0xff783b21,0,0);
        if(amount!=null){
            text(c,"你将失去",0,-98,32,0xff965334,0,0);
            image(c,coin,-54,1,93,96);
            text(c,loss,53,0,46,0xfff55c18,0xfff4d980,4);
        }else{
            text(c,"你将放弃本关奖励",0,-69,34,0xff965334,0,0);
            image(c,coin,0,16,94,97);
        }
        button(c,"认输",-150,199,244,102,38,false);
        button(c,"继续游戏",121,199,292,102,38,true);
    }

    private void failure(Canvas c){
        image(c,home,-270,-429,67,67);
        image(c,over,4,-437,470,138);
        int saved=c.save();
        float t=(SystemClock.uptimeMillis()-since)%2000L/2000f;
        c.rotate(-2.35f+2.35f*(float)Math.cos(t*6.283185f),0,101);
        image(c,cry,13,-91,325,387);
        c.restoreToCount(saved);
        if(remaining!=null){
            text(c,"距离开启",-133,122,31,0xff99ff49,0xff19320b,5);
            image(c,lock,-40,120,41,47);
            text(c,remaining,94,122,31,0xff99ff49,0xff19320b,5);
        }
        if(percent!=null){
            image(c,track,0,173,396,42);
            if(progress>0){
                int clipped=c.save();
                c.clipRect(-192,157,-192+384*progress/100f,189);
                image(c,fill,0,173,384,32);
                c.restoreToCount(clipped);
            }
            text(c,percent,0,172,26,0xffffffff,0xff47698b,4);
        }
        ink.setColor(0xfffef9df);
        c.drawRoundRect(-166,197,166,239,20,20,ink);
        text(c,"再试一次，这次一定可以",0,218,25,0xff87401e,0,0);
        button(c,"重新开始",0,290,440,109,42,true);
        button(c,"返回主页",0,406,440,92,33,false);
        // SandMenu paints once to the screen and again for a spectator.
        // Share the existing 25 fps cadence and never queue a second timer.
        if(!framePending)framePending=host.postDelayed(animate,40L);
    }

    void draw(Canvas c){
        if(!visible()||green==null)return;
        int w=host.getWidth(),h=host.getHeight();
        if(w<=0||h<=0)return;
        int save=c.save();
        float k=Math.min(w/750f,h/1334f);
        c.translate(w*.5f,h*.5f);
        c.scale(k,k);
        if(!cleared)ink.setShader(dusk);
        ink.setColor(cleared?0x9c100e21:0xffffffff);
        c.drawRect(-w/(2*k),-h/(2*k),w/(2*k),h/(2*k),ink);
        ink.setShader(null);
        if(panel==EXIT)warning(c);else failure(c);
        c.restoreToCount(save);
    }
}
