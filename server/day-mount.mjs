import fs from 'node:fs';
import {join} from 'node:path';
import {dayService} from './day.mjs';
import {drive,databaseDrive} from './day-drive.mjs';

// A cloud outage should not take games, calls, member recovery or the
// control panel offline. Do not create a second, local journal on failure.
export function mountDay(dir,options,remote){
 if(!remote)return dayService(dir,options);
 const {root,config}=remote;
 const db=databaseDrive(drive(config),root);
 const ready=join(root,'ready');
 let online,closed=false,timer,failures=0;
 function clear(){fs.rmSync(ready,{force:true})}
 async function fault(){
   if(closed)return;
   const old=online;online=undefined;
   clear();
   await old?.close();
   await db.drain();
   if(!closed)schedule()
 }
 function schedule(){
   clearTimeout(timer);
   if(!closed)timer=setTimeout(load,Math.min(60000,1500*(2**Math.min(6,failures++)))).unref()
 }
 async function load(){
   clear();
   try{
     await db.restore();
     if(closed)return;
     online=dayService(dir,{...options,cloud:{...db,fault}});
     fs.writeFileSync(ready,'ready\n',{flag:'wx',mode:0o600});
     failures=0;
     console.log('Day drive ready')
   }catch{
     const old=online;online=undefined;
     await old?.close();
     if(failures===0)console.warn('Day drive unavailable, retry scheduled');
     schedule()
   }
 }
 load();
 async function http(method,req,res){
   if(online)return online[method](req,res);
   req.resume();res.writeHead(503,{'Retry-After':'5','Content-Type':'application/json; charset=utf-8'});
   res.end(JSON.stringify({error:'日常网盘暂时不可用，请稍后再试'}))
 }
 const waiting={clients:new Set(),handleUpgrade(req,socket){socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')}};
 return {get sockets(){return online?.sockets||waiting},
   widget:(...a)=>http('widget',...a),feed:(...a)=>http('feed',...a),
   bondLink:id=>online?.bondLink(id),refreshBindings:()=>online?.refreshBindings(),
   open:(ws,ip)=>online?online.open(ws,ip):ws.terminate(),reap:()=>online?.reap(),
   async close(){closed=true;clearTimeout(timer);clear();await online?.close();await db.drain()}
 }
}
