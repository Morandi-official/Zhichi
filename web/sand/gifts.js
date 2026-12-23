// Codes are typed into a separate DOM surface. The shared game canvas never
// contains the text field. Keep only a local nonce and granted serial numbers.
const hex=b=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
export const normalizeCode=s=>String(s||'').replace(/[\s-]/g,'').toUpperCase();
const answers={
 used:'此兑换码已被领取',invalid:'兑换码无效，请检查后重试',
 limited:'操作频繁，请稍后再试',offline:'暂时无法连接，恢复联网后请用同一码重试',
 storage:'本机存储不可用，请腾出空间后在本机重试',full:'金币余额接近上限，请先使用部分金币'
};
export async function redeem(value,state,persist,active=()=>true){
 const code=normalizeCode(value);
 if(!/^[A-Z0-9]{16}$/.test(code))return {status:'invalid'};
 if(state.coins>9999999-500)return {status:'full'};
 if(!window.sandRedeem)return {status:'offline'};
 if(window.sandControl?.saveError)return {status:'storage'};
 try{
  if(!state.giftDevice){
   state.giftDevice=hex(crypto.getRandomValues(new Uint8Array(16)));
   persist();
   if(window.sandControl?.saveError)return {status:'storage'}
  }
  // The same device and code always send the same idempotency identifier,
  // including after a disconnect between the grant and the local save.
  const bytes=new TextEncoder().encode(state.giftDevice+'/'+code);
  const request=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).slice(0,32);
  if(!active())return {status:'offline'};
  const result=await window.sandRedeem(code,request);
  if(!active())return {status:'offline'};
  if(result?.status!=='ok')return {status:Object.prototype.hasOwnProperty.call(answers,result?.status)?result.status:'offline'};
  const {id,coins}=result;
  if(result.request!==request||!/^\d{3,4}$/.test(id)||typeof id!=='string'||coins!==500)return {status:'offline'};
  if(state.gifts.includes(id))return {status:'used'};
  state.gifts.push(id);state.coins+=coins;
  try{
   persist();
   if(window.sandControl?.saveError)throw Error('save')
  }catch{
   state.gifts.pop();state.coins-=coins;return {status:'storage'}
  }
  return {status:'ok',coins}
 }catch{return {status:'offline'}}
}

export function giftWindow(state,persist,active,close){
 const layer=document.createElement('div');
 layer.className='sand-gifts';
 layer.innerHTML='<form role="dialog" aria-modal="true" aria-labelledby="giftTitle">'+
  '<h2 id="giftTitle">福利兑换</h2><label for="giftInput">输入 16 位兑换码</label>'+
  '<input id="giftInput" type="text" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false" maxlength="32" autocapitalize="characters" enterkeyhint="done">'+
  '<p role="status">每个码仅限领取一次，奖励存入本机。</p>'+
  '<div><button type="button">返回</button><button type="submit">兑换</button></div></form>';
 document.body.append(layer);
 const form=layer.querySelector('form'),input=layer.querySelector('input'),msg=layer.querySelector('p');
 const [back,submit]=form.querySelectorAll('button');
 let busy=false,done=false;
 function finish(){if(!busy&&layer.isConnected){input.value='';layer.remove();close(done)}}
 back.onclick=finish;
 input.onkeydown=e=>{if(e.key==='Escape')finish()};
 form.onsubmit=async e=>{
  e.preventDefault();
  if(done){finish();return}
  if(busy)return;
  busy=true;back.disabled=submit.disabled=input.disabled=true;
  msg.textContent='正在核对兑换码…';
  const r=await redeem(input.value,state,persist,()=>active()&&layer.isConnected);
  if(!layer.isConnected)return;
  busy=false;back.disabled=submit.disabled=false;
  done=r.status==='ok';
  if(done){
   input.value='';input.hidden=true;back.hidden=true;form.querySelector('label').hidden=true;
   form.querySelector('h2').textContent='获得 '+r.coins+' 金币';
   msg.textContent='当前余额 '+state.coins+' 金币';submit.textContent='收下'
  }else{
   input.disabled=false;msg.textContent=answers[r.status]||answers.offline;
   if(r.status==='invalid'||r.status==='used')input.select()
  }
 };
 input.focus();
 return layer
}
