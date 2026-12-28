"""Offline phone and tablet window, touch and capture tests against the actual Java methods."""
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
import subprocess
import re
import sys

root = Path(__file__).resolve().parents[1]
src = root/'android/src/cn/twoplay/arcade'
window = (src/'BtWindow.java').read_text()
session = (src/'BtSession.java').read_text()
browse = (src/'BtBrowse.java').read_text()

def section(code, left, right):
    start = code.index(left)
    return code[start:code.index(right, start)]

for qualifier, expected in [('', 2), ('-sw600dp', 2)]:
    cfg = ET.parse(root/'android/res'/('values'+qualifier)/'bt_orientation.xml')
    assert cfg.find("integer[@name='duo_cinema_orientation']").text == str(expected)

test = """
class CheckTablet {
    static class ActivityInfo {
        static final int SCREEN_ORIENTATION_USER=2, SCREEN_ORIENTATION_SENSOR_LANDSCAPE=6;
    }
    static class Context {
        int smallestScreenWidthDp;
        Context getResources(){return this;}
        Context getConfiguration(){return this;}
    }
    static class Activity extends Context {
        int orientation,calls;
        boolean dead;
        int getRequestedOrientation(){return orientation;}
        void setRequestedOrientation(int value){orientation=value;calls++;}
        boolean isFinishing(){return false;}
        boolean isDestroyed(){return dead;}
    }
    static class BtWindow {
""" + section(window,'    static void orient(', '    static void immersive(') + """
        static int immersions;
        static void immersive(Activity a){immersions++;}
    }
    static class Preview {
        Object source;
        int generation,retired,refresh,target,changed,lastSent,lastHash;
        boolean forceKey;
        void forgetEncoder(){retired++;forceKey=false;}
        void schedule(int delay){assert delay==0;refresh++;}
""" + section(browse,'    void viewportChanged()', '    void motion()') + section(
      browse,'    static float previewScale(', '    private void capture()') + """
    }
    static class Base {
        protected void onSizeChanged(int w,int h,int oldw,int oldh){}
    }
    static class Glass extends Base {
        Glass glass=this;
        final Activity screen=new Activity();
        Activity front=screen;
        int bridgeRev,outstanding=2,streamFps=60,requests;
        boolean needKey,sharing;
        boolean sharing(){return sharing;}
        void requestApplyInsets(){requests++;}
        Preview browse=new Preview();
""" + section(session,'        @Override protected void onSizeChanged(', '        private final Activity screen;') + """
        boolean hit(Web web, Event ev,float[][] regions){
            boolean hit=false;
""" + section(session,'                if (web==null || web.getParent()!=this', '                home.cinemaInteraction();') + """
            return true;
        }
    }
    record Web(Object getParent,int getLeft,int getTop,int getWidth,int getHeight){}
    record Event(float getX,float getY){}
    public static void main(String[] args){
        for(int sw:new int[]{320,393,599,600,800}){
        Activity a=new Activity();
        a.orientation=6;
        a.smallestScreenWidthDp=sw;
        BtWindow.orient(a);
        assert a.calls==1 && a.orientation==2;
        a.orientation=0; // BT requests fixed landscape in onCreate.
        BtWindow.orient(a); BtWindow.orient(a);
        assert a.calls==2 && a.orientation==2;
        a.dead=true;a.orientation=6;
        BtWindow.orient(a); assert a.calls==2;
        Glass g=new Glass();
        g.screen.smallestScreenWidthDp=sw;
        g.browse.source=g.screen;
        g.browse.target=90;
        g.onSizeChanged(3000,2120,0,0);
        assert g.requests==0;
        g.onSizeChanged(2120,3000,3000,2120);
        assert g.requests==1 && g.browse.refresh==0; // private or video
        g.sharing=true;
        g.onSizeChanged(3000,2120,2120,3000);
        assert g.needKey && g.outstanding==0 && g.bridgeRev==1;
        assert g.browse.generation==1 && g.browse.retired==1 && g.browse.forceKey;
        assert g.browse.refresh==1 && g.browse.target==90;
        g.browse.target=g.streamFps=0;
        g.onSizeChanged(2120,3000,3000,2120);
        assert g.bridgeRev==2 && !g.needKey && !g.browse.forceKey;
        assert g.browse.refresh==2 && g.browse.lastHash==-1;
        g.front=null;
        g.onSizeChanged(3000,2120,2120,3000);
        assert g.requests==3 && g.browse.refresh==2;
        }
        Glass g=new Glass();
        float[][] rect={{.82f,.88f,.95f,.98f}};
        Web web=new Web(g,35,40,2000,2200);
        assert g.hit(web,new Event(35+1800,40+2100),rect);
        assert !g.hit(web,new Event(35+1450,40+1900),rect);
        assert !g.hit(new Web(null,0,0,2000,2200),new Event(1800,2100),rect);
        for(boolean hd:new boolean[]{false,true})for(boolean slow:new boolean[]{false,true}){
            float scale=Preview.previewScale(3000,2120,hd,slow);
            assert scale==Preview.previewScale(2120,3000,hd,slow);
            assert Preview.previewScale(300,450,hd,slow)==1;
            if (hd && !slow) assert Math.round(scale*3000)==1728 && Math.round(scale*2120)==1221;
        }
        System.out.println("TV screens: phone/tablet, activity policy, portrait hit regions, AVC IDR and JPEG rotation OK");
    }
}
"""
with TemporaryDirectory() as folder:
    path = Path(folder)/'CheckTablet.java'
    path.write_text(test)
    subprocess.run(['java', '-jar', str(root/'tools/ecj.jar'), '-17', '-proc:none',
                    '-d', folder, str(path)], check=True)
    subprocess.run(['java', '-ea', '-cp', folder, 'CheckTablet'], check=True)

if len(sys.argv)>1:
    # Inspect the linked table too: the shell relocates resource IDs twice.
    apk=sys.argv[1]
    def dump(*args):
        return subprocess.check_output(['aapt2','dump',*args,apk], text=True)
    resources=dump('resources')
    value=re.search(r'resource (0x\w+) integer/duo_cinema_orientation\s+\(\) 2\b',
                    resources)
    assert value, "Missing linked portrait/landscape orientation table"
    # aapt2 may deduplicate an identical sw600dp override.
    if re.search(r'integer/duo_cinema_orientation\s+\(\) 2\s+\(sw600dp\)',resources):
        assert re.search(r'integer/duo_cinema_orientation\s+\(\) 2\s+\(sw600dp\) 2\b',resources)
    seen=set()
    manifest=dump('xmltree','--file','AndroidManifest.xml')
    for block in manifest.split('E: activity '):
        page=re.search(r'android:name\(0x\w+\)="(com\.chinasoul\.(?:bt|xt)\.\w+Activity)"',block)
        if 'com.hongguotv.nativeapp.MainActivity' in block and re.search(
            r'android:name\(0x\w+\)="com\.hongguotv\.nativeapp\.MainActivity"', block):
            assert re.search(r'android:screenOrientation\(0x\w+\)=@'+value[1],block)
        if not page: continue
        policy=re.search(r'android:screenOrientation\(0x\w+\)=@(0x\w+)',block)
        assert policy and policy[1]==value[1],page[1]
        affinity=re.search(r'android:taskAffinity\(0x\w+\)="([^"]+)"',block)
        if '.bt.' in page[1]:
            # A refusal must close BT alone. Reuse the caller task, never
            # expose the activity or switch to a second Android process.
            assert affinity and re.fullmatch(r'cn\.twoplay\.arcade\.(unity|watch)\.cinema\.bt',affinity[1])
            assert re.search(r'android:exported\(0x\w+\)=false',block)
            assert 'android:process(' not in block
            assert not re.search(r'android:launchMode\(0x\w+\)=[2-9]',block)
        else:
            assert not affinity,page[1]
        seen.add(page[1])
    assert len(seen)==15 and sum('.xt.' in name for name in seen)==6
    assert manifest.count('android:taskAffinity(')==9
    print('BT and XT activities follow system rotation. Only the 9 internal BT pages isolate finishAffinity().')
