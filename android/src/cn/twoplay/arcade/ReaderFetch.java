package cn.twoplay.arcade;

import android.app.Activity;
import android.os.Handler;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SNIHostName;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;

/** Data only for the packaged reader. A new pinned HTTPS connection for every hop.
 * No WebView navigation, redirects by the platform, stored cookies or source-defined headers. */
final class ReaderFetch {
    private static final int LIMIT=2*1024*1024;
    private final ThreadPoolExecutor pool=new ThreadPoolExecutor(3,3,30,TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(12),r->new Thread(r,"ReaderFetch"));
    private final Map<String,Job> jobs=new HashMap<>();
    private final Handler main;
    private Consumer<JSONObject> reply;

    ReaderFetch(Activity activity,Consumer<JSONObject> reply){
        this.reply=reply;
        main=new Handler(android.os.Looper.getMainLooper());
        pool.allowCoreThreadTimeOut(true);
    }

    void request(JSONObject req){
        if(reply==null || req==null)return;
        String id=req.optString("id","");
        if(!id.matches("[a-zA-Z0-9]{1,64}") || jobs.containsKey(id))return;
        if(req.toString().getBytes(StandardCharsets.UTF_8).length>8192 ||
                !(req.opt("url") instanceof String) ||
                (req.has("body") && !(req.opt("body") instanceof String))){
            send(id,null,null,"书源请求无效");return;
        }
        Job job=new Job(id,req.optString("url"),req.has("body")?req.optString("body"):null,
                req.optString("charset",""));
        jobs.put(id,job);
        try{
            job.work=pool.submit(job::load);
            main.postDelayed(job,15000);
        }catch(RejectedExecutionException full){
            jobs.remove(id);
            send(id,null,null,"书源请求过多，请稍后重试");
        }
    }

    void cancel(){
        for(Job job:jobs.values())job.stop();
        jobs.clear();
        pool.purge();
    }

    void destroy(){reply=null;cancel();pool.shutdownNow();}

    private void send(String id,String url,String text,String error){
        if(reply==null)return;
        try{
            JSONObject event=new JSONObject().put("type","fetch").put("id",id);
            if(error==null)event.put("url",url).put("text",text);
            else event.put("error",error);
            reply.accept(event);
        }catch(JSONException impossible){throw new AssertionError(impossible);}
    }

    private final class Job implements Runnable {
        final String id,url,body,charset;
        volatile Socket raw;
        volatile boolean stopped;
        Future<?> work;

        Job(String id,String url,String body,String charset){
            this.id=id;this.url=url;this.body=body;this.charset=charset;
        }

        void stop(){
            main.removeCallbacks(this);
            stopped=true;
            work.cancel(true);
            Socket s=raw;
            if(s!=null)try{s.close();}catch(IOException ignored){}
        }

        // The UI deadline covers queueing, DNS, redirects and trickle responses too.
        @Override public void run(){
            if(jobs.get(id)!=this)return;
            jobs.remove(id);
            stop();
            send(id,null,null,"书源响应超时");
        }

        void finish(String end,String text,String error){
            main.post(()->{
                if(jobs.get(id)!=this)return;
                jobs.remove(id);
                main.removeCallbacks(this);
                send(id,end,text,error);
            });
        }

        void load(){
            try{
                URI current=checked(url);
                String post=body;
                for(int hop=0;hop<=3 && !stopped;hop++){
                    Response result=exchange(current,post);
                    if(result.redirect==null){
                        finish(current.toASCIIString(),decode(result,charset),null);return;
                    }
                    URI next=redirect(current,result.redirect);
                    if(result.status==303 || result.status==301 || result.status==302)post=null;
                    if(post!=null && !current.getHost().equalsIgnoreCase(next.getHost()))throw new IOException();
                    current=next;
                }
                throw new IOException();
            }catch(SocketTimeoutException slow){finish(null,null,"书源响应超时");}
            catch(Exception failed){finish(null,null,"书源暂不可用，请尝试其他书源");}
        }

        Response exchange(URI target,String form)throws IOException{
            String host=target.getHost().toLowerCase(Locale.ROOT);
            InetAddress[] addresses=InetAddress.getAllByName(host);
            if(addresses.length==0)throw new IOException();
            for(InetAddress address:addresses)if(!isPublic(address))throw new IOException();
            // Never resolve the hostname a second time or permit a system HTTP/SOCKS proxy
            // to select the destination. TLS still authenticates the original DNS name.
            try(Socket socket=new Socket(Proxy.NO_PROXY)){
                raw=socket;
                if(stopped)throw new IOException();
                socket.connect(new InetSocketAddress(addresses[0],443),5000);
                socket.setSoTimeout(6500);
                try(SSLSocket tls=(SSLSocket)HttpsURLConnection.getDefaultSSLSocketFactory()
                        .createSocket(socket,host,443,true)){
                    SSLParameters params=tls.getSSLParameters();
                    params.setEndpointIdentificationAlgorithm("HTTPS");
                    params.setServerNames(Collections.singletonList(new SNIHostName(host)));
                    tls.setSSLParameters(params);
                    tls.setSoTimeout(6500);
                    tls.startHandshake();
                    if(!HttpsURLConnection.getDefaultHostnameVerifier().verify(host,tls.getSession()))
                        throw new IOException();
                    sendRequest(tls.getOutputStream(),target,form,charset);
                    return response(new BufferedInputStream(tls.getInputStream()));
                }
            }finally{raw=null;}
        }
    }

    static URI checked(String url)throws IOException{
        int hash=url.indexOf('#');
        URI uri=URI.create(hash<0?url:url.substring(0,hash));
        String host=uri.getHost();
        if(!"https".equalsIgnoreCase(uri.getScheme()) || host==null || host.length()>253 ||
                uri.getRawUserInfo()!=null || (uri.getPort()!=-1 && uri.getPort()!=443) ||
                uri.toASCIIString().length()>8192)throw new IOException();
        host=host.toLowerCase(Locale.ROOT);
        int dot=host.lastIndexOf('.');
        if(dot<=0 || !host.substring(dot+1).matches("[a-z][a-z0-9-]{1,62}") ||
                host.matches(".*\\.(localhost|internal|local|lan|home|arpa|onion|invalid|test)"))
            throw new IOException();
        return URI.create(uri.toASCIIString());
    }

    static URI redirect(URI base,String location)throws IOException{
        URI dest=location.startsWith("?") ? base.resolve(base.getRawPath()+location) : base.resolve(location);
        return checked(dest.toASCIIString());
    }

    static boolean isPublic(InetAddress ip){
        if(ip.isAnyLocalAddress() || ip.isLoopbackAddress() || ip.isLinkLocalAddress() ||
                ip.isSiteLocalAddress() || ip.isMulticastAddress())return false;
        byte[] bytes=ip.getAddress();
        int a=bytes[0]&255,b=bytes[1]&255,c=bytes[2]&255;
        if(bytes.length==4){
            return a>0 && a<224 && a!=10 && a!=127 && !(a==100 && b>=64 && b<=127)
                    && !(a==169 && b==254) && !(a==172 && b>=16 && b<=31)
                    && !(a==192 && (b==168 || b==0 && (c==0 || c==2) || b==88 && c==99))
                    && !(a==198 && (b==18 || b==19 || b==51 && c==100))
                    && !(a==203 && b==0 && c==113);
        }
        // Global unicast only. Exclude transition tunnels, protocol assignments and documentation.
        return bytes.length==16 && (a&0xe0)==0x20 && !(a==0x20 && b==2)
                && !(a==0x20 && b==1 && (c<2 || c==0x0d && (bytes[3]&255)==0xb8))
                && !(a==0x3f && b==0xff && c<16);
    }

    static void sendRequest(OutputStream out,URI target,String form,String hint)throws IOException{
        String path=target.getRawPath();
        if(path.isEmpty())path="/";
        if(target.getRawQuery()!=null)path+="?"+target.getRawQuery();
        String headers=(form==null?"GET ":"POST ")+path+" HTTP/1.1\r\nHost: "+target.getHost()
                +"\r\nUser-Agent: Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36"
                +"\r\nAccept: text/html,application/xhtml+xml,application/json,text/plain,application/xml"
                +"\r\nAccept-Encoding: gzip\r\nConnection: close\r\n";
        byte[] payload=null;
        if(form!=null){
            Charset encoding=charset(hint);
            if(encoding==null)encoding=StandardCharsets.UTF_8;
            payload=form.getBytes(encoding);
            headers+="Content-Type: application/x-www-form-urlencoded; charset="+encoding.name()
                    +"\r\nContent-Length: "+payload.length+"\r\n";
        }
        out.write((headers+"\r\n").getBytes(StandardCharsets.US_ASCII));
        if(payload!=null)out.write(payload);
        out.flush();
    }

    static final class Response {
        int status;
        String redirect,type;
        byte[] data;
    }

    private static String line(InputStream in)throws IOException{
        StringBuilder s=new StringBuilder();
        while(s.length()<8192){
            int c=in.read();
            if(c=='\r' && in.read()=='\n')return s.toString();
            if(c<32 && c!='\t')throw new IOException();
            s.append((char)c);
        }
        throw new IOException();
    }

    private static void read(InputStream in,ByteArrayOutputStream out,int length,byte[] buf)throws IOException{
        if(length< -1 || length>LIMIT-out.size())throw new IOException();
        while(length!=0){
            int got=in.read(buf,0,length<0?buf.length:Math.min(buf.length,length));
            if(got<0){
                if(length<0)return;
                throw new EOFException();
            }
            if(out.size()+got>LIMIT)throw new IOException();
            out.write(buf,0,got);
            if(length>0)length-=got;
        }
    }

    static Response response(InputStream in)throws IOException{
        String status=line(in);
        if(!status.matches("HTTP/1\\.[01] [0-9]{3}( .*)?"))throw new IOException();
        Response r=new Response();
        r.status=Integer.parseInt(status.substring(9,12));
        Map<String,String> headers=new HashMap<>();
        int budget=32768;
        for(String s=line(in);!s.isEmpty();s=line(in)){
            int colon=s.indexOf(':');
            if(colon<=0 || (budget-=s.length()+2)<0)throw new IOException();
            String key=s.substring(0,colon).toLowerCase(Locale.ROOT);
            switch(key){
                case "content-type":case "content-length":case "content-encoding":
                case "location":case "transfer-encoding":
                    if(headers.put(key,s.substring(colon+1).trim())!=null)throw new IOException();
            }
        }
        if(r.status==301 || r.status==302 || r.status==303 || r.status==307 || r.status==308){
            r.redirect=headers.get("location");
            if(r.redirect==null || r.redirect.isEmpty())throw new IOException();
            return r;
        }
        if(r.status!=200)throw new IOException();
        r.type=headers.getOrDefault("content-type","text/plain").toLowerCase(Locale.ROOT);
        String media=r.type.split(";",2)[0].trim();
        if(!media.matches("text/(html|plain|xml|json)|application/(xhtml\\+xml|json|xml)"))throw new IOException();
        String coding=headers.get("transfer-encoding"),length=headers.get("content-length");
        String compression=headers.getOrDefault("content-encoding","identity");
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buf=new byte[16384];
        if(coding!=null){
            if(!"chunked".equalsIgnoreCase(coding) || length!=null)throw new IOException();
            int framing=128*1024;
            while(true){
                String s=line(in);
                if((framing-=s.length()+4)<0)throw new IOException();
                String h=s.split(";",2)[0].trim();
                if(!h.matches("[A-Fa-f0-9]{1,7}"))throw new IOException();
                int size=Integer.parseInt(h,16);
                if(size==0)break;
                read(in,out,size,buf);
                if(!line(in).isEmpty())throw new IOException();
            }
        }else{
            if(length!=null && !length.matches("[0-9]{1,9}"))throw new IOException();
            read(in,out,length==null?-1:Integer.parseInt(length),buf);
        }
        if("gzip".equalsIgnoreCase(compression)){
            try(GZIPInputStream unzip=new GZIPInputStream(new ByteArrayInputStream(out.toByteArray()))){
                out.reset();
                read(unzip,out,-1,buf);
            }
        }else if(!"identity".equalsIgnoreCase(compression))throw new IOException();
        r.data=out.toByteArray();
        return r;
    }

    private static final Pattern CHARSET=Pattern.compile("(?i)charset\\s*=\\s*['\"]?([a-z0-9_-]{2,20})");
    private static Charset charset(String name){
        switch(name.toLowerCase(Locale.ROOT)){
            case "utf-8":case "utf8":return StandardCharsets.UTF_8;
            case "gbk":case "gb2312":case "gb18030":case "cp936":return Charset.forName("GB18030");
            default:return null;
        }
    }

    static String decode(Response response,String hint)throws IOException{
        byte[] data=response.data;
        Matcher m=CHARSET.matcher(response.type);
        Charset cs=m.find()?charset(m.group(1)):null;
        if(cs==null && response.type.startsWith("text/html")){
            m=CHARSET.matcher(new String(data,0,Math.min(data.length,4096),StandardCharsets.ISO_8859_1));
            if(m.find())cs=charset(m.group(1));
        }
        if(cs==null)cs=charset(hint);
        int offset=data.length>=3 && data[0]==(byte)0xef && data[1]==(byte)0xbb && data[2]==(byte)0xbf?3:0;
        if(offset>0)cs=StandardCharsets.UTF_8;
        String text;
        if(cs!=null && !StandardCharsets.UTF_8.equals(cs))text=new String(data,offset,data.length-offset,cs);
        else try{text=StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(data,offset,data.length-offset)).toString();}
        catch(CharacterCodingException other){text=new String(data,Charset.forName("GB18030"));}
        if(text.length()>900000 || text.indexOf(0)>=0)throw new IOException();
        return text;
    }
}
