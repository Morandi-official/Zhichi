import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindDayHold} from '../web/day-voice.js';

class HoldButton extends EventTarget {
 ownerDocument=Object.assign(new EventTarget(),{defaultView:new EventTarget()});
 capture=null;
 setPointerCapture(id){assert.equal(this.capture,null);this.capture=id}
 hasPointerCapture(id){return this.capture===id}
 releasePointerCapture(id){assert.equal(this.capture,id);this.capture=null}
}
const b=new HoldButton(),doc=b.ownerDocument,win=doc.defaultView;
const emit=(type,props={},target=b)=>{
 const event=new Event(type,{cancelable:true});
 Object.assign(event,{pointerId:42,isPrimary:true,button:0,clientY:500},props);
 target.dispatchEvent(event);
 return event.defaultPrevented
};
const ops=[];
let enabled=true;
const handle=bindDayHold(b,{
 start(){ops.push('start');return enabled},
 preview(cancel){ops.push(cancel?'discard':'keep')},
 end(cancel){ops.push(cancel?'cancel':'stop')}
});
function check(...events){
 assert.deepEqual(ops.splice(0),events);
 assert.equal(b.capture,null)
}
emit('click');emit('pointerdown',{isPrimary:false});emit('pointerdown',{button:2});
check();
enabled=false;
assert(emit('pointerdown'));emit('pointerup');check('start');
enabled=true;
assert(emit('pointerdown'));assert.equal(b.capture,42);
emit('pointerdown',{pointerId:31});
emit('pointerup',{pointerId:31});
emit('pointermove',{clientY:451});
emit('pointerup');emit('lostpointercapture');emit('click');
check('start','stop');
emit('pointerdown');emit('pointermove',{clientY:443});
emit('pointermove',{clientY:450});emit('pointerup',{clientY:442});
check('start','discard','cancel');
emit('pointerdown');emit('pointermove',{clientY:410});
emit('pointermove',{clientY:485});emit('pointerup');
check('start','discard','keep','stop');
emit('pointerdown');emit('pointerup',{clientY:390});check('start','discard','cancel');
for(const [e,t] of [['pointercancel',b],['lostpointercapture',b],['blur',win],['pagehide',win],['visibilitychange',doc]]){
 emit('pointerdown');doc.hidden=true;emit(e,{},t);doc.hidden=false;
 emit('pointerup');check('start','cancel')
}
emit('pointerdown');handle.clear();emit('pointerup');check('start');
emit('keydown',{key:'Enter'});emit('keydown',{key:'Enter',repeat:true});emit('keyup',{key:'Enter'});
check('start','stop');
emit('keydown',{key:' '});emit('blur');emit('keyup',{key:' '});check('start','cancel');
assert(emit('contextmenu'));
emit('pointerdown');handle.destroy();emit('pointerup');emit('pointerdown');check('start');
assert(!emit('contextmenu'));
const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
assert(!source('web/day.js').includes('转文字'));
assert(!source('android/src/cn/twoplay/arcade/MainActivity.java').includes('case "voice":'));
assert(!source('android/AndroidManifest.xml').includes('RECOGNIZE_SPEECH'));
assert(!source('android/src/cn/twoplay/arcade/DayVoice.java').includes('SpeechRecognizer'));
console.log('PASS hold/release, slide cancel / return, interruption, duplicate input, keyboard, teardown, no dictation');
