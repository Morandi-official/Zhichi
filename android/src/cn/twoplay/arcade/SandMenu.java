package cn.twoplay.arcade;

import android.content.Context;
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

/** A game-only layer. No history, saves, reimplementation of game logic or
 * synthetic progress. Unity reports which of its panels is actually active.
 * Never sample the application Window or anything above the game. */
final class SandMenu extends View {
    interface Actions {
        void chapter(int n);
        void press(float x,float y);
        void social(int n);
        void layer(Bitmap b);
    }
    private final Actions actions;
    private final SandAlbum album;
    private final SandBeach beach;
    private int page, mask, pressed=-1;
    private boolean settings, more, active, stream;
    private final RectF box=new RectF();
    private final Rect source=new Rect();
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final String[] labels={"音乐","音效","震动"};
    private final Bitmap[] art=new Bitmap[13];
    private long lastMirror;
    private final Bitmap[] layers=new Bitmap[2];
    private int write;
    private boolean pending;
    private final Runnable update=()->{pending=false;invalidate();};
    SandMenu(Context context,Actions actions){
        super(context);
        this.actions=actions;
        setClickable(false);
        setFocusable(false);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        album=new SandAlbum(this,actions::chapter);
        beach=new SandBeach(this,i->{
            if(i<=2)actions.social(i);
            else actions.press(SandBeach.x(i),fraction(1334f*SandBeach.y(i)));
        });
        ink.setTypeface(Typeface.DEFAULT_BOLD);
        ink.setTextAlign(Paint.Align.CENTER);
        String[] ids={"bg","close","music_off","music_on","sfx_off","sfx_on","vibrate_off","vibrate_on",
            "exit","continue","line","list","arrow"};
        for(int i=0;i<ids.length;i++){
            int id=getResources().getIdentifier("sand_set_"+ids[i],"drawable",context.getPackageName());
            if(id!=0)art[i]=BitmapFactory.decodeResource(getResources(),id);
        }
        setVisibility(INVISIBLE);
    }
    void scene(int next,int cleared,int bits){
        boolean panel=next==0&&(bits&16)!=0&&art[0]!=null;
        if(!panel||!settings)more=false;
        if(panel!=settings||next!=page){
            pressed=-1;
            actions.layer(null);
        }
        page=next;mask=bits;settings=panel;
        if(page==2)album.show(cleared);else album.hide();
        if(page==1)beach.show(bits);else beach.hide();
        present();
    }
    void display(boolean on,boolean cast){
        active=on;
        if(stream!=cast){stream=cast;lastMirror=0;}
        present();
    }
    private void present(){
        boolean on=active&&(page>0||settings&&!more);
        if(!on||!stream){
            actions.layer(null);layers[0]=layers[1]=null;
            removeCallbacks(update);pending=false;
        }
        setVisibility(on?VISIBLE:INVISIBLE);
        invalidate();
    }
    void close(){
        scene(0,0,0);display(false,false);
    }
    boolean back(){
        if(!active)return false;
        if(settings&&!more){pressSetting(4);return true;}
        return page==2&&album.back();
    }
    private void rect(float x,float y,float w,float h){box.set(x-w*.5f,y-h*.5f,x+w*.5f,y+h*.5f);}
    private void image(Canvas c,int which,float x,float y,float w,float h){
        if(art[which]==null)return;
        rect(x,y,w,h);
        c.drawBitmap(art[which],null,box,ink);
    }
    private void text(Canvas c,String s,float x,float y,float size,boolean light){
        ink.setTextSize(size);
        ink.setStrokeJoin(Paint.Join.ROUND);
        float line=y-(ink.ascent()+ink.descent())*.5f;
        if(light){
            ink.setStyle(Paint.Style.STROKE);ink.setStrokeWidth(5f);ink.setColor(0xff763512);
            c.drawText(s,x,line,ink);ink.setStyle(Paint.Style.FILL);
        }
        ink.setColor(light?0xffffffff:0xff834221);
        c.drawText(s,x,line,ink);
    }
    private void segment(Canvas c,int a,int b,float y1,float y2){
        source.set(0,a,627,b);box.set(61.5f,y1,688.5f,y2);
        c.drawBitmap(art[0],source,box,ink);
    }
    private boolean board(){return (mask&8)!=0;}
    private void popup(Canvas c){
        boolean play=board();
        // Mask just the generated settings card. Retain its modal backdrop.
        float top=play?206:155,bottom=play?1080:1134;
        ink.setColor(0xff257ad5);
        box.set(54,top+61,696,bottom);
        c.drawRoundRect(box,52,52,ink);
        segment(c,0,145,top,top+145);
        segment(c,145,238,top+145,bottom-80);
        segment(c,238,318,bottom-80,bottom);
        text(c,"设置",375,top+55,49,true);
        image(c,1,655,top+84,pressed==4?75:86,pressed==4?75:86);
        float cy=play?526:501;
        for(int i=0;i<3;i++){
            float x=375+(i-1)*170,edge=pressed==i?122:138;
            image(c,2+i*2+((mask>>i)&1),x,cy,edge,edge+2);
            text(c,labels[i],x,cy+105,31,false);
        }
        image(c,10,375,cy+174,494,4);
        image(c,11,375,cy+247,pressed==3?459:480,70);
        image(c,12,585,cy+247,18,31);
        text(c,"更多设置",375,cy+247,29,false);
        if(play){
            image(c,8,236,913,pressed==5?256:282,pressed==5?144:157);
            text(c,"认输",236,905,42,true);
        }
        float x=play?514:375;
        image(c,9,x,play?913:966,pressed==6?256:282,pressed==6?144:159);
        text(c,play?"继续游戏":"返回沙滩",x,play?905:957,39,true);
    }
    private int target(float x,float y){
        float cy=board()?526:501;
        if(y<370&&x>560&&y>150)return 4;
        if(y>cy-85&&y<cy+138&&x>120&&x<630)return (int)((x-120)/170);
        if(Math.abs(y-cy-247)<52&&Math.abs(x-375)<244)return 3;
        if(board()&&Math.abs(y-913)<78&&Math.abs(x-236)<128)return 5;
        if(Math.abs(y-(board()?913:966))<78&&Math.abs(x-(board()?514:375))<128)return 6;
        return -1;
    }
    // Unity's canvas is width-scaled with a centred pivot, including on
    // taller phones. Keep the drawn button and its actual Unity tap aligned.
    private float fraction(float y){
        return .5f+(y-667f)*getWidth()/(750f*Math.max(1,getHeight()));
    }
    private void pressSetting(int n){
        if(n==3){more=true;present();return;}
        if(n<0||n>6||n==5&&!board())return;
        float x=n<3?562:n==4?638:n==5?227:board()?490:375;
        float y=n<3?(board()?411:363)+110*n:n==4?(board()?279:231):board()?883:927;
        actions.press(x/750f,fraction(y));
    }
    boolean touch(MotionEvent event){
        if(!active||getVisibility()!=VISIBLE||getWidth()<=0||getHeight()<=0)return false;
        float x=event.getX()*750/getWidth(),y=667f+(event.getY()-.5f*getHeight())*750f/getWidth();
        int a=event.getActionMasked();
        if(settings&&!more){
            int k=target(x,y);
            if(a==MotionEvent.ACTION_DOWN)pressed=k;
            else if(a==MotionEvent.ACTION_UP){
                int i=pressed;pressed=-1;if(i>=0&&i==k)pressSetting(i);
            }else if(a!=MotionEvent.ACTION_MOVE||k!=pressed)pressed=-1;
            invalidate();
            return true;
        }
        if(page==2)return album.touch(event);
        if(page==1)return beach.touch(event);
        return false;
    }
    private void paintMenu(Canvas c){
        if(page==2)album.draw(c);
        else if(page==1)beach.draw(c);
        else if(settings&&!more){
            float k=getWidth()/750f;
            c.save();c.translate(0,getHeight()*.5f-667f*k);c.scale(k,k);popup(c);c.restore();
        }
    }
    @Override protected void onDraw(Canvas c){
        if(!active||getWidth()==0||getHeight()==0)return;
        paintMenu(c);
        // Spectators receive the isolated in-game artwork only, composited
        // onto their existing game stream. No extra stream in solo sessions.
        if(!stream||page==3)return;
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
