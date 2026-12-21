import {bot,step,view,create,input} from './flash/state.js';
import {draw,touch,dispose} from './flash/screen.js';
export default {
 id:'box',name:'僵尸危机 3',tagline:'守住街角，在包围圈里杀出一条路',genre:'射击',accent:'#ff987b',duration:'原版 · 双人',
 stage:[640,480],landscape:true,adaptive:true,flash:true,single:false,coop:true,
 rules:[
  "单人选「单人生存」。联机时房主选「双人合作」或「双人对决」，再选场地。两人分别控制自己的武器。",
  "摇杆移动并瞄准，手枪点射，自动武器可长按。拾取弹药后点上一武器或下一武器，松开才切换。没有弹药的武器会跳过。",
  "手雷按住射击、松手投出，炸药点射击放置，再点一次引爆。换武器后重新按射击。",
  "合作时一人倒下会在附近安全处自动复活，队友可移动并清理周围。两人一起倒下才结束。由房主暂停，保留默认键位。"
],
 hint:'松开切换武器，手雷松手投出，炸药再点引爆。',create,step,view,bot,input,dispose,
 draw:(c,s,fx)=>draw('box',c,s,fx),
 touch:(s,e,fx)=>touch('box',s,e,fx)
}
