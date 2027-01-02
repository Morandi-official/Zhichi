"""Exercise the production packet deltas without a camera, network or Android runtime."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess as sp
import os
src=Path('android/src/cn/twoplay/arcade/RtcMeter.java').read_text()
harness=r"""
import java.util.*;
class JSONException extends Exception {}
class JSONObject extends HashMap<String,Object>{}
class RTCStats {
 long time;String id,type;Map<String,Object> m;
 RTCStats(long t,String id,String type,Map<String,Object> m){time=t;this.id=id;this.type=type;this.m=m;}
 String getId(){return id;}String getType(){return type;}double getTimestampUs(){return time*1000;}
 Map<String,Object> getMembers(){return m;}
}
class RTCStatsReport extends HashMap<String,RTCStats>{
 Map<String,RTCStats> getStatsMap(){return this;}
}
class Check {
 RtcMeter m=new RtcMeter();long t;double wait;
 int packets,n;long bytes;int kbps=2000;String stream="primary";
 JSONObject step(int delay,int count,boolean logging) throws Exception {
  t+=1000;n++;packets+=count;bytes+=125L*kbps;wait+=delay*count/1000.;
  RTCStatsReport s=new RTCStatsReport();
  s.put(stream,new RTCStats(t,stream,"outbound-rtp",Map.of("kind","video","framesSent",30*n,
   "packetsSent",packets,"bytesSent",bytes,"totalPacketSendDelay",wait,"nackCount",0)));
  s.put("rx",new RTCStats(t,"rx","inbound-rtp",Map.of("kind","video","framesDecoded",30*n,"nackCount",39*n,
    "jitterBufferEmittedCount",30*n,"jitterBufferDelay",6*n,
    "jitterBufferTargetDelay",4.5*n,"jitterBufferMinimumDelay",3*n)));
  return m.sample(s,t,30*n,30*n,logging);
 }
 void expect(int delay,boolean on) throws Exception {
  assert step(delay,100,false)==null;
  assert m.easing(t)==on:"delay="+delay+" t="+t;
 }
 public static void main(String[] args)throws Exception{
  RtcMeter rx=new RtcMeter();
  RTCStatsReport empty=new RTCStatsReport();
  // Same delivery classification with no uploads, independent of the local lens.
  assert rx.sample(empty,1000,0,30,false)==null;
  rx.sample(empty,2000,60,60,false);assert !rx.fastRemote();
  rx.sample(empty,3000,60,122,true);assert !rx.fastRemote();
  rx.sample(empty,4000,60,150,false);assert !rx.fastRemote();
  rx.sample(empty,5000,60,209,false);assert !rx.fastRemote();
  rx.sample(empty,9500,60,475,false);assert !rx.fastRemote();
  rx.sample(empty,10500,60,534,false);assert !rx.fastRemote();
  assert rx.sample(empty,11500,60,592,false)==null&&rx.fastRemote();
  rx.sample(empty,12500,60,590,false);assert !rx.fastRemote();
  System.out.println("PASS receiver routing independent of logs, camera, spikes and stale samples");
  Check c=new Check();
  c.expect(400,false);
  JSONObject out=c.step(2,100,true);
  assert out.get("cJgoal").equals(150.)&&out.get("cJmin").equals(100.)&&out.get("cJbuf").equals(200.);
  assert out.get("cNackN").equals(39.)&&!c.m.easing(c.t);
  c.expect(110,false);c.expect(1,false);c.expect(1998,true);
  for(int i=0;i<4;i++)c.expect(1,true);
  c.expect(1,false);
  c.expect(85,false);c.expect(81,true);
  c.stream="new";c.expect(990,false);
  c.step(950,2,true);assert !c.m.easing(c.t);
  c.t+=2100;c.expect(1200,false);
  c.expect(345,true);
  for(int i=0;i<8;i++)c.expect(45,true);
  c.expect(45,false);
  c.wait=0;c.packets=0;c.expect(311,false);
  c=new Check();c.expect(0,false);
  c.expect(98,false);assert c.m.budget(c.t,6200000,false)==6200000;
  assert c.m.budget(c.t,6200000,true)==4960000;
  c.expect(98,true);
  assert c.m.budget(c.t,6200000,false)==1700000;
  assert c.m.budget(c.t,6200000,true)==1700000&&c.m.voicePressure;
  assert c.m.budget(c.t,580000,true)==464000;
  // A queue episode cannot ratchet the cap down with each sample.
  for(int i=0;i<8;i++){
   c.kbps-=100;c.expect(120,true);
   assert c.m.budget(c.t,6200000,false)==1700000;
  }
  for(int i=0;i<4;i++)c.expect(3,true);
  c.expect(3,false);assert c.m.budget(c.t,6200000,false)==6200000;
  c.expect(280,true);assert c.m.budget(c.t,6200000,false)==1000000;
  c.stream="reset";c.expect(280,false);assert c.m.budget(c.t,6200000,false)==6200000;
  System.out.println("PASS actual uplink cap, no compounded cuts, opt-out, release and relapse");
  System.out.println("PASS outbound video queue: pressure, opt-out, recovery, stale, restart, NACK direction and playout deltas");
 }
}
"""
with TemporaryDirectory() as d:
 f=Path(d)/'Probe.java'
 f.write_text(harness+src[src.index('final class RtcMeter'):])
 sp.run(['java','-jar',os.environ.get('ECJ','tools/ecj.jar'),'-17','-proc:none','-warn:none','-d',d,str(f)],check=True)
 sp.run(['java','-ea','-cp',d,'Check'],check=True)
