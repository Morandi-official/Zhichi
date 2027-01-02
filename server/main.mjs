import {readerCodes} from './reader-code.mjs';
import {optionalIce} from './ice.mjs';
import fs from 'node:fs';
import {Members} from './admin/members.mjs';
import {listen} from './network.mjs';
import {catalog} from '../web/catalog.js';
import {probe} from './probe.mjs';
if(process.argv.includes('--probe')){
 probe(catalog).catch(e=>{console.error('probe failed',e.name,e.code||'');process.exitCode=1});
}else{
const cred=process.env.CREDENTIALS_DIRECTORY;
const release=!!cred;
// Production has a private systemd state directory. Refuse startup if
// either the enrolment list or the encrypted recovery material is missing.
// A TLS canary without durable state may run only on a loopback namespace.
const state=process.env.STATE_DIRECTORY;
if(release&&!state&&Object.values(process.getBuiltinModule('node:os').networkInterfaces()).flat().some(a=>!a.internal))throw Error('Missing private state');
// Real installations require a scoped remote store. Do not silently
// initialize an empty local database if a unit override goes missing.
const live=release&&state&&fs.realpathSync(state).endsWith('/duo-arcade');
const dayDrive=live?{
 root:process.env.RUNTIME_DIRECTORY,
 config:JSON.parse(fs.readFileSync(cred+'/day-cloud.json','utf8'))
}:null;
const server=listen(catalog,{
 dayDrive,
 readerCodes:live?readerCodes(cred+'/reader-codes.json'):null,
 members:release&&state?new Members(fs.realpathSync(state)):null,
 adminOrigin:release?'https://47.100.198.217':null,
 ice:optionalIce(cred),
 raceUDP:release?(live?'public':'loopback'):null,
 port:release?443:4316,
 dir:process.env.STATE_DIRECTORY||null,
 tls:release?{cert:fs.readFileSync(cred+'/server.pem'),key:fs.readFileSync(cred+'/server.key')}:null,
 ready:port=>console.log('DUO',port,Object.keys(catalog).length)
});
setInterval(()=>{
 const {hub,perf}=server;
 console.log('stats',JSON.stringify({rooms:hub.rooms.size,peers:hub.clients.size,...hub.stats,ticks:perf.ticks,avg:Math.round(1e3*perf.ms/Math.max(1,perf.ticks)),late:perf.late,max:Math.round(perf.maxTick),rss:Math.round(process.memoryUsage().rss/1048576)}));
},300000).unref();
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{server.close();setTimeout(()=>process.exit(0),800).unref()});

}
