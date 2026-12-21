import {bot,step,view,create,input} from './flash/state.js';
import {draw,touch,dispose} from './flash/screen.js';
export default {
 id:'papa',name:'老爹汉堡店历险记',tagline:'穿过美食世界，救出被困的伙伴',genre:'冒险',accent:'#ffce78',duration:'原版 · 单人',
 stage:[700,416],landscape:true,adaptive:true,flash:true,single:true,coop:false,
 rules:[
  "选存档时可以直接点确认。选关后，选择拥有所需技能的顾客。",
  "左右跑动，上下爬梯。踩到奶酪后反复点跳跃，每次落下后再点。点下蹲可搬起或放下物品，点攻击投出。",
  "起跳先松手，在空中再点跳跃可二段跳，再按住可滑翔。贴墙下滑时点跳跃可蹬墙。空中点下蹲可重击。这些动作需要相应技能。",
  "射击时松开攻击再点。复活后先松开摇杆再移动。结算时点画面中的继续。"
],
 hint:'奶酪黏住时反复点跳跃。下蹲搬起，攻击投出。',create,step,view,bot,input,dispose,
 draw:(c,s,fx)=>draw('papa',c,s,fx),
 touch:(s,e,fx)=>touch('papa',s,e,fx)
}
