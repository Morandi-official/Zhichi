import {listen} from '../server/network.mjs'
import {catalog} from '../web/catalog.js'
import readline from 'node:readline'
const m=listen(catalog,{countdown:360})
if(process.argv.includes('--trace-calls')){
 const connect=m.hub.connect.bind(m.hub)
 m.hub.connect=(ws,ip)=>{
   ws.on('error',e=>console.error('control socket error',e.code||e.name))
   ws.on('close',code=>{if(code===1006)console.error('control socket lost')})
   return connect(ws,ip)
 }
 const reap=m.hub.reap.bind(m.hub)
 m.hub.reap=(now=Date.now())=>{
   for(const p of m.hub.clients){
     if(p.watch&&p.room?.phase==='play'&&now-p.last>=3200){
       const voice=p.room.call?.voiceAt?.[p.seat];
       console.error('game socket gaps (ms)',p.seat,{input:now-p.last,
         voice:voice?now-voice:null,queued:p.ws?.bufferedAmount})
     }
   }
   return reap(now)
 }
}
await new Promise(resolve=>m.srv.once('listening',resolve))
console.log(m.srv.address().port)
const input=readline.createInterface({input:process.stdin})
for await(const line of input){
 const r=[...m.hub.rooms.values()][0]
 if(line==='end'&&r?.game==='drift'&&r.phase==='play'){
    r.data.result={winner:0,score:[4000,3900],text:'冲线领先 100 米'}
    m.hub.finish(r)
    console.log('ok')
 }else if(line==='status')console.log(JSON.stringify(m.hub.stats))
 else if(line==='close')break
 else console.log('bad')
}
m.close()
