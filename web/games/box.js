import {bot,step,view,create,input} from './flash/state.js';
import {draw,touch,dispose} from './flash/screen.js';
export default {
 id:'box',name:'僵尸危机 3',tagline:'守住街角，在包围圈里杀出一条路',genre:'射击',accent:'#ff987b',duration:'原版 · 双人',
 stage:[640,480],landscape:true,adaptive:true,flash:true,single:false,coop:true,
 rules:["单人选「单人生存」。联机时房主选「双人合作」或「双人对决」，再选场地。", "摇杆移动并瞄准，手枪点按射击，自动武器可长按。点切换键换武器。", "房主负责菜单与暂停，队友控制二号角色。请保留原作默认键位，避免触控失效。"],
 hint:'摇杆移动并瞄准，手枪点按射击，自动武器可长按。点切换键换武器。',create,step,view,bot,input,dispose,
 draw:(c,s,fx)=>draw('box',c,s,fx),
 touch:(s,e,fx)=>touch('box',s,e,fx)
}
