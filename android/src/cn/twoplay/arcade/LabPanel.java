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
    private static final String[] lanes={"packet","arrival","decoded","drawn","raf","delivery","toDecode","toDraw","toRaf","jsIn","decodeIn","jsWait","toQueue","paintUs","sink"};
    private static final String RUN=
        "(()=>{\n"+
        "'use strict';\n"+
        "const stage=document.querySelector(\"canvas\"),now=()=>performance.now();\n"+
        "let started=0,index=0,bytes=0,bad=0,keys=0,binary=0,extra=0,active=true;\n"+
        "const lane='__K80WIRE__';\n"+
        "let blackout=0,peakBytes=0,recovered=-1,delivery=0;\n"+
        "let fps=60,cut=0,request=0,raw=1,pending=0,wire=0,next=0;\n"+
        "const times={packet:[],arrival:[],decoded:[],drawn:[],raf:[],delivery:[],toDecode:[],toDraw:[],toRaf:[],jsIn:[],decodeIn:[],jsWait:[],toQueue:[],paintUs:[],sink:[]};\n"+
        "const ids=new Map(),cold={},init=now();\n"+
        "function tick(k,t=now()){if(started)times[k].push(t);else{const c=cold[k]??=[t-init,t,0,0,0,0];const gap=t-c[1];c[1]=t;c[2]++;c[3]=Math.max(c[3],gap);if(gap>200)c[4]++;if(gap>400)c[5]++}}\n"+
        "function latency(k,n){const since=ids.get(n),t=now();if(started&&since>=started&&t>=since&&t-since<30000)times[k].push(t-since)}\n"+
        "const base={active:true,detail:true,mode:\"browse\",bytes:new Uint8Array(16),\n"+
        " phone:{ready:__K80CALL__,urgent:false,congested:false},hint:{hidden:true},spinner:{hidden:true},\n"+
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
        "  const ageMs=started?at-started:-1;\n"+
        "  const weak=lane==='weak'||lane==='dip'&&ageMs>=17000&&ageMs<22000;\n"+
        "  if(lane==='resume'&&ageMs>=9000&&ageMs<14000||lane==='dip'&&ageMs>=8000&&ageMs<9250){\n"+
        "    if(started)blackout++;return\n"+
        "  }\n"+
        "  const kbps=weak?2200:24000;\n"+
        "  pending+=size;\n"+
        "  if(started)peakBytes=Math.max(peakBytes,pending);\n"+
        "  wire=Math.max(at,wire)+size*8/kbps;\n"+
        "  const jitter=lane==='dip'&&ageMs>=0?Math.round(10+10*Math.sin(n*.17)+((n%71===0)?25:0)):0;\n"+
        "  delivery=Math.max(delivery,wire+18+jitter);\n"+
        "  setTimeout(()=>pending-=size,wire-at);\n"+
        "  setTimeout(()=>{if(!active)return;tick(\"arrival\");latency(\"delivery\",n);guest.decode(frame.buffer)},delivery-at)\n"+
        " }}};\n"+
        "const other={...base,host:false,canvas:stage,\n"+
        " data(kind,d){setTimeout(()=>{if(!active)return;host.accept({kind,...d});if(host.epoch!==guest.epoch)guest.generation(host.epoch)},18)},\n"+
        " countScreen(w,h,size,local,n){\n"+
        "  if(started&&blackout&&recovered<0){\n"+
        "   const after=now()-started-(lane==='dip'?9250:14000);\n"+
        "   if(after>=0&&ids.get(n)>=started+(lane==='dip'?9250:14000))recovered=Math.round(after*1000)\n"+
        "  }\n"+
        "  if(n<=index)extra++;\n"+
        "  index=n;tick(\"drawn\");latency(\"toDraw\",n);\n"+
        "  if(!next)next=requestAnimationFrame(()=>{next=0;tick(\"raf\");latency(\"toRaf\",index)})\n"+
        " }};\n"+
        "const host=new BrowseVideo(local,60),guest=new BrowseVideo(other,60);\n"+
        "if(!guest.capable)return -1;\n"+
        "const decode=VideoDecoder.prototype.decode,draw=guest.paint;\n"+
        "VideoDecoder.prototype.decode=function(chunk){tick('decodeIn');latency('toQueue',Math.round(chunk.timestamp/10000));return decode.call(this,chunk)};\n"+
        "guest.paint=function(){const t=now();try{return draw.call(this)}finally{if(started)times.paintUs.push(now()-t)}};\n"+
        "// Deployment uses BrowseVideo unmodified. Variants are selected only by\n"+
        "// the private instrumentation to isolate the copy and scheduling costs.\n"+
        "const benchmark=__K80TRIAL__;\n"+
        "if(benchmark===1)guest.context=stage.getContext('2d',{alpha:false,desynchronized:false});\n"+
        "if(benchmark===2||benchmark===3){\n"+
        " guest.output=function(f){\n"+
        "  if(!this.enabled||!this.epoch){f.close();return}\n"+
        "  if(this.pending){this.pending.close();this.skipped++}\n"+
        "  this.pending=f;\n"+
        "  const t=now(),p=1000/this.hz;\n"+
        "  if(benchmark===2&&this.drawReady&&t-(this.drawStarted??this.lastShown)>=.4*p&&t-this.lastShown>=.12*p){\n"+
        "   if(this.frameId)cancelAnimationFrame(this.frameId);\n"+
        "   this.paint()\n"+
        "  }else if(!this.frameId)this.frameId=requestAnimationFrame(()=>this.paint())\n"+
        " }\n"+
        "}\n"+
        "if(benchmark===4||benchmark===13){\n"+
        " const gl=stage.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,desynchronized:true,preserveDrawingBuffer:false});\n"+
        " if(!gl)return -6;\n"+
        " const program=gl.createProgram();\n"+
        " function shader(kind,src){\n"+
        "   const s=gl.createShader(kind);\n"+
        "   gl.shaderSource(s,src);gl.compileShader(s);\n"+
        "   if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error();\n"+
        "   gl.attachShader(program,s)\n"+
        " }\n"+
        " shader(gl.VERTEX_SHADER,'#version 300 es\\nout vec2 uv;void main(){vec2 a=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=vec2(a.x,1.-a.y);gl_Position=vec4(a*2.-1.,0,1);}');\n"+
        " shader(gl.FRAGMENT_SHADER,'#version 300 es\\nprecision highp float;uniform sampler2D src;in vec2 uv;out vec4 pixel;void main(){pixel=texture(src,uv);}');\n"+
        " gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return -7;\n"+
        " gl.useProgram(program);\n"+
        " const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);\n"+
        " for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);\n"+
        " for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);\n"+
        " let first=true;\n"+
        " guest.context={drawImage(f,x,y,w,h){\n"+
        "  if(gl.isContextLost())throw Error();\n"+
        "  gl.viewport(0,0,w,h);\n"+
        "  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,f);\n"+
        "  gl.drawArrays(gl.TRIANGLES,0,3);\n"+
        "  if(first){first=false;if(gl.getError()!==gl.NO_ERROR)throw Error()}\n"+
        " }};\n"+
        "}\n"+
        "if(benchmark===5){\n"+
        " // A one-frame latest-only output. Keep the normal fast lane and use\n"+
        " // a timer to give an early frame the remainder of its drawing period.\n"+
        " let task=0;\n"+
        " const clear=()=>{if(task){clearTimeout(task);task=0}};\n"+
        " const drop=guest.discardPending;\n"+
        " guest.discardPending=function(){clear();return drop.call(this)};\n"+
        " const paint=guest.paint;\n"+
        " guest.paint=function(){clear();return paint.call(this)};\n"+
        " const put=guest.output;\n"+
        " guest.output=function(f){\n"+
        "  put.call(this,f);\n"+
        "  if(task||!this.pending||!this.frameId||!this.drawReady)return;\n"+
        "  const p=1000/this.hz,delay=Math.max(this.drawStarted+.64*p,this.lastShown+.22*p)-now();\n"+
        "  if(delay>=0&&delay<p)task=setTimeout(()=>{\n"+
        "   task=0;\n"+
        "   if(this.pending&&this.frameId){cancelAnimationFrame(this.frameId);this.paint()}\n"+
        "  },Math.ceil(delay))\n"+
        " };\n"+
        "}\n"+
        "let disposeVideo=()=>{},backpressure=0;\n"+
        "if(benchmark===11||benchmark===14){\n"+
        " if(!stage.transferControlToOffscreen)return -8;\n"+
        " other.canvas=stage.transferControlToOffscreen()\n"+
        "}\n"+
        "if(benchmark===12){\n"+
        " // A synthetic-only video sink. Count compositor callbacks separately\n"+
        " // from write acceptance and rAF. Never open the camera or microphone here.\n"+
        " if(typeof MediaStreamTrackGenerator!=='function')return -9;\n"+
        " const v=document.createElement('video');\n"+
        " if(typeof v.requestVideoFrameCallback!=='function')return -10;\n"+
        " const track=new MediaStreamTrackGenerator({kind:'video'}),writer=track.writable.getWriter();\n"+
        " v.muted=true;v.playsInline=true;v.autoplay=true;v.style.cssText=stage.style.cssText;\n"+
        " stage.after(v);stage.style.display='none';v.srcObject=new MediaStream([track]);\n"+
        " v.play().catch(()=>{if(active)bad++});\n"+
        " const count=()=>{if(active){tick('sink');v.requestVideoFrameCallback(count)}};\n"+
        " v.requestVideoFrameCallback(count);\n"+
        " guest.context={drawImage(f){\n"+
        "   const copy=new VideoFrame(f,{timestamp:Math.round(now()*1000)});\n"+
        "   try{writer.write(copy).then(()=>copy.close(),()=>{copy.close();if(active)bad++})}\n"+
        "   catch(e){copy.close();throw e}\n"+
        " }};\n"+
        " disposeVideo=()=>{v.pause();v.srcObject=null;track.stop();writer.close().catch(()=>{});v.remove()};\n"+
        " guest.canWrite=()=>writer.desiredSize>0\n"+
        "}\n"+
        "if([10,11,12,13].includes(benchmark)){\n"+
        " guest.output=function(f){\n"+
        "   if(!this.enabled||!this.epoch){f.close();return}\n"+
        "   if(this.canWrite&&!this.canWrite()){this.skipped++;backpressure++;f.close();return}\n"+
        "   if(this.pending){this.pending.close();this.skipped++}\n"+
        "   this.pending=f;this.paint()\n"+
        " }\n"+
        "}\n"+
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
        " const rows=[[Math.round(duration),bytes,bad,keys,binary,extra,host.failed?1:0,guest.failed?1:0,guest.hardware?1:0,other.canvas.width,other.canvas.height,fps,blackout,peakBytes,recovered,backpressure]];\n"+
        " for(const [k,v] of Object.entries(times)){\n"+
        "  const flow=[\"packet\",\"arrival\",\"decoded\",\"drawn\",\"raf\",\"jsIn\",\"decodeIn\",\"sink\"].includes(k);\n"+
        "  const a=new Float64Array(flow?Math.max(0,v.length-1):v.length);\n"+
        "  let max=0,at=-1,above=0,severe=0;\n"+
        "  for(let i=0;i<a.length;i++){\n"+
        "    const d=a[i]=flow?v[i+1]-v[i]:v[i];\n"+
        "    if(d>200)above++;if(d>400)severe++;\n"+
        "    if(d>max){max=d;if(flow)at=Math.round(v[i+1]-started)}\n"+
        "  }\n"+
        "  a.sort();\n"+
        "  const q=p=>Math.round((a[Math.ceil(p*a.length)-1]||0)*1000);\n"+
        "  rows.push([v.length,a.length,Math.round(a.reduce((x,y)=>x+y,0)*1000/Math.max(1,a.length)),q(.5),q(.95),q(.99),q(1),above,severe,at])\n"+
        " }\n"+
        " const sections=[];\n"+
        " for(const k of ['packet','arrival','jsIn','decodeIn','decoded','drawn','raf','sink']){\n"+
        "  if(cold[k]){const c=cold[k];sections.push([k,0,c[2],Math.round(c[0]*1000),0,0,0,Math.round(c[3]*1000),c[4],c[5]])}\n"+
        "  const a=times[k];for(let p=1;p<=2;p++){\n"+
        "   const q=[];let sum=0,late=0,big=0;\n"+
        "   for(let i=1;i<a.length;i++)if((a[i]-started<10000)===(p===1)){\n"+
        "    const v=a[i]-a[i-1];sum+=v;q.push(v);if(v>200)late++;if(v>400)big++\n"+
        "   }\n"+
        "   if(!q.length)continue;q.sort((x,y)=>x-y);const quant=n=>Math.round(q[Math.ceil(n*q.length)-1]*1000);\n"+
        "   sections.push([k,p,q.length,Math.round(sum*1000/q.length),quant(.5),quant(.95),quant(.99),quant(1),late,big]);\n"+
        "  }\n"+
        " }\n"+
        " rows.push(sections);\n"+
        " disposeVideo();host.close();guest.close();return rows\n"+
        "};\n"+
        "return 1\n"+
        "})()\n";

    LabPanel(WebView view,LabStats metrics,int variant,String lane,boolean hasCall,Runnable fail){
        if(!lane.matches("good|weak|dip|resume"))throw new IllegalArgumentException();
        if(variant<0||variant>15)throw new IllegalArgumentException();
        LabStats.line("PROBE kind=experiment variant="+variant+" stage="+lane);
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
                    web.evaluateJavascript("(()=>{try{"+code+"\nreturn "+RUN.replace("__K80TRIAL__",Integer.toString(variant)).replace("__K80WIRE__",lane).replace("__K80CALL__",Boolean.toString(hasCall))+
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
                    " w="+p.getLong(9)+" h="+p.getLong(10)+" target="+p.getLong(11)+
                    " blackout="+p.getLong(12)+" peakBytes="+p.getLong(13)+" recoveryUs="+p.getLong(14)+" writerDrops="+p.getLong(15));
                JSONArray sections=all.getJSONArray(lanes.length+1);
                for(int i=0;i<sections.length();i++){
                    JSONArray row=sections.getJSONArray(i);
                    String stage=row.getString(0);
                    if(!stage.matches("packet|arrival|jsIn|decodeIn|decoded|drawn|raf|sink"))continue;
                    int phase=row.getInt(1);
                    LabStats.line("PROBE kind=segment stage=web_"+stage+" phase="+phase+
                        " n="+row.getLong(2)+(phase==0?" firstus=":" meanus=")+row.getLong(3)+
                        " p50us="+row.getLong(4)+" p95us="+row.getLong(5)+" p99us="+row.getLong(6)+
                        " maxus="+row.getLong(7)+" gt200="+row.getLong(8)+" gt400="+row.getLong(9));
                }
                for(int i=0;i<lanes.length;i++){
                    JSONArray row=all.getJSONArray(i+1);
                    LabStats.line("PROBE kind=webstage stage="+lanes[i]+" n="+row.getLong(0)+
                        " samples="+row.getLong(1)+" meanus="+row.getLong(2)+" p50us="+row.getLong(3)+
                        " p95us="+row.getLong(4)+" p99us="+row.getLong(5)+" maxus="+row.getLong(6)+
                        " gt200="+row.getLong(7)+" gt400="+row.getLong(8)+" maxAt="+row.getLong(9));
                }
            }catch(Exception e){if(!closed)error.run();}
        });
    }
    void close(){closed=true;pending.clear();}
}
