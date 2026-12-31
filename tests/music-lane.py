"""JVM regression for the real MusicLane with two deterministic SCTP endpoints.
No Android device, network, real codec or audio. Time, congestion and loss are injected.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import subprocess

src = Path(__file__).resolve().parents[1]/'android/src/cn/twoplay/arcade/MusicLane.java'
sources = {
    'SystemClock': '''package android.os;
public final class SystemClock {
 public static long now=10000;
 public static long elapsedRealtime(){return now;}
}
''',
    'Handler': '''package android.os;
import java.util.ArrayDeque;
public final class Handler {
 private final ArrayDeque<Runnable> work=new ArrayDeque<>();
 public boolean reject;
 public boolean post(Runnable r){return !reject&&work.offer(r);}
 public void drain(){while(!work.isEmpty())work.remove().run();}
}
''',
    'DataChannel': '''package org.webrtc;
import java.nio.ByteBuffer;
public final class DataChannel {
 public static class Init {public int id,maxRetransmits;public boolean ordered,negotiated;}
 public enum State {CONNECTING,OPEN,CLOSING,CLOSED}
 public interface Observer {
  void onMessage(Buffer b);
  void onBufferedAmountChange(long old);
  void onStateChange();
 }
 public static class Buffer {
  public final ByteBuffer data; public final boolean binary;
  public Buffer(ByteBuffer b,boolean flag){data=b;binary=flag;}
 }
 public DataChannel peer;
 public Observer observer;
 public boolean lose,fail,disposed;
 public long queue;
 public byte[] last;
 public int sent;
 private State state=State.OPEN;
 public State state(){return state;}
 public void state(State next){state=next;if(observer!=null)observer.onStateChange();}
 public void registerObserver(Observer s){observer=s;}
 public void unregisterObserver(){observer=null;}
 public long bufferedAmount(){return queue;}
 public void dispose(){disposed=true;}
 public void receive(byte[] bytes,boolean binary){
  if(observer==null)return;
  ByteBuffer direct=ByteBuffer.allocateDirect(bytes.length+1);
  direct.put((byte)123).put(bytes).flip().get();
  observer.onMessage(new Buffer(direct,binary));
  // Native storage may be reused immediately after the callback.
  while(direct.hasRemaining())direct.put((byte)0);
  direct.put(1,(byte)0);
 }
 public boolean send(Buffer b){
  assert state==State.OPEN&&b.binary&&!disposed;
  if(fail)return false;
  last=new byte[b.data.remaining()];b.data.get(last);sent++;
  if(!lose)peer.receive(last,true);
  return true;
 }
}
''',
    'PeerConnection': '''package org.webrtc;
public final class PeerConnection {
 public final DataChannel dc=new DataChannel();
 public boolean unsupported;
 public DataChannel createDataChannel(String label,DataChannel.Init init){
  assert label.equals("zhichi.music.avc.1")&&init.id==12&&init.negotiated;
  assert init.ordered&&init.maxRetransmits==1;
  if(unsupported)throw new IllegalStateException();
  return dc;
 }
}
''',
    'Check': '''package cn.twoplay.arcade;
import android.os.Handler;
import android.os.SystemClock;
import org.webrtc.*;
import java.nio.ByteBuffer;
import java.util.*;

public final class Check {
 static final String SID="00112233445566778899aabbccddeeff",OTHER="00112233445566778899aabbccddeefe";
 static final byte[] AVC={0,0,0,1,101,17,29};
 final Handler tx=new Handler(),rx=new Handler();
 final PeerConnection source=new PeerConnection(),viewer=new PeerConnection();
 final DataChannel a=source.dc,b=viewer.dc;
 final MusicLane host=new MusicLane(tx),guest=new MusicLane(rx);
 final List<byte[]> seen=new ArrayList<>();
 final MusicLane.Sink sink=(sid,data)->{assert SID.equals(sid);seen.add(data);};
 Check(){
  a.peer=b;b.peer=a;
  host.open(source);guest.open(viewer);
  host.scope(SID,null,0,false);tx.drain();
 }
 void drain(){tx.drain();rx.drain();tx.drain();}
 void ack(int n,boolean slow){guest.scope(SID,sink,n,slow);drain();}
 void post(boolean idr){host.publish(SID,AVC,1280,720,60,idr,0);}
 void frame(boolean idr){post(idr);drain();}
 void connect(){
  ack(0,false);assert host.rate()==60&&guest.rate()==0&&!host.live();
  frame(true);assert seen.size()==1&&!host.live();
  ack(1,false);assert host.live();
 }
 static void firstAndLease(){
  Check p=new Check();
  p.frame(true);assert p.a.sent==0;
  p.guest.scope(OTHER,(s,v)->{throw new AssertionError();},0,false);p.drain();
  assert p.host.rate()==0;
  p.ack(99,false);assert p.host.rate()==0;
  p.ack(0,false);
  assert p.host.rate()==60&&p.host.key()>0&&!p.host.live();
  p.frame(false);assert p.a.sent==0;
  p.host.publish(OTHER,AVC,1280,720,60,true,0);p.drain();assert p.a.sent==0;
  p.frame(true);
  byte[] first=p.seen.get(0);
  ByteBuffer v=ByteBuffer.wrap(first);
  assert v.get()==86;
  for(int i=0;i<16;i++)assert (v.get()&255)==i*17;
  assert v.getInt()>0&&v.getInt()==1&&v.get()==1;
  assert v.getShort()==1280&&v.getShort()==720&&v.get()==60;
  assert Arrays.equals(Arrays.copyOfRange(first,31,first.length),AVC);
  assert !p.host.live();
  p.ack(1,false);assert p.host.live();
  SystemClock.now+=1151;assert !p.host.live()&&p.host.rate()>0;
  SystemClock.now+=450;assert p.host.rate()==0;
  p.ack(0,false);p.frame(false);assert p.a.sent==1;
  p.frame(true);assert p.seen.size()==2;
  SystemClock.now+=1100;p.ack(0,false);assert p.host.rate()==0;
  // The local scope also expires independently of any new receipts.
  p.host.scope(SID,null,0,false);p.drain();assert p.host.rate()==0;
  p.ack(0,false);p.frame(true);assert p.seen.size()==3;
  p.host.scope("",null,0,false);p.post(false);p.drain();
  assert p.host.rate()==0&&p.a.sent==3;
  p.guest.scope("",null,0,false);p.b.receive(first,true);p.drain();
  assert p.seen.size()==3;
 }
 static void backpressure(){
  Check p=new Check();p.connect();
  SystemClock.now+=200;
  int keys=p.host.key();
  p.a.queue=32768;p.frame(false);
  assert p.host.rate()<60&&p.host.key()>keys&&p.a.sent==1;
  p.a.queue=0;p.frame(false);assert p.a.sent==1;
  p.frame(true);assert p.a.sent==2;
  p.host.publish(SID,AVC,1280,720,60,true,120);p.drain();assert p.a.sent==2;
  p.host.publish(SID,new byte[96*1024],1280,720,60,true,0);p.drain();assert p.a.sent==2;
  p.host.pressure(true);p.ack(0,true);assert p.host.rate()<=45;
  p.host.pressure(false);
  for(int i=0;i<12;i++){
   SystemClock.now+=400;p.host.scope(SID,null,0,false);p.ack(0,false);
  }
  assert p.host.rate()==60;
  for(int i=0;i<24;i++)p.post(true);
  p.drain();assert p.a.sent<=7&&p.seen.size()<=7;
  p.tx.reject=true;
  for(int i=0;i<20;i++)p.post(true);
  p.tx.reject=false;
  int prev=p.seen.size();p.frame(true);assert p.seen.size()==prev+1;
  p.post(false);SystemClock.now+=150;p.drain();assert p.seen.size()==prev+1;
 }
 static void loss(){
  Check p=new Check();p.connect();
  p.a.lose=true;p.frame(false);p.a.lose=false;p.frame(false);
  assert p.seen.size()==2&&ByteBuffer.wrap(p.seen.get(1)).getInt(21)==3;
  // The guest decoder observes the gap and requests a new IDR.
  SystemClock.now+=200;int old=p.host.key();
  p.ack(-1,false);assert p.host.key()==old+1;
  p.ack(-1,false);assert p.host.key()==old+1;
  p.frame(false);assert p.seen.size()==2;
  p.frame(true);assert p.seen.size()==3&&p.seen.get(2)[25]==1;
  SystemClock.now+=210;p.a.fail=true;p.frame(false);p.a.fail=false;
  p.frame(false);assert p.seen.size()==3;
  p.frame(true);assert p.seen.size()==4;
  p.post(false);p.tx.drain();SystemClock.now+=150;p.rx.drain();
  assert p.seen.size()==4;
 }
 static void filtering(){
  Check p=new Check();p.connect();
  byte[] packet=p.a.last;
  p.b.receive(packet,false);p.b.receive(new byte[2],true);
  p.b.receive(Arrays.copyOf(packet,96*1024+1),true);
  p.b.receive(p.b.last,true);p.a.receive(packet,true);p.drain();
  for(int offset:new int[]{0,16,25,30}){
   byte[] bad=packet.clone();bad[offset]=(byte)99;
   p.b.receive(bad,true);
  }
  p.drain();
  for(int offset:new int[]{17,21,26,28}){
   byte[] bad=packet.clone();Arrays.fill(bad,offset,offset+(offset<25?4:2),(byte)0);
   p.b.receive(bad,true);
  }
  p.drain();assert p.seen.size()==1;
  p.host.scope(OTHER,null,0,false);p.ack(0,false);assert p.host.rate()==0;
  p.guest.scope(OTHER,(s,v)->{throw new AssertionError();},0,false);p.drain();
  p.b.receive(packet,true);p.drain();assert p.seen.size()==1;
  p.host.scope(OTHER,p.sink,0,false);p.drain();assert p.host.rate()==0;
 }
 static void receipts(){
  Check p=new Check();
  int[] updates={0};p.host.changed(()->updates[0]++);
  p.connect();assert updates[0]>=2;
  // Repeated reports for one frozen image cannot suppress fallback forever.
  SystemClock.now+=950;p.ack(1,false);SystemClock.now+=250;
  assert !p.host.live()&&p.host.rate()>0;
  p.frame(false);p.ack(2,false);assert p.host.live();
  // Switch session within one call. A replay from the old session or
  // an old sequence in the new session is not a new image.
  byte[] oldAck=p.b.last;
  p.host.scope(OTHER,null,0,false);p.a.receive(oldAck,true);p.drain();
  assert p.host.rate()==0&&!p.host.live();
  p.guest.scope(OTHER,(sid,data)->{},2,false);p.drain();assert !p.host.live();
  p.host.publish(OTHER,AVC,720,1280,60,false,0);p.drain();assert p.a.sent==2;
  p.host.publish(OTHER,AVC,720,1280,60,true,0);p.drain();assert p.a.sent==3;
  p.guest.scope(OTHER,(sid,data)->{},3,false);p.drain();assert p.host.live();
  int before=updates[0];
  p.a.state(DataChannel.State.CLOSING);p.drain();
  assert updates[0]>before&&p.host.rate()==0&&!p.host.live();
  p.host.changed(null);
  before=updates[0];
  p.a.state(DataChannel.State.CLOSED);p.drain();assert updates[0]==before;
 }
 static void staleScopes(){
  Check p=new Check();
  // Delayed handler delivery must not manufacture a fresh lease.
  p.guest.scope(SID,p.sink,0,false);SystemClock.now+=2800;p.drain();
  assert p.b.sent==0&&p.host.rate()==0;
  p.host.scope(SID,null,0,false);p.guest.scope(SID,p.sink,0,false);
  p.rx.drain();SystemClock.now+=120;p.tx.drain();assert p.host.rate()==0;
  p.connect();p.rx.reject=true;
  for(int i=0;i<24;i++)p.frame(false);
  p.rx.reject=false;
  assert p.seen.size()==1;
  p.frame(true);assert p.seen.size()==2;
  for(int i=0;i<17;i++){p.post(false);p.tx.drain();}
  p.rx.drain();assert p.seen.size()<=7;
  int n=p.seen.size();p.frame(true);assert p.seen.size()==n+1;
 }
 static void disconnect(){
  Check p=new Check();p.connect();
  p.post(false);p.tx.drain();p.guest.close();p.rx.drain();
  assert p.seen.size()==1&&p.b.disposed&&p.b.observer==null;
  p.post(true);p.host.close();p.drain();p.host.close();p.frame(true);
  assert p.a.sent==2&&p.a.disposed&&p.a.observer==null&&p.host.rate()==0&&!p.host.live();
  PeerConnection noSctp=new PeerConnection();noSctp.unsupported=true;
  MusicLane other=new MusicLane(new Handler());
  other.open(noSctp);assert other.rate()==0;other.close();
 }
 static void sustained(){
  Check p=new Check();p.ack(0,false);
  long start=SystemClock.now;
  for(int i=0;i<3600;i++){
   SystemClock.now=start+(i*1000L)/60;
   if(i%30==0){p.host.scope(SID,null,0,false);p.ack(i,false);}
   p.frame(i%60==0);assert p.host.rate()==60&&p.seen.size()==i+1;
  }
  assert p.host.live()&&p.a.sent==3600;
 }
 public static void main(String[] args){
  firstAndLease();backpressure();loss();filtering();receipts();staleScopes();disconnect();sustained();
  System.out.println("PASS MusicLane SID, IDR, lease, repair, congestion, teardown and 3600 simulated frames");
 }
}
'''
}
with TemporaryDirectory() as tmp:
    files = []
    for name, body in sources.items():
        path = Path(tmp)/(name+'.java')
        path.write_text(body)
        files.append(str(path))
    env = {'PATH': os.environ['PATH'], 'HOME': tmp, 'LANG': 'C.UTF-8'}
    subprocess.run(['java', '-m', 'jdk.compiler/com.sun.tools.javac.Main',
                    '-d', tmp, str(src), *files], check=True, env=env, timeout=40)
    subprocess.run(['java', '-ea', '-cp', tmp, 'cn.twoplay.arcade.Check'],
                   check=True, env=env, timeout=25)
