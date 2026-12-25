import assert from 'node:assert/strict';
import {profileStore} from '../web/profile-store.js';

const values=new Map(),disk={},writes=[];
let denied=false,quota=false;
const storage={
 getItem(k){if(denied)throw Error('denied');return values.get(k)??null},
 setItem(k,v){if(quota||denied)throw Error('quota');values.set(k,v)},
 removeItem(k){if(quota||denied)throw Error('quota');values.delete(k)}
};
const launch=()=>profileStore(()=>storage,{records:{...disk},save(k,v){
 writes.push(k);disk[k]=v;return true
}});
const old={avatar:14,name:'小桶',key:'ab'.repeat(16)},edit={...old,avatar:17,name:'一起玩'};
values.set('duo_self',JSON.stringify(old));
let app=launch();
assert.deepEqual(app.read('self'),old);
assert.deepEqual(launch().read('self'),old);
assert.deepEqual(writes,['self']);
assert.equal(app.store('self',edit),true);
assert.equal(app.store('prefs',{perf:false,haptic:true}),true);
assert.equal(app.store('favorites',['sand']),true);
assert.equal(app.store('level-game',0),true);
const life={games:{rabbit:{count:7}},xp:402,badges:[1],avatars:[17]};
app.store('life',{...life,recent:['net-private-room'],last:{ref:'net-private-room'}});
for(const key of ['room','leave','slot_ice','sand_save','debug','constructor','__proto__']){
 app.store(key,'private-room');
 assert.equal(app.read(key),'private-room')
}
assert(!JSON.stringify(disk).includes('private-room'));
values.clear();
denied=true;
app=launch();
assert.deepEqual(app.read('self'),edit);
assert.deepEqual(app.read('prefs'),{perf:false,haptic:true});
assert.deepEqual(app.read('life'),life);
assert.deepEqual(app.read('favorites'),['sand']);
assert.equal(app.read('level-game'),0);
denied=false;
app=launch();
assert.deepEqual(app.read('self'),edit);
assert.deepEqual(JSON.parse(values.get('duo_self')),edit);
for(const corrupt of ['{', '{"key":"invalid"}','null']){
 values.set('duo_self',corrupt);
 assert.deepEqual(launch().read('self'),edit)
}
quota=true;
assert.equal(app.store('self',old),true);
assert.deepEqual(launch().read('self'),old);
assert.deepEqual(JSON.parse(values.get('duo_self')),edit);
assert.equal(app.store('room','private-room'),false);
quota=false;
assert.deepEqual(launch().read('self'),old);
assert.deepEqual(JSON.parse(values.get('duo_self')),old);
values.set('duo_self',JSON.stringify(edit));
assert.deepEqual(launch().read('self'),edit);
values.clear();
assert.deepEqual(launch().read('self'),edit);
assert.equal(launch().store('favorites',null),true);
assert.deepEqual(launch().read('favorites',[]),[]);
let opened=0,removed=false;
globalThis.location=new URL('https://appassets.androidplatform.net/ui/index.html');
globalThis.window={top:{},DuoProfile:{open(){opened++;assert(removed);return JSON.stringify(disk)}}};
globalThis.document={querySelector:()=>({content:'one-shot',remove:()=>{removed=true}})};
values.clear();
assert.equal(profileStore(()=>storage).read('self'),null);
assert.equal(opened,0);
window.top=window;
location.pathname='/ui/flash/runtime.html';
assert.equal(profileStore(()=>storage).read('self'),null);
assert.equal(opened,0);
location.pathname='/ui/index.html';
assert.deepEqual(profileStore(()=>storage).read('self'),edit);
assert.equal(opened,1);
console.log('Profile migration, restore, permissions, quota, stale edits, privacy and frame isolation passed');
