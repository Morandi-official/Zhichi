"""Check the generated car manifest and rotate with a PixelCopy result in flight.

Run from the root. Optionally pass aapt2 and the built APK to check its linked manifest.
"""
import os
from pathlib import Path
import re
import runpy
import subprocess
import sys
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

os.environ['DUO_SAND_NATIVE'] = '1'
packager = runpy.run_path('tools/bt/package.py')
app = ET.Element('application')
packager['add_music'](app)
android = '{' + packager['NS'] + '}'
names = set()
for screen in app.findall('activity'):
    names.add(screen.get(android + 'name'))
    assert screen.get(android + 'screenOrientation') == 'fullUser'
    assert screen.get(android + 'exported') == 'false'
    assert screen.get(android + 'process') == 'cn.twoplay.arcade.unity.music'
    flags = screen.get(android + 'configChanges').split('|')
    assert {'orientation','screenSize','screenLayout','smallestScreenSize'} <= set(flags)
    if screen.get(android + 'name').endswith('.CloudMusicRNActivity'):
        assert screen.get(android + 'launchMode') == 'singleTask'
        assert {'locale','uiMode','fontScale'} <= set(flags)
assert names == {'com.netease.cloudmusic.' + name for name in (
    'iot.app.LoadingActivity','iot.app.LoadingAudioActivity','home.MainActivity','activity.CloudMusicRNActivity')}
if len(sys.argv) == 3:
    dump = subprocess.check_output([sys.argv[1], 'dump', 'xmltree', '--file', 'AndroidManifest.xml', sys.argv[2]],text=True)
    seen = set()
    for block in dump.split('E: activity '):
        name = re.search(r'android:name\(0x\w+\)="([^"]+)"',block)
        if not name or name[1] not in names:continue
        assert re.search(r'android:screenOrientation\(0x\w+\)=13\b',block),name[1]
        assert re.search(r'android:exported\(0x\w+\)=false',block),name[1]
        seen.add(name[1])
    assert seen == names
    print('PASS linked car activity orientations and privacy')

src = Path('android/src/cn/twoplay/arcade/CarWindow.java').read_text()
def section(start, end):
    i=src.index(start)
    return src[i:src.index(end,i)]

code = """
package cn.twoplay.arcade;
class ViewTreeObserver {
    interface OnWindowFocusChangeListener { void onWindowFocusChanged(boolean focused); }
    OnWindowFocusChangeListener focus;
    void addOnWindowFocusChangeListener(OnWindowFocusChangeListener f){assert focus==null;focus=f;}
    void removeOnWindowFocusChangeListener(OnWindowFocusChangeListener f){assert focus==f;focus=null;}
    boolean isAlive(){return true;}
}
class View {
    ViewTreeObserver observer=new ViewTreeObserver();
    ViewTreeObserver getViewTreeObserver(){return observer;}
    interface OnLayoutChangeListener {
        void onLayoutChange(View v,int l,int t,int r,int b,int ol,int ot,int or,int ob);
    }
    OnLayoutChangeListener listener;
    void addOnLayoutChangeListener(OnLayoutChangeListener l){ assert listener==null;listener=l; }
    void removeOnLayoutChangeListener(OnLayoutChangeListener l){ assert listener==l;listener=null; }
    void rotate(int w,int h){ listener.onLayoutChange(this,0,0,w,h,0,0,h,w); }
}
class WindowManager {
    static class LayoutParams {
        static final int ROTATION_ANIMATION_SEAMLESS=3;
        int rotationAnimation;
    }
}
class Window {
    WindowManager.LayoutParams p=new WindowManager.LayoutParams();
    WindowManager.LayoutParams getAttributes(){return p;}
    int updates;
    void setAttributes(WindowManager.LayoutParams v){p=v;updates++;}
    View view=new View();
    View getDecorView(){ return view; }
}
class Activity extends Window {
    Window getWindow(){return this;}
}
class CarHome extends Activity {}
class SystemClock { static long elapsedRealtime(){return 400;} }
class Bundle { void putString(String k,String v){} void putByteArray(String k,byte[] v){} }
class RotationTest {
    Activity current;
    int generation,pictures,requests;
    boolean scheduled,reading,granted;
    String sid="private";
    long lastHash=3,lastPublication,lastChange;
    int PICTURE=1;
    Object next=new Object();
    RotationTest main=this,owner=this,dependency=this;
    int releases;
    void release(){releases++;}
    long delay;
    void schedule(long ms){assert !reading;requests++;scheduled=true;delay=ms;}
    void removeCallbacks(Object o){ assert o==next;scheduled=false; }
    void send(int code,Bundle data){ assert code==PICTURE;pictures++; }
    boolean active(){ return current!=null && granted; }
    boolean safe(Activity a){ return true; }
    void update(){}
    void dismiss(){}
    void revoke(){ generation++;scheduled=false; }
""" + section('    private View watched;', '    void close(){') + section('    private void done(', '    // A separate') + """
    public static void main(String[] args){ new RotationTest().test(); }
    void test(){
        Activity reader=new Activity();
        show(reader); assert reader.view.listener==null;
        rotation(true);assert reader.updates==0;
        CarHome player=new CarHome();
        show(player);show(player);
        rotation(true);rotation(true);
        assert player.updates==1&&player.p.rotationAnimation==3;
        rotation(false);assert player.p.rotationAnimation==0;
        rotation(true);player.p.rotationAnimation=2;rotation(false);
        assert player.p.rotationAnimation==2;
        rotation(true);
        View v=player.view;
        int old=generation;
        v.rotate(1080,2460);
        assert generation==old && requests==0; // no follow lease
        granted=true;
        v.listener.onLayoutChange(v,0,1,1080,2461,0,0,1080,2460);
        assert generation==old && requests==0; // origin only
        reading=true;
        v.rotate(2460,1080);
        assert generation!=old && lastHash==-1 && requests==0;
        done(old,300,500,new byte[15],45);
        assert !reading && pictures==0 && requests==1;
        v.rotate(2120,3000);
        assert requests==2;
        reading=true;scheduled=false;
        done(generation,300,500,new byte[17],45);
        assert pictures==1 && lastHash==45;
        View.OnLayoutChangeListener late=v.listener;
        int prior=releases;hide(player); assert v.listener==null && releases==prior+1;
        assert player.p.rotationAnimation==2&&savedRotation==null;
        show(new CarHome());
        assert v.observer.focus==null;
        int before=requests;
        late.onLayoutChange(v,0,0,3000,2120,0,0,2120,3000);
        assert requests==before;
        v=current.view;
        v.rotate(1080,2460);
        int turns=requests;
        waitingFocus=true;
        v.observer.focus.onWindowFocusChanged(false);
        assert requests==turns;
        v.observer.focus.onWindowFocusChanged(true);
        assert !waitingFocus && requests==turns+1 && delay==0;
        v.observer.focus.onWindowFocusChanged(true);
        assert requests==turns+1;
        for(long expected:new long[]{16,32,64}){
            reading=true;
            assert retrySurface(generation) && delay==expected && !reading;
        }
        assert !retrySurface(generation);
        v.rotate(2460,1080);
        assert !retrySurface(generation-1);
        granted=false;
        waitingFocus=true;
        turns=requests;
        v.observer.focus.onWindowFocusChanged(true);
        assert !retrySurface(generation) && requests==turns;
        granted=true;
        reading=true;
        v.observer.focus.onWindowFocusChanged(true);
        assert requests==turns;
        done(generation,1,399,new byte[15],35);
        assert pictures==1; // expired even after rotation
    }
}
"""
with TemporaryDirectory() as tmp:
    j=Path(tmp)/'RotationTest.java'
    j.write_text(code)
    subprocess.run(['java','-Xmx96m','-jar',os.environ.get('ECJ','tools/ecj.jar'),
                    '-source','8','-target','8','-proc:none','-d',tmp,j],check=True)
    subprocess.run(['java','-ea','-cp',tmp,'cn.twoplay.arcade.RotationTest'],check=True)
print('PASS four music windows, rotation during encode, new frame, stale view and private mode')

# Exercise the real lifetime logic without starting a service or touching a device.
src = Path('android/src/cn/twoplay/arcade/RoomLink.java').read_text()
manifest = ET.parse('android/AndroidManifest.xml')
service, = [x for x in manifest.findall('./application/service')
            if x.get(android+'name') == 'cn.twoplay.arcade.RoomLink']
assert service.get(android+'exported') == 'false' and not service.get(android+'process')
code = """
class Binder implements IBinder {}
interface IBinder {}
class Service {public IBinder onBind(Intent intent){return null;}}
class ComponentName {}
class Intent {Intent(Context c,Class<?> target){assert target==RoomLink.class;}}
interface ServiceConnection {}
class Context {
    static int BIND_AUTO_CREATE=1;
    int starts,ends;
    boolean available=true;
    Context getApplicationContext(){return this;}
    boolean bindService(Intent i, ServiceConnection c, int flags){
        assert flags==1; starts++; return available;
    }
    void unbindService(ServiceConnection c){ends++;}
}
class Handler {
    Runnable stop;
    long delay;
    void removeCallbacks(Runnable r){if(stop==r)stop=null;}
    void postDelayed(Runnable r,long t){assert stop==null;stop=r;delay=t;}
}
class SystemClock {static long now=150;static long elapsedRealtime(){return now;}}
""" + src[src.index('public final class RoomLink'):] + """
class Life {
    public static void main(String[] args) {
        Handler ui=new Handler();
        Context app=new Context();
        RoomLink.Binding b=new RoomLink.Binding(ui);
        b.update(app,false,0);assert app.starts==0;
        b.update(app,true,0);
        for(int i=0;i<20;i++)b.update(app,true,5000);
        assert app.starts==1&&ui.stop==null;
        b.update(app,false,5000);assert ui.delay==4850;
        b.update(app,false,5100);assert ui.delay==4950&&app.starts==1;
        b.update(app,true,0);assert ui.stop==null;
        b.update(null,true,0);b.release();assert app.ends==1;
        b.update(app,false,5100);
        SystemClock.now=5100;ui.stop.run();
        assert ui.stop==null&&app.ends==2;
        b.update(app,false,5100);assert app.starts==2;
        app.available=false;b.update(app,true,0);
        app.available=true;b.update(app,true,0);
        b.update(app,false,0);assert app.starts==4&&app.ends==4;
    }
}
"""
with TemporaryDirectory() as tmp:
    j=Path(tmp)/'RoomLink.java'
    j.write_text(code)
    subprocess.run(['java','-Xmx96m','-jar',os.environ.get('ECJ','tools/ecj.jar'),
                    '-source','8','-target','8','-proc:none','-d',tmp,j],check=True)
    subprocess.run(['java','-ea','-cp',tmp,'Life'],check=True)
print('PASS private room dependency, call and preview lifetimes, revoke, bind failure and reentry')
