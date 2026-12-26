package cn.twoplay.arcade;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The passport is a temporary view of the pictures, not a second collection.
 * The album's unlocked cells and Unity's level stay untouched until a single
 * confirmed transaction. The normal chapter grid never exposes future art.
 */
final class SandPassport {
    static final int MAX_GRANTS=10000;
    private static final int WHITE=0xffffffff,INK=0xff32344b,NAVY=0xff123674,
        GOLD=0xffffc642,COCOA=0xff824421,CREAM=0xfffff0d9;
    private static final int OFFER=1,CLOSE=2,PREV=3,NEXT=4,CANCEL=5,SPEND=6,
        JUMP=10,TILE=20,RETRY=46;
    private static final String[] CHAPTERS={"欢乐海滩","阳光草原","篝火晚会","假日派对","沙滩寻宝"};
    private static final int[] PALETTE={0xffffffff,0xff30d183,0xff46d9ff,0xff2982f4,
        0xff65392d,0xffb672fd,0xffffcaa9,0xffffdf48,0xffff525b,0xff92ef4d,0xffff7e27,
        0xff2d2d2d,0xff0c7e1c,0xff9c225e,0xff696caf,0xffd7d4ff,0xffffc5e0,0xffc5ffe4};
    private static final int PER=25, PAGES=100;
    private final View owner;
    private final SandMenu.Actions actions;
    private final SandSettings skin;
    private final Rect src=new Rect();
    private final Paint art=new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private final Paint pixels=new Paint(0);
    private final RectF dst=new RectF();
    private final Path seal=new Path();
    private final LinearGradient blue=new LinearGradient(0,0,0,128,0xff0c79f5,0xff38baff,Shader.TileMode.CLAMP);
    // The loader has no worker until the first ticket is opened. Stop decoding
    // stale pages when the user flips quickly, releases the view or goes back.
    private static final ExecutorService LOADER=Executors.newSingleThreadExecutor(r->{
        Thread t=new Thread(r,"SandPassArt");t.setDaemon(true);return t;
    });
    private static final class Sheet {
        final Bitmap[] art=new Bitmap[PER];
        final String[] names=new String[PER];
        final String[] numbers=new String[PER];
        final boolean[] hard=new boolean[PER];
    }
    private Sheet sheet;
    private volatile int request;
    private int tickets,nextSerial,page=-1,selected=-1,base,pressed,pointer=-1,width,height;
    private float x0,y0;
    private boolean owning,dragged,loading,failed,waiting;
    private String hint;
    private long hintUntil;

    SandPassport(View host,SandMenu.Actions actions,SandSettings skin){
        this.skin=skin;
        this.owner=host;
        this.actions=actions;
        ink.setTypeface(Typeface.DEFAULT_BOLD);
        ink.setTextAlign(Paint.Align.CENTER);
        ink.setStrokeJoin(Paint.Join.ROUND);
        for(int i=0;i<10;i++){
            float r=i%2==0?15:7.5f;
            double a=Math.PI*(i*.2-.5);
            float x=(float)Math.cos(a)*r,y=(float)Math.sin(a)*r;
            if(i==0)seal.moveTo(x,y);else seal.lineTo(x,y);
        }
        seal.close();
    }
    void available(int total,int used){
        // A top-up changes the balance only. The saved Unity receipt chooses
        // the next serial, including when it predates this version.
        tickets=total<=MAX_GRANTS&&used>=0&&used<total?total-used:0;
        nextSerial=tickets>0?used+1:0;
        if(tickets==0)hide();
        owner.invalidate();
    }
    boolean open(){return page>=0;}
    void cancel(){
        owning=dragged=false;
        pressed=0;pointer=-1;
    }
    void hide(){
        cancel();
        ++request;
        sheet=null;
        page=selected=-1;
        loading=failed=waiting=false;
        hint=null;
        owner.invalidate();
    }
    boolean back(){
        if(!open())return false;
        if(waiting)return true;
        if(selected>=0){selected=-1;cancel();owner.invalidate();}
        else hide();
        return true;
    }
    boolean finish(boolean spent){
        if(!waiting)return false;
        waiting=false;
        if(spent){hide();return true;}
        selected=-1;
        note("未能确认选关，请重新打开收藏");
        return false;
    }
    private void note(String message){
        hint=message;
        hintUntil=SystemClock.uptimeMillis()+2000;
        owner.postInvalidateDelayed(2000);
        owner.invalidate();
    }

    // Use the gallery palette and web/sand/grains.js orientation (column major).
    // A full 25-picture page occupies 625 KiB. No all-level pixel cache.
    static int[] raster(String map)throws IOException{
        if(map.length()!=6400)throw new IOException();
        int[] data=new int[6400];
        for(int x=0;x<80;x++)for(int y=0;y<80;y++){
            int c=map.charAt(80*x+y)-'A';
            if(c<0||c>=PALETTE.length)throw new IOException();
            data[80*y+x]=PALETTE[c];
        }
        return data;
    }
    private Sheet read(int page,int sequence)throws Exception{
        try(InputStream in=owner.getContext().getAssets().open("sand/levels/"+page+".json");
            ByteArrayOutputStream buf=new ByteArrayOutputStream(200000)){
            if(in==null)throw new IOException();
            byte[] chunk=new byte[8192];
            for(int len;(len=in.read(chunk))>=0;){
                if(sequence!=request)return null;
                if(buf.size()+len>1048576)throw new IOException();
                buf.write(chunk,0,len);
            }
            JSONArray list=new JSONArray(new String(buf.toByteArray(),StandardCharsets.UTF_8));
            if(list.length()!=PER)throw new IOException();
            Sheet out=new Sheet();
            for(int i=0;i<PER;i++){
                if(sequence!=request)return null;
                JSONObject entry=list.getJSONObject(i);
                int level=entry.getInt("id");
                if(level!=page*PER+i+1)throw new IOException();
                out.names[i]=entry.getString("name");
                out.hard[i]=entry.optBoolean("hard");
                out.numbers[i]=Integer.toString(level);
                out.art[i]=Bitmap.createBitmap(raster(entry.getString("map")),80,80,Bitmap.Config.ARGB_8888);
            }
            return out;
        }
    }
    private void load(int target){
        if(target<0||target>=PAGES||waiting)return;
        final int sequence=++request;
        page=target;selected=-1;hint=null;
        sheet=null;loading=true;failed=false;
        owner.invalidate();
        LOADER.execute(()->{
            if(sequence!=request)return;
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
            Sheet result;
            try{result=read(target,sequence);}
            catch(Exception|OutOfMemoryError err){result=null;}
            if(sequence!=request)return;
            final Sheet loaded=result;
            owner.post(()->{
                if(sequence!=request||target!=page)return;
                sheet=loaded;
                loading=false;failed=loaded==null;
                owner.invalidate();
            });
        });
    }
    private float scale(){return Math.min(owner.getWidth()/750f,owner.getHeight()/1334f);}
    private float span(){return Math.min(owner.getWidth()/scale()-32,938);}
    // Leave the WebView's floating menu (and its touch slop) clear.
    // Only the chapter tabs share its vertical band, not the 5x5 tiles.
    private float tabs(){return Math.min(span(),owner.getWidth()/scale()-142);}
    private float row(){return Math.min((owner.getHeight()/scale()-493)/5,span()/5+64);}
    private float top(){return (owner.getHeight()/scale()-row()*5)*.5f-5;}
    private int hit(float x,float y){
        if(!open())return Math.abs(x-261)<94&&Math.abs(y-182)<44?OFFER:0;
        float sw=span(),h=owner.getHeight()/scale(),half=sw*.5f;
        if(waiting)return 0;
        if(selected>=0){
            float dy=y-h*.5f;
            if(Math.abs(dy-243)<67){
                if(Math.abs(x+145)<128)return CANCEL;
                if(Math.abs(x-145)<128)return SPEND;
            }
            return 0;
        }
        if(Math.abs(x-half+56)<59&&Math.abs(y-76)<54)return CLOSE;
        float l=x+half;
        if(Math.abs(y-185)<51&&l>=0&&l<tabs())return JUMP+(int)(l*5/tabs());
        if(Math.abs(y-h+87)<65){
            if(Math.abs(x+half-112)<120&&page>0)return PREV;
            if(Math.abs(x-half+112)<120&&page<PAGES-1)return NEXT;
        }
        if(failed&&Math.abs(y-h/2)<65&&Math.abs(x)<166)return RETRY;
        if(sheet!=null&&l>=0&&l<sw&&y>=top()&&y<top()+5*row())
            return TILE+5*(int)((y-top())/row())+(int)(l*5/sw);
        return 0;
    }
    private void act(int id,int cleared){
        if(id==OFFER)load(Math.min(PAGES-1,cleared/PER));
        else if(id==CLOSE||id==CANCEL)back();
        else if(id==PREV)load(page-1);
        else if(id==NEXT)load(page+1);
        else if(id==RETRY)load(page);
        else if(id>=JUMP&&id<JUMP+5)load((id-JUMP)*20);
        else if(id>=TILE&&id<TILE+PER&&sheet!=null){
            int level=page*PER+id-TILE+1;
            if(level<=cleared)note("这幅作品已收集，不会重复获得奖励");
            else if(level==cleared+1)note("这是当前关卡，返回主页即可开始");
            else{selected=id-TILE;base=cleared;hint=null;}
        }else if(id==SPEND&&selected>=0&&!waiting){
            int level=page*PER+selected+1;
            if(cleared!=base||level<=cleared+1){selected=-1;note("进度已变化，请重新选择");return;}
            waiting=true;
            actions.travel(level,base,nextSerial);
        }
        owner.invalidate();
    }
    boolean touch(MotionEvent e,int cleared){
        int a=e.getActionMasked();
        float k=scale();
        if(k<=0||tickets==0)return false;
        float x=(e.getX()-owner.getWidth()*.5f)/k,y=e.getY()/k;
        if(a==MotionEvent.ACTION_DOWN){
            cancel();pressed=hit(x,y);
            if(pressed==0&&!open())return false;
            pointer=e.getPointerId(0);
            owning=true;x0=x;y0=y;
            width=owner.getWidth();height=owner.getHeight();
            owner.invalidate();
        }else if(!owning)return false;
        if(a==MotionEvent.ACTION_CANCEL||e.getPointerCount()!=1||pointer!=e.getPointerId(0)||
                width!=owner.getWidth()||height!=owner.getHeight()){
            cancel();owner.invalidate();return true;
        }
        if(Math.abs(x-x0)>19||Math.abs(y-y0)>19){dragged=true;pressed=0;}
        if(a==MotionEvent.ACTION_UP){
            int id=pressed;
            boolean swipe=dragged&&open()&&selected<0&&y0>=225&&y0<height/k-170&&
                Math.abs(x-x0)>63&&Math.abs(x-x0)>Math.abs(y-y0)*1.5f;
            cancel();
            if(swipe)load(page+(x<x0?1:-1));
            else if(id>0&&hit(x,y)==id)act(id,cleared);
            owner.invalidate();
        }else if(dragged)owner.invalidate();
        return true;
    }
    private void paint(int color){
        ink.setStyle(Paint.Style.FILL);ink.setShader(null);ink.setColor(color);
    }
    private void box(Canvas c,float x,float y,float w,float h,float radius,int fill){
        paint(fill);c.drawRoundRect(x-w/2,y-h/2,x+w/2,y+h/2,radius,radius,ink);
    }
    private void text(Canvas c,String s,float x,float y,float size,int color,int outline){
        paint(color);ink.setTextSize(size);
        float baseline=y-(ink.ascent()+ink.descent())*.5f;
        if(outline!=0){
            ink.setStyle(Paint.Style.STROKE);ink.setStrokeWidth(size*.14f);
            ink.setColor(outline);c.drawText(s,x,baseline+1,ink);
            paint(color);
        }
        c.drawText(s,x,baseline,ink);
    }
    private void image(Canvas c,int index,float x,float y,float side){
        float half=side/2;
        dst.set(x-half,y-half,x+half,y+half);
        c.drawBitmap(sheet.art[index],null,dst,pixels);
    }
    private void ticket(Canvas c){
        int save=c.save();c.translate(261,182);
        if(pressed==OFFER)c.scale(.95f,.95f);
        box(c,0,4,178,67,19,0xff1d1b32);box(c,0,1,178,67,19,0xffd2790b);
        box(c,0,-2,176,65,19,WHITE);box(c,0,-2,168,57,15,GOLD);
        paint(INK);c.drawCircle(-90,0,10,ink);c.drawCircle(90,0,10,ink);
        text(c,"选关券 ×"+tickets,0,-2,tickets>=1000?20:tickets>=100?23:27,COCOA,0);
        c.restoreToCount(save);
    }
    private void pill(Canvas c,int id,String caption,float x,float y,float w,boolean primary,boolean active){
        int save=c.save();c.translate(x,y);
        if(pressed==id)c.scale(.95f,.95f);
        if((id==CANCEL||id==SPEND)&&skin.frame()!=null){
            dst.set(-w/2,-59,w/2,59);
            c.drawBitmap(primary?skin.green():skin.amber(),null,dst,art);
            text(c,caption,0,-5,33,WHITE,primary?0xff328508:0xffc56600);
            c.restoreToCount(save);
            return;
        }
        int stroke=!active?0xff79839b:primary?0xff287b08:0xff004eb2;
        box(c,0,5,w,99,36,0x44000000);
        box(c,0,0,w,99,36,active?WHITE:0xff8894ad);
        box(c,0,0,w-10,89,31,stroke);
        box(c,0,-5,w-15,78,28,!active?0xff79839b:primary?0xff75d900:0xff2198fa);
        box(c,0,-33,w-65,7,3,0x58ffffff);
        text(c,caption,0,-3,33,WHITE,stroke);
        c.restoreToCount(save);
    }
    private void strip(Canvas c,int a,int b,float top,float bottom){
        src.set(0,a,627,b);dst.set(-325,top,325,bottom);
        c.drawBitmap(skin.frame(),src,dst,art);
    }
    private void confirm(Canvas c){
        int level=page*PER+selected+1,extra=level-base-1;
        int save=c.save();c.translate(0,owner.getHeight()/scale()/2);
        c.drawColor(0xb411132a);
        if(skin.warm()){
            strip(c,0,145,-369,-224);strip(c,145,238,-224,278);
            strip(c,238,318,278,358);
        }else{
            box(c,0,15,624,682,58,0xff083b82);box(c,0,7,624,682,58,0xff289fff);
            box(c,0,7,599,658,49,CREAM);box(c,0,-306,428,99,40,0xffd46a09);
            box(c,0,-313,428,99,40,GOLD);
        }
        text(c,"前往第 "+level+" 关",0,-316,39,WHITE,0xffb66003);
        box(c,0,-120,200,200,25,WHITE);
        image(c,selected,0,-120,182);
        text(c,sheet.names[selected],0,12,34,COCOA,0);
        text(c,"补齐前面未通过的 "+extra+" 关",0,68,31,COCOA,0);
        text(c,"+"+(extra*100)+" 金币",0,119,40,GOLD,COCOA);
        text(c,"消耗 1 张选关券，更新后无法撤销",0,171,25,0xff985733,0);
        if(waiting)text(c,"正在保存…",0,242,31,NAVY,0);
        else{
            pill(c,CANCEL,"再看看",-145,249,244,false,true);
            pill(c,SPEND,"确认使用",145,249,244,true,true);
        }
        c.restoreToCount(save);
    }
    private void tile(Canvas c,int i,int cleared,float width,float row){
        int state=c.save();
        c.translate((i%5-2)*width,top()+(i/5+.5f)*row);
        if(pressed==TILE+i)c.scale(.94f,.94f);
        int level=page*PER+i+1;
        float side=Math.min(width-24,row-46);
        boolean complete=level<=cleared,current=level==cleared+1;
        int rim=current?0xff46fc7a:complete?0xff52cefa:GOLD;
        box(c,0,3,side+17,side+42,18,0xff172039);
        box(c,0,0,side+17,side+42,18,rim);
        box(c,0,0,side+9,side+34,15,CREAM);
        image(c,i,0,-10,side);
        box(c,0,side/2+4,side+4,29,14,current?0xff23ad57:complete?0xff147dce:0xffec930e);
        text(c,sheet.numbers[i],0,side/2+3,23,WHITE,0);
        if(sheet.hard[i]){
            c.translate(side/2-7,-side/2);
            paint(0xfff0730a);c.drawCircle(0,0,17,ink);
            paint(WHITE);c.drawPath(seal,ink);
        }
        c.restoreToCount(state);
    }
    void draw(Canvas c,int cleared){
        if(tickets==0)return;
        float k=scale();
        if(k<=0)return;
        int save=c.save();c.translate(owner.getWidth()*.5f,0);c.scale(k,k);
        if(!open()){
            ticket(c);c.restoreToCount(save);return;
        }
        float w=span(),half=w/2,h=owner.getHeight()/k,full=owner.getWidth()/k;
        c.drawColor(INK);
        paint(WHITE);ink.setShader(blue);c.drawRoundRect(-full/2,0,full/2,128,0,0,ink);
        box(c,0,129,full,8,0,GOLD);
        int chapter=page/20;
        text(c,"选关图鉴",0,72,51,WHITE,NAVY);
        text(c,"剩余 "+tickets+" 张",112-half,76,tickets>=1000?22:30,WHITE,NAVY);
        paint(GOLD);c.drawCircle(half-56,76,43,ink);
        paint(pressed==CLOSE?0xffb0371b:0xfff23a22);c.drawCircle(half-56,76,37,ink);
        text(c,"×",half-56,72,59,WHITE,0);
        float tab=tabs()/5;
        for(int i=0;i<5;i++){
            float x=(i+.5f)*tab-half;
            box(c,x,185,tab-8,70,21,chapter==i?GOLD:0xff48547b);
            text(c,CHAPTERS[i],x,184,Math.min(26,(tab-20)/4),chapter==i?COCOA:WHITE,0);
        }
        if(sheet!=null)for(int i=0;i<PER;i++)tile(c,i,cleared,w/5,row());
        else if(loading)text(c,"正在打开画册…",0,h/2,30,WHITE,0);
        else if(failed)pill(c,RETRY,"重新加载",0,h/2,270,false,true);
        if(hint!=null&&SystemClock.uptimeMillis()<hintUntil)
            text(c,hint,0,h-193,26,GOLD,0);
        else text(c,"选择目标关卡，确认后才会消耗选关券",0,h-193,26,WHITE,0);
        pill(c,PREV,"上一页",112-half,h-87,212,false,page>0);
        pill(c,NEXT,"下一页",half-112,h-87,212,false,page<PAGES-1);
        text(c,(page+1)+" / 100",0,h-87,32,WHITE,0);
        if(selected>=0&&sheet!=null)confirm(c);
        c.restoreToCount(save);
    }
}
