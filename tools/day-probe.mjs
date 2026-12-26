// A one-use TLS check; prints only its outcome. No lobby, user data or real device needed.
import {randomBytes} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
const check=v=>{if(!v)throw Error('day check failed')}
const root=process.env.DUO_TEST_WSS
check(/^wss:\/\/[\w.-]+(:\d+)?$/.test(root))
const endpoint=root+'/v1/day'
const sockets=[]
const key=()=>randomBytes(16).toString('hex')
const aKey=key(),bKey=key()
const timer=setTimeout(()=>process.exit(2),39000)
async function login(id){
 const w=new WebSocket(endpoint,{headers:{Origin:'https://appassets.androidplatform.net'}})
 sockets.push(w)
 let q=0
 const inbox=[]
 w.onmessage=e=>inbox.push(JSON.parse(e.data))
 w.onerror=()=>{}
 async function take(op){
  for(let i=0;i<500;i++){
   const k=inbox.findIndex(m=>m.op===op)
   if(k>=0)return inbox.splice(k,1)[0]
   check(w.readyState<2);await wait(18)
  }
  throw Error('timeout')
 }
 async function ask(op,fields={}){
  w.send(JSON.stringify({q:++q,op,...fields}))
  const m=await take('ack');check(m.q===q&&!m.error)
 }
 for(let i=0;i<250&&!w.readyState;i++)await wait(22)
 check(w.readyState===1)
 await ask('hello',{name:'QA',avatar:3,key:id})
 const state=await take('state')
 return {state,ask,take,close:()=>w.close()}
}
let a,b,pair
try{
 a=await login(aKey);b=await login(bKey)
 check(!a.state.pair&&!b.state.pair)
 await a.ask('invite')
 const {code}=await a.take('state')
 await b.ask('join',{code})
 pair=(await b.take('state')).pair
 check(pair&&pair===(await a.take('state')).pair)
 const date=new Date().toISOString().slice(0,10)
 const entry={date,sky:3,end:1,items:[{text:'QA',time:'13:05',done:false,keep:false}],note:'',after:[]}
 await a.ask('put',{pair,entry})
 const pub=await a.take('change');check(pub.mine)
 check(!(await b.take('change')).mine)
 await b.ask('put',{pair,entry:{...entry,sky:2}})
 check(!(await a.take('change')).mine)
 async function desk(key,patches=[]){
   const r=await fetch(endpoint.replace('wss:','https:')+'/widget',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({key,pair,patches})})
   check(r.ok);return r.json()
 }
 const panel=await desk(aKey,[{date,index:0,done:true,at:pub.at}])
 check(panel.rows[0].entry.sky===2&&panel.applied.length===1)
 check((await a.take('change')).entry.items[0].done)
 check((await desk(bKey)).rows[0].entry.items[0].done)
 check(!(await desk(key())).pair)
 console.log('PASS Day HTTPS widget, owner, partner, unrelated identity')
 b.close();b=await login(bKey)
 check(b.state.entries.length===2&&b.state.entries.some(x=>x.mine&&x.entry.sky===2))
 await b.ask('remove',{pair,date})
 check(!(await a.take('change')).entry)
 await a.ask('unlink',{pair})
 pair=''
 check(!(await b.take('state')).pair&&!(await a.take('state')).entries.length)
 console.log('PASS Day WSS paired writes, reconnect, removal, unlink')
}finally{
 if(pair)await a.ask('unlink',{pair}).catch(()=>{})
 sockets.forEach(w=>w.close())
 clearTimeout(timer)
}
