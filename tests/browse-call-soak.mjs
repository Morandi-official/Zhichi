// Load-only closed loop. Real negotiated sockets and BrowseVideo controller.
// Synthetic bytes, render feedback and deadlines. No real microphone,
// media, hardware codec, installed app, public service or screen involved.
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import net from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
import WS from 'ws';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';
import {Link} from '../web/relay.js';
import {BrowseVideo} from '../web/browse-video.js';
const dir=process.env.DUO_TEST_TLS;
const tls=dir?{key:readFileSync(dir+'/test.key'),cert:readFileSync(dir+'/test.crt')}:null;
const options=tls?{ca:tls.cert,origin:'https://appassets.androidplatform.net'}:{};
const seconds=+(process.env.BROWSE_SECONDS||19);
assert(seconds>=17&&seconds<=8*3600);
const bind=net.Server.prototype.listen;
net.Server.prototype.listen=function(p,addr,...rest){return bind.call(this,p,'127.0.0.1',...rest)};
const main=listen(catalog,{tls});
net.Server.prototype.listen=bind;
await once(main.srv,'listening');
const endpoint=(tls?'wss':'ws')+'://127.0.0.1:'+main.srv.address().port;
const now=()=>performance.now();
const wait=async(check,note,timeout=4500)=>{
 const end=now()+timeout;
 do{if(check())return;await sleep(8)}while(now()<end);
 assert.fail(note)
};
globalThis.window={addEventListener(){}};
// Optional congestion cycle. Keep the two cameras at their full byte
// budget to expose adaptation cost on browsing, the publisher's third flow.
// A second profile models two independent, well-provisioned devices.
// Keep per-device contention and jitter, omit deliberate 205ms outages.
const mobile=process.env.BROWSE_MOBILE==='1';
const radio=mobile||process.env.BROWSE_RADIO==='1';
const steady=!radio&&process.env.BROWSE_STEADY==='1';
const cameraHz=mobile||process.env.BROWSE_CAMERA==='60'?60:30;
const gateways=[];
let path;
if(radio){
 const {radioPath}=await import('./radio-path.mjs');path=radioPath(main);
 if(mobile)gateways.push(await path.proxy(12,24,32),await path.proxy(25,20,24));
 else gateways.push(await path.proxy(12,t=>[16,8,7,14][Math.floor(Math.max(0,t)/15000)%4],18),
  await path.proxy(25,7,13))
}
const id=randomBytes(8).toString('hex'),peers=[];
function seat(){
 const p={paint:[],camera:0,voice:0,rtt:[],reports:0,seen:0,
  voiceDelay:[],cameraDelay:[]};
 p.link=new Link({key:randomBytes(16).toString('hex'),name:'qa',avatar:1},{
  frame(m){
   if(m.t==='room')p.room=m;
   if(m.t==='err')assert.fail(m.code);
   if(m.t==='call')p.call=m.op;
   if(m.t!=='cinema')return;
   if(m.op==='invite')p.sid=m.sid;
   if(m.op==='end')p.done=true;
   if(m.op==='data'&&m.d.kind==='report')p.controller?.accept(m.d);
   if(m.op==='pipe'){
    const w=p.pipe=p.link.openBrowse();
    w.binaryType='arraybuffer';
    w.onopen=()=>w.send(m.ticket);
    w.onmessage=e=>{
     if(e.data==='ready'){p.ready=true;return}
     if(typeof e.data==='string'){assert(p.controller);p.controller.lost(e.data);return}
     const v=new DataView(e.data);assert.equal(v.getUint8(0),86);
     const t=now();
     p.seen++;p.last=t;
     if(radio||steady)p.paint.push(t-(peers[0].controller.sent.get(v.getUint32(21))??t));
     if(v.getUint8(25))p.keyAt=t;
     if(t>=(p.next||0)){
      p.next=t+180;const n=v.getUint32(21),epoch=v.getUint32(17);
      // 120-220 ms total for a scheduled presentation receipt.
      setTimeout(()=>{
       if(!p.done&&p.link.ws?.readyState===1){
        p.reports++;
        p.send('cinema',{sid:p.sid,op:'data',d:{kind:'report',v:epoch,n,fps:60}})
       }
      },radio?18:118+Math.round(93*(1+Math.sin(t/2000))/2))
     }
    }
   }
  },
  signal(){},
  media(data){
   const v=new DataView(data);
   assert.equal(v.getUint8(0),67);
   const delay=now()-v.getFloat64(24);
   if(v.getUint8(1)===5){p.voice++;p.voiceDelay.push(delay)}
   else{p.camera++;p.cameraDelay.push(delay)}
  }
 });
 const gateway=gateways[peers.length];
 const origin=radio?(tls?'wss':'ws')+'://127.0.0.1:'+gateway.address().port:endpoint;
 class Wire extends WS{constructor(url){super(origin+new URL(url).pathname,options)}}
 for(const m of ['connect','openBrowse']){
  const prev=p.link[m].bind(p.link);
  p.link[m]=(...args)=>{
   const old=globalThis.WebSocket;globalThis.WebSocket=Wire;
   try{return prev(...args)}finally{globalThis.WebSocket=old}
  }
 }
 p.send=(t,o)=>assert(p.link.send(t,o));
 p.signal=op=>p.send('call',{op,id,data:{video:true,camAvc:true}});
 p.link.connect();peers.push(p);return p
}
const adaptive=process.env.BROWSE_ADAPTIVE==="1";
let setupBudget,tune,offerCamera;
if(adaptive){
// Adaptive bitrate variant. Keep the original 60 packets/s per camera
// throughout, including periods where the production encoder would choose
// a lower cadence. This tests delivery at 60 Hz, not actual capture FPS.
// No DOM, hardware or physical devices. Simulate a capable 1080p60 sensor.
globalThis.CanvasRenderingContext2D=class {};
globalThis.VideoEncoder={isConfigSupported:async()=>({supported:true})};
const {Phone}=await import('../web/calls/phone.js');
const {CallRelay,profiles}=await import('../web/calls/relay.js');
const {startCamera,fastModes}=await import('../web/calls/rate.js');
const {encoderConfig}=await import('../web/calls/hardware.js');
assert(radio&&cameraHz===60,'requires BROWSE_RADIO=1 BROWSE_CAMERA=60');
// Same production tuner and ladder for each live lane. Only the encoder
// and the sensor are simulated. Count lower native FPS recommendations
// separately so a 60-Hz packet result is never labelled real camera FPS.
setupBudget=function(p){
 const relay={fullHD:true,videoHD:true,fastSent:0,o:{playing:()=>false}};
 const s={phase:'talk',connected:true,id,quality:4,tier:5,front:true,
  peer:{video:true,fhd:true,vp:true,cam60:1,camAvc:true},relay,
  captureHeight:1080,captureFps:60,
  camera:{getSettings:()=>({width:1920,height:1080,frameRate:60,facingMode:'user'})}};
 startCamera(s,null);
 p.phone=Object.assign(Object.create(Phone.prototype),{s,link:p.link,view:{update(){}}});
 p.plans={};p.offered=0;
 tune(p);
 assert.equal(p.plan.framerate,cameraHz);
 assert.equal(p.plan.height,1080)
};
tune=function(p){
 const {s}=p.phone;
 p.phone.tune(s);
 const preset=profiles[s.quality],plan=s.sendFps===60?fastModes[preset.height]:preset;
 p.plan=encoderConfig('avc1.42e02a',Math.round(plan.height*16/9),plan.height,plan,true)
};
offerCamera=function(p,seq){
 const s=p.phone.s,d=packet(seq,false,p.plan);
 const key=p.plan.height+'p'+p.plan.framerate+'@'+p.plan.bitrate;
 p.plans[key]=(p.plans[key]||0)+1;
 p.offered+=d.length;
 if(p.link.media(d))s.relay.fastSent++;
 else CallRelay.prototype.pressure.call(s.relay,now())
};
}
function packet(seq,voice,plan){
 const key=seq%60===1;
 // Preserve the baseline 1:59 IDR cycle and 50000:12400 byte ratio.
 const ratio=50000/12400;
 const data=Buffer.alloc(voice?128:!plan?(key?50000:12400):Math.round(plan.bitrate/(8*(59+ratio))*(key?ratio:1)));
 data[0]=67;data[1]=voice?5:key?6:7;data.write(id,2,'hex');data.writeUInt32BE(seq,10);
 data.writeUInt16BE(voice?48000:plan?.width??1920,14);data.writeUInt16BE(voice?960:plan?.height??1080,16);data.writeDoubleBE(now(),24);
 return data
}
const q=(a,f=.95)=>Math.round((a.sort((x,y)=>x-y)[Math.ceil(a.length*f)-1]??0)*10)/10;
const payload=n=>{const b=Buffer.alloc(n);b.write('000000016742c0320000000165',0,'hex');return b.toString('base64')};
const IDR=payload(98000),delta=[16200,13200,9800,7200].map(payload);
async function load(a,b){
 if(adaptive)for(const p of peers)setupBudget(p);
 let retune=now()+1000;
 let hz=60,scale=0,trigger=true,voice=0,cam=0,frames=0,forced=0;
 const c=a.controller=new BrowseVideo({host:true,active:true,detail:true,mode:'browse',link:a.link,
  bytes:Buffer.from(a.sid,'hex'),pipe:a.pipe,refreshHost(){},phone:a.phone??{ready:mobile},
  perfReceipt:ms=>a.rtt.push(ms),call(k,val){
   if(k==='stream')hz=+val;
   if(k==='bandwidth')scale=+val;
   if(k==='keyFrame'){trigger=true;forced++}
  }},60);
 c.accept({kind:'ready',avc:1,hz:60});assert(hz===60);
 const rawCache=new Map();
 function dynamic(hz,cut,key){
  const hash=[hz,cut,key].join('/');
  if(rawCache.has(hash))return rawCache.get(hash);
  const bytes=(400000+96000*hz+(hz>=60?950000:0))*[1,.78,.59,.43][cut]/(hz*8);
  const data=payload(Math.round(bytes*(key?5:.95)));
  rawCache.set(hash,data);return data
 }
 if(!mobile)path?.begin();
 const start=now(),end=start+seconds*1000;
 let nf=start,nv=start,nc=start,pulse=start+500,pauseAt=0,restored=0;
 let prev=start,last=[0,0,0],samples=0,wall=0,sent=0,maxRss=0;
 let freeze=false,mark=0,voiceBase=0,held=0;
 let worstWire=0,worstReceipt=0;
 while(now()<end){
  const t=now();
  if(!radio&&!steady&&!pauseAt&&t-start>5200){
   b.pipe.pause();pauseAt=t;freeze=true;mark=b.seen;voiceBase=b.voice;held=sent
  }
  if(freeze&&t-pauseAt>=5550){
   assert.equal(b.seen,mark);assert(b.voice-voiceBase>150);
   assert(sent-held<=88,'cut speculative load on a stalled consumer');
   b.pipe.resume();freeze=false;restored=t;
   console.log('held for',Math.round(t-pauseAt),'ms, speech packets',b.voice-voiceBase,'browse packets',sent-held)
  }
  if(adaptive&&t>=retune){for(const p of peers)tune(p);retune=t+1000}
  if(t>=pulse){c.pulse(t);pulse=t+500}
  if(t>=nf){
   assert(hz>=24&&c.epoch);
   const key=trigger||frames%120===0;
   const n=c.seq;
   c.send([radio?dynamic(hz,scale,key):key?IDR:delta[scale],key,1920,880,hz,9,Date.now()]);
   if(c.seq!==n){sent++;trigger=false}
   frames++;nf=Math.max(t+1,nf+1000/hz)
  }
  if(t>=nc){
   cam++;nc=Math.max(t+1,nc+1000/cameraHz);
   for(const p of peers)adaptive?offerCamera(p,cam):p.link.media(packet(cam,false))
  }
  if(t>=nv){
   voice++;nv=Math.max(t+1,nv+20);
   for(const p of peers)assert(p.link.media(packet(voice,true)))
  }
  if(t-prev>=(radio?5000:30000)||end-t<50&&t-prev>500){
   const span=(t-prev)/1000;
   const stats={t:Math.round((t-start)/1000),hz,scale,browse:Math.round((b.seen-last[0])/span),
    camera:Math.round((b.camera-last[1])/span),voice:Math.round((b.voice-last[2])/span),
    picture:radio||steady?q(b.paint.splice(0)):undefined,receipt:q(a.rtt.splice(0)),voiceWire:q(a.voiceDelay.splice(0).concat(b.voiceDelay.splice(0))),
    cameraWire:q(a.cameraDelay.splice(0).concat(b.cameraDelay.splice(0))),
    rss:Math.round(process.memoryUsage().rss/1048576)};
   if(!(samples++%(radio?1:10)))console.log('window',JSON.stringify(stats));
   if(mobile){
    worstWire=Math.max(worstWire,stats.cameraWire,stats.picture);
    worstReceipt=Math.max(worstReceipt,stats.receipt)
   }
   maxRss=Math.max(maxRss,stats.rss);wall=Math.max(wall,stats.voiceWire);
   last=[b.seen,b.camera,b.voice];prev=t
  }
  await sleep(Math.max(1,Math.min(9,nf-now(),nc-now(),nv-now())))
 }
 await sleep(450);
 assert(b.keyAt>restored&&now()-b.last<1100&&c.epoch);
 if(adaptive) console.log('offered',JSON.stringify(peers.map(p=>({plans:p.plans,bytes:p.offered,
  mbps:+(p.offered*8/(1e6*seconds)).toFixed(3),attemptedHz:+(cam/seconds).toFixed(2),
  receivedHz:+(p.camera/seconds).toFixed(2),delivery:+(p.camera/cam).toFixed(5)}))));
 console.log('endurance',JSON.stringify({seconds,cameraHz,steady,tls:!!tls,sent,received:b.seen,forced,cam,voice,
  both:peers.map(p=>[p.camera,p.voice]),worstIntervalVoiceP95:wall,maxRss,errors:main.hub.stats.errors,reconnects:main.hub.stats.reconnects}));
 assert.equal(main.hub.stats.errors,0);assert.equal(main.hub.stats.reconnects,0);
 if(mobile){
  assert(b.reports>=seconds*4&&c.acknowledged&&worstWire>0&&worstReceipt>0,'measure real receipts throughout');
  const delivered=[a.camera,b.camera,b.seen].map(n=>+(n/seconds).toFixed(2));
  console.log('Synthetic 1080p60 duplex + browsing, packets/s and worst 5s-window P95 ms',
   JSON.stringify({delivered,worstWire,worstReceipt}));
  assert(delivered.every(fps=>fps>=58.5),'maintain real-time packet cadence on both lanes');
  assert(worstWire<200&&worstReceipt<200,'required network headroom for concurrent 60 Hz')
 }
 assert(b.seen>=sent*.97);
 for(const p of peers){assert(p.voice>=voice*.99);assert(p.camera>=cam*.95);assert(p.link.lanes.C.live)}
 c.close()
}
try{
 const a=seat(),b=seat();
 await wait(()=>a.link.hello&&b.link.hello,'connect');
 a.send('create',{game:'blade'});await wait(()=>a.room,'create');
 b.send('join',{code:a.room.code});await wait(()=>b.room&&a.room.players[1],'join');
 a.signal('invite');await wait(()=>b.call==='invite','invite');
 b.signal('accept');await wait(()=>a.call==='accept','accept');
 a.signal('fallback');await wait(()=>peers.every(p=>p.link.lanes.C?.live),'relay');
 a.send('cinema',{op:'invite'});await wait(()=>b.sid&&a.sid,'browse invite');
 b.send('cinema',{op:'accept',sid:b.sid});await wait(()=>a.ready&&b.ready,'browse pipe');
 await load(a,b);
 const before=b.voice;
 b.send('cinema',{op:'end',sid:b.sid});
 await wait(()=>a.done&&b.done,'end sharing');
 a.link.media(packet(1,true));await wait(()=>b.voice>before,'voice still live');
 a.signal('end');await wait(()=>b.call==='end','end call');
 console.log('Call continued after closing browse. Hangup OK')
}finally{
 for(const p of peers){
  p.done=true;clearInterval(p.link.timer);p.link.closeVideo();
  p.pipe?.terminate();p.link.ws?.terminate()
 }
 for(const g of gateways)g.close();path?.close();main.close()
}
