"""A viewport change must retire obsolete BT/XT JPEG work before the next pass."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os, subprocess

src=Path('android/src/cn/twoplay/arcade/BtBrowse.java').read_text()
def methods(start,end):
    i=src.index(start)
    return src[i:src.index(end,i)]

code="""
import java.io.ByteArrayOutputStream;
import java.util.zip.CRC32;
class Rotation {
 static Rotation active;
 int generation=1,draws,compressions,frames,recycles,allocations,wakeups,posted;
 int stage;
 long at=100;
 boolean detail=true,legacy,sharp,waiting,sending=true,blocked;
 long previousFingerprint,motionAt,changed,lastSent,slowUntil,lastHash=-1;
 int previousGeneration=-1,motionQuality=75;
 int[] probe=new int[112*72];
 static class Build {static class VERSION {static int SDK_INT=35;}}
 static class Picture {}
 static class Base64 {static int NO_WRAP;static String encodeToString(byte[] data,int f){return "jpeg";}}
 static class SystemClock {static long uptimeMillis(){return active.at;}}
 static class WindowManager { static class LayoutParams {static final int FLAG_SECURE=1;}}
 static class Bitmap {
  static class Config {static Config ARGB_8888;}
  static class CompressFormat {static CompressFormat JPEG;}
  Bitmap(){active.allocations++;}
  static Bitmap createBitmap(Picture p,int w,int h,Config c){
   active.draws++;if(active.stage==1)active.generation++;
   return new Bitmap();
  }
  static Bitmap createScaledBitmap(Bitmap b,int w,int h,boolean f){
   if(active.stage==2)active.generation++;
   return new Bitmap();
  }
  int getWidth(){return 100;}
  int getHeight(){return 100;}
  void getPixels(int[] p,int a,int b,int c,int d,int e,int f){}
  boolean compress(CompressFormat c,int q,ByteArrayOutputStream out){
   active.compressions++;
   if(active.stage==3){
    active.generation++;
    out.write(new byte[200000],0,200000);
   }else out.write(42);
   return true;
  }
  boolean freed;
  void recycle(){assert !freed;freed=true;active.recycles++;}
 }
 static final int MAX_BYTES=116*1024,DETAIL_BYTES=288*1024;
 Rotation source=this,sink=this,main=this;
 int flags;
 Rotation getWindow(){return this;}
 Rotation getAttributes(){return this;}
 void frame(String jpeg){frames++;}
 boolean visible(Rotation src){return src.flags==0;}
 void privacy(boolean hide){blocked=hide;}
 void stall(boolean s){waiting=s;}
 void pressure(boolean p){}
 void schedule(long delay){assert !sending;if(delay==0)wakeups++;}
 void post(Runnable r){posted++;r.run();}
""" + methods('    private void encode(','    // Android 8 cannot') + methods(
    '    void focusReady()', '    private void observe()') + """
 void run(int s,int age,boolean secure) {
  active=this;stage=s;at+=age;
  if(s==0)generation++;
  if(secure)flags=1;
  encode(new Picture(),null,1280,720,100,1,false,true,-1);
  assert !sending && allocations==recycles && posted==1;
  if(s<4) {
   assert wakeups==1 && frames==0 && !legacy;
   assert draws==(s==0?0:1);
   assert compressions==(s==3?1:0);
  }else {
   assert frames==(!secure&&age<440?1:0);
   assert blocked==secure;
  }
 }
 public static void main(String[] args){
  for(int i=0;i<4;i++)new Rotation().run(i,20,false);
  new Rotation().run(4,439,false);
  new Rotation().run(4,440,false);
  new Rotation().run(4,0,true);
  Rotation r=new Rotation();r.sending=false;r.focusReady();assert r.wakeups==0;
  r.waiting=true;r.focusReady();assert r.wakeups==1;
  assert warmDelay(24)==42 && warmDelay(60)==17 && warmDelay(120)==9;
  System.out.println("PASS rotated JPEG before raster, during raster, after scale and during compression; focus, secure, expiry and AVC warmup");
 }
}
"""
with TemporaryDirectory() as tmp:
    f=Path(tmp)/'Rotation.java'
    f.write_text(code)
    subprocess.run(['java','-Xmx96m','-jar',os.environ.get('ECJ','tools/ecj.jar'),
                    '-source','8','-target','8','-proc:none','-d',tmp,f],check=True)
    subprocess.run(['java','-ea','-cp',tmp,'Rotation'],check=True)
