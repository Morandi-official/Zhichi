package cn.twoplay.arcade;
import android.os.*;
import android.app.Application;
import android.content.*;
import android.view.*;
import android.widget.FrameLayout;
import java.util.*;
import static android.os.Looper.tick;
import static com.unity3d.player.UnityPlayer.*;
public class SandProcessCheck {
 MainActivity app=new MainActivity();
 SandHost host=new SandHost();
 SandProcess proc=new SandProcess(app,host);
 SurfaceHolder holder=((SurfaceView)proc.view()).getHolder();
 List<int[]> rows=new ArrayList<>();
 SandProcessCheck(){
  Looper.reset();events.clear();ready=false;root=0;failInit=false;failAttach=failInput=false;surface=null;
  Messenger.broken=false; Messenger.sender=android.os.Process.myUid();
  System.exits=0;Build.VERSION.SDK_INT=35;Application.name="cn.twoplay.arcade.unity:sand";
  currentContext=null;currentActivity=null;failDestroy=false;
  displayDelay=renderCount=0;rejectDisplayPost=false;
  assert holder.format==android.graphics.PixelFormat.RGBA_8888;
 }
 void valid(){holder.change(true,1080,1920);}
 void begin(){proc.resumePlay();proc.focus(true);valid();tick(0);}
 void start(){ready=true;begin();}
 void error(int n){tick(0);assert host.errors.equals(Arrays.asList(n)):host.errors;assert app.unbound==(app.ok?1:0);}
 void check(String...list){assert events.equals(Arrays.asList(list)):"expected "+Arrays.toString(list)+", got "+events;events.clear();}
 void contentTraversal(){
  // The first insertion of generic LayoutParams is legal in a PhoneWindow.
  FrameLayout test=new FrameLayout();
  View child=new View();
  test.addView(child,new ViewGroup.LayoutParams(80,120));
  tick(16);assert test.measures==1 && child.getLayoutParams() instanceof FrameLayout.LayoutParams;
  start();tick(16);
  FrameLayout content=app.window.content;
  View player=content.child;
  FrameLayout.LayoutParams lp=(FrameLayout.LayoutParams)player.getLayoutParams();
  assert content.measures==1 && lp.width==1080 && lp.height==1920;
  lp.gravity=17;lp.leftMargin=7;lp.topMargin=8;lp.rightMargin=9;lp.bottomMargin=10;
  int updates=player.layoutUpdates;
  holder.change(true,910,1740);tick(16);
  assert content.measures==2 && player.layoutUpdates==updates+1;
  assert player.getLayoutParams()==lp && lp.width==910 && lp.height==1740;
  assert lp.gravity==17 && lp.leftMargin==7 && lp.topMargin==8 && lp.rightMargin==9 && lp.bottomMargin==10;
  Surface before=surface;
  proc.retrySurface();tick(16);
  assert surface!=before && player.getLayoutParams()==lp;
  assert player.layoutUpdates==updates+1 && content.measures==2:"same size caused a relayout";
  holder.destroy();tick(0);assert player.getParent()==null && content.child==null;
  holder.change(true,900,1600);tick(16);
  assert content.measures==3 && content.child==player && player.requests==2 && app.window.installs==2;
  assert player.getLayoutParams() instanceof FrameLayout.LayoutParams;
  assert player.getWidth()==900 && player.getHeight()==1600;
  proc.dispose();tick(20000);assert host.errors.isEmpty() && player.getParent()==null;
 }
 void displayLifecycle(){
  start();
  View player=app.window.content.child;
  assert player instanceof LocalPlayer && player.getParent()==app.window.content;
  assert player.getWidth()==1080 && player.getHeight()==1920;
  assert player.requests==1 && app.window.installs==1;
  Surface first=surface;
  assert first!=holder.getSurface() && first.isValid();
  // Model two resizes arriving before UnityMain has finished the first one.
  displayDelay=60;
  holder.change(true,910,1740);tick(20);
  Surface second=surface;
  assert second!=first && first.isValid();
  assert player.getWidth()==910 && player.getHeight()==1740;
  holder.change(true,1250,2160);tick(39);
  Surface third=surface;
  assert first.isValid() && second.isValid() && third.isValid();
  assert player.getWidth()==1250 && player.getHeight()==2160;
  assert app.window.content.child==player && app.window.installs==1 && player.requests==1;
  tick(1);assert first.releases==1 && second.isValid();
  tick(20);assert second.releases==1 && third.isValid();
  holder.destroy();tick(0);
  assert third.releases==1 && player.getParent()==null && app.window.content.child==null;
  holder.change(true,900,1600);tick(0);
  assert app.window.installs==2 && app.window.content.child==player && player.requests==2;
  assert player.getWidth()==900 && player.getHeight()==1600;
  Surface fourth=surface;
  proc.retrySurface();tick(0);
  Surface last=surface;
  assert fourth.isValid() && last.isValid() && fourth!=last;
  proc.dispose();tick(20000);
  assert player.getParent()==null && app.window.isDestroyed();
  assert fourth.releases==1 && last.releases==1 && first.releases==1 && second.releases==1;
  assert holder.getSurface().releases==0:"released the host Surface";
  assert host.errors.isEmpty() && app.finished==1 && app.unbound==1 && System.exits==1;
 }
 void rejectedDisplayPost(){
  start();
  Surface old=surface;
  rejectDisplayPost=true;
  valid();error(23);
  assert app.window.isDestroyed() && app.window.content.child==null;
  assert old.releases==1 && holder.getSurface().releases==0;
 }
 void renderProgress(){
  start();
  assert host.stages.equals(Arrays.asList(35,36,37)):host.stages;
  proc.pausePlay();tick(26000);proc.resumePlay();tick(499);assert !host.stages.contains(39);
  renderCount=1;
  tick(1);assert host.stages.equals(Arrays.asList(35,36,37,39)):host.stages;
  renderCount=16;
  proc.pausePlay();proc.resumePlay();tick(20000);
  assert Collections.frequency(host.stages,39)==1;
  proc.dispose();tick(0);
  assert host.errors.isEmpty() && app.window.isDestroyed();
 }
 void noRender(boolean closeEarly){
  start();tick(closeEarly?90:17000);
  assert host.stages.equals(Arrays.asList(35,36,37)):host.stages;
  if(closeEarly){proc.dispose();tick(0);}
  renderCount=1;tick(500);
  assert !host.stages.contains(39):"late render after shutdown or polling limit";
  proc.dispose();tick(0);
  assert host.errors.isEmpty() && app.finished==1 && app.window.isDestroyed();
 }
 void test(){
  assert SandProcess.installed(app);app.getPackageManager().info.exported=true;assert !SandProcess.installed(app);app.getPackageManager().info.exported=false;
  proc.resumePlay();proc.focus(true);holder.change(false,1080,1920);holder.change(true,1,1);tick(250);
  assert app.binds==0;valid();tick(150);check("open");
  proc.quality(120,67);proc.view().touch(5);tick(25);check();
  ready=true;tick(20);check("attach","surface","resume","focustrue");
  proc.sync(false,rows::add);proc.view().touch(10);tick(0);
  check("read-1");assert rows.size()==1&&rows.get(0)[5]==0;
  root=1;proc.sync(false,rows::add);tick(0);check("read-1","quality120/67");
  assert Arrays.equals(rows.get(1),new int[]{720,3,3,3,2,1});
  proc.sync(true,rows::add);tick(0);check("read520");assert rows.get(2)[0]==520;
  proc.commit(520,3,450,6,rows::add);tick(0);assert Arrays.equals(rows.get(3),new int[]{450,3,3,6,2,1});
  proc.view().touch(22);proc.view().touch(111);proc.focus(false);proc.focus(true);tick(0);
  check("touch22","touch111","focusfalse","focustrue");
  proc.pausePlay();proc.view().touch(4);tick(0);check("focusfalse","pause");
  proc.resumePlay();tick(0);check("resume","quality120/67","focustrue");
  Surface a=surface;valid();tick(0);check("attach","surface");assert a.released;
  Surface b=surface;holder.destroy();proc.view().touch(78);tick(0);check("focusfalse","pause","detach");assert b.released;
  valid();tick(0);check("attach","surface","resume","quality120/67","focustrue","quality120/67");
  proc.measure(true);tick(760);assert proc.measured()==60;proc.measure(false);tick(0);assert proc.measured()==-1;
  Messenger.sender=8057;proc.view().touch(909);tick(0);check();Messenger.sender=android.os.Process.myUid();
  app.svc.playerClosed();app.svc.playerClosed();error(24);proc.onServiceDisconnected(null);error(24);
  System.out.println("Delayed init, invalid surface gate, focus, touches, wallet read/seed/commit, pause, resize, recreate, samples, foreign UID and engine quit passed.");
 }
 void rejectUnattached() throws Exception{
  SandPlayerService service=new SandPlayerService();
  // A service/display context used to pass this constructor and crash at JNI.
  java.lang.reflect.Constructor<LocalPlayer> ctor=LocalPlayer.class.getDeclaredConstructor(SandActivity.class,SandPlayerService.class);
  for(Context wrong:new Context[]{new Context(),service,new android.app.Activity()}){
   try{ctor.newInstance(wrong,service);throw new AssertionError("non-activity accepted");}
   catch(IllegalArgumentException expected){}
  }
  for(SandActivity a:new SandActivity[]{null,new SandActivity()}){
   try{new LocalPlayer(a,service);throw new AssertionError("unattached activity accepted");}
   catch(IllegalStateException expected){}
  }
  SandActivity restored=new SandActivity();
  restored.attach(new Intent().setClassName(app,SandActivity.class.getName()).putExtra("launch",1));
  tick(0);assert restored.isDestroyed();
  try{new LocalPlayer(restored,service);throw new AssertionError("destroyed activity accepted");}
  catch(IllegalStateException expected){}
  check();
 }
 void windowTest(){
  app.autoResume=true;ready=true;
  proc.resumePlay();proc.focus(false);valid();tick(0);
  assert proc.windowActive()&&currentActivity==app.window&&currentContext==app.window;
  Window w=app.window.getWindow();
  int transparent=WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE|WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
  assert (w.flags&transparent)==transparent&&(w.flags&WindowManager.LayoutParams.FLAG_DIM_BEHIND)==0;
  assert w.background==android.R.color.transparent&&w.animations==0;
  app.window.setRequestedOrientation(1);
  check("open","attach","surface","resume","focustrue");
  app.window.pause();check("focusfalse");
  app.window.resume();check("focustrue");
  proc.focus(true);tick(0);app.window.pause();check("focustrue","focustrue");
  proc.focus(false);tick(0);check("focusfalse");
  app.window.resume();check("focustrue");
  proc.pausePlay();tick(0);check("focusfalse","pause");
  app.window.pause();app.window.resume();check();
  proc.resumePlay();tick(0);check("resume","focustrue");
  // A restored activity cannot take an already claimed session.
  SandActivity duplicate=new SandActivity();
  duplicate.attach(app.launch);tick(0);
  assert duplicate.isDestroyed()&&currentActivity==app.window;
  check();
  Surface old=surface;
  proc.dispose();proc.dispose();tick(16000);
  assert old.released&&currentActivity==null&&currentContext==null;
  assert app.window.isDestroyed()&&!proc.windowActive()&&app.unbound==1;
  assert host.errors.isEmpty()&&System.exits==1;
  check("focusfalse","pause","detach","destroy");
 }
 void delayedWindow(){
  app.delayed=true;start();assert proc.windowActive()&&app.window==null;
  check();
  SandActivity stale=new SandActivity();
  stale.attach(new Intent().setClassName(app,SandActivity.class.getName()).putExtra("launch",-1));
  tick(0);assert stale.isDestroyed();check();
  app.createWindow();tick(0);check("open","attach","surface","resume","focustrue");
  assert currentActivity==app.window;
  app.window.destroyWindow();error(26);
  assert currentActivity==null&&currentContext==null&&System.exits==1;
  proc.onServiceDisconnected(null);tick(16000);
  assert host.errors.size()==1;
 }
 void rapidReentry() throws Exception{
  start();
  proc.dispose();
  // Android can deliver a new OPEN between service destruction and its
  // posted process-exit callback. A new session must survive that callback.
  SandPlayerService next=new SandPlayerService();
  SandActivity fresh=new SandActivity();
  Messenger mailbox=new Messenger(next.onBind(new Intent()));
  Message open=Message.obtain(null,SandProcess.OPEN,0,0);
  open.replyTo=new Messenger(new Handler(Looper.getMainLooper(),m->{
   if(m.what==SandProcess.WINDOW)
    fresh.attach(new Intent().setClassName(app,SandActivity.class.getName()).putExtra("launch",m.arg1));
   return true;
  }));
  mailbox.send(open);open.recycle();tick(0);
  assert app.window.isDestroyed()&&!fresh.isDestroyed()&&currentActivity==fresh&&System.exits==0;
  next.onDestroy();
  assert System.exits==0:"process exited during service teardown";
  tick(0);
  assert fresh.isDestroyed()&&currentActivity==null&&currentContext==null&&System.exits==1;
 }
 public static void main(String[] args)throws Exception{
  new SandProcessCheck().contentTraversal();
  System.out.println("FrameLayout traversal, resize, same-size retry and remount passed.");
  new SandProcessCheck().rejectUnattached();
  new SandProcessCheck().windowTest();
  new SandProcessCheck().delayedWindow();
  new SandProcessCheck().rapidReentry();
  System.out.println("Real LocalPlayer guard, window ownership, stale intents, touch transparency, paired focus, shutdown and re-entry passed.");
  new SandProcessCheck().displayLifecycle();
  new SandProcessCheck().renderProgress();
  new SandProcessCheck().noRender(true);
  new SandProcessCheck().noRender(false);
  new SandProcessCheck().rejectedDisplayPost();
  System.out.println("RGBA target, mount/resize/unmount, deferred Surface release, render progress and polling cleanup passed.");
  new SandProcessCheck().test();
  SandProcessCheck a=new SandProcessCheck();a.app.ok=false;a.begin();a.error(11);
  a=new SandProcessCheck();a.begin();a.proc.onServiceDisconnected(null);a.error(12);
  a=new SandProcessCheck();a.start();a.proc.onBindingDied(null);a.error(13);
  a=new SandProcessCheck();a.start();a.proc.onNullBinding(null);a.error(14);
  a=new SandProcessCheck();a.start();a.proc.onServiceDisconnected(null);a.error(16);
  a=new SandProcessCheck();a.start();Messenger.broken=true;a.proc.focus(false);a.error(15);
  a=new SandProcessCheck();failInit=true;a.begin();a.error(21);
  a=new SandProcessCheck();a.begin();tick(5020);a.error(22);
  a=new SandProcessCheck();failAttach=true;a.start();a.error(23);
  a=new SandProcessCheck();a.start();root=1;a.proc.sync(false,a.rows::add);tick(0);failInput=true;a.proc.view().touch(7);a.error(25);
  a=new SandProcessCheck();a.begin();a.proc.pausePlay();ready=true;tick(35);a.check("open");a.proc.resumePlay();tick(0);a.check("attach","surface","resume","focustrue");
  a=new SandProcessCheck();a.begin();a.holder.destroy();ready=true;tick(30);a.check("open");a.valid();tick(0);a.check("attach","surface","resume","focustrue");
  System.out.println("Transport and engine failure codes 11–16,21–25 and interrupted startup passed.");
  a=new SandProcessCheck();a.app.home=false;a.start();a.check();assert a.app.launch==null;
  a.proc.pausePlay();a.app.home=true;a.proc.resumePlay();tick(0);assert currentActivity==a.app.window;
  a.proc.dispose();tick(0);assert a.host.errors.isEmpty()&&System.exits==1;
  a=new SandProcessCheck();a.app.badPath=true;a.start();a.error(21);a.check();assert System.exits==0;
  a=new SandProcessCheck();a.app.denied=true;a.start();a.error(26);a.check();assert System.exits==0;
  a=new SandProcessCheck();a.app.delayed=true;a.start();tick(15001);a.error(26);
  a.app.createWindow();tick(0);a.check();assert a.app.window.isDestroyed()&&System.exits==0;
  a=new SandProcessCheck();a.begin();a.proc.dispose();ready=true;tick(16000);assert a.host.errors.isEmpty();
  a.check("open","destroy");assert a.app.window.isDestroyed()&&System.exits==1;
  a=new SandProcessCheck();Build.VERSION.SDK_INT=26;a.start();a.check("open","attach","surface","resume","focustrue");
  a.proc.dispose();tick(0);assert System.exits==0;
  a=new SandProcessCheck();Application.name="cn.twoplay.arcade.unity";a.start();a.proc.dispose();tick(0);
  assert System.exits==0&&currentActivity==null;
  a=new SandProcessCheck();Application.name="cn.twoplay.arcade.unity:sand-other";a.start();a.proc.dispose();tick(0);
  assert System.exits==0;
  a=new SandProcessCheck();a.start();failDestroy=true;a.proc.dispose();tick(0);
  assert currentActivity==null&&currentContext==null&&System.exits==1;
  System.out.println("Failed launch, timeout, invalid path, early shutdown, release failure and exact API/process exit guards passed.");
 }
}
