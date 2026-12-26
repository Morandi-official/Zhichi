"""Exercise SandAlbum, SandMenu, SandEnd, SandPassport and SandPrize with a virtual Android clock.

Run with python3 -IB tests/sand-album.py and a JDK plus tools/ecj.jar.
Fixtures record text, clipping geometry and gesture routing. No Android, GPU,
APK, Unity process, external libraries or user data are needed.
"""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[1]
android = root / "android/src/cn/twoplay/arcade"
fixtures = {
    "android.content.Context": """
import android.content.res.*;
 public class Context{public Context getApplicationContext(){return this;} public Resources getResources(){return new Resources();}
 public String getPackageName(){return "test";}
 public AssetManager getAssets(){return new AssetManager();}}
""",
    "android.content.res.Resources": """
public class Resources{public static class NotFoundException extends RuntimeException{}
 public int getIdentifier(String x,String y,String z){return x.startsWith("sand_chapter")?1:0;}}
""",
    "android.content.res.AssetManager": """
public class AssetManager{
 public static boolean missingEnd;
 public static class Sprite extends java.io.ByteArrayInputStream{
  public final String id;
  Sprite(String path){super(new byte[0]);id=path.substring(path.lastIndexOf('/')+1,path.indexOf('.'));}
 }
 public java.io.InputStream open(String s)throws java.io.IOException {
 if(missingEnd&&s.equals("sand_story/sand_end_green.png"))throw new java.io.IOException("missing settlement sprite");
 if(s.startsWith("sand_story/"))return new Sprite(s);
 if(s.startsWith("sand/levels/"))return new java.io.ByteArrayInputStream(s.getBytes(java.nio.charset.StandardCharsets.UTF_8));
 return null;}}
""",
    "org.json.JSONArray": """
public class JSONArray{
 final int page;
 public JSONArray(String path){page=Integer.parseInt(path.substring(path.lastIndexOf('/')+1,path.indexOf('.')));}
 public int length(){return 25;}
 public JSONObject getJSONObject(int i){return new JSONObject(25*page+i+1);}}
""",
    "org.json.JSONObject": """
 public class JSONObject{
  final int id;
  public JSONObject(int id){this.id=id;}
  public int getInt(String k){assert "id".equals(k);return id;}
  public String getString(String k){
   if(k.equals("name"))return "甜趣香蕉";
   assert k.equals("map");return new String(new char[6400]).replace((char)0,'A');}
  public boolean optBoolean(String k){return id%7==0;}
 }
""",
    "android.graphics.Bitmap": """
public class Bitmap{
 public enum Config{ARGB_8888}
 int w=64,h=64;
 public static final int DENSITY_NONE=0;
 public String id;
 public String head;
 public boolean dim;
 public String score="";
 public final java.util.Set<String> text=new java.util.HashSet<>();
 public void setDensity(int n){}
 public boolean covered;
 public static Bitmap createBitmap(int w,int h,Config c){Bitmap b=new Bitmap();b.w=w;b.h=h;return b;}
 public static Bitmap createBitmap(int[] colors,int w,int h,Config c){
  assert colors.length==6400&&w==80&&h==80;return createBitmap(w,h,c);}
 public int getWidth(){return w;}
 public int getHeight(){return h;}
 public void eraseColor(int color){covered=false;text.clear();score="";head=null;dim=false;}
}
""",
    "android.graphics.BitmapFactory": """
import android.content.res.*;
 public class BitmapFactory{public static Bitmap decodeStream(java.io.InputStream i){
  if(!(i instanceof AssetManager.Sprite))return new Bitmap();
  String id=((AssetManager.Sprite)i).id;
  int w,h;
  switch(id){
   case "1": w=60;h=66;break;
   case "2": w=60;h=68;break;
   case "3128": w=62;h=68;break;
   case "txk2": w=66;h=66;break;
   case "jt": w=44;h=42;break;
   case "tian": w=290;h=70;break;
   case "tli": w=194;h=70;break;
   case "jbi-001": w=192;h=72;break;
   case "sp": w=156;h=80;break;
   case "sp_2": w=156;h=80;break;
   case "sand_score": w=370;h=37;break;
   case "tanc": w=142;h=74;break;
   case "piaofen": w=440;h=100;break;
   case "settlement_bgjl": w=494;h=115;break;
   case "titou": w=331;h=64;break;
   case "titou2_prefab": w=322;h=28;break;
   case "xin101": w=258;h=58;break;
   case "combo1": w=540;h=57;break;
   case "text_combo1":w=89;h=35;break;
   default: if(id.startsWith("sand_end_")){w=h=512;}
    else if(id.startsWith("ding")){w=718;h=368;}else{assert id.startsWith("di");w=h=118;}
  }
  Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
  b.id=id;return b;
 }
 public static Bitmap decodeResource(Resources r,int i){return new Bitmap();}}
""",
    "android.graphics.Canvas": """
import java.util.*;
 public class Canvas{
public String score="";
 public Set<String> texts=new HashSet<>(),sprites=new HashSet<>();
 private Bitmap target;
 public boolean gpu;
 public Bitmap cached;
 public boolean isHardwareAccelerated(){return gpu;}
 public Canvas(){}
 public Canvas(Bitmap b){target=b;}
 public int level,railLevel;
 public boolean railCount;
 public int save(){return ++level;}
public void restore(){--level;assert level>=0;}
 public void restoreToCount(int n){assert level>=n;level=n-1;if(railLevel>level)railLevel=0;}
public String head;
 public boolean dim;
 public float lastScale,pulse;
 public void drawText(String s,float x,float y,Paint p){assert s!=null;if("1/6".equals(s))railCount=railLevel>0&&p.shade;texts.add(s);if(target!=null)target.text.add(s);}
public void drawBitmap(Bitmap b,Object src,RectF dst,Paint p){
 assert b!=null;cached=b;if(b.id!=null)sprites.add(b.id);
 if("text_combo1".equals(b.id))pulse=lastScale;
 if("sand_score".equals(b.id)){
  int col=((Rect)src).col;assert col%37==0&&col>=0&&col<370;
  score+=col/37;if(target!=null)target.score+=col/37;
 }
 if(b.id!=null&&b.id.startsWith("ding")){
  head=b.id;dim=p.shade;
  if(target!=null){target.head=head;target.dim=dim;}
 }
}
public void drawPath(Path p,Paint a){}
 public void drawColor(int c){if(target!=null)target.covered=true;}
 public void clipRect(float a,float b,float c,float d){
  if(a<=-373&&b==0&&c==-314&&d>0)railLevel=level;
 }
 public void drawCircle(float a,float b,float c,Paint p){}
 public int shield;
 public void drawRoundRect(float x,float y,float w,float h,float r,float t,Paint p){
  assert x<w&&y<h;
  if((p.color&0xffffff)==0x17223a&&x<=-315&&w>=315&&y<=-385&&h>=305)shield=p.color>>>24;
 }
 public void drawRect(float x,float y,float w,float h,Paint p){}
 public void rotate(float deg,float x,float y){}
public java.awt.geom.Path2D clip;
 public void clipPath(Path p){if(clip==null)clip=(java.awt.geom.Path2D)p.line.clone();}
 public void clipOutPath(Path p){}
 public void scale(float a,float b,float x,float y){}
 public void scale(float a,float b){lastScale=a;}
 public boolean cutBadge;
 public void clipOutRect(float x,float y,float w,float h){
  if(x<0&&w>0&&y>0)cutBadge=true;
 }
 public void translate(float a,float b){}
}
""",
    "android.graphics.Paint": """
public class Paint{public static final int ANTI_ALIAS_FLAG=1,FILTER_BITMAP_FLAG=2,SUBPIXEL_TEXT_FLAG=4;
 public enum Align{CENTER}
 public enum Join{ROUND}
 public enum Style{FILL,STROKE}
 public static class FontMetrics{public float ascent,descent;}
 public Paint(int flags){}
 public void setStyle(Style s){}
 public int color;
 public void setColor(int c){color=c;}
 public void setFakeBoldText(boolean b){}
 public void setLetterSpacing(float n){}
 public boolean shade;
 public void setColorFilter(ColorMatrixColorFilter filter){shade=filter!=null;}
 public void setTextSkewX(float n){}
 public void setTextScaleX(float n){}
 public float measureText(String s){return s.length()*20;}
 public float ascent(){return 0;}
 public float descent(){return 0;}
 public void setShader(Shader s){}
 public void setTypeface(Typeface t){}
 public void setTextAlign(Align a){}
 public void setStrokeJoin(Join t){}
 public void setStrokeWidth(float x){}
 public void setTextSize(float x){}
 public void getFontMetrics(FontMetrics fm){}}
""",
    "android.graphics.Color": "public class Color{public static final int WHITE=-1;}",
    "android.graphics.ColorMatrixColorFilter":
        "public class ColorMatrixColorFilter{public ColorMatrixColorFilter(float[] m){}}",
    "android.graphics.Rect": "public class Rect{int col;public void set(int l,int t,int r,int b){col=l;}}",
    "android.graphics.RectF": """
public class RectF{public void set(float a,float b,float c,float d){}}
""",
    "android.graphics.Typeface": """
public class Typeface{public static final int NORMAL=0;public static Typeface create(String s,int t){return new Typeface();}public static final Typeface DEFAULT_BOLD=new Typeface();}
""",
    "android.graphics.Path": """
public class Path{final java.awt.geom.Path2D.Float line=new java.awt.geom.Path2D.Float();
 public enum Direction{CW}
 public void addRoundRect(RectF a,float b,float c,Direction d){}
 public void addRoundRect(float l,float t,float r,float b,float x,float y,Direction d){}
 public void addCircle(float x,float y,float r,Direction d){}
 public void moveTo(float a,float b){line.moveTo(a,b);}
 public void lineTo(float a,float b){line.lineTo(a,b);}
 public void rewind(){line.reset();}
 public void close(){line.closePath();}
 public void quadTo(float a,float b,float c,float d){}}
""",
    "android.graphics.Shader": """
public class Shader{public enum TileMode{CLAMP}}
""",
    "android.graphics.LinearGradient": """
public class LinearGradient extends Shader{public LinearGradient(float a,float b,float c,float d,int e,int f,TileMode mode){}}
""",
    "android.os.SystemClock": """
public class SystemClock{public static long now=5000;
 public static long uptimeMillis(){return now;}}
""",
    "android.os.Process": """
public class Process{public static final int THREAD_PRIORITY_BACKGROUND=10;
 public static void setThreadPriority(int x){}}
""",
    "android.util.JsonReader": """
public class JsonReader implements java.io.Closeable{
 public JsonReader(java.io.Reader r){}
 public void close(){}
 public void beginArray(){}
 public void beginObject(){}
 public void endObject(){}
 public void skipValue(){}
 public boolean hasNext(){return false;}
 public String nextName(){return null;}
 public String nextString(){return null;}
 public int nextInt(){return 0;}
}
""",
    "android.view.View": """
import android.content.Context;
import android.graphics.Canvas;
import android.os.SystemClock;
import java.util.*;
public class View {
 public static final int VISIBLE=0,INVISIBLE=4,IMPORTANT_FOR_ACCESSIBILITY_NO=2;
 public int w,h;
 private int visibility;
 private final Map<Runnable,Long> due=new HashMap<>();
 public View(){}
 public View(Context app){}
 public Context getContext(){return new Context();}
 public int getWidth(){return w;}
 public int getHeight(){return h;}
 public void setClickable(boolean value){}
 public void setFocusable(boolean value){}
 public void setImportantForAccessibility(int flag){}
 public void setVisibility(int mode){visibility=mode;}
 public int getVisibility(){return visibility;}
 protected void onDraw(Canvas c){}
 public void invalidate(){}
 public void postInvalidateDelayed(long delay){}
 public void postInvalidateOnAnimation(){}
 public void post(Runnable cb){cb.run();}
 public boolean isShown(){return visibility==VISIBLE;}
 public boolean postDelayed(Runnable cb,long delay){due.put(cb,SystemClock.now+delay);return true;}
 public void removeCallbacks(Runnable cb){due.remove(cb);}
 public void tick(long dt){
  SystemClock.now+=dt;
  for(Runnable cb:new ArrayList<>(due.keySet())){
   if(due.getOrDefault(cb,Long.MAX_VALUE)<=SystemClock.now){due.remove(cb);cb.run();}
  }
 }
}
""",
    "android.view.ViewConfiguration": """
import android.content.*;
 public class ViewConfiguration{public static ViewConfiguration get(Context c){return new ViewConfiguration();}
 public int getScaledTouchSlop(){return 10;}}
""",
    "android.view.VelocityTracker": """
public class VelocityTracker{public static VelocityTracker obtain(){return new VelocityTracker();}
 public void addMovement(MotionEvent e){}
 public void recycle(){}
 public void computeCurrentVelocity(int t){}
 public float getYVelocity(int i){return 0;}}
""",
    "android.view.MotionEvent": """
public class MotionEvent{public static final int ACTION_MOVE=2,ACTION_DOWN=0,ACTION_UP=1,ACTION_CANCEL=3,ACTION_POINTER_DOWN=5;float x,y;int action;
 public MotionEvent(float x,float y,int a){this.x=x;this.y=y;action=a;}
 public int getPointerCount(){return 1;}
 public int getActionMasked(){return action;}
 public int findPointerIndex(int p){return p;}
 public int getPointerId(int i){return i;}
 public float getX(int i){return x;}
 public float getY(int i){return y;}
 public float getX(){return x;}
 public float getY(){return y;}}
""",
    "android.widget.OverScroller": """
import android.content.*;
 public class OverScroller{public OverScroller(Context c){}
 public void forceFinished(boolean b){}
 public boolean isFinished(){return true;}
 public void fling(int a,int b,int c,int d,int e,int f,int g,int h){}
 public boolean computeScrollOffset(){return false;}
 public int getCurrY(){return 0;}}
""",
    "cn.twoplay.arcade.Check": """
import android.view.*;
import android.graphics.*;
import android.content.Context;
import android.os.SystemClock;
import java.util.*;
public class Check{
 static View view=new View();
 static List<Integer> calls=new ArrayList<>();
 static SandAlbum a=new SandAlbum(view,calls::add);
 static float s,g,h;
 static boolean move(float x,float y,int act){return a.touch(new MotionEvent((x+g)*s,y*s,act));}
 static boolean tap(float x,float y){return move(x,y,0)&&move(x,y,1);}
 static Canvas draw(){Canvas c=new Canvas();a.draw(c);assert c.level==0;return c;}

 // Mirror SandHost.dispatch: the owner of ACTION_DOWN keeps the gesture.
 // The native tab owns its click while SandMenu merely observes UP/CANCEL.
 static class MenuCase implements SandMenu.Actions{
  final SandMenu menu=new SandMenu(new Context(),this);
  final List<Integer> chapters=new ArrayList<>();
  Bitmap layer;
  final float tabX,tabY;
  MenuCase(){
   menu.w=view.w;menu.h=view.h;
   tabX=menu.w/6f;tabY=menu.h-82*s;
   menu.scene(1,500,0);
   menu.display(true,true);
  }
  public void chapter(int n){chapters.add(n);}
  int signPress, spending, target, base, serial;
  public void travel(int level,int cleared,int seq){spending++;target=level;base=cleared;serial=seq;}
  float deliveredX,deliveredY;
  public void press(float x,float y){
   signPress++;
   deliveredX=(x-.5f)*menu.w/s;deliveredY=(y-.5f)*menu.h/s;
  }
  public void social(int n){throw new AssertionError("unexpected social control");}
  int rankCount;boolean testingRank;
  public void rank(boolean close){
   if(!testingRank||!close)throw new AssertionError("unexpected ranking control");
   rankCount++;
  }
  public void layer(Bitmap b){layer=b;}
  boolean down(float x,float y){return menu.touch(new MotionEvent(x,y,MotionEvent.ACTION_DOWN));}
  void tabDown(){assert !down(tabX,tabY):"native tab should retain the gesture";}
  void finish(int action,float x,float y){menu.observeUp(new MotionEvent(x,y,action));}
  void tabUp(){finish(MotionEvent.ACTION_UP,tabX,tabY);}
  Canvas frame(int ms){
   menu.tick(ms);
   Canvas c=new Canvas();
   if(menu.getVisibility()==View.VISIBLE)menu.onDraw(c);
   assert c.level==0;
   return c;
  }
  boolean index(int ms){return frame(ms).texts.contains("总收藏进度:500/2500");}
  boolean sign(float x,float y,int action){
   return menu.touch(new MotionEvent(menu.w*.5f+x*s,menu.h*.5f+y*s,action));
  }
  void tapPass(float x,float y){
   assert sign(x,y-h/2,0):x+" "+y;
   assert sign(x,y-h/2,1):x+" "+y;
  }
  void loaded(){
   try{
    java.lang.reflect.Field f=SandPassport.class.getDeclaredField("LOADER");
    f.setAccessible(true);
    java.util.concurrent.ExecutorService service=(java.util.concurrent.ExecutorService)f.get(null);
    service.submit(()->{}).get(5,java.util.concurrent.TimeUnit.SECONDS);
   }catch(Exception e){throw new AssertionError(e);}
  }
  void checkBatch(int total,int used){
   float w=Math.min(view.w/s-32,938),row=Math.min((h-493)/5,w/5+64),top=h/2-2*row-5;
   menu.passes(total,used);
   for(int i=0;i<total-used;i++){
    menu.scene(1,i,0);menu.scene(2,i,0);
    assert frame(0).texts.contains("选关券 ×"+(total-used-i));
    tapPass(261,182);loaded();
    int next=i+1;
    tapPass(((next%5)-2)*w/5,top+(next/5)*row);
    tapPass(145,h/2+249);tapPass(145,h/2+249);
    assert spending==i+1&&serial==used+i+1&&target==i+2&&base==i;
    menu.passResult(true);menu.passes(total,used+i+1);
   }
   assert !frame(0).texts.contains("选关券 ×1");
   menu.close();
  }
  void checkPasses(){
   float w=Math.min(view.w/s-32,938),row=Math.min((h-493)/5,w/5+64),top=h/2-2*row-5;
   menu.scene(2,0,0);
   assert !frame(0).texts.contains("选关券 ×2");
   menu.passes(2,0);
   assert frame(0).texts.contains("选关券 ×2");
   tapPass(261,182);loaded();
   assert frame(0).texts.containsAll(Arrays.asList("选关图鉴","1 / 100","1","25","剩余 2 张"));
   tapPass(-2*w/5,top);
   assert frame(0).texts.contains("这是当前关卡，返回主页即可开始");
   tapPass(-w/5,top);
   assert frame(0).texts.containsAll(Arrays.asList("前往第 2 关","+100 金币","甜趣香蕉"));
   tapPass(-145,h/2+249);
   assert !frame(0).texts.contains("确认使用")&&spending==0;
   assert sign(100,0,0)&&sign(-100,0,1);loaded();
   assert frame(0).texts.containsAll(Arrays.asList("2 / 100","26"));
   assert menu.back()&&!frame(0).texts.contains("选关图鉴");
   tapPass(261,182);
   float fifth=Math.min(w,view.w/s-142)*.9f-w/2;
   assert fifth<view.w/s/2-140;
   tapPass(fifth,185);loaded();
   assert frame(0).texts.containsAll(Arrays.asList("81 / 100","2001"));
   for(int j=0;j<19;j++)tapPass(w/2-112,h-87);
   loaded();
   assert frame(0).texts.containsAll(Arrays.asList("100 / 100","2500"));
   tapPass(w*2/5,top+4*row);
   assert frame(0).texts.containsAll(Arrays.asList("前往第 2500 关","+249900 金币"));
   assert sign(145,249,0)&&sign(145,249,3)&&spending==0;
   tapPass(145,h/2+249);tapPass(145,h/2+249);
   assert spending==1&&serial==1&&target==2500&&base==0&&signPress==0;
   assert menu.back()&&frame(0).texts.contains("正在保存…");
   menu.passResult(false);
   assert !frame(0).texts.contains("正在保存…")&&signPress==0;
   tapPass(w*2/5,top+4*row);
   tapPass(145,h/2+249);
   assert spending==2&&serial==1;
   menu.passResult(true);menu.passes(2,1);
   assert signPress==1&&Math.abs(deliveredY-h/2+82)<1&&deliveredX==0;
   assert !frame(0).texts.contains("选关图鉴");
   menu.scene(1,2002,0);menu.scene(2,2002,0);
   tapPass(261,182);loaded();
   assert frame(0).texts.containsAll(Arrays.asList("81 / 100","剩余 1 张"));
   tapPass(-2*w/5,top);
   assert frame(0).texts.contains("这幅作品已收集，不会重复获得奖励");
   tapPass(w/5,top);
   assert frame(0).texts.contains("+100 金币");
   tapPass(145,h/2+249);
   assert spending==3&&serial==2&&target==2004&&base==2002;
   menu.passResult(true);menu.passes(2,2);
   assert signPress==2&&!frame(0).texts.contains("选关券 ×1");
   menu.close();
  }
  Canvas board(String head,int level,int score,boolean dim){
   Canvas c=frame(60);
   assert head.equals(c.head)&&dim==c.dim:c.head;
   assert c.texts.contains("关卡 "+level)&&c.score.equals(Integer.toString(score)):c.texts;
   assert layer!=null&&head.equals(layer.head)&&layer.dim==dim;
   assert layer.text.contains("关卡 "+level)&&layer.score.equals(Integer.toString(score));
   return c;
  }
  void checkOffers(){
   final List<Integer> replies=new ArrayList<>();
   float k=Math.min(menu.w/750f,menu.h/920f),y=menu.h/2f+188*k;
   float yes=menu.w/2f+145*k,no=menu.w/2f-145*k;
   menu.scene(0,0,0);
   assert !menu.offer.show("本关奖励加倍","520,20",20,replies::add);
   assert !menu.offer.show("本关奖励加倍","520,160",160,replies::add);
   assert !menu.offer.show("消除道具","520,20",20,replies::add);
   assert !menu.offer.show("消除道具","520,160",0,replies::add);
   assert !menu.offer.show("消除道具","5,160",160,replies::add);
   assert !menu.offer.blocking()&&frame(60).texts.isEmpty();
   assert menu.offer.show("消除道具","520,160",160,replies::add);
   assert menu.offer.blocking()&&menu.offer.visible();
   assert !menu.offer.show("磁铁道具","8,380",0,replies::add);
   Canvas c=frame(60);
   assert c.texts.containsAll(Arrays.asList("确认兑换","消除道具","160 金币","已有 520 金币","兑换后剩余 360 金币"));
   assert layer.text.containsAll(c.texts);
   assert down(yes,y)&&menu.touch(new MotionEvent(yes,y,3))&&replies.isEmpty();
   assert down(yes,y)&&menu.touch(new MotionEvent(no,y,1))&&replies.isEmpty();
   assert down(yes,y)&&menu.touch(new MotionEvent(yes,y,1));
   assert replies.equals(Arrays.asList(160))&&!menu.offer.visible()&&!menu.back();
   assert !menu.touch(new MotionEvent(yes,y,1))&&replies.size()==1;
   assert !menu.offer.blocking()&&frame(60).texts.isEmpty()&&layer==null;
   assert menu.offer.show("消除道具","520,160",160,replies::add);
   assert down(no,y)&&menu.touch(new MotionEvent(no,y,1));
   assert replies.equals(Arrays.asList(160,0));
   assert menu.offer.show("消除道具","520,160",160,replies::add);
   assert menu.back()&&!menu.offer.visible();
   assert menu.offer.show("磁铁道具","8,380",0,replies::add);
   c=frame(60);
   assert c.texts.containsAll(Arrays.asList("金币不足","磁铁道具","还差 372 金币","知道了"));
   assert !c.texts.contains("确认兑换");
   assert down(menu.w/2f,y)&&menu.touch(new MotionEvent(menu.w/2f,y,1));
   assert replies.equals(Arrays.asList(160,0,0,0));
   menu.offer.note("操作完成");
   assert !menu.offer.blocking()&&frame(60).texts.contains("操作完成");
   assert frame(2100).texts.isEmpty()&&layer==null;
   menu.scene(3,0,0); // A shop offer must be visible to the viewer too.
   assert menu.offer.show("消除道具","520,160",160,replies::add);
   assert frame(60).texts.contains("确认兑换")&&layer.text.contains("确认兑换");
   menu.offer.cancel();menu.offer.cancel();frame(60);
   assert replies.size()==5&&layer==null;
   menu.scene(0,0,0);
   assert menu.hud(17,50,150,4,0,5000,0,-1,-1,false);
   assert menu.offer.show("消除道具","520,160",160,replies::add);
   assert board("ding4",17,150,false).texts.contains("确认兑换")&&layer.text.contains("确认兑换");
   menu.close();
   assert replies.size()==6&&replies.get(5)==0;
  }
  void checkPause(){
   menu.scene(0,0,24);
   assert menu.hud(67,16,770,0,6,1630,0,-1,-1,false);
   assert board("ding4",67,770,true).texts.contains("settings24");
   menu.scene(0,0,0);
   for(int slots:new int[]{0x40,0x41,0x44,0x160,0x173,0x88,0x45,0}){
    assert menu.hud(67,16,1023456789,0,0,1630|(slots<<16),0,-1,-1,false);
    Canvas badge=board("ding4",67,1023456789,false);
    if(slots==0||slots==0x45)assert !badge.sprites.contains("sp")&&!badge.sprites.contains("sp_2");
    else{
     String qty=(slots&15)+"/"+((slots>>4)&15);
     assert badge.sprites.contains(slots>255?"sp":"sp_2");
     assert badge.texts.contains(qty)&&layer.text.contains(qty);
    }
   }
   // Props sits in the Unity surface. Leave its centre clear, and
   // re-enable the label as soon as the same live game resumes.
   assert menu.hud(67,16,770,0,12,1630|(0x161<<16),0,-1,-1,false);
   Canvas covered=frame(100);
   assert covered.sprites.contains("sp")&&covered.railCount&&layer.text.contains("1/6");
   assert covered.railLevel==0;
   assert menu.hud(67,16,770,0,0,1630|(0x161<<16),0,-1,-1,false);
   Canvas restored=frame(100);
   assert restored.sprites.contains("sp")&&!restored.railCount&&layer.text.contains("1/6");
   // Stage and ACK artwork without showing a second level/score on
   // top of a delayed Unity frame. Keep it out of the cast layer too.
   assert menu.hud(501,23,998,3,8,2399,0,-1,-1,false);
   assert frame(90).head==null&&layer==null;
   assert menu.hud(501,23,998,3,0,2399,0,-1,-1,false);
   board("ding1",501,998,false);
   assert menu.hud(501,23,999,4,0,2399,0,-1,-1,false);
   frame(64);
   menu.scene(0,0,24);
   Canvas pause=board("ding1",501,999,true);
   assert pause.texts.contains("settings24");
   // Ignore an out-of-order reset, a later unpaused event and a stale popup.
   assert !menu.hud(0,0,0,0,0,0,0,0,0,false);
   assert menu.hud(501,24,1010,5,0,2400,0,-1,-1,false);
   assert !menu.hud(500,24,2,1,4,2400,12,100,2,false);
   menu.scene(0,0,31);frame(9000);
   Canvas changed=board("ding1",501,999,true);
   assert changed.texts.contains("settings31")&&changed.pulse==pause.pulse;
   menu.display(false,true,true);
   Canvas held=frame(80);
   assert "ding1".equals(held.head)&&held.texts.contains("settings31")&&layer==null;
   assert !menu.hud(0,0,0,0,0,0,0,0,0,false)&&!menu.back();
   assert "ding1".equals(frame(60).head)&&layer==null;
   menu.display(false,true);assert layer==null&&frame(40).head==null;
   menu.display(true,true);board("ding1",501,999,true);
   menu.scene(0,0,0);
   for(int flags:new int[]{2,4,6}){
    // A late native pause must not cut the badge before a sheet is drawn.
    assert menu.hud(501,23,999,4,flags,(0x41<<16)|2399,0,-1,-1,false);
    Canvas waiting=board("ding1",501,999,true);
    assert !waiting.cutBadge && waiting.sprites.contains("sp_2");
    assert waiting.texts.contains("1/4") && layer.text.contains("1/4");
   }
   for(int id:new int[]{12,7,6}){
    String control=id==12?"继续游戏":id==7?"重新开始":"下一关";
    for(boolean clear:new boolean[]{false,true}){
     assert menu.hud(501,100,1511,12,4,10000,id,100,2,clear);
     Canvas current=board("ding1",501,1511,false);
     assert current.texts.contains(control)&&layer.text.contains(control):current.texts;
     if(clear){
      assert current.shield>0&&current.shield<255;
      assert board("ding1",501,1511,false).shield==0;
     }else{
      assert current.shield==255&&frame(800).shield==255:"Unity is still drawing the previous card";
     }
    }
    if(id==6){
     float x=menu.w/2f,y=menu.h/2f+405*s;
     int before=SandStory.starts;
     assert !down(x,y);finish(MotionEvent.ACTION_UP,x,y);frame(36);
     assert SandStory.starts>before;
    }
    assert menu.hud(501,24,1582,15,0,2400,0,-1,-1,false);
    assert !board("ding1",501,1582,false).texts.contains(control);
   }
   menu.scene(1,500,0);
   assert frame(80).head==null&&layer.head==null;
   menu.scene(0,0,16);
   assert frame(80).head==null&&layer.head==null:"no old frame behind beach settings";
   menu.scene(0,0,0);
   assert menu.hud(2500,0,0,0,0,0,0,-1,-1,false);
   board("ding10",2500,0,false);
   assert !menu.hud(0,0,0,0,0,0,0,-1,-1,false);
   assert frame(80).head==null&&layer==null;
   menu.close();
  }
  void checkRank(){
   testingRank=true;
   for(int round=1;round<=3;round++){
    menu.scene(0,0,1);
    Canvas ranking=frame(100);
    assert ranking.texts.containsAll(Arrays.asList("排行榜","排行榜暂未开放"));
    assert ranking.sprites.containsAll(Arrays.asList("1","2","3128","txk2"));
    assert layer!=null&&layer.text.containsAll(ranking.texts)&&!layer.covered;
    assert !sign(0,353,0):"sign-in hit region leaked into ranking";
    assert sign(271,-463,0)&&sign(271,-463,3)&&rankCount==round-1;
    assert sign(271,-463,0)&&sign(0,0,1)&&rankCount==round-1;
    if(round==2)assert menu.back();
    else assert sign(271,-500,0)&&sign(271,-500,1);
    assert rankCount==round&&signPress==0;
    assert menu.back()&&rankCount==round:"duplicate ranking close";
    menu.scene(0,0,0);
    assert frame(100).texts.isEmpty()&&layer==null;
   }
   testingRank=false;
  }
  void checkSign(){
   for(int mode:new int[]{3,4}){
    menu.scene(0,0,mode);
    assert sign(0,353,0)&&sign(0,353,1)&&signPress==0;
   }
   menu.scene(0,0,5);
   assert !sign(236,353,0)&&!sign(271,-419,0);
   for(int stop:new int[]{MotionEvent.ACTION_MOVE,MotionEvent.ACTION_CANCEL,MotionEvent.ACTION_POINTER_DOWN}){
    assert sign(0,353,0)&&sign(0,100,stop)&&sign(0,353,1)&&signPress==0;
   }
   assert sign(0,353,0);
   menu.display(false,true);menu.display(true,true);
   assert sign(0,353,1)&&signPress==0;
   for(int mode:new int[]{6,3,4,2,16,0}){
    assert sign(0,353,0);
    menu.scene(0,0,mode);
    menu.scene(0,0,5);
    assert sign(0,353,1)&&signPress==0:"stale claim";
   }
   for(int day=1;day<=7;day++){
    menu.scene(0,0,day+4);
    assert frame(20).texts.contains("领取第 "+day+" 天奖励");
    assert sign(-232,353,0)&&sign(232,353,1);
    assert signPress==day&&Math.abs(deliveredX)<.01&&Math.abs(deliveredY-350)<.01;
    assert sign(0,353,0)&&sign(0,353,1);
    frame(500);
    assert sign(0,353,0)&&sign(0,353,1)&&signPress==day:"duplicate claim";
   }
   assert sign(271,-505,0)&&sign(271,-505,1);
   assert signPress==8&&Math.abs(deliveredX-271)<.01&&Math.abs(deliveredY+463)<.01;
   menu.scene(0,0,2);
   assert !sign(0,353,0)&&!sign(271,-463,0):"preserve native reward taps";
   signPress=0;
  }
  void pickFirst(){
   float x=(g+320)*s,y=320*s;
   assert down(x,y);
   assert menu.touch(new MotionEvent(x,y,MotionEvent.ACTION_UP));
   assert frame(250).texts.contains("收藏进度:500/500");
   Canvas gpu=new Canvas();gpu.gpu=true;
   menu.onDraw(gpu);assert gpu.cached!=null&&!gpu.cached.covered:"detail hidden";
   Bitmap first=gpu.cached;
   menu.onDraw(gpu);assert gpu.cached!=first&&!gpu.cached.covered;
   menu.onDraw(gpu);assert gpu.cached==first&&!gpu.cached.covered;

  }
  void check(){
   checkRank();
   checkSign();
   float x=menu.w*.5f,y=menu.h*.5f+273*s;
   for(int modal:new int[]{16,23,24,31,3,5,11,4,2}){
    menu.scene(0,0,modal);
    assert frame(20).texts.contains(modal>=16?"settings"+modal:modal==2?"点击继续":"每日签到");
    assert down(x,y)==(modal>=16);
    assert !menu.hud(1,0,0,0,1,0,0,-1,-1,false);
    assert !menu.enteringAlbum();
   }
   menu.scene(0,0,0);assert frame(10).texts.isEmpty();
   int before=SandStory.starts;
   menu.scene(1,500,31);
   assert !down(x,y);finish(MotionEvent.ACTION_CANCEL,x,y);frame(32);
   assert SandStory.starts==before;
   assert !down(x,y);finish(MotionEvent.ACTION_UP,x,y);frame(32);
   assert SandStory.starts>before:"native sprites blocked launch";
   menu.scene(0,0,0);frame(600);
   assert menu.hud(1,0,0,0,1,0,0,-1,-1,false);
   frame(401);before=SandStory.starts;frame(100);
   assert SandStory.starts==before;
   assert menu.hud(1,0,0,0,4,0,7,25,5,true);
   y=menu.h*.5f+290*s;
   assert !down(x,y);finish(MotionEvent.ACTION_UP,x,y);frame(70);
   assert SandStory.starts>before:"retry did not animate";
   menu.scene(1,500,0);
   menu.scene(0,0,0);
   assert menu.hud(1,0,0,0,4,0,7,25,5,true);
   y=menu.h*.5f+406*s;
   before=SandStory.starts;
   assert !down(x,y);finish(MotionEvent.ACTION_CANCEL,x,y);frame(20);
   assert SandStory.starts==before;
   assert !down(x,y);finish(MotionEvent.ACTION_UP,x,y);
   menu.scene(1,500,0);frame(100);
   assert SandStory.starts>before:"return to beach did not animate";
   before=SandStory.starts;frame(1200);
   assert SandStory.starts==before:"stale transition over beach";
   // A frame of the native home may already be visible after the gear
   // closes even though the menu callback is still reporting a modal.
   float gearX=menu.w*.5f-313*s,gearY=65*s;
   float closeX=menu.w*.5f+263*s,closeY=menu.h*.5f-436*s;
   assert !down(gearX,gearY);finish(MotionEvent.ACTION_UP,gearX,gearY);
   menu.scene(0,0,0);
   assert !down(closeX,closeY);finish(MotionEvent.ACTION_UP,closeX,closeY);
   tabDown();tabUp();
   assert !index(100):"never paint before the menu is known";
   menu.scene(1,500,0);
   assert index(170);
   menu.scene(2,500,0);
   assert index(50);
   menu.scene(0,0,0);
   tabDown();tabUp();assert !index(50):"bottom of board intercepted";
   menu.scene(1,500,0);assert index(0):"missing first post-modal frame";
   menu.scene(2,500,0);menu.scene(1,500,0);
   assert !down(gearX,gearY);finish(MotionEvent.ACTION_UP,gearX,gearY);
   assert !down(closeX,closeY);finish(MotionEvent.ACTION_UP,closeX,closeY);
   menu.scene(0,0,0);tabDown();tabUp();menu.scene(1,500,0);assert index(0);
   menu.scene(2,500,0);menu.scene(0,0,0);
   tabDown();tabUp();assert !index(2800);menu.scene(1,500,0);assert !index(0);
   menu.scene(0,0,0);tabDown();tabUp();assert !down(gearX,gearY);
   menu.scene(1,500,0);assert !index(0);
   // A canceled press or drag off the tab must remove a provisional layer.
   tabDown();
   assert index(0):"no cover on DOWN at width/6";
   finish(MotionEvent.ACTION_CANCEL,tabX,tabY);
   assert !index(0)&&chapters.isEmpty();
   tabDown();finish(MotionEvent.ACTION_UP,menu.w*.55f,tabY);
   assert !index(0)&&chapters.isEmpty();
   // Cold tab creation may report the old tab and transient no-tab states.
   // Hold the same cover through the 400 ms boundary on both rendering paths.
   tabDown();tabUp();
   assert index(40);
   Canvas hardware=new Canvas();hardware.gpu=true;
   menu.onDraw(hardware);Bitmap original=hardware.cached;
   assert original!=null&&original.covered;
   assert original.getWidth()*original.getHeight()<=2097152;
   menu.onDraw(hardware);assert hardware.cached==original;
   menu.albumReleased();
   menu.scene(1,500,0);
   assert index(150);
   menu.scene(0,0,0);
   assert index(202);
   for(int dt:new int[]{8,17,65,168}){
    if(!index(dt))fail.add("native grid visible before the 650 ms tab confirmation");
   }
   if(layer==null||!layer.covered)fail.add("spectator lost the album cover");
   menu.scene(2,500,0);
   assert index(0);
   pickFirst();
   // A release away from the tab is not a back gesture in chapter detail.
   tabDown();finish(MotionEvent.ACTION_CANCEL,tabX,tabY);
   if(!frame(1).texts.contains("收藏进度:500/500")||!chapters.equals(Arrays.asList(1)))
    fail.add("canceled tab press exited chapter detail");
   else{
    tabDown();finish(MotionEvent.ACTION_UP,menu.w*.55f,tabY);
    assert frame(1).texts.contains("收藏进度:500/500");
    tabDown();tabUp();
    assert index(1)&&chapters.equals(Arrays.asList(1,0));
   }
   // Cover three retries in a cold shop, then expire when the engine does
   // not confirm a change. A different tab or loss of focus cancels first.
   menu.scene(3,500,0);tabDown();tabUp();
   assert index(40);
   if(!index(1042))fail.add("shop exposed the grid before the third Unity retry");
   assert index(3918):"tab was still loading at five seconds";
   assert !index(10000)&&layer==null;
   // A fast chapter click before the native grid binds is applied once,
   // only to the tab which confirms the actual progress.
   int calls=chapters.size();
   tabDown();tabUp();assert index(80);
   float firstX=(g+305)*s,firstY=340*s;
   assert down(firstX,firstY);
   assert menu.touch(new MotionEvent(firstX,firstY,MotionEvent.ACTION_UP));
   assert chapters.size()==calls&&index(1750);
   menu.scene(2,500,0);menu.scene(2,500,0);
   assert chapters.size()==calls+1&&chapters.get(calls)==1;
   menu.scene(3,500,0);
   tabDown();tabUp();assert index(40);
   assert !down(menu.w*.5f,tabY)&&!index(0);
   tabDown();assert index(40);
   menu.display(false,true);tabUp();menu.display(true,true);
   assert !index(40)&&layer==null;
   tabDown();tabUp();assert index(40);
   menu.scene(0,0,1);assert !index(0)&&layer==null;
   assert !index(60)&&layer!=null&&!layer.covered&&layer.text.contains("排行榜");
   assert !layer.text.contains("总收藏进度:500/2500");
   menu.scene(3,500,0);
   // A closed session cannot retain a speculative overlay.
   tabDown();tabUp();
   assert index(40);
   menu.close();
   assert !index(0)&&layer==null;
   assert signPress==0:"unexpected native press";
  }
 }
 static final Set<String> fail=new LinkedHashSet<>();
 public static void main(String[] args)throws Exception{
 char[] tiles=new char[6400];Arrays.fill(tiles,'A');tiles[1]='B';tiles[80]='C';tiles[6399]='R';
 int[] pixels=SandPassport.raster(new String(tiles));
 assert pixels[1]==0xff46d9ff&&pixels[80]==0xff30d183&&pixels[6399]==0xffc5ffe4;
 tiles[13]='Z';try{SandPassport.raster(new String(tiles));throw new AssertionError();}catch(java.io.IOException ok){}
 for(int[] wh:new int[][]{
   {350,623},{528,940},{1080,2400},{1220,2712},{1440,3168},{1620,2880},
   {2120,3000},{2120,2874},{1680,3000},{1800,2530},{750,1695},{750,1334}}){
  int w=view.w=wh[0];view.h=wh[1];s=Math.min(w/750f,view.h/1334f);g=(w/s-750)/2;h=view.h/s;
  new MenuCase().check();
  new MenuCase().checkPasses();
  new MenuCase().checkBatch(5,0);
  new MenuCase().checkBatch(7,2);
  new MenuCase().checkPause();
  android.content.res.AssetManager.missingEnd=true;
  new MenuCase().checkPause();
  android.content.res.AssetManager.missingEnd=false;
  new MenuCase().checkOffers();
  assert !tap(300,300);
  a.warm(499);assert !a.previewing()&&draw().texts.isEmpty()&&!tap(300,300);
  a.preview(499);assert a.previewing()&&draw().texts.contains("499/500")&&!tap(300,300);
  Canvas preview=draw();
  for(float px=-g+.9f;px<750+g;px+=3)for(float py=221;py<h;py+=4){
    float foot=h-(px+g<(750+2*g)/3f?204:177);
    assert preview.clip.contains(px,py)==(py<foot):px+"_"+py+"_"+h;
  }
  SystemClock.now+=120;assert a.previewing();
  SystemClock.now+=10000;assert !a.previewing()&&draw().texts.isEmpty()&&!a.back();
  a.preview(500);assert draw().texts.contains("500/500");
  a.hide();assert !a.previewing()&&draw().texts.isEmpty();
  a.preview(1);a.show(1);assert !a.previewing();
  if(g>3){assert tap(-g/2,390)&&tap(750+g/2,440)&&a.chapter()==0;}
  a.show(2501);assert !tap(300,300)&&draw().texts.isEmpty();
  a.preview(1);a.show(-1);assert draw().texts.isEmpty();
  for(int retry=0;retry<6;retry++){
   a.preview(0);a.show(0);
   assert move(300,300,0)&&move(300,810,2)&&move(300,796,2)&&move(300,796,1)&&a.chapter()==0;
   assert move(300,290,0)&&move(300,900,2)&&move(300,900,1)&&a.chapter()==0;
   assert tap(300,312)&&a.chapter()==1;
   assert tap(300,312)&&a.chapter()==1;
   assert tap(45,178)&&a.chapter()==0;
   assert !a.back();a.hide();
  }
  for(int ch=1;ch<=5;ch++){
   int offset=(ch-1)*500;
   float y=248+(ch-1)*239+100;
   a.show(Math.max(0,offset-1));
   if(ch>=4){
    assert move(299,890,0)&&move(299,190,2)&&move(299,190,1);
    y-=Math.max(0,248+239*5+204+15-Math.round(view.h/s));
   }
   assert !tap(122,h-82)&&!tap(700,h-92);
   assert move(300,y,0)&&move(300,y,3)&&a.chapter()==0;
   if(ch>1){assert tap(333,y)&&a.chapter()==0;assert draw().texts.contains("未解锁");}
   a.show(offset);assert draw().texts.contains("总收藏进度:"+offset+"/2500");
   assert draw().texts.contains("0/500");calls.clear();
   assert tap(300,y):"click "+ch+" "+w+" "+y;
   assert a.chapter()==ch&&calls.equals(Arrays.asList(ch));
   assert draw().texts.contains("收藏进度:0/500");
   assert tap(450,500);assert calls.equals(Arrays.asList(ch));
   SystemClock.now+=91;assert draw().texts.contains("章节01")||draw().texts.contains("章节03");
   SystemClock.now+=52;assert draw().texts.contains("收藏进度:0/500");
   SystemClock.now+=55;assert !tap(450,500);
   assert draw().texts.contains("收藏进度:0/500")&&!draw().texts.contains("章节03");
   assert !tap(122,h-82)&&!tap(700,h-92);
   a.show(offset+50);assert draw().texts.contains("收藏进度:50/500");
   assert tap(45,180)&&a.chapter()==0&&calls.equals(Arrays.asList(ch,0));
   assert tap(300,y)&&a.chapter()==ch;
   assert a.back()&&!a.back();
   a.show(2500);assert draw().texts.contains("500/500")&&draw().texts.contains("已集齐");
   a.hide();assert !tap(200,350)&&draw().texts.size()==0;
  }
 }
 assert fail.isEmpty():fail;
 System.out.println("Sand album: 12 phone/tablet viewports, 5 chapter boundaries, ticket preview / spend / cancel / double taps, paused board / settle / spectator, offers and insufficient gold, late Unity confirmation,"
  +" ranking reopen/back and live medals, sign-in edges, cancellation, stale claims, observer cover, cancel/back, scroll and tab routing passed.");
}
}
""",
    "cn.twoplay.arcade.SandSettings": """
import android.view.View;
import android.graphics.Canvas;
class SandSettings{
 int mask;
 SandSettings(View v,SandMenu.Actions a){}
 boolean warm(){return true;}
 void release(){}
 void show(int bits){mask=bits;}
 void hide(){mask=0;}
 boolean back(){return mask!=0;}
 boolean touch(android.view.MotionEvent e){return mask!=0;}
 void draw(Canvas c){c.texts.add("settings"+mask);}
 android.graphics.Bitmap frame(){return new android.graphics.Bitmap();}
 android.graphics.Bitmap cross(){return frame();}
 android.graphics.Bitmap green(){return frame();}
 android.graphics.Bitmap amber(){return frame();}
}
class SandStory{
 SandStory(View v){}
 boolean warm(){return true;}
 void release(){}
 static int starts;
 void drawTransition(Canvas c,long ms,float exit){if(exit<1f)starts++;}
}
""",
    "cn.twoplay.arcade.SandBeach": """
import java.util.function.IntConsumer;
import android.view.*;
import android.graphics.Canvas;
// Home controls are outside this test. They never claim a collection gesture.
public class SandBeach{
 public SandBeach(View owner,IntConsumer handler){}
 static float x(int i){return .5f;}
 static float y(int i){return .5f;}
 void show(int mask){}
 void hide(){}
 boolean touch(MotionEvent event){return false;}
 void draw(Canvas c){}
}
""",
}

with TemporaryDirectory(prefix="sand-album-") as folder:
    temp = Path(folder)
    out = temp / "classes"
    out.mkdir()
    files = []
    for qualified, body in fixtures.items():
        src = temp / (qualified.replace(".", "/") + ".java")
        src.parent.mkdir(parents=True, exist_ok=True)
        src.write_text("package " + qualified.rsplit(".", 1)[0] + ";\n" + body, encoding="utf-8")
        files.append(src)
    run(["java", "-Xmx128m", "-Djava.io.tmpdir=" + str(temp), "-jar", root / "tools/ecj.jar",
         "-source", "8", "-target", "8", "-warn:none", "-proc:none", "-encoding", "UTF-8",
         "-d", out, android / "SandAlbum.java", android / "SandBoard.java", android / "SandMenu.java", android / "SandEnd.java", android / "SandOffer.java", android / "SandPrize.java", android / "SandPassport.java",
         *files], check=True)
    run(["java", "-ea", "-Djava.awt.headless=true", "-cp", out, "cn.twoplay.arcade.Check"], check=True)
