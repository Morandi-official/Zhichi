// Read-only server-side summary. Invoke with the private state directory
// and an optional lookback in minutes, activity and version code. Never
// export room-level tokens, raw events, pair identifiers or exact times.
import {createReadStream} from 'node:fs';
import {readdir} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
const [state,minutes='60',activity='all',version='30']=process.argv.slice(2);
if(!state||!Number.isInteger(+minutes)||+minutes<1||+minutes>10080||!Number.isInteger(+version))
 throw Error('Usage: node tools/performance-report.mjs STATE_DIR [minutes] [activity|all] [build]');
const dir=join(state,'performance'),since=Math.floor(Date.now()/1000)-60*minutes;
const days=(await readdir(dir)).filter(x=>/^\d{4}-\d\d-\d\d\.jsonl$/.test(x)&&Date.parse(x.slice(0,10))/1000+86400>since).sort();
const groups=new Map();
for(const file of days){
 const input=createReadStream(join(dir,file));
 const lines=createInterface({input,crlfDelay:Infinity});
 for await(const line of lines){
   let row;
   try{row=JSON.parse(line)}catch{continue}
   if(!row||row.at<since||row.build!==+version||!row.metrics||activity!=='all'&&activity!==row.activity)continue;
   const key=[row.activity,row.kind,row.side,row.call?'call':'no-call',row.metrics.bMode||0,row.metrics.cPath||0].join('/');
   if(!groups.has(key))groups.set(key,{n:0,stats:{},pairs:new Set(),modes:{}});
   const g=groups.get(key);g.n++;g.pairs.add(row.pair);
   const add=(name,value)=>{const counts=g.modes[name]??={};counts[value]=(counts[value]||0)+1};
   for(const [k,v] of Object.entries(row.metrics)){
     if(!Number.isFinite(v))continue;
     if(/(Codec|Hw|Tier|pressure|eco|detail|cHot|cLoad|bStall)$/.test(k)){add(k,v);continue}
     if(/W$/.test(k)){add(k.slice(0,-1)+'Size',v+'x'+row.metrics[k.slice(0,-1)+'H']);continue}
     if(/H$/.test(k)||['bMode','cPath','span'].includes(k))continue;
     const s=g.stats[k]??={n:0,a:[],max:v};s.n++;s.max=Math.max(s.max,v);
     // Bound RAM even on a busy server. Uniform reservoir for quantiles.
     if(s.n<=1024)s.a.push(v);
     else{const j=Math.floor(Math.random()*s.n);if(j<1024)s.a[j]=v}
   }
 }
}
console.log('Groups',groups.size,'build',version,'minutes',minutes,'metrics [n,p10,p50,p95,max]');
for(const [key,g] of groups){
 const stats={};
 for(const [k,{n,a,max}] of Object.entries(g.stats)){
   a.sort((x,y)=>x-y);
   stats[k]=[n,...[.1,.5,.95].map(p=>a[Math.ceil(a.length*p)-1]),max]
 }
 console.log(key,JSON.stringify({samples:g.n,pairs:g.pairs.size,...g.modes,...stats}))
}
