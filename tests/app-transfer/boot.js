(()=>{
const endpoint='wss://127.0.0.1:PORT/v1/play';
window.__PLAY_HOST__=endpoint;
const s=sessionStorage,count=k=>s[k]=1+(+s[k]||0);
const key='fixture-profile';
const state=JSON.parse(localStorage.getItem(key)||'{}');
const update=()=>localStorage.setItem(key,JSON.stringify(state));
if(!state.device){
 state.device=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
 state.records={};state.offline=false;state.restorePending=false;
 update()
}
count('boot');
const cap='token'+s.boot;
let issued=false;
const check=t=>{if(t!==cap||!issued)throw Error('stale bridge')};
window.sandFixture=o=>{state.sand=o;update()};
window.DuoProfile={
 open(t){if(t!==cap||issued)throw Error('cap');issued=true;return JSON.stringify(state.records)},
 installation(t,op,row){
  check(t);
  if(op==='open')return JSON.stringify(state);
  if(op==='deny'){state.offline=false;update();return 'ok'}
  if(op==='allow'||op==='repair'){
   if(op==='repair'&&s.failSave){delete s.failSave;return ''}
   state.records.self=row;state.owner=row;state.offline=true;state.restorePending=op==='repair';update();return 'ok'
  }
  throw Error('unknown op')
 },
 save(t,k,v){check(t);state.records[k]=v;update();return true},
 sandArchive(t,op,body){
  check(t);
  if(op==='read')return JSON.stringify(state.sand?{ok:true,...state.sand}:{ok:true,empty:true});
  if(op==='restore'){
   const o=JSON.parse(body);if(state.sand&&state.sand.data!==o.data)return '{"ok":false,"error":"occupied"}';
   const restored=!state.sand;state.sand=o;update();return JSON.stringify({ok:true,restored})
  }
  throw Error('unknown archive op')
 }
};
window.Duo={
 landscape(){},
 reopenProfile(t){
  check(t);
  if(!state.offline||!state.owner||state.owner.slice(1)!==state.records.self.slice(1))throw Error('unauthorized');
  count('reopen');
  if(s.blockReload){delete s.blockReload;return true}
  setTimeout(()=>location.reload(),80);
  return true
 }
};
window.WebSocket=class extends WebSocket{
 constructor(url,...args){
  if(!url.startsWith('wss://127.0.0.1:PORT/'))throw Error('non-local socket');
  super(url,...args);
  if(url===endpoint)this.addEventListener('message',ev=>{
   if(typeof ev.data!=='string')return;
   const m=JSON.parse(ev.data);count('got_'+m.t);
   if(s.drop&&m.t==='recover'){
    delete s.drop;ev.stopImmediatePropagation();this.close(1000,'lost')
   }
  })
 }
 send(data){
  if(this.url===endpoint&&typeof data==='string'){
   const m=JSON.parse(data);count('sent_'+m.t);
   if(m.invite)count('invites')
  }
  return super.send(data)
 }
};
const real=window.fetch;
window.fetch=async function(url,opt){
 if(typeof url==='string'&&url.endsWith('/v1/saves')){
  const m=JSON.parse(opt.body);count('save_'+m.op);
  if(s.failCloud&&m.op==='read'){delete s.failCloud;throw Error('offline')}
 }
 return real.call(this,url,opt)
};
window.addEventListener('duoAuthorized',()=>count('accepted'));
})();
