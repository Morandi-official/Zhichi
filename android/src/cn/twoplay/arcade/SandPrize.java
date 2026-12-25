package cn.twoplay.arcade;

import android.graphics.*;
import android.os.SystemClock;
import android.view.View;

/** Decoration only. Never consumes a tap or draws an item, quantity, wallet
 * or claimed marker. All seven rewards and the shop's Spine effects stay
 * visible through this layer, including in the spectator's composition. */
final class SandPrize {
    private final View host;
    private final SandSettings skin;
    private final ColorMatrixColorFilter disabled=new ColorMatrixColorFilter(new float[]{
        .16f,.48f,.06f,0,13, .18f,.52f,.06f,0,23, .19f,.55f,.07f,0,27, 0,0,0,1,0});
    private final Paint sprite=new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private final Rect source=new Rect();
    private final RectF dst=new RectF();
    private final Path window=new Path(),glint=new Path();
    private final LinearGradient gold=new LinearGradient(0,0,0,32,0xffffe16b,0xffff9b13,Shader.TileMode.CLAMP);
    private static final String[] DAYS={"第 1 天","第 2 天","第 3 天","第 4 天","第 5 天","第 6 天","第 7 天"};
    private int mode;
    private String action;
    private long start;
    SandPrize(View host,SandSettings skin){
        this.host=host;
        this.skin=skin;
        ink.setTextAlign(Paint.Align.CENTER);
        ink.setStrokeJoin(Paint.Join.ROUND);
        ink.setTypeface(Typeface.DEFAULT_BOLD);
        window.addRoundRect(-307,-388,307,484,31,31,Path.Direction.CW);
        glint.moveTo(0,-1);
        glint.quadTo(.09f,-.15f,.76f,0);
        glint.quadTo(.09f,.15f,0,1);
        glint.quadTo(-.09f,.15f,-.76f,0);
        glint.quadTo(-.09f,-.15f,0,-1);
        glint.close();
    }
    void show(int mask){
        if(mode==mask)return;
        mode=mask;
        start=SystemClock.uptimeMillis();
        action=mode>=5&&mode<=11?"领取"+DAYS[mode-5]+"奖励":null;
    }
    private void strip(Canvas c,int a,int b,float top,float bottom){
        source.set(0,a,627,b);
        dst.set(-354,top,354,bottom);
        c.drawBitmap(skin.frame(),source,dst,sprite);
    }
    private void image(Canvas c,Bitmap art,float x,float y,float w,float h){
        dst.set(x-w*.5f,y-h*.5f,x+w*.5f,y+h*.5f);
        c.drawBitmap(art,null,dst,sprite);
    }
    private void text(Canvas c,String s,float x,float y,float size,int fg,int stroke){
        ink.setTextSize(size);
        float base=y-(ink.ascent()+ink.descent())*.5f;
        if(stroke!=0){
            ink.setColor(stroke);
            ink.setStrokeWidth(5);ink.setStyle(Paint.Style.STROKE);
            c.drawText(s,x,base+1.5f,ink);
            ink.setStyle(Paint.Style.FILL);
        }
        ink.setColor(fg);c.drawText(s,x,base,ink);
    }
    private void button(Canvas c,String s,float y,float w,float h,float font){
        image(c,skin.green(),0,y,w,h);
        text(c,s,0,y-4,font,Color.WHITE,0xff34800f);
    }
    private void day(Canvas c,int i){
        boolean wide=i==6,today=i==mode-5;
        float x=wide?0:(i%3-1)*199,y=wide?204:i<3?-214:15;
        float w=wide?291:90.5f,h=wide?74:104;
        ink.setStyle(Paint.Style.STROKE);
        ink.setStrokeWidth(today?7:4);
        ink.setColor(today?0xffff8b08:0xff60adf3);
        c.drawRoundRect(x-w,y-h,x+w,y+h,22,22,ink);
        ink.setStyle(Paint.Style.FILL);
        float tx=wide?-198:x,ty=y-h+30;
        c.save();
        c.translate(tx,ty-17);
        ink.setShader(gold);
        c.drawRoundRect(-71,0,71,34,17,17,ink);
        ink.setShader(null);
        text(c,DAYS[i],0,17,23,0xff87390d,0);
        c.restore();
    }
    private void calendar(Canvas c){
        c.save();
        c.clipOutPath(window);
        strip(c,0,145,-607,-462);
        strip(c,145,238,-462,472);
        strip(c,238,318,472,552);
        c.restore();
        text(c,"每日签到",0,-549,50,Color.WHITE,0xffa84a06);
        image(c,skin.cross(),271,-463,86,86);
        if(mode<4)return;
        for(int i=0;i<7;i++)day(c,i);
        if(action!=null)button(c,action,353,467,135,37);
        else if(mode==4){
            // Unity confirmed both a claimed tile and a disabled button.
            // Keep its silhouette and use slate instead of an active green.
            sprite.setColorFilter(disabled);
            image(c,skin.green(),0,353,467,135);
            sprite.setColorFilter(null);
            text(c,"今日已领取",0,349,37,Color.WHITE,0xff435972);
        }
    }
    private void sparkle(Canvas c,float x,float y,float size){
        c.save();c.translate(x,y);c.scale(size,size);
        ink.setColor(0xffffc22d);
        c.drawPath(glint,ink);
        c.scale(.59f,.69f);
        ink.setColor(0xfffff9d9);
        c.drawPath(glint,ink);
        c.restore();
    }
    private void reward(Canvas c){
        // Keep the original title, multi-item layouts, animated light rays
        // and exact quantity label. Put decoration outside their bounds.
        long age=SystemClock.uptimeMillis()-start;
        float t=Math.min(1f,age/1080f);
        for(int i=0;i<10;i++){
            double a=i*Math.PI/5+.06*Math.sin(t*Math.PI);
            float pulse=(float)Math.sin(t*Math.PI*(i%2+1));
            float r=259+(i%3)*12+20*pulse;
            sparkle(c,r*(float)Math.cos(a),-71+r*.84f*(float)Math.sin(a),
                    (i%2==0?21:13)*(1+.4f*pulse));
        }
        button(c,"点击继续",473,358,139,39);
        if(t<1)host.postInvalidateOnAnimation();
    }
    void draw(Canvas c){
        if(mode<2||mode>11)return;
        float k=Math.min(host.getWidth()/750f,host.getHeight()/1334f);
        int save=c.save();
        c.translate(host.getWidth()*.5f,host.getHeight()*.5f);
        c.scale(k,k);
        if(mode==2)reward(c);
        else calendar(c);
        c.restoreToCount(save);
    }
}
