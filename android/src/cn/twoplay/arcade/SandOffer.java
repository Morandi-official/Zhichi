package cn.twoplay.arcade;

import android.graphics.*;
import android.view.MotionEvent;
import java.util.function.IntConsumer;

/**
 * The level, shop and inventory remain owned by Unity. This sheet draws on
 * the same layer as Settings, including the spectator composition. No window
 * focus change, Activity pause, or second Android dialog during a checkout.
 */
final class SandOffer {
    private static final int WHITE=0xffffffff, BROWN=0xff8b4219;
    private static final int CLOSE=1, NO=2, YES=3;
    private final SandMenu owner;
    private final SandSettings skin;
    private final Paint image=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private final Rect src=new Rect();
    private final RectF rect=new RectF();
    private Bitmap coins;
    private IntConsumer reply;
    private String title,costLabel,balance,change,hint;
    private int due,down,pointer=-1,width,height;
    private final Runnable expire=()->clearNote();

    SandOffer(SandMenu owner,SandSettings skin){
        this.owner=owner;this.skin=skin;
        paint.setTextAlign(Paint.Align.CENTER);
        paint.setTypeface(Typeface.DEFAULT_BOLD);
        paint.setStrokeJoin(Paint.Join.ROUND);
    }
    boolean blocking(){return reply!=null;}
    boolean visible(){return blocking()||hint!=null;}
    boolean show(String name,String data,int price,IntConsumer answer){
        if(reply!=null||name==null||name.isEmpty()||name.length()>10||data==null||
           answer==null||!data.matches("[0-9]{1,7},[1-9][0-9]{0,3}"))return false;
        int comma=data.indexOf(',');
        int gold=Integer.parseInt(data.substring(0,comma));
        int cost=Integer.parseInt(data.substring(comma+1));
        // Only actual items and in-level rescues have a coin checkout.
        // A reward event is never a valid transaction.
        if(cost==20||name.contains("奖励")||price!=(gold>=cost?cost:0)||!skin.warm())return false;
        owner.removeCallbacks(expire);
        hint=null;title=name;due=price;
        if(coins==null)coins=SandPrize.story(owner,"jbi-001");
        costLabel=cost+" 金币";
        balance="已有 "+gold+" 金币";
        change=price>0?"兑换后剩余 "+(gold-cost)+" 金币":"还差 "+(cost-gold)+" 金币";
        reply=answer;down=0;pointer=-1;
        owner.offerChanged();
        return true;
    }
    void note(String s){
        if(reply!=null||s==null||s.isEmpty())return;
        hint=s;
        owner.removeCallbacks(expire);owner.postDelayed(expire,2100);
        owner.offerChanged();
    }
    private void clearNote(){
        if(hint!=null){hint=null;owner.offerChanged();}
    }
    void cancel(){finish(false);}
    boolean back(){
        if(reply==null)return false;
        cancel();return true;
    }
    private void finish(boolean accepted){
        IntConsumer callback=reply;
        if(callback==null)return;
        // Clear before calling into the host. Delayed UP / Back and a
        // stale service event cannot consume the same quote twice.
        int amount=accepted?due:0;
        reply=null;down=due=0;pointer=-1;
        owner.offerChanged();
        callback.accept(amount);
    }
    private float scale(){return Math.min(owner.getWidth()/750f,owner.getHeight()/920f);}
    private int hit(MotionEvent event){
        float k=scale();
        if(k<=0)return 0;
        float x=(event.getX()-owner.getWidth()*.5f)/k,y=(event.getY()-owner.getHeight()*.5f)/k;
        if(Math.abs(x-277)<58&&Math.abs(y+231)<59)return CLOSE;
        if(Math.abs(y-188)>80)return 0;
        if(due==0)return Math.abs(x)<148?NO:0;
        return Math.abs(x-145)<137?YES:Math.abs(x+145)<137?NO:0;
    }
    boolean touch(MotionEvent event){
        if(reply==null)return false;
        int action=event.getActionMasked();
        if(action==MotionEvent.ACTION_DOWN){
            width=owner.getWidth();height=owner.getHeight();
            pointer=event.getPointerId(0);down=hit(event);owner.invalidate();
        }else if(down!=0){
            if(event.getPointerCount()!=1||event.getPointerId(0)!=pointer||
               width!=owner.getWidth()||height!=owner.getHeight()||
               action==MotionEvent.ACTION_CANCEL||hit(event)!=down){
                down=0;owner.invalidate();
            }else if(action==MotionEvent.ACTION_UP)finish(down==YES);
        }
        return true;
    }
    private void label(Canvas c,String text,float x,float y,float size,int fill,int border){
        paint.setTextSize(size);
        float base=y-(paint.ascent()+paint.descent())*.5f;
        if(border!=0){
            paint.setStrokeWidth(5);paint.setStyle(Paint.Style.STROKE);paint.setColor(border);
            c.drawText(text,x,base+1.5f,paint);paint.setStyle(Paint.Style.FILL);
        }
        paint.setColor(fill);c.drawText(text,x,base,paint);
    }
    private void slice(Canvas c,int from,int to,float y,float y2){
        src.set(0,from,627,to);
        rect.set(-333,y,333,y2);
        c.drawBitmap(skin.frame(),src,rect,image);
    }
    private void button(Canvas c,int id,Bitmap sprite,float x,float y,float w,float h,String caption){
        int n=c.save();
        c.translate(x,y);
        if(down==id)c.scale(.92f,.92f);
        rect.set(-w/2,-h/2,w/2,h/2);
        c.drawBitmap(sprite,null,rect,image);
        if(caption!=null)label(c,caption,0,-6,38,WHITE,id==YES||due==0?0xff328508:0xffc56600);
        c.restoreToCount(n);
    }
    void draw(Canvas c){
        float k=scale();
        if(!visible()||k<=0)return;
        int n=c.save();
        if(reply!=null)c.drawColor(0x8f201632);
        c.translate(owner.getWidth()*.5f,owner.getHeight()*.5f);
        c.scale(k,k);
        if(reply!=null){
            slice(c,0,145,-338,-193);slice(c,145,238,-193,245);slice(c,238,318,245,325);
            label(c,due>0?"确认兑换":"金币不足",0,-285,49,WHITE,0xffb66003);
            button(c,CLOSE,skin.cross(),277,-231,87,87,null);
            paint.setColor(0xfffffefd);c.drawRoundRect(-272,-164,272,98,31,31,paint);
            label(c,title,0,-119,41,BROWN,0);
            if(coins==null){
                paint.setColor(0xffffe5a3);c.drawRoundRect(-165,-80,165,-4,38,38,paint);
                label(c,costLabel,0,-43,44,0xfff58308,WHITE);
            }else{
                // Use the original coin bar's end caps. Only its solid
                // centre stretches to fit prices in the thousands.
                src.set(0,0,72,72);rect.set(-150,-86,-60,4);
                c.drawBitmap(coins,src,rect,image);
                src.set(72,0,156,72);rect.set(-60,-86,105,4);
                c.drawBitmap(coins,src,rect,image);
                src.set(156,0,192,72);rect.set(105,-86,150,4);
                c.drawBitmap(coins,src,rect,image);
                label(c,costLabel,37,-44,38,0xffab4715,0);
            }
            label(c,balance,0,29,30,0xff9e623c,0);
            label(c,change,0,69,31,due>0?0xff368127:0xffd54c26,0);
            if(due>0)button(c,NO,skin.amber(),-145,188,266,149,"取消");
            button(c,due>0?YES:NO,skin.green(),due>0?145:0,188,266,150,due>0?"确认兑换":"知道了");
        }else{
            paint.setColor(0xf81275c9);c.drawRoundRect(-310,-172,310,-78,46,46,paint);
            paint.setColor(0xff249eff);c.drawRoundRect(-305,-168,305,-86,41,41,paint);
            label(c,hint,0,-127,Math.min(34,564f/hint.length()),WHITE,0xff135a9e);
        }
        c.restoreToCount(n);
    }
}
