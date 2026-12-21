import {bot,step,view,create,input} from './flash/state.js';
import {draw,touch,dispose} from './flash/screen.js';
export default {
 id:'papa',name:'老爹汉堡店历险记',tagline:'穿过美食世界，救出被困的伙伴',genre:'冒险',accent:'#ffce78',duration:'原版 · 单人',
 stage:[700,416],landscape:true,adaptive:true,flash:true,single:true,coop:false,
 rules:["点击画面中的继续、开始，选存档和角色。出现姓名框时可直接点确认继续。", "摇杆移动或爬梯，按住跳跃能跳得更高。点攻击挥动武器，也能踩晕敌人。", "救出同伴可解锁不同能力。进度分存档位保存在本机，请保留默认按键。"],
 hint:'摇杆移动或爬梯，按住跳跃能跳得更高。点攻击挥动武器，也能踩晕敌人。',create,step,view,bot,input,dispose,
 draw:(c,s,fx)=>draw('papa',c,s,fx),
 touch:(s,e,fx)=>touch('papa',s,e,fx)
}
