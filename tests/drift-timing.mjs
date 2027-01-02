import assert from 'node:assert/strict'
import {RaceTiming} from '../web/games/drift/timing.js'
import {Link} from '../web/relay.js'
import {PairedPerformance} from '../web/performance.js'
globalThis.window=globalThis
globalThis.CanvasRenderingContext2D=class{}
const {Session}=await import('../web/runtime.js')
const timing=new RaceTiming()
timing.receive(1,false)
timing.receive(2150,true);timing.receive(2253,true);timing.receive(2254,true)
timing.paint(2260,false);timing.touch=2262;timing.paint(2278,false)
timing.touch=2280;timing.paint(2290,true)
assert.deepEqual(timing.report(),{gSnapGap:103,gBurstN:1,gLateN:1,gStopMs:12,gInputMs:16,gInputMax:16,gInputP95:16,gInputN:1})
timing.receive(2274,true)
assert.deepEqual(timing.report(),{gSnapGap:20,gBurstN:0,gLateN:0,gStopMs:0})
const room={seat:0,round:9,phase:'play',game:'drift',players:[{online:true},{online:true}]}
const s=new Session({id:'drift'},{...room},{prefs:{}})
s.perfActive=true;assert(s.raceTime)
s.perfActive=false;assert.equal(s.raceTime,null)
assert.deepEqual(s.perfSample(),{})
const solo=new Session({id:'drift'},{...room,solo:true},{prefs:{}})
solo.perfActive=true;assert(!solo.raceTime)
for(const supported of [true,false]){
 const msgs=[]
 const link={ws:{readyState:1,bufferedAmount:0},hello:true,send:(t,d)=>{msgs.push(d);return true}}
 const pd=new PairedPerformance({link,enabled:()=>true,permitted:()=>true,room:()=>room,session:()=>s,live:{},cinema:{},phone:{},quality:()=>'auto',eco:()=>false})
 pd.ready=true;pd.race=supported
 pd.check(10)
 s.raceTime.receive(10,true);s.raceTime.receive(208,true)
 pd.check(2200)
 assert.equal(msgs.length,1)
 assert.equal(msgs[0].data.gSnapGap,supported?198:undefined)
 assert.equal(msgs[0].data.gLateN,supported?1:undefined)
 pd.reset();assert(!s.raceTime)
}
let t=10000
Object.defineProperty(globalThis,'performance',{value:{now:()=>t},configurable:true})
for(const [game,why,allowed] of [['drift',true,1],['drift',false,0],['air',true,0],['blade',true,0]]){
 let tries=0
 const l=Object.assign(Object.create(Link.prototype),{scope:{game,phase:'play'},connect:()=>tries++,match:true,hello:true,ev:{signal(){}},tries:0})
 l.retry(why);await Promise.resolve()
 assert.equal(tries,allowed)
 l.scope={game,phase:'play'};l.match=l.hello=true
 l.retry(why);await Promise.resolve()
 assert.equal(tries,allowed,'no rapid retry loop')
}
console.log('PASS paired-only counters, old-service negotiation, immediate race recovery and cooldown')
