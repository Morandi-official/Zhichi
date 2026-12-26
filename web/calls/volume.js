import {read,store} from '../platform.js';
// These are local playback levels. Neither is applied to the outgoing microphone
// or to the host's pre-fader copy of the Flash soundtrack.
// Only the in-call mixer uses this fader. BT and XT share explicit video
// preferences, not their defaults. Merely visiting a player never saves one.
const initial={game:65,video:100,call:100},xtDefault=65;
let media='game',videoSaved=false,videoPreset;
const levels={...initial};
for(const key of Object.keys(levels)){
 const n=read('level-'+key);
 if(Number.isInteger(n)&&n>=0&&n<=100){
  levels[key]=n;
  if(key==='video')videoSaved=true
 }
}
export const volume=kind=>levels[kind]/100;
export function volumeSliders(){
 return '<div class="duo-faders">'+['game','call'].map(k=>{
  const name=k==='game'?'游戏音量':'通话音量';
  return '<label><span>'+name+'</span><input aria-label="'+name+'" type="range" min="0" max="100" step="1" data-level="'+k+'" value="'+levels[k]+'"><output>'+levels[k]+'%</output></label>'
 }).join('')+'</div>'
}
export function mediaLabel(watching,xt=false){
 media=watching?'video':'game';
 if(watching&&!videoSaved){
  const preset=xt?xtDefault:initial.video;
  if(levels.video!==preset){
   levels.video=preset;
   videoPreset?.(preset)
  }
 }
 const label=watching?'视频音量':'游戏音量';
 for(const slider of document.querySelectorAll('#duocall input[data-level="game"],#duocall input[data-level="video"]')){
  slider.dataset.level=media;
  slider.value=levels[media];
  slider.nextElementSibling.textContent=levels[media]+'%';
  slider.setAttribute('aria-label',label);
  slider.previousElementSibling.textContent=label
 }
}
export function listenLevels(onChange){
 // A previously saved mute has no persisted unmute target. Retain the
 // old fallback instead of jumping to full volume when the user unmutes.
 const last={game:levels.game||initial.game,video:levels.video||xtDefault};
 videoPreset=v=>{last.video=v;onChange('video',volume('video'))};
 function update(k,v){
  if(!Number.isFinite(v)||v<0||v>100)return;
  if(k==='video')videoSaved=true;
  levels[k]=v;store('level-'+k,v);
  for(const input of document.querySelectorAll('input[data-level="'+k+'"]')){
   if(input.valueAsNumber!==v)input.value=v;
   input.nextElementSibling.textContent=v+'%'
  }
  if(k!=='call'&&v)last[k]=v;
  onChange(k,volume(k))
 }
 document.addEventListener('input',e=>{
  const k=e.target?.dataset?.level;
  if(k==='game'||k==='video'||k==='call')update(k,Math.round(e.target.valueAsNumber))
 });
 return step=>{
  if(!Number.isInteger(step))return;
  update(media,step===0?(levels[media]?0:last[media]):Math.max(0,Math.min(100,levels[media]+step)));
  return levels[media]
 }
}
