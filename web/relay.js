import {SnapReader} from './wire.js';
// A single warm encrypted link carries room messages and gameplay. No device
// keys in URLs or any remote loading of code, art or audio.
const endpoint=typeof __PLAY_HOST__!=='undefined'?__PLAY_HOST__:'ws://127.0.0.1:4316/v1/play';
const t=()=>performance.now();
export class Link {
 constructor(profile,events){
   this.profile=profile;this.ev=events;this.life='idle';this.ping=null;this.ws=null;this.tries=0;
   this.match=false;this.history=[];this.blocked=false;this.hidden=false;this.hello=false;
   this.resetMedia();
   this.timer=setInterval(()=>this.heartbeat(),500);
   window.addEventListener('online',()=>this.connect(true));
   window.addEventListener('offline',()=>{this.ws?.close(1000,'offline');this.status('offline')});
 }
 // Watch both participants during any game, including games without calls.
 // Browser bufferedAmount does not include queues inside the phone's modem.
 get measuring(){return !!(this.ev.broadcast?.()||this.match&&(this.ev.gameStream?.()))}
 get pressured(){return this.measuring&&t()<this.trimUntil}
 resetMedia(){this.trimUntil=0;this.rising=false;this.floor=Infinity}
 observe(sample){
   if(!this.measuring){this.resetMedia();return}
   // Retain a recent low-water mark beyond the seven-sample median.
   // Age it out gradually as the mobile route changes.
   this.floor=Math.min(this.floor+1.5,sample,...this.history);
   const extra=sample-this.floor;
   if(extra>85||(extra>40&&this.rising))this.trimUntil=t()+8000;
   this.rising=extra>40
 }
 status(life){this.life=life;this.ev.signal(life,this.ping)}
 connect(force=false){
   if(this.hidden||this.blocked)return;
   if(this.ws&&this.ws.readyState<2)return;
   if(!force&&this.next>t())return;
   this.hello=false;this.status('connecting');
   let sock;
   try{sock=new WebSocket(endpoint)}catch{this.retry();return}
   const reader=new SnapReader();
   sock.binaryType='arraybuffer';this.ws=sock;this.last=this.beat=t();this.grace=0;this.tries++;this.next=0;
   sock.onopen=()=>{
     if(sock!==this.ws)return;
     this.last=t();
     const {name,key,avatar}=this.profile;
     this.send('hello',{v:2,key,name,avatar,delta:1,watch:1,flash:1,call:1,cinema:1,xt:1,browse:1,avc:1,spectate:1,sand:1,rabbit:1});
   };
   sock.onmessage=e=>{
     if(sock!==this.ws)return;
     this.last=t();this.grace=0;
     if(e.data instanceof ArrayBuffer){this.ev.media?.(e.data);return}
     const m=reader.read(JSON.parse(e.data),()=>this.send('sync'));
     if(!m)return;
     if(m.t==='pong'){
       const sample=t()-m.time;
       this.ev.clock?.(m.time,t(),m.server);
       this.observe(sample);
       this.history.push(sample);if(this.history.length>7)this.history.shift();
       this.ping=Math.round([...this.history].sort((a,b)=>a-b)[this.history.length>>1]);
       this.status('online');return;
     }
     if(m.t==='hello'){
       this.hello=true;this.tries=0;this.status('online');this.probe();
     }
     if(m.t==='room'){
       this.match=m.phase==='play'||m.phase==='count';
       if(!this.match){this.bootGrace=0;if(!this.measuring)this.resetMedia()}
       else if(!this.bootGrace&&['blade','ice','box','papa','slime','sand','rabbit'].includes(m.game)){
         // A cold WebView can briefly queue socket events during WASM
         // initialization. Allow one short startup window before timing out.
         this.bootGrace=t()+20000
       }
     }
     if(m.t==='left'||m.t==='replace'){this.match=false;this.bootGrace=0;this.resetMedia()}
     this.ev.frame(m);
   };
   sock.onerror=()=>{};
   sock.onclose=e=>{
     if(sock!==this.ws)return;
     this.ws=null;
     if(e.code===4009){this.blocked=true;this.ev.frame({t:'replace'})}
     this.retry()
   };
 }
 retry(){
   this.hello=false;
   this.next=t()+Math.min(9340,420*2**Math.min(this.tries,5))+Math.random()*180;
   this.ping=null;this.history=[];this.resetMedia();
   this.status('offline')
 }
 reconnect(){
   this.blocked=false;
   const s=this.ws;this.ws=null;s?.close(1000,'reconnect');
   this.tries=0;this.connect(true)
 }
 probe(){this.pingAt=t();this.send('ping',{time:this.pingAt})}
 heartbeat(){
   if(this.hidden||this.blocked)return;
   if(!this.ws||this.ws.readyState>=2){this.connect();return}
   const now=t(),late=now-this.beat>1400;
   this.beat=now;
   const timeout=this.hello&&this.match?(now<this.bootGrace?6500:4100):9400;
   if(now-this.last>timeout){
     // A delayed timer may run before already queued socket messages
     // after WebView startup. Give them just one opportunity to drain.
     if(late&&!this.grace&&this.hello&&now-this.last<timeout+1600){
       this.grace=now+800;this.probe();return
     }
     if(now<this.grace)return;
     const s=this.ws;this.ws=null;s.close(1000,'heartbeat');this.retry();return;
   }
   if(this.hello&&t()-this.pingAt>(this.measuring?430:this.history.length<3?780:this.match?1720:3570))this.probe();
 }
 openBrowse(){return new WebSocket(endpoint.replace(/play$/,'browse'))}
 media(bytes){
   const s=this.ws;
   // An occasional legacy JPEG must not suppress a microphone packet.
   const limit=bytes[0]===67?(bytes[1]===2||bytes[1]===5?220*1024:124*1024):49000;
   if(s?.readyState!==1||s.bufferedAmount>=limit)return false;
   s.send(bytes);return true
 }
 send(t,data={}){
   const s=this.ws;
   if(s?.readyState!==1||s.bufferedAmount>196608)return false;
   s.send(JSON.stringify({t,...data}));return true
 }
 visibility(hidden,inRoom){
   this.hidden=hidden;
   if(hidden){if(inRoom)this.send('hide',{on:true});return}
   if(t()-this.last>8000||!this.ws){this.reconnect();return}
   if(inRoom)this.send('hide',{on:false});
   this.probe();this.heartbeat()
 }
}
