import {bot,step,view,create,input} from './flash/state.js';
import {draw,touch,dispose} from './flash/screen.js';
export default {
 id:'blade',name:'双刃战士',tagline:'两位勇士背靠背，闯过神话世界的十二道险关',genre:'动作',coop:true,landscape:true,adaptive:true,flash:true,accent:'#f5b450',
 duration:'原版 · 12 关',
 rules:[
  '片头后自动加入。若停在菜单，房主点「开始游戏」，两人依次点攻击加入，再由房主点右下角「开始游戏」。在地图上点亮起的关卡即可开战。',
  '房主是一号，搭档是二号。左手落指处就是摇杆中心，抬手后再按可换中心。「按键布局」可移动待机摇杆和右侧按键，分别调节大小。',
  '蓄满能量按必杀。遇到对白点攻击继续。靠近雕像点攻击抱起，再点一次把它扔向迈达斯。',
  '三叉戟适合对准直刺。剑和斧能打到略微错开的敌人，重锤更宽，狮头锤最宽。朝着敌人挥击，刀尖差一点也有机会命中。',
  '变成金像或石像时，自己的必杀键会变成「长按挣脱」。按住直到恢复，也可反复左右拨动摇杆。被变成鸡后等一会儿就会恢复。',
  '救队友时，等倒地闪烁结束，走到队友身上点攻击，两人会平分剩余生命。',
  '手机操作使用默认键位。若曾在原作里改过键位，请在原作设置里重置双方按键。'
 ],
 hint:'金身或石化时长按挣脱，队友倒地后靠近点攻击救人。',
 create,step,view,bot,input,dispose,
 draw:(c,s,fx)=>draw('blade',c,s,fx),
 touch:(s,e,fx)=>touch('blade',s,e,fx)
}
