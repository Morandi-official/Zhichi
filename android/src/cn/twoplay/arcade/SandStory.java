package cn.twoplay.arcade;

import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.Build;
import android.view.View;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * Presentation only. The host owns input, first-lesson state and time. Both a
 * normal View and the scaled spectator canvas can sample the same instant.
 * Art comes from the supplied game's Raw/prefabs/loading and ydaot atlases.
 */
final class SandStory {
    private static final String ROOT="sand_story/";
    private static final Rect SKY=new Rect(2,2,752,1682);
    private static final Rect TILE=new Rect(754,608,1077,1131);
    private static final RectF TILE_BOX=new RectF(-161.5f,-261.5f,161.5f,261.5f);
    private final View owner;
    private final RectF dest=new RectF();
    private final Paint brush=new Paint(Paint.FILTER_BITMAP_FLAG|Paint.ANTI_ALIAS_FLAG);
    private final Paint fill=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path arrow=new Path();
    private final Path wipe=new Path();
    private Bitmap sky,dialog,advance;
    private Clip enter,idle,leave,guide;
    private boolean unavailable;
    private Bitmap scratch;
    private Canvas surface;

    SandStory(View owner){
        this.owner=owner;
        fill.setTypeface(Typeface.DEFAULT_BOLD);
        arrow.moveTo(-8.5f,0);arrow.quadTo(-11.5f,0,-10,3);
        arrow.lineTo(-2,15);arrow.quadTo(0,18,2,15);
        arrow.lineTo(10,3);arrow.quadTo(11.5f,0,8.5f,0);arrow.close();
    }

    private static Bitmap sheet(AssetManager a,String file,int w,int h)throws IOException{
        try(InputStream src=a.open(ROOT+file)){
            Bitmap b=BitmapFactory.decodeStream(src);
            if(b==null||b.getWidth()!=w||b.getHeight()!=h)throw new IOException();
            b.setDensity(Bitmap.DENSITY_NONE);
            return b;
        }
    }

    /** Optionally prime once before a transition, outside the engine bootstrap. */
    boolean warm(){
        if(guide!=null)return true;
        if(unavailable)return false;
        AssetManager a=owner.getContext().getAssets();
        try(DataInputStream s=new DataInputStream(new BufferedInputStream(a.open(ROOT+"sand_motion.bin")))){
            if(s.readInt()!=0x53414e31)throw new IOException();
            sky=sheet(a,"sand_loading.png",1236,1684);
            BitmapShader jump=new BitmapShader(sky,Shader.TileMode.CLAMP,Shader.TileMode.CLAMP);
            enter=new Clip(s,jump,528,870,12);
            idle=new Clip(s,jump,528,870,61);
            leave=new Clip(s,jump,528,870,12);
            Bitmap teacher=sheet(a,"sand_ydaot.png",347,282);
            guide=new Clip(s,new BitmapShader(teacher,Shader.TileMode.CLAMP,Shader.TileMode.CLAMP),24,18,41);
            if(s.read()!=-1)throw new IOException();
            // guideUI.prefab orders the caption panel above the pointing actor.
            try{
                dialog=sheet(a,"wenbk.png",646,234);
                advance=sheet(a,"dian.png",28,22);
            }catch(IOException ignored){ /* use the vector shapes below */ }
            return true;
        }catch(IOException|RuntimeException|OutOfMemoryError missing){
            release();
            unavailable=true;
            return false;
        }
    }

    void release(){
        // Hardware display lists may still retain the previous frame.
        sky=dialog=advance=scratch=null; surface=null;
        enter=idle=leave=guide=null;
        brush.setShader(null);
    }

    /**
     * SAN1 stores original triangle topology, atlas UVs (1/8 texel) and
     * weighted bone samples (1/16 design unit, Y down) at 30 Hz. Interpolate
     * between adjacent samples at display cadence without allocating per draw.
     */
    private static final class Clip {
        final float[] uv,xy;
        final short[] triangles,poses;
        final BitmapShader texture;
        final int frames;
        Clip(DataInputStream s,BitmapShader shader,int n,int count,int keys)throws IOException{
            if(s.readUnsignedShort()!=n||s.readUnsignedShort()!=count||s.readUnsignedShort()!=keys)
                throw new IOException();
            frames=keys;texture=shader;
            uv=new float[n];xy=new float[n];triangles=new short[count];poses=new short[n*keys];
            for(int i=0;i<n;i++)uv[i]=s.readShort()*.125f;
            for(int i=0;i<count;i++){
                int idx=s.readUnsignedShort();
                if(idx>=n/2)throw new IOException();
                triangles[i]=(short)idx;
            }
            for(int i=0;i<poses.length;i++)poses[i]=s.readShort();
        }
        void render(Canvas c,float sample,Paint p){
            sample=Math.max(0,Math.min(frames-1,sample));
            int j=Math.min(frames-2,(int)sample),base=j*xy.length;
            float t=sample-j;
            for(int i=0;i<xy.length;i++){
                int a=poses[base+i],b=poses[base+xy.length+i];
                xy[i]=(a+(b-a)*t)*.0625f;
            }
            p.setShader(texture);
            // The last twelve quads in both eleven-interval jump clips
            // are the idle sparkle slots in their unanimated setup pose.
            // They belong to the looping pose only, not the moving actor.
            int count=frames==12?triangles.length-12*6:triangles.length;
            c.drawVertices(Canvas.VertexMode.TRIANGLES,xy.length,xy,0,uv,0,null,0,
                    triangles,0,count,p);
            p.setShader(null);
        }
    }

    private void pose(Canvas c,Clip clip,float sample,int alpha){
        brush.setAlpha(alpha);
        if(!c.isHardwareAccelerated()||Build.VERSION.SDK_INT>=29){
            clip.render(c,sample,brush);
            return;
        }
        // Android 8/9 hardware canvases don't implement drawVertices.
        if(scratch==null){
            scratch=Bitmap.createBitmap(960,880,Bitmap.Config.ARGB_8888);
            scratch.setDensity(Bitmap.DENSITY_NONE);
            surface=new Canvas(scratch);
            surface.translate(480,440);
        }
        int state=surface.save();
        // Follow the actor outside the stage as it leaps in or out.
        float x=clip==enter?-590f*Math.max(0,1-sample/7f):
                clip==leave?730f*sample/11f:0;
        float y=clip==enter?540f*Math.max(0,1-sample/7f):
                clip==leave?610f*Math.max(0,(sample-5)/6f):0;
        scratch.eraseColor(0);surface.translate(-x,-y);
        clip.render(surface,sample,brush);
        surface.restoreToCount(state);
        brush.setAlpha(255);
        c.drawBitmap(scratch,x-480,y-440,brush);
    }

    /** elapsedMs starts at first display. Hold exitFraction at 0 until ready. */
    void drawTransition(Canvas c,long elapsedMs,float exitFraction){
        int w=owner.getWidth(),h=owner.getHeight();
        if(w<=0||h<=0||exitFraction>=1||!warm())return;
        float exit=Math.max(0f,exitFraction);
        long ms=Math.max(0L,elapsedMs);
        float k=Math.min(w/750f,h/1334f);
        float alpha=1f-Math.max(0,exit-.40f)/.60f;
        int state=c.save();
        // Two diagonal wipes cross the recorded loading scene. Size them
        // to the viewport, independently of the 750-unit mascot rig.
        int curtain=c.save();
        if(exit==0&&ms<333){
            float t=ms/333f,drop=w*(.48f+.52f*t);
            float top=h-(h+drop)*t;
            // Tint the area ahead of the travelling edge.
            dest.set(0,0,w,h);
            brush.setAlpha(Math.round(255*t));
            c.drawBitmap(sky,SKY,dest,brush);
            wipe.rewind();wipe.moveTo(0,top);wipe.lineTo(w,top+drop);
            wipe.lineTo(w,h+drop);wipe.lineTo(0,h+drop);wipe.close();
            c.clipPath(wipe);
        }else if(exit>0){
            float rise=Math.min(h*.6f,w*1.75f);
            float top=-rise+(h+rise)*exit;
            dest.set(0,0,w,h);
            brush.setAlpha(Math.round(255*alpha*(1f-exit)));
            c.drawBitmap(sky,SKY,dest,brush);
            wipe.rewind();wipe.moveTo(0,top+rise);wipe.lineTo(w,top);
            wipe.lineTo(w,h+rise);wipe.lineTo(0,h+rise);wipe.close();
            c.clipPath(wipe);
        }
        dest.set(0,0,w,h);
        brush.setAlpha(Math.round(255*alpha));
        c.drawBitmap(sky,SKY,dest,brush);
        c.translate(w*.5f,h*.5f);c.scale(k,k);
        // Original wallpaper tile is packed counterclockwise in the atlas.
        int bg=c.save();
        c.rotate(90);
        brush.setAlpha(Math.round(255*alpha*Math.min(1f,ms/333f)));
        float time=Math.max(0,ms-367L)/1000f;
        float halfW=w/(2*k)+264,halfH=h/(2*k)+164;
        // The two repeat vectors are approximately (509,160) and (-85,242).
        float sy=-1000+time*57.86f,sx=-218-time*16.47f;
        float det=509*242+85*160;
        float col=(sx*242+sy*85)/det,row=(sy*509-sx*160)/det;
        col-=Math.floor(col);row-=Math.floor(row);
        int across=(int)Math.ceil((242*halfW+85*halfH)/det)+1;
        int down=(int)Math.ceil((509*halfH+160*halfW)/det)+1;
        for(int i=-across;i<=across;i++)for(int j=-down;j<=down;j++){
            float x=(i+col)*509-(j+row)*85,y=(i+col)*160+(j+row)*242;
            if(Math.abs(x)>halfW||Math.abs(y)>halfH)continue;
            dest.set(TILE_BOX);dest.offset(y,-x);
            c.drawBitmap(sky,TILE,dest,brush);
        }
        c.restoreToCount(bg);
        c.restoreToCount(curtain);
        c.translate(w*.5f,h*.5f);c.scale(k,k);
        if(exit>0)pose(c,leave,exit*11,Math.round(255*alpha));
        else if(ms<367)pose(c,enter,ms*.03f,255);
        else pose(c,idle,(ms-367)%2000L*.03f,255);
        c.restoreToCount(state);
    }

    /** Retain the native animated white hand. The coach does not synthesize a tap. */
    void drawTutorial(Canvas c,long elapsedMs){
        int w=owner.getWidth(),h=owner.getHeight();
        if(w<=0||h<=0||!warm())return;
        long ms=Math.max(0,elapsedMs);
        float k=Math.min(w/591f,h/1040f);
        int state=c.save();
        c.translate(w*.5f-295.5f*k,h-36*k);
        c.scale(k,k);
        float t=Math.min(1,ms/275f),f=1-t;
        float pop=1f-.14f*f*f*(float)Math.cos(6.28f*t);
        c.scale(pop,pop,295.5f,0);
        int actor=c.save();
        c.translate(132,-191);
        c.scale(.75f,.75f);
        pose(c,guide,(ms%4000L*.03f)%40f,255);
        c.restoreToCount(actor);
        if(dialog!=null){
            dest.set(44,-183,547,0);
            c.drawBitmap(dialog,null,dest,brush);
        }else{
            fill.setColor(0xfffff4db);
            c.drawRoundRect(44,-151,547,0,28,28,fill);
            fill.setColor(0xff1248ed);
            c.drawRoundRect(44,-183,245,-121,26,26,fill);
            c.drawRect(44,-149,245,-121,fill);
        }
        fill.setTextAlign(Paint.Align.CENTER);
        fill.setTextSize(33);
        fill.setColor(0xffffffff);
        c.drawText("小桶子",144.5f,-141,fill);
        fill.setColor(0xff59230c);
        fill.setTextSize(22);
        fill.setTextAlign(Paint.Align.LEFT);
        c.drawText("点击桶子吸收相同颜色的沙子",79,-64,fill);
        fill.setColor(0xff1248ed);
        c.translate(518,-32+3f*(float)Math.sin((ms%820)*Math.PI/410));
        if(advance!=null){
            dest.set(-11,0,11,17);
            c.drawBitmap(advance,null,dest,brush);
        }else c.drawPath(arrow,fill);
        c.restoreToCount(state);
    }
}
