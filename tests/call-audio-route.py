"""Use real call selection and disposal logic with an event-driven fake AudioManager."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import os

base=Path('android/src/cn/twoplay/arcade')
ecj=Path(os.environ.get('ECJ','tools/ecj.jar')).resolve(strict=True)
logic=(base/'CallAudioRoute.java').read_text()
parent=(base/'CallMedia.java').read_text()
assert 'captured && route==null' in parent and 'route.close()' in parent
assert 'android.bluetooth' not in logic and 'getAddress(' not in logic
source=r'''
import java.util.*;
import java.util.concurrent.Executor;
class Build {static class VERSION {static int SDK_INT=35;}}
class Looper {static Looper getMainLooper(){return new Looper();}}
class Handler {
    private static final TreeMap<Long,List<Runnable>> pending=new TreeMap<>();
    private static long t;
    Handler(Looper ignored){}
    public boolean post(Runnable r){return postDelayed(r,0);}
    public boolean postDelayed(Runnable r,long d){
        pending.computeIfAbsent(t+d,k->new ArrayList<>()).add(r);return true;
    }
    public void removeCallbacks(Runnable r){for(List<Runnable> a:pending.values())a.remove(r);}
    static void drain(long ms){
        long end=t+ms;
        int budget=1000;
        while(!pending.isEmpty()&&pending.firstKey()<=end){
            t=pending.firstKey();
            for(Runnable r:pending.pollFirstEntry().getValue()){assert budget-->0;r.run();}
        }
        t=end;
    }
}
class AudioDeviceInfo {
    static final int TYPE_BUILTIN_SPEAKER=2, TYPE_BUILTIN_EARPIECE=1, TYPE_WIRED_HEADSET=3,
        TYPE_WIRED_HEADPHONES=4, TYPE_USB_HEADSET=22, TYPE_USB_DEVICE=11,
        TYPE_BLUETOOTH_SCO=7, TYPE_BLUETOOTH_A2DP=8, TYPE_BLE_HEADSET=26,
        TYPE_HEARING_AID=23, TYPE_BLE_SPEAKER=27;
    final int type,id;
    AudioDeviceInfo(int type,int id){this.type=type;this.id=id;}
    int getId(){return id;}
    int getType(){return type;}
}
abstract class AudioDeviceCallback {
    public void onAudioDevicesAdded(AudioDeviceInfo[] a){}
    public void onAudioDevicesRemoved(AudioDeviceInfo[] a){}
}
class Activity extends AudioManager {
    int stream=3;
    public AudioManager getSystemService(Class<AudioManager> type){return this;}
    public void setVolumeControlStream(int s){stream=s;}
    public int getVolumeControlStream(){return stream;}
}
class AudioManager {
    static final int MODE_NORMAL=0, MODE_IN_CALL=2, MODE_IN_COMMUNICATION=3,
        STREAM_VOICE_CALL=0, GET_DEVICES_OUTPUTS=2;
    interface OnCommunicationDeviceChangedListener {void changed(AudioDeviceInfo d);}
    final AudioDeviceInfo earpiece=new AudioDeviceInfo(1,10), speaker=new AudioDeviceInfo(2,20),
        a2dp=new AudioDeviceInfo(8,25), bt=new AudioDeviceInfo(7,30), ble=new AudioDeviceInfo(26,40),
        usb=new AudioDeviceInfo(22,50);
    AudioDeviceInfo current=earpiece,last;
    List<AudioDeviceInfo> calls=new ArrayList<>(Arrays.asList(earpiece,speaker));
    List<AudioDeviceInfo> outputs=new ArrayList<>(calls);
    Executor executor;
    OnCommunicationDeviceChangedListener listener;
    AudioDeviceCallback cb;
    int mode=0,modes,tries,clears,starts,stops,spk,delay,denials;
    boolean ownSco,forced,deny,throwWatch,throwMode,throwOff;
    int getMode(){return mode;}
    void setMode(int m){if(throwMode)throw new SecurityException();modes++;mode=m;}
    AudioDeviceInfo[] getDevices(int kind){assert kind==GET_DEVICES_OUTPUTS;return outputs.toArray(new AudioDeviceInfo[0]);}
    List<AudioDeviceInfo> getAvailableCommunicationDevices(){assert Build.VERSION.SDK_INT>=31;return calls;}
    AudioDeviceInfo getCommunicationDevice(){return current;}
    boolean setCommunicationDevice(AudioDeviceInfo d){
        assert calls.contains(d)&&d!=a2dp&&Build.VERSION.SDK_INT>=31;
        tries++;
        if(deny)throw new SecurityException();
        if(denials-->0)return false;
        last=d;
        if(delay==0)select(d);
        return true;
    }
    void select(AudioDeviceInfo d){
        current=d;
        OnCommunicationDeviceChangedListener l=listener;
        if(l!=null)executor.execute(()->l.changed(d));
    }
    void clearCommunicationDevice(){
        assert Build.VERSION.SDK_INT>=31;
        last=null;clears++;if(throwOff)throw new IllegalStateException();
    }
    void addOnCommunicationDeviceChangedListener(Executor e,OnCommunicationDeviceChangedListener l){
        assert Build.VERSION.SDK_INT>=31;
        if(throwWatch)throw new SecurityException();executor=e;listener=l;
    }
    void removeOnCommunicationDeviceChangedListener(OnCommunicationDeviceChangedListener l){
        assert listener==l;listener=null;
    }
    void registerAudioDeviceCallback(AudioDeviceCallback c,Handler h){assert cb==null;cb=c;}
    void unregisterAudioDeviceCallback(AudioDeviceCallback c){assert cb==c;cb=null;}
    void add(AudioDeviceInfo d){
        outputs.add(d);
        if(d!=a2dp)calls.add(d);
        if(cb!=null)cb.onAudioDevicesAdded(new AudioDeviceInfo[]{d});
    }
    void remove(AudioDeviceInfo d){
        outputs.remove(d);calls.remove(d);
        if(cb!=null)cb.onAudioDevicesRemoved(new AudioDeviceInfo[]{d});
    }
    boolean isBluetoothScoOn(){return ownSco;}
    boolean isSpeakerphoneOn(){return forced;}
    boolean isBluetoothScoAvailableOffCall(){return true;}
    void startBluetoothSco(){assert Build.VERSION.SDK_INT<31;starts++;}
    void setBluetoothScoOn(boolean on){ownSco=on;}
    void stopBluetoothSco(){stops++;}
    void setSpeakerphoneOn(boolean on){assert Build.VERSION.SDK_INT<31;forced=on;spk++;}
}
''' + logic[logic.index('final class CallAudioRoute'):] + r'''
class Test {
    static void finish(Activity a,CallAudioRoute c){
        c.close();int n=a.tries,clears=a.clears;
        c.close();Handler.drain(40000);
        assert a.stream==3&&a.cb==null&&a.listener==null&&a.last==null;
        assert a.tries==n&&a.clears==clears;
    }
    static void presentBeforeJoin(){
        for(int api:new int[]{31,33,35}){
            Build.VERSION.SDK_INT=api;
            Activity a=new Activity();a.add(a.a2dp);a.add(a.bt);a.current=a.speaker;
            CallAudioRoute c=CallAudioRoute.start(a);
            assert c!=null&&a.stream==0&&a.last==a.bt&&a.mode==3;
            Handler.drain(10000);
            assert a.tries==1&&a.starts==0;
            finish(a,c);
            assert a.mode==0&&a.clears==1&&a.modes==2;
        }
    }
    static void reconnectAndManual(){
        Activity a=new Activity();
        CallAudioRoute c=CallAudioRoute.start(a);
        Handler.drain(100);
        assert a.last==a.speaker;
        a.add(a.a2dp);Handler.drain(600);
        assert a.last==null&&a.clears==1;
        // SCO publishes after the A2DP callback, with no second add event.
        a.delay=1;a.calls.add(a.bt);Handler.drain(1500);
        assert a.last==a.bt&&a.tries==2;
        Handler.drain(9000);assert a.tries==2;
        a.select(a.bt);Handler.drain(100);
        a.select(a.speaker);Handler.drain(10000);
        assert a.current==a.speaker&&a.tries==2;
        a.remove(a.bt);a.remove(a.a2dp);a.select(a.earpiece);Handler.drain(6000);
        assert a.last==null&&a.tries==2;
        a.add(a.ble);Handler.drain(500);assert a.last==a.ble&&a.tries==3;
        a.select(a.ble);
        finish(a,c);assert a.clears==3&&a.mode==0;
    }
    static void stalledConnection(){
        Activity a=new Activity();a.delay=1;a.add(a.bt);
        CallAudioRoute c=CallAudioRoute.start(a);
        Handler.drain(29999);assert a.tries==1;
        Handler.drain(1);assert a.tries==2&&a.clears==1;
        Handler.drain(70000);assert a.tries==2;
        finish(a,c);
        a=new Activity();a.delay=1;a.add(a.ble);
        c=CallAudioRoute.start(a);
        Handler.drain(6000);a.current=a.ble; // late link without listener notification
        Handler.drain(35000);assert a.tries==1&&a.clears==0;
        finish(a,c);
    }
    static void restrictedAndRaces(){
        Activity a=new Activity();a.mode=2;
        assert CallAudioRoute.start(a)==null&&a.tries==0&&a.cb==null;
        a.mode=0;a.throwMode=true;assert CallAudioRoute.start(a)==null&&a.stream==3;
        a.throwMode=false;a.mode=3;a.add(a.bt);a.deny=true;a.throwWatch=true;
        CallAudioRoute c=CallAudioRoute.start(a);Handler.drain(6500);
        assert a.last==null&&a.tries<=6;
        a.deny=false;a.denials=1;
        a.add(a.a2dp);Handler.drain(600);assert a.last==a.bt;
        a.throwOff=true;AudioDeviceCallback stale=a.cb;
        finish(a,c);assert a.mode==3&&a.modes==0;
        int n=a.tries;stale.onAudioDevicesAdded(new AudioDeviceInfo[]{a.bt});
        Handler.drain(10000);assert n==a.tries;
    }
    static void wired(){
        Activity a=new Activity();a.add(a.bt);a.add(a.usb);
        CallAudioRoute c=CallAudioRoute.start(a);Handler.drain(500);
        assert a.last==a.usb;
        a.remove(a.usb);Handler.drain(500);assert a.last==a.bt;
        finish(a,c);
        a=new Activity();a.add(a.bt);a.add(a.usb);a.current=a.bt;
        c=CallAudioRoute.start(a);Handler.drain(500);assert a.last==a.bt;
        finish(a,c);
    }
    static void legacy(){
        for(int api:new int[]{26,30}){
            Build.VERSION.SDK_INT=api;
            Activity a=new Activity();
            CallAudioRoute c=CallAudioRoute.start(a);
            assert a.forced;
            a.add(a.bt);Handler.drain(6000);assert !a.forced&&a.ownSco&&a.starts==1;
            a.remove(a.bt);Handler.drain(500);assert !a.ownSco&&a.stops==1;
            a.add(a.bt);Handler.drain(500);assert a.starts==2;
            finish(a,c);assert !a.ownSco&&a.stops==2&&a.tries==0;
            a=new Activity();a.add(a.bt);a.ownSco=true;
            c=CallAudioRoute.start(a);finish(a,c);
            assert a.ownSco&&a.starts==0&&a.stops==0;
        }
    }
    public static void main(String[] args){
        presentBeforeJoin();reconnectAndManual();stalledConnection();restrictedAndRaces();wired();legacy();
        System.out.println("PASS call routing API 26/30/31/33/35, SCO/LE, delayed publication, "+
            "disconnect/rejoin, manual switch, wired priority, denied calls, teardown and stale callbacks");
    }
}
'''
with TemporaryDirectory() as tmp:
    path=Path(tmp)/'Test.java'
    path.write_text(source)
    run(['java','-Xmx128m','-jar',ecj,'-source','8','-target','8','-proc:none','-d',tmp,path],check=True,cwd=tmp)
    run(['java','-ea','-cp',tmp,'Test'],check=True)
