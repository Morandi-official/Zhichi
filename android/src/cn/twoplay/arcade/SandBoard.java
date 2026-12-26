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
    private static final int[] CUT={0,40,78,118};
    private static final float[] X={-291,-251,251,291};
    // The gates reach 87 design units above the centre of Unity's stage.
    // Leave their full width, both moving bucket rims and the belt to Unity.
    private static final float LANE_TOP=96;
    private final View owner;
    private final Paint sprite=new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint title=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private final Paint points=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private final Path button=new Path();
    private final Rect src=new Rect();
    private final RectF dst=new RectF();
    private Bitmap head,frame,levelPlate,progress,star,comboMark,digits;
    private int chapter,level,fine,score,combo;
    private String label,value;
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
        points.setTextSize(44);
        points.setTextSkewX(-.18f);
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
                !ready(1+(level-1)/500)){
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
            points.setTextScaleX(1);
            points.setTextScaleX(Math.min(1f,177f/points.measureText(value)));
        }
        if(!fresh&&pausedAt<0&&combo>this.combo)lastHit=SystemClock.uptimeMillis();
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
        head=frame=levelPlate=progress=star=comboMark=digits=null;
        unavailable=false;
    }

    private void image(Canvas c,Bitmap b,float x,float y,float w,float h){
        dst.set(x,y,x+w,y+h);
        c.drawBitmap(b,null,dst,sprite);
    }

    // The frame follows the resized picture on short screens, but the
    // conveyor follows the full 750 x 1334 design scale. Convert once.
    static float railEnd(float height,float scale,float top,float unit){
        return (height*.5f-LANE_TOP*scale-top)/unit;
    }

    private void surround(Canvas c,float end){
        int saved=c.save();
        // Preserve every live sand pixel. The original di sprites are sliced
        // so the beveled corners and their shadows stay at source thickness.
        // Android is composited *after* the entire Unity surface. An overlay
        // across the bottom would cut through every moving bucket and grain.
        // Use only the header and two capped rails. Unity's own lower frame is
        // already behind the belt, including during throws and wraparound.
        c.clipOutRect(-265,0,265,end);
        for(int row=0;row<3;row++){
            float top=row==0?-89:row==1?-49:end-40;
            float bottom=row==0?-49:row==1?end-40:end;
            for(int col=0;col<3;col++){
                if(row!=0&&col==1)continue;
                src.set(CUT[col],CUT[row],CUT[col+1],CUT[row+1]);
                dst.set(X[col],top,X[col+1],bottom);
                c.drawBitmap(frame,src,dst,sprite);
            }
        }
        // Only the top strip of the central slice is above the live board.
        src.set(40,40,78,78);
        dst.set(-251,-49,251,0);
        c.drawBitmap(frame,src,dst,sprite);
        c.restoreToCount(saved);
        image(c,head,-359,chapter==1?-313:-343,718,368);
    }

    private void counter(Canvas c){
        // Use exactly the session counter where the opaque animal replaces
        // Unity's original combo banner. No extrapolation of scores or hits.
        int save=c.save();
        long age=(pausedAt>=0?pausedAt:SystemClock.uptimeMillis())-lastHit;
        float pulse=age>=0&&age<155?.10f*(float)Math.sin(age*Math.PI/155):0f;
        int divisor=1,count=1;
        while(divisor<=combo/10){ divisor*=10;count++; }
        float span=92+count*43;
        float k=Math.min(.77f,320/span)*(1+pulse);
        c.translate(0,56);c.scale(k,k);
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

    void draw(Canvas c,boolean dim){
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
        c.translate(0,innerTop/k);
        c.scale(unit/k,unit/k);
        surround(c,railEnd(h,k,innerTop,unit));
        image(c,levelPlate,-165.5f,-88,331,64);
        c.drawText(label,0,-64,title);
        if(fine>0){
            int fill=c.save();
            c.clipRect(-160.5f,-57,-160.5f+321f*fine/10000f,-29);
            image(c,progress,-160.5f,-57,322,28);
            c.restoreToCount(fill);
        }
        image(c,star,-129,-24,258,58);
        c.drawText(value,18,20,points);
        if(combo>0&&innerTop-160*k<175*unit)counter(c);
        c.restoreToCount(state);
    }
}
