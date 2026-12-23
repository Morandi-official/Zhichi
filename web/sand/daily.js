import {prices,bundles,supplies} from './prices.js';

// Same packs as shopSHCfg. Ad slots use the regular shop's coin prices.
// Skip the ad for coins, and offer one half-price deal per restock.
const tools=['消除道具','打乱道具','磁铁道具'];
const artwork=['remove','refresh','magnet'];
const tool=(slot,count)=>({slot,count,label:tools[slot],art:artwork[slot],
 price:(count===3?bundles:prices)[slot]});
const singles=tools.map((_,i)=>tool(i,1)),packs=tools.map((_,i)=>tool(i,3));
const [energy,ten,twenty,thirty]=supplies.map((price,i)=>i
 ?{minutes:i*10,price,label:'无限体力',art:'infinite'}
 :{minutes:0,price,label:'体力',art:'health'});
const featured=[packs[1],packs[2],thirty,packs[0]];
const quick=[ten,energy,...singles];
const stock=[singles[1],singles[2],packs[0],twenty,packs[2],packs[1],singles[0],thirty,energy,ten];
const period=20; // 4 featured packs, 5 quick buys, 10 regular packs.
const rerollCost=Math.floor(Math.min(...prices)/4);
function offers(cycle){
 const result=[featured[cycle%featured.length],quick[cycle%quick.length],quick[(cycle+1)%quick.length]];
 for(let i=cycle;result.length<6;i++){
  const item=stock[i%stock.length];
  if(!result.includes(item))result.push(item)
 }
 return result
}

// Count local calendar days, including short/long days after a clock change.
// Only save rotation and purchase bits. Never load prices or rewards from a save.
function localDay(now){
 const d=new Date(now);
 return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000
}
export function readDaily(raw,now=Date.now()){
 const day=localDay(now);
 if(!Number.isInteger(raw?.day)||raw.day<0||raw.day>day||
    !Number.isInteger(raw.cycle)||raw.cycle<0||raw.cycle>=period||
    !Number.isInteger(raw.sold)||raw.sold<0||raw.sold>63)return {day,cycle:0,sold:0};
 if(raw.day===day)return Object.keys(raw).length===3?raw:{day,cycle:raw.cycle,sold:raw.sold};
 return {day,cycle:(raw.cycle+day-raw.day)%period,sold:0}
}
function countdown(now){
 const tomorrow=new Date(now);
 tomorrow.setHours(24,0,0,0);
 const left=Math.ceil((tomorrow-now)/1000);
 return [Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(n=>String(n).padStart(2,'0')).join(':')
}

export function daily({view,H,state,touch,hint,charge,persist,sound,refreshEnergy,shop,gift,now}){
 const page=readDaily(state.daily,now);
 if(page!==state.daily){state.daily=page;persist()}
 const {rect,txt,icon,button}=view;
 // Reject stale taps, including those on an old price at midnight.
 const current=()=>state.daily===page&&page.day===localDay(Date.now());
 function reroll(){
  if(!current())return hint('商品已更新');
  if(!charge(rerollCost))return;
  state.daily={day:page.day,cycle:(page.cycle+1)%period,sold:0};
  persist();sound.play('hc');hint('已刷新商店',1000)
 }
 function buy(i,item,price){
  if(!current())return hint('商品已更新');
  if(page.sold&(1<<i))return;
  if(item.minutes===0){
   refreshEnergy();
   if(state.energy>=5)return hint('体力已满')
  }
  if(item.count&&state.items[item.slot]+item.count>99999)return hint('道具已满');
  if(!charge(price))return;
  if(item.count)state.items[item.slot]+=item.count;
  else if(item.minutes)state.unlimited=Math.max(Date.now(),state.unlimited)+item.minutes*60000;
  else{state.energy=5;state.refillAt=0}
  page.sold|=1<<i;
  persist();sound.play('unlock');
  hint(item.count?item.label+' +'+item.count:item.minutes?'获得 '+item.minutes+' 分钟无限体力':'体力已补满',1300)
 }

 const extra=H-1334,clockY=180+extra*.07,top=226+extra*.17;
 const height=330+extra*.17,gap=20+extra*.13;
 rect(0,140,750,H-346,0,'#34364f');
 rect(193,clockY-30,364,60,23,'#606384');
 rect(196,clockY-27,358,54,20,'#242841');
 rect(216,clockY-16,32,32,16,'white');
 rect(220,clockY-12,24,24,12,'#242841');
 rect(230,clockY-9,4,11,2,'white');rect(230,clockY-2,9,4,2,'white');
 txt('商店刷新',322,clockY,31,'white',null);
 txt(countdown(now),465,clockY,31,'#ffea54',null,156);

 offers(page.cycle).forEach((item,i)=>{
  const x=143+i%3*232,y=top+Math.floor(i/3)*(height+gap);
  const sale=i===3,sold=page.sold&(1<<i),price=sale?item.price/2:item.price;
  const full=item.minutes===0&&state.energy>=5;
  const base=y+height,mid=y+(height-31)/2;
  const rim=sale?'#ff5198':'#ffae10';
  rect(x-111,y+7,222,height,35,'#1f2339');
  rect(x-111,y,222,height,35,i<3?'#8925dd':rim);
  rect(x-111,y,222,height-83,35,rim);
  rect(x-111,y+83,222,height-166,0,rim);
  rect(x-104,y+7,208,height-103,28,'#fffced');
  rect(x-104,y+74,208,height-164,0,'#fffced');
  rect(x-90,y+17,180,47,25,sale?'#ffbbbc':'#ffcb88');
  txt(item.label,x,y+40,30,'#ffed3c','#9b4d19');
  const size=item.count?204+(height-330)*.36:173+(height-330)*.40;
  icon(item.art,x,mid,size,item.count?size:size*.925);
  const quantity=item.minutes?item.minutes+'分钟':item.count||5;
  txt(quantity,x+(item.minutes?36:72),base-(sale&&item.minutes?151:126),35,'white','#722d2b',item.minutes?123:45);
  if(sale){
   rect(x-117,y+74,80,43,16,'white');rect(x-114,y+77,74,37,14,'#ef2859');
   txt('半价',x-77,y+96,25,'#fff275','#bd163f');
   txt('原价 '+item.price,x-39,base-108,21,'#864434','#fffced',119);
   rect(x-50,base-111,61,3,1,'#de302e')
  }
  if(sold){
   rect(x-111,y,222,height,35,'#28213b59');
   icon('sold',x,mid,184,141);
   txt('刷新后补货',x,base-46,27,'white','#623368');
   return
  }
  const purchase=()=>buy(i,item,price);
  if(full)button('deal'+i,x,base-47,181,63,'已满',purchase,'ice',29);
  else{
   view.press('deal'+i,x,base-45,()=>{
   icon('green',x,base-45,201,84);
   icon('coin',x-44,base-47,43);
   txt(price,x+24,base-46,34,'white','#286b24')
   });touch('deal'+i,x,base-45,205,86,purchase)
  }
 });

 const foot=top+height*2+gap,room=H-206-foot,y=foot+room*.35;
 view.press('reroll',375,y,()=>{
 icon('green',375,y,380,124);
 txt('刷新商店',316,y,39,'white','#287626');
 icon('coin',433,y,45);txt(rerollCost,491,y,37,'white','#287626');
 });touch('reroll',375,y,380,116,reroll);
 const actions=foot+room*.8;
 for(const [id,name,x,run] of [['regular','常规商店',245,()=>shop()],['redeem','福利兑换',505,()=>gift()]]){
  view.press(id,x,actions,()=>{
  rect(x-108,actions-32,216,64,32,'#515675');
  txt(name,x,actions,30,'white',null);
  });touch(id,x,actions,230,78,run)
 }
}
