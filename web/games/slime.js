import {bot,step,view,create,input} from './flash/state.js';
import {draw,touch,dispose} from './flash/screen.js';
export default {
 id:'slime',name:'史莱姆实验室',tagline:'变形、穿行，逃出机关重重的实验室',genre:'闯关',accent:'#96ec86',duration:'原版 · 单人',
 stage:[640,480],landscape:true,adaptive:true,flash:true,single:true,coop:false,
 rules:[
  "左手控制左右移动，右侧点跳跃，长按能跳得更高。按住压扁可钻窄缝、推动黏液，也会失去额外体型。",
  "撞墙前先吸收黏液到满格，保持体型横向助跑。重力反转后仍点跳跃。分裂后两只一起移动，需同时抵达出口。",
  "遇险后自动复活，过关后自动进入下一关。最后一关要冲出顶部。暂停或画质设置打开后，点恢复返回。"
],
 hint:'满格助跑撞墙，压扁会缩小。分裂后一起到出口。',create,step,view,bot,input,dispose,
 draw:(c,s,fx)=>draw('slime',c,s,fx),
 touch:(s,e,fx)=>touch('slime',s,e,fx)
}
