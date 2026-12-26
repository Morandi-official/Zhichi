import assert from 'node:assert/strict';
import {reservePasses} from '../web/games/sand-grant.js';
import {passRecipient} from '../web/friends.js';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const names=readFileSync('web/friends.js','utf8').split('const cast=')[1].split('];')[0]+']';
const cast=runInNewContext(names);
for(const [name,day,ok] of [[cast[7][0],25,true],[cast[0][2],26,true],[cast[7][1],25,false],[cast[7][0],24,false]]){
 const state={self:{key:'0'.repeat(32),name},life:{bond:{recent:[{id:'watch',day:'2026-12-'+day,seconds:120}]}}};
 const check=()=>reservePasses(k=>state[k],(k,v)=>state[k]=v,passRecipient);
 assert.equal(check(),ok);
 state.self.name=cast[0][2];state.life.bond.recent[0].day=ok?'2026-12-27':'2026-12-25';
 assert.equal(check(),ok);
 state.self.key='1'.repeat(32);assert.equal(check(),false)
}
const host=readFileSync('web/sand/host.js','utf8');
for(const legacy of [false,true])for(const seed of [null,0,241,5200]){
 const world='duo_sand_world';
 const rows={};
 if(seed!=null)rows[world]=JSON.stringify({album:JSON.stringify({shared:1,coins:seed,items:[0,19,2],won:[1,2,4]})});
 for(const hash of ['#world','','#world']){
  const w={localStorage:{getItem:k=>rows[k],setItem:(k,v)=>rows[k]=v},Duo:{oldSandWallet:()=>legacy},location:{hash},addEventListener(){}};
  w.window=w;runInNewContext(host,w);
  const album=JSON.parse(JSON.parse(rows[world]).album);
  assert.equal(album.coins,seed===null?5200:seed+(legacy?4680:0));
  if(seed!==null){assert.deepEqual(album.items,[0,19,2]);assert.deepEqual(album.won,[1,2,4])}
 }
}
console.log('Pass qualification, account binding and compatibility wallet upgrade passed.');
