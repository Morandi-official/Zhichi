"""Compile the real service, activity, LocalPlayer and client.
Android, IPC and the Unity runtime are fixtures. This does not launch Unity.
Run from the project root with a JDK and tools/ecj.jar. No device is required.
"""
from pathlib import Path
from os import pathsep
from subprocess import run, PIPE
import re
from tempfile import TemporaryDirectory
Path('lab').mkdir(exist_ok=True)
tmp=TemporaryDirectory(dir='lab')
base=Path(tmp.name)
src=base/'src'
out=base/'classes'
def cls(name,body='',extends='',imports='',typ='class'):
 p,n=name.rsplit('.',1)
 f=src/Path(name.replace('.','/')+'.java')
 f.parent.mkdir(parents=True,exist_ok=True)
 f.write_text('package '+p+';\n'+imports+'\npublic '+typ+' '+n+' '+extends+'{\n'+body+'\n}\n')
cls('android.os.Build','public static class VERSION {public static int SDK_INT=35;}')
cls('android.os.Process','''
 public static int kills;
 public static int myUid(){return 23001;}public static boolean is64Bit(){return true;}
 public static int myPid(){return 42;}
 public static void killProcess(int pid){assert pid==42;kills++;}
''')
cls('android.os.HandlerThread','''
 public HandlerThread(String name){} public void start(){}
 public Looper getLooper(){return Looper.getMainLooper();}
 public boolean quitSafely(){return true;}
''')
cls('android.os.IBinder',typ='interface')
cls('android.os.SystemClock','public static long uptimeMillis(){return Looper.now;}')
cls('android.os.RemoteException',extends='extends Exception')
cls('android.os.Looper','''
 static final Looper L=new Looper(); public static long now;static int seq;
 static class Job implements Comparable<Job> {
  long t;int id;Handler h;Runnable r;
  Job(Handler h,Runnable r,long n){this.r=r;this.h=h;t=now+n;id=++seq;}
  public int compareTo(Job x){return t==x.t?id-x.id:Long.compare(t,x.t);}
 }
 static PriorityQueue<Job> q=new PriorityQueue<>();
 public static Looper getMainLooper(){return L;}
 public static void tick(long delta){
  long to=now+delta;int i=0;
  while(!q.isEmpty()&&q.peek().t<=to){if(++i>10000)throw new AssertionError("runaway");Job j=q.remove();now=j.t;j.r.run();}
  now=to;
 }
 public static void reset(){q.clear();now=10000;}
''',imports='import java.util.*;')
cls('android.os.Handler','''
 public interface Callback {boolean handleMessage(Message m);}
 final Callback cb;
 public Handler(Looper l,Callback c){cb=c;}
 public Handler(Looper l){this(l,null);}
 public boolean post(Runnable r){return postDelayed(r,0);}
 public boolean postDelayed(Runnable r,long n){return Looper.q.add(new Looper.Job(this,r,n));}
 public void removeCallbacks(Runnable r){Looper.q.removeIf(j->j.h==this&&j.r==r);}
 public void removeCallbacksAndMessages(Object x){Looper.q.removeIf(j->j.h==this);}
''')
cls('android.os.Bundle','''
 public void putInt(String k,int n){put(k,n);}
 public int getInt(String k){return (Integer)getOrDefault(k,0);}
 public void putIntArray(String k,int[] a){put(k,a==null?null:a.clone());}
 public int[] getIntArray(String k){return (int[])get(k);}
 public void putString(String k,String v){put(k,v);}
 public String getString(String k){return (String)get(k);}
''',extends='extends java.util.HashMap<String,Object>')
cls('android.os.Message','''
 public int what,arg1,arg2,sendingUid; public Object obj; public Messenger replyTo;Bundle data;
 public static Message obtain(Handler h,int op,int a,int b){Message m=new Message();m.what=op;m.arg1=a;m.arg2=b;return m;}
 public Bundle getData(){if(data==null)data=new Bundle();return data;}
 public void setData(Bundle b){data=b;}
 public void recycle(){what=arg1=arg2=sendingUid=-1;obj=replyTo=null;data=null;}
''')
cls('android.os.Messenger','''
 final Handler h;public static boolean broken; public static int sender=Process.myUid();
 public Messenger(Handler h){this.h=h;}
 public Messenger(IBinder b){this(((Messenger)b).h);}
 public IBinder getBinder(){return this;}
 public void send(Message src)throws RemoteException{
  if(broken)throw new RemoteException();
  Message m=Message.obtain(null,src.what,src.arg1,src.arg2);
  m.sendingUid=sender;m.replyTo=src.replyTo;m.data=src.data;
  Object o=src.obj;
  if(o instanceof android.view.Surface)o=new android.view.Surface((android.view.Surface)o);
  if(o instanceof android.view.MotionEvent)o=new android.view.MotionEvent((android.view.MotionEvent)o);
  m.obj=o;h.post(()->h.cb.handleMessage(m));
 }
''',extends='implements IBinder')
cls('android.content.ComponentName','public final String name; public ComponentName(Context c,String s){name=s;}')
cls('android.content.Intent','''
 public static final int FLAG_ACTIVITY_NO_ANIMATION=0x10000;
 private ComponentName target;
 private final java.util.HashMap<String,Integer> extras=new java.util.HashMap<>();
 public int flags;
 public Intent setClassName(Context c,String s){target=new ComponentName(c,s);return this;}
 public ComponentName getComponent(){return target;}
 public Intent putExtra(String key,int n){extras.put(key,n);return this;}
 public int getIntExtra(String key,int fallback){return extras.getOrDefault(key,fallback);}
 public Intent addFlags(int n){flags|=n;return this;}
''')
cls('android.content.ServiceConnection','void onServiceConnected(ComponentName c,android.os.IBinder b);void onServiceDisconnected(ComponentName c);void onBindingDied(ComponentName c);void onNullBinding(ComponentName c);',typ='interface')
cls('android.content.res.Configuration','public Configuration(){}public Configuration(Configuration c){}')
cls('android.content.pm.ServiceInfo','public boolean enabled=true,exported;public String processName="cn.twoplay.arcade.unity:sand";')
cls('android.content.pm.PackageInfo','public long firstInstallTime;')
cls('android.content.pm.PackageManager','public PackageInfo pkg=new PackageInfo(); public PackageInfo getPackageInfo(String n,int flags){return pkg;} public ServiceInfo info=new ServiceInfo();public ServiceInfo getServiceInfo(android.content.ComponentName c,int f){return info;}')
cls('android.content.Context','''
 public java.io.File internalDir,externalDir;
 public java.io.File getFilesDir(){return internalDir;}
 public java.io.File getExternalFilesDir(String type){return externalDir;}
 public static final int BIND_AUTO_CREATE=1;
 final android.content.pm.PackageManager pm=new android.content.pm.PackageManager();
 public String getPackageName(){return "cn.twoplay.arcade.unity";}
 public android.content.pm.PackageManager getPackageManager(){return pm;}
 public String getPackageCodePath(){return "/fixture/base.apk";}
''')
cls('android.app.Application','''
 public static String name="cn.twoplay.arcade.unity:sand";
 public static String getProcessName(){return name;}
''')
cls('android.window.OnBackInvokedCallback','void onBackInvoked();',typ='interface')
cls('android.window.OnBackInvokedDispatcher','''
 public static final int PRIORITY_DEFAULT=0;
 public OnBackInvokedCallback current;
 public void registerOnBackInvokedCallback(int p,OnBackInvokedCallback cb){assert current==null;current=cb;}
 public void unregisterOnBackInvokedCallback(OnBackInvokedCallback cb){assert current==cb;current=null;}
''')
cls('android.app.Activity','''
 private final android.window.OnBackInvokedDispatcher dispatcher=new android.window.OnBackInvokedDispatcher();
 public android.window.OnBackInvokedDispatcher getOnBackInvokedDispatcher(){return dispatcher;}
 private android.view.Window window;
 public final android.widget.FrameLayout content=new android.widget.FrameLayout();
 public int installs;
 public void setContentView(android.view.View view,android.view.ViewGroup.LayoutParams params){
  assert com.unity3d.player.UnityPlayer.surface!=null||com.unity3d.player.UnityPlayer.internalDisplay:
      "View attached before display override";
  assert content.child==null:"duplicate content";
  installs++;content.addView(view,params);
 }
 private Intent intent;
 public boolean badPath;
 private boolean finishing,destroyed;
 public void attach(Intent i){intent=i;window=new android.view.Window();onCreate(null);}
 public void resume(){onResume();}
 public void pause(){onPause();}
 public void destroyWindow(){if(!destroyed)onDestroy();}
 public boolean isDestroyed(){return destroyed;}
 public boolean isFinishing(){return finishing;}
 public void finish(){
  finishing=true;
  new Handler(Looper.getMainLooper()).post(this::destroyWindow);
 }
 public Intent getIntent(){return intent;}
 public ComponentName getComponentName(){return intent==null?null:intent.getComponent();}
 public android.view.Window getWindow(){return window;}
 public String getPackageCodePath(){return badPath?null:super.getPackageCodePath();}
 public void setRequestedOrientation(int direction){throw new AssertionError("transparent activity changed orientation");}
 protected void onCreate(Bundle b){}
 protected void onDestroy(){destroyed=true;}
 protected void onResume(){}
 protected void onPause(){}
 private boolean focused;
 public boolean hasWindowFocus(){return focused;}
 public void onWindowFocusChanged(boolean focused){this.focused=focused;}
 public void onBackPressed(){throw new AssertionError("unexpected finish of player Activity");}
 public boolean dispatchKeyEvent(android.view.KeyEvent event){return false;}
''',extends='extends android.content.Context',imports='import android.content.*;import android.os.*;')
cls('android.app.Service','public abstract android.os.IBinder onBind(android.content.Intent intent);public void onDestroy(){}',extends='extends android.content.Context',typ='abstract class')
cls('android.app.AlertDialog','''
 public interface Click {void run(AlertDialog d,int w);} public interface End{void run(AlertDialog d);}
 End end;public void setOnDismissListener(End cb){end=cb;} public void dismiss(){if(end!=null)end.run(this);}
 public static class Builder{
  public Builder(android.content.Context o,int t){}
  public Builder setTitle(String t){return this;} public Builder setMessage(String t){return this;}
  public Builder setNegativeButton(String s,Click cb){return this;}
  public Builder setPositiveButton(String s,Click cb){return this;}
  public Builder setOnCancelListener(End cb){return this;}
  public AlertDialog show(){return new AlertDialog();}
 }
''')
cls('android.R','public static class style{public static final int Theme_Material_Light_Dialog_Alert=1;}public static class color{public static final int transparent=7;}')
cls('android.view.WindowManager','''
 public static class LayoutParams {
  public static final int FLAG_NOT_FOCUSABLE=8,FLAG_NOT_TOUCHABLE=16,FLAG_NOT_TOUCH_MODAL=32,FLAG_DIM_BEHIND=2;
 }
''')
cls('android.view.HapticFeedbackConstants','public static final int VIRTUAL_KEY=1;')
cls('android.view.Window','''
 public int flags=WindowManager.LayoutParams.FLAG_DIM_BEHIND,background=-1,animations=-1;
 public View getDecorView(){return new View();}
 public void addFlags(int f){flags|=f;}
 public void clearFlags(int f){flags&=~f;}
 public void setBackgroundDrawableResource(int color){background=color;}
 public void setWindowAnimations(int n){animations=n;}
''')
cls('android.view.KeyEvent','''
 public static final int ACTION_DOWN=0,ACTION_UP=1,KEYCODE_BACK=4;
 private final int action,code;private final boolean cancelled;
 public KeyEvent(int a,int c,boolean x){action=a;code=c;cancelled=x;}
 public int getKeyCode(){return code;} public int getAction(){return action;}
 public boolean isCanceled(){return cancelled;}
''')
cls('android.view.MotionEvent','''
 public static final int ACTION_DOWN=0,ACTION_UP=1,ACTION_MOVE=2,ACTION_CANCEL=3,ACTION_POINTER_UP=6;
 public int x,action;
 public MotionEvent(int v,int a){x=v;action=a;}
 public MotionEvent(MotionEvent e){this(e.x,e.action);}
 public int getActionMasked(){return action&255;}
 public void recycle(){x=-1;action=-1;}
''')
cls('android.graphics.PixelFormat','public static final int RGBA_8888=1;')
cls('android.view.Surface','''
 public static final java.util.List<Surface> copies=new java.util.ArrayList<>();
 public boolean valid,released;public int releases;
 public Surface(){}public Surface(Surface orig){valid=orig.valid;copies.add(this);}
 public boolean isValid(){return valid&&!released;}
 public void release(){released=true;releases++;}
''')
cls('android.view.SurfaceHolder','''
 public interface Callback{
  void surfaceCreated(SurfaceHolder h);void surfaceDestroyed(SurfaceHolder h);void surfaceChanged(SurfaceHolder h,int f,int w,int y);
 }
 Callback c;Surface s=new Surface();public int format,width,height;
 public int fixedWidth,fixedHeight,restores;
 public void setFixedSize(int w,int h){fixedWidth=w;fixedHeight=h;}
 public void setSizeFromLayout(){fixedWidth=fixedHeight=0;restores++;}
 public void setFormat(int value){format=value;}
 public Surface getSurface(){return s;}
 public void addCallback(Callback cb){c=cb;}public void removeCallback(Callback cb){c=null;}
 public void change(boolean valid,int w,int y){width=w;height=y;s.valid=valid;c.surfaceChanged(this,format,w,y);}
 public void destroy(){s.valid=false;c.surfaceDestroyed(this);}
''')
cls('android.view.WindowInsets','''
 public final Object hole;
 public final int navigation;
 public WindowInsets(Object c,int n){hole=c;navigation=n;}
 public Object getDisplayCutout(){return hole;}
 public WindowInsets consumeDisplayCutout(){return new WindowInsets(null,navigation);}
''')
cls('android.graphics.Region')
cls('android.view.AttachedSurfaceControl','public void setTouchableRegion(android.graphics.Region region);',typ='interface')
cls('android.view.View','''
 public WindowInsets dispatchApplyWindowInsets(WindowInsets i){return i;}
 public AttachedSurfaceControl getRootSurfaceControl(){
  return region->{assert android.os.Build.VERSION.SDK_INT>=33 && region!=null;};
 }
 public interface Touch{boolean onTouch(View v,MotionEvent e);}
 Touch t;ViewGroup parent;
 public int requests,layoutUpdates;
 private ViewGroup.LayoutParams params;
 public ViewParent getParent(){return parent;}
 public boolean requestFocus(){assert parent!=null;requests++;return true;}
 public ViewGroup.LayoutParams getLayoutParams(){return params;}
 public void setLayoutParams(ViewGroup.LayoutParams p){
  assert p.width>1&&p.height>1;params=p;layoutUpdates++;
  if(parent!=null)parent.onSetLayoutParams(this);
 }
 public int getWidth(){return params==null?0:params.width;}
 public int getHeight(){return params==null?0:params.height;}
 public void setOnTouchListener(Touch cb){t=cb;}
 public void touch(int x){touch(x,MotionEvent.ACTION_MOVE);}
 public void touch(int x,int action){MotionEvent e=new MotionEvent(x,action);t.onTouch(this,e);e.recycle();}
 public void performHapticFeedback(int n){}
 public void setContentDescription(String s){}
 public boolean post(Runnable r){return postDelayed(r,0);}
 public boolean postDelayed(Runnable r,long n){return new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(r,n);}
''')
cls('android.view.ViewParent',typ='interface')
cls('android.view.ViewGroup','''
 public View child;
 public static class LayoutParams {
  public int width,height;
  public LayoutParams(int w,int h){width=w;height=h;}
 }
 public static class MarginLayoutParams extends LayoutParams {
  public int leftMargin,topMargin,rightMargin,bottomMargin;
  public MarginLayoutParams(int w,int h){super(w,h);}
 }
 public void onSetLayoutParams(View v){}
 protected void measureChildWithMargins(View v){
  MarginLayoutParams lp=(MarginLayoutParams)v.getLayoutParams();
  assert lp.width>1&&lp.height>1;
 }
 public void addView(View v,LayoutParams p){
  assert v.getParent()==null && child==null;v.parent=this;child=v;v.setLayoutParams(p);
 }
 public void removeView(View v){assert v==child&&v.parent==this;v.parent=null;child=null;}
''',extends='extends View implements ViewParent')
cls('android.widget.FrameLayout','''
 public int measures;
 public static class LayoutParams extends ViewGroup.MarginLayoutParams {
  public int gravity=-1;
  public LayoutParams(int w,int h){super(w,h);}
 }
 // Android 15: ViewGroup.addViewInner converts incompatible parameters on
 // insertion. View.setLayoutParams on an attached child does not convert.
 @Override public void addView(View v,ViewGroup.LayoutParams p){
  super.addView(v,p instanceof LayoutParams?p:new LayoutParams(p.width,p.height));
 }
 @Override public void onSetLayoutParams(View v){
  // Traversal runs after the service's command handler has returned.
  postDelayed(()->{if(child==v)onMeasure(v);},16);
 }
 private void onMeasure(View v){
  measureChildWithMargins(v);
  LayoutParams lp=(LayoutParams)v.getLayoutParams();
  assert lp!=null;
  measures++;
 }
''',extends='extends ViewGroup',imports='import android.view.*;')
cls('android.view.SurfaceView','''
 SurfaceHolder holder=new SurfaceHolder();
 public SurfaceView(android.content.Context a){}
 public SurfaceHolder getHolder(){return holder;}
 public int getWidth(){return holder.width;}
 public int getHeight(){return holder.height;}
''',extends='extends View')
cls('android.widget.Toast','public static final int LENGTH_SHORT=0;public static Toast makeText(android.content.Context a,String s,int i){return new Toast();}public void show(){}')
pkg='cn.twoplay.arcade.'
imp='import android.content.*;import android.os.*;import android.view.*;import java.util.*;import java.util.function.Consumer;import android.content.res.Configuration;'
shell=Path('android/src/cn/twoplay/arcade')
iface=re.search(r'interface Engine \{.*?\n    \}',(shell/'SandHost.java').read_text(),re.S)[0]
cls(pkg+'SandHost',iface+'''
 List<Integer> stages=new ArrayList<>(),errors=new ArrayList<>();
 List<int[]> details=new ArrayList<>();
 int phase,backRequests;
 boolean loading=true; boolean cancelLoading(){backRequests++;return loading;}
 boolean direct;
 boolean takeDirect(){boolean value=direct;direct=false;return value;}
 void progress(Engine s,int code){
  stages.add(code);
  // Match SandLaunch.mark's one-way progression while retaining raw reports.
  if(code>phase&&code<=39)phase=code;
 }
 boolean confirmOffer(Engine s,String label,String data,int cost,java.util.function.IntConsumer result){return false;}
 void dismissOffer(Engine s){}
 void purchaseNote(Engine s,String text){}
 boolean hud(Engine s,int level,int percent,int score,int combo,int flags,int fine,int panel,int reward,int until,boolean clear){return level>0;}
 void menu(Engine s,int tab,int passed,int mask){assert tab>=0 && tab<=3 && passed>=0 && passed<=2500 && mask>=0 && mask<=31;}
 void detail(Engine s,int bits,int state){details.add(new int[]{bits,state});}
 void engineFailed(Engine source,int reason){errors.add(reason);source.dispose();}
''',imports=imp)
# Most cases use a direct Surface. Explicit warm-up cases keep the window
# pending until the simulated system SurfaceView is ready.
cls(pkg+'SandFirstWindow','''
 static boolean enabled;
 static SandFirstWindow current;
 final Runnable ready;
 int closes;
 boolean signalled;
 private SandFirstWindow(Runnable callback){ready=callback;}
 static SandFirstWindow tryMount(SandActivity w,LocalPlayer p,int width,int height,Runnable ready){
  if(!enabled)return null;
  assert current==null || current.closes==1:"two active bootstrap windows";
  internalDisplay=true;
  // UnityPlayer.M0 removes its GL container synchronously on the UI
  // thread. The L0 native display replacement happens asynchronously.
  if(p.glChild==null)p.glChild=new View();
  if(p.glChild.getParent()==null)p.addView(p.glChild,new ViewGroup.LayoutParams(width,height));
  current=new SandFirstWindow(ready);
  w.mount(p,width,height);
  return current;
 }
 boolean isReady(){return signalled&&closes==0;}
 void signal(){
  assert !signalled;
  signalled=true;
  ready.run();
 }
 void close(){
  closes++;assert closes==1;
  internalDisplay=false;
 }
''',imports='import android.view.*;import static com.unity3d.player.UnityPlayer.*;')
# Trap only the private player's call to System.exit in this JVM fixture.
cls(pkg+'System','''
 public static final java.io.PrintStream out=java.lang.System.out;
 public static int exits;
 public static void exit(int code){
  assert code==0;
  assert com.unity3d.player.UnityPlayer.currentActivity==null;
  assert com.unity3d.player.UnityPlayer.currentContext==null;
  exits++;
 }
''')
cls(pkg+'MainActivity','''
 SandPlayerService svc;int binds,unbound,finished;boolean ok=true,home=true,focused=true;
 boolean denied,delayed,badPath,autoResume;
 int backs,focusedCalls;public void onBackPressed(){backs++;}public void sandFocused(){focusedCalls++;}
 SandActivity window;Intent launch;
 boolean atHome(){return home;}
 public void finishActivity(int n){assert n==5815;finished++;}
 public void startActivityForResult(Intent i,int n){
  assert n==5815;
  assert launch==null;
  assert i.getComponent().name.equals("cn.twoplay.arcade.SandActivity");
  assert i.getIntExtra("launch",0)!=0;
  if(denied)throw new SecurityException();
  launch=i;
  if(!delayed)new Handler(Looper.getMainLooper()).post(this::createWindow);
 }
 void createWindow(){
  window=new SandActivity();window.badPath=badPath;window.attach(launch);
  if(autoResume&&!window.isFinishing())window.resume();
 }
 public boolean bindService(Intent i,ServiceConnection c,int flags){
  binds++;if(!ok)return false;
  svc=new SandPlayerService();
  new Handler(Looper.getMainLooper()).post(()->c.onServiceConnected(new ComponentName(this,""),svc.onBind(i)));
  return true;
 }
 public void unbindService(ServiceConnection c){unbound++;new Handler(Looper.getMainLooper()).post(svc::onDestroy);}
 public boolean isDestroyed(){return false;}public boolean isFinishing(){return false;}
 public Window getWindow(){return new Window();} public boolean hasWindowFocus(){return focused;}
''',extends='extends Context',imports=imp)
unity='com.unity3d.player.'
cls(unity+'IUnityPlayerLifecycleEvents','void onUnityPlayerUnloaded();void onUnityPlayerQuitted();',typ='interface')
cls(unity+'UnityPlayer','''
 public static final List<String> events=new ArrayList<>();
 public static boolean ready,failInit,failAttach,failInput,failDestroy;
 public static int displayDelay,renderCount,renderState,renderReads;
 public static boolean rejectDisplayPost,invalidateBeforePlay,internalDisplay;
 public View glChild; public static int root;public static Surface surface;
 public static android.app.Activity currentActivity;
 public static Context currentContext;
 private final IUnityPlayerLifecycleEvents callbacks;
 public UnityPlayer(Context ctx,IUnityPlayerLifecycleEvents cb){
  callbacks=cb;
  assert ctx instanceof android.app.Activity:"native Activity receiver is null";
  android.app.Activity a=(android.app.Activity)ctx;
  assert !a.isDestroyed()&&!a.isFinishing()&&a.getComponentName()!=null&&a.getWindow()!=null&&a.getPackageCodePath()!=null;
  events.add("open");
  if(failInit)throw new LinkageError("unavailable");
  currentActivity=a;currentContext=ctx;
 }
 public boolean duoQueueReady(){return ready;}
 public boolean duoAfterDisplay(Runnable done){
  return !rejectDisplayPost && new Handler(Looper.getMainLooper()).postDelayed(done,displayDelay);
 }
 public int duoRenderCount(){renderReads++;return renderCount;}
 public int duoRenderState(){return renderCount>0?3:renderState;}
 public Thread duoMainThread(){return null;}
 public boolean displayChanged(int i,Surface s){
  assert ready&&i==0;
  if(s==null)assert getParent()==null:"Unity's own SurfaceView would reappear before unmount";
  if(s!=null&&glChild!=null&&glChild.getParent()==this)removeView(glChild);
  if(s==null)unconfirmed|=detachTimeout;
  surface=s;events.add(s==null?"detach":"attach");return !failAttach;
 }
 public void onStart(){}public void onStop(){}
 public static boolean pauseTimeout,detachTimeout;
 private boolean unconfirmed;
 public boolean duoTakeTimeout(){boolean value=unconfirmed;unconfirmed=false;return value;}
 public void onPause(){events.add("pause");unconfirmed|=pauseTimeout;}
 public void onResume(){
  assert (internalDisplay||surface!=null&&surface.isValid())&&getParent()!=null;
  events.add("resume");
 }
 public void windowFocusChanged(boolean f){events.add("focus"+f);}
 public void injectEvent(MotionEvent e){if(failInput)throw new RuntimeException();assert e.x>=0;events.add("touch"+e.x);}
 public void lowMemory(){}public void configurationChanged(Configuration c){}
 protected boolean isUaaLUseCase(){return false;}
 protected void kill(){throw new AssertionError("Unexpected Unity process kill");}
 public void destroy(){
  events.add("destroy");callbacks.onUnityPlayerQuitted();kill();
  if(failDestroy)throw new LinkageError("unload");
 }
''',extends='extends ViewGroup',imports=imp)
cls(pkg+'SandArchive','static boolean beginPlayer(android.content.Context app){return true;}')
cls(unity+'LocalGame','''
 public void hudReady(int level){} public void hudReady(int level,int panel){}
 public interface Host{void hud(int level,int percent,int score,int combo,int flags,int fine,int panel,int reward,int until,int clear);void menu(int tab,int passed,int mask);void haptic();void note(String text);void request(int id,int cost,String title,String text);}
 public LocalGame(UnityPlayer p,Host h){}
 public int localReadiness(){return 9;}
 public void active(boolean v){}
 public static int glDelay,homeChanges;
 public void homeMayChange(){homeChanges++;}
 public void album(int chapter){assert chapter>=0 && chapter<5;}
 public void rank(boolean close){events.add(close?"rank-close":"rank-open");}
 public void queueReady(Runnable r){new Handler(Looper.getMainLooper()).postDelayed(r,glDelay);}
 public void surfaceChanged(){
  events.add("surface");
  // The receiving process loses its buffer queue after ATTACH accepted it.
  // A later IPC transfer from the still-valid host can supply a new one.
  if(invalidateBeforePlay){invalidateBeforePlay=false;surface.valid=false;}
 }
 public void initializeWallet(boolean legacy,Consumer<int[]> cb){
    if(legacy)events.add("upgrade");sync(5200,3,3,3,0,cb);
 }
 public void mail(int[] args,Consumer<int[]> cb){
    if(args==null){events.add("brief");cb.accept(new int[]{720,3,4,5,2,root,1});return;}
    assert java.util.Arrays.equals(args,new int[]{93,1,2,3,0x00abcdef,0x98765432,0xff123456,1});
    events.add("mail");cb.accept(new int[]{813,4,6,8,2,root,1});
 }
 public void voucher(int level,int cleared,int serial,Consumer<int[]> cb){
    events.add("pass"+level+"/"+cleared+"/"+serial);cb.accept(new int[]{serial});
 }
 public void sync(int g,int a,int b,int c,int d,Consumer<int[]> cb){events.add("read"+g);cb.accept(new int[]{g<0?720:g,3,3,3,2,root});}
 public void commit(int a,int b,int c,int d,Consumer<int[]> cb){cb.accept(new int[]{c,3,3,d,2,root});}
 public void qualityChanged(int hz,int gain){events.add("quality"+hz+"/"+gain);}
 public void measure(boolean m){} public int measured(){return 60;}public void answer(int id,int price){}
''',imports=imp+'import static com.unity3d.player.UnityPlayer.*;')
cls(pkg+'SandFocusCheck','''
 SandFocusCheck(){com.unity3d.player.LocalGame.glDelay=250;}
 void stages(Integer... values){
  assert host.stages.equals(Arrays.asList(values)):host.stages;
  assert host.errors.isEmpty():host.errors;
 }
 void unfocused(){
  app.focused=false;
  ready=true;
  proc.resumePlay();proc.focus(false);valid();Looper.tick(250);
  check();stages();
  assert app.binds==1 && app.launch==null && !proc.windowActive();
 }
 void regain(){
  unfocused();
  app.focused=true;proc.focus(true);
  Looper.tick(49);stages();check();
  Looper.tick(1);stages(35,36);check("open","attach","surface","resume","focustrue");
  assert app.binds==1 && proc.windowActive();
  Looper.tick(249);stages(35,36);
  Looper.tick(1);stages(35,36,37);
  // A watchdog refresh should replace the surface handle and restore focus,
  // without creating a second window, loading a second scene or resuming twice.
  Surface old=surface;
  proc.retrySurface();Looper.tick(0);
  assert old.released && surface.isValid();
  check("attach","surface","focustrue");
  proc.pausePlay();proc.retrySurface();Looper.tick(0);check("focusfalse","pause");
  proc.resumePlay();Looper.tick(1000);check("resume","focustrue");stages(35,36,37);
  proc.dispose();proc.dispose();Looper.tick(20000);
  assert app.finished==1 && app.unbound==1;
  stages(35,36,37);
 }
 void pauseBeforeFocus(){
  unfocused();
  proc.pausePlay();app.focused=true;proc.focus(true);Looper.tick(5000);
  assert app.launch==null;
  stages();check();
  proc.resumePlay();Looper.tick(0);stages(35,36);
  check("open","attach","surface","resume","focustrue");
  // Delayed GL acknowledgement from a discarded process must be ignored.
  proc.dispose();Looper.tick(20000);stages(35,36);
  assert app.finished==1 && app.unbound==1;
 }
 void cancelBeforeFocus(){
  unfocused();
  proc.dispose();app.focused=true;Looper.tick(20000);
  assert app.launch==null && app.unbound==1 && app.finished==0;
  stages();check();
 }
 public static void main(String[] args){
  new SandFocusCheck().regain();
  new SandFocusCheck().pauseBeforeFocus();
  new SandFocusCheck().cancelBeforeFocus();
  System.out.println("Focus recovery, GL_READY ordering, surface retry and stale callback guards passed.");
 }
''',extends='extends SandProcessCheck',imports=imp+'import static com.unity3d.player.UnityPlayer.*;')
run(['java','-Xmx256m','-Djava.io.tmpdir='+str(base),'-jar','tools/ecj.jar','-source','8','-target','8','-warn:none','-proc:none','-d',out,*src.rglob('*.java'),shell/'SandProcess.java','tools/native-sand/LocalPlayer.java','tools/native-sand/optional/SandActivity.java','tools/native-sand/optional/SandPlayerService.java','tests/SandProcessCheck.java'],check=True)
result=run(['java','-ea','-cp',out,pkg+'SandProcessCheck'],check=True,text=True,stdout=PIPE)
print(result.stdout,end='')
if not result.stdout.rstrip().endswith('exact API/process exit guards passed.'):
 raise AssertionError('Fixture ended before final shutdown checks')
run(['java','-ea','-cp',out,pkg+'SandFocusCheck'],check=True)
# Exercise the actual LocalGame scheduling and wallet gate separately.
# Only replace native entry points in a private temporary copy.
home=base/'home'
home.mkdir()
local=(Path('tools/native-sand/optional/LocalGame.java').read_text()
 .replace('System.loadLibrary("duo_sand");','')
 .replace('native int selectLevel(int level,int expectedCleared,int voucherIndex);','int selectLevel(int n,int c,int v){return UnityPlayer.pass(n,c,v);}')
 .replace('native int scrollAlbum(int chapter);','int scrollAlbum(int chapter){return UnityPlayer.scroll(chapter);}')
 .replace('native int pressRank(int close);','int pressRank(int close){return UnityPlayer.rank(close);}')
 .replace('native int refreshHome();','int refreshHome(){return UnityPlayer.inspect();}')
 .replace('native long boardSnapshot(int acknowledged);','long boardSnapshot(int a){return SandHudCheck.snapshot(a);}')
 .replace('native long boardDetail();','long boardDetail(){return SandHudCheck.detail;}')
 .replace('native long boardPopup();','long boardPopup(){return SandHudCheck.popup;}')
 .replace('native int quality(int hz,int percent);','int quality(int hz,int percent){return SandHomeCheck.mix(hz,percent);}')
 .replace('native int frameNumber();','int frameNumber(){return SandHudCheck.rendered();}')
 .replace('native long wallet(int mode,int a,int b,int c,int d);','long wallet(int mode,int a,int b,int c,int d){return 520L<<32;}')
 .replace('native long inventory();','long inventory(){return ((long)UnityPlayer.root)<<46;}'))
(home/'LocalGame.java').write_text(local)
(home/'SandHudCheck.java').write_text('''package com.unity3d.player;
import static android.os.Looper.tick;
import java.util.Arrays;

public final class SandHudCheck implements LocalGame.Host {
    static long board,detail,popup;
    static int frame,reads,ack;
    static long snapshot(int next){
        assert UnityPlayer.draining;
        ack=next;
        return board;
    }
    static int rendered(){
        assert UnityPlayer.draining;
        reads++;
        return frame;
    }
    final UnityPlayer player=new UnityPlayer();
    final LocalGame game=new LocalGame(player,this);
    int[] data;
    int updates;
    public void note(String s){throw new AssertionError();}
    public void haptic(){throw new AssertionError();}
    public void request(int id,int price,String title,String s){throw new AssertionError();}
    int sheet;
    public void menu(int page,int cleared,int mask){sheet=mask;}
    public void hud(int l,int p,int s,int c,int flags,int fine,int id,int reward,int until,int clear){
        assert !UnityPlayer.draining;
        data=new int[]{l,p,s,c,flags,fine,id,reward,until,clear};
        updates++;
    }
    void check(int... expected){assert Arrays.equals(data,expected):Arrays.toString(data);}
    void sample(int rendered){
        frame=rendered;
        tick(100);
        player.drain();
        tick(0);
    }
    void exercise(){
        game.active(true);
        game.hudReady(0);
        tick(1000);
        assert player.jobs.isEmpty();
        UnityPlayer.root=2;
        game.sync(-1,-1,-1,-1,-1,row->{assert row[5]==2;});
        player.drain();tick(0);game.hudReady(0);
        board=(1L<<32)|(1L<<52);
        sample(10);
        check(1,0,0,0,9,0,0,-1,-1,0);
        game.hudReady(2);sample(11);assert ack==0;
        game.hudReady(1);sample(12);assert ack==1 && updates==1;
        sample(12);sample(13);assert updates==1;
        sample(14);check(1,0,0,0,1,0,0,-1,-1,0);
        int headerReads=reads;assert headerReads==4;
        board=(1L<<32)|(1L<<44)|25602004;
        detail=(5124L<<32)|179;
        sample(15);
        check(1,1,25602004,5124,0,179,0,-1,-1,0);
        assert reads==headerReads:"ordinary gameplay must not query the frame clock";
        game.active(false);game.active(true);game.hudReady(0);
        sample(16);
        assert ack==1:"restoring the same live board must not recreate the four native labels";
        check(1,1,25602004,5124,0,179,0,-1,-1,0);
        assert reads==headerReads;
        board|=6L<<52;
        for(int id:new int[]{6,12,7}){
            // The prompt and live values arrive immediately. Only its
            // transparent background waits for two real rendered frames.
            popup=(25L<<32)|(6<<8)|id;
            sample(20);
            check(1,1,25602004,5124,6,179,id,25,5,0);
            game.hudReady(1,id==7?12:7);
            sample(21);assert ack==0;
            game.hudReady(1,id);popup|=128;
            sample(-1);assert ack==(1|(id<<12));
            sample(25);tick(3000);sample(25);sample(26);
            check(1,1,25602004,5124,6,179,id,25,5,0);
            sample(27);
            check(1,1,25602004,5124,6,179,id,25,5,1);
            int seen=reads;
            sample(32);assert reads==seen;
        }
        game.active(false);game.active(true);game.hudReady(0);
        sample(60);assert ack==0;
        game.hudReady(1,7);sample(61);
        check(1,1,25602004,5124,6,179,7,25,5,0);
        board=detail=popup=0;sample(64);
        check(0,0,0,0,0,0,0,-1,-1,0);
        tick(500);
        game.active(false);int before=updates;
        player.drain();tick(5000);
        assert player.jobs.isEmpty() && updates==before;
    }
    void restoreUnderSettings(){
        android.os.Looper.reset();
        game.active(true);
        UnityPlayer.root=2;
        game.sync(-1,-1,-1,-1,-1,row->{assert row[5]==2;});
        player.drain();tick(0);
        // The in-game settings frame reaches the host first after a rebind.
        UnityPlayer.state=(24<<16)|2;
        game.homeMayChange();tick(96);player.drain();tick(0);
        board=(1L<<32)|(2L<<52)|81;
        detail=51;popup=0;
        game.hudReady(0);tick(0);player.drain();tick(0);
        check(1,0,81,0,2,51,0,-1,-1,0);
        game.hudReady(1);tick(0);player.drain();tick(0);assert ack==1;
        // Never clear a paused board or keep polling HUD under Settings.
        board=detail=0;tick(120);assert player.jobs.isEmpty()&&updates==1;
        // Closing the dialog restarts normal sampling for the same level.
        UnityPlayer.state=0;game.homeMayChange();tick(16);player.drain();tick(0);
        board=(1L<<32)|92;player.drain();tick(0);
        check(1,0,92,0,0,0,0,-1,-1,0);assert ack==1;
        // Reopening settings must suppress transient 0 and keep that frame.
        UnityPlayer.state=(31<<16)|2;
        game.homeMayChange();tick(22);player.drain();tick(0);
        tick(66);player.drain();tick(0);tick(8);player.drain();tick(0);
        board=0;player.drain();tick(0);
        assert updates==2&&ack==1;
        tick(120);assert player.jobs.isEmpty();
        game.active(false);
    }
    void lateSettings(){
        android.os.Looper.reset();game.active(true);
        UnityPlayer.root=2;UnityPlayer.state=0;
        game.sync(-1,-1,-1,-1,-1,row->{assert row[5]==2;});
        player.drain();tick(0);game.hudReady(0);
        board=(1L<<32)|(6L<<52)|160;detail=0;popup=-1L<<32;
        sample(1);game.hudReady(1);assert sheet==0;
        // Don't interpret the payout of a real modal as a settings mask.
        popup=(27L<<32)|12;sample(2);assert sheet==0;
        popup=-1L<<32;sample(3);assert sheet==0;
        // No new gesture is required for a late card to be recognised.
        popup=27L<<32;sample(4);assert sheet==27;
        check(1,0,160,0,6,0,0,-1,-1,0);
        tick(200);assert player.jobs.isEmpty();
        board=(1L<<32)|170;popup=0;
        game.homeMayChange();tick(16);player.drain();tick(0);sample(8);
        assert sheet==0;game.active(false);
    }
    public static void main(String[] args){
        new SandHudCheck().lateSettings();
        new SandHudCheck().exercise();
        new SandHudCheck().restoreUnderSettings();
        System.out.println("HUD: score, combo, progress, matched ACK, rendered frames, pause and reset passed.");
    }
}
''')
run(['java','-Xmx256m','-Djava.io.tmpdir='+str(base),'-jar','tools/ecj.jar','-source','8','-target','8','-warn:none','-proc:none','-cp',out,'-d',home,home/'LocalGame.java','tests/SandHomeCheck.java',home/'SandHudCheck.java'],check=True)
run(['java','-ea','-cp',str(home)+pathsep+str(out),unity+'SandHomeCheck'],check=True)
run(['java','-ea','-cp',str(home)+pathsep+str(out),unity+'SandHudCheck'],check=True)
tmp.cleanup()
