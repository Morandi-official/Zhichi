// A diagnostic window belongs to a single live activity. No offline queue,
// persistent client identifier, screen pixels, audio or input values.
import {metric} from './performance-fields.js';
export const build=typeof __DUO_BUILD__==='number'?__DUO_BUILD__:43;
function scope(r,session,live,cinema,phone){
 if(!r||r.solo||r.paused||r.players?.length!==2||!r.players[0]?.online||!r.players[1]?.online)return;
 const call=phone.ready&&phone.s?.connected?phone.s.id:null;
 // Practice in a room is still private until a viewer accepts. Exclude
 // the host's private player even when a separate voice call is in progress.
 if(session?.solo&&!live.active||cinema.local)return;
 if(live.active){
   if(r.phase==='lobby'&&live.sid&&!live.onHold&&!live.peerPaused)return ['watch',live.sid,call,live];
 }else if(cinema.active){
   if(r.phase==='lobby'&&cinema.mode!=='hidden'&&cinema.agreed&&cinema.sid&&!cinema.hide&&!cinema.protected)return ['browse',cinema.sid,call,cinema];
 }else if(r.phase==='play'&&session&&!session.solo&&session.room.round===r.round){
   return ['game',r.round,call,session]
 }else if(call&&r.phase==='lobby')return ['call',0,call,null]
}
export class PairedPerformance{
 constructor(opts){this.o=opts;this.ready=false}
 reset(){
   if(this.source)this.source.perfActive=false;
   if(this.call)this.o.phone.perfActive=false;
   this.source=this.call=this.socket=this.kind=null;
   this.due=0
 }
 check(now=performance.now()){
   // Diagnostics must never prevent gameplay, even on a partial WebView.
   try{this.tick(now)}catch{try{this.reset()}catch{}}
   const state=this.kind?2:this.o.permitted?.()===false?0:1;
   if(this.status!==state){this.status=state;try{this.o.vitals?.(state===2)}catch{}}
 }
 tick(now){
   const o=this.o,{link,phone}=o;
   const current=this.ready&&o.enabled()&&link.hello&&!link.hidden&&link.ws?.readyState===1&&
     scope(o.room(),o.session(),o.live,o.cinema,phone);
   if(!current){if(this.kind)this.reset();return}
   const [kind,ref,call,source]=current;
   if(this.socket!==link.ws||this.kind!==kind||this.ref!==ref||this.call!==call||this.source!==source){
     this.reset();
     this.socket=link.ws;this.kind=kind;this.ref=ref;this.call=call;this.source=source;
     if(source)source.perfActive=true;
     if(call)phone.perfActive=true;
     this.since=now;this.due=Math.max(now+2000,this.nextSend||0);
     return
   }
   if(now<this.due)return;
   const span=Math.round(now-this.since);
   // A spectator video write may coincide with a poll. Keep the live
   // counters until a clear poll, with no pending packet, retry timer or
   // extra traffic. Bound the window even if every poll hits a burst.
   if(kind==='watch'&&span<13000&&link.ws.bufferedAmount>4096)return;
   this.since=now;this.due=now+5000;
   const data={span,...source?.perfSample(),...call&&phone.perfSample()};
   // Never queue a sample ahead of time-critical controls/audio or replay
   // one into a later activity. Discard time windows spanning a suspended app.
   if(span>15000||link.ws.bufferedAmount>4096||Object.keys(data).length===1)return;
   if(Number.isFinite(link.ping))data.rtt=Math.max(0,Math.min(60000,Math.round(link.ping)));
   if(kind==='game')data.detail=['auto','low','high'].indexOf(o.quality())+1;
   if(kind==='game'||kind==='watch')data.eco=Number(!!o.eco());
   data.pressure=Number(!!link.pressured);
   for(const [k,v] of Object.entries(data))if(!metric(k,v))delete data[k];
   if(!Object.keys(data).some(k=>'bcg'.includes(k[0])))return;
   const packet={v:1,build,kind,ref,call,data};
   if(JSON.stringify(packet).length<=1220&&link.send('perf',packet))this.nextSend=now+5000
 }
}
