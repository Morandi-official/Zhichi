package cn.twoplay.arcade;

import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import org.json.JSONArray;

/** Private on-device driver for the packaged racing code. No Android JS bridge
 * and no requests, profiles or persistence. Coordinates stay inside this view. */
final class LabDrive {
    private static final String[] FIELDS=("error cars track length time gates starMs moving taps turn slide up painted "+
        "result places overflow recap scoredGates scoredStars draws steps span p50us p95us p99us maxus gt200 gt400 "+
        "tap50us tap95us tapMaxus dispatchMaxus width height distance").split(" ");
    private final WebView web;
    private final Runnable fail;
    private final Handler main=new Handler(Looper.getMainLooper());
    private boolean closed,loaded;
    LabDrive(WebView target,int seat,int track,Runnable onError){
        web=target;fail=onError;
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setBlockNetworkLoads(true);
        web.getSettings().setDomStorageEnabled(false);
        web.getSettings().setJavaScriptEnabled(true);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
            @Override public void onPageFinished(WebView v,String url){
                if(loaded||closed)return;
                loaded=true;
                try{
                    v.evaluateJavascript(asset("drive.js")+"\n;+(typeof window.driveReport==='function')",s->{
                        if(!closed&&!"1".equals(s))fail.run();
                    });
                }catch(Exception ex){fail.run();}
            }
        });
        try{
            String html="<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"+
                "<meta http-equiv='Content-Security-Policy' content=\"default-src 'none';style-src 'unsafe-inline'\">"+
                "<style>"+asset("drive.css")+"</style><body><canvas id='board' width='1280' height='720' data-seat='"+
                seat+"' data-track='"+track+"'></canvas><div id='finish'></div>";
            web.loadDataWithBaseURL(null,html,"text/html","UTF-8",null);
        }catch(Exception ex){main.post(fail);}
    }
    private String asset(String name) throws Exception{
        try(InputStream in=web.getContext().getAssets().open(".lab-media/"+name)){
            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
            byte[] buf=new byte[8192];
            for(int n;(n=in.read(buf))>=0;){
                if(bytes.size()+n>384*1024)throw new IllegalArgumentException();
                bytes.write(buf,0,n);
            }
            return bytes.toString("UTF-8");
        }
    }
    private void pointer(long down,int action,int x,int y){
        if(closed||!web.isAttachedToWindow()||!web.hasWindowFocus())return;
        MotionEvent m=MotionEvent.obtain(down,SystemClock.uptimeMillis(),action,
                web.getWidth()*x/1280f,web.getHeight()*y/720f,0);
        m.setSource(InputDevice.SOURCE_TOUCHSCREEN);
        try{web.dispatchTouchEvent(m);}finally{m.recycle();}
    }
    private void press(int position,int delay){
        main.postDelayed(()->{
            long down=SystemClock.uptimeMillis();
            pointer(down,MotionEvent.ACTION_DOWN,position,603);
            main.postDelayed(()->pointer(down,MotionEvent.ACTION_UP,position,603),95);
        },delay);
    }
    void start(){
        web.evaluateJavascript("window.beginDrive?.()||0",s->{if(!closed&&!"1".equals(s))fail.run();});
        for(int i=0;i<9;i++)press(new int[]{101,290,957}[i%3],3000+900*i);
    }
    void poll(long elapsed,boolean end){
        if(closed)return;
        web.evaluateJavascript("window.driveReport?.("+end+")",s->{
            if(closed)return;
            try{
                JSONArray a=new JSONArray(s);
                if(a.length()!=FIELDS.length)throw new IllegalStateException();
                StringBuilder row=new StringBuilder("PROBE kind=drive t="+elapsed+" end="+(end?1:0));
                for(int i=0;i<FIELDS.length;i++)row.append(" ").append(FIELDS[i]).append("=").append(a.getLong(i));
                LabStats.line(row.toString());
                if(a.getInt(0)!=0)fail.run();
            }catch(Exception invalid){fail.run();}
        });
    }
    void close(){
        closed=true;
        main.removeCallbacksAndMessages(null);
    }
}
