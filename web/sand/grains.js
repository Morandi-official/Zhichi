// Independent, fixed-time simulation. One 80x80 field and a refill queue,
// with no display objects allocated per sand particle.
export const colors=['#ffffff','#30d183','#46d9ff','#2982f4','#65392d','#b672fd','#ffcaa9','#ffdf48','#ff525b','#92ef4d','#ff7e27','#2d2d2d','#0c7e1c','#9c225e','#696caf','#c8c5ff','#ffc5e0','#c5ffe4'];
export const blank=255;
export const primaryRows=5;
// A carrier is reserved immediately. Sand reaches its mouth at touchdown.
export const flightTicks=level=>level.id===1?24:19;
const letters=s=>Uint8Array.from(s,x=>x.charCodeAt(0)-65);
const linked=t=>t>=101&&t<=106;
const large=t=>t===601||t===602;
const board=80*80;
// Sand 1.0.2 uses separate travelling carriers and a level-specific limit.
// At the tutorial's 4/4 there are still two unused carriers. Extra carriers
// join the return queue instead of compressing the visible conveyor.
const startX=-4.82,endX=4.70,gap=1.62,checkStart=-4.2,checkEnd=4;
const run=(endX-startX)/gap,initialTracks=Math.floor(run)+1;
export const trackPitch=1/run;
export const trackTravel=(speed,ticks=1)=>speed*ticks/(gap*60);
const slideTicks=14;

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
  // Level 101 has [0]. The other 2,499 levels all specify [1,20,20]
  // for a temporary one-second boost when a pot joins the belt.
  this.boostedStart=level.id>1;
  this.flightTicks=flightTicks(level);
  this.slots=level.init;this.belt=[];this.phase=run-Math.floor(run);this.combo=0;this.best=0;
  this.tick=0;this.last=-200;this.idle=0;this.moves=0;this.status='play';
  this.seed=level.id;this.grid=letters(level.map);this.fall=0;
  // Scratch space, consumed synchronously by the renderer. The exact
  // columns are important when the boosted sweep reaches behind a pot.
  this.taken=new Uint8Array(7);
  // The source distributes each 50-grain block round-robin across 80
  // independent columns. Read each lane at stride 80, in original order.
  const blocks=letters(level.extra);
  this.reserve=new Uint8Array(blocks.length*50);
  this.heads=Uint32Array.from({length:80},(_,x)=>x);
  this.cursor=0;
  const counts=new Int32Array(colors.length);
  for(const c of this.grid)counts[c]++;
  for(let i=0;i<blocks.length;i++){
   this.reserve.fill(blocks[i],i*50,i*50+50);
   counts[blocks[i]]+=50
  }
  this.total=this.remaining=board+this.reserve.length;
  this.q=Array.from(level.rows[0],()=>[]);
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
  // Keep the supplied number and order of pots. A few residual grains
  // in 196 have no matching pot. They clear when the last pot finishes.
  this.residue=new Int32Array(colors.length);
  for(let c=0;c<counts.length;c++)if(counts[c]){
   if(tails[c])tails[c].qty+=counts[c];
   else this.residue[c]=counts[c]
  }
  this.reveal()
 }
 random(n){this.seed=(Math.imul(1664525,this.seed)+1013904223)>>>0;return Math.floor(n*this.seed/4294967296)}
 all(){return [...new Set(this.q.flat())]}
 reveal(){
  for(const col of this.q)if(col[0]?.tag===2)col[0].tag=0;
  this.pending=this.all();
  // A 2x2 pot is shared by two lanes. Align both above the higher stack.
  const depth=new Int32Array(this.q.length);
  for(const b of [...this.pending].sort((a,b)=>a.id-b.id)){
   const i=b.col,d=b.wide===2?Math.max(depth[i],depth[i+1]):depth[i];
   if(b.row!=null&&b.row>d){b.since=this.tick;b.shift=Math.min(b.row-d,2)}
   b.row=d;
   depth[i]=d+b.wide;
   if(b.wide===2)depth[i+1]=depth[i]
  }
 }
 get tracks(){return Math.max(initialTracks,this.slots)}
 occupied(){
  const slots=Array(this.tracks).fill(null);
  for(const b of this.belt)for(let i=0;i<b.wide;i++)slots[(b.slot+i)%slots.length]=b;
  return slots
 }
 expand(){
  if(this.slots>=this.level.max)return false;
  const n=this.tracks;
  this.slots++;
  if(n===this.tracks)return true;
  // Rotate the index origin to the entrance. Insert the new carrier behind
  // the last returning one without splitting a two-carrier bucket at the seam.
  const shift=Math.floor(this.phase);
  this.phase-=shift;
  for(const b of this.belt){
   b.slot=(b.slot+shift)%n;
   if(b.slot+b.wide>n)b.slot++
  }
  return true
 }
 get used(){let n=0;for(const b of this.belt)n+=b.wide;return n}
 get space(){return this.slots-this.used}
 // When the free slots are isolated, move one contiguous group forward
 // by a single pitch. Keep the circular order and avoid moving airborne
 // buckets if another gap is available. The new pair is reserved now,
 // but its two neighbours finish sliding before the giant touches down.
 makePair(slots){
  const n=slots.length;
  let pair=-1,best=Infinity,move;
  for(let j=0;j<n;j++){
   if(slots[j])continue;
   const group=[];
   let cost=0;
   for(let i=(j+1)%n;slots[i];i=(i+slots[i].wide)%n){
    const b=slots[i];
    group.push(b);
    cost+=b.wide+(b.age<this.flightTicks||this.lag(b)?n:0)
   }
   if(cost<best){best=cost;pair=j;move=group}
  }
  for(const b of move){
   b.shift=this.lag(b)+1;b.since=this.tick;
   b.slot=(b.slot+1)%n
  }
  return pair
 }
 lag(b){
  if(b.since==null||this.tick-b.since>=slideTicks)return 0;
  const u=(this.tick-b.since)/slideTicks;
  return b.shift*(1-u*u*(3-2*u))
 }
 group(b){return linked(b.tag)?this.pending.filter(x=>x.tag===b.tag):[b]}
 reason(b){
  if(!b||!this.pending.includes(b))return '请选择待出发的桶';
  if(b.row+b.wide>primaryRows)return '前排移出后自动补位';
  if(b.tag===1)return '先送出带钥匙的桶';
  if(b.need)return (b.tag===3?'冰块':'木箱')+'还需移出 '+b.need+' 桶';
  if(b.tag!==5&&this.q[b.col][0]!==b)return '先送出这一列最前面的桶';
  if(b.wide===2&&this.q[b.col+1]?.[0]!==b)return '先移开大桶前面的桶';
  const size=linked(b.tag)?this.group(b).length:b.wide;
  return this.space<size?(b.wide===2?'大桶需要 2 个空位':size>1?'连在一起，需要 '+size+' 个空位':'传送带已满'):''
 }
 canMove(){return this.q.some(col=>!this.reason(col[0]))||this.space>0&&this.pending.some(x=>x.tag===5&&!this.reason(x))}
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
   const slots=this.occupied(),n=slots.length;
   let slot=-1,dist=Infinity;
   // Prefer the first free moving track inside the collection area, as in
   // FindFreeTrack. A returning track is used only if no visible fit exists.
   for(let j=0;j<n;j++){
    if(slots[j]||wide===2&&slots[(j+1)%n])continue;
    const offset=this.offset(j,wide);
    const d=offset>=run?2*n-offset:offset<(checkStart-startX)/gap+.5?n+offset:offset;
    if(d<dist){dist=d;slot=j}
   }
   if(slot<0)slot=this.makePair(slots);
   const active={id,color,wide,qty,full:qty,slot,age:0,power:false,
    launch:this.offset(slot,wide)};
   this.belt.push(active);this.event('send',active,pot);
   const same=this.belt.filter(x=>x.color===color&&!x.power&&x.wide===1);
   if(same.length>=3){
    this.belt=this.belt.filter(x=>!same.includes(x));
    active.qty=active.full=same.reduce((a,x)=>a+x.qty,0);active.power=true;
    this.belt.push(active);this.event('triple',active,same)
   }
  }
  return true
 }
 // A prop can remove grains anywhere. Skip those holes without shifting
 // later colours into a different column.
 next(x){
  const a=this.reserve;
  let i=this.heads[x];
  while(i<a.length&&a[i]===blank)i+=80;
  this.heads[x]=i;
  if(i>=a.length)return blank;
  const c=a[i];a[i]=blank;this.heads[x]+=80;this.cursor++;return c
 }
 force(b,lower){
  if(!b||this.status!=='play')return false;
  if(lower){
   if(!this.pending.includes(b))return false;
   this.detach([b])
  }else if(!this.belt.includes(b))return false;
  let n=b.qty,c=b.color;
  for(let i=board-1;n&&i>=0;i--)if(this.grid[i]===c){this.grid[i]=blank;n--}
  for(let i=0;n&&i<this.reserve.length;i++)if(this.reserve[i]===c){
   this.reserve[i]=blank;n--;this.cursor++
  }
  this.remaining-=b.qty-n;this.fall=1;this.idle=0;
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
  if(!this.pending.length&&!this.belt.length&&this.remaining){
   this.grid.fill(blank);this.reserve.fill(blank);this.cursor=this.reserve.length;this.remaining=0;this.residue.fill(0)
  }
  if(this.remaining===0&&this.status==='play'){this.status='win';this.event('win')}
 }
 drop(){
  const g=this.grid;let moved=false;
  // Work bottom up so a grain never moves twice in one tick. Each half
  // scans from its outer edge inward, favouring the centre on diagonals.
  for(let row=78*80;row>=0;row-=80){
   for(let side=1;side>=-1;side-=2){
    let j=side===1?row:row+79;
    for(let i=0;i<40;i++,j+=side){
     if(g[j]===blank)continue;
     let to=j+80;
     if(g[to]!==blank){
      if(g[to+side]===blank)to+=side;
      else if(i&&g[to-side]===blank)to-=side;
      else continue
     }
     g[to]=g[j];g[j]=blank;moved=true
    }
   }
  }
  if(this.cursor<this.reserve.length)for(let x=0;x<80;x++)if(g[x]===blank){
   const c=this.next(x);g[x]=c;if(c!==blank)moved=true
  }
  return moved
 }
 // Distances are in carrier pitches. The hidden return path still counts
 // against the limit, but neither renders a duplicate nor takes any sand.
 offset(slot,wide=1){return (slot+(wide-1)*.5+this.phase)%this.tracks}
 carrier(b){
  const lag=this.lag(b);
  return this.offset(lag?b.slot+this.tracks-lag:b.slot,b.wide)
 }
 pos(b){
  const offset=this.carrier(b);
  return offset<run?offset/run:null
 }
 column(b){
  const x=startX+this.carrier(b)*gap;
  if(x<checkStart||x>checkEnd)return -1;
  return Math.min(79,Math.floor((x-checkStart)*80/(checkEnd-checkStart)))
 }
 step(){
  if(this.status!=='play')return;
  this.tick++;
  if(this.fall&&!this.drop())this.fall=0;
  const speed=this.pending.length?(this.space?1.7:Math.min(5.2,2.7+Math.max(0,this.idle-3)*.5)):3.2;
  const dp=trackTravel(speed);
  this.phase=(this.phase+dp)%this.tracks;
  this.idle+=dp/this.tracks;
  const g=this.grid;
  for(let k=this.belt.length-1;k>=0;k--){
   const b=this.belt[k],x=this.column(b);
   b.age++;
   if(b.age<this.flightTicks||x<0)continue;
   // Sweep from the projected leading edge back across the bucket.
   // At 60 Hz each tick spans the original 15 ms detection interval.
   const boosted=this.boostedStart&&!b.power&&b.age<60;
   const top=boosted?60:74,left=Math.max(0,x-(boosted?20:5));
   const limit=Math.min(b.qty,7);
   let n=0;
   for(let row=79;row>=top&&n<limit;row--){
    for(let j=row*80+x;j>=row*80+left&&n<limit;j--){
     if(g[j]!==b.color)continue;
     this.taken[n++]=j-row*80;g[j]=blank
    }
   }
   if(n){
    this.fall=1;this.idle=0;this.remaining-=n;b.qty-=n;
    this.event('sand',b,n,this.taken);
    if(!b.qty)this.complete(b)
   }
  }
  if(this.status==='play'&&!this.fall&&this.idle>1.15&&!this.canMove()){
   this.status='stuck';this.event('stuck')
  }
 }
}
