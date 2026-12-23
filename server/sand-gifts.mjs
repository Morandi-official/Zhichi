// Private local catalog and append-only redemption log. Neither contains a
// plaintext gift code, a request token, a network address or a player key.
import {constants as flags,promises as fs} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {join} from 'node:path';

const maxGifts=4096;
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const digest=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const valid=row=>row&&typeof row.id==='string'&&/^(?:[0-9]{3}|[1-9][0-9]{3})$/.test(row.id)&&
  digest(row.sha256)&&Number.isSafeInteger(row.coins)&&row.coins>0&&row.coins<=2147483647;
function check(ok){if(!ok)throw Error('Invalid private gift state')}
async function read(file,limit){
  const h=await fs.open(file,flags.O_RDONLY|flags.O_NOFOLLOW|flags.O_NONBLOCK);
  try{
    const st=await h.stat();
    check(st.isFile()&&!(st.mode&0o077)&&st.size<=limit);
    return JSON.parse(await h.readFile('utf8'))
  }finally{await h.close()}
}
async function syncDirectory(path){
  const h=await fs.open(path,flags.O_RDONLY|flags.O_DIRECTORY|flags.O_NOFOLLOW);
  try{await h.sync()}finally{await h.close()}
}
function admit(rate,now,burst,ms){
  rate.tokens=Math.min(burst,rate.tokens+Math.max(0,now-rate.at)/ms);
  rate.at=now;
  if(rate.tokens<1)return false;
  rate.tokens--;
  return true
}

export class SandGifts{
  constructor(dir){
    this.catalog=new Map();
    this.byId=new Map();
    this.used=new Map();
    this.requests=new Map();
    this.limits=new Map();
    this.pending=0;
    this.tail=Promise.resolve();
    this.ready=dir?this.load(dir).catch(()=>false):Promise.resolve(false)
  }
  async load(dir){
    // systemd DynamicUser may make StateDirectory itself a symlink. Resolve
    // just that trusted root; catalog and receipt files stay no-follow.
    dir=await fs.realpath(dir);
    const items=await read(join(dir,'sand-gifts.json'),1024*1024);
    check(Array.isArray(items)&&items.length>0&&items.length<=maxGifts);
    for(const row of items){
      check(valid(row)&&Object.keys(row).length===3&&!this.byId.has(row.id)&&!this.catalog.has(row.sha256));
      this.catalog.set(row.sha256,row);this.byId.set(row.id,row)
    }
    this.log=join(dir,'sand-used');
    await fs.mkdir(this.log,{mode:0o700,recursive:true});
    const stat=await fs.lstat(this.log);
    check(stat.isDirectory()&&!(stat.mode&0o077));
    await syncDirectory(dir);
    const files=(await fs.readdir(this.log)).filter(name=>!/^\.tmp-[0-9a-f]{32}$/.test(name));
    check(files.length<=maxGifts);
    // A gap or a damaged receipt is not an unused code. Disable checkout
    // rather than overwrite evidence of an earlier successful claim.
    for(const file of files.sort()){
      check(file===this.nextName());
      this.note(await read(join(this.log,file),1024))
    }
    await syncDirectory(this.log);
    return true
  }
  nextName(){return String(this.used.size+1).padStart(4,'0')+'.json'}
  note(row){
    check(valid(row)&&row.v===1&&digest(row.token)&&!this.requests.has(row.token)&&
      !this.used.has(row.id)&&this.byId.get(row.id)?.sha256===row.sha256&&
      this.byId.get(row.id)?.coins===row.coins);
    this.requests.set(row.token,row.id);
    this.used.set(row.id,row.token)
  }
  // An immutable, numbered entry serializes even overlapping service restarts.
  // link() publishes fully synced bytes without ever replacing another claim.
  async append(item,token){
    const temp=join(this.log,'.tmp-'+randomBytes(16).toString('hex'));
    const h=await fs.open(temp,'wx',0o600);
    try{
      try{
        await h.writeFile(JSON.stringify({v:1,...item,token}));
        await h.sync()
      }finally{await h.close()}
      try{await fs.link(temp,join(this.log,this.nextName()))}
      catch(e){if(e.code!=='EEXIST')throw e}
    }finally{await fs.unlink(temp)}
  }
  async catchUp(){
    while(this.used.size<maxGifts){
      let row;
      try{row=await read(join(this.log,this.nextName()),1024)}
      catch(e){if(e.code==='ENOENT')break;throw e}
      // This also covers recovery after a failed directory flush, or a link
      // just made by a different worker. No "ok" before durable publication.
      await syncDirectory(this.log);
      this.note(row)
    }
  }
  async claim(item,token){
    for(;;){
      await this.catchUp();
      if(this.used.has(item.id))return this.used.get(item.id)===token?
        {status:'ok',id:item.id,coins:item.coins}:{status:'used'};
      if(this.requests.has(token))return {status:'invalid'};
      check(this.used.size<maxGifts);
      await this.append(item,token)
    }
  }
  work(fn){
    const task=this.tail.then(fn);
    this.tail=task.catch(()=>{});
    return task
  }
  allow(p,ip,now){
    p.giftLimit??={tokens:6,at:now};
    if(!admit(p.giftLimit,now,6,5000))return false;
    // Private in-memory limits survive a socket reconnect. Never trust a
    // forwarded address or persist these identifiers in the redemption log.
    for(const [key,burst,ms] of [['ip:'+ip,24,2500],['key:'+p.key,10,6000]]){
      let rate=this.limits.get(key);
      if(!rate){
        if(this.limits.size>=8192)return false;
        this.limits.set(key,rate={tokens:burst,at:now})
      }
      if(!admit(rate,now,burst,ms))return false
    }
    return true
  }
  reap(now){
    for(const [key,r] of this.limits)if(now-r.at>120000)this.limits.delete(key)
  }
  async redeem(p,ip,m,now){
    const request=typeof m.request==='string'&&/^[0-9a-f]{32}$/.test(m.request)?m.request:'';
    const reply={t:'sandReward',request};
    if(!this.allow(p,ip,now)||this.pending>=32)return {...reply,status:'limited'};
    if(!request||typeof m.code!=='string'||!/^[A-Z0-9]{16}$/.test(m.code)||
       Object.keys(m).length!==3)return {...reply,status:'invalid'};
    const hash=sha(m.code);
    this.pending++;
    try{
      if(!await this.ready)return {...reply,status:'offline'};
      const item=this.catalog.get(hash);
      if(!item)return {...reply,status:'invalid'};
      const result=await this.work(()=>this.claim(item,sha(request)));
      return {...reply,...result}
    }catch{return {...reply,status:'offline'}}
    finally{this.pending--}
  }
}
