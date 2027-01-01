import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {fileURLToPath} from 'node:url';
import {createAdmin} from '../server/admin/console.mjs';

export const origin='https://panel.invalid';
export const immediate={mode:'now',expectedId:null,confirm:true};

// Run the real router entirely in process, including its OpenList role check.
// No listeners, accounts, app clients, external requests or production files.
export async function panel(t,notify=()=>{}){
 const dir=await mkdtemp(join(tmpdir(),'chime-test-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const account={username:'fixture',role:2,disabled:false};
 t.mock.method(globalThis,'fetch',async(url,options)=>{
   assert.equal(url.origin,'http://127.0.0.1:1');
   if(url.pathname==='/api/auth/login'){
     assert.equal(options.method,'POST');
     return Response.json({code:200,data:{token:'fixture'}});
   }
   assert.equal(url.pathname,'/api/me');
   assert.equal(options.headers.Authorization,'fixture');
   return Response.json({code:200,data:account});
 });
 const previews={clients:new Set()};
 const hub={...previews,rooms:new Map(),members:{users:()=>[]},
   gifts:{ready:Promise.resolve(false),byId:new Map(),used:new Set()}};
 const events=[],cwd=process.cwd();
 let route;
 try{
   process.chdir(fileURLToPath(new URL('../',import.meta.url)));
   route=createAdmin({origin,dir,openlist:'http://127.0.0.1:1',hub,day:{sockets:previews},previews,
     onChime:async next=>{events.push(next);await notify(next)}});
 }finally{process.chdir(cwd)}

 async function request(url,method,headers,body,encrypted=true){
   const req=Object.assign(Readable.from([body||'']),{url,method,headers,
     socket:{encrypted,remoteAddress:'127.0.0.1'}});
   const out={headers:{}};
   await route(req,{
     setHeader(key,value){out.headers[key.toLowerCase()]=value},
     writeHead(status,headers){out.status=status;for(const [k,v] of Object.entries(headers))this.setHeader(k,v)},
     end(text){out.text=text||''}
   });
   return out
 }
 let cookie='';
 async function post(action,data={},headers={},method='POST',encrypted=true){
   const r=await request('/admin/api/'+action,method,{
     host:new URL(origin).host,origin,cookie,'content-type':'application/json',
     'x-zhichi-admin':'1','sec-fetch-site':'same-origin',...headers
   },JSON.stringify(data),encrypted);
   if(r.headers['set-cookie'])cookie=r.headers['set-cookie'].split(';')[0];
   return {...r,body:JSON.parse(r.text)}
 }
 async function login(status=200){
   const r=await post('login',{username:'fixture',password:'unused'});
   assert.equal(r.status,status);
   return r.headers['set-cookie']
 }
 return {dir,path:join(dir,'new-year.json'),account,events,request,post,login}
}
