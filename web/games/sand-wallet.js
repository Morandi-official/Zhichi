// Unity is the authority for its own progress. During redemption
// only the local mirror is writable. A single durable baseline
// lets a restart distinguish an uncommitted change from a lost callback.
export const key='duo_sand_unity';
export function snapshot(data){
 return Array.isArray(data)&&data.length===6&&data.every((v,i)=>
  Number.isSafeInteger(v)&&v>=0&&v<=[9999999,99999,99999,99999,2500,2][i])
}
const valid=pair=>Array.isArray(pair)&&pair.length===2&&pair.every((v,i)=>
 Number.isSafeInteger(v)&&v>=0&&v<=(i?99999:9999999));
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
export class SandLedger{
 constructor(storage){this.storage=storage}
 load(){
  const raw=this.storage.getItem(key);
  if(!raw)return {shared:1,gifts:[]};
  const state=JSON.parse(JSON.parse(raw).album);
  if(state?.shared!==1||!Array.isArray(state.gifts)||!valid([state.coins,state.items?.[2]])||
    (state.base!=null&&!valid(state.base)))throw Error('invalid sand ledger');
  return state
 }
 save(state){
  this.storage.setItem(key,JSON.stringify({album:JSON.stringify(state)}))
 }
 begin(view){
  if(!snapshot(view))throw Error('missing balance');
  const state=this.load();
  if(state.base)throw Error('pending transfer');
  state.base=[view[0],view[3]];state.coins=view[0];state.items=view.slice(1,4);
  this.save(state);return state
 }
 async settle(view,commit){
  const state=this.load();
  if(!snapshot(view))return false;
  if(!state.base)return true;
  const now=[view[0],view[3]],desired=[state.coins,state.items[2]];
  if(!same(state.base,desired)&&!same(now,desired)){
   if(!same(now,state.base))return false;
   const result=await commit(...state.base,...desired);
   if(!snapshot(result)||!same([result[0],result[3]],desired))return false
  }
  // Never clear a journal changed by a newer scene.
  const reread=this.load();
  if(!reread.base||!same(reread.base,state.base)||!same([reread.coins,reread.items[2]],desired))return false;
  delete reread.base;this.save(reread);return true
 }
}

export function walletPort(host,token){
 let ticket=0,closed=false,mail=false;
 const waiting=new Map();
 const deliver=window.duoSandWallet=(id,n,data,version)=>{
  if(id!==token||closed)return;
  if(version===1&&waiting.has(n))mail=true;
  waiting.get(n)?.(data)
 };
 function send(op,...args){
  if(closed)return Promise.resolve(null);
  const n=++ticket;
  return new Promise(resolve=>{
   const finish=data=>{clearTimeout(timer);waiting.delete(n);resolve(data)};
   const timer=setTimeout(()=>finish(null),2400);
   waiting.set(n,data=>{
    const extended=op==='brief'||op.startsWith('mail:');
    const valid=extended?Array.isArray(data)&&data.length===7&&snapshot(data.slice(0,6))&&
     Number.isInteger(data[6])&&data[6]>=0&&data[6]<=10000:snapshot(data);
    finish(valid?data:null)
   });
   try{host.sandWallet(token,n,op,...(args.length?args:[0,0,0,0]))}
   catch{finish(null)}
  })
 }
 return {send,get mail(){return mail},passes(count){
  if(!closed&&Number.isInteger(count)&&count>0&&count<=10000)host.sandWallet(token,0,'passes',count,0,0,0)
 },block(on){
  if(!closed)host.sandWallet(token,++ticket,on?'block':'touch',0,0,0,0)
 },close(){
  closed=true;
  if(window.duoSandWallet===deliver)delete window.duoSandWallet;
  for(const finish of waiting.values())finish(null)
 }}
}
