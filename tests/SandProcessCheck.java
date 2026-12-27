package cn.twoplay.arcade;
import android.os.*;
import android.app.Application;
import android.content.*;
import android.view.*;
import android.widget.FrameLayout;
import com.unity3d.player.LocalGame;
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
  pauseTimeout=detachTimeout=false;
  Looper.reset();events.clear();ready=false;root=0;failInit=false;failAttach=failInput=false;surface=null;
  Messenger.broken=false; Messenger.sender=android.os.Process.myUid();
  android.os.Process.kills=0;System.exits=0;Build.VERSION.SDK_INT=35;Application.name="cn.twoplay.arcade.unity:sand";
  currentContext=null;currentActivity=null;failDestroy=false;
  displayDelay=renderCount=renderState=renderReads=LocalGame.glDelay=0;
  rejectDisplayPost=invalidateBeforePlay=internalDisplay=SandFirstWindow.enabled=false;
  SandFirstWindow.current=null;
  Surface.copies.clear();
  assert holder.format==android.graphics.PixelFormat.RGBA_8888;
 }
 void valid(){holder.change(true,1080,1920);}
 void begin(){proc.resumePlay();proc.focus(true);valid();tick(0);}
 void start(){ready=true;begin();}
 void error(int n){tick(0);assert host.errors.equals(Arrays.asList(n)):host.errors;assert app.unbound==(app.ok?1:0);}
 void check(String...list){assert events.equals(Arrays.asList(list)):"expected "+Arrays.toString(list)+", got "+events;events.clear();}
 void released(){
  for(Surface copy:Surface.copies)assert copy.releases==1:"IPC Surface release count: "+copy.releases;
  assert holder.getSurface().releases==0:"released the host Surface";
 }
 static final int MOUNTED=1,DISPLAY_ACK=2,INVALID_PLAY=4,RESUMED=8,FOCUSED=16,GL_ACK=32,RENDER_ACK=64,RETRIED=128;
 static final int WINDOW_START=256,WINDOW_READY=512,WINDOW_HANDOFF=1024;
 int markers(){int mask=0;for(int[] row:host.details)mask|=row[0];return mask;}
 boolean flagged(int mask){return (markers()&mask)==mask;}
 boolean observed(int state){
  for(int[] row:host.details)if((row[1]&7)==state)return true;
  return false;
 }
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
  android.view.WindowInsets display=new android.view.WindowInsets(new Object(),32);
  android.view.WindowInsets board=player.dispatchApplyWindowInsets(display);
  assert board.hole==null&&display.hole!=null&&board.navigation==32;
  assert player.dispatchApplyWindowInsets(board)==board;
  int api=Build.VERSION.SDK_INT;Build.VERSION.SDK_INT=26;
  assert player.dispatchApplyWindowInsets(display)==display;Build.VERSION.SDK_INT=api;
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
 void playRecovery(){
  invalidateBeforePlay=true;start();
  Surface first=surface;
  assert !first.isValid() && holder.getSurface().isValid();
  check("open","attach","surface");
  assert host.phase==36 && host.errors.isEmpty();
  int before=markers();
  proc.retrySurface();tick(300);
  assert surface!=first && surface.isValid() && first.releases==1;
  assert Collections.frequency(events,"resume")==1:"PLAY not recovered: "+events;
  assert (before&(MOUNTED|INVALID_PLAY))==(MOUNTED|INVALID_PLAY);
  assert (before&(RESUMED|FOCUSED|GL_ACK|RENDER_ACK))==0;
  assert events.contains("focustrue") && host.phase==37;
  assert flagged(RESUMED|FOCUSED|GL_ACK|DISPLAY_ACK|RETRIED);
  proc.retrySurface();tick(300);
  assert Collections.frequency(events,"resume")==1:"duplicate resume: "+events;
  Surface playing=surface;
  proc.pausePlay();proc.retrySurface();tick(2000);
  assert surface==playing && Collections.frequency(events,"resume")==1;
  proc.resumePlay();tick(300);
  assert Collections.frequency(events,"resume")==2;
  proc.dispose();tick(20000);assert host.errors.isEmpty() && System.exits==1;
 }
 void renderBeforeNotification(){
  // nativeRender returns before the GL callback has reached Android's handler.
  LocalGame.glDelay=250;start();renderCount=1;
  tick(99);assert host.phase==36;
  tick(1);assert host.phase==39:"render blocked by GL_READY: "+host.stages;
  assert !host.stages.contains(37) && !flagged(GL_ACK) && flagged(RENDER_ACK) && observed(3);
  tick(150);assert host.phase==39 && Collections.frequency(host.stages,39)==1;
  proc.dispose();tick(20000);assert host.phase==39 && host.errors.isEmpty();
 }
 void renderInFlight(){
  start();renderState=1;tick(5600);
  assert observed(1) && flagged(MOUNTED|DISPLAY_ACK|RESUMED|FOCUSED|GL_ACK);
  assert !flagged(RENDER_ACK) && host.phase==37;
  int count=host.details.size();tick(500);
  assert host.details.size()==count:"identical state reported on every poll";
  Surface first=surface;
  proc.retrySurface();tick(300);
  assert first==surface && first.isValid():"reattached during nativeRender";
  assert Collections.frequency(events,"attach")==1 && Collections.frequency(events,"resume")==1;
  assert host.phase==37 && !flagged(RENDER_ACK);
  renderCount=1;tick(100);
  assert host.phase==39 && observed(3) && flagged(RENDER_ACK);
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
 }
 void renderSkipped(int reason){
  // Native false, not running, no window and quitting are diagnostic only.
  renderState=reason;start();tick(500);
  assert observed(reason):"render state missing: "+reason;
  assert host.phase==37 && !flagged(RENDER_ACK);
  proc.pausePlay();tick(0);
  int reads=renderReads,reports=host.details.size();
  renderCount=1;tick(23000);
  assert renderReads==reads && host.details.size()==reports && !host.stages.contains(39);
  proc.dispose();tick(20000);assert host.errors.isEmpty();
 }
 void noGl(){
  LocalGame.glDelay=30000;start();tick(200);
  assert host.phase==36 && !flagged(GL_ACK) && renderReads>0;
  renderCount=1;tick(100);
  assert host.phase==39 && flagged(RENDER_ACK) && !flagged(GL_ACK);
  proc.dispose();tick(0);int reports=host.details.size();tick(31000);
  assert host.details.size()==reports && !host.stages.contains(37) && host.errors.isEmpty();
 }
 void staleDisplay(boolean detach){
  displayDelay=LocalGame.glDelay=250;start();tick(40);
  assert !flagged(DISPLAY_ACK) && flagged(MOUNTED|RESUMED);
  Surface old=surface;
  if(detach)holder.destroy();else holder.change(true,1060,1820);
  tick(210);
  assert old.releases==(detach?1:0);
  assert (markers()&(DISPLAY_ACK|GL_ACK))==0:"old display/GL confirmed a newer or detached Surface";
  tick(300);
  assert old.releases==1 && flagged(DISPLAY_ACK)!=detach && flagged(GL_ACK)!=detach;
  assert Collections.frequency(events,"resume")==1;
  proc.dispose();tick(20000);released();assert old.releases==1 && host.errors.isEmpty();
 }
 void staleGl(boolean detach){
  LocalGame.glDelay=250;start();tick(40);
  Surface first=surface;
  if(detach)holder.destroy();else proc.pausePlay();
  tick(40);
  int reads=renderReads;
  proc.retrySurface();tick(40);
  assert renderReads==reads && host.phase==36;
  if(detach){assert first.releases==1;valid();}else proc.resumePlay();
  tick(130);
  assert host.phase==36 && !flagged(GL_ACK):"old GL_READY crossed "+(detach?"detach":"pause")+": "+host.stages;
  tick(120);
  assert host.phase==37 && flagged(GL_ACK) && Collections.frequency(host.stages,37)==1:host.stages;
  proc.dispose();tick(20000);assert host.errors.isEmpty();
 }
 static void runtimeFlags(){
  try{
   SandActivity activity=new SandActivity();
   java.io.File dir=new java.io.File(".").getCanonicalFile();
   activity.internalDir=activity.externalDir=dir;
   assert activity.getFilesDir()==dir && activity.getExternalFilesDir(null)==dir;
   activity.prepareStorage();
   assert activity.storageStatus()==3;
   assert activity.getExternalFilesDir("typed")==dir && activity.storageStatus()==3;
   java.io.File external=activity.getExternalFilesDir(null);
   java.io.File internal=activity.getFilesDir();
   assert activity.storageStatus()==15;
   assert external.getPath().endsWith(java.io.File.separator+".");
   assert dir.getPath().equals(external.getParent());
   assert internal.getPath().endsWith(java.io.File.separator+".");
   assert activity.storageStatus()==127;
   assert activity.getPackageCodePath()!=null && activity.storageStatus()==127;
   Thread other=new Thread(()->activity.getPackageCodePath());
   other.start();
   try{other.join();}catch(InterruptedException e){throw new AssertionError(e);}
   assert activity.storageStatus()==255;
   assert dir.equals(external.getCanonicalFile()) && dir.equals(internal.getCanonicalFile());
   activity.finishStorage();
   assert activity.getFilesDir()==dir && activity.getExternalFilesDir(null)==dir;
   SandActivity noExternal=new SandActivity();
   noExternal.internalDir=dir;
   noExternal.prepareStorage();
   assert noExternal.getExternalFilesDir(null)==null;
   assert dir.equals(noExternal.getFilesDir().getCanonicalFile());
   String input="/lib/libil2cpp.so.bak\n/other/not-global-metadata.dat\n";
   assert SandPlayerService.mappedRuntime(new java.io.BufferedReader(
       new java.io.StringReader(input)))==4096;
   input+="unused /lib/libil2cpp.so\nunused /cache/global-metadata.dat\n";
   assert SandPlayerService.mappedRuntime(new java.io.BufferedReader(
       new java.io.StringReader(input)))==(4096|8192|16384);
  }catch(java.io.IOException badFixture){throw new AssertionError(badFixture);}
 }
 void replaceBeforeReady(){
  SandFirstWindow.enabled=true;start();
  app.window.resume();app.window.onWindowFocusChanged(true);
  SandFirstWindow old=SandFirstWindow.current;
  holder.destroy();tick(0);
  assert old.closes==1 && (app.window.getWindow().flags&WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)!=0;
  app.window.onWindowFocusChanged(false);
  valid();tick(0);
  assert SandFirstWindow.current!=old;
  SandFirstWindow.current.signal();tick(100);
  assert !events.contains("resume");
  app.window.onWindowFocusChanged(true);tick(0);
  assert Collections.frequency(events,"resume")==1;
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
 }
 void focusGate(boolean focusFirst){
  SandFirstWindow.enabled=true;displayDelay=150;
  start();
  Window w=app.window.getWindow();
  assert (w.flags&WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)!=0;
  assert (w.flags&WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)==0;
  app.window.resume();
  if(focusFirst)app.window.onWindowFocusChanged(true);
  SandFirstWindow.current.signal();
  tick(149);
  assert !events.contains("resume") && !flagged(DISPLAY_ACK);
  tick(1);
  assert flagged(DISPLAY_ACK);
  if(!focusFirst){
   // Neither the main window nor a retry is a real private-window focus event.
   proc.focus(true);proc.retrySurface();tick(50);
   assert !events.contains("resume") && !flagged(2048);
   app.window.pause();
   app.window.onWindowFocusChanged(true);tick(20);
   assert !events.contains("resume");
   app.window.resume();tick(0);
  }
  assert flagged(2048|RESUMED|FOCUSED) && Collections.frequency(events,"resume")==1;
  app.window.onWindowFocusChanged(false);
  assert events.get(events.size()-1).equals("focusfalse");
  app.window.onWindowFocusChanged(true);
  assert events.get(events.size()-1).equals("focustrue");
  assert Collections.frequency(events,"resume")==1;
  renderCount=1;tick(300);
  assert (w.flags&WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)!=0;
  assert (w.flags&WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)!=0;
  assert flagged(WINDOW_HANDOFF);
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
 }
 void noBackTarget(boolean modern,boolean recovered){
  if(!modern)Build.VERSION.SDK_INT=31;
  SandFirstWindow.enabled=true;start();
  SandActivity game=app.window;
  game.resume();game.onWindowFocusChanged(true);
  app.focused=false;proc.focus(false);SandFirstWindow.current.signal();tick(0);
  renderCount=1;tick(200);
  game.onWindowFocusChanged(false);
  if(recovered){app.focused=true;proc.focus(true);}
  tick(1000);
  int flags=game.getWindow().flags;
  assert (flags&WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE)!=0;
  assert ((flags&WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)!=0)==recovered:"no owner for Android Back";
  if(!recovered){
   assert !proc.keyFocus();
   game.onWindowFocusChanged(true);tick(0);
   assert proc.keyFocus()&&app.focusedCalls==1;
   game.onWindowFocusChanged(false);tick(0);
   assert !proc.keyFocus();
   game.onWindowFocusChanged(true);tick(0);
   host.loading=false;
   if(modern)game.getOnBackInvokedDispatcher().current.onBackInvoked();
   else game.onBackPressed();
   tick(0);
   assert app.backs==1&&host.backRequests==1&&!game.isFinishing();
   proc.pausePlay();tick(0);
   assert !proc.keyFocus()&&game.getOnBackInvokedDispatcher().current==null;
   assert (game.getWindow().flags&WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)!=0;
   proc.resumePlay();tick(1000);
   assert (game.getWindow().flags&WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)==0;
   app.focused=true;proc.focus(true);tick(0);
   assert (game.getWindow().flags&WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)!=0;
  }
  proc.dispose();tick(7000);released();assert game.getOnBackInvokedDispatcher().current==null;
 }
 void staleWindowFence(){
  SandFirstWindow.enabled=true;displayDelay=150;
  start();app.window.resume();
  SandFirstWindow initial=SandFirstWindow.current;
  initial.signal();tick(50);
  initial.signalled=false;
  app.window.onWindowFocusChanged(true);tick(120);
  assert !events.contains("resume");
  initial.signal();tick(149);
  assert !events.contains("resume");
  tick(1);assert Collections.frequency(events,"resume")==1;
  app.window.onWindowFocusChanged(false);
  renderCount=1;tick(300);
  assert flagged(WINDOW_HANDOFF) && events.get(events.size()-1).equals("focustrue");
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
 }
 void resizeDuringHandoff(){
  SandFirstWindow.enabled=true;displayDelay=150;
  start();app.window.resume();app.window.onWindowFocusChanged(true);
  SandFirstWindow.current.signal();tick(150);
  renderCount=1;tick(100);assert !internalDisplay;
  holder.change(true,1040,1910);tick(149);
  assert !flagged(WINDOW_HANDOFF);
  tick(1);assert flagged(WINDOW_HANDOFF);
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
 }
 void focusCancel(){
  SandFirstWindow.enabled=true;start();
  SandActivity activity=app.window;
  activity.resume();
  assert activity.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN,KeyEvent.KEYCODE_BACK,false));
  assert activity.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP,KeyEvent.KEYCODE_BACK,true));
  tick(0);assert host.backRequests==0;
  assert activity.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP,KeyEvent.KEYCODE_BACK,false));
  tick(0);assert host.backRequests==1;
  activity.onBackPressed();proc.dispose();tick(20000);
  assert host.backRequests==1;
  assert (activity.getWindow().flags&WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)!=0;
  assert !events.contains("resume");released();
 }
 void windowBoot(boolean pause){
  SandFirstWindow.enabled=true;start();
  SandFirstWindow initial=SandFirstWindow.current;
  assert initial!=null && initial.closes==0 && app.window.content.child instanceof LocalPlayer;
  assert app.window.content.child.getWidth()==252 && app.window.content.child.getHeight()==448;
  assert flagged(WINDOW_START) && (markers()&(DISPLAY_ACK|WINDOW_READY|WINDOW_HANDOFF))==0;
  proc.retrySurface();tick(20);
  assert SandFirstWindow.current==initial && initial.closes==0;
  assert !events.contains("resume") && !events.contains("attach");
  if(pause){proc.pausePlay();tick(0);}
  app.window.resume();app.window.onWindowFocusChanged(true);
  initial.signal();tick(100);
  if(pause){
   assert !events.contains("resume") && !events.contains("attach"):"played in background";
   proc.resumePlay();tick(100);
  }
  assert Collections.frequency(events,"resume")==1 && !events.contains("attach"):events;
  assert flagged(WINDOW_READY|DISPLAY_ACK) && !flagged(WINDOW_HANDOFF);
  assert host.phase!=39 && internalDisplay;
  renderCount=1;tick(200);
  assert host.phase==39 && initial.closes==1 && !internalDisplay;
  assert flagged(RENDER_ACK|WINDOW_HANDOFF);
  assert surface!=holder.getSurface() && surface.isValid();
  assert Collections.frequency(events,"resume")==1 && Collections.frequency(events,"attach")==1:events;
  LocalPlayer owner=(LocalPlayer)app.window.content.child;
  View old=owner.glChild;
  assert old.getParent()==owner:"original queue abandoned before external presentation";
  Surface presenting=surface;
  proc.retrySurface();tick(100);
  assert presenting==surface&&presenting.isValid():"retry reused a producer still being presented";
  if(pause){
   holder.change(true,990,1830);tick(200);
   assert old.getParent()==owner:"resize released the pending queue";
   assert owner.getWidth()==252 && owner.getHeight()==448:"relayout of retained GL child";
   proc.sync(false,ignored->{});tick(200);
   assert old.getParent()==null:"confirmed output retained original queue";
   assert owner.getWidth()==990 && owner.getHeight()==1830:"stale host size after handoff";
  }
  Surface active=surface;
  proc.dispose();tick(20000);
  assert old.getParent()==null:"shutdown leaked original display";
  released();assert initial.closes==1 && active.releases==1;
  assert host.errors.isEmpty() && System.exits==1;
 }
 void stopWindowBoot(){
  SandFirstWindow.enabled=true;start();
  SandFirstWindow stale=SandFirstWindow.current;
  proc.dispose();tick(0);assert stale.closes==1;
  // A notification already posted to the host must not restart a dead game.
  stale.signal();tick(20000);
  released();
  assert !events.contains("resume") && !events.contains("attach") && host.phase==36;
  assert app.window.isDestroyed() && host.errors.isEmpty() && System.exits==1;
 }
 void forceDirect(){
  SandFirstWindow.enabled=true;
  host.direct=true;
  invalidateBeforePlay=true;
  start();
  assert !host.direct && !host.takeDirect() && SandFirstWindow.current==null;
  assert (app.window.getWindow().flags&WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE)!=0;
  assert !flagged(2048);
  assert flagged(MOUNTED|INVALID_PLAY) && !flagged(WINDOW_START) && !events.contains("resume");
  proc.retrySurface();tick(100);
  assert flagged(RETRIED|FOCUSED|RESUMED|GL_ACK) && Collections.frequency(events,"resume")==1;
  assert SandFirstWindow.current==null && surface.isValid();
  renderCount=1;tick(100);
  assert host.phase==39 && !flagged(WINDOW_HANDOFF);
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
 }
 void invalidAtHandoff(){
  SandFirstWindow.enabled=true;start();
  SandFirstWindow initial=SandFirstWindow.current;
  app.window.resume();app.window.onWindowFocusChanged(true);
  initial.signal();tick(5600);
  proc.retrySurface();tick(0);
  // The last watchdog retry was spent while Unity was using its own window.
  // A fresh Surface must still restart handoff if the previous one disappeared.
  Surface target=Surface.copies.get(0);
  target.valid=false;renderCount=1;tick(100);
  assert flagged(INVALID_PLAY) && host.phase!=39 && !events.contains("attach");
  holder.change(true,1040,1850);tick(200);
  assert target.releases==1 && host.phase==39 && flagged(WINDOW_HANDOFF):"handoff stuck after new Surface";
  assert Collections.frequency(events,"resume")==1 && Collections.frequency(events,"attach")==1;
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
 }
 void resizeBurstBeforeRender(){
  SandFirstWindow.enabled=true;start();
  app.window.resume();app.window.onWindowFocusChanged(true);
  SandFirstWindow.current.signal();tick(0);
  // A high-refresh inset animation can resize the host more than 160
  // times long before the first native render has returned.
  for(int i=0;i<175;i++){
   holder.change(true,1080,1920-i);
   if(i==62)proc.retrySurface();
   tick(8);
  }
  assert internalDisplay && host.phase==37 && !flagged(RENDER_ACK);
  int reads=renderReads;
  renderCount=1;tick(100);
  assert host.phase==39 && flagged(WINDOW_HANDOFF):"resize burst exhausted render polling after "+reads+" reads";
  assert reads==15:"expected one initial check plus fourteen timed polls, got "+reads;
  assert Collections.frequency(events,"resume")==1 && Collections.frequency(events,"attach")==1;
  assert app.window.content.child.getHeight()==448 && surface.isValid();
  proc.sync(false,rows::add);tick(0);
  assert app.window.content.child.getWidth()==1080 && app.window.content.child.getHeight()==1746;
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
 }
 void rankMessages(){
  start();proc.rank(false);tick(0);assert !events.contains("rank-open");
  root=1;proc.sync(false,rows::add);tick(0);
  Messenger.sender=android.os.Process.myUid()+1;
  proc.rank(false);proc.rank(true);tick(0);
  assert !events.contains("rank-open")&&!events.contains("rank-close");
  Messenger.sender=android.os.Process.myUid();
  for(int i=0;i<3;i++){proc.rank(false);proc.rank(true);tick(0);}
  proc.pausePlay();proc.rank(false);proc.rank(true);tick(0);
  assert Collections.frequency(events,"rank-open")==3;
  assert Collections.frequency(events,"rank-close")==3;
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
 }
 void homeRefreshEvents(){
  LocalGame.homeChanges=0;
  start();proc.view().touch(7,MotionEvent.ACTION_UP);tick(0);
  proc.pausePlay();proc.resumePlay();tick(0);
  assert LocalGame.homeChanges==0:"home checks competed with startup";
  root=2;proc.sync(false,rows::add);tick(0);
  for(int a:new int[]{MotionEvent.ACTION_DOWN,MotionEvent.ACTION_MOVE,MotionEvent.ACTION_CANCEL,
          MotionEvent.ACTION_POINTER_UP|(1<<8)})proc.view().touch(8,a);
  tick(0);
  assert Collections.frequency(events,"touch8")==4&&LocalGame.homeChanges==0;
  proc.view().touch(9,MotionEvent.ACTION_UP);tick(0);
  assert events.contains("touch9")&&LocalGame.homeChanges==1;
  proc.pausePlay();proc.view().touch(10,MotionEvent.ACTION_UP);tick(0);
  assert !events.contains("touch10")&&LocalGame.homeChanges==1;
  proc.resumePlay();tick(0);
  assert LocalGame.homeChanges==2;
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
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
  proc.sync(true,rows::add);tick(0);check("read5200");assert rows.get(2)[0]==5200;
  proc.commit(5200,3,5130,6,rows::add);tick(0);assert Arrays.equals(rows.get(3),new int[]{5130,3,3,6,2,1});
  app.svc.getPackageManager().pkg.firstInstallTime=1798199471999L;
  proc.sync(true,i->{});tick(0);check("upgrade","read5200");
  app.svc.getPackageManager().pkg.firstInstallTime=1798199472000L;
  proc.sync(true,i->{});tick(0);check("read5200");
  proc.mail("brief",0,0,0,0,i->{assert Arrays.equals(i,new int[]{720,3,4,5,2,1,1});});tick(0);check("brief");
  proc.mail("mail:00abcdef98765432ff12345600000001",93,1,2,3,
    i->{assert Arrays.equals(i,new int[]{813,4,6,8,2,1,1});});tick(0);check("mail");
  proc.voucher(0,0,0,i->{assert i[0]==0;});tick(0);check("pass0/0/0");
  proc.voucher(750,31,2,i->{assert i[0]==2;});tick(0);check("pass750/31/2");
  proc.view().touch(22);proc.view().touch(111);proc.focus(false);proc.focus(true);tick(0);
  check("touch22","touch111","focusfalse","focustrue");
  proc.pausePlay();proc.view().touch(4);tick(0);check("focusfalse","pause");
  proc.resumePlay();tick(0);check("resume","quality120/67","focustrue");
  Surface a=surface;valid();tick(0);check("attach","surface");assert a.released;
  Surface b=surface;holder.destroy();proc.view().touch(78);tick(0);check("focusfalse","pause","detach");assert b.released;
  valid();tick(0);check("attach","surface","resume","quality120/67","focustrue");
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
 void strandedExit(boolean playable,boolean replaced,String name){
  Application.name=name;start();
  if(playable){root=1;proc.sync(false,rows::add);tick(0);assert rows.get(0)[5]==1;}
  proc.dispose();tick(5999);
  assert android.os.Process.kills==0;
  if(replaced)new SandPlayerService().onBind(new Intent());
  // Our fake System.exit returns, simulating an Android process that
  // failed to terminate after its service was torn down.
  tick(1);
  int expected=!playable&&!replaced&&name.equals("cn.twoplay.arcade.unity:sand")?1:0;
  assert android.os.Process.kills==expected:android.os.Process.kills;
 }
 void replacedDuringTimeout(){
  start();pauseTimeout=true;
  proc.dispose();
  new Handler(Looper.getMainLooper()).post(()->new SandPlayerService().onBind(new Intent()));
  tick(7000);released();
  assert !events.contains("destroy")&&android.os.Process.kills==0&&System.exits==0;
 }
 void unsafeExit(boolean pause,boolean detach,boolean recovered,boolean playable,boolean privateApp){
  if(!privateApp)Application.name="cn.twoplay.arcade.unity";
  start();
  if(playable){root=1;proc.sync(false,rows::add);tick(0);assert rows.get(0)[5]==1;}
  pauseTimeout=pause;detachTimeout=detach;
  if(recovered){
   proc.pausePlay();tick(0);pauseTimeout=detachTimeout=false;
   proc.resumePlay();tick(0);
  }
  proc.dispose();tick(0);released();
  boolean abandon=privateApp&&!playable&&!recovered&&(pause||detach);
  assert events.contains("destroy")!=abandon:"destroy must not unload a busy pre-game engine: "+events;
  assert android.os.Process.kills==(abandon?1:0);
  assert System.exits==(privateApp&&!abandon?1:0);
  assert app.unbound==1&&app.window.isDestroyed();
 }
 void sceneTimeout(boolean timedOut,boolean rebind,boolean foreign,boolean wrongLaunch) throws Exception {
  // A valid low-resolution row reaches the engine, but never reaches the
  // client. The full-resolution resize may outlast the host's scene budget.
  proc.bootSize(1080,2400);ready=true;renderCount=1;proc.resumePlay();proc.focus(true);
  holder.change(true,922,2048);tick(200);
  assert flagged(RENDER_ACK);
  root=1;proc.sync(false,rows::add);tick(0);
  assert rows.size()==1&&rows.get(0)==null&&holder.restores==1;
  if(foreign)Messenger.sender=9087;
  if(wrongLaunch){
   Messenger mailbox=new Messenger(app.svc.onBind(new Intent()));
   Message bad=Message.obtain(null,SandProcess.ABORT_SCENE,app.launch.getIntExtra("launch",0)+1,0);
   mailbox.send(bad);bad.recycle();
  }else{proc.abortSceneWait();proc.abortSceneWait();}
  tick(0);Messenger.sender=android.os.Process.myUid();
  pauseTimeout=timedOut;
  proc.dispose();tick(0);released();
  boolean rejected=foreign||wrongLaunch;
  if(timedOut&&!rejected){
   assert !events.contains("destroy")&&android.os.Process.kills==1&&System.exits==0;
   tick(7000);assert android.os.Process.kills==1;
  }else{
   assert events.contains("destroy")&&System.exits==1;
   tick(5999);assert android.os.Process.kills==0;
   if(rebind)new SandPlayerService().onBind(new Intent());
   tick(1);assert android.os.Process.kills==(rebind||rejected?0:1);
  }
  assert app.unbound==1&&app.window.isDestroyed();
 }
 void hdWindowBoot(int width,int height,int bootWidth){
  boolean limited=height>2048;
  int loadingWidth=limited?1152:width,loadingHeight=limited?2048:height;
  SandFirstWindow.enabled=true;
  proc.bootSize(width,height);ready=true;proc.resumePlay();proc.focus(true);
  assert holder.fixedWidth==(limited?loadingWidth:0) && holder.fixedHeight==(limited?loadingHeight:0);
  holder.change(true,loadingWidth,loadingHeight);tick(0);
  View player=app.window.content.child;
  assert player.getWidth()==bootWidth && player.getHeight()==448;
  app.window.resume();app.window.onWindowFocusChanged(true);
  SandFirstWindow.current.signal();tick(100);
  renderCount=1;tick(100);
  assert flagged(RENDER_ACK|WINDOW_HANDOFF) && player.getHeight()==448;
  proc.sync(false,rows::add);tick(16);
  assert player.getWidth()==loadingWidth && player.getHeight()==loadingHeight;
  proc.view().touch(30);tick(0);assert !events.contains("touch30");
  root=1;proc.sync(false,rows::add);tick(0);
  if(limited){
   assert rows.get(1)==null && holder.restores==1;
   proc.view().touch(31);tick(0);assert !events.contains("touch31");
   holder.change(true,width,height);tick(16);
   proc.sync(false,rows::add);tick(0);
  }else assert holder.restores==0;
  assert rows.get(rows.size()-1)[5]==1;
  assert player.getWidth()==width && player.getHeight()==height;
  proc.view().touch(32);tick(0);assert events.contains("touch32");
  proc.dispose();tick(20000);released();assert host.errors.isEmpty();
 }
 void startupSize(){
  proc.bootSize(300,444);
  assert holder.fixedWidth==0 && holder.restores==0;
  proc.bootSize(720,1600);
  assert holder.fixedWidth==0 && holder.restores==0;
  proc.bootSize(1080,1920);
  assert holder.fixedWidth==0 && holder.restores==0;
  proc.bootSize(380,622);
  assert holder.fixedWidth==0 && holder.fixedHeight==0;
  proc.bootSize(1024,2048);
  assert holder.fixedWidth==0 && holder.fixedHeight==0;
  proc.bootSize(2120,3000);
  assert holder.fixedWidth==1447 && holder.fixedHeight==2048;
  proc.bootSize(1620,2880);
  assert holder.fixedWidth==1152 && holder.fixedHeight==2048;
  proc.bootSize(1080,2400);
  assert holder.fixedWidth==922 && holder.fixedHeight==2048;
  ready=true;proc.resumePlay();proc.focus(true);
  holder.change(true,922,2048);tick(0);
  proc.sync(false,rows::add);tick(0);
  assert holder.restores==0 && rows.size()==1;
  proc.view().touch(0);tick(0);assert !events.contains("touch0");
  root=1;proc.sync(false,rows::add);tick(0);
  assert holder.restores==1 && rows.get(1)==null;
  proc.sync(false,rows::add);tick(0);
  assert rows.get(2)==null;
  holder.change(true,1080,2400);tick(0);
  proc.sync(false,rows::add);tick(0);
  assert rows.get(3)[5]==1;
  proc.bootSize(2120,3000);
  assert holder.fixedWidth==0 && holder.restores==1;
  proc.pausePlay();proc.resumePlay();tick(0);
  proc.dispose();tick(0);released();
 }
 void restoreFence(boolean windowFirst,boolean cancel){
  app.autoResume=true;start();root=1;proc.sync(false,rows::add);tick(0);
  app.window.pause();proc.pausePlay();holder.destroy();tick(0);
  events.clear();
  displayDelay=100;
  proc.resumePlay();valid();tick(25);
  assert !events.contains("resume");
  // An older display completion cannot release a newer queue.
  holder.change(true,720,1540);tick(25);
  if(windowFirst)app.window.resume();
  if(cancel)proc.pausePlay();
  tick(51);
  assert !events.contains("resume");
  tick(25);
  if(!windowFirst){
   assert !events.contains("resume");
   app.window.resume();tick(0);
  }
  assert Collections.frequency(events,"resume")== (cancel?0:1):events;
  assert host.errors.isEmpty();
  proc.dispose();tick(20000);released();
 }
 public static void main(String[] args)throws Exception{
  for(int api:new int[]{26,34,35}){
   for(int i=0;i<4;i++){
    Build.VERSION.SDK_INT=api;
    SandProcessCheck check=new SandProcessCheck();
    Build.VERSION.SDK_INT=api;
    check.restoreFence((i&1)!=0,(i&2)!=0);
   }
  }
  Build.VERSION.SDK_INT=35;
  System.out.println("Twelve display/window restore, supersede and cancellation checks passed.");
  new SandProcessCheck().homeRefreshEvents();
  new SandProcessCheck().rankMessages();
  new SandProcessCheck().startupSize();
  new SandProcessCheck().hdWindowBoot(350,624,251);
  new SandProcessCheck().hdWindowBoot(528,940,252);
  new SandProcessCheck().hdWindowBoot(1080,1920,252);
  new SandProcessCheck().hdWindowBoot(1620,2880,252);
  System.out.println("Compact/HD phone/tablet loading, retained bootstrap, final board size and touch guards passed.");
  new SandProcessCheck().sceneTimeout(false,false,false,false);
  new SandProcessCheck().sceneTimeout(true,false,false,false);
  new SandProcessCheck().sceneTimeout(false,true,false,false);
  new SandProcessCheck().sceneTimeout(false,false,true,false);
  new SandProcessCheck().sceneTimeout(false,false,false,true);
  System.out.println("S32 partial handoff exit, pause timeout, new binding and stale owner guards passed.");
  new SandProcessCheck().noBackTarget(true,false);
  new SandProcessCheck().noBackTarget(false,false);
  new SandProcessCheck().noBackTarget(true,true);
  new SandProcessCheck().replacedDuringTimeout();
  new SandProcessCheck().unsafeExit(true,true,false,false,true);
  new SandProcessCheck().unsafeExit(true,false,false,false,true);
  new SandProcessCheck().unsafeExit(false,true,false,false,true);
  new SandProcessCheck().unsafeExit(true,false,true,false,true);
  new SandProcessCheck().unsafeExit(true,true,false,true,true);
  new SandProcessCheck().unsafeExit(true,true,false,false,false);
  new SandProcessCheck().strandedExit(false,false,"cn.twoplay.arcade.unity:sand");
  new SandProcessCheck().strandedExit(true,false,"cn.twoplay.arcade.unity:sand");
  new SandProcessCheck().strandedExit(false,true,"cn.twoplay.arcade.unity:sand");
  new SandProcessCheck().strandedExit(false,false,"cn.twoplay.arcade.unity");
  new SandProcessCheck().contentTraversal();
  System.out.println("FrameLayout traversal, resize, same-size retry and remount passed.");
  new SandProcessCheck().rejectUnattached();
  new SandProcessCheck().windowTest();
  new SandProcessCheck().delayedWindow();
  new SandProcessCheck().rapidReentry();
  System.out.println("Real LocalPlayer guard, window ownership, stale intents, touch transparency, paired focus, shutdown and re-entry passed.");
  new SandProcessCheck().displayLifecycle();
  new SandProcessCheck().playRecovery();
  new SandProcessCheck().renderBeforeNotification();
  new SandProcessCheck().renderInFlight();
  for(int reason:new int[]{2,4,5,6})new SandProcessCheck().renderSkipped(reason);
  new SandProcessCheck().noGl();
  new SandProcessCheck().staleGl(false);
  new SandProcessCheck().staleGl(true);
  new SandProcessCheck().staleDisplay(false);
  new SandProcessCheck().staleDisplay(true);
  System.out.println("PLAY recovery, independent render progress, diagnostic flags and stale display/GL guards passed.");
  runtimeFlags();
  new SandProcessCheck().replaceBeforeReady();
  new SandProcessCheck().focusGate(true);
  new SandProcessCheck().focusGate(false);
  new SandProcessCheck().staleWindowFence();
  new SandProcessCheck().resizeDuringHandoff();
  new SandProcessCheck().focusCancel();
  new SandProcessCheck().windowBoot(false);
  new SandProcessCheck().windowBoot(true);
  new SandProcessCheck().stopWindowBoot();
  new SandProcessCheck().invalidAtHandoff();
  new SandProcessCheck().resizeBurstBeforeRender();
  new SandProcessCheck().forceDirect();
  System.out.println("Window readiness, PLAY deferral, pause, handoff and cancelled bootstrap passed.");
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
