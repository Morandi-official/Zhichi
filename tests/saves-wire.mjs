// Explicitly local, no production accounts. Run after prepare-tls.sh. Pass
// the actual client module path if the web checkout is separate.
import './saves-loopback.cjs';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash,randomBytes} from 'node:crypto';
import {request} from 'node:https';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {listen} from '../server/network.mjs';
import {Members} from '../server/admin/members.mjs';
import {catalog} from '../web/catalog.js';
const client=resolve(process.argv[2]||'web/cloud-saves.js');
const {cloudSaves}=await import(pathToFileURL(client));
const root=mkdtempSync(join(tmpdir(),'saves-wire-'));
const hex=n=>randomBytes(n).toString('hex');
const digest=b=>createHash('sha256').update(b).digest('hex');
const host='127.0.0.1',origin='https://appassets.androidplatform.net';
const tls={key:readFileSync('tls/test.key'),cert:readFileSync('tls/test.crt')};
const json=JSON.stringify,slots=['appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged1',
 'appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged2'];
const alice={key:hex(16),avatar:6,name:'fixture A'},bob={key:hex(16),avatar:8,name:'fixture B'};
const aDevice=hex(32),bDevice=hex(32);
const fixture=[alice,bob].map(({key,...profile})=>({...profile,owner:digest('zhichi-day-v1/'+key)}));
writeFileSync(join(root,'members-seed.json'),json(fixture));
let svc,port,members,clientState,board=null;
const peers=[];
async function start(enable){
 if(enable)members=new Members(root);
 svc=listen(catalog,{tls,dir:root,members});
 await once(svc.srv,'listening');
 assert.equal(svc.srv.address().address,host);
 port=svc.srv.address().port
}
async function stop(){
 if(!svc)return;
 for(const ws of peers.splice(0))if(ws.readyState!==3)ws.terminate();
 const closed=once(svc.srv,'close');
 svc.close();svc.srv.closeAllConnections();await closed;
 members?.close();members=svc=null
}
async function hello(self,device){
 const socket=new WebSocket('wss://'+host+':'+port+'/v1/play',{ca:tls.cert,origin,handshakeTimeout:3500});
 peers.push(socket);
 const result=once(socket,'message');
 await once(socket,'open');
 socket.send(json({t:'hello',v:2,...self,device,build:143}));
 const first=JSON.parse((await result)[0]);
 assert.equal(first.t,'hello');
 return socket
}
const seen=[];
async function post(_endpoint,{method,headers,body}){
 assert.equal(method,'POST');
 assert.match(_endpoint,/\/v1\/saves$/);
 assert.equal(headers['Content-Type'],'text/plain;charset=UTF-8');
 const req=request({host,port,method,path:'/v1/saves',headers:{...headers,Origin:origin,'Content-Length':Buffer.byteLength(body)},ca:tls.cert,agent:false});
 req.setTimeout(5000,()=>req.destroy(Error('fixture timeout')));
 const response=once(req,'response');req.end(body);
 const [res]=await response;
 let raw='';for await(const bytes of res)raw+=bytes;
 assert.equal(res.headers['cache-control'],'no-store');
 if(res.statusCode===200)assert.equal(res.headers['access-control-allow-origin'],origin);
 seen.push({request:JSON.parse(body),status:res.statusCode});
 return {status:res.statusCode,ok:res.statusCode===200,json:async()=>JSON.parse(raw)}
}
const rawPost=(key,device)=>post('/v1/saves',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:json({key,device,op:'read'})});
function storage(){
 const data=new Map();
 return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
}
function device(self,device,restorePending=false){
 const store=storage();
 Object.defineProperties(globalThis,{
  window:{value:new EventTarget(),configurable:true},localStorage:{value:store,configurable:true},
  sessionStorage:{value:storage(),configurable:true}
 });
 store.setItem('duo_self',json(self));
 board=null;
 const install={device,restorePending,archive(op,payload){
  if(op==='restore'){
   const {data,sha256}=JSON.parse(payload);
   assert.equal(digest(Buffer.from(data,'base64')),sha256);
   assert(!board||board===data);
   board=data;return {ok:true,restored:true}
  }
  assert.equal(op,'read');
  return board?{ok:true,data:board,sha256:digest(Buffer.from(board,'base64'))}:{ok:true,empty:true}
 }};
 clientState=cloudSaves({self,install,notice(){},store(k,v){store.setItem('duo_'+k,json(v));return true},request:post});
 return store
}
try{
 await start(false);
 assert.equal((await rawPost(alice.key,aDevice)).status,403);
 assert(!existsSync(join(root,'saves.sqlite')));
 await stop();
 await start(true);
 assert.equal((await rawPost(alice.key,aDevice)).status,403);
 if(process.argv.includes('--legacy-recovery')){
   // Exercise the same full backup and restore lifecycle after reinstalling
   // before the first ever device enrollment. Never seed the lost key on it.
   const {id}=members.users()[0],original=alice.key;
   const ticket=members.invite({user:id,confirm:true,first:true,expectedExpires:0});
   const bound=members.auth({device:aDevice,invite:ticket.code,repair:true});
   assert(bound?.id===id&&bound.recover?.key&&bound.recover.key!==original);
   alice.key=bound.recover.key;
   assert(members.authorizedOwner(alice.key,aDevice)===fixture[0].owner);
   assert.equal((await rawPost(original,aDevice)).status,403);
 }
 await hello(alice,aDevice);
 await hello(bob,bDevice);
 const state=device(alice,aDevice);
 assert.equal(await clientState.connect(()=>true),false);
 const native={gold:5500,props:{remove:3,refresh:1,magnet:5},curLevelId:21,playedLevelIds:[1,2,3],ownCollects:[],guideRecord:{zhichiWalletV2:1}};
 const asFile=()=>Buffer.from(json({sand:native,sandSavedAtUnixMilliseconds:Date.now()})).toString('base64');
 board=asFile();
 const order=hex(16);
 const grant={id:order,target:'native'};
 const mail={owner:alice.key,extra:3,receipts:{[order]:3},native:{coins:5500,items:[3,1,5],passed:3,tickets:3,at:Date.now()}};
 state.setItem('duo_sand_mail_v1',json(mail));
 state.setItem('duo_sand_unity',json({album:json({coins:5500,items:[3,1,5],gifts:['001'],shared:1})}));
 state.setItem('duo_sand-pass-dec26',json({owner:alice.key,granted:true}));
 state.setItem('duo_sand-cloud-passes-v1',json({owner:alice.key,count:4}));
 state.setItem(slots[0],json({levels_unlocked:4}));
 state.setItem(slots[1],'opaque-save');
 assert.equal(await clientState.receipt(grant),false,'old native file must not acknowledge a new receipt');
 assert.equal(await clientState.save(),true);
 const prior=await (await rawPost(alice.key,aDevice)).json();
 assert.equal(prior.data.blade,state.getItem(slots[0]));
 assert(!prior.data.mail&&!prior.data.native);
 native.guideRecord['zhichiMail_'+order]=1;
 board=asFile();
 assert.equal(await clientState.receipt(grant),true);
 const first=await (await rawPost(alice.key,aDevice)).json();
 assert.equal(JSON.parse(first.data.mail).receipts[order],3);
 for(const k of ['mail','legacy','passes'])assert(!Object.hasOwn(JSON.parse(first.data[k]),'owner'));
 assert.equal(first.data.native,board);
 assert.equal(await clientState.receipt(grant),true);
 assert.equal((await (await rawPost(alice.key,aDevice)).json()).rev,first.rev);
 console.log('PASS disabled ACL, fresh enrollment, client + WSS + HTTPS, delayed Unity receipt, replay and independent blade saves');
 const gift=hex(16);
 state.setItem('duo_sand_world',json({album:json({coins:600,won:[1],mail:[gift]})}));
 assert.equal(await clientState.receipt({id:gift,target:'recovery'}),true);
 clientState.disconnect();
 assert.equal(await clientState.connect(()=>true),false);
 assert.equal(seen.at(-1).request.head,true);
 clientState.disconnect();
 const stored=board;
 assert.deepEqual((await (await rawPost(bob.key,bDevice)).json()).data,{});
 const id=members.check(alice.key,aDevice);
 const offer=members.invite({user:id,confirm:true}),replacement=hex(32);
 assert.equal(members.auth({invite:offer.code,device:replacement}).id,id);
 assert.equal((await rawPost(alice.key,aDevice)).status,403);
 await stop();await start(true);
 const fresh=device(alice,replacement,true);
 assert.equal(await clientState.connect(()=>true),true);
 assert.equal(fresh.getItem(slots[0]),state.getItem(slots[0]));
 assert.equal(fresh.getItem(slots[1]),state.getItem(slots[1]));
 assert.deepEqual(JSON.parse(fresh.getItem('duo_sand_mail_v1')),mail);
 assert.equal(board,stored);
 assert.equal(JSON.parse(fresh.getItem('duo_sand-cloud-passes-v1')).owner,alice.key);
 assert.equal(fresh.getItem('duo_sand_world'),state.getItem('duo_sand_world'));
 console.log('PASS recovery grants, metadata-only reconnect, revocation, isolated user, process restart and fresh-device restore')
}finally{
 clientState?.disconnect();await stop();rmSync(root,{recursive:true,force:true})
}
