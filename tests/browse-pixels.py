"""Verify the shared and music receivers with one isolated AVC access unit
at a time. This checks the actual output pixels, including the last frame after
a rotation and generation change. It does not sample FPS or evaluate hardware.

Run python3 -IB tests/browse-pixels.py [path-to-reviewed.apk].
Requires Chromium, FFmpeg with libx264 and Python Playwright. For a bundled
APK, also use Node.js and Acorn to locate the media declarations.
"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import base64,shutil,subprocess,sys,zipfile
src=Path(__file__).resolve().parents[1]/'web'
def picture(dims,color):
 p=subprocess.check_output(['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-f','lavfi','-i',f'color=c={color}:size={dims}:rate=1','-frames:v','1','-c:v','libx264','-profile:v','baseline','-bf','0','-threads','1','-preset','ultrafast','-tune','zerolatency','-f','h264','-'])
 return base64.b64encode(p).decode()
data=[picture('96x160','red'),picture('160x96','blue'),picture('96x160','lime')]
files={name:(src/name).read_bytes() for name in ['browse-video.js','car-video.js']}
if len(sys.argv)>1:
 with zipfile.ZipFile(sys.argv[1]) as apk:
  if 'assets/browse-video.js' in apk.namelist():
   for name in files:files[name]=apk.read('assets/'+name)
  else:
   # Release builds bundle and rename symbols. Parse the IIFE without
   # executing the app or any of its network, account or storage code.
   # Extract only the original definitions. Neither decoder is mocked.
   extract=r"""
const code=require('fs').readFileSync(0,'utf8');
const body=require('acorn').parse(code,{ecmaVersion:'latest'}).body[0].expression.callee.body.body;
const source=n=>code.slice(n.start,n.end);
const first=body.findIndex(n=>n.type==='VariableDeclaration'&&source(n).includes('[24,30,45,60,90,120]'));
const block=body.slice(first,first+6);
const check=require('node:assert/strict');
check(first>=0&&block.length===6&&block.slice(1,4).every(n=>n.type==='FunctionDeclaration'));
check(source(block[3]).includes('setFromBase64'));
const cls=(decl,needle)=>{
 const matches=decl.declarations.filter(n=>n.init?.type==='ClassExpression'&&source(n).includes(needle));
 check.equal(matches.length,1);
 return matches[0].id.name;
};
const browse=cls(block[4],'this.nextOffer='),car=cls(block[5],'this.adapter=');
check.equal(block[4].declarations.length,2);
check.equal(block[5].declarations.length,1);
console.log(block.map(source).join('\n')+'\nexport {'+browse+' as BrowseVideo,'+car+' as CarVideo};');
"""
   files['browse-video.js']=subprocess.check_output(['node','-e',extract],cwd=src.parent,
        input=apk.read('assets/app.js'))
   files['car-video.js']=b"export {CarVideo} from './browse-video.js';"
root='https://appassets.androidplatform.net/ui/'
with sync_playwright() as pl:
 browser=pl.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--mute-audio','--disable-dev-shm-usage','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND'])
 tab=browser.new_page();errs=[]
 tab.on("pageerror",lambda err:errs.append(str(err)))
 def route(r):
  url=r.request.url
  if url==root:return r.fulfill(content_type='text/html',body='<title>Access unit</title>')
  if url.startswith(root) and url[len(root):] in files:return r.fulfill(content_type='text/javascript',body=files[url[len(root):]])
  return r.abort()
 tab.route('**/*',route)
 tab.goto(root,wait_until='load')
 result=tab.evaluate("""async pics=>{
  const {BrowseVideo}=await import('./browse-video.js'),{CarVideo}=await import('./car-video.js');
  const ok=(c,k)=>{if(!c)throw Error(k)};
  const ready=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const raw=pics.map(s=>Uint8Array.from(atob(s),ch=>ch.charCodeAt(0)));
  const out=[];
  for(const playback of [false,true]){
   const phone={ready:true,urgent:false},bytes=new Uint8Array(16);
   const common={phone,bytes,mode:'browse',active:true,detail:true,call(){},clearJpeg(){},spinner:{hidden:true},hint:{hidden:true},waitNote(){}};
   let queue=[],acks=[],events=[];
   let host=new BrowseVideo({...common,host:true,refreshHost(){},pipe:{readyState:1,bufferedAmount:0,send:x=>queue.push(x.buffer.slice(0))}},60);
   host.accept({kind:'ready',avc:1,hz:60});
   const room={sid:'00'.repeat(16),party:{phone},view:document.body,live:true,valid:()=>true,image:{},api:(op,x)=>acks.push(x.n)};
   const car=playback?new CarVideo(room):null;
   const guest=car?car.decoder:new BrowseVideo({...common,host:false,canvas:document.createElement('canvas'),data:(op,d)=>{if(op==='report'){acks.push(d.n);host.accept(d)}}},60);
   const canvas=guest.c.canvas;
   const orig=guest.c.countScreen;
   guest.c.countScreen=(...args)=>{events.push(args[4]);orig?.(...args)};
   if(!car)guest.generation(host.epoch);
   async function next(i,channel){
    const [w,h]=i===1?[160,96]:[96,160],before=events.length;
    host.send([raw[i],true,w,h,60,0,Date.now()]);
    ok(queue.length===1,'unexpected sender queue');
    const buf=queue.shift();
    if(car)car.consume(buf);else guest.decode(buf);
    for(let n=0;n<150&&events.length===before;n++)await ready();
    ok(events.length===before+1,'no new frame');
    const ctx=canvas.getContext('2d');
    const rgb=Array.from(ctx.getImageData(2,2,1,1).data.slice(0,3));
    ok(canvas.width===w&&canvas.height===h&&rgb[channel]>200&&rgb.filter((x,k)=>k!==channel).every(x=>x<36),'wrong pixels or rotation: '+rgb);
   }
   await next(0,0);ok(acks[0]===1,'first ACK');
   await next(1,2);
   phone.urgent=true;await next(2,1);phone.urgent=false;
   const old=host.epoch;host.pause();host.resume();
   if(!car)guest.generation(host.epoch);
   ok(host.epoch!==old,'no new generation');
   await next(0,0);
   if(car)car.stop();else guest.close();
   const before=events.length;
   host.send([raw[1],true,160,96,60,0,Date.now()]);
   const late=queue.shift();if(car)car.consume(late);else guest.decode(late);
   await ready();await ready();ok(before===events.length&&!guest.decoder,'stale resurrection');
   host.close();out.push([car?'music':'browse',events]);
  }return out
 }""",data)
 assert not errs,errs
 assert result==[['browse',[1,2,3,1]],['music',[1,2,3,1]]],result
 print("PASS real H.264 WebCodecs, Canvas pixel check, portrait/landscape, voice guard, new session and late stop",result)
 browser.close()
