// Synthetic replicas only. Exercise the same identity selection as a cold
// startup, including progress.js reading life before the app reads self.
import assert from 'node:assert/strict';
import {profileStore} from '../web/profile-store.js';
import {reservePasses} from '../web/games/sand-grant.js';
import {heroName} from '../web/friends.js';

const fresh=Symbol('first installation');
const original={name:heroName(6),avatar:6,key:'1'.repeat(32)};
const sameName={...original,key:'2'.repeat(32)};
const changed={...original,name:'自选昵称',avatar:12};
const row=v=>'0'+JSON.stringify(v);
const slot='appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged1';
function test({local,backup,broken=false,quota=false,noBridge=false,unavailable=false}={}){
 const saved=new Map([[slot,'test-only:4']]);
 if(local!==undefined)saved.set('duo_self',typeof local==='string'?local:JSON.stringify(local));
 const disk=backup===undefined?{}:{self:backup};
 const storage={
  getItem(k){if(broken)throw Error('read error');return saved.get(k)??null},
  setItem(k,v){if(quota||broken)throw Error('quota');saved.set(k,v)},
  removeItem(k){if(quota||broken)throw Error('quota');saved.delete(k)}
 };
 function launch(){
  return profileStore(()=>storage,noBridge?null:unavailable?{unavailable:true}:{
   records:{...disk},save(k,v){disk[k]=v;return true}
  })
 }
 return {saved,disk,launch}
}
for(const local of [undefined,original,sameName,{...sameName,name:'旧副本'},{key:original.key},'{',null,
  {...original,name:''},{...original,avatar:20},{...original,avatar:-1}]){
 const {saved,disk,launch}=test({local,backup:row(original)});
 const app=launch();
 assert.deepEqual(app.read('self'),original);
 assert.deepEqual(JSON.parse(saved.get('duo_self')),original);
 assert.deepEqual(JSON.parse(disk.self.slice(1)),original);
 assert.equal(app.store('self',sameName),false);
 assert.equal(app.store('self',null),false);
 assert.equal(app.store('self',{key:original.key}),false);
 assert.deepEqual(launch().read('self'),original);
 assert.equal(app.store('self',changed),true);
 assert.deepEqual(launch().read('self'),changed);
 assert.equal(saved.get(slot),'test-only:4')
}
{
 const {disk,saved,launch}=test({local:sameName,backup:row(original)});
 disk.life=row({xp:730,games:{blade:{count:8}}});
 saved.set('duo_life',JSON.stringify({xp:10,games:{}}));
 const upgraded=launch();
 assert.equal(upgraded.read('life').xp,730);
 assert.deepEqual(upgraded.read('self'),original);
 assert.equal(JSON.parse(disk.life.slice(1)).xp,730)
}
for(const backup of [undefined,null,'0null','0{',row({key:sameName.key}),row({...sameName,avatar:100})]){
 const {disk,launch}=test({local:original,backup});
 assert.deepEqual(launch().read('self'),original);
 assert.deepEqual(JSON.parse(disk.self.slice(1)),original)
}
for(const opts of [{broken:true},{unavailable:true},{backup:null},{backup:'0{'},{local:'{'},{local:null}]){
 const {launch,disk,saved}=test(opts),app=launch();
 const snapshot=JSON.stringify([[...saved],disk]);
 assert.equal(app.read('self',fresh),null);
 assert.equal(app.store('self',sameName),false);
 assert.equal(reservePasses(app.read,app.store,()=>true),false);
 assert.equal(JSON.stringify([[...saved],disk]),snapshot)
}
for(const field of ['duo_life','duo_sand-pass-dec26','duo_sand-cloud-passes-v1']){
 const {launch,saved}=test();
 saved.set(field,'{}');
 assert.equal(launch().read('self',fresh),null)
}
for(const noBridge of [true,false]){
 const {launch}=test({noBridge});
 const app=launch();
 assert.equal(app.read('self',fresh),fresh);
 assert(app.store('self',original));
 assert.deepEqual(launch().read('self'),original)
}
{
 const {launch}=test({quota:true,noBridge:true});
 assert.equal(launch().store('self',original),false)
}
assert.deepEqual(test({broken:true,backup:row(original)}).launch().read('self'),original);
assert.deepEqual(test({unavailable:true,local:original}).launch().read('self'),original);
assert.deepEqual(test({local:changed,backup:row(original)}).launch().read('self'),changed);
assert.deepEqual(test({local:changed,backup:'1'+JSON.stringify(original)}).launch().read('self'),original);

globalThis.location=new URL('https://appassets.androidplatform.net/ui/index.html');
globalThis.window={DuoProfile:{open:()=>''}};
window.top=window;
globalThis.document={querySelector:()=>null};
const empty=()=>({getItem:()=>null,setItem(){throw Error('unexpected write')}});
assert.equal(profileStore(empty).read('self',fresh),null);
document.querySelector=()=>({content:'invalid',remove(){}});
assert.equal(profileStore(empty).read('self',fresh),null);
delete window.DuoProfile;
document.querySelector=()=>null;
assert.equal(profileStore(empty).read('self',fresh),fresh);
console.log('Profile identity: startup, conflicting owners, same-name isolation, missing bridge, invalid replicas, edits and Blade marker passed');
