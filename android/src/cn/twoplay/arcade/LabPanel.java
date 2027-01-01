package cn.twoplay.arcade;

import android.os.SystemClock;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.JSONArray;

/** The packaged browse sender and decoder, with an in-page synthetic link.
 * No real pages, accounts, JS interfaces, device input or network access.
 * The only offered buffers come from the test Picture in LabBrowse. */
final class LabPanel {
    private final MediaFrames pending=new MediaFrames();
    private final WebView web;
    private final Runnable error;
    private final LabStats stats;
    private long ticket;
    private int pendingJS,maxPending,missed;
    private boolean ready,closed,key,loading,embedded;
    private static final String PAGE=android.net.Uri.parse(LocalSite.START).buildUpon().path("/.lab-media/view.html").build().toString();
    private static final String HTML="<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"+
        "<meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'\">"+
        "<body style='margin:0;background:#142330'><canvas style='width:100vw;height:100vh;object-fit:contain'></canvas>";
    private int fps=60,cut;
    private boolean binary=true;
    private static final String[] lanes={"packet","arrival","decoded","drawn","raf","delivery","toDecode","toDraw","toRaf","jsIn","decodeIn","jsWait","toQueue","paintUs"};
    private static final String RUN=
        "(()=>{\n"+
        "'use strict';\n"+
        "const stage=document.querySelector(\"canvas\"),now=()=>performance.now();\n"+
        "let started=0,index=0,bytes=0,bad=0,keys=0,binary=0,extra=0,active=true;\n"+
        "let fps=60,cut=0,request=0,raw=1,pending=0,wire=0,next=0;\n"+
        "const times={packet:[],arrival:[],decoded:[],drawn:[],raf:[],delivery:[],toDecode:[],toDraw:[],toRaf:[],jsIn:[],decodeIn:[],jsWait:[],toQueue:[],paintUs:[]};\n"+
        "const ids=new Map();\n"+
        "function tick(k,t=now()){if(started)times[k].push(t)}\n"+
        "function latency(k,n){const since=ids.get(n),t=now();if(started&&since>=started&&t>=since&&t-since<30000)times[k].push(t-since)}\n"+
        "const base={active:true,detail:true,mode:\"browse\",bytes:new Uint8Array(16),\n"+
        " phone:{ready:true,urgent:false,congested:false},hint:{hidden:true},spinner:{hidden:true},\n"+
        " refreshHost(){},waitNote(){},clearJpeg(){},call(){}};\n"+
        "const local={...base,host:true,\n"+
        " call(k,s){\n"+
        "  if(k===\"keyFrame\"){request=1;keys++}\n"+
        "  if(k===\"stream\")fps=+s;\n"+
        "  if(k===\"bandwidth\")cut=+s;\n"+
        "  if(k===\"binary\")raw=+s\n"+
        " },\n"+
        " perfCapture(rate,age,bin){if(started&&bin)binary++},\n"+
        " pipe:{readyState:1,get bufferedAmount(){return pending},send(frame){\n"+
        "  if(!active)return;\n"+
        "  const n=new DataView(frame.buffer).getUint32(21),size=frame.length;\n"+
        "  const at=now();ids.set(n,host.sent.get(n));\n"+
        "  if(ids.size>180)ids.delete(ids.keys().next().value);\n"+
        "  tick(\"packet\",at);if(started)bytes+=size;\n"+
        "  pending+=size;\n"+
        "  // One simulated 24 Mbps path shares its own send clock. No sockets.\n"+
        "  wire=Math.max(at,wire)+size*8/24000;\n"+
        "  const due=wire-at;\n"+
        "  setTimeout(()=>pending-=size,due);\n"+
        "  setTimeout(()=>{if(!active)return;tick(\"arrival\");latency(\"delivery\",n);guest.decode(frame.buffer)},due+18)\n"+
        " }}};\n"+
        "const other={...base,host:false,canvas:stage,\n"+
        " data(kind,d){setTimeout(()=>{if(!active)return;host.accept({kind,...d});if(host.epoch!==guest.epoch)guest.generation(host.epoch)},18)},\n"+
        " countScreen(w,h,size,local,n){\n"+
        "  if(n<=index)extra++;\n"+
        "  index=n;tick(\"drawn\");latency(\"toDraw\",n);\n"+
        "  if(!next)next=requestAnimationFrame(()=>{next=0;tick(\"raf\");latency(\"toRaf\",index)})\n"+
        " }};\n"+
        "const host=new BrowseVideo(local,60),guest=new BrowseVideo(other,60);\n"+
        "if(!guest.capable)return -1;\n"+
        "const decode=VideoDecoder.prototype.decode,draw=guest.paint;\n"+
        "VideoDecoder.prototype.decode=function(chunk){tick('decodeIn');latency('toQueue',Math.round(chunk.timestamp/10000));return decode.call(this,chunk)};\n"+
        "guest.paint=function(){const t=now();try{return draw.call(this)}finally{if(started)times.paintUs.push(now()-t)}};\n"+
        "const output=guest.output;\n"+
        "guest.output=function(frame){\n"+
        " tick(\"decoded\");latency(\"toDecode\",Math.round(frame.timestamp/10000));return output.call(this,frame)\n"+
        "};\n"+
        "const pulse=setInterval(()=>{const t=now();host.pulse(t);guest.pulse(t)},180);\n"+
        "window.advance=(data,key,w,h,hz,age,stamp,bin)=>{\n"+
        " if(!active)return [];\n"+
        " tick('jsIn');if(started){let dt=Date.now()-stamp;if(dt>=0&&dt<=5000)times.jsWait.push(dt)}\n"+
        " try{if(host.epoch)host.ingest([data,key,w,h,hz,age,stamp],bin===1)}catch{bad++}\n"+
        " const out=[request,fps,cut,raw];request=0;return out\n"+
        "};\n"+
        "window.enter=()=>{started=now();bytes=bad=binary=keys=extra=0;return true};\n"+
        "window.report=()=>{\n"+
        " active=false;\n"+
        " const duration=now()-started;\n"+
        " clearInterval(pulse);if(next)cancelAnimationFrame(next);\n"+
        " const rows=[[Math.round(duration),bytes,bad,keys,binary,extra,host.failed?1:0,guest.failed?1:0,guest.hardware?1:0,stage.width,stage.height,fps]];\n"+
        " for(const [k,v] of Object.entries(times)){\n"+
        "  const a=([\"packet\",\"arrival\",\"decoded\",\"drawn\",\"raf\",\"jsIn\",\"decodeIn\"].includes(k)?v.slice(1).map((t,i)=>t-v[i]):v).sort((x,y)=>x-y);\n"+
        "  const q=p=>Math.round((a[Math.ceil(p*a.length)-1]||0)*1000);\n"+
        "  rows.push([v.length,a.length,Math.round(a.reduce((x,y)=>x+y,0)*1000/Math.max(1,a.length)),q(.5),q(.95),q(.99),q(1),a.filter(x=>x>200).length,a.filter(x=>x>400).length])\n"+
        " }\n"+
        " host.close();guest.close();return rows\n"+
        "};\n"+
        "return 1\n"+
        "})()\n";

    LabPanel(WebView view,LabStats metrics,Runnable fail){
        web=view;error=fail;stats=metrics;
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setBlockNetworkLoads(true);
        web.getSettings().setDomStorageEnabled(false);
        web.getSettings().setJavaScriptEnabled(true);
        web.setWebChromeClient(new android.webkit.WebChromeClient(){
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage message){
                if(!closed&&message.messageLevel()==android.webkit.ConsoleMessage.MessageLevel.ERROR)
                    LabStats.line("PROBE kind=panelscript line="+Math.max(0,Math.min(9999,message.lineNumber())));
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                String url=r.getUrl().toString();
                if(r.isForMainFrame()&&PAGE.equals(url)&&"GET".equals(r.getMethod()))
                    return new WebResourceResponse("text/html","UTF-8",200,"OK",
                        Collections.singletonMap("Cache-Control","no-store"),
                        new ByteArrayInputStream(HTML.getBytes(StandardCharsets.UTF_8)));
                byte[] data=null;
                if(!r.isForMainFrame()&&"GET".equals(r.getMethod())&&url.startsWith(MediaFrames.PREFIX)){
                    String k=url.substring(MediaFrames.PREFIX.length());
                    if(k.matches("[a-f0-9]{32}"))data=pending.take(k,SystemClock.elapsedRealtime());
                }
                return new WebResourceResponse("application/octet-stream",null,data==null?410:200,
                    data==null?"Gone":"OK",Collections.singletonMap("Cache-Control","no-store"),
                    new ByteArrayInputStream(data==null?new byte[0]:data));
            }
            @Override public void onReceivedError(WebView v,WebResourceRequest r,android.webkit.WebResourceError e){
                if(!closed&&!embedded&&r.isForMainFrame()&&PAGE.equals(r.getUrl().toString())){
                    embedded=true;
                    LabStats.line("PROBE kind=panelnav embedded=1");
                    v.loadDataWithBaseURL(PAGE,HTML,"text/html","UTF-8",null);
                }
            }
            @Override public void onPageFinished(WebView v,String url){
                if(ready||closed||loading||!PAGE.equals(url))return;
                loading=true;
                web.evaluateJavascript("[+isSecureContext,+(location.hostname==='appassets.androidplatform.net'),"+
                    "+!!document.querySelector('canvas'),+!!globalThis.VideoDecoder,+!!globalThis.EncodedVideoChunk,"+
                    "+!!globalThis.fetch,+!!globalThis.requestAnimationFrame]",answer->{
                    if(closed)return;
                    try{
                        JSONArray f=new JSONArray(answer);
                        LabStats.line("PROBE kind=panelenv secure="+f.getInt(0)+" origin="+f.getInt(1)+
                            " canvas="+f.getInt(2)+" decoder="+f.getInt(3)+" chunk="+f.getInt(4)+
                            " fetch="+f.getInt(5)+" raf="+f.getInt(6));
                    }catch(Exception ignored){LabStats.line("PROBE kind=panelenv invalid=1");}
                });
                try(InputStream in=web.getContext().getAssets().open(".lab-media/browse-video.js")){
                    ByteArrayOutputStream source=new ByteArrayOutputStream();
                    byte[] block=new byte[4096];int n;
                    while((n=in.read(block))>=0){
                        source.write(block,0,n);
                        if(source.size()>128*1024)throw new IllegalStateException();
                    }
                    String code=new String(source.toByteArray(),StandardCharsets.UTF_8)
                        .replace("export class ","class ");
                    web.evaluateJavascript("(()=>{try{"+code+"\nreturn "+RUN+
                        "}catch(e){return e instanceof ReferenceError?-2:e instanceof TypeError?-3:-4}})()",result->{
                        if(closed)return;
                        ready="1".equals(result);
                        int codeResult=result!=null&&result.matches("-?[0-9]")?Integer.parseInt(result):-5;
                        LabStats.line("PROBE kind=panelready ready="+(ready?1:0)+" result="+codeResult);
                        if(!ready)error.run();
                    });
                }catch(Exception e){
                    LabStats.line("PROBE kind=panelasset unavailable=1");
                    if(!closed)error.run();
                }
            }
        });
        web.loadUrl(PAGE);
    }
    boolean key(){boolean result=key;key=false;return result;}
    int target(){return Math.max(24,Math.min(60,fps));}
    int cut(){return cut;}
    boolean binary(){return binary;}
    void send(String text,byte[] raw,boolean idr,int w,int h,int rate,int age){
        if(closed||!ready)return;
        boolean bin=raw!=null;
        String data=bin?pending.offer("synthetic",raw,SystemClock.elapsedRealtime()):text;
        if(data==null){missed++;return;}
        // Both constructors produce restricted alphabets. Never interpolate a
        // page-provided string or actual camera data into this expression.
        String call="advance("+org.json.JSONObject.quote(data)+","+(idr?1:0)+","+w+","+h+","+rate+","+age+","+
                System.currentTimeMillis()+","+(bin?1:0)+")";
        long id=++ticket,clock=System.nanoTime();
        stats.bridgeIn.tick(clock);
        if(stats.timed)stats.bridge.enter(id,clock);
        maxPending=Math.max(maxPending,++pendingJS);
        web.evaluateJavascript(call,r->{
            if(closed)return;
            pendingJS--;
            long returned=System.nanoTime();
            stats.bridgeOut.tick(returned);
            if(stats.timed)stats.bridge.leave(id,returned);
            try{
                JSONArray a=new JSONArray(r);
                if(a.length()!=4)return;
                key|=a.getInt(0)==1;
                fps=a.getInt(1);cut=Math.max(0,Math.min(3,a.getInt(2)));
                binary=a.getInt(3)==1;
            }catch(Exception e){if(!closed)error.run();}
        });
    }
    void begin(){
        if(!ready){error.run();return;}
        web.evaluateJavascript("enter()",null);
    }
    void finish(){
        if(closed||!ready)return;
        LabStats.line("PROBE kind=panelqueue pendingMax="+maxPending+" lost="+missed);
        web.evaluateJavascript("report()",answer->{
            if(closed)return;
            try{
                JSONArray all=new JSONArray(answer),p=all.getJSONArray(0);
                LabStats.line("PROBE kind=page ms="+p.getLong(0)+" bytes="+p.getLong(1)+" bad="+p.getLong(2)+
                    " keys="+p.getLong(3)+" binary="+p.getLong(4)+" duplicate="+p.getLong(5)+
                    " txFailed="+p.getLong(6)+" rxFailed="+p.getLong(7)+" preferHw="+p.getLong(8)+
                    " w="+p.getLong(9)+" h="+p.getLong(10)+" target="+p.getLong(11));
                for(int i=0;i<lanes.length;i++){
                    JSONArray row=all.getJSONArray(i+1);
                    LabStats.line("PROBE kind=webstage stage="+lanes[i]+" n="+row.getLong(0)+
                        " samples="+row.getLong(1)+" meanus="+row.getLong(2)+" p50us="+row.getLong(3)+
                        " p95us="+row.getLong(4)+" p99us="+row.getLong(5)+" maxus="+row.getLong(6)+
                        " gt200="+row.getLong(7)+" gt400="+row.getLong(8));
                }
            }catch(Exception e){if(!closed)error.run();}
        });
    }
    void close(){closed=true;pending.clear();}
}
