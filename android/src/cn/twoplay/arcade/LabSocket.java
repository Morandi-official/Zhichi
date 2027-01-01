package cn.twoplay.arcade;

import android.net.LocalServerSocket;
import android.net.LocalSocket;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;

/**
 * Test-only USB path for the two synthetic WebRTC peers. Only adbd may open
 * the two named channels. The WebRTC TURN client connects to this process on
 * loopback. There is no configurable upstream address or forwarding target.
 */
final class LabSocket {
    private volatile boolean closed;
    private volatile LocalServerSocket listener;
    private volatile LocalSocket pending,control,relay;
    private volatile ServerSocket ice;
    private volatile Socket rtc;
    private final String name;
    LabSocket(String name){
        if(!name.matches("[a-f0-9]{32}"))throw new IllegalArgumentException();
        this.name="zhichi-lab-"+name;
    }
    private static void close(Closeable socket){
        if(socket!=null)try{socket.close();}catch(IOException ignored){}
    }
    private LocalSocket accept(int role) throws IOException{
        LocalSocket s=listener.accept();
        pending=s;
        if(closed){close(s);throw new IOException();}
        int uid=s.getPeerCredentials().getUid();
        if(uid!=2000&&uid!=0){close(s);throw new IOException();}
        s.setSoTimeout(5500);
        if(s.getInputStream().read()!=role){close(s);throw new IOException();}
        return s;
    }
    void open() throws IOException{
        if(closed)throw new IOException();
        listener=new LocalServerSocket(name);
        if(closed){stop();throw new IOException();}
        LabStats.line("PROBE kind=usbsocket ready=1");
        try{
            control=accept(1);
            relay=accept(2);
            pending=null;
        }finally{close(listener);}
        relay.setSoTimeout(0);
        // The Android WebRTC stack takes an IP endpoint, not a LocalSocket.
        // Accept exactly one local client and remove the listener immediately.
        ice=new ServerSocket(0,1,InetAddress.getByAddress(new byte[]{127,0,0,1}));
        ice.setSoTimeout(12000);
        if(closed){stop();throw new IOException();}
        new Thread(this::serve,"LabIce").start();
    }
    InputStream in() throws IOException{return control.getInputStream();}
    OutputStream out() throws IOException{return control.getOutputStream();}
    int port(){return ice.getLocalPort();}
    private void serve(){
        try{
            Socket client=ice.accept();
            rtc=client;
            close(ice);
            if(closed||!client.getInetAddress().isLoopbackAddress()){close(client);return;}
            LabStats.line("PROBE kind=labice client=1");
            client.setTcpNoDelay(true);
            InputStream a=client.getInputStream(),b=relay.getInputStream();
            OutputStream c=relay.getOutputStream(),d=client.getOutputStream();
            new Thread(()->copy(b,d),"LabIceReceive").start();
            copy(a,c);
        }catch(IOException e){if(!closed)LabStats.line("PROBE kind=labice failed=1");}
        finally{close(ice);}
    }
    private void copy(InputStream source,OutputStream target){
        byte[] packet=new byte[16384];
        boolean seen=false;
        try{
            while(!closed){
                int n=source.read(packet);
                if(n<0)break;
                if(!seen){seen=true;LabStats.line("PROBE kind=labice data=1");}
                target.write(packet,0,n);
            }
        }catch(IOException ignored){}finally{close(rtc);close(relay);}
    }
    void stop(){
        closed=true;
        close(pending);close(control);close(relay);close(rtc);close(ice);close(listener);
    }
}
