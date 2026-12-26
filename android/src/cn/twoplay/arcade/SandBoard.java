package cn.twoplay.arcade;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.view.View;
import java.io.IOException;
import java.io.InputStream;

/**
 * Visual skin for a live PortGameUI snapshot. Never creates controls, owns
 * game state, or consumes input. Both phone and spectator use the game view's
 * coordinate space, regardless of the destination canvas' pixel density.
 */
final class SandBoard {
    // The supplied levelSHCfg cycles ten backgrounds in groups of five.
    // This is independent of the album's much larger unlock chapters.
    static int themeFor(int level){return 1+(level-1)/5%10;}
    static float headTop(int theme){return theme==1?-313:theme==10?-356:-343;}
    // First row with any alpha in ding1..10. Transparent padding can extend
    // off screen. Keep the visible silhouette inside, anchored to the rim.
    private static final int[] FIRST={105,100,93,89,88,0,79,110,78,83};
    // ding6's ear tips are already flat at the top texture boundary. Align
    // that edge with the viewport instead of floating it on a sky-coloured
    // gap. Only the flexible ear area above the brow needs to fit.
    static final int BROW=175;
    static float earTop(float room){return Math.max(headTop(6),-room);}
    static float headScale(int theme,float room){
        return Math.min(1f,Math.max(0f,room-6f)/(-headTop(theme)-FIRST[theme-1]));
    }
    private static final int[] CUT={0,33,85,118};
    private static final float[] X={-290,-257,257,290};
    private final View owner;
    private final Paint sprite=new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint title=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private final Paint points=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private final Path button=new Path();
    private final Rect src=new Rect();
    private final RectF dst=new RectF();
    private Bitmap head,frame,levelPlate,progress,star,comboMark,digits,scoreAtlas,slotFull,slotPlus;
    private int chapter,level,fine,score,combo;
    private String label,value,quantity;
    private int capacity;
    private boolean visible,unavailable;
    private long lastHit,pausedAt=-1;
    private boolean tinted;
    // Unity's backdrop already covers the board, belt and pails. Apply
    // a matching shade to our artwork only. No screenshot or offscreen
    // framebuffer, so a guest sees the same game with no call UI in it.
    // Approximate Unity's linear-light dimmer from the sand, sky and
    // belt colours on either side of the Settings card. Leave alpha alone.
    private final ColorMatrixColorFilter shade=new ColorMatrixColorFilter(new float[]{
        .455f,0,0,0,8, 0,.350f,0,0,47, 0,0,.307f,0,61, 0,0,0,1,0
    });

    SandBoard(View owner){
        this.owner=owner;
        title.setTextAlign(Paint.Align.CENTER);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextSize(23);
        title.setColor(0xff141414);
        points.setTextAlign(Paint.Align.CENTER);
        points.setTypeface(Typeface.create("sans-serif-black",Typeface.NORMAL));
        points.setTextSize(32);
        points.setColor(0xffffffff);
        // Cut out the existing Unity pause button, including its drop shadow.
        button.addCircle(-304,44,46,Path.Direction.CW);
    }

    private Bitmap art(AssetManager a,String name,int width,int height)throws IOException{
        try(InputStream s=a.open("sand_story/"+name+".png")){
            Bitmap b=BitmapFactory.decodeStream(s);
            if(b==null||b.getWidth()!=width||b.getHeight()!=height)throw new IOException();
            b.setDensity(Bitmap.DENSITY_NONE);
            return b;
        }
    }

    private boolean ready(int theme){
        if(unavailable)return false;
        if(chapter==theme)return true;
        AssetManager a=owner.getContext().getAssets();
        try{
            if(levelPlate==null){
                levelPlate=art(a,"titou",331,64);
                progress=art(a,"titou2_prefab",322,28);
                star=art(a,"xin101",258,58);
                digits=art(a,"combo1",540,57);
                comboMark=art(a,"text_combo1",89,35);
                scoreAtlas=art(a,"sand_score",370,37);
                slotPlus=art(a,"sp",156,80);
                slotFull=art(a,"sp_2",156,80);
            }
            head=art(a,"ding"+theme,718,368);
            frame=art(a,"di"+theme,118,118);
            chapter=theme;
            return true;
        }catch(IOException|RuntimeException|OutOfMemoryError ignored){
            release();
            unavailable=true;
            return false; // Keep all four stock Unity widgets visible together.
        }
    }

    /** Return true only once a complete header can replace the Unity labels. */
    boolean update(int level,int percent,int score,int combo,int flags,int fine){
        if(level<1||level>2500||percent<0||percent>100||score<0||combo<0||
                flags<0||flags>7||owner.getWidth()<=0||owner.getHeight()<=0||
                !ready(themeFor(level))){
            clear();
            return false;
        }
        boolean fresh=!visible||level!=this.level;
        if(fresh){
            this.level=level;
            label="关卡 "+level;
            lastHit=0;pausedAt=-1;
        }
        if(fresh||this.score!=score){
            this.score=score;
            value=Integer.toString(score);
        }
        int slots=fine>>>16;
        fine&=65535;
        if(fresh||capacity!=slots){
            capacity=slots;
            int used=slots&15,open=(slots>>>4)&15;
            quantity=slots<512&&used<=open&&open>0?used+"/"+open:null;
        }
        if(!fresh&&pausedAt<0&&combo>this.combo){
            // Several grains can land in one frame. Finish the existing
            // bounce before beginning another; the count is always current.
            long now=SystemClock.uptimeMillis();
            if(lastHit==0||now-lastHit>=155)lastHit=now;
        }
        this.combo=combo;
        this.fine=fine>=percent*100&&fine<=Math.min(10000,percent*100+100)?fine:percent*100;
        visible=true;
        return true;
    }

    boolean showing(int id){return visible&&level==id;}

    // Freeze the combo bounce in its current phase; it may be repainted
    // while a native modal animates, the screen resizes, or the cast starts.
    void freeze(boolean pause){
        if(pause&&pausedAt<0)pausedAt=SystemClock.uptimeMillis();
        else if(!pause&&pausedAt>=0){
            if(lastHit>0)lastHit+=SystemClock.uptimeMillis()-pausedAt;
            pausedAt=-1;
        }
    }
    void clear(){
        visible=false;
        pausedAt=-1;
        lastHit=0;
    }

    void release(){
        clear();
        chapter=0;
        head=frame=levelPlate=progress=star=comboMark=digits=scoreAtlas=slotFull=slotPlus=null;
        unavailable=false;
    }

    private void image(Canvas c,Bitmap b,float x,float y,float w,float h){
        dst.set(x,y,x+w,y+h);
        c.drawBitmap(b,null,dst,sprite);
    }

    // The original, complete nine-sliced di node lives in Unity, below
    // all moving objects. Only extend the top edge up to the title bar.
    // Never draw over the sides or lower part of the native picture.
    private void crown(Canvas c,float room){
        for(int col=0;col<3;col++){
            src.set(CUT[col],0,CUT[col+1],30);
            dst.set(X[col],-89,X[col+1],-59);
            c.drawBitmap(frame,src,dst,sprite);
            src.set(CUT[col],30,CUT[col+1],78);
            dst.set(X[col],-59,X[col+1],0);
            c.drawBitmap(frame,src,dst,sprite);
        }
        // Scale the decoration only. The nine-slice, sand and hit areas keep
        // their original geometry even on compact screens with tall ears.
        if(chapter==6 && room < -headTop(6)){
            float base=headTop(6);
            src.set(0,0,718,BROW);
            dst.set(-359,earTop(room),359,base+BROW);
            c.drawBitmap(head,src,dst,sprite);
            src.set(0,BROW,718,368);
            dst.set(-359,base+BROW,359,base+368);
            c.drawBitmap(head,src,dst,sprite);
            return;
        }
        float ratio=headScale(chapter,room);
        image(c,head,-359*ratio,headTop(chapter)*ratio,718*ratio,368*ratio);
    }

    private void points(Canvas c){
        int state=c.save();
        int n=value.length();
        c.translate(18,4);
        c.scale(Math.min(1f,172f/(n*23f)),1);
        float x=-18.5f-11.5f*(n-1);
        for(int i=0;i<n;i++,x+=23){
            int u=(value.charAt(i)-'0')*37;
            src.set(u,0,u+37,37);
            dst.set(x,-18.5f,x+37,18.5f);
            c.drawBitmap(scoreAtlas,src,dst,sprite);
        }
        c.restoreToCount(state);
    }

    // Same centre and state as the Unity unlockSlot rect in hud.h. Only
    // draw when that original control is anchored; Unity owns every tap.
    private void badge(Canvas c,float center){
        if(quantity==null)return;
        boolean more=(capacity&256)!=0;
        float x=-333,mid=center-(more?179:129);
        if(more){
            // Reuse the original framed plus at full aspect. Fill its left
            // bevel from the left edge of sp instead of including the label.
            src.set(0,0,12,80);
            dst.set(x-39,center-161,x-23,center-96);
            c.drawBitmap(slotPlus,src,dst,sprite);
            src.set(95,0,156,80);
            dst.set(x-23,center-161,x+39,center-96);
            c.drawBitmap(slotPlus,src,dst,sprite);
        }
        // The native artwork's side bevels keep their width even on the
        // compact control. The brown inset has room for all 0/4..8/8 labels.
        image(c,slotFull,x-40,mid-33,80,66);
        points.setTextSize(quantity.length()>3?22:32);
        points.setColor(0xff733724);
        points.setStyle(Paint.Style.STROKE);
        points.setStrokeWidth(3);
        c.drawText(quantity,x,mid+11,points);
        points.setStyle(Paint.Style.FILL);
        points.setColor(0xffffffff);
        c.drawText(quantity,x,mid+10,points);
    }

    private void counter(Canvas c){
        // Use exactly the session counter where the opaque animal replaces
        // Unity's original combo banner. No extrapolation of scores or hits.
        int save=c.save();
        long age=(pausedAt>=0?pausedAt:SystemClock.uptimeMillis())-lastHit;
        boolean moving=lastHit>0&&age>=0&&age<155;
        float pulse=moving?.10f*(float)Math.sin(age*Math.PI/155):0f;
        // Let the last impact settle even after the native score stops
        // sending updates. Do not run an idle loop for a paused card.
        if(moving&&pausedAt<0)owner.postInvalidateOnAnimation();
        int divisor=1,count=1;
        while(divisor<=combo/10){ divisor*=10;count++; }
        float span=92+count*43;
        float k=Math.min(.98f,314/span)*(1+pulse);
        // Keep the legend near the centre as the digits grow rightwards.
        c.translate(Math.min(98f,.5f*span*k-43),65);c.scale(k,k);
        float x=-span*.5f;
        image(c,comboMark,x,-12,89,35);
        x+=90;
        while(divisor>0){
            int col=combo/divisor%10;
            src.set(col*54,0,col*54+54,57);
            dst.set(x,-28,x+54,29);
            c.drawBitmap(digits,src,dst,sprite);
            x+=43;
            divisor/=10;
        }
        c.restoreToCount(save);
    }

    void draw(Canvas c,boolean dim,boolean nativeSettings,boolean nativeOffer){
        if(!visible)return;
        if(dim!=tinted){
            tinted=dim;
            sprite.setColorFilter(dim?shade:null);
            title.setColorFilter(dim?shade:null);
            points.setColorFilter(dim?shade:null);
        }
        float w=owner.getWidth(),h=owner.getHeight();
        if(w<=0||h<=0)return;
        float k=Math.min(w/750f,h/1334f);
        float bottom=h*.5f-32*k;
        float size=Math.max(.35f*556*k,Math.min(556*k,bottom-213*k));
        float unit=size/556f;
        float innerTop=bottom-size+13*unit;
        int state=c.save();
        c.translate(w*.5f,0);
        c.scale(k,k);
        c.clipOutPath(button);
        // A pause event can precede the actual sheet. Never punch a hole
        // through the wooden plate for a dialog which is not visible yet.
        // Slot and item dialogs share a centred 626-unit native panel.
        // Keep the dimmed wood visible behind its left edge. Never draw
        // on the dialog, or expose the squeezed stock text under our art.
        if(nativeOffer){
            int edge=c.save();
            c.clipRect(-w/(2*k),0,-314,h/k);
            badge(c,h*.5f/k);
            c.restoreToCount(edge);
        }else if(!nativeSettings)badge(c,h*.5f/k);
        if(nativeSettings||nativeOffer)c.clipRect(-w/(2*k),0,w/(2*k),h*.5f/k-466);
        c.translate(0,innerTop/k);
        c.scale(unit/k,unit/k);
        crown(c,innerTop/unit);
        image(c,levelPlate,-165.5f,-88,331,64);
        c.drawText(label,0,-64,title);
        if(fine>0){
            int fill=c.save();
            c.clipRect(-160.5f,-57,-160.5f+321f*fine/10000f,-29);
            image(c,progress,-160.5f,-57,322,28);
            c.restoreToCount(fill);
        }
        image(c,star,-129,-24,258,58);
        points(c);
        if(combo>0&&innerTop-160*k<175*unit)counter(c);
        c.restoreToCount(state);
    }
}
