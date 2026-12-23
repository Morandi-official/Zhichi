// Independent, fixed-time simulation. One 80x80 field and a refill queue,
// with no display objects allocated per sand particle.
export const colors=['#ffffff','#30d183','#46d9ff','#2982f4','#65392d','#b672fd','#ffcaa9','#ffdf48','#ff525b','#92ef4d','#ff7e27','#2d2d2d','#0c7e1c','#9c225e','#696caf','#c8c5ff','#ffc5e0','#c5ffe4'];
export const blank=255;
const letters=s=>Uint8Array.from(s,x=>x.charCodeAt(0)-65);
const linked=t=>t>=101&&t<=106;
const large=t=>t===601||t===602;
const board=80*80;
// The bundle stores points by column. Transpose the field into screen coordinates
// before any settling, so the thumbnails and the falling grains agree.
export function orient(level){
 const a=level.map;
 let map='';
 for(let y=0;y<80;y++)for(let x=0;x<80;x++)map+=a[x*80+y];
 return {...level,map}
}
export class Sand {
 constructor(level,event=()=>{}){
  this.level=level;this.event=event;
  this.slots=level.init;this.belt=[];this.phase=0;this.combo=0;this.best=0;
  this.tick=0;this.last=-200;this.idle=0;this.moves=0;this.status='play';
  this.seed=level.id;this.grid=letters(level.map);this.fall=0;
  this.reserve=letters(level.extra);this.cursor=0;
  // One source entry represents a block of fifty grains. Mix the blocks
  // deterministically so retries produce the same stream of colours.
  for(let i=this.reserve.length-1;i>0;i--){
   const j=this.random(i+1),t=this.reserve[i];this.reserve[i]=this.reserve[j];this.reserve[j]=t
  }
  const counts=new Int32Array(colors.length);
  for(const c of this.grid)counts[c]++;
  for(const c of this.reserve)counts[c]+=50;
  this.total=this.remaining=board+this.reserve.length*50;
  this.q=Array.from(level.rows[0],()=>[]);
  const blocks=this.reserve;
  this.reserve=new Uint8Array(blocks.length*50);
  for(let i=0;i<blocks.length;i++)this.reserve.fill(blocks[i],i*50,i*50+50);
  const tails=[],huge=new Map();
  let index=0;
  for(const row of level.rows)row.forEach(([color,num,tag,need],col)=>{
   const qty=num*level.scale;
   let b=large(tag)&&huge.get(tag);
   if(!b){
    b={id:++index,color,tag,need,col,wide:large(tag)?2:1,qty:0};
    if(large(tag))huge.set(tag,b)
   }
   b.qty+=qty;counts[color]-=qty;tails[color]=b;
   if(!this.q[col].includes(b))this.q[col].push(b)
  });
  // Capacities are rounded in the source. Assign the exact remainder to
  // the last matching bucket. Stage 196 has five brown grains but no pot.
  for(let c=0;c<counts.length;c++)if(counts[c]){
   if(tails[c])tails[c].qty+=counts[c];
   else this.q[0].push({id:++index,color:c,tag:0,need:0,col:0,wide:1,qty:counts[c]})
  }
  this.reveal()
 }
 random(n){this.seed=(Math.imul(1664525,this.seed)+1013904223)>>>0;return Math.floor(n*this.seed/4294967296)}
 all(){return [...new Set(this.q.flat())]}
 reveal(){
  for(const col of this.q)if(col[0]?.tag===2)col[0].tag=0;
  this.pending=this.all()
 }
 get used(){let n=0;for(const b of this.belt)n+=b.wide;return n}
 get space(){return this.slots-this.used}
 group(b){return linked(b.tag)?this.pending.filter(x=>x.tag===b.tag):[b]}
 reason(b){
  if(!b||!this.pending.includes(b))return '请选择待出发的桶';
  if(b.tag===1)return '先送出带钥匙的桶';
  if(b.need)return (b.tag===3?'冰块':'木箱')+'还需移出 '+b.need+' 桶';
  if(b.tag!==5&&this.q[b.col][0]!==b)return '先送出这一列最前面的桶';
  if(b.wide===2&&this.q[b.col+1]?.[0]!==b)return '先移开大桶前面的桶';
  const size=linked(b.tag)?this.group(b).length:b.wide;
  return this.space<size?(size>1?'连在一起，需要 '+size+' 个空位':'传送带已满'):''
 }
 canMove(){return this.q.some(col=>!this.reason(col[0]))||this.space>0&&this.pending.some(x=>x.tag===5)}
 detach(items){
  const count=items.length;
  this.q=this.q.map(col=>col.filter(x=>!items.includes(x)));
  this.moves+=count;
  this.reveal();
  for(const b of this.pending)if(b.need){
   b.need=Math.max(0,b.need-count);
   if(!b.need){this.event('open',b);b.tag=0}
  }
  for(const item of items)if(item.tag===501){
   const lock=this.pending.filter(x=>x.tag===1).sort((a,b)=>a.id-b.id)[0];
   if(lock){lock.tag=0;this.event('key',lock)}
  }
  this.idle=0
 }
 place(b){
  if(this.status!=='play'||this.reason(b))return false;
  const items=this.group(b);
  this.detach(items);
  for(const pot of items){
   const {id,color,wide,qty}=pot;
   const slots=new Set(this.belt.flatMap(v=>v.wide===2?[v.slot,(v.slot+1)%8]:[v.slot]));
   let slot=-1,dist=20;
   for(let j=0;j<8;j++){
    if(slots.has(j)||wide===2&&slots.has((j+1)%8))continue;
    const d=Math.abs(((j+.5+this.phase)%8)/8-(pot.col+.5)/this.q.length);
    if(d<dist){dist=d;slot=j}
   }
   if(slot<0){
    // A giant needs adjacent physical spaces. Close gaps in a split belt.
    slot=0;for(const v of this.belt){v.slot=slot;slot+=v.wide}
   }
   const active={id,color,wide,qty,full:qty,slot,age:0,power:false};
   this.belt.push(active);this.event('send',active);
   const same=this.belt.filter(x=>x.color===color&&!x.power&&x.wide===1);
   if(same.length>=3){
    this.belt=this.belt.filter(x=>!same.includes(x));
    active.qty=active.full=same.reduce((a,x)=>a+x.qty,0);active.power=true;
    this.belt.push(active);this.event('triple',active)
   }
  }
  return true
 }
 // Reserve can run out mid-row. Every consumed byte has a single owner.
 next(){return this.cursor<this.reserve.length?this.reserve[this.cursor++]:blank}
 force(b,lower){
  if(!b||this.status!=='play')return false;
  if(lower){
   if(!this.pending.includes(b))return false;
   this.detach([b])
  }else if(!this.belt.includes(b))return false;
  let n=b.qty,c=b.color;
  for(let i=board-1;n&&i>=0;i--)if(this.grid[i]===c){this.grid[i]=blank;n--}
  if(n){
   let end=this.cursor;
   for(let i=this.cursor;i<this.reserve.length;i++){
    const v=this.reserve[i];
    if(n&&v===c)n--;else this.reserve[end++]=v
   }
   this.reserve=this.reserve.subarray(0,end)
  }
  this.remaining-=b.qty-n;this.fall=85;this.idle=0;
  b.qty=0;this.complete(b);
  return true
 }
 shuffle(){
  // Keep boxes, locks, giants and linked groups intact in their lanes.
  const list=this.pending.filter(x=>!x.need&&[0,2,5].includes(x.tag));
  if(list.length<2)return false;
  const entries=list.map(x=>[x.color,x.qty]);
  for(let i=list.length-1;i>=0;i--){
   const j=this.random(i+1);
   [list[i].color,list[i].qty]=entries[j];entries[j]=entries[i]
  }
  this.idle=0;return true
 }
 complete(b){
  const i=this.belt.indexOf(b);if(i!==-1)this.belt.splice(i,1);
  this.combo=this.tick-this.last<=120?this.combo+1:1;
  this.best=Math.max(this.combo,this.best);this.last=this.tick;
  this.event('done',b);
  if(this.remaining===0){this.status='win';this.event('win')}
 }
 drop(){
  const g=this.grid;let moved=false;
  const left=!!(this.tick&1);
  for(let y=79;y>0;y--){
   const row=y*80;
   for(let i=0;i<80;i++){
    const x=left?i:79-i,j=row+x;
    if(g[j]!==blank)continue;
    let k=j-80;
    if(g[k]===blank){
     if(x>0&&g[k-1]!==blank&&(x===79||g[k+1]===blank||this.random(2)))k--;
     else if(x<79&&g[k+1]!==blank)k++;
     else continue
    }
    g[j]=g[k];g[k]=blank;moved=true
   }
  }
  for(let x=0;x<80;x++)if(g[x]===blank){
   const c=this.next();g[x]=c;if(c!==blank)moved=true
  }
  return moved
 }
 pos(b){return ((b.slot+b.wide*.5+this.phase)%8)/8}
 step(){
  if(this.status!=='play')return;
  this.tick++;
  const speed=this.pending.length?(this.space?1.7:Math.min(5.2,2.7+Math.max(0,this.idle-3)*.5)):3.2;
  const dp=speed/60;
  this.phase=(this.phase+dp)%8;
  this.idle+=dp/8;
  const g=this.grid;
  for(let k=this.belt.length-1;k>=0;k--){
   const b=this.belt[k],x=Math.floor(this.pos(b)*80);
   b.age++;
   if(b.age<8)continue;
   const range=b.wide===2?11:b.power?7:5;
   let n=0,limit=Math.min(b.qty,b.power?22:b.wide===2?24:this.level.id===1?30:14);
   for(let row=79;row>=(b.power?76:77)&&n<limit;row--){
    for(let i=0;i<=range*2&&n<limit;i++){
     const col=x+(i%2?(i+1)/2:-i/2),j=row*80+col;
     if(col<0||col>79||g[j]!==b.color)continue;
     g[j]=blank;n++
    }
   }
   if(n){
    this.fall=82;this.idle=0;this.remaining-=n;b.qty-=n;
    this.event('sand',b,n);
    if(!b.qty)this.complete(b)
   }
  }
  if(this.fall){
   this.fall--;
   const moved=this.drop();
   if(moved){this.drop();this.fall=Math.max(this.fall,2)}
   else this.fall=0
  }
  if(this.status==='play'&&!this.fall&&this.idle>1.15&&!this.canMove()){
   this.status='stuck';this.event('stuck')
  }
 }
}
