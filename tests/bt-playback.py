"""Exercise the production paired BT adapter with synthetic Media3 and Android APIs."""
from pathlib import Path
import subprocess
import tempfile

root=Path(__file__).resolve().parents[1]
src=root/'android/src/cn/twoplay/arcade'
fake={
'android.os.Build': 'public class Build {public static class VERSION {public static int SDK_INT=35;}}',
'android.media.MediaCodecInfo': '''
 public class MediaCodecInfo {
  final String name;
  MediaCodecInfo(String name){this.name=name;}
  public String getName(){return name;}
  public boolean isEncoder(){return name.equals("encoder");}
  public boolean isSoftwareOnly(){return name.equals("sw");}
  public boolean isHardwareAccelerated(){return !isSoftwareOnly();}
 }''',
'android.media.MediaCodecList': '''
 public class MediaCodecList {
  public static final int ALL_CODECS=1;
  public MediaCodecList(int type){}
  public MediaCodecInfo[] getCodecInfos(){
   if(!Thread.currentThread().isDaemon())throw new AssertionError();
   return new MediaCodecInfo[]{new MediaCodecInfo("hw"),new MediaCodecInfo("sw"),new MediaCodecInfo("encoder")};
  }
 }''',
'a.gl': 'public class gl {public uo d0=new uo();public af n0=new af();}',
'a.uo': 'public class uo {public int w=1920,x=1080;public float B=29.97f;}',
'a.af': 'public class af {public int e=100,f=50,g=3;}',
'com.chinasoul.bt.NativePlayerActivity': '''
 public class NativePlayerActivity {public a.gl k=new a.gl();public String I4="hw";}''',
'com.chinasoul.bt.LivePlayerActivity': 'public class LivePlayerActivity {public a.gl l=new a.gl();}',
'cn.twoplay.arcade.PlaybackCheck': '''
 import com.chinasoul.bt.*;
 public final class PlaybackCheck {
  public static void main(String[] args)throws Exception {
   NativePlayerActivity a=new NativePlayerActivity();
   BtPlayback b=new BtPlayback();
   assert b.read(a,100,false)==null;
   assert b.read(a,1000,true)==null;
   assert b.read(a,1350,true)==null;
   long at=1000;
   for(int i=0;i<100;i++){
    Thread.sleep(10);
    at+=500;
    a.k.n0.e+=15;a.k.n0.f+=2;a.k.n0.g++;
    String value=b.read(a,at,true);
    assert value!=null&&!value.contains("hw");
    if(value.equals("[1920,1080,300,2,500,15,2,1]"))break;
    assert i!=99:value;
   }
   a.I4="sw";a.k.n0.e+=12;
   assert b.read(a,at+=500,true).equals("[1920,1080,300,3,500,12,0,0]");
   a.I4="encoder";
   assert b.read(a,at+=500,true).equals("[1920,1080,300,0,500,0,0,0]");
   assert b.read(a,at+=1500,true)==null;
   a.k.n0.e=1;
   assert b.read(a,at+=500,true)==null;
   a.k.n0=new a.af();
   assert b.read(a,at+=500,true)==null;
   a.k.d0=new a.uo();
   assert b.read(a,at+=500,true)==null;
   assert b.read(a,at+=500,false)==null;
   assert b.read(a,at+=500,true)==null;
   a.k.d0.B=-1;a.k.n0.e+=30;
   assert b.read(a,at+=500,true).equals("[1920,1080,0,0,500,30,0,0]");
   b.clear();
   assert b.read(a,at+=500,true)==null;
   LivePlayerActivity live=new LivePlayerActivity();
   assert b.read(live,at+=500,true)==null;
   live.l.n0.e+=18;
   assert b.read(live,at+=500,true).equals("[1920,1080,300,0,500,18,0,0]");
   assert b.read(new Object(),at+=500,true)==null;
   System.out.println("BT Media3 adapter: rate, dropped frames, no identity, hardware evidence, resets OK");
  }
 }'''
}
with tempfile.TemporaryDirectory() as tmp:
    temp=Path(tmp)
    for key,text in fake.items():
        pkg,name=key.rsplit('.',1)
        (temp/(name+'.java')).write_text('package '+pkg+';\n'+text)
    subprocess.run(['java','-m','jdk.compiler/com.sun.tools.javac.Main','-d',tmp,src/'BtPlayback.java',*temp.glob('*.java')],check=True)
    subprocess.run(['java','-ea','-cp',tmp,'cn.twoplay.arcade.PlaybackCheck'],check=True)
