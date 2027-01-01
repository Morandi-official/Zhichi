package cn.twoplay.arcade;

import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.json.JSONObject;
import org.webrtc.PeerConnection.IceServer;
import org.webrtc.SessionDescription;

/** Test-only signalling for a separate synthetic peer over USB. Never obtains
 * room data, opens a public endpoint or passes a server-provided URL to ICE. */
final class LabLink {
    private final int port;
    private final HandlerThread bg=new HandlerThread("LabUSB");
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Handler work;
    private final Runnable fail;
    private volatile boolean closed;
    private volatile Socket active;
    private volatile long offsetUs;
    private volatile boolean calibrated;
    private IceServer turn;
    private LabCall client;

    LabLink(int localPort,Runnable onFailure){
        if(localPort<1024||localPort>65535)throw new IllegalArgumentException();
        port=localPort;fail=onFailure;
        bg.start();
        work=new Handler(bg.getLooper());
    }
    IceServer server(){return turn;}
    private JSONObject exchange(String action,String value) throws Exception{
        if(closed)throw new IllegalStateException();
        byte[] data=new JSONObject().put("op",action).put("data",value).toString().getBytes(StandardCharsets.UTF_8);
        if(data.length>49152)throw new IllegalStateException();
        try(Socket s=new Socket()){
            active=s;
            if(closed)throw new IllegalStateException();
            s.setTcpNoDelay(true);
            s.connect(new InetSocketAddress(InetAddress.getByAddress(new byte[]{127,0,0,1}),port),2000);
            s.setSoTimeout(5500);
            DataOutputStream out=new DataOutputStream(s.getOutputStream());
            out.writeInt(data.length);out.write(data);out.flush();
            DataInputStream in=new DataInputStream(s.getInputStream());
            int n=in.readInt();
            if(n<=0||n>49152)throw new IllegalStateException();
            byte[] result=new byte[n];in.readFully(result);
            return new JSONObject(new String(result,StandardCharsets.UTF_8));
        }finally{active=null;}
    }
    private void problem(){main.post(()->{if(!closed)fail.run();});}
    private void sync() throws Exception{
        long[] offsets=new long[14],rtt=new long[14];
        for(int i=0;i<rtt.length;i++){
            long begin=System.nanoTime()/1000;
            long at=exchange("clock","").getLong("us");
            long end=System.nanoTime()/1000;
            int p=i;
            while(p>0&&rtt[p-1]>end-begin){
                rtt[p]=rtt[p-1];offsets[p]=offsets[p-1];p--;
            }
            rtt[p]=end-begin;offsets[p]=at-(end+begin)/2;
        }
        Arrays.sort(offsets,0,5);
        long drift=calibrated?offsets[2]-offsetUs:0;
        offsetUs=offsets[2];calibrated=true;
        LabStats.line("SYNC rttus="+rtt[0]+" widthus="+(offsets[4]-offsets[0])+" changeus="+drift);
    }
    private final Runnable refresh=new Runnable(){
        @Override public void run(){
            if(closed)return;
            try{sync();work.postDelayed(this,20000);}
            catch(Exception e){problem();}
        }
    };
    void open(LabCall call,boolean offer){
        client=call;
        work.post(()->{
            try{
                JSONObject settings=exchange("setup","");
                int p=settings.getInt("port");
                if(p<1024||p>65535)throw new IllegalStateException();
                String user=settings.getString("name"),proof=settings.getString("proof");
                if(!user.matches("[0-9a-f]{16}")||!proof.matches("[0-9a-f]{40}"))throw new IllegalStateException();
                turn=IceServer.builder("turn:127.0.0.1:"+p+"?transport=tcp")
                    .setUsername(user).setPassword(proof).createIceServer();
                sync();
                work.postDelayed(refresh,20000);
                main.post(()->{
                    if(closed)return;
                    try{call.start(offer);}
                    catch(RuntimeException e){problem();return;}
                    if(!offer)receive(true,0);
                });
            }catch(Exception e){problem();}
        });
    }
    private void receive(boolean offer,int attempt){
        work.postDelayed(()->{
            if(closed)return;
            try{
                JSONObject answer=exchange(offer?"getOffer":"getAnswer","");
                String sdp=answer.optString("sdp","");
                if(sdp.isEmpty()&&attempt<90){receive(offer,attempt+1);return;}
                if(!video(sdp))throw new IllegalStateException();
                SessionDescription desc=new SessionDescription(
                    offer?SessionDescription.Type.OFFER:SessionDescription.Type.ANSWER,sdp);
                main.post(()->{if(!closed)client.accept(desc);});
            }catch(Exception e){problem();}
        },attempt==0?0:100);
    }
    private static boolean video(String sdp){
        if(!sdp.startsWith("v=0")||!sdp.contains("\nm=video ")||sdp.contains("\nm=audio ")||
            sdp.contains("\nm=application ")||!sdp.contains(" typ relay"))return false;
        for(String row:sdp.split("\r?\n")){
            if(row.startsWith("a=candidate:")&&!row.contains(" typ relay"))return false;
        }
        return true;
    }
    void send(SessionDescription desc){
        work.post(()->{
            try{
                if(closed)return;
                if(!video(desc.description))throw new IllegalStateException();
                boolean offer=desc.type==SessionDescription.Type.OFFER;
                if(!exchange(offer?"offer":"answer",desc.description).getBoolean("ok"))
                    throw new IllegalStateException();
                if(offer)receive(false,0);
            }catch(Exception e){problem();}
        });
    }
    void window(int seconds){
        long at=System.nanoTime()/1000+offsetUs;
        work.post(()->{
            try{
                if(!closed)exchange("window",at+","+seconds);
            }catch(Exception e){problem();}
        });
    }
    int millis(long now){
        return (int)((now/1000+offsetUs)/1000)&65535;
    }
    static int check(int stamp){
        return (10^stamp^(stamp>>4)^(stamp>>8)^(stamp>>12))&15;
    }
    void stop(){
        closed=true;
        work.removeCallbacksAndMessages(null);
        Socket s=active;
        if(s!=null)try{s.close();}catch(Exception ignored){}
        bg.quitSafely();
    }
}
