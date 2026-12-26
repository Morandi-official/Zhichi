package cn.twoplay.arcade;

import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;

/** Skin for the live Unity settings card. Only Unity reads and changes each
 * setting and opens its own clear confirmation and surrender dialogs. */
final class SandSettings {
    private static final int CLOSE=3, CLEAR=4, EXIT=5, CONTINUE=6;
    private static final String[] LABELS={"音乐","音效","振动"};
    private static final String[] NAMES={"bg","close","music_off","music_on","sfx_off","sfx_on",
        "vibrate_off","vibrate_on","exit","continue","line","list","arrow"};
    private final View host;
    private final SandMenu.Actions actions;
    private final Bitmap[] tiles=new Bitmap[NAMES.length];
    private final Rect src=new Rect();
    private final RectF dst=new RectF();
    private final Paint slice=new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint art=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private int mask,down=-1,pointer=-1,bounce=-1;
    private long released,opened;
    private boolean missing;
    private String version;

    SandSettings(View parent,SandMenu.Actions actions){
        host=parent;
        this.actions=actions;
        ink.setTextAlign(Paint.Align.CENTER);
        ink.setTypeface(Typeface.DEFAULT_BOLD);
        ink.setStrokeJoin(Paint.Join.ROUND);
    }

    boolean warm(){
        if(missing)return false;
        if(tiles[0]!=null)return true;
        Context context=host.getContext();
        Resources r=host.getResources();
        String pkg=context.getPackageName();
        try{
            BitmapFactory.Options options=new BitmapFactory.Options();
            options.inScaled=false;
            for(int i=0;i<NAMES.length;i++){
                int id=r.getIdentifier("sand_set_"+NAMES[i],"drawable",pkg);
                if(id!=0)tiles[i]=BitmapFactory.decodeResource(r,id,options);
                if(tiles[i]==null)throw new Resources.NotFoundException(NAMES[i]);
            }
            if(tiles[0].getWidth()!=627||tiles[0].getHeight()!=318)
                throw new Resources.NotFoundException("sand_set_bg");
        }catch(RuntimeException|OutOfMemoryError unsupported){
            missing=true;
            release();
            return false;
        }
        try{
            String name=context.getPackageManager().getPackageInfo(pkg,0).versionName;
            if(name!=null&&!name.isEmpty())version="v"+name;
        }catch(PackageManager.NameNotFoundException|RuntimeException ignored){}
        return true;
    }

    Bitmap frame(){return tiles[0];}
    Bitmap cross(){return tiles[1];}
    Bitmap amber(){return tiles[8];}
    Bitmap green(){return tiles[9];}

    void release(){
        hide();
        java.util.Arrays.fill(tiles,null);
    }
    void show(int bits){
        if(bits<16||bits>31||!warm()){hide();return;}
        if(mask==bits)return;
        if(((mask^bits)&24)!=0){
            down=pointer=bounce=-1;
            opened=SystemClock.uptimeMillis();
        }
        mask=bits;
        host.invalidate();
    }
    void hide(){
        if(mask==0)return;
        mask=0;
        down=pointer=bounce=-1;
        host.invalidate();
    }
    private boolean playing(){return (mask&8)!=0;}
    private float scale(){return Math.min(host.getWidth()/750f,host.getHeight()/1334f);}
    private void image(Canvas c,int index,float x,float y,float w,float h){
        dst.set(x-w/2,y-h/2,x+w/2,y+h/2);
        c.drawBitmap(tiles[index],null,dst,art);
    }
    private void strip(Canvas c,int from,int to,float top,float bottom){
        src.set(0,from,627,to);
        dst.set(42,top,708,bottom);
        c.drawBitmap(tiles[0],src,dst,slice);
    }
    private void row(Canvas c){
        // One local action. Never advertise the original cloud or ad
        // preferences, which do not exist in this offline edition.
        float radius=119;
        src.set(0,0,40,70);dst.set(-radius,-40,46-radius,40);
        c.drawBitmap(tiles[11],src,dst,slice);
        src.set(40,0,440,70);dst.set(46-radius,-40,radius-46,40);
        c.drawBitmap(tiles[11],src,dst,slice);
        src.set(440,0,480,70);dst.set(radius-46,-40,radius,40);
        c.drawBitmap(tiles[11],src,dst,slice);
    }
    private void text(Canvas c,String s,float x,float y,float size,int color,int outline){
        ink.setTextSize(size);
        float baseline=y-(ink.ascent()+ink.descent())*.5f;
        if(outline!=0){
            ink.setStyle(Paint.Style.STROKE);
            ink.setStrokeWidth(5);
            ink.setColor(outline);
            c.drawText(s,x,baseline+1.5f,ink);
            ink.setStyle(Paint.Style.FILL);
        }
        ink.setColor(color);
        c.drawText(s,x,baseline,ink);
    }
    private void button(Canvas c,int id,float x,float y,float t){
        int layer=c.save();
        c.translate(x,y);
        float factor=id==down?.91f:id==bounce?1-.09f*(float)Math.cos(t*8)*(1-t)*(1-t):1;
        // The game animates the button faces in, while its underlying opaque
        // popup is already present. Keep the skin still to avoid exposed edges.
        if(id<CLOSE&&down<0&&bounce<0){
            float phase=Math.max(0,(SystemClock.uptimeMillis()-opened-id*35)/280f);
            if(phase<1)factor=1-.16f*(float)Math.cos(phase*8)*(1-phase)*(1-phase);
        }
        c.scale(factor,factor);
        if(id<CLOSE){
            image(c,2+id*2+((mask>>id)&1),0,0,138,140);
            text(c,LABELS[id],0,104,34,0xff844123,0);
        }else if(id==CLOSE){
            image(c,1,0,0,86,86);
        }else if(id==CONTINUE||id==EXIT){
            boolean exit=id==EXIT;
            image(c,exit?8:9,0,0,282,exit?157:159);
            text(c,exit?"认输":playing()?"继续游戏":"返回沙滩",0,-6,41,
                0xffffffff,exit?0xffc56600:0xff328508);
        }else{
            row(c);
            image(c,12,88,0,15,26);
            text(c,"清除数据",-10,0,30,0xffab4328,0);
        }
        c.restoreToCount(layer);
    }
    void draw(Canvas c){
        float k=scale();
        if(mask==0||k<=0)return;
        int layer=c.save();
        c.translate(host.getWidth()*.5f-375*k,host.getHeight()*.5f-667*k);
        c.scale(k,k);
        boolean board=playing();
        int offset=board?48:0;
        // Extend the opaque shoulders over the full original 630-wide panel,
        // including its shadow. Stretch only the uniform middle of the sprite.
        float top=84+offset,bottom=1168-offset;
        strip(c,0,145,top,top+145);
        strip(c,145,238,top+145,bottom-80);
        strip(c,238,318,bottom-80,bottom);
        text(c,"设置",375,top+53,51,0xffffffff,0xffb66003);
        float t=Math.min(1f,(SystemClock.uptimeMillis()-released)/200f);
        button(c,CLOSE,638,195+offset,t);
        for(int i=0;i<3;i++)button(c,i,191+184*i,board?479:396,t);
        image(c,10,375,board?690:586,494,4);
        if(board){
            button(c,EXIT,232,865,t);
            button(c,CONTINUE,518,865,t);
        }else{
            text(c,"存档保存在本机",244,712,30,0xff936342,0);
            button(c,CLEAR,502,712,t);
            button(c,CONTINUE,375,925,t);
        }
        if(version!=null)text(c,version,375,bottom-79,21,0xff936342,0);
        c.restoreToCount(layer);
        if(SystemClock.uptimeMillis()-opened<350)host.postInvalidateOnAnimation();
        if(bounce>=0){
            if(t<1)host.postInvalidateOnAnimation();
            else bounce=-1;
        }
    }

    private int hit(float px,float py){
        float k=scale();
        if(k<=0)return -1;
        float x=(px-host.getWidth()*.5f)/k+375,y=(py-host.getHeight()*.5f)/k+667;
        boolean board=playing();
        float dy=y-(board?48:0);
        if(Math.abs(x-638)<53&&Math.abs(dy-195)<53)return CLOSE;
        if(Math.abs(y-(board?506:423))<106){
            for(int i=0;i<3;i++)if(Math.abs(x-(191+184*i))<79)return i;
        }
        // Never forward the storage note or space around the clear button.
        if(!board&&Math.abs(y-712)<37&&Math.abs(x-502)<106)return CLEAR;
        if(Math.abs(y-(board?865:925))<70){
            if(board&&Math.abs(x-232)<130)return EXIT;
            if(Math.abs(x-(board?518:375))<130)return CONTINUE;
        }
        return -1;
    }
    private void press(int id){
        if(mask==0)return;
        boolean board=playing();
        // Centres of the original BeachPopupSkin listeners, in Unity units.
        float x,y;
        switch(id){
            case 0:case 1:case 2:x=562;y=(board?411:363)+110*id;break;
            case CLOSE:x=638;y=board?279:231;break;
            case CLEAR:if(board)return;x=515;y=695;break;
            case EXIT:if(!board)return;x=227;y=883;break;
            case CONTINUE:x=board?490:375;y=board?883:927;break;
            default:return;
        }
        float k=scale();
        if(k>0)actions.press(.5f+(x-375)*k/host.getWidth(),.5f+(y-667)*k/host.getHeight());
    }
    boolean back(){
        if(mask==0)return false;
        pointer=down=bounce=-1;
        press(CLOSE);
        return true;
    }
    boolean touch(MotionEvent e){
        if(mask==0)return false;
        int a=e.getActionMasked();
        if(a==MotionEvent.ACTION_DOWN){
            pointer=e.getPointerId(0);
            down=hit(e.getX(),e.getY());
            bounce=-1;
        }else if(pointer<0)return true;
        else if(a==MotionEvent.ACTION_CANCEL||e.getPointerCount()!=1||
                e.getPointerId(0)!=pointer||hit(e.getX(),e.getY())!=down){
            pointer=down=-1;
        }else if(a==MotionEvent.ACTION_UP){
            bounce=down;
            released=SystemClock.uptimeMillis();
            pointer=down=-1;
            if(bounce>=0)press(bounce);
        }
        host.invalidate();
        return true;
    }
}
