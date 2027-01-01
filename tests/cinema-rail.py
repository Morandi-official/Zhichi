"""Exercise the actual BT/XT layout adapter with deterministic JVM view fixtures."""
import os, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[1]
src = root/'android/src/cn/twoplay/arcade'
app = (src/'BtSession.java').read_text()
assert 'rail=CinemaRail.attach(screen)' in app and 'rail.detach()' in app

# Pinned apps create their menu programmatically, with separate structures. Keep
# the same parent types, weights and listener-bearing View objects in this test.
rail = (src/'CinemaRail.java').read_text()
rail = rail[rail.index('final class CinemaRail'):]
java = """
import java.util.ArrayList;
class RailTest {
 static class Build {static class VERSION {static int SDK_INT=35;}}
 static class Configuration {int densityDpi,smallestScreenWidthDp=393;}
 static class WindowInsets {
  int left,top,bottom;
  WindowInsets getDisplayCutout(){return this;}
  int getSafeInsetLeft(){return left;}
  int getSafeInsetTop(){return top;}
  int getSafeInsetBottom(){return bottom;}
 }
 static class ViewTreeObserver{
  interface OnGlobalLayoutListener {void onGlobalLayout();}
  OnGlobalLayoutListener listener;
  void addOnGlobalLayoutListener(OnGlobalLayoutListener l){assert listener==null;listener=l;}
  void removeOnGlobalLayoutListener(OnGlobalLayoutListener l){assert listener==l;listener=null;}
  boolean isAlive(){return true;}
 }
 static class View {
  static int changes;
  static final int GONE=8;
  int visibility,w,h,top,bottom;
  ViewGroup.LayoutParams params;
  Configuration config=new Configuration();
  WindowInsets insets=new WindowInsets();
  ViewTreeObserver observer=new ViewTreeObserver();
  ViewGroup.LayoutParams getLayoutParams(){return params;}
  void setLayoutParams(ViewGroup.LayoutParams p){params=p;changes++;}
  int getWidth(){return w;} int getHeight(){return h;}
  int getVisibility(){return visibility;}
  int getPaddingTop(){return top;} int getPaddingBottom(){return bottom;}
  void setPadding(int l,int t,int r,int b){top=t;bottom=b;changes++;}
  View getContext(){return this;} View getResources(){return this;}
  Configuration getConfiguration(){return config;}
  WindowInsets getRootWindowInsets(){return insets;}
  ViewTreeObserver getViewTreeObserver(){return observer;}
  View findFocus(){return null;} void requestFocus(){}
 }
 static class ViewGroup extends View {
  static final int FOCUS_AFTER_DESCENDANTS=1;
  static class LayoutParams {int width,height; LayoutParams(int w,int h){width=w;height=h;}}
  ArrayList<View> children=new ArrayList<>();
  void addView(View v,LayoutParams p){addView(v,children.size(),p);}
  void addView(View v,int pos,LayoutParams p){children.add(pos,v);v.setLayoutParams(p);}
  void removeViewAt(int pos){children.remove(pos);changes++;}
  int getChildCount(){return children.size();}
  View getChildAt(int i){return i<children.size()?children.get(i):null;}
 }
 static class LinearLayout extends ViewGroup {
  static final int HORIZONTAL=0,VERTICAL=1;
  int orient; int getOrientation(){return orient;}
  static class LayoutParams extends ViewGroup.LayoutParams {
   float weight;int leftMargin,topMargin,rightMargin,bottomMargin;
   LayoutParams(int w,int h,float f){super(w,h);weight=f;}
   void setMargins(int l,int t,int r,int b){leftMargin=l;topMargin=t;rightMargin=r;bottomMargin=b;}
  }
 }
 static class FrameLayout extends ViewGroup{}
 static class ScrollView extends FrameLayout {
  ScrollView(View v){} boolean enabled;
  void setFillViewport(boolean b){} void setFocusable(boolean b){}
  void setDescendantFocusability(int n){}
  boolean isVerticalScrollBarEnabled(){return enabled;}
  void setVerticalScrollBarEnabled(boolean b){enabled=b;changes++;}
 }
 static class ImageView extends View {}
 static class Activity {
  FrameLayout content=new FrameLayout();
  View findViewById(int id){return content;}
 }
 static class BT extends Activity{} static class XT extends Activity{}
 static """ + rail.replace('android.R.id.content','1').replace(
 'com.chinasoul.bt.NativeMainActivity','RailTest$BT').replace('com.chinasoul.xt.NativeMainActivity','RailTest$XT') + """
 static void check(boolean xt,int dpi) {
  Activity a=xt?new XT():new BT();
  FrameLayout content=a.content, shell=new FrameLayout(), media=new FrameLayout();
  content.config.densityDpi=dpi;
  content.config.smallestScreenWidthDp=600;
  assert CinemaRail.attach(a)==null;
  content.config.smallestScreenWidthDp=393;
  CinemaRail c=CinemaRail.attach(a);
  assert c!=null&&content.observer.listener==c;
  // Consent and loading screens are not catalogues.
  content.addView(shell,null);shell.addView(new View(),null);
  int before=View.changes;c.onGlobalLayout();assert before==View.changes;
  if(xt)shell.removeViewAt(0);
  LinearLayout row=new LinearLayout(), list=new LinearLayout();
  list.orient=1;
  shell.addView(row,null);
  ScrollView scroll=new ScrollView(row);
  if(!xt)scroll.addView(list,new FrameLayout.LayoutParams(-1,-2));
  row.addView(xt?list:scroll,new LinearLayout.LayoutParams(0,-1,5));
  row.addView(new View(),new LinearLayout.LayoutParams(1,-1,0));
  row.addView(media,new LinearLayout.LayoutParams(0,-1,95));
  FrameLayout[] items=new FrameLayout[9];
  View badge=new View();
  for(int i=0;i<9;i++){
   FrameLayout f=new FrameLayout();items[i]=f;
   f.addView(new ImageView(),new FrameLayout.LayoutParams(12,12));
   if(i==1)f.addView(badge,new FrameLayout.LayoutParams(-2,-2));
   if(i==3)f.visibility=8;
   list.addView(f,new LinearLayout.LayoutParams(17,17,0));
  }
  float d=dpi/160f;
  for(int w:new int[]{320,393,852,412,915,375}){
   row.w=Math.round(w*d);row.h=Math.round((w<600?820:360)*d);
   content.insets.left=w==852?80:0;
   content.insets.top=w<600?92:0;
   c.onGlobalLayout();
   assert row.getChildCount()==3&&row.getChildAt(2)==media&&row.getChildAt(0) instanceof ScrollView;
   if(!xt)assert row.getChildAt(0)==scroll;
   scroll=(ScrollView)row.getChildAt(0);
   assert scroll.enabled&&scroll.getChildAt(0)==list&&list.getChildCount()==9;
   LinearLayout.LayoutParams edge=(LinearLayout.LayoutParams)scroll.params;
   assert edge.weight==0&&edge.leftMargin==content.insets.left&&list.top>=content.insets.top;
   assert edge.width/d<58&&((LinearLayout.LayoutParams)media.params).weight==95;
   for(int i=0;i<9;i++){
    FrameLayout item=items[i];
    assert list.getChildAt(i)==item;
    LinearLayout.LayoutParams p=(LinearLayout.LayoutParams)item.params;
    assert p.width==-1&&p.height>=48*d&&(edge.width-p.leftMargin-p.rightMargin)>=48*d;
    assert item.getChildAt(0).params.width==Math.round(36*d);
   }
   assert items[1].getChildAt(1)==badge&&items[3].getVisibility()==8;
   before=View.changes;c.onGlobalLayout();assert before==View.changes;
   // TV menu rebuild restores virtual dimensions before the next pass.
   items[2].params.height=13;items[2].getChildAt(0).params.width=10;
  }
  c.detach();assert content.observer.listener==null;
 }
 public static void main(String[] args){
  assert CinemaRail.attach(new Activity())==null;
  for(int dpi:new int[]{160,355,420,480,560}){
   check(true,dpi);check(false,dpi);
  }
  System.out.println("PASS BT/XT portrait, landscape, rotation, cutouts, narrow layout, badges, hidden items, rebuild, idempotence and tablet opt-out");
 }
}
"""
with TemporaryDirectory() as out:
    f=Path(out)/'RailTest.java'
    f.write_text(java)
    subprocess.run(['java','-Xmx96m','-jar',os.environ.get('ECJ',str(root/'tools/ecj.jar')),
                    '-source','8','-target','8','-proc:none','-d',out,f],check=True)
    subprocess.run(['java','-ea','-cp',out,'RailTest'],check=True)
