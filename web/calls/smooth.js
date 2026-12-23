// Presentation callbacks only. No media, device identifiers or wall clocks.
// A ring holds over 30 seconds at 120 Hz. Avoid sorting or allocating on
// each frame. The settings panel takes one snapshot on leaving the inset.
const WINDOW=30000,CAPACITY=4096;
export class SmoothMeter{
 constructor(){
  this.times=new Float64Array(CAPACITY);
  this.reset()
 }
 reset(){this.size=this.next=0}
 add(t=performance.now()){
  if(!Number.isFinite(t)||t<0)return;
  const a=this.times;
  // The last canvas draw and first video callback can coincide during
  // handoff. Apply the same de-duplication as the dual-client test.
  if(this.size&&t-a[(this.next+CAPACITY-1)%CAPACITY]<=3)return;
  a[this.next]=t;
  this.next=(this.next+1)%CAPACITY;
  if(this.size<CAPACITY)this.size++
 }
 stats(t=performance.now(),since){
  if(!Number.isFinite(t)||!this.size)return null;
  const a=this.times,cutoff=Math.max(t-WINDOW,since??0);
  let i=(this.next+CAPACITY-1)%CAPACITY,first=a[i];
  if(t<first)return null;
  // No presentation callbacks during an entire diagnostic window is
  // meaningful. Report a zero rate and the observed lower bound on the
  // stall, without inventing gaps for the percentile or settings panel.
  if(first<=cutoff)return since!=null&&t>cutoff?{count:0,fps:0,max:t-cutoff}:null;
  if(this.size<2)return null;
  const idle=t-first,gaps=new Float64Array(this.size-1);
  let count=0,max=idle;
  for(let n=1;n<this.size;n++){
   i=(i+CAPACITY-1)%CAPACITY;
   const before=a[i];
   // Include only the visible part of an ongoing or left-clipped stall
   // in max and elapsed time. P95 uses complete intervals exclusively.
   max=Math.max(max,first-Math.max(before,cutoff));
   if(before<cutoff){first=cutoff;break}
   gaps[count++]=first-before;
   first=before
  }
  if(!count)return null;
  const span=t-first;
  gaps.subarray(0,count).sort();
  return {count,span,idle,fps:count*1000/span,p95:gaps[Math.ceil(count*.95)-1],max}
 }
 read(t=performance.now()){
  const s=this.stats(t);
  if(!s||s.count<20||s.span-s.idle<1000)return '';
  return '小窗 '+s.fps.toFixed(1)+' 帧/秒 · P95 '+Math.round(s.p95)+' ms · 最长 '+Math.round(s.max)+' ms'
 }
}
