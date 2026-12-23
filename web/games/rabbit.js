import {bot,step,view,create,input} from './flash/state.js';
import {draw,touch,dispose} from './flash/screen.js';
import {river} from './flash/river.js';

export default {
 id:'rabbit',name:'兔子过河',tagline:'搭起木桥，接住每一只小兔子',genre:'休闲',accent:'#ffdb8c',duration:'原版 · 单人',
 stage:[river.width,river.height],landscape:true,adaptive:true,flash:true,single:true,coop:false,
 rules:[
  '点画面中的开始按钮。左右滑动画面或下方滑条，移动木板接住兔子。抬手后木板停在原处。',
  '一指按住「定板」，另一指滑动。第二根木板留在原地，第一根继续移动。松手或能量用完后，第二根会重新跟随。',
  '兔子过河后会送来彩蛋，落水会损失一颗心。接住空中的奖励，可以加宽木板、获得三倍分数或恢复爱心。'
 ],
 hint:'左右滑动接兔子，按住「定板」固定第二根木板。',create,step,view,bot,input,dispose,
 draw:(c,s,fx)=>draw('rabbit',c,s,fx),
 touch:(s,e,fx)=>touch('rabbit',s,e,fx)
}
