import {prices,bundles,supplies,revive,clearCoins} from './prices.js';

const fields=['PropWaitingBucket','PropAddSlot','PropBucket'];
const names=['选桶','加格','磁铁'];
// Both the loss preview and the win dialog read this list. Cocos still
// awards items itself, exactly once, through its original item manager.
export function rewards(items){
 return items.map(entry=>entry[0]===1?[1,clearCoins]:entry)
}
function stock(i){
 if(!Number.isInteger(i)||i<0||i>=6)throw new RangeError('classic stock');
 const k=i%3;
 return {Item_ID:301+k,Name:names[k],Count:i<3?1:3,Cost:(i<3?prices:bundles)[k],Way:1}
}
function hideVideo(node){
 if(['icon_video','imgIconVideo','icon_video_green'].includes(node.name))node.active=false;
 else for(const child of node.children)hideVideo(child)
}
function shop(view){
 view.refreshBtn.node.active=false;
 view.lbRefreshCount.node.active=false;
 // Reuse the original countdown band, centered above the six items.
 const caption=view.lbRefreshTime,row=caption.node.parent,band=row.parent;
 band.setPosition(0,band.position.y,0);
 row.getChildByName('icon_time').active=false;
 row.getChildByName('Label').active=false;
 caption.string='金币、磁铁与主线共用';
 view.discountTipsRoot.active=false;
}
function badge(view,field,count){
 const label=view['prop'+field+'Num'];
 label.string=count>0?String(count):'+';
 label.node.parent.active=true;
 hideVideo(view['prop'+field].node)
}

export function create(sto,message){
 let pending=false;
 function confirm(view,label,cost,apply,cancel){
  if(pending||window.sandControl.saveError||sto._lock){
   if(!pending)message('存档暂不可用，未扣金币');
   cancel?.();return
  }
  const panel=document.createElement('div');
  panel.className='sand-gifts sand-checkout';
  panel.innerHTML='<form role="dialog" aria-modal="true" aria-labelledby="offer"><h2 id="offer"></h2><p></p><div><button type="button">取消</button><button type="submit">确认</button></div></form>';
  const form=panel.querySelector('form'),accept=form.querySelector('[type=submit]');
  form.querySelector('h2').textContent=label;
  form.querySelector('p').textContent='需要 '+cost+' 金币 · 现有 '+sto.Coin+' 金币';
  if(sto.Coin<cost){accept.disabled=true;accept.textContent='金币不足'}
  const director=window.sandDirector,paused=director?.isPaused();
  if(director&&!paused)director.pause();
  pending=true;
  function finish(yes){
   if(!panel.isConnected)return;
   panel.remove();pending=false;
   if(director&&!paused)director.resume();
   if(!yes||!view.node?.activeInHierarchy||window.sandControl.saveError||sto._lock||
      !Number.isSafeInteger(sto.Coin)||sto.Coin<cost){
    cancel?.();return
   }
   apply()
  }
  form.querySelector('[type=button]').onclick=()=>finish(false);
  form.onsubmit=e=>{e.preventDefault();finish(true)};
  panel.onkeydown=e=>{if(e.key==='Escape')finish(false)};
  document.body.append(panel)
 }
 function buy(view,i){
  const item=stock(i),key=fields[i%3];
  confirm(view,'购买'+item.Name+' × '+item.Count,item.Cost,()=>{
   if(sto[key]+item.Count>99999)return message('道具已达上限');
   sto.Coin-=item.Cost;
   sto[key]+=item.Count;
   sto.syncData();
   message(window.sandControl.saveError?'存档失败，请检查空间':'已购入'+item.Name+' × '+item.Count)
  })
 }
 function use(view,id,apply,cancel,valid=()=>true){
  const key=fields[id],cost=id==='power'?supplies[0]:id==='revive'?revive:prices[id];
  const label=id==='power'?'补充 5 点体力（至上限）':id==='revive'?'复活一次':'购买并使用'+names[id];
  function spend(){
   if(!view.node?.activeInHierarchy||!valid()||sto._lock||window.sandControl.saveError){cancel?.();return}
   if(key&&sto[key]>0)sto[key]--;
   else sto.Coin-=cost;
   sto.syncData();
   apply()
  }
  if(key&&sto[key]>0&&!pending)spend();
  else confirm(view,label,cost,spend,cancel)
 }
 return {stock,shop,hideVideo,badge,buy,use,rewards}
}
