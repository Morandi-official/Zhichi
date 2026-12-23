package cn.twoplay.arcade;
import android.os.*;
import android.content.Context;
import android.view.*;
import java.util.*;
import static android.os.Looper.tick;
import static cn.twoplay.arcade.LocalPlayer.*;
public class SandProcessCheck {
 MainActivity app=new MainActivity();
 SandHost host=new SandHost();
 SandProcess proc=new SandProcess(app,host);
 SurfaceHolder holder=((SurfaceView)proc.view()).getHolder();
 List<int[]> rows=new ArrayList<>();
 SandProcessCheck(){
  Looper.reset();events.clear();ready=false;root=0;failInit=false;failAttach=failInput=false;surface=null;
  Messenger.broken=false; Messenger.sender=android.os.Process.myUid(); Context.noWindow=false;
 }
 void valid(){holder.change(true,1080,1920);}
 void begin(){proc.resumePlay();proc.focus(true);valid();tick(0);}
 void start(){ready=true;begin();}
 void error(int n){tick(0);assert host.errors.equals(Arrays.asList(n)):host.errors;assert app.unbound==(app.ok?1:0);}
 void check(String...list){assert events.equals(Arrays.asList(list)):"expected "+Arrays.toString(list)+", got "+events;events.clear();}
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
 public static void main(String[] args){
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
  a=new SandProcessCheck();Context.noWindow=true;a.start();assert a.host.errors.isEmpty();a.check("open","attach","surface","resume","focustrue");
  a=new SandProcessCheck();a.begin();a.proc.dispose();ready=true;tick(6000);assert a.host.errors.isEmpty();a.check("open");
  a=new SandProcessCheck();android.os.Build.VERSION.SDK_INT=26;a.start();a.check("open","attach","surface","resume","focustrue");
  System.out.println("Display-context fallback, teardown during startup and API26 branch passed.");
 }
}
