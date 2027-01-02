import {raceDelivery} from './drift-lane.mjs';
import {randomBytes} from 'node:crypto';
import {promises as fs} from 'node:fs';
import path from 'node:path';

import {metric,playbackFields,volumeFields,raceFields,reserveFields,udpFields} from '../web/performance-fields.js';
const games=new Set(['air','blade','box','ice','drift','sand','papa','slime','rabbit']);
const online=p=>p?.hello&&!p.hidden&&p.ws?.readyState===1;
export function validate(p,m,now){
 const r=p.room;
 if(m.v!==1||!Number.isInteger(m.build)||m.build<28||m.build>9999||!r||r.p[p.seat]!==p||
    !online(r.p[0])||!online(r.p[1])||r.paused||!m.data||typeof m.data!=='object'||Array.isArray(m.data))return;
 if(m.call!==null&&(!r.call?.active||r.call.id!==m.call))return;
 let group,activity,host=r.host;
 switch(m.kind){
   case 'game':
     if(r.phase!=='play'||r.round!==m.ref||!games.has(r.game))return;
     group='g';activity=r.game;break;
   case 'watch':
     if(r.phase!=='lobby'||!r.spectate?.active||r.spectate.paused||m.ref!==r.spectate.sid||!games.has(r.spectate.game))return;
     group='g';activity=r.spectate.game;host=r.spectate.seat;break;
   case 'browse':
     if(r.phase!=='lobby'||!r.cinema?.active||r.cinema.sid!==m.ref)return;
     group='b';activity=r.cinema.app==='hg'?'hg':r.cinema.app==='xt'?'xt':'bt';break;
   case 'call':
     if(!m.call||m.ref!==0||r.phase!=='lobby'||r.cinema?.active||r.spectate?.active)return;
     group='c';activity='call';break;
   default:return
 }
 const metrics={};
 let measured=false;
 for(const [k,v] of Object.entries(m.data)){
   if(!metric(k,v))return;
   if(udpFields.includes(k)&&(m.kind!=='game'||activity!=='drift'||!p.raceUdp||
       (k!=='gUdpGap'&&!Number.isInteger(v))))return;
   if(reserveFields.includes(k)&&(m.kind!=='game'||activity!=='drift'||!p.raceReserve||
       (k.endsWith('N')&&!Number.isInteger(v))))return;
   if(raceFields.includes(k)&&(m.kind!=='game'||activity!=='drift'||!p.raceWire||
       (k==='gLateN'||k==='gBurstN')&&!Number.isInteger(v)))return;
   if(volumeFields.includes(k)&&(!m.call||activity!=='bt'||m.data.bMode!==3))return;
   if(playbackFields.includes(k)&&(group!=='b'||m.data.bMode!==3||k==='bSource'&&v===0||k!=='bSrcFps'&&!Number.isInteger(v)))return;
   if(k[0]==='c'){if(!m.call)return;measured=true}
   if(k[0]==='g'||k[0]==='b'){if(k[0]!==group)return;measured=true}
   if((k==='eco'||k==='detail')&&group!=='g')return;
   metrics[k]=Math.round(v*10)/10
 }
 if(!measured||!(metrics.span>=500))return;
 // Link the two sides of this live pair only. Neither a room code nor any
 // existing join, player, call or media identifier reaches persistent storage.
 const pair=r.diagPair??=randomBytes(6).toString('hex');
 return {at:Math.floor(now/1000),pair,side:p.seat===host?'host':'guest',build:m.build,
   kind:m.kind,activity,call:!!m.call,metrics}
}
const day=ms=>new Date(ms).toISOString().slice(0,10);
const dayLimit=16*1024*1024;
export class Diagnostics{
 constructor(dir){
   this.dir=path.join(dir,'performance');
   this.pending=0;this.tail=Promise.resolve();
   this.cleanup()
 }
 // Only this queue writes to the private state subdirectory. Keep disk I/O
 // off the 60 Hz simulation path. A full disk never disconnects a player.
 work(fn){
   this.tail=this.tail.then(fn).catch(()=>{this.date=null;this.failed=true});
   return this.tail
 }
 cleanup(now=Date.now()){
   this.next=now+3600000;
   return this.work(async()=>{
     await fs.mkdir(this.dir,{recursive:true,mode:0o700});
     const oldest=day(now-6*86400000);
     for(const f of await fs.readdir(this.dir)){
       if(/^\d{4}-\d\d-\d\d\.jsonl$/.test(f)&&f.slice(0,10)<oldest)await fs.unlink(path.join(this.dir,f))
     }
   })
 }
 accept(p,m,now){
   if(this.pending>=64||p.nextPerf>now)return;
   const row=validate(p,m,now);
   if(!row)return;
   if(p.raceReserve)raceDelivery(p,row,now);
   p.nextPerf=now+3500;
   const date=day(now),body=JSON.stringify(row)+'\n',ws=p.ws;
   this.pending++;
   this.work(async()=>{
     try{
       const file=path.join(this.dir,date+'.jsonl');
       if(this.date!==date){
         this.size=await fs.stat(file).then(x=>x.size,e=>{if(e.code!=='ENOENT')throw e;return 0});
         this.date=date
       }
       if(this.size+body.length>dayLimit)return;
       await fs.appendFile(file,body,{mode:0o600});
       this.size+=body.length;
       if(ws===p.ws&&ws.readyState===1&&ws.bufferedAmount<4096)ws.send('{"t":"perfOk"}')
     }finally{this.pending--}
   });
   return true
 }
}
