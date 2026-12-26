package cn.twoplay.arcade;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.util.JsonReader;
import android.view.View;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * Paint for the supplied game's existing victory, exit and failure panels.
 * Unity still owns button activation, rewards, lives, restart and exit. Keep
 * this helper independent of MotionEvent, storage and the economy.
 */
final class SandEnd {
    private static final int VICTORY=6, FAILURE=7, EXIT=12;
    private final View host;
    private final Rect src=new Rect();
    private final RectF dst=new RectF();
    private final Paint art=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    // Adjacent slices have a shared, axis-aligned edge. Anti-aliasing each
    // rectangle separately leaves a translucent line at fractional scales.
    private final Paint slice=new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private final Paint pixels=new Paint(0);
    private final Path glint=new Path();
    // Match the dark settlement label to the chestnut chip on our light
    // panel. The glyphs stay white. The black backing belongs to a separate
    // rewards layout and must not peek out from behind the white tray.
    private final ColorMatrixColorFilter chestnut=new ColorMatrixColorFilter(new float[]{
        .58f,0,0,0,108, 0,.82f,0,0,48, 0,0,.94f,0,17, 0,0,0,1,0
    });
    private Bitmap won,work;
    private int level;
    private volatile int request;
    private String heading,caption;
    private Bitmap board,box,close,coin,pile,amber,green,cry,over,home,lock,track,fill;
    private Bitmap speech,stars,ribbon,hearts,coins;
    private int gold=-1,stamina=-1;
    private String balance,lives;
    private int panel,progress=-1,reward=-1,until=-1;
    private String percent,amount,remaining,forfeit;
    private long since,clearedAt;
    private boolean missing,cleared,framePending;
    private final Runnable animate=this::nextFrame;

    SandEnd(View host){
        this.host=host;
        ink.setTextAlign(Paint.Align.CENTER);
        ink.setTypeface(Typeface.DEFAULT_BOLD);
        ink.setFakeBoldText(true);
        ink.setStrokeJoin(Paint.Join.ROUND);
        glint.moveTo(0,-1);
        glint.quadTo(.09f,-.15f,.76f,0);
        glint.quadTo(.09f,.15f,0,1);
        glint.quadTo(-.09f,.15f,-.76f,0);
        glint.quadTo(-.09f,-.15f,0,-1);
        glint.close();
    }

    private Bitmap load(String name)throws IOException{
        return bitmap("sand_end_"+name);
    }

    private Bitmap optional(String name){
        try{return bitmap(name);}
        catch(IOException|RuntimeException|OutOfMemoryError absent){return null;}
    }

    private Bitmap bitmap(String name)throws IOException{
        try(InputStream s=host.getContext().getAssets().open("sand_story/"+name+".png")){
            Bitmap b=BitmapFactory.decodeStream(s);
            if(b==null)throw new IOException();
            b.setDensity(Bitmap.DENSITY_NONE);
            return b;
        }
    }

    /** If memory is tight, keep the same controls with bitmap-free paint. */
    private void warm(){
        if(green!=null||missing)return;
        try{
            board=load("bg");box=load("box");close=load("cross");
            coin=load("coins");pile=load("pile");amber=load("orange");cry=load("cry");
            over=load("over");home=load("home");lock=load("padlock");
            won=load("won");track=load("bar");fill=load("fill");green=load("green");
            speech=optional("tanc");stars=optional("piaofen");ribbon=optional("settlement_bgjl");
            hearts=optional("tli");coins=optional("jbi-001");
        }catch(IOException|RuntimeException|OutOfMemoryError failed){
            missing=true;
            release();
        }
    }

    void release(){
        hide();
        // A display list may still contain the last submitted frame.
        won=board=box=close=coin=pile=amber=green=cry=over=home=lock=track=fill=null;
        speech=stars=ribbon=hearts=coins=null;
    }

    // A snapshot from the failed run, never a guess from the prize amount.
    void resources(int gold,int stamina){
        if(this.gold==gold&&this.stamina==stamina)return;
        this.gold=gold;
        this.stamina=stamina;
        balance=gold<0?null:Integer.toString(gold);
        lives=stamina<0?null:stamina==63?"∞":Integer.toString(stamina);
        if(panel==FAILURE)host.invalidate();
    }

    /** Use -1 when the engine cannot supply a value. Never simulate payouts. */
    void show(int id,int progress,int reward,int untilUnlock,boolean clear,int level){
        if(id!=VICTORY&&id!=EXIT&&id!=FAILURE){hide();return;}
        warm();
        if(progress<0||progress>100)progress=-1;
        if(reward<=0)reward=-1;
        if(untilUnlock<=0)untilUnlock=-1;
        if(id!=VICTORY||level<1||level>2500)level=0;
        if(this.level==level&&cleared==clear&&panel==id&&this.progress==progress&&this.reward==reward&&until==untilUnlock)return;
        if(panel!=id)since=SystemClock.uptimeMillis();
        if(clear&&(panel!=id||!cleared))clearedAt=panel==id?SystemClock.uptimeMillis():0;
        panel=id;cleared=clear;
        this.progress=progress;this.reward=reward;until=untilUnlock;
        percent=progress<0?null:progress+"%";
        amount=reward<0?null:(id==VICTORY?"+":"")+reward;
        if(this.level!=level){
            this.level=level;
            ++request;
            work=null;caption=null;
            if(level>0&&!missing)fetch(level,request);
        }
        heading=level>0?"第 "+level+" 关":"沙画完成";
        forfeit=amount==null?null:amount+" 金币";
        remaining=until<0?null:"玩法还剩"+until+"关";
        host.invalidate();
    }

    boolean visible(){return panel!=0;}
    void hide(){
        if(panel==0)return;
        if(framePending){host.removeCallbacks(animate);framePending=false;}
        panel=level=0;++request;work=null;caption=null;
        host.invalidate();
    }
    private void nextFrame(){
        framePending=false;
        if((panel==FAILURE||panel==VICTORY)&&host.isShown())host.invalidate();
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
        if(b==null){
            ink.setColor(0xfffff5de);
            c.drawRoundRect(x-w/2,y-h/2,x+w/2,y+h/2,38,38,ink);
            ink.setColor(primary?0xff64cb19:0xffff9f11);
            c.drawRoundRect(x-w/2+5,y-h/2+5,x+w/2-5,y+h/2-5,34,34,ink);
        }else{
            // Keep the border round even on the shorter Android buttons.
            int save=c.save();
            c.translate(x,y);
            c.scale(h/160f,h/160f);
            panel(c,b,0,0,w*160/h,160,80,65,65);
            c.restoreToCount(save);
        }
        text(c,s,x,y-3,sz,0xffffffff,primary?0xff358e00:0xffca6306,5);
    }

    // Decode just the completed picture. Use the same palette and orientation
    // as the album. Opening two phases of a single popup must not decode twice.
    private void fetch(int target,int sequence){
        final android.content.res.AssetManager assets=host.getContext().getAssets();
        Thread loader=new Thread(()->{
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
            String page="sand/levels/"+((target-1)/25)+".json";
            try(JsonReader in=new JsonReader(new InputStreamReader(assets.open(page),StandardCharsets.UTF_8))){
                int number=0;
                String name=null,map=null;
                in.beginArray();
                for(int i=0;i<(target-1)%25;i++){
                    if(sequence!=request)return;
                    in.skipValue();
                }
                in.beginObject();
                while(in.hasNext()){
                    String key=in.nextName();
                    if(key.equals("id"))number=in.nextInt();
                    else if(key.equals("name"))name=in.nextString();
                    else if(key.equals("map"))map=in.nextString();
                    else in.skipValue();
                }
                in.endObject();
                if(number!=target||map==null||sequence!=request)return;
                final Bitmap picture=Bitmap.createBitmap(SandPassport.raster(map),80,80,Bitmap.Config.ARGB_8888);
                final String title=name;
                host.post(()->{
                    if(sequence!=request||panel!=VICTORY||target!=level)return;
                    work=picture;caption=title;
                    host.invalidate();
                });
            }catch(IOException|RuntimeException|OutOfMemoryError unavailable){
                // Reward and Unity hit areas remain usable without a preview.
            }
        },"SandWinArt");
        loader.setDaemon(true);
        loader.start();
    }

    private void sparkle(Canvas c,float x,float y,float size){
        if(stars!=null){
            src.set(102,2,201,100);
            dst.set(x-size*1.45f,y-size*1.45f,x+size*1.45f,y+size*1.45f);
            c.drawBitmap(stars,src,dst,art);
            return;
        }
        int state=c.save();
        c.translate(x,y);c.scale(size,size);
        ink.setColor(0xffffb120);c.drawPath(glint,ink);
        c.scale(.59f,.69f);
        ink.setColor(0xfffffee6);c.drawPath(glint,ink);
        c.restoreToCount(state);
    }

    // The large card and all Unity targets stand still. Only decorations
    // spring in, avoiding flashes of the old card and moving tap targets.
    private float pop(int delay){
        float t=Math.max(0f,Math.min(1f,(SystemClock.uptimeMillis()-since-delay)/350f));
        return 1f-.22f*(1-t)*(1-t)*(float)Math.cos(t*8.5f);
    }

    private void victory(Canvas c){
        // Match BeachVictoryCard's real backBtn / nextBtn. No click proxy,
        // ad, multiplier or second payout is attached to this presentation.
        panel(c,board,0,0,656,1070,114,145,80);
        text(c,heading,0,-482,47,0xffffffff,0xffc56304,6);
        image(c,home,-268,-442,60,60);
        float title=pop(0);
        image(c,won,0,-347,374*title,103*title);
        ink.setColor(0xffeabe85);
        c.drawRoundRect(-184,-267,184,104,32,32,ink);
        panel(c,box,0,-86,368,368,30,27,27);
        if(work!=null){
            dst.set(-160,-246,160,74);
            c.drawBitmap(work,null,dst,pixels);
        }else image(c,pile,0,-86,186,150);
        if(caption!=null&&!caption.isEmpty()){
            ink.setTextSize(34);
            float size=Math.min(34f,34f*496/Math.max(1,ink.measureText(caption)));
            text(c,caption,0,143,size,0xff88431f,0,0);
        }
        float pulse=(float)Math.sin((SystemClock.uptimeMillis()-since)*.005);
        sparkle(c,-229,-212,21+5*pulse);sparkle(c,221,-175,12-4*pulse);
        sparkle(c,-248,-154,10-4*pulse);sparkle(c,238,31,24+5*pulse);
        sparkle(c,214,76,10-4*pulse);sparkle(c,-219,54,15-5*pulse);
        if(ribbon!=null&&amount!=null){
            panel(c,box,0,257,494,95,30,27,27);
            ink.setColor(0xff854335);
            c.drawRoundRect(-106,172,106,224,26,26,ink);
            src.set(173,0,321,42);
            dst.set(-74,177,74,219);
            art.setColorFilter(chestnut);
            c.drawBitmap(ribbon,src,dst,art);
            art.setColorFilter(null);
        }else panel(c,box,0,247,490,115,30,27,27);
        if(amount!=null){
            int center=ribbon==null?246:254;
            text(c,ribbon==null?"本关奖励":"金币",-139,center,32,0xff88431f,0,0);
            float bounce=pop(135);
            image(c,pile,-1,center,92*bounce,74*bounce);
            ink.setLetterSpacing(.09f);
            text(c,amount,129,center,46,0xff175c99,0,0);
            ink.setLetterSpacing(0);
        }else{
            image(c,pile,-172,245,92,74);
            text(c,"通关奖励 100 金币",51,246,34,0xff88431f,0,0);
        }
        button(c,"下一关",0,405,280,98,39,true);
    }

    private void warning(Canvas c){
        if(percent!=null||amount!=null){
            ink.setColor(0xff8cd4ff);
            c.drawRoundRect(-199,-495,189,-421,37,37,ink);
            ink.setColor(0xff087cfa);
            c.drawRoundRect(-197,-493,187,-423,35,35,ink);
            ink.setColor(0xff134fa8);
            c.drawRoundRect(-191,-487,180,-430,29,29,ink);
            ink.setColor(0xff0e89ff);
            c.drawCircle(143,-458,51,ink);
            if(amount==null){
                image(c,coin,143,-458,66,68);
            }
            if(percent!=null){
                text(c,"关卡进度",-89,-460,31,0xffffffff,0xff162443,4);
                text(c,percent,28,-459,31,0xffffee3f,0xff162443,4);
            }else text(c,"通关奖励",-36,-460,32,0xffffffff,0xff162443,4);
            if(amount!=null){
                image(c,pile,143,-468,84,68);
                text(c,amount,143,-434,29,0xffffffff,0xff442907,5);
            }
        }
        panel(c,board,0,-40,640,706,114,145,80);
        text(c,"退出关卡",0,-334,47,0xffffffff,0xffd27600,6);
        image(c,close,262,-324,72,72);
        panel(c,box,0,-59,548,326,30,27,27);
        text(c,"退出会",-89,-172,41,0xffffffff,0xff661e16,5);
        text(c,"中断连胜！",76,-172,41,0xffff3535,0xff60131a,5);
        ink.setColor(0xff346ba6);
        c.drawRoundRect(-139,-128,139,-82,23,23,ink);
        text(c,"将放弃本关奖励",0,-106,29,0xffffffff,0,0);
        float scale=pop(50);
        image(c,coin,0,-6,110*scale,114*scale);
        if(amount!=null)text(c,amount,45,39,37,0xffffffff,0xff843906,6);
        button(c,"认输",-150,199,247,130,42,false);
        button(c,"继续游戏",121,199,292,130,42,true);
    }

    private void failure(Canvas c){
        if(balance!=null&&lives!=null&&coins!=null&&hearts!=null){
            image(c,hearts,-133,-538,194,70);
            image(c,coins,73,-538,192,72);
            text(c,lives,-192,-542,stamina==63?37:28,0xffffffff,0xffb0003a,3);
            if(stamina==5||stamina==63)
                text(c,stamina==63?"无限":"已满",-97,-541,27,0xffbd5528,0,0);
            else text(c,"体力",-97,-541,27,0xffbd5528,0,0);
            ink.setTextSize(28);
            float size=Math.min(28f,28f*107/Math.max(1,ink.measureText(balance)));
            text(c,balance,103,-541,size,0xffbd5528,0,0);
        }
        image(c,home,-270,-429,67,67);
        float title=pop(0);
        image(c,over,11,-422,462*title,136*title);
        int saved=c.save();
        float t=(SystemClock.uptimeMillis()-since)%2000L/2000f;
        float sway=(float)Math.cos(t*6.283185f);
        c.rotate(-2.2f+2.2f*sway,0,78);
        c.scale(1-.016f*sway,1+.024f*sway,0,78);
        image(c,cry,12,-128,342,407);
        c.restoreToCount(saved);
        if(remaining!=null){
            text(c,"距离开启",-133,105,31,0xff99ff49,0xff19320b,5);
            image(c,lock,-40,103,41,47);
            text(c,remaining,94,105,31,0xff99ff49,0xff19320b,5);
        }
        if(percent!=null){
            image(c,track,0,157,396,42);
            if(progress>0){
                int clipped=c.save();
                c.clipRect(-192,141,-192+384*progress/100f,173);
                image(c,fill,0,157,384,32);
                c.restoreToCount(clipped);
            }
            text(c,percent,0,156,26,0xffffffff,0xff47698b,4);
        }
        if(speech!=null){
            // Mirror the speech tail towards the restart button. Stretch
            // only the blank centre, leaving rounded edges intact.
            int state=c.save();
            c.translate(130,212);c.scale(-.76f,.76f);
            panel(c,speech,0,0,425,74,49,17,33);
            c.restoreToCount(state);
        }else{
            ink.setColor(0xfffff5dc);
            c.drawRoundRect(-28,186,288,231,22,22,ink);
        }
        text(c,"再试一次，这次一定可以",130,205,25,0xff342321,0,0);
        button(c,"重新开始",0,290,366,119,45,true);
        button(c,"返回主页",0,406,348,92,33,false);
    }

    // Only the original card footprint needs to be opaque while Unity
    // processes HUD_READY. Keep the outer level visible, then ease out this
    // backing after two confirmed engine frames. The card never changes size.
    private void backing(Canvas c){
        long elapsed=cleared?SystemClock.uptimeMillis()-clearedAt:0;
        if(cleared&&(clearedAt==0||elapsed>=96))return;
        int alpha=255-(int)(255*elapsed/96);
        ink.setColor((alpha<<24)|0x17223a);
        float x=panel==EXIT?321:327;
        float y=panel==EXIT?-40:0;
        float radius=panel==EXIT?351:panel==VICTORY?512:502;
        c.drawRoundRect(-x,y-radius,x,y+radius,30,30,ink);
        if(cleared)host.postInvalidateOnAnimation();
    }

    // The Unity buttons remain authoritative, including their positions.
    // Do not re-enter the bitmap loader, create a preview or open an OS dialog.
    private void compact(Canvas c){
        ink.setColor(0xff1484d7);
        c.drawRoundRect(-321,-250,321,277,56,56,ink);
        ink.setColor(0xfffff1d4);
        c.drawRoundRect(-312,-165,312,268,48,48,ink);
        text(c,panel==EXIT?"退出关卡":panel==VICTORY?"沙画完成":"游戏结束",0,-207,45,0xffffffff,0xff14537d,4);
        if(panel==EXIT){
            button(c,"×",262,-324,64,64,43,false);
            text(c,"退出会中断连胜！",0,-87,39,0xff783b21,0,0);
            text(c,amount==null?"将放弃本关奖励":"将放弃本关奖励 "+forfeit,0,8,32,0xff965334,0,0);
            button(c,"认输",-150,199,244,102,38,false);
            button(c,"继续游戏",121,199,292,102,38,true);
        }else if(panel==VICTORY){
            button(c,"主页",-268,-442,60,60,21,true);
            text(c,heading,0,-65,45,0xff783b21,0,0);
            text(c,amount==null?"通关奖励 100 金币":"本关奖励 "+amount+" 金币",0,60,37,0xff175c99,0,0);
            button(c,"下一关",0,405,280,98,39,true);
        }else{
            button(c,"主页",-270,-429,67,67,22,true);
            if(percent!=null)text(c,"关卡进度 "+percent,0,-65,37,0xff783b21,0,0);
            text(c,"再试一次，这次一定可以",0,60,34,0xff965334,0,0);
            button(c,"重新开始",0,290,440,109,42,true);
            button(c,"返回主页",0,406,440,92,33,false);
        }
    }

    void draw(Canvas c,boolean running){
        if(!visible())return;
        int w=host.getWidth(),h=host.getHeight();
        if(w<=0||h<=0)return;
        int save=c.save();
        float k=Math.min(w/750f,h/1334f);
        c.translate(w*.5f,h*.5f);
        c.scale(k,k);
        // Keep the board visible across the native/UI two-frame hand-off.
        ink.setColor(panel==VICTORY?0x9c100e21:0xb9080611);
        c.drawRect(-w/(2*k),-h/(2*k),w/(2*k),h/(2*k),ink);
        backing(c);
        if(missing)compact(c);
        else if(panel==EXIT)warning(c);
        else if(panel==VICTORY)victory(c);
        else failure(c);
        c.restoreToCount(save);
        // The screen and the spectator share one animation clock.
        if(running&&!missing){
            if(SystemClock.uptimeMillis()-since<510)host.postInvalidateOnAnimation();
            else if(panel!=EXIT&&!framePending)framePending=host.postDelayed(animate,40L);
        }
    }
}
