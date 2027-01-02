import {reveal} from './reader-code.mjs';
import {realpathSync} from 'node:fs';
import {carPerformance} from './car-performance.mjs';
import {station} from './station.mjs';
import {Saves} from './admin/saves.mjs';
import {readChime} from './admin/chime.mjs';
import {createAdmin} from './admin/console.mjs';
import {createServer as http} from 'node:http';
import {createServer as https} from 'node:https';
import {WebSocketServer} from 'ws';
import {browseClient,browseLimit} from './browse.mjs';
import {Hub,maxPayload} from './hub.mjs';
import {mountDay} from './day-mount.mjs';
import {sandReports} from './sand-report.mjs';
import {performance} from 'node:perf_hooks';
export function listen(games,opts={}) {
 const local=!opts.tls;
 const hub=new Hub(games,{...opts,roomOpened:wake});
 const reports=opts.dir?sandReports(opts.dir):null;
 const saves=!local&&opts.members&&opts.dir?new Saves(realpathSync(opts.dir),opts.members):null;
 const car=saves?carPerformance(opts.dir,opts.members):null;
 const files=saves?station({members:opts.members,dir:opts.dir,base:opts.openlist,config:opts.station}):null;
 const health=JSON.stringify({service:'duo',protocol:2,games:Object.keys(games)});
 function request(req,res){
   res.setHeader('Cache-Control','no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   if(req.url==='/v1/reader-code'){
     reveal(req,res,opts.members,opts.readerCodes).catch(()=>res.destroy());return
   }
   if(req.url==='/v1/car-performance'){
     if(!car){res.statusCode=403;res.end();return}
     car.receive(req,res).catch(()=>res.destroy());return
   }
   if(['/v1/station','/v1/station/login','/v1/station/part'].includes(req.url)){
     if(!files){res.statusCode=403;res.end();return}
     files.receive(req,res).catch(()=>res.destroy());return
   }
   if(admin&&(req.url==='/admin'||req.url.startsWith('/admin/')))return admin(req,res);
   if(req.url==='/v1/saves'&&req.method==='POST'){
     if(!saves){res.statusCode=403;res.end();return}
     saves.receive(req,res).catch(()=>res.destroy());return
   }
   if(req.url==='/v1/day/feed'&&req.method==='POST'){
     day.feed(req,res).catch(()=>res.destroy());return
   }
   if(req.url==='/v1/day/widget'&&req.method==='POST'){
     day.widget(req,res).catch(()=>res.destroy());return
   }
   if(reports&&req.url==='/v1/sand-exit'&&req.method==='POST'){
     if(opts.members&&!opts.members.device(req.headers['x-zhichi-install'])){res.statusCode=403;res.end();return}
     reports.receive(req,res).catch(()=>res.destroy());return
   }
   if(req.url==='/v1/health'&&req.method==='GET'){
     res.setHeader('Content-Type','application/json');res.end(health);return
   }
   res.statusCode=404;res.end();
 }
 const srv=local?http(request):https({minVersion:'TLSv1.2',handshakeTimeout:6500,...opts.tls},request);
 srv.headersTimeout=7500;srv.requestTimeout=9000;srv.keepAliveTimeout=4000;srv.maxConnections=110;
 const previews=new WebSocketServer({noServer:true,maxPayload:browseLimit,perMessageDeflate:false});
 const day=mountDay(opts.dir,{...opts.day,members:opts.members,bindingChanged:()=>hub.bonds.check()},opts.dayDrive);
 hub.bondLink=day.bondLink;
 hub.refreshBindings=day.refreshBindings;
 const admin=!local&&opts.dir&&opts.adminOrigin?createAdmin({dir:opts.dir,hub,day,previews,origin:opts.adminOrigin,openlist:opts.openlist,
   onChime:event=>hub.publishChime(event)}):null;
 // 'undefined' is the startup sentinel. A cancellation during the file
 // read has precedence over the previous event, just like a replacement.
 if(opts.dir)readChime(opts.dir).then(event=>{
   if(event&&hub.chime===undefined)hub.publishChime(event)
 }).catch(()=>{hub.stats.errors++});
 const rates=new Map();
 // Only cinema JPEGs may exceed the older game and call packet size. The
 // hub enforces separate limits for controls, SDP/ICE and each media type.
 const wss=new WebSocketServer({noServer:true,maxPayload,perMessageDeflate:false,clientTracking:false});
 const perf={ticks:0,maxTick:0,big:0,late:0,ms:0};
 const deny=(socket,code)=>{socket.end('HTTP/1.1 '+code+' Rejected\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')};
 srv.on('upgrade',(req,sock,head)=>{
   sock.on('error',()=>sock.destroy());sock.setNoDelay(true);
   const preview=req.url==='/v1/browse',journal=req.url==='/v1/day';
   if((!preview&&!journal&&req.url!=='/v1/play')||req.method!=='GET')return deny(sock,404);
   if(!local&&req.headers.origin!=='https://appassets.androidplatform.net')return deny(sock,403);
   const now=Date.now(), ip=sock.remoteAddress, slot=rates.get(ip)||{budget:40,time:now};
   slot.budget=Math.min(40,slot.budget+Math.max(0,now-slot.time)/1600)-1;slot.time=now;rates.set(ip,slot);
   if(hub.clients.size>=66||slot.budget<0)return deny(sock,429);
   if(journal){
     if(day.sockets.clients.size>=24)return deny(sock,429);
     day.sockets.handleUpgrade(req,sock,head,ws=>day.open(ws,ip));return
   }
   if(preview){
     if(previews.clients.size>=40)return deny(sock,429);
     previews.handleUpgrade(req,sock,head,ws=>browseClient(hub,ws));return
   }
   wss.handleUpgrade(req,sock,head,ws=>hub.connect(ws,ip,sock.localAddress));
 });
 srv.on('clientError',(_e,socket)=>socket.destroy());
 let then=performance.now(),debt=0,timer,stopped=false;
 // Drift and air advance every slot. Flash and lobby housekeeping only
 // need every second slot. Cap long outages at 133 ms.
 const dt=1000/60;
 let extra=false;
 // Only the simulation clock sleeps. The control sockets, STUN/TURN,
 // journal, probes, heartbeats and reaper have independent lifetimes.
 function wake(){
   if(stopped||timer!=null)return;
   then=performance.now();debt=0;extra=false;
   timer=setTimeout(run,Math.floor(dt))
 }
 function run(){
   if(stopped||!hub.rooms.size){timer=null;return}
   const now=performance.now();
   debt+=Math.min(8*dt,now-then);
   then=now;
   if(debt>dt*1.6)perf.late++;
   while(debt>=dt){
     const start=performance.now();
     debt-=dt;
     hub.tick(Date.now(),extra,Math.floor(debt/dt));extra=!extra;
     const used=performance.now()-start;
     perf.ms+=used;perf.ticks++;perf.maxTick=Math.max(perf.maxTick,used);if(used>dt)perf.big++;
   }
   timer=setTimeout(run,Math.max(1,Math.floor(dt-debt-(performance.now()-now))));
 }
 const reaper=setInterval(()=>{
   hub.reap();day.reap();files?.reap();car?.reap();
   for(const [ip,rate] of rates)if(Date.now()-rate.time>120000)rates.delete(ip);
 },2000);
 srv.listen(opts.port??0,local?'127.0.0.1':'0.0.0.0',()=>{opts.ready?.(srv.address().port)});
 function close(){
   stopped=true;clearTimeout(timer);clearInterval(reaper);
   files?.close();saves?.close();day.close();reports?.close();hub.shutdown();wss.close();for(const ws of previews.clients)ws.terminate();previews.close();srv.close();
 }
 return {hub,srv,close,perf};
}
