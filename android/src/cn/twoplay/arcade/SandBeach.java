package cn.twoplay.arcade;

import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;

import java.util.function.IntConsumer;

/** Artwork and touch envelopes for the five beach shortcuts. When a Spine
 * skin has been mounted in Unity, Unity alone draws it. A missing skin uses
 * the corresponding clip from the supplied recording, never a second menu. */
final class SandBeach {
    private final View owner;
    private final IntConsumer action;
    private final Bitmap[] frames=new Bitmap[5];
    private final Paint art=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final Paint light=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint gleam=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path star=new Path();
    private final RectF dst=new RectF();
    private final Shader flash=new RadialGradient(0,0,78,Color.WHITE,Color.TRANSPARENT,Shader.TileMode.CLAMP);
    private int mask, pointer=-1, down, release;
    private long upTime;
    private boolean active;

    SandBeach(View owner,IntConsumer action){
        this.owner=owner;
        this.action=action;
        light.setShader(flash);
        star.moveTo(0,-1);
        star.quadTo(.12f,-.16f,.82f,0);star.quadTo(.12f,.16f,0,1);
        star.quadTo(-.12f,.16f,-.82f,0);star.quadTo(-.12f,-.16f,0,-1);
        star.close();
        Resources assets=owner.getResources();
        BitmapFactory.Options options=new BitmapFactory.Options();
        options.inScaled=false;
        for(int i=0;i<frames.length;i++){
            int id=assets.getIdentifier("sand_side"+(i+1),"drawable",owner.getContext().getPackageName());
            if(id!=0)frames[i]=BitmapFactory.decodeResource(assets,id,options);
        }
    }

    // Unity uses a centered Y-up 750 x 1334 canvas. Touch forwarding into
    // the existing local buttons must land on their centers, not their edges.
    static float x(int id){return .5f+(id<=3?-290f:290f)/750f;}
    static float y(int id){return .5f-(id==1?60f:(id==2||id==4)?-104f:-267f)/1334f;}

    void show(int nativeMask){
        if(active&&mask==nativeMask)return;
        mask=nativeMask&31;
        active=true;
        owner.invalidate();
    }
    void hide(){
        if(!active)return;
        active=false;
        down=release=0;
        pointer=-1;
        owner.invalidate();
    }
    void draw(Canvas canvas){
        if(!active||owner.getWidth()==0||owner.getHeight()==0)return;
        long age=SystemClock.uptimeMillis()-upTime;
        float t=Math.min(1f,Math.max(0f,age/230f));
        int saved=canvas.save();
        float scale=Math.min(owner.getWidth()/750f,owner.getHeight()/1334f);
        canvas.translate(owner.getWidth()*.5f-375f*scale,owner.getHeight()*.5f-667f*scale);
        canvas.scale(scale,scale);
        for(int id=1;id<=5;id++){
            boolean nativeFace=(mask&(1<<(id-1)))!=0;
            boolean pressed=id==down;
            boolean bounce=id==release&&t<1f;
            if(nativeFace&&!pressed&&!bounce)continue;
            int s=canvas.save();
            canvas.translate(750*x(id),1334*y(id));
            float k=pressed?.91f:bounce?1f-.09f*(float)Math.cos(t*8f)*(1f-t)*(1f-t):1f;
            canvas.scale(k,k);
            Bitmap tile=frames[id-1];
            if(!nativeFace&&tile!=null){
                float fit=Math.min(133f/tile.getWidth(),148f/tile.getHeight());
                float w=tile.getWidth()*fit*.5f, h=tile.getHeight()*fit*.5f;
                dst.set(-w,-h,w,h);
                canvas.drawBitmap(tile,null,dst,art);
            }
            if(pressed||bounce){
                light.setAlpha(pressed?118:Math.round(90*(1f-t)));
                canvas.drawCircle(0,0,78,light);
                // Unity owns the animated icons. Let the glints expand away
                // from the rim on release without freezing or duplicating them.
                float u=pressed?0:t;
                for(int j=0;j<3;j++){
                    canvas.save();
                    float dx=(j==0?-1:1)*(j==1?38:52)*(1+.22f*u);
                    canvas.translate(dx,(j==2?25:j==1?-47:-22)*(1+.36f*u));
                    float r=(j==1?16:11)*(1-u*u);
                    canvas.scale(r,r);
                    gleam.setColor(0xffffc53b);canvas.drawPath(star,gleam);
                    canvas.scale(.62f,.68f);
                    gleam.setColor(0xfffffbd3);canvas.drawPath(star,gleam);
                    canvas.restore();
                }
            }
            canvas.restoreToCount(s);
        }
        canvas.restoreToCount(saved);
        if(release!=0){
            if(t<1f)owner.postInvalidateOnAnimation();
            else release=0;
        }
    }
    private int pick(float px,float py){
        float w=owner.getWidth(),h=owner.getHeight();
        if(w<1||h<1)return 0;
        float scale=Math.min(w/750f,h/1334f);
        for(int i=1;i<=5;i++){
            if(frames[i-1]==null&&(mask&(1<<(i-1)))==0)continue;
            if(Math.abs((px-.5f*w)/scale+375f-750f*x(i))<75f&&Math.abs((py-.5f*h)/scale+667f-1334f*y(i))<78f)return i;
        }
        return 0;
    }
    boolean touch(MotionEvent e){
        if(!active)return false;
        int a=e.getActionMasked();
        if(a==MotionEvent.ACTION_DOWN){
            down=pick(e.getX(),e.getY());
            pointer=down==0?-1:e.getPointerId(0);
            if(down==0)return false;
            release=0;
            owner.invalidate();
            return true;
        }
        if(pointer<0)return false;
        int p=e.findPointerIndex(pointer);
        if(a==MotionEvent.ACTION_CANCEL||p<0||e.getPointerCount()!=1||pick(e.getX(p),e.getY(p))!=down){
            down=0;
            owner.invalidate();
        }
        if(a==MotionEvent.ACTION_UP||a==MotionEvent.ACTION_CANCEL){
            pointer=-1;
            release=down;
            down=0;
            upTime=SystemClock.uptimeMillis();
            owner.invalidate();
            if(release!=0)action.accept(release);
        }
        return true;
    }
}
