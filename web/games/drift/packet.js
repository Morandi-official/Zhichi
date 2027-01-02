// Negotiated Drift/1 snapshots. Only the constant race setup is inherited
// from the last JSON frame. Every sample carries absolute positions for all
// four cars. Skipping one (or an entire burst) never invalidates the next.
// No input, signalling, audio, video, identity or save data on this path.
const TAG=0x44520104 // D R, version 1, four cars
const UDP=0x44550104 // D U. Independent stage number, no delta chain.
const HEADER=36, BASE=26
const timers=['bank','boost','dash','air','impact','rough','star']
const counters=['next','items','hits','bursts','perfect','pads','stars']
const last=['','pad','ramp','loop']
const maxBytes=HEADER+4*(BASE+timers.length*2)
const integer=(v,max)=>Number.isInteger(v)&&v>=0&&v<=max
const moving=s=>s?.phase==='race'&&!s.result&&s.p?.length===4&&s.finish?.length===4
const driving=s=>moving(s)&&s.left==null&&s.finish.every(t=>!t)
export const racePacket=b=>b.byteLength>=4&&new DataView(b).getUint32(0)===TAG

// The original view has already rounded positions to mm and timers to ms.
// Range/format changes fall back to JSON, never wrap a value or drop a car.
export function encodeRace(s,stream,round,n,q){
 const b=stream.base
 if(!driving(s)||!driving(b)||stream.round!==round||s.stage!==b.stage||
    s.seed!==b.seed||s.id!==b.id||s.gates!==b.gates||s.length!==b.length||
    n-stream.fullAt>=300||!integer(q,1e9)||!integer(round,0xffffffff)||
    !integer(n,0xffffffff)||!integer(stream.id,0xffffffff))return
 if(s.p.some((p,i)=>p.kit!==b.p[i].kit))return
 return pack(s,stream.id,round,n,q,false)
}

export function encodeDatagram(s,round,n,q){
 if(!moving(s)||!integer(s.stage,2)||!integer(q,1e9)||!integer(round,0xffffffff)||!integer(n,0xffffffff))return
 return pack(s,s.stage,round,n,q,true)
}

function pack(s,id,round,n,q,udp){
 const finish=udp&&!driving(s)
 const bytes=new Uint8Array(maxBytes+(finish?40:0)),v=new DataView(bytes.buffer)
 v.setUint32(0,udp?UDP:TAG);v.setUint32(4,id);v.setUint32(8,round)
 v.setUint32(12,n);v.setUint32(16,q);v.setFloat64(20,s.t);v.setFloat64(28,s.clock)
 let at=HEADER
 for(const p of s.p){
   for(const key of ['d','v','energy']){
     const a=Math.round(p[key]*1000)
     if(!integer(a,0xffffffff)||a/1000!==p[key])return
     v.setUint32(at,a);at+=4
   }
   for(const key of ['x','dx']){
     const a=Math.round(p[key]*1000)
     if(Math.abs(a)>32767||a/1000!==p[key])return
     v.setInt16(at,a);at+=2
   }
   const turn=Math.round(p.turn*20),kind=last.indexOf(p.last)
   if(Math.abs(turn)>20||turn/20!==p.turn||kind<0||!integer(p.gate??0,2))return
   v.setInt8(at++,turn)
   for(const key of counters){
     const a=p[key]??0
     if(!integer(a,255))return
     bytes[at++]=a
   }
   const mask=at;at+=2
   let flags=+p.slide|(+p.slip<<1)|(kind<<2)|((p.gate??0)<<4)
   for(const [j,key] of timers.entries()){
     if(!p[key])continue
     const a=Math.round(p[key]*1000)
     if(!integer(a,65535)||a/1000!==p[key])return
     flags|=64<<j
     v.setUint16(at,a);at+=2
   }
   v.setUint16(mask,flags)
 }
 if(finish){
   // A human may still be driving after an AI or the other driver finishes.
   for(const x of [s.left??-1,...s.finish]){v.setFloat64(at,x);at+=8}
 }
 return bytes.subarray(0,at)
}

// Keep SnapReader's JSON baseline immutable and independent of motion packets.
// A full refresh also covers a mid-race join and reinitialises its sequence.
export function decodeRace(buffer,reader,refresh){
 return unpack(buffer,reader,refresh,false)
}

// Any accepted reliable sample from this stage supplies the static track
// and kit. A lost datagram or a new JSON baseline never requests a resync.
export function decodeDatagram(buffer,base,round){
 if(!moving(base)||!(buffer instanceof ArrayBuffer)||buffer.byteLength<HEADER||
    new DataView(buffer).getUint32(0)!==UDP)return
 return unpack(buffer,{id:base.stage,round,base},()=>{},true)
}

function unpack(buffer,reader,refresh,udp){
 if(reader.waiting)return
 const invalid=()=>{reader.waiting=true;refresh()}
 const b=reader.base
 if(!(udp?moving(b):driving(b))||buffer.byteLength<HEADER+4*BASE||buffer.byteLength>maxBytes+(udp?40:0))return invalid()
 const v=new DataView(buffer),round=v.getUint32(8),n=v.getUint32(12),q=v.getUint32(16)
 const t=v.getFloat64(20),clock=v.getFloat64(28)
 if(v.getUint32(0)!==(udp?UDP:TAG)||reader.id!==v.getUint32(4)||reader.round!==round||
    q>1e9||!Number.isFinite(t+clock)||clock<b.clock||clock>b.limit+.01||t<b.t)return invalid()
 let at=HEADER
 const cars=[]
 for(const base of b.p){
   if(at+BASE>buffer.byteLength)return invalid()
   const p={...base}
   for(const key of ['d','v','energy']){p[key]=v.getUint32(at)/1000;at+=4}
   for(const key of ['x','dx']){p[key]=v.getInt16(at)/1000;at+=2}
   p.turn=v.getInt8(at++)/20
   for(const key of counters)p[key]=v.getUint8(at++)
   const flags=v.getUint16(at);at+=2
   p.slide=!!(flags&1);p.slip=!!(flags&2);p.last=last[flags>>2&3];p.gate=flags>>4&3
   if(flags>>13||p.gate>2||p.d>b.length||p.energy>100||p.v>180||Math.abs(p.x)>1.18||
      Math.abs(p.turn)>1||Math.abs(p.dx)>10)return invalid()
   for(const [i,key] of timers.entries()){
     if(!(flags&(64<<i))){p[key]=0;continue}
     if(at+2>buffer.byteLength)return invalid()
     p[key]=v.getUint16(at)/1000;at+=2
   }
   if(!b.gates){delete p.gate;delete p.stars;delete p.star}
   cars.push(p)
 }
 const s={...b,t,clock,p:cars}
 if(udp&&buffer.byteLength-at===40){
   const left=v.getFloat64(at)
   if(left!==-1&&(!Number.isFinite(left)||left<0||left>b.limit))return invalid()
   s.left=left===-1?null:left
   s.finish=[]
   for(let i=0;i<4;i++){
     const x=v.getFloat64(at+=8)
     if(!Number.isFinite(x)||x<0||x>clock||b.finish[i]&&x!==b.finish[i])return invalid()
     s.finish.push(x)
   }
   at+=8
 }else if(udp&&!driving(b))return invalid()
 if(at!==buffer.byteLength)return invalid()
 return {t:'snap',round,n,q,s}
}
