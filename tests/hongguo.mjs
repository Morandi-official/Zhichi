import assert from 'node:assert/strict';
import {hgId,xtId,media} from '../web/cinema-sync.js';
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
globalThis.document={};
globalThis.Duo={cinema(){},hgReady:()=>true,xtReady:()=>true,cinemaReady:()=>true};
const {Cinema}=await import('../web/cinema.js');
const sid='a'.repeat(32),packets=[];
const r={seat:1,host:0,bond:1,phase:'lobby',players:[{name:'甲',online:true},{name:'乙',online:true}]};
const create=()=>Object.assign(Object.create(Cinema.prototype),{
 room:()=>r,phone:{},link:{send:(...a)=>packets.push(a)},begin(){this.began=this.channel},
 modal(){throw Error('Unexpected dialog')},end(){this.ended=true}
});
const v={speed:1,play:true,running:true,ready:true,live:false,room:0,aid:0,cid:0,ep:0,bvid:'',ms:300};
for(const id of ['hg:123:1001:45','hg:123:1004:v1_2-a_3']){
 assert(hgId(id)&&media({...v,id}));
 for(const extra of [{cached:true},{live:true},{bvid:'other'},{ms:-20}])assert(!media({...v,id,...extra}));
}
for(const id of ['hg:12:1002:45','hg:12:1004:v1_','hg:12:1004:v1_1/2','hg:12:1001:11?token=123','hg:12:1001:11\n','hg:12:1004:'+('a'.repeat(200)),null,{}])assert(!hgId(id));
assert(!xtId('hg:123:1004:v1_2-a_3'));
const c=create();
c.event({op:'invite',app:'hg',sid},true);
assert.equal(c.product,'红果 TV');
assert.deepEqual(packets,[['cinema',{op:'accept',sid,app:'hg'}]]);
c.event({op:'start',app:'hg',sid});
assert.equal(c.began,'hg');
assert(c.accepts('hg:12:1001:2')&&!c.accepts('xhs:'+'a'.repeat(24))&&!c.accepts('live:123'));
const other=create();
other.event({op:'invite',app:'hg',sid},true);
other.event({op:'start',app:'xt',sid});
assert(other.ended&&!other.began);
const solo=create();
solo.intro('hg');
assert(solo.local&&solo.began==='hg');
const silent=create();
silent.event({op:'invite',app:'hg',sid},false);
assert(silent.ended&&!silent.began);
console.log('PASS local TV, automatic follow, stale playback, isolated channels, episode metadata');
