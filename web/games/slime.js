import {bot,step,view,create,input} from './flash/state.js';
import {draw,touch,dispose} from './flash/screen.js';
export default {
 id:'slime',name:'史莱姆实验室',tagline:'变形、穿行，逃出机关重重的实验室',genre:'闯关',accent:'#96ec86',duration:'原版 · 单人',
 stage:[640,480],landscape:true,adaptive:true,flash:true,single:true,coop:false,
 rules:["点画面选择开始，左侧控制移动，右边跳跃或蹲下。", "贴地钻过狭窄的管道，躲开激光。粘上液体后可向下甩掉一部分。", "通过关卡后点继续，失败可重试。可以随时邀请好友观看。"],
 hint:'贴地钻过狭窄的管道，躲开激光。粘上液体后可向下甩掉一部分。',create,step,view,bot,input,dispose,
 draw:(c,s,fx)=>draw('slime',c,s,fx),
 touch:(s,e,fx)=>touch('slime',s,e,fx)
}
