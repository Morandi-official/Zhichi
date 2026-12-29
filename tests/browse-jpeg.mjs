import assert from 'node:assert/strict'
globalThis.window={Duo:{}}
globalThis.CanvasRenderingContext2D=class{}
const {Cinema}=await import('../web/cinema.js')
const tasks=new Map()
let id=0
globalThis.setTimeout=(fn,delay)=>{tasks.set(++id,fn);return id}
globalThis.clearTimeout=key=>tasks.delete(key)
const frame=n=>{
 const b=new Uint8Array(30)
 b[0]=87;b[17]=255;b[18]=216;b[19]=n
 return b.buffer
}
for(const app of ['bt','xt','hg']){
 let draws=0,retries=0
 const c=Object.assign(Object.create(Cinema.prototype),{
  active:true,mode:'browse',bytes:new Uint8Array(16),detail:false,xt:app!=='bt',hg:app==='hg',
  image:{removeAttribute(){}},spinner:{},status(){},data(){},waitNote(){},countScreen(){draws++},requestPicture(){retries++}
 })
 c.frame(frame(1))
 const stale=c.image.onload,expire=tasks.get(id)
 for(let i=2;i<=18;i++)c.frame(frame(i))
 assert.equal(tasks.size,1)
 assert.equal(new Uint8Array(c.nextFrame.buf)[19],18)
 expire()
 assert.equal(tasks.size,1)
 stale();assert.equal(draws,0);assert(c.decoding)
 c.image.onload()
 assert.equal(draws,1);assert.equal(tasks.size,0)
 c.frame(frame(20));tasks.get(id)()
 assert.equal(retries,1);assert.equal(c.decoding,false)
 c.frame(frame(21));const late=c.image.onload
 c.clearJpeg();late()
 assert.equal(draws,1);assert.equal(tasks.size,0)
 console.log('PASS',app,'timeout, newest pending decode, late callback, clear and retry')
}
