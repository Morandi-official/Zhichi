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
class View {
    interface OnLayoutChangeListener {
        void onLayoutChange(View v,int l,int t,int r,int b,int ol,int ot,int or,int ob);
    }
    OnLayoutChangeListener listener;
    void addOnLayoutChangeListener(OnLayoutChangeListener l){ assert listener==null;listener=l; }
    void removeOnLayoutChangeListener(OnLayoutChangeListener l){ assert listener==l;listener=null; }
    void rotate(int w,int h){ listener.onLayoutChange(this,0,0,w,h,0,0,h,w); }
}
class Activity {
    View view=new View();
    Activity getWindow(){ return this; }
    View getDecorView(){ return view; }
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
    RotationTest main=this,owner=this;
    void schedule(long delay){ assert !reading;requests++;scheduled=true; }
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
        CarHome player=new CarHome();
        show(player);show(player);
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
        hide(player); assert v.listener==null;
        show(new CarHome());
        int before=requests;
        late.onLayoutChange(v,0,0,3000,2120,0,0,2120,3000);
        assert requests==before;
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
