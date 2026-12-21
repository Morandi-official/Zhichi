import {create,input,view,bot,step} from './air/rules.js';
import {draw,touch,pulse,dispose} from './air/screen.js';
export default {
 id:'air',name:'飞机大战',tagline:'一起穿过弹雨，用七次选择改装战机',genre:'飞行',coop:true,landscape:false,accent:'#87e4cf',
 duration:'合作 · 8 个空域',
 hint:'拖动飞行，自动开火。靠近坠落的队友可救援。',
 rules:[
  '按住任意空白处拖动，战机会跟随手指移动并持续射击。瞄准敌机的航线，避开碰撞与敌弹。',
  '接住空投获得双发、炸弹或修理补给。点左下角炸弹清场。伙伴被击落时，在倒计时结束前飞到身边救援。',
  '每片空域的首领出现后，限时击落它。前七次过关都会暂停战斗，各自从三张强化卡选一张。强化会叠加到本局结束，倒计时结束自动选择。',
  '双人模式中两架战机共享战场。单人起飞时只有自己的战机，可以邀请朋友实时观看。'
 ],
 create,input,view,bot,step,draw,touch,pulse,dispose
}
