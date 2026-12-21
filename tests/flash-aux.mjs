import assert from 'node:assert/strict'
import {auxiliaryCode,auxiliaryHint,openGameKeyboard} from '../web/game-keyboard.js'

// The host always drives player 1 in the movie, including a second-seat host.
const moves={KeyW:'ArrowUp',KeyA:'ArrowLeft',KeyS:'ArrowDown',KeyD:'ArrowRight'}
for(const [game,controls] of Object.entries({
 blade:{KeyG:'Comma',KeyH:'Period'},ice:{KeyF:'Space'},
 box:{KeyE:'Period',KeyQ:'Comma',Space:'Slash'},papa:{},slime:{}
})){
 for(const [key,expected] of Object.entries({...moves,...controls})){
  for(const page of ['main','letters','digits']){
   assert.equal(auxiliaryCode(game,key,{page}),expected)
   assert.equal(auxiliaryCode(game,key,{page,typing:true}),key)
  }
 }
 assert.equal(auxiliaryCode(game,'Enter'),'Enter')
 assert.equal(auxiliaryCode(game,'KeyA',{solo:true,page:'letters'}),game==='box'?'ArrowLeft':'KeyA')
}
for(const page of ['main','digits','letters'])for(const code of ['Space','Slash']){
 assert.equal(auxiliaryCode('box',code,{page,solo:true}),'Slash')
 assert.equal(auxiliaryCode('box',code,{page,solo:true,typing:true}),code)
}
assert.equal(auxiliaryHint('blade','KeyG','main',false),'攻击')
assert.equal(auxiliaryHint('blade','KeyH','main',false),'跳跃')
assert.equal(auxiliaryHint('ice','KeyF','main',false),'造/破冰')
assert.equal(auxiliaryHint('box','KeyE','main',false),'下一把')
assert.equal(auxiliaryHint('papa','KeyW','main',true),'跳跃')
assert.equal(auxiliaryHint('slime','KeyS','main',true),'压扁')
for(const [i,label] of ['磁轨枪','手枪','微冲','霰弹枪','油桶','手雷','路障','地雷','火箭筒','炸药包'].entries()){
 assert.equal(auxiliaryHint('box','Digit'+i,'digits',true),label)
 assert.equal(auxiliaryHint('box','Digit'+i,'digits',false),'')
}

// Minimal input surfaces exercise the actual pointer handlers without a browser.
function surface(){
 const events=new Map()
 return {
  addEventListener(k,fn){events.set(k,fn)},
  removeEventListener(k){events.delete(k)},
  emit(type,props){events.get(type)?.({type,stopPropagation(){},...props})}
 }
}
let panel,typing=false
const stage={clientWidth:844,clientHeight:390,classList:{contains:()=>false},appendChild(node){panel=node}}
globalThis.window=surface()
globalThis.document={...surface(),getElementById:()=>stage,createElement:()=>({
 ...surface(),style:{setProperty(){}},setAttribute(){},querySelectorAll:()=>[],remove(){},
 offsetWidth:210,offsetHeight:265
})}
globalThis.getComputedStyle=()=>({getPropertyValue:()=>''})
const button=dataset=>({dataset,closest(){return this},classList:{add(){},remove(){}}})
const down=(pointerId,code)=>panel.emit('pointerdown',{pointerId,button:0,target:button({code})})
const up=pointerId=>panel.emit('pointerup',{pointerId})
const tab=set=>panel.emit('click',{target:button({set}),detail:0})
const actions=[]
const open=solo=>openGameKeyboard('box',(code,on)=>actions.push([code,on]),null,{solo,typing:()=>typing})
const close=open(false)
assert.match(panel.innerHTML,/data-code="Enter"/)
down(1,'Space');down(2,'Slash')
panel.emit('pointercancel',{pointerId:1})
assert.deepEqual(actions,[['Slash',true]])
up(2)
down(3,'KeyE');typing=true;up(3)
tab('letters');down(4,'KeyA');typing=false;up(4)
down(5,'KeyQ');tab('digits');up(5)
assert.doesNotMatch(panel.innerHTML,/霰弹枪/)
assert.deepEqual(actions.splice(0),[
 ['Slash',true],['Slash',false],['Period',true],['Period',false],
 ['KeyA',true],['KeyA',false],['Comma',true],['Comma',false]
])
down(1,'Space');window.emit('blur');up(1);close()
assert.deepEqual(actions.splice(0),[['Slash',true],['Slash',false]])
const soloClose=open(true)
tab('digits');assert.match(panel.innerHTML,/data-code="Digit3"/)
assert.match(panel.innerHTML,/<small>霰弹枪<\/small>/)
down(1,'Digit3');up(1);tab('letters');down(2,'KeyA');soloClose()
assert.deepEqual(actions,[['Digit3',true],['Digit3',false],['ArrowLeft',true],['ArrowLeft',false]])
console.log('Flash auxiliary keyboard: seat aliases, text focus, captions and touch release passed')
