import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {voicePlans,mountVoice} from '../web/day-voice.js';

assert.deepEqual(voicePlans('上午九点半出门，下午三点买牛奶，晚上八点一刻看电影。'),['出门 09:30','买牛奶 15:00','看电影 20:15']);
assert.deepEqual(voicePlans('中午十一点，吃饭；取件 14：50。晚上八点三刻喝水'),['吃饭 11:00','取件 14:50','喝水 20:45']);
assert.deepEqual(voicePlans('起床早上七点零五分，十二点十分散步，凌晨十二点半写信'),['起床 07:05','散步 12:10','写信 00:30']);
assert.deepEqual(voicePlans('跑步 3.5 公里、购物\n看书；去三点五公里外。'),['跑步 3.5 公里','购物','看书','去三点五公里外']);
assert.deepEqual(voicePlans('午餐 24:17，取件 15:75，明天见。'),['午餐 24:17','取件 15:75','明天见']);
assert.deepEqual(voicePlans('买一点牛奶，一点儿甜点，做一点运动'),['买一点牛奶','一点儿甜点','做一点运动']);
assert.deepEqual(voicePlans('七点零五出门，下午２点２０开会。看书，晚上九点'),['出门 07:05','开会 14:20','看书 21:00']);
assert.deepEqual(voicePlans('下午3:00-3:30阅读'),['下午3:00-3:30阅读']);
assert.deepEqual(voicePlans('，。  '),[]);

const plans=[],notices=[],ops=[];
const win=new EventTarget();
let mutate;
win.MutationObserver=class{
 constructor(fn){mutate=fn}
 observe(){}
 disconnect(){mutate=null}
};
const handlers=new Map(),speech={};
let field={value:'保留之前输入的文字'};
const button=day=>({
 dataset:{day},
 closest(q){return q==='[data-day]'||q==='[data-day="'+day+'"]'?this:null},
 setAttribute(k,v){this[k]=v}
});
const mic=button('mic'),add=button('add');
const root={
 ownerDocument:{defaultView:win},
 querySelector(q){
  if(q==='#day-item')return field;
  if(q==='#day-speech')return speech;
  if(q==='[data-day="mic"]')return mic;
 },
 addEventListener(k,v,capture){assert(capture);handlers.set(k,v)},
 removeEventListener(k,v,capture){assert(capture);assert.equal(handlers.get(k),v);handlers.delete(k)}
};
function dispatch(type,target=add,props={}){
 let taken=false;
 handlers.get(type)({target,type,detail:1,pointerId:1,button:0,clientY:100,clientX:5,
   preventDefault(){},stopImmediatePropagation(){taken=true},...props});
 return taken
}
let bridge=true;
const close=mountVoice(root,(op,id)=>{ops.push({op,id});return bridge},v=>plans.push(v),v=>notices.push(v));
function emit(state,text='',id=ops.at(-1).id){
 win.dispatchEvent(new CustomEvent('duoDay',{detail:{type:'voice',state,text,id}}))
}
// A tap on + still belongs to the ordinary editor.
dispatch('pointerdown');dispatch('pointerup');
assert(!dispatch('click'));assert(!ops.length);
assert(dispatch('click',mic));assert.equal(ops.at(-1).op,'start');
assert.equal(mic['aria-pressed'],'true');
emit('permission');emit('starting');emit('listening');emit('partial','下午三点读书');
assert.match(speech.textContent,/下午三点读书/);
assert(!plans.length);
assert(dispatch('click',mic));assert.equal(ops.at(-1).op,'stop');
emit('result','下午三点读书，晚上七点健身');
emit('result','迟到的重复回调');
assert.deepEqual(plans,[['读书 15:00','健身 19:00']]);
assert(speech.hidden);
assert.equal(mic['aria-pressed'],'false');
assert.equal(field.value,'保留之前输入的文字');
dispatch('pointerdown');await wait(405);
assert.equal(ops.at(-1).op,'hold');
emit('listening');emit('result','不要发布');
assert.equal(plans.length,1);
dispatch('pointermove',add,{clientY:23});
assert.match(speech.textContent,/松开取消/);
dispatch('pointerup');
assert.equal(ops.at(-1).op,'cancel');
assert(dispatch('click'));
assert.equal(plans.length,1);
dispatch('pointerdown');await wait(405);
dispatch('pointerup');assert.equal(ops.at(-1).op,'stop');
assert(dispatch('click'));emit('result','洗衣');
assert.deepEqual(plans.at(-1),['洗衣']);
dispatch('pointerdown');await wait(405);
emit('result','散步');dispatch('pointerup');
assert.deepEqual(plans.at(-1),['散步']);
assert(!dispatch('click',add,{detail:0})); // pressing Enter in the editor
dispatch('click',mic);
const old=ops.at(-1).id;
field={};mutate();
assert.equal(ops.at(-1).op,'cancel');
dispatch('click',mic);emit('result','旧草稿',old);
assert.equal(plans.length,3);
emit('error','麦克风正忙');
assert.equal(notices.at(-1),'麦克风正忙');
dispatch('click',mic);emit('external');emit('cancel');
assert(speech.hidden);
dispatch('click',mic);dispatch('keydown',mic,{key:'Escape'});
assert.equal(ops.at(-1).op,'cancel');
bridge=false;dispatch('click',mic);assert.match(notices.at(-1),/安卓/);
bridge=true;dispatch('click',mic);close();
assert(!handlers.size);assert(!mutate);assert.equal(ops.at(-1).op,'cancel');
emit('result','已经关闭的编辑器');
assert.equal(plans.length,3);
console.log('Day dictation: Chinese times, tap, hold, swipe cancel, stale callbacks and cleanup passed');
