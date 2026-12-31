// Same-origin scalar poses on the room clock. Photos have a separate,
// explicitly consented generation. There is no queue of rendered frames.
const int=Number.isSafeInteger,chunk=9600,maximum=15;
export function validCamera(c){
 return Array.isArray(c)&&c.length===13&&c.every(Number.isFinite)&&
  int(c[0])&&c[0]>=0&&c[0]<=2&&[1,11].every(k=>c[k]===0||c[k]===1)&&
  [2,8,9].every(k=>c[k]>=0&&c[k]<=1)&&c[3]>=1&&c[3]<=5&&
  [4,5].every(k=>Math.abs(c[k])<=(c[3]-1)/2+.0001)&&
  [6,7,10].every(k=>Math.abs(c[k])<=1e7)&&int(c[12])&&c[12]>=-1&&c[12]<=4
}
// Only the baseline JPEG emitted by the bundled preview canvas; inspect
// its dimensions before creating an image, never accept external paths.
export function safePreview(data){
 if(typeof data!=='string'||data.length>maximum*chunk||data.length%4)return false;
 let s;
 try{s=atob(data)}catch{return false}
 const word=i=>s.charCodeAt(i)*256+s.charCodeAt(i+1);
 if(word(0)!==0xffd8||word(s.length-2)!==0xffd9)return false;
 let header=false;
 for(let i=2;i+4<s.length;){
  const type=word(i),size=word(i+2);
  if(size<2||i+size+2>s.length)return false;
  if(type===0xffda)return header;
  if(type===0xffc0){
   if(header||size<11||![word(i+5),word(i+7)].every(n=>n>0&&n<=1024))return false;
   header=true
  }else if(![0xffc4,0xffdb,0xffdd,0xffe0,0xffe2].includes(type))return false;
  i+=2+size
 }
 return false
}
export class StarLink{
 constructor(owner,scene,send,clock,backlog,report){
  Object.assign(this,{owner,scene,send,clock,backlog,report});
  this.rev=0;this.seq=0;this.last=0;this.force=true;this.packets=[];
  this.reset();scene.role(owner?'host':'guest');
  this.tick=setInterval(()=>this.pump(),32);
  if(!owner)this.send({kind:'sync',start:1});
  this.pump()
 }
 reset(){
  this.parts=[];this.next=0;this.received=0;this.packets=[];
  this.sentAt=0;this.done=false;this.force=true
 }
 stop(){
  clearInterval(this.tick);this.reset();this.scene.role('solo')
 }
 changed(){
  if(!this.owner)return;
  this.force=true;this.pump()
 }
 publish(previews=[]){
  if(!this.owner)return;
  this.rev++;this.reset();
  if(previews.length<=5&&previews.every(safePreview)){
   for(const jpeg of previews){
    for(let i=0;i<jpeg.length;i+=chunk){
     this.packets.push({kind:'photo',rev:this.rev,n:this.packets.length,
      last:i+chunk>=jpeg.length,data:jpeg.slice(i,i+chunk)})
    }
   }
  }else this.report('照片预览不可用，请重新选择');
  this.last=0;this.pump()
 }
 pump(){
  const ms=performance.now();
  if(!this.owner){
   if(!this.seq&&ms-this.last>900){this.last=ms;this.send({kind:'sync',start:1})}
   return
  }
  if(this.backlog()>12000)return;
  if(ms-this.last>=77||!this.last){
   const year=this.scene.year?.()===true;
   const c=this.scene.camera();
   // New Year sends a burst seed, location and timestamp. Its clock advances
   // locally; unlike the Christmas camera, x/y are not a target/current pair.
   const key=JSON.stringify([year,c[0],c[1],...c.slice(3,year?10:9),c[11],c[12]]);
   // Extrapolate flight locally. Coasting, motion and idle get different cadences.
   const idle=year||(c[2]===c[1]&&Math.abs(c[8]-c[9])<.0001);
   if(this.force||key!==this.key||ms-this.last>=(idle?920:235)){
    const mail=this.scene.postClock?.();
    if(this.send({kind:'tree',c,...(year?{year:1}:{}),...(mail>=0?{mail}:{}),rev:this.rev,count:this.packets.length,n:++this.seq,at:Math.round(this.clock())})){
     this.force=false;this.key=key;this.last=ms
    }
   }
  }
  if(this.force||this.next>=this.packets.length||this.backlog()>4096)return;
  // At most one small fragment per slot. A delayed mobile link may have
  // three in flight. Re-send the oldest missing fragment after a timeout.
  if(ms-this.sentAt<139)return;
  let i=this.next;
  if(ms-(this.packets[i].when||-Infinity)<760){
   while(i<this.next+3&&this.packets[i]?.when)i++;
   if(i>=this.next+3||i>=this.packets.length)return
  }
  const part=this.packets[i],{when,...wire}=part;
  if(this.send(wire))part.when=this.sentAt=ms
 }
 receive(d){
  if(!d||typeof d!=='object')return;
  if(this.owner){
   if(d.kind!=='sync')return;
   if(d.start===1){this.force=true;return}
   if(d.rev!==this.rev||!int(d.next)||d.next<=this.next||d.next>this.packets.length||!this.packets[d.next-1].when)return;
   this.next=d.next;
   if(this.next===this.packets.length&&!this.done){this.done=true;this.scene.delivered();this.report('搭档已收到照片预览')}
   return
  }
  if(!int(d.rev)||d.rev<this.rev||!int(d.n))return;
  if(d.kind==='tree'){
   if(d.year!==undefined&&(d.year!==1||d.count!==0))return;
   if(!validCamera(d.c)||d.n<=this.seq||!int(d.count)||d.count<0||d.count>maximum*5||!int(d.at))return;
   if(this.rev!==d.rev){this.reset();this.rev=d.rev;this.scene.clear()}
   this.expected=d.count;this.seq=d.n;
   this.scene.follow(d.c,Math.min(1200,Math.max(0,this.clock()-d.at)),d.mail,d.year===1);
   return
  }
  if(d.kind!=='photo'||d.rev!==this.rev||!this.expected||d.n<0||d.n>=this.expected||
     typeof d.data!=='string'||!d.data.length||d.data.length>chunk||
     typeof d.last!=='boolean'||!/^[a-zA-Z0-9+/]+=*$/.test(d.data))return;
  if(d.n===this.next&&this.received<5&&this.parts.length<maximum){
   this.parts.push(d.data);this.next++;
   if(d.last){
    const data=this.parts.join('');this.parts.length=0;
    if(safePreview(data)){this.scene.append(data);this.received++}
   }
  }
  this.send({kind:'sync',rev:this.rev,next:this.next})
 }
}
