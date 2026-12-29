"""Exercise the player popup with a deterministic mock window and synthetic frame events."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os, subprocess
ecj=Path(os.environ.get('ECJ','tools/ecj.jar')).resolve(strict=True)
src=Path('android/src/cn/twoplay/arcade/CarWindow.java').read_text()
snippet=src[src.index('    private Panel panel;'):].replace('android.graphics.drawable.ColorDrawable','ColorDrawable')
pre="""
import java.util.*;
class ColorDrawable{ColorDrawable(int c){}}
class Color{static final int TRANSPARENT=0;}
class View{
 interface OnLayoutChangeListener{void onLayoutChange(View v,int l,int t,int r,int b,int ol,int ot,int or,int ob);}
 interface OnTouchListener{boolean onTouch(View v,MotionEvent e);}
 int h=1080,w=2460;boolean attached=true;
 int getWidth(){return w;}int getHeight(){return h;}
 boolean isAttachedToWindow(){return attached;}
 void postDelayed(Runnable r,int ms){throw new Error();}
 OnLayoutChangeListener listener;
 void addOnLayoutChangeListener(OnLayoutChangeListener v){listener=v;}
 void removeOnLayoutChangeListener(OnLayoutChangeListener v){assert listener==v;listener=null;}
}
class Outline{void setRoundRect(int l,int t,int w,int h,float r){}}
abstract class ViewOutlineProvider{abstract void getOutline(View v,Outline o);}
class Activity{
 View root=new View();
 Activity getWindow(){return this;}View getDecorView(){return root;}
 boolean isFinishing(){return false;}boolean isDestroyed(){return false;}
 Activity getResources(){return this;}Activity getDisplayMetrics(){return this;}float density=3;
}
class FrameLayout extends View{
 static class LayoutParams{LayoutParams(int x,int y){}}
 FrameLayout(Activity a){}
 void setOutlineProvider(ViewOutlineProvider v){}void setClipToOutline(boolean b){}
 void addView(TextureView t,LayoutParams p){}
 float alpha;OnTouchListener touch;void setAlpha(float f){alpha=f;}
 void setContentDescription(String s){}
 void setOnTouchListener(OnTouchListener v){touch=v;}
}
class TextureView{
 interface SurfaceTextureListener{
  void onSurfaceTextureUpdated(SurfaceTexture t);void onSurfaceTextureSizeChanged(SurfaceTexture t,int w,int h);
  void onSurfaceTextureAvailable(SurfaceTexture t,int w,int h);boolean onSurfaceTextureDestroyed(SurfaceTexture t);
 }
 TextureView(Activity a){}void setOpaque(boolean b){}void setSurfaceTextureListener(SurfaceTextureListener v){}
}
class SurfaceTexture{}
class Surface{Surface(SurfaceTexture t){}void release(){}}
class PopupWindow {
 int x,y,w,h;boolean touchable,dismissed;
 PopupWindow(FrameLayout box,int w,int h,boolean f){this.w=w;this.h=h;}
 void setBackgroundDrawable(ColorDrawable c){}void setClippingEnabled(boolean b){}void setOutsideTouchable(boolean b){}
 void setTouchable(boolean b){touchable=b;}void setOnDismissListener(Runnable r){}
 void showAtLocation(View root,int g,int x,int y){this.x=x;this.y=y;}
 void update(){}void update(int x,int y,int w,int h){this.x=x;this.y=y;this.w=w;this.h=h;}
 void dismiss(){dismissed=true;}
}
class MotionEvent{
 int action;float px,py;
 static int ACTION_DOWN=0,ACTION_MOVE=1;
 int getActionMasked(){return action;}float getRawX(){return px;}float getRawY(){return py;}
}
class Gravity{static final int TOP=1,LEFT=2;}
class SystemClock{static long now=5000;static long elapsedRealtime(){return now;}}
class Bundle extends HashMap<String,Integer>{
 Object output;void putParcelable(String k,Object o){output=o;}
 void putInt(String k,int v){put(k,v);}void putLong(String k,long t){assert t==SystemClock.now;}
}
class Output{int sends,stops,sizes;
 List<Bundle> reports=new ArrayList<>();
 void send(int id,Bundle b){
 if(id==3){reports.add(b);return;}
 if(id==2){assert b!=null&&b.output==null;sizes++;return;}
 assert id==1;
 if(b==null)stops++;else{assert b.output!=null;sends++;}
}}
class Queue{
 Runnable timer;
 void postDelayed(Runnable r,long ms){timer=r;}
 void removeCallbacks(Runnable r){timer=null;}
}
public class PanelTest{
 Activity current=new Activity();boolean closed,wantCall=true;PopupWindow popup;Output owner=new Output();int PANEL=1,PANEL_SIZE=2,PANEL_SAMPLE=3;
 Queue main=new Queue();
 public static void main(String[] args){new PanelTest().check();new PanelTest().metrics();}
 void metrics(){
  showPanel();Panel p=panel;SurfaceTexture t=new SurfaceTexture();
  p.onSurfaceTextureAvailable(t,180,120);
  assert p.sample==null;
  measureEpoch=3;p.meter();
  for(int i=0;i<30;i++){SystemClock.now+=33;p.onSurfaceTextureUpdated(t);}
  SystemClock.now+=10;assert owner.reports.isEmpty();p.sample.run();
  Bundle r=owner.reports.get(0);
  assert r.get("fps")==30&&r.get("p95")==33&&r.get("max")==33&&r.get("epoch")==3;
  SystemClock.now+=1000;p.sample.run();
  r=owner.reports.get(1);
  assert r.get("fps")==0&&r.get("p95")==-1&&r.get("max")==1010;
  p.onSurfaceTextureSizeChanged(t,320,100);SystemClock.now+=1000;p.sample.run();
  assert owner.reports.get(2).get("max")==2010;
  Runnable stale=p.sample;measureEpoch=0;p.meter();stale.run();p.onSurfaceTextureUpdated(t);
  assert p.sample==null&&owner.reports.size()==3;
  measureEpoch=4;p.meter();Runnable last=p.sample;dismiss();last.run();
  assert owner.reports.size()==3;
  System.out.println("PASS popup metrics opt-in, pause gate, 30 frames, two empty windows, resize, stale timer");
 }
 void check(){
  showPanel();View anchor=current.root;Panel p=panel;PopupWindow win=popup;
  SurfaceTexture t=new SurfaceTexture();
  p.onSurfaceTextureAvailable(t,win.w,win.h);
  assert owner.sends==1&&!win.touchable&&p.box.alpha<.01;
  p.onSurfaceTextureUpdated(t);assert win.touchable&&p.box.alpha==1;
  assert win.x>=0&&win.x+win.w<=anchor.w&&win.y>=0&&win.y+win.h<=anchor.h;
  MotionEvent e=new MotionEvent();
  p.box.touch.onTouch(p.box,e);e.px=e.py=10000;e.action=1;
  p.box.touch.onTouch(p.box,e);
  assert win.x+win.w==anchor.w&&win.y+win.h==anchor.h;
  int[][] cases={{3000,2120},{2120,3000},{393,852},{852,393},{320,240},{200,600},{1080,2460}};
  for(int[] wh:cases){
   int w=anchor.w,h=anchor.h;
   anchor.w=wh[0];anchor.h=wh[1];
   anchor.listener.onLayoutChange(anchor,0,0,anchor.w,anchor.h,0,0,w,h);
   assert win.x+win.w==anchor.w&&win.y+win.h==anchor.h&&win.x>=0&&win.y>=0;
   p.onSurfaceTextureSizeChanged(t,win.w,win.h);
  }
  assert owner.sends==1 : "surface publications "+owner.sends+" for one buffer queue";
  assert owner.sizes==7&&owner.stops==0;
  SurfaceTexture replacement=new SurfaceTexture();
  p.onSurfaceTextureAvailable(replacement,win.w,win.h);
  p.onSurfaceTextureDestroyed(t);p.onSurfaceTextureSizeChanged(t,99,55);
  assert owner.sends==2&&owner.sizes==7&&owner.stops==0;
  t=replacement;
  SystemClock.now+=3100;main.timer.run();assert !win.touchable&&p.box.alpha<.01;
  p.onSurfaceTextureUpdated(t);assert win.touchable;
  dismiss();assert owner.stops==1&&win.dismissed&&anchor.listener==null&&main.timer==null;
  p.onSurfaceTextureUpdated(t);p.onSurfaceTextureDestroyed(t);
  assert owner.stops==1&&main.timer==null;
  showPanel();Panel currentPanel=panel;panel.onSurfaceTextureAvailable(t,90,60);
  currentPanel.onSurfaceTextureDestroyed(t);
  currentPanel.onSurfaceTextureSizeChanged(t,90,60);currentPanel.onSurfaceTextureUpdated(t);
  assert main.timer==null&&owner.sizes==7;
  dismiss();assert owner.stops==2;
  System.out.println("PASS one surface publication across seven resizes, replacing texture, late resize");
  System.out.println("PASS player overlay first frame touch, drag bounds, 7 size changes, no-frame hide, resume, dismissal, late surface");
 }
"""
with TemporaryDirectory() as folder:
    f=Path(folder)/'PanelTest.java'
    f.write_text(pre+snippet)
    subprocess.run(['java','-jar',str(ecj),'-17','-proc:none','-warn:none','-d',folder,str(f)],check=True)
    subprocess.run(['java','-ea','-cp',folder,'PanelTest'],check=True)
