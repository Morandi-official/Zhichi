package cn.twoplay.arcade;

import android.content.Context;
import android.os.Bundle;
import android.os.SystemClock;
import java.io.*;
import java.net.URL;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.IntConsumer;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/** In-memory, short-lived transport. No raw input, coordinates or media. */
final class CarUpload {
    private static final String[] FIELDS=("span screen cold orient start loader frames fps10 active10 hz10 "+
            "activeMs activeFrames slow frozen drops touches samples queue95 ui95 gpu95 frame95 frameMax touch50 touch95 touchMax failure").split(" ");
    private static final int MAX_AGE=120000;
    private final Context app;
    private final IntConsumer result;
    private final ArrayDeque<Sample> pending=new ArrayDeque<>();
    private final ScheduledThreadPoolExecutor executor=new ScheduledThreadPoolExecutor(1,r->{
        Thread t=new Thread(r,"MusicStats"); t.setPriority(Thread.MIN_PRIORITY); return t;
    });
    private volatile boolean enabled;
    private volatile int epoch;
    private boolean closed,scheduled;
    private volatile HttpsURLConnection active;
    private int confirmed;
    private static final class Sample {
        final long at=SystemClock.elapsedRealtime();
        final JSONObject data;
        Sample(JSONObject data){this.data=data;}
    }
    CarUpload(Context app,IntConsumer result){
        this.app=app.getApplicationContext();this.result=result;
        executor.setRemoveOnCancelPolicy(true);
    }
    boolean enabled(){return enabled;}
    synchronized void allow(boolean on){
        if(closed||enabled==on)return;
        epoch++;enabled=on;
        if(!on){
            pending.clear();scheduled=false;
            executor.getQueue().clear();
            HttpsURLConnection old=active;
            if(old!=null)new Thread(()->{try{old.disconnect();}catch(RuntimeException ignored){}},"MusicCancel").start();
        }
    }
    synchronized void close(){allow(false);closed=true;executor.shutdownNow();}
    synchronized void sample(Bundle window){
        if(!enabled||window==null)return;
        try{
            JSONObject o=new JSONObject();
            for(String k:FIELDS)if(window.containsKey(k))o.put(k,window.getInt(k));
            if(!o.has("span"))return;
            if(pending.size()>=8)pending.removeFirst();
            pending.addLast(new Sample(o));
            if(!scheduled){
                scheduled=true;int g=epoch;
                executor.schedule(()->flush(g,null,0,0),600,TimeUnit.MILLISECONDS);
            }
        }catch(Exception ignored){/* Never interrupt playback for diagnostics. */}
    }
    private boolean live(int g){return enabled&&g==epoch;}
    private void flush(int g,Sample[] queued,int batch,int attempt){
        synchronized(this){
            if(!live(g))return;
            if(queued==null){
                batch=ThreadLocalRandom.current().nextInt(Integer.MAX_VALUE);
                queued=pending.toArray(new Sample[0]);pending.clear();
            }
        }
        int sent=0,code=0;
        try{
            long now=SystemClock.elapsedRealtime();
            JSONArray rows=new JSONArray();
            for(Sample item:queued){
                long age=now-item.at;
                if(age>=0&&age<MAX_AGE)rows.put(item.data.put("age",age));
            }
            sent=rows.length();
            if(sent>0&&live(g)){
                int build=app.getPackageManager().getPackageInfo(app.getPackageName(),0).versionCode;
                JSONObject payload=new JSONObject().put("v",1).put("build",build).put("batch",batch).put("entries",rows);
                code=post(g,payload.toString().getBytes("UTF-8"));
            }
        }catch(Exception ignored){/* bounded retry, no disk queue */}
        synchronized(this){
            if(!live(g))return;
            if(code==200){
                confirmed+=sent;
                result.accept(confirmed);
            }else if(sent>0&&(code==0||code==429||code>=500)&&attempt<3){
                final int id=batch;final Sample[] retry=queued;
                executor.schedule(()->flush(g,retry,id,attempt+1),new int[]{4,12,32}[attempt],TimeUnit.SECONDS);
                return;
            }else result.accept(-1);
            scheduled=!pending.isEmpty();
            if(scheduled)executor.schedule(()->flush(g,null,0,0),600,TimeUnit.MILLISECONDS);
        }
    }
    private int post(int g,byte[] body)throws Exception{
        String device=app.getSharedPreferences("duo_install_v2",0).getString("credential","");
        if(!live(g)||!device.matches("[0-9a-f]{64}")||body.length>8192)return 403;
        HttpsURLConnection c=(HttpsURLConnection)new URL(new URL(LocalSite.SAND_EXIT),"/v1/car-performance").openConnection();
        try{
            active=c;
            if(!live(g))return 403;
            c.setConnectTimeout(4000);c.setReadTimeout(4500);c.setDoOutput(true);
            c.setUseCaches(false);c.setInstanceFollowRedirects(false);c.setRequestMethod("POST");
            c.setRequestProperty("Content-Type","application/json");
            c.setRequestProperty("X-Zhichi-Install",device);
            c.setFixedLengthStreamingMode(body.length);
            try(OutputStream out=c.getOutputStream()){
                if(!live(g))return 403;
                out.write(body);
            }
            int code=c.getResponseCode();
            if(code!=200)return code;
            try(InputStream in=c.getInputStream()){
                ByteArrayOutputStream buf=new ByteArrayOutputStream();
                int n;
                while((n=in.read())!=-1){
                    if(buf.size()>128)return 502;
                    buf.write(n);
                }
                return new JSONObject(buf.toString("UTF-8")).optBoolean("ok")?200:502;
            }
        }finally{active=null;c.disconnect();}
    }
}
