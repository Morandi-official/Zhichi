// Read the server's Diagnostics JSONL tail, never the directory contents or a
// request-supplied filename. The allowlist mirrors server/diagnostics.mjs.
import {validCar} from '../car-performance.mjs';
import {constants} from 'node:fs';
import {open,lstat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {setImmediate as yieldLoop} from 'node:timers/promises';

const allowed=new Set(['air','blade','box','ice','drift','sand','papa','slime','rabbit','bt','xt','hg','call']);
const DAY=86400000, BYTES=512*1024, LINES=1000, GROUPS=32, TTL=15000;
const flags=constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK;
const cache=new Map();
const missing=e=>['ENOENT','ENOTDIR','ELOOP','ENXIO'].includes(e.code);
const valid=(v,max=480)=>Number.isFinite(v)&&v>=0&&v<=max?v:null;
const mean=([sum,count])=>count?Math.round(10*sum/count)/10:null;
function add(acc,value){
  if(value!=null){acc[0]+=value;acc[1]++}
}

function record(groups,row,day,now){
  if(!row||!allowed.has(row.activity))return;
  const {activity,build,at,metrics:m}=row;
  if(!Number.isInteger(build)||build<28||build>9999||!Number.isInteger(at)||
     !m||typeof m!=='object'||Array.isArray(m))return;
  const last=at*1000;
  if(last<day||last>=day+DAY||last>now)return;
  const id=activity+'/'+build;
  let g=groups.get(id);
  if(!g){
    if(groups.size===GROUPS)return;
    g={activity,build,last,n:0,callFps:[0,0],syncFps:[0,0],rtt:[0,0],hw:[0,0]};
    groups.set(id,g);
  }
  g.n++;g.last=Math.max(g.last,last);
  // Count each window once. Prefer actual mini-window rendering to received
  // or sent rates. Camera requests and local game draw rates aren't streams.
  add(g.callFps,valid(m.cViewFps)??valid(m.cRxFps)??valid(m.cTxFps));
  if(activity==='bt'||activity==='xt'||activity==='hg'){
    // bMode=3 players fetch their own media. bSrcFps is metadata only.
    if(m.bMode!==3)add(g.syncFps,valid(m.bFps));
  }else if(activity!=='call')add(g.syncFps,valid(m.gRxFps)??valid(m.gTxFps));
  add(g.rtt,valid(m.rtt,60000)); // room socket ping, not video latency
  // performance-fields.js: 0 unknown, 1 a preference, 2 hardware, 3 software.
  for(const hw of [m.cTxHw,m.cRxHw,m.bHw,m.gHw]){
    if(hw===2||hw===3)add(g.hw,hw===2?100:0);
  }
}

async function scan(dir,now,car=false){
  const samples=[];
  const root=await lstat(dir).catch(e=>{if(!missing(e))throw e});
  if(!root?.isDirectory())return [];
  const groups=new Map(),buf=Buffer.alloc(BYTES);
  let remaining=BYTES,lines=0;
  for(let i=0;i<7&&remaining>0&&lines<LINES;i++){
    const day=(Math.floor(now/DAY)-i)*DAY;
    const name=new Date(day).toISOString().slice(0,10)+'.jsonl';
    const f=await open(join(dir,name),flags).catch(e=>{if(!missing(e))throw e});
    if(!f)continue;
    try{
      const info=await f.stat();
      if(!info.isFile()||info.nlink!==1||!info.size)continue;
      const size=Math.min(info.size,remaining),start=info.size-size;
      remaining-=size;
      const {bytesRead}=await f.read(buf,0,size,start);
      // The writer always terminates a complete report with LF. Ignore a
      // partial append, and the possible leading fragment in a bounded tail.
      const data=buf.subarray(0,bytesRead);
      let end=data.lastIndexOf(10);
      while(end>0&&lines<LINES){
        const prev=data.lastIndexOf(10,end-1);
        if(prev<0&&start>0)break;
        if(++lines%64===0)await yieldLoop();
        if(end-prev>1&&end-prev<=4096){
          let row;
          try{row=JSON.parse(data.toString('utf8',prev+1,end))}catch{}
          if(car){
            if(Number.isSafeInteger(row?.at)&&row.at>=day-120000&&row.at<day+DAY&&row.at<=now&&
               Number.isInteger(row.build)&&row.build>=162&&row.build<=9999&&validCar(row.metrics))
               samples.push({at:row.at,build:row.build,...row.metrics})
          }else record(groups,row,day,now);
        }
        end=prev;
      }
    }finally{await f.close()}
  }
  if(car)return samples.sort((a,b)=>b.at-a.at).slice(0,32);
  return [...groups.values()].sort((a,b)=>b.last-a.last)
    .map(({activity,build,last,n,callFps,syncFps,rtt,hw})=>({
      activity,build,last,n,callFps:mean(callFps),syncFps:mean(syncFps),rtt:mean(rtt),hw:mean(hw)
    }));
}

// Coalesce polls, keep a bounded cache and never retain raw rows or pair IDs.
export const metrics=dir=>snapshot(dir,false);
export const carMetrics=dir=>snapshot(dir,true);
async function snapshot(dir,car){
  const key=resolve(dir,'performance',car?'car':'.'),now=Date.now();
  let entry=cache.get(key);
  if(!entry||now<entry.at||now-entry.at>=TTL){
    cache.delete(key);
    if(cache.size>=4)cache.delete(cache.keys().next().value);
    entry={at:now,result:scan(key,now,car)};
    cache.set(key,entry);
  }
  try{return (await entry.result).map(g=>({...g}))}
  catch(e){if(cache.get(key)===entry)cache.delete(key);throw e}
}
