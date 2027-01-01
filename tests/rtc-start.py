"""Test Android startup and concurrent rate policy without a device."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
import os

root = Path(__file__).resolve().parents[1]
java = root / "android/src/cn/twoplay/arcade"
engine = (java / "RtcEngine.java").read_text()
assert engine.count("seedEstimate();") == 1
assert engine.index("seedEstimate();") < engine.index("if (caller) peer.createOffer(")
seed = engine[engine.index("    private void seedEstimate()"):engine.index("    private void read(JSONObject o)")]
source = """
class Build { static class VERSION {static int SDK_INT=35;} }
class Network {}
class NetworkCapabilities{
 static int NET_CAPABILITY_VALIDATED=1,NET_CAPABILITY_NOT_METERED=2,TRANSPORT_WIFI=1,TRANSPORT_ETHERNET=2;
 static int TRANSPORT_CELLULAR=3,TRANSPORT_VPN=4,NET_CAPABILITY_NOT_ROAMING=3,NET_CAPABILITY_NOT_SUSPENDED=4;
 int speed=80000;
 boolean mobile=false,vpn=false,roam=false,suspended=false;
 boolean validated=true,unmetered=true,wifi=true;
 boolean hasTransport(int t){return wifi&&t==TRANSPORT_WIFI||mobile&&t==TRANSPORT_CELLULAR||vpn&&t==TRANSPORT_VPN;}
 boolean hasCapability(int c){return c==NET_CAPABILITY_VALIDATED?validated:
    c==NET_CAPABILITY_NOT_ROAMING?!roam:c==NET_CAPABILITY_NOT_SUSPENDED?!suspended:unmetered;}
 int getLinkUpstreamBandwidthKbps(){return speed;}
}
class ConnectivityManager{
 Network n=new Network();
 NetworkCapabilities link=new NetworkCapabilities();
 boolean allowed=true;
 ConnectivityManager getSystemService(Class<?> type){return this;}
 Network getActiveNetwork(){if(!allowed)throw new SecurityException();return n;}
 NetworkCapabilities getNetworkCapabilities(Network active){assert active==n;return link;}
}
class Check{
 int h=1080,hz=60,estimate;
 boolean video=true,busy,hot;
 Check camera=this,peer=this;
 ConnectivityManager activity=new ConnectivityManager();
 int height(){return h;}int fps(){return hz;}
 boolean setBitrate(Integer low,Integer start,Integer high){
  assert low==null&&high==null&&start>0;estimate=start;return true;
 }
 void expect(int rate){estimate=0;seedEstimate();assert estimate==rate:estimate+" vs "+rate;}
""" + seed.replace("android.net.", "").replace("android.os.", "") + """
 public static void main(String[] args){
  Check c=new Check();NetworkCapabilities a=c.activity.link;
  c.expect(2400000);
  c.h=720;c.expect(1500000);c.h=1080;
  c.hz=30;c.expect(1500000);
  c.h=720;c.expect(1500000);
  c.h=540;c.expect(0);c.h=1080;
  a.speed=5999;c.expect(0);a.speed=6000;c.expect(1500000);
  a.speed=80000;a.unmetered=false;c.expect(0);a.unmetered=true;
  a.vpn=true;c.expect(0);a.vpn=false;
  a.wifi=false;c.expect(0);
  a.mobile=true;a.unmetered=false;a.speed=9599;c.expect(0);a.speed=9600;c.expect(850000);
  a.wifi=true;a.unmetered=true;c.expect(850000);a.wifi=false;a.unmetered=false;
  a.roam=true;c.expect(0);a.roam=false;
  a.suspended=true;c.expect(0);a.suspended=false;
  a.vpn=true;c.expect(0);a.vpn=false;
  a.validated=false;c.expect(0);a.validated=true;
  Build.VERSION.SDK_INT=27;c.expect(0);Build.VERSION.SDK_INT=28;c.expect(850000);
  c.h=540;c.expect(0);c.h=720;c.expect(850000);c.h=1080;
  c.busy=true;c.expect(0);c.busy=false;
  a.mobile=false;a.wifi=true;a.unmetered=true;a.speed=80000;
  a.validated=false;c.expect(0);a.validated=true;
  c.hot=true;c.expect(0);c.hot=false;
  c.busy=true;c.expect(0);c.busy=false;
  c.video=false;c.expect(0);c.video=true;
  c.hz=24;c.expect(0);c.hz=0;c.expect(0);c.hz=45;c.expect(0);c.hz=60;
  c.hot=true;c.expect(0);c.hot=false;
  c.busy=true;c.expect(0);c.busy=false;
  c.video=false;c.expect(0);c.video=true;
  a.speed=5000;c.expect(1250000);a.speed=80000;
  a.vpn=true;c.expect(0);a.vpn=false;
  a.unmetered=false;c.expect(850000);a.unmetered=true;
  a.wifi=false;c.expect(850000);
  a.mobile=true;a.roam=true;c.expect(0);a.roam=false;
  a.suspended=true;c.expect(0);a.suspended=false;a.mobile=false;
  a.speed=3100;c.expect(516000);
  a.speed=0;c.expect(0);a.speed=2999;c.expect(0);
  a.speed=9000;a.validated=false;c.expect(0);
  a.validated=true;c.activity.allowed=false;c.expect(0);
  c.activity.allowed=true;c.activity.n=null;c.expect(0);
  System.out.println("PASS one startup estimate only, no floor, Wi-Fi, mobile, hot, busy, low rate, stale/unknown or denied");
  RtcPace p=new RtcPace();long t=0;p.reset(t);
  for(int i=0;i<30;i++)p.sample(t+=1000,1080,60,60,46,2,false,false);
  assert p.height(1080)==1080;
  for(int i=0;i<30;i++)p.sample(t+=1000,1080,60,46,46,1,false,false);
  assert p.height(1080)==1080;
  for(int i=0;i<4;i++)p.sample(t+=1000,1080,60,60,46,1,false,false);
  assert p.height(1080)==720&&p.fps(60)==60;
  for(int i=0;i<30;i++)p.sample(t+=1000,1080,60,60,46,1,false,false);
  assert p.height(1080)==720&&p.fps(60)==60;
  for(int i=0;i<8;i++)p.sample(t+=1000,1080,60,60,59,0,false,false);
  assert p.height(1080)==1080&&p.fps(60)==60;
  int changes=0;
  for(int i=0;i<7200;i++)if(p.sample(t+=1000,1080,60,60,59,0,false,false))changes++;
  assert changes==0;
  System.out.println("PASS source and bandwidth guards, CPU-bound 46fps to 720p60, HD recovery and 7200 stable simulated intervals");
 }
}
"""
with TemporaryDirectory() as tmp:
    path = Path(tmp)/'Check.java'
    path.write_text(source + (java / "RtcPace.java").read_text().split(";",1)[1])
    ecj = Path(os.environ.get('ECJ_JAR', root/'tools/ecj.jar')).resolve()
    run(['java','-Xmx120m','-jar',ecj,'-17','-proc:none','-warn:none','-d',tmp,path],check=True,timeout=45)
    run(['java','-ea','-cp',tmp,'Check'],check=True,timeout=20)
