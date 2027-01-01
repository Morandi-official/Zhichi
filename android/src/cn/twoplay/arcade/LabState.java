package cn.twoplay.arcade;

import android.app.Activity;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;

/** Quantized counters only. No addresses, network names, audio device
 * identities, raw levels, track content, or interaction with other apps. */
final class LabState {
    private final Activity owner;
    private final LabStats stats;
    private String previous="";
    private CallAudioRoute route;
    private int music,voice,control;
    LabState(Activity activity,LabStats clock){owner=activity;stats=clock;}
    private static int flag(boolean b){return b?1:0;}
    void network(){
        String line="present=0";
        try{
            ConnectivityManager manager=owner.getSystemService(ConnectivityManager.class);
            Network net=manager==null?null:manager.getActiveNetwork();
            NetworkCapabilities link=net==null?null:manager.getNetworkCapabilities(net);
            if(link!=null){
                int kbps=link.getLinkUpstreamBandwidthKbps();
                int category=kbps<=0?0:kbps<3000?1:kbps<5100?2:kbps<6000?3:kbps<7200?4:kbps<9600?5:6;
                line="present=1 v="+flag(link.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))+
                    " free="+flag(link.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED))+
                    " wifi="+flag(link.hasTransport(NetworkCapabilities.TRANSPORT_WIFI))+
                    " wire="+flag(link.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))+
                    " cell="+flag(link.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR))+
                    " tunnel="+flag(link.hasTransport(NetworkCapabilities.TRANSPORT_VPN))+
                    " up="+category;
            }
        }catch(RuntimeException ex){line="present=0 unavailable=1";}
        if(!previous.equals(line)){
            previous=line;
            LabStats.line("PROBE kind=link t="+(stats.timed?stats.time():0)+" "+line);
        }
    }
    private static int category(AudioDeviceInfo device){
        if(device==null)return 0;
        switch(device.getType()){
            case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER:return 1;
            case AudioDeviceInfo.TYPE_BUILTIN_EARPIECE:return 2;
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
            case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
            case AudioDeviceInfo.TYPE_USB_HEADSET:return 3;
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:return 4;
            case AudioDeviceInfo.TYPE_BLE_HEADSET:return 5;
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:return 6;
            default:return 7;
        }
    }
    void audio(int phase){
        try{
            AudioManager a=owner.getSystemService(AudioManager.class);
            if(a==null||Build.VERSION.SDK_INT<31)return;
            if(phase==0){
                music=a.getStreamVolume(AudioManager.STREAM_MUSIC);
                voice=a.getStreamVolume(AudioManager.STREAM_VOICE_CALL);
                control=owner.getVolumeControlStream();
            }
            boolean external=false;
            for(AudioDeviceInfo d:a.getDevices(AudioManager.GET_DEVICES_OUTPUTS)){
                int kind=category(d);
                if(kind>=4&&kind<=6)external=true;
            }
            LabStats.line("PROBE kind=audio phase="+phase+" t="+(stats.timed?stats.time():0)+
                " mode="+a.getMode()+" endpoint="+category(a.getCommunicationDevice())+" bt="+flag(external)+
                " callKeys="+flag(owner.getVolumeControlStream()==AudioManager.STREAM_VOICE_CALL)+
                " controlOriginal="+flag(owner.getVolumeControlStream()==control)+
                " musicSame="+flag(music==a.getStreamVolume(AudioManager.STREAM_MUSIC))+
                " voiceSame="+flag(voice==a.getStreamVolume(AudioManager.STREAM_VOICE_CALL)));
        }catch(RuntimeException ignored){LabStats.line("PROBE kind=audio unavailable=1");}
    }
    boolean start(){
        AudioManager a=owner.getSystemService(AudioManager.class);
        if(a==null||a.getMode()!=AudioManager.MODE_NORMAL||a.isMusicActive())return false;
        audio(0);
        route=CallAudioRoute.start(owner);
        return route!=null;
    }
    void stop(){
        if(route!=null){route.close();route=null;audio(2);}
    }
}
