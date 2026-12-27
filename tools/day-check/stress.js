const pair='e'.repeat(32),self={key:'a'.repeat(32),name:'晚风',avatar:7},peer={name:'叶子',avatar:12};
window.qa={native:[],notes:[],calls:[],posts:[],pair};
localStorage.setItem('duo_day_v1_'+self.key,JSON.stringify({pair,rows:[]}));
let seq=1;const id=()=>String(seq++).padStart(32,'0');
const content=new Map(),media=new Map();
function asset(n) {
 const a={id:id(),mime:n<0?'audio/mp4':'image/jpeg',duration:n<0?4:0};
 content.set(a.id,window.testMedia[n<0?'voice':n%3]);media.set(a.id,a);return a;
}
const ago=m=> Date.now()-m*60000;
const reply=(text,mine=true,minutes=3)=>({id:id(),text,mine,at:ago(minutes)});
function post(minutes,mine,text,mood,files=[],comments=[],shared=true){
 qa.posts.push({id:id(),at:ago(minutes),mine,text,mood,media:files.map(asset),comments,shared});
}
post(7,false,'下班路上，刚好赶上第一场雪。\n想带你一起看看这里的夜空。',0,[0,1], [reply('下次我们一起去！')]);
post(34,true,'在回家的路上听到了这个声音，猜猜是什么？',2,[-1]);
post(89,false,'今日份的小确幸 ☕️',5,[],[reply('偷偷多放了块糖',false,42),reply('喝完了吗？',true,34)]);
post(132,true,'往山里走，日落以后能看见星星。',null,[2]);
post(1444,false,'想把今天写得慢一点。\n'+'无论路有多远，沿途一起看过的风景，总有一处会让我们想起现在。'.repeat(20),4,[2,1,0,-1]);
post(1800,true,'x'.repeat(160),7,[0,2,1,0],[],false);
post(2946,false,'',3);
post(3030,true,'把九张照片拼在一起。',1,[0,1,2,0,1,2,0,1,2]);
for(let i=0;i<18;i++)post(3050+i*160,i%2===0,'第 '+(i+1)+' 条较早的动态',i%6)
for(let i=0;i<6;i++)qa.posts[0].comments.push(reply('一起去看初雪 '+i,i%2===0));
window.WebSocket=class Fake {
 constructor(){qa.ws=this;this.readyState=1;setTimeout(()=>this.onopen?.(),30)}
 push(m){this.onmessage?.({data:JSON.stringify(m)})}
 send(s){const m=JSON.parse(s);setTimeout(()=>{
  if(['hello','sync'].includes(m.op))this.push({op:'state',pair,peer,entries:[]});
  this.push({op:'ack',q:m.q});
 },20)}
 close(){this.readyState=3}
};
const fetch0=window.fetch;
window.fetch=async (url,opts={})=>{
 if(!String(url).endsWith('/day/feed'))return fetch0(url,opts);
 const m=JSON.parse(opts.body);qa.calls.push(m.op);
 const response=x=>new Response(JSON.stringify({pair,...x}));
 const p=qa.posts.find(p=>p.id===m.id);
 if(m.op==='list'){
  const start=m.before?1+qa.posts.findIndex(x=>x.id===m.before):0;
  return response({posts:m.date?qa.posts.slice(0,2):qa.posts.slice(start,start+12),more:!m.date&&start+12<qa.posts.length})
 }
 if(m.op==='media')return response({data:content.get(m.id),...media.get(m.id)});
 if(m.op==='comment'){p.comments.push(reply(m.text,true,0));return response({})}
 if(m.op==='uncomment'){qa.posts.forEach(p=>p.comments=p.comments.filter(c=>c.id!==m.id));return response({})}
 if(m.op==='delete'){qa.posts=qa.posts.filter(x=>x!==p);return response({})}
 if(m.op==='calendar')return response({days:Array.from({length:28},(_,i)=>({date:m.month+'-'+String(i+1).padStart(2,'0'),mine:i%9,peer:(i+2)%7}))});
 if(m.op==='upload'){const a=asset(m.mime==='audio/mp4'?-1:1);content.set(a.id,m.data);return response({id:a.id})}
 if(m.op==='publish'){qa.posts.unshift({id:id(),mine:true,at:Date.now(),text:m.text,media:m.media.map(x=>media.get(x)),comments:[],mood:m.mood,shared:true});return response({})}
 return response({error:'unsupported mock '+m.op});
};
window.DuoProfile={open(){return '{}'},save(){return true}};
const emit=(id,state,extra={})=>window.dispatchEvent(new CustomEvent('duoDay',{detail:{id,state,type:'dayMedia',...extra}}));
window.Duo={dayAction(t,k,args){
 const m=JSON.parse(args);qa.native.push({k,op:m.op,id:m.id});
 if(k==='settings')return JSON.stringify({morning:'08:30',evening:'21:00',granted:true,lead:-1,exact:true});
 if(k==='pending')return '[]';
 if(k==='media'){
  const {id,op}=m;
  if(op==='record')setTimeout(()=>emit(id,'recording'),qa.delay||30);
  if(op==='cancel')setTimeout(()=>emit(id,'cancel'),15);
  if(op==='photo'||op==='stop')setTimeout(()=>{
   const voice=op==='stop';emit(id,'processing');
   emit(id,'chunk',{data:window.testMedia[voice?'voice':2]});
   emit(id,'result',{mime:voice?'audio/mp4':'image/jpeg',duration:voice?4:0})
  },20)
 }
 return 'true';
}};
