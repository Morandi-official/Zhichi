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
        "let started=0,index=0,bytes=0,bad=0,keys=0,binary=0,extra=0,active=true,suspended=false;\n"+
        "const linkKind='__K80WIRE__';\n"+
        "const lane=linkKind==='fifo'?'dip':linkKind==='fifoResume'?'resume':linkKind;\n"+
        "// Only the synthetic stream is faulted. Preserve the ordered data\n"+
        "// contract of the picture socket, including on timer clamping.\n"+
        "const outages=lane==='series'?[[4000,5250],[12500,15250],[22500,27700],[34000,35900],[43000,47250]]:\n"+
        " lane==='dip'?[[8000,9250]]:lane==='resume'?[[9000,14000]]:[];\n"+
        "const repairs=outages.map(([a,b])=>[a,b,0,-1,-1,-1]);\n"+
        "function recordFirst(n){\n"+
        " if(!started)return;\n"+
        " const at=now()-started;\n"+
        " for(let i=0;i<repairs.length;i++){\n"+
        "  const r=repairs[i],until=repairs[i+1]?.[0]??Infinity;\n"+
        "  if(at<r[1]||at>=until||!r[2])continue;\n"+
        "  const dt=Math.round((at-r[1])*1000);\n"+
        "  if(r[3]===-1)r[3]=dt;\n"+
        "  if(r[4]===-1&&ids.get(n)>=started+r[1]){\n"+
        "   recovered=r[4]=dt\n"+
        "  }\n"+
        "  if(r[5]===-1&&dt>r[3])r[5]=dt\n"+
        " }\n"+
        "}\n"+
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
        "  if(started&&frame[25]===1&&host.probeAt>at){\n"+
        "    probeN++;probeBytes+=size;mark('probe',n)\n"+
        "  }\n"+
        "  const ageMs=started?at-started:-1;\n"+
        "  const weak=lane==='weak'||lane==='dip'&&ageMs>=17000&&ageMs<22000;\n"+
        "  if(started)for(const r of repairs){if(ageMs>=r[0]&&ageMs<r[1]){blackout++;r[2]++;return}}\n"+
        "  const kbps=weak?2200:24000;\n"+
        "  pending+=size;\n"+
        "  if(started)peakBytes=Math.max(peakBytes,pending);\n"+
        "  wire=Math.max(at,wire)+size*8/kbps;\n"+
        "  const jitter=lane==='dip'&&ageMs>=0?Math.round(10+10*Math.sin(n*.17)+((n%71===0)?25:0)):0;\n"+
        "  delivery=Math.max(delivery,wire+18+jitter);\n"+
        "  setTimeout(()=>pending-=size,wire-at);\n"+
        "  enqueue(n,frame,delivery-at)\n"+
        " }}};\n"+
        "const other={...base,host:false,canvas:stage,\n"+
        " data(kind,d){setTimeout(()=>{if(!active||suspended)return;host.accept({kind,...d});if(host.epoch!==guest.epoch)guest.generation(host.epoch)},18)},\n"+
        " countScreen(w,h,size,local,n){\n"+
        "  recordFirst(n);\n"+
        "  if(lastDrawTime>0&&now()-lastDrawTime>195)mark('stopped',n);\n"+
        "  lastDrawTime=now();\n"+
        "  if(n<=index)extra++;\n"+
        "  index=n;tick(\"drawn\");latency(\"toDraw\",n);\n"+
        "  if(!next)next=requestAnimationFrame(()=>{next=0;tick(\"raf\");latency(\"toRaf\",index)})\n"+
        " }};\n"+
        "const host=new BrowseVideo(local,60),guest=new BrowseVideo(other,60);\n"+
        "if(!guest.capable)return -1;\n"+
        "// Synthetic access units only. The test clock and sequence counters below\n"+
        "// are local to this playback. No bytes or frame contents are exported.\n"+
        "const marks=[],inTransit=[],reasons=Object.create(null);\n"+
        "let arrivalSeq=0,lastDrawTime=0,probeN=0,probeBytes=0;\n"+
        "function mark(reason,n=0){\n"+
        " if(!active)return;\n"+
        " if(started)reasons[reason]=(reasons[reason]||0)+1;\n"+
        " if(marks.length>=96)return;\n"+
        " const t=now(),ago=v=>Math.round(v&&Number.isFinite(v)?t-v:-1);\n"+
        " marks.push([reason,started?Math.round(t-started):-Math.max(1,Math.round(t-init)),n,guest.seq,guest.decoder?.decodeQueueSize||0,\n"+
        "    guest.decoding.size,ago(guest.decodeSince),ago(guest.outAt),ago(lastDrawTime),\n"+
        "    ago(host.lastAck),Math.round(Math.max(0,host.probeAt-t)),pending,host.pace?.fps||0,host.pace?.cut||0])\n"+
        "}\n"+
        "function receive(n,frame){\n"+
        " if(!active)return;\n"+
        " if(suspended||new DataView(frame.buffer).getUint32(17)!==guest.epoch)return;\n"+
        " if(arrivalSeq&&n<=arrivalSeq)mark('reverse',n);\n"+
        " else if(arrivalSeq&&n>arrivalSeq+1)mark('hole',n);\n"+
        " arrivalSeq=n;tick('arrival');latency('delivery',n);\n"+
        " guest.decode(frame.buffer)\n"+
        "}\n"+
        "function enqueue(n,frame,delay){\n"+
        " const item={n,frame,arrived:false};\n"+
        " inTransit.push(item);\n"+
        " setTimeout(()=>{\n"+
        "  if(!active)return;\n"+
        "  item.arrived=true;\n"+
        "  if(item!==inTransit[0])mark('earlytimer',n);\n"+
        "  while(inTransit.length&&inTransit[0].arrived){\n"+
        "   const it=inTransit.shift();receive(it.n,it.frame)\n"+
        "  }\n"+
        " },delay)\n"+
        "}\n"+
        "const requestHost=host.requestKey,requestGuest=guest.requestKey;\n"+
        "guest.requestKey=function(n){\n"+
        " if(!this.waitKey)mark(n?'repairgap':'repairlate',n||0);\n"+
        " return requestGuest.call(this,n)\n"+
        "};\n"+
        "host.requestKey=function(n){\n"+
        " const key=this.keyAt;\n"+
        " const res=requestHost.call(this,n);\n"+
        " if(this.keyAt!==key)mark('requesttx',this.seq);\n"+
        " return res\n"+
        "};\n"+
        "const sendLag=host.lag;\n"+
        "host.lag=function(){mark('queue',this.seq);return sendLag.call(this)};\n"+
        "const open=guest.openDecoder;\n"+
        "guest.openDecoder=function(config,chunks){mark('configure',this.seq);return open.call(this,config,chunks)};\n"+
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
        "const pulse=setInterval(()=>{if(!active||suspended)return;const t=now();host.pulse(t);guest.pulse(t)},180);\n"+
        "window.advance=(data,key,w,h,hz,age,stamp,bin)=>{\n"+
        " if(!active||suspended)return [];\n"+
        " tick('jsIn');if(started){let dt=Date.now()-stamp;if(dt>=0&&dt<=5000)times.jsWait.push(dt)}\n"+
        " try{if(host.epoch)host.ingest([data,key,w,h,hz,age,stamp],bin===1)}catch{bad++}\n"+
        " const out=[request,fps,cut,raw];request=0;return out\n"+
        "};\n"+
        "window.switchShare=on=>{\n"+
        " if(!active)return 0;\n"+
        " if(on){\n"+
        "  suspended=false;host.resume();guest.generation(host.epoch);\n"+
        "  index=arrivalSeq=lastDrawTime=0;ids.clear();\n"+
        "  return +(host.epoch!==0&&host.epoch===guest.epoch)\n"+
        " }\n"+
        " suspended=true;\n"+
        " if(next)cancelAnimationFrame(next);next=0;\n"+
        " host.pause();guest.generation(0);ids.clear();\n"+
        " return +(host.epoch===0&&guest.epoch===0)\n"+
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
        " rows.push(sections,marks,[probeN,probeBytes,reasons.hole||0,reasons.reverse||0,\n"+
        "    reasons.earlytimer||0,reasons.repairgap||0,reasons.repairlate||0,\n"+
        "    reasons.queue||0,reasons.configure||0,reasons.stopped||0],repairs);\n"+
        " disposeVideo();host.close();guest.close();return rows\n"+
        "};\n"+
        "return 1\n"+
        "})()\n";

    LabPanel(WebView view,LabStats metrics,int variant,String lane,boolean hasCall,Runnable fail){
        if(!lane.matches("good|weak|dip|resume|fifo|fifoResume|series"))throw new IllegalArgumentException();
        if(variant<0||variant>22)throw new IllegalArgumentException();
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
                    if(variant==16){
                        code=code.replace("class BrowseVideo {","// Price a short recovery attempt from bytes that the guest has already\n// acknowledged. Do not estimate uplink capacity from an empty socket.\nclass RepairClock{\n constructor(now){\n  this.since=now;this.bytes=0;this.seq=0;this.rate=0;this.proved=-Infinity\n }\n sent(seq,bytes){\n  this.seq=seq;this.bytes+=bytes\n }\n receipt(now,ack){\n  // Close the byte interval at a sequence boundary. Only a future\n  // acknowledgement that covers that boundary can validate its bytes.\n  if(this.endSeq&&ack>=this.endSeq){\n   const age=now-this.since;\n   this.rate=age>0&&age<=2500?Math.min(96*1024,this.endBytes*250/age):0;\n   this.proved=now;this.bytes=0;this.endSeq=0;this.since=now\n  }else if(!this.endSeq&&now-this.since>=700){\n   this.endSeq=this.seq;this.endBytes=this.bytes\n  }\n }\n interval(now,bytes,healthy){\n  // Keep sparse IDRs on unproven, slow or persistently blocked paths.\n  // For a short interruption, spend at most a quarter of the last\n  // confirmed byte rate (96 KiB/s cap) on a quicker recovery attempt.\n  if(!healthy||!this.rate||now-this.proved>7000)return 750;\n  return Math.min(750,Math.max(250,Math.ceil(bytes*1000/this.rate)))\n }\n}\nclass BrowseVideo {");
                        code=code.replace("  // Keep the tablet's resolution and frame clock, but probe in bytes","  this.recovery=new RepairClock(t);\n  // Keep the tablet's resolution and frame clock, but probe in bytes");
                        code=code.replace("   this.lastAck=t;this.proven=this.acknowledged=true;this.wakeUntil=this.probeAt=0;","   this.recovery.receipt(t,d.n);\n   this.lastAck=t;this.proven=this.acknowledged=true;this.wakeUntil=this.probeAt=0;");
                        code=code.replace("  if(this.acknowledged&&at>=this.wakeUntil&&at-this.lastAck>budget&&this.seq-this.ackSeq>3){","  let probe=false;\n  if(this.acknowledged&&at>=this.wakeUntil&&at-this.lastAck>budget&&this.seq-this.ackSeq>3){");
                        code=code.replace("   this.probeAt=at+750\n  }","   probe=true\n  }");
                        code=code.replace("  this.sent.set(this.seq,t-local);this.lastSent=t;ws.send(out);","  // Charge only an actual key packet. Rejected, stale or malformed\n  // frames never reached the link and must not consume a probe slot.\n  if(probe)this.probeAt=t+this.recovery.interval(t,out.length,\n   !this.busy()&&!c.phone?.congested&&queued<=4096&&this.pace.floor<=170&&this.pace.excess<80);\n  this.recovery.sent(this.seq,out.length);\n  this.sent.set(this.seq,t-local);this.lastSent=t;ws.send(out);");
                    }
                    if(variant==17){
                        code=code.replace("  if(!this.c.host){this.outAt=null;if(this.pending)this.discardPending()}\n  this.waitKey=true;","  if(!this.c.host){this.outAt=null;this.catchupMs=0;if(this.pending)this.discardPending()}\n  this.waitKey=true;");
                        code=code.replace("  if(this.frameId)cancelAnimationFrame(this.frameId);\n  this.frameId=0;this.pending?.close();this.pending=null\n }","  this.catchupMs=0;\n  if(this.frameId)cancelAnimationFrame(this.frameId);\n  this.frameId=0;this.pending?.close();this.pending=null\n }");
                        code=code.replace("  if(this.drawReady&&elapsed>=.6*period&&now-this.lastShown>=.20*period){\n   // The display callback can be late behind a camera conversion. Do","  // Two outputs can finish together after a late display tick. Recover\n  // at most one missed 60 Hz slot if the previous conversion was cheap.\n  // A busy call, queue growth or slow conversion keeps normal coalescing.\n  const due=elapsed>=.6*period&&now-this.lastShown>=.20*period;\n  const catchup=!due&&this.hz===60&&this.c.phone?.ready&&!this.waitKey&&\n   !this.c.phone.congested&&!this.busy()&&this.outAt!=null&&this.outDelay<=80&&\n   this.outDepth<=2&&this.decoder?.decodeQueueSize<=1&&\n   this.lastShown-this.drawStarted<=.40*period&&this.catchupMs>0&&\n   this.catchupMs+elapsed>=.80*period;\n  if(this.drawReady&&(due||catchup)){\n   // The display callback can be late behind a camera conversion. Do");
                        code=code.replace("   this.drawStarted=clock();\n   context.drawImage(f,0,0,w,h);this.proven=this.drawReady=true;","   const begin=clock(),p=1000/this.hz,step=begin-(this.drawStarted??begin);\n   this.catchupMs=this.drawReady&&this.hz===60&&step<3*p?\n    Math.min(p,Math.max(0,(this.catchupMs||0)+step-p)):0;\n   this.drawStarted=begin;\n   context.drawImage(f,0,0,w,h);this.proven=this.drawReady=true;");
                    }
                    if(variant==20){
                        code=code.replace("  if(!this.c.host){this.outAt=null;if(this.pending)this.discardPending()}\n  this.waitKey=true;","  if(!this.c.host){this.outAt=null;this.catchupMs=0;if(this.pending)this.discardPending()}\n  this.waitKey=true;");
                        code=code.replace("  if(this.frameId)cancelAnimationFrame(this.frameId);\n  this.frameId=0;this.pending?.close();this.pending=null\n }","  this.catchupMs=0;this.earlyAt=-Infinity;\n  if(this.frameId)cancelAnimationFrame(this.frameId);\n  this.frameId=0;this.pending?.close();this.pending=null\n }");
                        code=code.replace("  if(this.drawReady&&elapsed>=.6*period&&now-this.lastShown>=.20*period){\n   // The display callback can be late behind a camera conversion. Do","  // Two outputs can finish together after a late display tick. Recover\n  // at most one missed 60 Hz slot if the previous conversion was cheap.\n  // A busy call, queue growth or slow conversion keeps normal coalescing.\n  const due=elapsed>=.6*period&&now-this.lastShown>=.20*period;\n  const catchup=!due&&this.hz===60&&this.c.phone?.ready&&!this.waitKey&&\n   !this.c.phone.congested&&!this.busy()&&this.outAt!=null&&this.outDelay<=80&&\n   this.outDepth<=2&&this.decoder?.decodeQueueSize<=1&&\n   this.lastShown-this.drawStarted<=.40*period&&now-(this.earlyAt??-Infinity)>=1.7*period&&\n   (this.catchupMs+elapsed>=.5*period||elapsed>=.26*period);\n  if(catchup)this.earlyAt=now;\n  if(this.drawReady&&(due||catchup)){\n   // The display callback can be late behind a camera conversion. Do");
                        code=code.replace("   this.drawStarted=clock();\n   context.drawImage(f,0,0,w,h);this.proven=this.drawReady=true;","   const begin=clock(),p=1000/this.hz,step=begin-(this.drawStarted??begin);\n   this.catchupMs=this.drawReady&&this.hz===60&&step<3*p?\n    Math.min(p,Math.max(0,(this.catchupMs||0)+step-p)):0;\n   this.drawStarted=begin;\n   context.drawImage(f,0,0,w,h);this.proven=this.drawReady=true;");
                    }
                    if(variant==21){
                        code=code.replace("   this.requestKey();return\n  }","   // This frame is already rejected. Ask the WebCodecs implementation\n   // to drain its pending work while the next independent IDR is in flight.\n   // Preserve the output fence, request throttle and retry state.\n   const drain=!key&&!first&&!this.waitKey&&expired&&depth===0&&\n    this.decoding.size>=3&&this.decoder?.state==='configured'&&\n    t-(this.drainedAt??-Infinity)>1500;\n   this.requestKey();\n   if(drain){\n    this.drainedAt=t;\n    try{this.decoder.flush().catch(()=>{})}catch{}\n   }\n   return\n  }");
                    }
                    if(variant==22){
                        code=code.replace("class BrowseVideo {","// Price a short recovery attempt from bytes that the guest has already\n// acknowledged. Do not estimate uplink capacity from an empty socket.\nclass RepairClock{\n constructor(now){\n  this.since=now;this.bytes=0;this.seq=0;this.rate=0;this.proved=-Infinity\n }\n sent(seq,bytes){\n  this.seq=seq;this.bytes+=bytes\n }\n receipt(now,ack){\n  // Close the byte interval at a sequence boundary. Only a future\n  // acknowledgement that covers that boundary can validate its bytes.\n  if(this.endSeq&&ack>=this.endSeq){\n   const age=now-this.since;\n   this.rate=age>0&&age<=2500?Math.min(64*1024,this.endBytes*250/age):0;\n   this.proved=now;this.bytes=0;this.endSeq=0;this.since=now\n  }else if(!this.endSeq&&now-this.since>=700){\n   this.endSeq=this.seq;this.endBytes=this.bytes\n  }\n }\n interval(now,bytes,healthy){\n  // Keep sparse IDRs on unproven, slow or persistently blocked paths.\n  // For a short interruption, spend at most a quarter of the last\n  // confirmed byte rate (64 KiB/s cap) on a quicker recovery attempt.\n  if(!healthy||!this.rate||now-this.proved>7000)return 750;\n  return Math.min(750,Math.max(250,Math.ceil(bytes*1000/this.rate)))\n }\n}\nclass BrowseVideo {");
                        code=code.replace("  // Keep the tablet's resolution and frame clock, but probe in bytes","  this.recovery=new RepairClock(t);\n  // Keep the tablet's resolution and frame clock, but probe in bytes");
                        code=code.replace("   this.lastAck=t;this.proven=this.acknowledged=true;this.wakeUntil=this.probeAt=0;","   this.recovery.receipt(t,d.n);\n   this.lastAck=t;this.proven=this.acknowledged=true;this.wakeUntil=this.probeAt=0;");
                        code=code.replace("  if(this.acknowledged&&at>=this.wakeUntil&&at-this.lastAck>budget&&this.seq-this.ackSeq>3){","  let probe=false;\n  if(this.acknowledged&&at>=this.wakeUntil&&at-this.lastAck>budget&&this.seq-this.ackSeq>3){");
                        code=code.replace("   this.probeAt=at+750\n  }","   probe=true\n  }");
                        code=code.replace("  this.sent.set(this.seq,t-local);this.lastSent=t;ws.send(out);","  // Charge only an actual key packet. Rejected, stale or malformed\n  // frames never reached the link and must not consume a probe slot.\n  if(probe)this.probeAt=t+this.recovery.interval(t,out.length,\n   !this.busy()&&!c.phone?.congested&&queued<=4096&&this.pace.floor<=170&&this.pace.excess<80);\n  this.recovery.sent(this.seq,out.length);\n  this.sent.set(this.seq,t-local);this.lastSent=t;ws.send(out);");
                    }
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
    void sharing(boolean on,Runnable done){
        if(closed||!ready){error.run();return;}
        web.evaluateJavascript("switchShare("+on+")",r->{
            if(closed)return;
            if(!"1".equals(r)){error.run();return;}
            done.run();
        });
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
                JSONArray outages=all.getJSONArray(lanes.length+4);
                for(int i=0;i<outages.length()&&i<6;i++){
                    JSONArray a=outages.getJSONArray(i);
                    LabStats.line("PROBE kind=outage from="+a.getLong(0)+" until="+a.getLong(1)+
                        " dropped="+a.getLong(2)+" firstUs="+a.getLong(3)+" freshUs="+a.getLong(4)+
                        " secondUs="+a.getLong(5));
                }
                JSONArray marks=all.getJSONArray(lanes.length+2);
                JSONArray counts=all.getJSONArray(lanes.length+3);
                LabStats.line("PROBE kind=netdiag probes="+counts.getLong(0)+" probeBytes="+counts.getLong(1)+
                    " holes="+counts.getLong(2)+" reverse="+counts.getLong(3)+" early="+counts.getLong(4)+
                    " repairGap="+counts.getLong(5)+" repairLate="+counts.getLong(6)+" pressure="+counts.getLong(7)+
                    " open="+counts.getLong(8)+" gaps="+counts.getLong(9));
                for(int i=0;i<marks.length()&&i<96;i++){
                    JSONArray a=marks.getJSONArray(i);
                    String kind=a.getString(0);
                    if(!kind.matches("probe|requesttx|repairgap|repairlate|earlytimer|reverse|hole|stopped|configure|queue"))continue;
                    LabStats.line("PROBE kind=webmark code="+kind+" t="+a.getLong(1)+
                        " n="+a.getLong(2)+" seq="+a.getLong(3)+" depth="+a.getLong(4)+
                        " outstanding="+a.getLong(5)+" oldest="+a.getLong(6)+" outputAgo="+a.getLong(7)+
                        " drawAgo="+a.getLong(8)+" ackAgo="+a.getLong(9)+" wait="+a.getLong(10)+
                        " pending="+a.getLong(11)+" fps="+a.getLong(12)+" cut="+a.getLong(13));
                }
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
