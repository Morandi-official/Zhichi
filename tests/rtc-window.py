"""Run the real RTC tile positioning and player sink ownership logic with
synthetic view geometry and frame events. Does not emulate EGL or Android."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import os

root = Path('android/src/cn/twoplay/arcade')
ecj = Path(os.environ.get('ECJ', 'tools/ecj.jar')).resolve(strict=True)
src = (root / 'RtcWindow.java').read_text()
src = src[src.index('final class RtcWindow'):].replace('android.graphics.Rect', 'Rect').replace('android.view.Surface', 'Target')
src = src.replace('org.webrtc.', '').replace('android.os.Build', 'Build')
stub = r"""
import java.util.*;

class Color {static int WHITE;}
class Outline { void setRoundRect(int a,int b,int c,int d,float radius){} }
class Rect {
 int l,t,r,b;
 Rect(int l,int t,int r,int b){this.l=l;this.t=t;this.r=r;this.b=b;}
}
class SurfaceTexture {void release(){}}
class SystemClock {static long now=500; static long elapsedRealtime(){return now;}}
class Looper {static Looper getMainLooper(){return null;}}
class Handler {Handler(Looper l){} void post(Runnable r){r.run();}}
class Gravity {static int TOP=1,LEFT=2,BOTTOM=4,START=8,CENTER=16;}
abstract class ViewOutlineProvider {abstract void getOutline(View v,Outline o);}
class View {
 interface OnAttachStateChangeListener{void onViewAttachedToWindow(View v);void onViewDetachedFromWindow(View v);}
 interface OnLayoutChangeListener{void onLayoutChange(View v,int l,int t,int r,int b,int a,int c,int d,int e);}
 static int GONE=8,VISIBLE=0,IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS=4;
 ViewGroup parent;FrameLayout.LayoutParams pos;
 int w,h,x,y,visibility;float alpha=1;Rect crop;boolean clipped;
 void setVisibility(int v){visibility=v;} int getVisibility(){return visibility;}
 void setAlpha(float a){alpha=a;}float getAlpha(){return alpha;}
 void setLayoutParams(FrameLayout.LayoutParams p){pos=p;}
 Object getLayoutParams(){return pos;}
 int getWidth(){return w;}int getHeight(){return h;}float getX(){return x;}float getY(){return y;}
 boolean isShown(){return true;}boolean isAttachedToWindow(){return parent!=null;}
 void setClipToOutline(boolean c){clipped=c;}
 void setOutlineProvider(ViewOutlineProvider p){}
 void invalidateOutline(){}
 void setImportantForAccessibility(int v){}
 Object getParent(){return parent;}
 void setClipBounds(Rect r){crop=r;}
}
class WebView extends View {
 Object getContext(){return this;}
 void addOnAttachStateChangeListener(OnAttachStateChangeListener l){}void removeOnAttachStateChangeListener(OnAttachStateChangeListener l){}
 void addOnLayoutChangeListener(OnLayoutChangeListener l){}void removeOnLayoutChangeListener(OnLayoutChangeListener l){}
 void post(Runnable r){r.run();}
}
class ViewGroup extends View {
 List<View> children=new ArrayList<>();
 void removeView(View v){children.remove(v);v.parent=null;}
 void addView(View v,int i,FrameLayout.LayoutParams p){assert v.parent==null;v.parent=this;v.pos=p;children.add(i,v);}
 void addView(View v,FrameLayout.LayoutParams p){assert v.parent==null;v.parent=this;v.pos=p;children.add(v);}
}
class FrameLayout extends ViewGroup {
 int paddingX,paddingY;boolean clipChildren;
 FrameLayout(Object context){}
 void setClipChildren(boolean b){clipChildren=b;}
 int getPaddingLeft(){return paddingX;}int getPaddingTop(){return paddingY;}
 static class LayoutParams {
  int leftMargin,topMargin,width,height,gravity;
  LayoutParams(int w,int h){this(w,h,0);}
  LayoutParams(int w,int h,int g){width=w;height=h;gravity=g;}
 }
}
class TextView extends View {
 TextView(Object context){} void setTextColor(int n){} void setBackgroundColor(int n){}
 void setPadding(int a,int b,int c,int d){}void setTextSize(int n){}void setText(String s){}
}
class TextureView extends View {
 interface SurfaceTextureListener {
  void onSurfaceTextureAvailable(SurfaceTexture s,int w,int h);
  void onSurfaceTextureSizeChanged(SurfaceTexture s,int w,int h);
  boolean onSurfaceTextureDestroyed(SurfaceTexture s);void onSurfaceTextureUpdated(SurfaceTexture s);
 }
 TextureView(Object c){}void setOpaque(boolean b){}void setSurfaceTextureListener(SurfaceTextureListener l){}
}
class Build {static class VERSION {static int SDK_INT=35;}}
class RendererCommon {enum ScalingType {SCALE_ASPECT_FILL,SCALE_ASPECT_FIT}}
class SurfaceViewRenderer extends View implements VideoSink {
 static int alive,reads;boolean secure,overlay;final Target target=new Target();
 SurfaceViewRenderer(Object c){}
 void setSecure(boolean value){secure=value;}
 void setZOrderMediaOverlay(boolean value){overlay=value;}
 void init(EglBase.Context c,Object options){assert secure&&overlay;alive++;}
 void setScalingType(RendererCommon.ScalingType fit){}
 void release(){assert --alive==0;}
 public void onFrame(VideoFrame f){assert alive==1;reads++;}
 SurfaceViewRenderer getHolder(){return this;}
 Target getSurface(){return target;}
}
class Target {
 int releases;boolean valid=true;
 boolean isValid(){return valid;}
 void release(){assert ++releases==1;valid=false;}
}
class EglBase {static class Context{}static Object CONFIG_PLAIN;}
class GlRectDrawer {}
class EglRenderer {
 static final Map<String,EglRenderer> last=new HashMap<>();static int active;
 boolean released;int count;float ratio;VideoFrame frame;
 EglRenderer(String tag){last.put(tag,this);active++;}
 void init(EglBase.Context c,Object p,GlRectDrawer d){}
 void release(){assert !released;released=true;active--;}
 void setLayoutAspectRatio(float f){ratio=f;}
 void createEglSurface(Object o){}
 void releaseEglSurface(Runnable cb){cb.run();}
 void onFrame(VideoFrame f){assert !released;frame=f;count++;}
 void setMirror(boolean b){}
}
class VideoFrame {
 int w,h;VideoFrame(int w,int h){this.w=w;this.h=h;}
 int getRotatedWidth(){return w;}int getRotatedHeight(){return h;}
}
interface VideoSink {void onFrame(VideoFrame f);}
class JSONObject extends HashMap<String,Object>{
 JSONObject field(String k,Object value){put(k,value);return this;}
 boolean optBoolean(String k){return Boolean.TRUE.equals(get(k));}
 double optDouble(String k,double d){return ((Number)getOrDefault(k,d)).doubleValue();}
 String optString(String k,String d){return (String)getOrDefault(k,d);}
}
"""
test = r"""
public class Tile {
 static JSONObject position(int vw,int vh,boolean mini){
  return new JSONObject().field("vw",vw).field("vh",vh).field("x",.25).field("y",.1)
     .field("w",.5).field("h",.6).field("left",.25).field("top",.1).field("right",.75).field("bottom",.7)
     .field("mx",.40).field("my",.49).field("mw",.11).field("mh",.12)
     .field("remote",true).field("local",true).field("mini",mini);
 }
 static FrameLayout tile(FrameLayout parent,WebView owner){
  assert parent.children.size()==1;
  FrameLayout v=(FrameLayout)parent.children.get(0);
  assert v.clipped&&v.clipChildren;
  assert parent.paddingX+v.pos.leftMargin==owner.x+Math.round(owner.w*.25f);
  assert parent.paddingY+v.pos.topMargin==owner.y+Math.round(owner.h*.1f);
  View near=v.children.get(1);
  assert near.clipped&&near.pos.leftMargin+near.pos.width<=v.pos.width;
  assert near.pos.topMargin+near.pos.height<=v.pos.height;
  assert v.crop.r<=v.pos.width&&v.crop.b<=v.pos.height&&v.alpha==1;
  return v;
 }
 public static void main(String[] args){
  WebView web=new WebView();FrameLayout host=new FrameLayout(null);
  host.paddingX=104;host.paddingY=96;
  web.parent=host;web.x=112;web.y=110;web.w=1200;web.h=2640;
  RtcWindow window=new RtcWindow(web,new EglBase.Context());
  window.layout(position(400,880,true));
  FrameLayout box=tile(host,web);View partner=box.children.get(0);
  TextureView.SurfaceTextureListener callbacks=(TextureView.SurfaceTextureListener)partner;
  window.meter(true);
  for(int i=0;i<31;i++){
   SystemClock.now+=33;callbacks.onSurfaceTextureUpdated(null);
  }
  SystemClock.now+=410;
  assert window.visibleFps()==22 && window.viewMax==410 && window.viewP95==33;
  SystemClock.now+=600;
  assert window.visibleFps()==0 && window.viewMax==1010 && window.viewP95==-1;
  SystemClock.now+=20;callbacks.onSurfaceTextureUpdated(null);
  for(int i=0;i<30;i++){SystemClock.now+=33;callbacks.onSurfaceTextureUpdated(null);}
  assert window.visibleFps()>0 && window.viewMax==1030 && window.viewP95==33;
  window.meter(false);SystemClock.now+=8000;callbacks.onSurfaceTextureUpdated(null);
  assert window.visibleFps()==-1 && window.viewMax==-1;
  window.meter(true);callbacks.onSurfaceTextureUpdated(null);
  SystemClock.now+=500;callbacks.onSurfaceTextureUpdated(null);
  assert window.visibleFps()==4 && window.viewMax==500;
  VideoSink remote=window.remote(),local=window.local();
  EglRenderer preview=EglRenderer.last.get("Preview");
  VideoFrame wide=new VideoFrame(1920,1080),tall=new VideoFrame(1080,1920);
  remote.onFrame(wide);assert partner.pos.width==600&&partner.pos.height==1584;
  window.layout(position(400,880,false));assert partner.pos.width==600&&Math.abs(partner.pos.height-338)<=1;
  assert partner.pos.gravity==Gravity.CENTER;
  web.w=2640;web.h=1200;
  window.onLayoutChange(web,0,0,2640,1200,0,0,1200,2640);
  assert box.alpha==0;
  local.onFrame(wide);assert preview.count==0;
  window.layout(position(880,400,false).field("top",.2).field("bottom",.6));
  tile(host,web);assert box.crop.t==120 && box.crop.b==600;
  remote.onFrame(tall);assert partner.pos.width==405&&partner.pos.height==720;
  window.layout(position(880,400,false).field("top",.9));assert box.alpha==0;
  local.onFrame(wide);assert preview.count==0;
  window.layout(position(880,400,false).field("bottom",.5));assert box.alpha==1;
  local.onFrame(wide);assert preview.count==0 : "self preview under clipped area";
  window.layout(position(880,400,true).field("local",false));
  for(int i=0;i<60;i++)local.onFrame(wide);
  assert preview.count==0 : "hidden local preview";
  window.layout(position(880,400,true));assert partner.pos.width==1320&&partner.pos.height==720;
  web.parent=null;window.onViewDetachedFromWindow(web);assert host.children.isEmpty();
  local.onFrame(wide);assert preview.count==0;
  web.parent=new FrameLayout(null);web.x=web.y=0;
  window.onViewAttachedToWindow(web);tile((FrameLayout)web.parent,web);
  System.out.println("PASS host insets and offsets, clipped self preview, scroll, rotation, contain, mini, reparent");
  Target out=new Target(),next=new Target(),invalid=new Target();invalid.valid=false;
  window.musicSurface(invalid,10,10);assert invalid.releases==1;
  EglRenderer main=EglRenderer.last.get("Partner");int before=main.count;
  local.onFrame(wide);assert preview.frame==wide&&preview.count==1;
  window.musicSurface(out,320,240);
  for(int i=0;i<30;i++)local.onFrame(tall);
  assert preview.count==1 : "covered preview drew "+(preview.count-1)+" camera frames";
  EglRenderer music=EglRenderer.last.get("MusicPartner");
  remote.onFrame(tall);assert music.frame==tall && main.count==before && EglRenderer.active==3;
  assert window.visibleFps()==-1;
  window.musicSample(out,12,44,650);
  window.musicSurface(out,200,400);assert music.ratio==.5f;
  window.musicSample(out,30,33,43);
  assert window.visibleFps()==30&&window.viewMax==650&&window.viewP95==33;
  assert window.visibleFps()==-1;
  window.musicSample(out,0,-1,1500);
  assert window.visibleFps()==0&&window.viewMax==1500&&window.viewP95==-1;
  window.musicSample(out,0,-1,1550);
  SystemClock.now+=2000;assert window.visibleFps()==-1;
  window.musicSample(out,1,50,400);
  window.musicSurface(next,400,200);assert out.releases==1&&music.released;
  window.musicSample(out,1,50,500);assert window.visibleFps()==-1;
  window.musicSample(next,24,45,80);
  window.meter(false);window.musicSample(next,2,95,800);window.meter(true);
  assert window.visibleFps()==-1;
  window.musicSample(next,29,38,52);
  local.onFrame(tall);assert preview.count==1;
  window.musicSurface(null,0,0);assert next.releases==1&&EglRenderer.active==2;
  window.musicSample(next,1,5,999);assert window.visibleFps()==-1&&window.viewMax==-1;
  local.onFrame(tall);assert preview.count==2&&preview.frame==tall;
  remote.onFrame(wide);assert main.frame==wide&&main.count==before+1;
  JSONObject full=position(880,400,false).field("layer",true);
  JSONObject receive=position(880,400,false).field("local",false);
  // A receiver can be sending a low-rate stream or no video at all.
  // Only the remote delivery classifier can signal this change.
  window.layout(receive);
  assert !window.usesLayer();
  window.layout(receive.field("bottom",.5));
  window.preferRemoteLayer();
  assert !window.usesLayer()&&SurfaceViewRenderer.alive==0;
  receive.field("bottom",.7);
  Build.VERSION.SDK_INT=30;
  window.layout(full);assert !window.usesLayer()&&SurfaceViewRenderer.alive==0;
  Build.VERSION.SDK_INT=35;
  window.layout(receive);assert window.usesLayer()&&SurfaceViewRenderer.alive==1;
  // A fully visible tile at fractional density. Rounding left and width
  // separately would put its right edge at 1982 instead of 1981.
  JSONObject fraction=position(880,400,true).field("x",.25023).field("left",.25023)
    .field("w",.50023).field("right",.75046).field("y",.10050).field("top",.10050)
    .field("h",.60050).field("bottom",.70100);
  window.layout(fraction);
  assert window.usesLayer() : "raster rounding disabled a fully visible remote surface";
  assert box.pos.leftMargin+box.pos.width==1981 && box.pos.topMargin+box.pos.height==841;
  window.layout(fraction.field("right",.75008));
  assert !window.usesLayer() : "a real right clip still requires the texture";
  window.layout(fraction.field("right",.75046).field("bottom",.70017));
  assert !window.usesLayer() : "a real bottom clip still requires the texture";
  window.layout(receive);assert window.usesLayer()&&SurfaceViewRenderer.alive==1;
  window.preferRemoteLayer();
  window.layout(receive.field("remote",false));assert !window.usesLayer();
  window.layout(receive.field("remote",true));assert window.usesLayer();
  window.layout(full);assert window.usesLayer()&&SurfaceViewRenderer.alive==1;
  SurfaceViewRenderer layer=(SurfaceViewRenderer)box.children.get(0);
  int origin=main.count;
  remote.onFrame(wide);
  assert SurfaceViewRenderer.reads==1&&main.count==origin&&window.visibleFps()==-1;
  assert layer.getVisibility()==View.VISIBLE&&partner.getVisibility()==View.GONE;
  window.layout(position(880,400,false).field("layer",true).field("bottom",.5));
  assert !window.usesLayer()&&layer.getVisibility()==View.GONE;
  remote.onFrame(wide);assert main.count==origin+1;
  window.layout(full);
  Target overlay=new Target();window.musicSurface(overlay,120,210);
  assert !window.usesLayer();remote.onFrame(tall);assert SurfaceViewRenderer.reads==1;
  window.layout(full);
  assert !window.usesLayer()&&partner.getVisibility()==View.GONE;
  window.musicSurface(null,0,0);assert overlay.releases==1&&window.usesLayer();
  // A surface can transiently disappear on rotation. Only persistent
  // loss while receiving frames should fall back to the texture.
  layer.target.valid=false;remote.onFrame(wide);assert window.usesLayer();
  SystemClock.now+=220;layer.target.valid=true;remote.onFrame(wide);
  SystemClock.now+=220;layer.target.valid=false;remote.onFrame(wide);assert window.usesLayer();
  SystemClock.now+=440;remote.onFrame(wide);assert !window.usesLayer();
  window.layout(full);assert !window.usesLayer()&&partner.getVisibility()==View.VISIBLE;
  remote.onFrame(wide);assert main.count==origin+2;
  System.out.println("PASS composed layer, partial clip, player handoff, persistent surface failure");
  Target late=new Target(),active=new Target();
  window.musicSurface(active,200,400);
  window.dispose();window.dispose();window.musicSurface(late,200,400);
  window.preferRemoteLayer();
  RtcWindow other=new RtcWindow(web,new EglBase.Context());
  other.layout(receive);assert !other.usesLayer();
  other.preferRemoteLayer();assert other.usesLayer();
  other.dispose();
  local.onFrame(wide);assert preview.count==2;
  assert active.releases==1&&late.releases==1&&EglRenderer.active==0&&SurfaceViewRenderer.alive==0;
  System.out.println("PASS covered preview suppressed, first frame after return, late frame after disposal");
  System.out.println("PASS synthetic remote frame forwarded once, resized/replaced/released surfaces, return, late callback");
 }
}
"""
with TemporaryDirectory() as folder:
    case = Path(folder) / 'Tile.java'
    case.write_text(stub + src + test)
    run(['java', '-jar', str(ecj), '-17', '-proc:none', '-warn:none', '-d', folder, str(case)], check=True)
    run(['java', '-ea', '-cp', folder, 'Tile'], check=True)
