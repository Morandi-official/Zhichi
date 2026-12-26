package cn.twoplay.arcade;

import android.content.Context;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.VelocityTracker;
import android.view.View;
import android.view.ViewConfiguration;
import android.widget.OverScroller;
import java.io.IOException;
import java.io.InputStream;
import java.util.function.IntConsumer;

/** Chapter index over the native collection. The top title, account balance,
 * tab strip and the underlying artwork grid remain Unity controls. The index
 * has no save file and can only request a chapter the game has unlocked. */
final class SandAlbum {
    private static final String[] TITLES={"欢乐海滩","阳光草原","篝火晚会","假日派对","沙滩寻宝"};
    private static final int PER=500,TOTAL=PER*TITLES.length;
    // Design units from the portrait game, independent of status bars and DPI.
    private static final float W=750, HEADER=137, CLIP=220, TOP=248, ROW=239, FOOT=204;
    private static final long PREVIEW_MS=400, CONFIRM_MS=7600, HOLD_MS=96, REVEAL_MS=100;
    private static final int WHITE=0xffffffff, INK=0xff343549, GOLD=0xfffcb849;
    private final View owner;
    private final IntConsumer onChapter;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final Paint.FontMetrics fm=new Paint.FontMetrics();
    private final RectF bounds=new RectF();
    private final Path path=new Path(),glint=new Path();
    private final OverScroller scroll;
    private final float slop;
    private final Bitmap[] covers=new Bitmap[TITLES.length];
    private Bitmap lock,banner,triangle;
    private boolean requested,shown,handling,dragged;
    private VelocityTracker speed;
    private int selected,cleared=-1,pressed=-1,up=-1,pointer=-1;
    private float offset,downX,downY,startOffset;
    private long releaseAt,previewUntil,opening,shownAt;
    // A cold GPU path for the first clip, shaders and typefaces can take
    // longer than a native menu transition. Reuse the same drawing path
    // through selection, scrolling and return. Never rasterise a game frame.
    private Bitmap index,spare;
    private int cachedW,cachedH;
    private boolean interactive;
    private final Paint sampler=new Paint(Paint.FILTER_BITMAP_FLAG);
    private int waitingChapter=-1;
    private boolean committed;
    private final String[] counts=new String[TITLES.length], unlocks=new String[TITLES.length];
    private String total="",progress="",hint="";
    private long hintUntil;
    private static final Shader SEA=gradient(7,217,0xff41d1ff,0xff228af3),
        IVORY=gradient(8,216,0xffffffff,0xfffff7df),
        RIBBON=gradient(3,46,0xff24adff,0xff067dfc),
        ACTIVE=gradient(3,46,0xffff8847,0xffff473b),
        LOCKED=gradient(134,182,0xff098aff,0xff0451d2),
        FILL=gradient(102,143,0xff429ff2,0xff1790ee),
        HEADER_BLUE=gradient(154,206,0xff4fc6ff,0xff1887ff),
        SHADOW=gradient(0,158,0x00343549,0xc5000011);

    SandAlbum(View owner, IntConsumer onChapter){
        this.owner=owner;
        this.onChapter=onChapter;
        this.scroll=new OverScroller(owner.getContext());
        slop=ViewConfiguration.get(owner.getContext()).getScaledTouchSlop();
        paint.setTypeface(Typeface.DEFAULT_BOLD);
        paint.setTextAlign(Paint.Align.CENTER);
        paint.setStrokeJoin(Paint.Join.ROUND);
        glint.moveTo(0,-1);
        glint.quadTo(.12f,-.14f,.74f,0);glint.quadTo(.12f,.14f,0,1);
        glint.quadTo(-.12f,.14f,-.74f,0);glint.quadTo(-.12f,-.14f,0,-1);
        glint.close();
        for(int i=1;i<TITLES.length;i++)unlocks[i]="收集"+(i*PER)+"幅作品解锁";
    }
    private static LinearGradient gradient(float y,float end,int first,int last){
        return new LinearGradient(0,y,0,end,first,last,Shader.TileMode.CLAMP);
    }
    private static Bitmap asset(Context app,String name){
        try(InputStream in=app.getAssets().open("sand/art/"+name+".png")){
            return BitmapFactory.decodeStream(in);
        }catch(IOException ignored){return null;}
    }
    private void loadArt(){
        if(requested)return;
        requested=true;
        Context app=owner.getContext().getApplicationContext();
        new Thread(()->{
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
            Resources r=app.getResources();
            Bitmap[] images=new Bitmap[TITLES.length];
            for(int i=0;i<images.length;i++){
                String id="chapter"+(i+1);
                int res=r.getIdentifier("sand_"+id,"drawable",app.getPackageName());
                if(res!=0){
                    try{images[i]=BitmapFactory.decodeResource(r,res);}
                    catch(Resources.NotFoundException missing){/* use bundled art */}
                }
                if(images[i]==null)images[i]=asset(app,id);
            }
            Bitmap key=asset(app,"suo");
            Bitmap ribbon=SandPrize.story(owner,"tian"),next=SandPrize.story(owner,"jt");
            owner.post(()->{
                System.arraycopy(images,0,covers,0,images.length);
                lock=key;banner=ribbon;triangle=next;
                index=null;
                if(shown||previewing())owner.invalidate();
            });
        },"SandAlbumArt").start();
    }
    // Decode while the home/shop is idle. A provisional layer may be painted
    // for a tab press, but cannot accept a selection before Unity confirms it.
    void warm(int count){
        if(!shown&&count>=0&&count<=TOTAL)prepare(count);
    }
    private void prepare(int n){
        if(cleared==n)return;
        cleared=n;
        index=null;
        loadArt();
        total="总收藏进度:"+n+"/"+TOTAL;
        for(int i=0;i<TITLES.length;i++)counts[i]=earned(i)+"/"+PER;
        if(selected!=0){
            if(!unlocked(selected-1)){
                selected=0;
                opening=0;
                release();
            }else progress="收藏进度:"+counts[selected-1];
        }
    }
    void preview(int count){preview(count,PREVIEW_MS);}
    // A committed tab stays interactive while Unity binds its pooled grid.
    // Only a canceled gesture, a different tab, or a failed transition can
    // discard it. The watchdog spans all five exponential menu probes.
    void confirm(int count){preview(count,CONFIRM_MS);}
    private void preview(int count,long delay){
        if(shown||count<0||count>TOTAL)return;
        if(!previewing())waitingChapter=-1;
        prepare(count);
        committed=delay==CONFIRM_MS;

        previewUntil=SystemClock.uptimeMillis()+delay;
        owner.invalidate();
        owner.postInvalidateDelayed(delay);
    }
    boolean previewing(){
        return !shown&&SystemClock.uptimeMillis()<previewUntil;
    }
    void show(int count){
        if(count<0||count>TOTAL){hide();return;}
        if(shown&&cleared==count)return;
        int choice=previewing()?waitingChapter:-1;
        waitingChapter=-1;
        previewUntil=0;
        shownAt=SystemClock.uptimeMillis();
        shown=true;
        prepare(count);
        if(choice>=0&&unlocked(choice))activate(choice);
        owner.invalidate();
    }
    void hide(){
        index=spare=null;interactive=false;
        if(!shown&&previewUntil==0)return;
        shown=false;waitingChapter=-1;committed=false;
        previewUntil=opening=0;
        release();
        up=-1;
        hintUntil=0;
        selected=0;
        offset=0;
        scroll.forceFinished(true);
        owner.invalidate();
    }
    int chapter(){return selected;}
    boolean back(){
        if(!shown||selected==0)return false;
        release();
        selected=0;
        opening=0;
        up=-1;
        shownAt=SystemClock.uptimeMillis();
        onChapter.accept(0);
        owner.invalidate();
        return true;
    }
    private boolean unlocked(int i){return i>=0&&i<TITLES.length&&cleared>=i*PER;}
    private int earned(int i){return Math.max(0,Math.min(PER,cleared-i*PER));}
    private float scale(){return Math.min(owner.getWidth()/W,owner.getHeight()/1334f);}
    private float gutter(float s){return Math.max(0,(owner.getWidth()/s-W)*.5f);}
    private float bottom(float x,float h){
        float g=gutter(scale());
        return h-(x+g<(W+2*g)/3f?FOOT:177);
    }
    // The grid scrolls on UnityMain, independently of Android's compositor.
    // Leave the chapter cards in place for the first few render frames, then
    // uncover the real grid. No thread sleeps or wait for an IPC callback.
    private float covered(long now){
        if(selected==0||now<=opening+HOLD_MS)return 1;
        float t=Math.min(1,(now-opening-HOLD_MS)/(float)REVEAL_MS);
        return 1-t*t*(3-2*t);
    }
    private static int limit(float h){
        return Math.max(0,Math.round(TOP+TITLES.length*ROW+FOOT+15-h));
    }
    private void release(){
        if(speed!=null){speed.recycle();speed=null;}
        pressed=pointer=-1;
        handling=false;
    }
    private int hit(float x,float y){
        if(selected!=0)return x>=0&&x<119&&y>=HEADER&&y<235?5:-1;
        float t=y+offset-TOP;
        int i=(int)(t/ROW);
        return x>=24&&x<726&&y>=CLIP&&t>=0&&t%ROW<230&&i<TITLES.length?i:-1;
    }
    private void activate(int i){
        if(i==5){back();return;}
        releaseAt=SystemClock.uptimeMillis();
        up=i;
        if(!unlocked(i)){
            hint="再收集"+(i*PER-cleared)+"幅作品解锁"+TITLES[i];
            hintUntil=releaseAt+1650;
            owner.postInvalidateDelayed(1650);
        }else{
            hintUntil=0;
            if(!shown){
                waitingChapter=i;
                owner.invalidate();
                return;
            }
            selected=i+1;
            opening=releaseAt;
            progress="收藏进度:"+counts[i];
            onChapter.accept(selected);
        }
        owner.invalidate();
    }
    boolean touch(MotionEvent e){
        if((!shown&&(!committed||!previewing()))||owner.getWidth()==0||owner.getHeight()==0)return false;
        float s=scale(),h=owner.getHeight()/s,g=gutter(s);
        int action=e.getActionMasked();
        if(action==MotionEvent.ACTION_DOWN){
            release();
            float x=e.getX()/s-g,y=e.getY()/s;
            if(y<HEADER||y>=bottom(x,h))return false;
            if(selected!=0&&y>=235&&x+g>=(W+2*g)*covered(SystemClock.uptimeMillis()))return false;
            interactive=true;
            handling=true;
            dragged=false;
            scroll.forceFinished(true);
            startOffset=offset;
            pointer=e.getPointerId(0);
            downX=x;downY=y;
            pressed=hit(x,y);
            speed=VelocityTracker.obtain();
            speed.addMovement(e);
            hintUntil=0;
            up=-1;
            owner.invalidate();
            return true;
        }
        if(!handling)return false;
        int index=e.findPointerIndex(pointer);
        if(index<0||action==MotionEvent.ACTION_CANCEL||action==MotionEvent.ACTION_POINTER_DOWN){
            release();
            owner.invalidate();
            return true;
        }
        speed.addMovement(e);
        float x=e.getX(index)/s-g,y=e.getY(index)/s;
        int max=limit(h);
        if(Math.abs(y-downY)*s>slop||Math.abs(x-downX)*s>slop){
            dragged=true;
            pressed=-1;
        }
        if(dragged&&selected==0){
            float delta=startOffset+downY-y;
            offset=Math.max(0,Math.min(max,delta));
            // Discard overshoot at either edge so reversing direction works
            // immediately, even after a long pull past the first chapter.
            if(offset!=delta){startOffset=offset;downY=y;}
        }
        if(action==MotionEvent.ACTION_UP){
            int target=pressed;
            if(dragged&&selected==0){
                speed.computeCurrentVelocity(1000);
                float velocity=Math.max(-3600,Math.min(3600,-speed.getYVelocity(pointer)/s));
                if(Math.abs(velocity)>60)scroll.fling(0,Math.round(offset),0,Math.round(velocity),0,0,0,max);
            }
            release();
            if(target>=0&&y<bottom(x,h)&&hit(x,y)==target)activate(target);
        }
        owner.invalidate();
        return true;
    }

    private void paint(int color){
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(color);
        paint.setShader(null);
    }
    private void rect(Canvas c,float x,float y,float w,float h,float r,int color){
        paint(color);
        c.drawRoundRect(x,y,x+w,y+h,r,r,paint);
    }
    private void fill(Canvas c,float x,float y,float w,float h,float r,Shader gradient){
        paint(WHITE);
        paint.setShader(gradient);
        c.drawRoundRect(x,y,x+w,y+h,r,r,paint);
    }
    private void text(Canvas c,String str,float x,float y,float size,int color,int border){
        paint(color);paint.setTextSize(size);
        paint.getFontMetrics(fm);
        float base=y-(fm.ascent+fm.descent)/2;
        if(border!=0){
            paint.setStyle(Paint.Style.STROKE);
            paint.setColor(border);
            paint.setStrokeWidth(size*.115f);
            c.drawText(str,x,base,paint);
            paint(color);
        }
        c.drawText(str,x,base,paint);
    }
    private void image(Canvas c,Bitmap b,float x,float y,float w,float h){
        paint(WHITE);
        bounds.set(x,y,x+w,y+h);
        c.drawBitmap(b,null,bounds,paint);
    }
    private void counter(Canvas c,String str,float w){
        float x=(W-w)/2;
        if(banner!=null){
            image(c,banner,x,146,w,70);
            text(c,str,375,180,29,WHITE,0xff173355);
            return;
        }
        rect(c,x,151,w,67,19,0xff131624);
        rect(c,x,149,w,64,18,GOLD);
        rect(c,x+5,154,w-10,54,14,0xff704323);
        fill(c,x+7,156,w-14,50,12,HEADER_BLUE);
        rect(c,x+16,156,w-32,4,2,0x74ffffff);
        text(c,str,375,181,29,WHITE,0xff173355);
    }
    private void tab(Canvas c,int i,boolean open){
        path.rewind();
        path.moveTo(31,39);
        path.quadTo(31,3,62,3);
        path.lineTo(151,3);
        path.quadTo(163,3,156,14);
        path.lineTo(150,25);path.lineTo(157,38);
        path.quadTo(161,47,151,47);
        path.lineTo(40,47);path.quadTo(31,47,31,39);
        c.save();c.translate(0,3);paint(0x48040018);c.drawPath(path,paint);c.restore();
        paint(WHITE);paint.setShader(open?ACTIVE:RIBBON);c.drawPath(path,paint);
        text(c,"章节0"+(i+1),93,25,25,WHITE,0);
    }
    private void arrow(Canvas c){
        if(triangle!=null){
            c.save();
            c.rotate(90,669,115);
            image(c,triangle,634,91,70,48);
            c.restore();
            return;
        }
        path.rewind();path.moveTo(650,87);
        path.quadTo(650,75,659,81);
        path.lineTo(688,109);path.quadTo(694,115,688,121);
        path.lineTo(659,149);path.quadTo(650,155,650,142);path.close();
        paint(0xffffc431);c.drawPath(path,paint);
        paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(3);paint.setColor(0xff8e5026);
        c.drawPath(path,paint);
    }
    private void card(Canvas c,int i){
        boolean open=unlocked(i);
        rect(c,28,7,694,228,28,0x7100001e);
        rect(c,29,0,692,229,27,open?0xff25da60:0xffbf682a);
        rect(c,29,0,692,224,27,open?0xff43ff77:GOLD);
        fill(c,36,8,678,208,22,open?IVORY:SEA);
        rect(c,51,8,647,3,2,0x70ffffff);
        if(!open){
            c.save();
            c.clipRect(280,11,711,214);
            paint(0x10ffffff);
            for(int y=42;y<255;y+=88)for(int x=303;x<765;x+=78){
                path.rewind();path.moveTo(x,y-46);path.lineTo(x+40,y);
                path.lineTo(x,y+46);path.lineTo(x-40,y);path.close();
                c.drawPath(path,paint);
            }
            c.restore();
        }
        rect(c,37,13,266,202,18,open?0xffffe67d:0xffa4e9ff);
        if(covers[i]!=null){
            c.save();
            bounds.set(40,16,300,212);
            path.rewind();path.addRoundRect(bounds,16,16,Path.Direction.CW);
            c.clipPath(path);
            image(c,covers[i],40,16,260,196);
            c.restore();
        }
        tab(c,i,open);
        if(open){
            rect(c,361,31,240,52,26,0xfffff4c8);
            text(c,TITLES[i],481,57,35,0xff833328,0);
            fill(c,400,102,156,41,21,FILL);
            text(c,counts[i],478,122,27,WHITE,0);
            rect(c,344,157,274,33,17,0xff712f2e);
            int n=earned(i);
            if(n>0){
                c.save();c.clipRect(344,157,344+274f*n/PER,190);
                rect(c,344,157,274,33,17,0xff14bf69);
                c.restore();
            }
            text(c,n==PER?"已集齐":"收集中",481,173,22,WHITE,0);
            arrow(c);
        }else{
            text(c,TITLES[i],478,60,35,WHITE,0xff1b4a77);
            text(c,unlocks[i],477,102,23,WHITE,0);
            fill(c,360,134,239,48,23,LOCKED);
            text(c,"未解锁",480,157,26,WHITE,0);
            if(lock!=null)image(c,lock,627,65,77,96);
        }
    }
    private void detail(Canvas c){
        counter(c,progress,282);
        c.save();if(pressed==5)c.scale(.92f,.92f,51,182);
        paint(0xff1f3044);c.drawCircle(51,184,41,paint);
        paint(WHITE);c.drawCircle(51,182,40,paint);
        paint(0xff2080fa);c.drawCircle(51,182,36,paint);
        paint(0xff67d5ff);c.drawCircle(51,178,32,paint);
        paint(0xff148bff);c.drawCircle(51,185,31,paint);
        path.rewind();path.moveTo(24,180);path.lineTo(47,159);path.lineTo(47,171);
        path.quadTo(72,173,77,201);path.quadTo(66,189,47,190);
        path.lineTo(47,202);path.close();paint(WHITE);c.drawPath(path,paint);
        c.restore();
        // Fit the chapter marker beside the progress while keeping the first
        // native row unobstructed and touchable even on the shorter display.
        rect(c,555,159,112,48,24,WHITE);
        rect(c,557,161,108,44,22,0xffffbf0a);
        paint(0xffda790e);c.drawCircle(578,180,11,paint);
        path.rewind();path.moveTo(569,185);path.lineTo(578,196);path.lineTo(587,185);c.drawPath(path,paint);
        paint(0xffffdf57);c.drawCircle(578,180,5,paint);
        text(c,Integer.toString(selected),625,183,29,WHITE,0xff73351a);
    }
    void draw(Canvas c){
        if((!shown&&!previewing())||owner.getWidth()==0||owner.getHeight()==0)return;
        if(c.isHardwareAccelerated()){
            int w=owner.getWidth(),h=owner.getHeight();
            if(cachedW!=w||cachedH!=h){
                index=spare=null;
                cachedW=w;cachedH=h;
            }
            // A single texture at rest. During motion alternate buffers;
            // never rewrite the one submitted on the preceding frame.
            boolean update=interactive||selected!=0||offset!=0;
            if(index==null||update){
                float ratio=Math.min(1f,(float)Math.sqrt(2097152d/((double)w*h)));
                int bw=Math.max(1,(int)(w*ratio)),bh=Math.max(1,(int)(h*ratio));
                try{
                    Bitmap next=spare;
                    spare=null;
                    if(next==null)next=Bitmap.createBitmap(bw,bh,Bitmap.Config.ARGB_8888);
                    else next.eraseColor(0);
                    Canvas layer=new Canvas(next);
                    layer.scale((float)bw/w,(float)bh/h);
                    paintCards(layer);
                    spare=index;index=next;
                }catch(OutOfMemoryError noCache){
                    index=spare=null;
                }
            }
            if(index!=null){
                bounds.set(0,0,w,h);
                c.drawBitmap(index,null,bounds,sampler);
                shimmer(c);
                return;
            }
        }
        paintCards(c);
        shimmer(c);
    }
    // Animate just the two gold highlights on each unlocked chapter, above
    // the cached index. No full-size bitmap updates for a few moving pixels.
    private void shimmer(Canvas c){
        if(!shown||selected!=0||handling||!scroll.isFinished()||hintUntil>SystemClock.uptimeMillis())return;
        float t=Math.min(1,(SystemClock.uptimeMillis()-shownAt)/1250f);
        float s=scale(),h=owner.getHeight()/s;
        c.save();c.scale(s,s);c.translate(gutter(s),0);
        for(int i=0;i<TITLES.length&&unlocked(i);i++){
            float y=TOP+i*ROW-offset;
            if(y+8<CLIP||y+75>h-177)continue;
            float u=(float)Math.sin(Math.PI*(t-.08f*i))*(1-t);
            shine(c,643,y+35,12+11*u);
            shine(c,679,y+55,17-10*u);
        }
        c.restore();
        if(t<1)owner.postInvalidateDelayed(40);
    }
    private void shine(Canvas c,float x,float y,float radius){
        c.save();c.translate(x,y);c.scale(radius,radius);
        paint(0xffffdf85);c.drawPath(glint,paint);
        c.scale(.65f,.74f);paint(WHITE);c.drawPath(glint,paint);
        c.restore();
    }
    private void paintCards(Canvas c){
        float s=scale(),h=owner.getHeight()/s,g=gutter(s),width=W+2*g;
        long now=SystemClock.uptimeMillis();
        int save=c.save();
        c.scale(s,s);
        c.translate(g,0);
        rect(c,-g,HEADER,width,235-HEADER,0,INK);
        float cover=covered(now);
        if(selected!=0){
            detail(c);
            if(cover<=0){
                c.restoreToCount(save);
                return;
            }
            owner.postInvalidateOnAnimation();
        }
        if(scroll.computeScrollOffset()){
            offset=scroll.getCurrY();
            owner.postInvalidateOnAnimation();
        }
        offset=Math.max(0,Math.min(offset,limit(h)));
        if(selected==0)counter(c,total,312);
        c.save();
        float top=selected==0?CLIP:235;
        // The selected tab protrudes above the native bar. Mask the entire
        // grid, including tablet margins, except for that tab and the header.
        path.rewind();path.moveTo(-g,top);path.lineTo(W+g,top);
        path.lineTo(W+g,h-177);path.lineTo(width/3f-g,h-177);path.lineTo(width/3f-g,h-FOOT);
        path.lineTo(-g,h-FOOT);path.close();
        c.clipPath(path);
        if(cover<1){
            c.clipRect(-g,top,width*cover-g,h-177);
            c.translate((cover-1)*width,0);
        }
        c.drawColor(INK);
        for(int i=0;i<TITLES.length;i++){
            float y=TOP+i*ROW-offset;
            if(y+235<CLIP||y>h-177)continue;
            c.save();c.translate(0,y);
            float f=pressed==i?.966f:1;
            if(up==i&&now-releaseAt<260){
                double t=(now-releaseAt)/260.;
                f=1-(float)(.034*Math.cos(8*t)*Math.exp(-4*t));
                owner.postInvalidateOnAnimation();
            }
            c.scale(f,f,375,115);
            card(c,i);
            c.restore();
        }
        c.save();c.translate(0,h-335);
        fill(c,-g,0,width,158,0,SHADOW);
        c.restore();
        if(hintUntil>now){
            float y=h-330;
            rect(c,121,y,508,72,36,0xe1151930);
            text(c,hint,375,y+36,27,WHITE,0);
        }
        c.restore();
        c.restoreToCount(save);
    }
}
