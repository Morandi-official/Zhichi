from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
temp=TemporaryDirectory()
P=Path(temp.name)
src=Path('android/src/cn/twoplay/arcade/CarPrompt.java').read_text()
code='''
package cn.twoplay.arcade;
import java.util.*;
class Context{}
class ContextWrapper extends Context{
 Context base;
 ContextWrapper(Context c){base=c;}
 Context getBaseContext(){return base;}
}
class ViewTreeObserver{
 interface OnWindowFocusChangeListener{void onWindowFocusChanged(boolean focused);}
 OnWindowFocusChangeListener listener;
 void addOnWindowFocusChangeListener(OnWindowFocusChangeListener l){listener=l;}
 void removeOnWindowFocusChangeListener(OnWindowFocusChangeListener l){assert listener==l;listener=null;}
}
class WindowInspector{
 static List<View> windows=new ArrayList<>();
 static List<View> getGlobalWindowViews(){return windows;}
}
class WindowManager{
 static class LayoutParams{int width=388;}
 int width;
 void updateViewLayout(View v,LayoutParams lp){width=lp.width;}
}
class Activity extends Context{
 View root=new View();
 WindowManager wm=new WindowManager();
 Activity getWindow(){return this;}
 View getDecorView(){return root;}
 WindowManager getWindowManager(){return wm;}
 boolean isDestroyed(){return false;}
 boolean isFinishing(){return false;}
}
class View{
 ViewGroup parent;
 Object attrs=new WindowManager.LayoutParams(); Context context;
 int w=540,h=1200;
 boolean attached=true;
 ViewTreeObserver tree=new ViewTreeObserver();
 interface OnLayoutChangeListener{void onLayoutChange(View v,int l,int t,int r,int b,int ol,int ot,int or,int ob);}
 OnLayoutChangeListener layout;
 int getWidth(){return w;}
 int getHeight(){return h;}
 void addOnLayoutChangeListener(OnLayoutChangeListener l){layout=l;}
 void removeOnLayoutChangeListener(OnLayoutChangeListener l){assert layout==l;layout=null;}
 ViewTreeObserver getViewTreeObserver(){return tree;}
 boolean isAttachedToWindow(){return attached;}
 void post(Runnable r){r.run();}
 void postDelayed(Runnable r,int ms){r.run();}
 Context getContext(){return context;}
 Object getParent(){return parent;}
 Object getLayoutParams(){return attrs;}
 void setLayoutParams(Object o){attrs=o;}
 void rotate(int w,int h){int ow=this.w,oh=this.h;this.w=w;this.h=h;if(layout!=null)layout.onLayoutChange(this,0,0,w,h,0,0,ow,oh);}
 Map<String,View> tags=new HashMap<>();
 View findViewWithTag(String tag){return tags.get(tag);}
}
class ViewGroup extends View{
 int padX,padY;
 void setPadding(int x,int y,int r,int b){padX=x;padY=y;}
 static class MarginLayoutParams{int topMargin=48,bottomMargin=60,start=40;void setMarginStart(int v){start=v;}}
 List<View> children=new ArrayList<>();
 int getChildCount(){return children.size();}
 View getChildAt(int i){return children.get(i);}
 ViewGroup(Activity a){
   for(int i=0;i<5;i++){
    TextView v=new TextView();
    v.context=new ContextWrapper(a);v.parent=this;v.attrs=new MarginLayoutParams();children.add(v);
   }
   tags.put("LaunchDialogAgree",children.get(3));tags.put("LaunchDialogQuit",children.get(4));
 }
}
class TextView extends View{}
''' + src[src.index('final class CarPrompt'):] + '''
class PromptCheck{
 public static void main(String[] args){
  Activity owner=new Activity();
  ViewGroup other=new ViewGroup(new Activity()),dialog=new ViewGroup(owner);
  WindowInspector.windows.add(other);
  CarPrompt.watch(owner);assert owner.root.layout==null;
  WindowInspector.windows.add(dialog); owner.root.tree.listener.onWindowFocusChanged(false);
  assert owner.root.layout!=null && owner.wm.width==508;
  assert dialog.padX==14&&dialog.padY==32;
  assert other.padX==0 && other.padY==0;
  int[][] tests={{1200,540,864},{1080,2460,950},{1440,3168,960},{320,640,288},{2120,3000,960},{3000,2120,960},{540,1200,508}};
  for(int[] t:tests){
   owner.root.rotate(t[0],t[1]);
   assert owner.wm.width==t[2] && owner.wm.width<t[0];
   int edge=((ViewGroup.MarginLayoutParams)dialog.children.get(4).getLayoutParams()).start;
   assert owner.wm.width-2*dialog.padX-edge>200;
   assert dialog.padY==(t[1]<700?12:32);
  }
  dialog.attached=false;
  owner.root.rotate(1200,540);
  assert owner.root.layout==null;
  System.out.println("PASS real CarPrompt mocked windows, 8 layouts, unrelated windows and detach");
 }
}
'''
(P/'PromptCheck.java').write_text(code)
subprocess.run(['java','-Xmx128m','-jar','tools/ecj.jar','-source','8','-target','8','-proc:none','-d',str(P/'prompt-classes'),str(P/'PromptCheck.java')],check=True)
subprocess.run(['java','-ea','-cp',str(P/'prompt-classes'),'cn.twoplay.arcade.PromptCheck'],check=True)
temp.cleanup()
