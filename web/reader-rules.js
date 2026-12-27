// Declarative subset for on-device reading. No sandbox escape hatches, remote
// scripts, arbitrary regex, cookies, browser sessions, credentials or embeds.
import {readerNative} from './profile-store.js';
const pending=new Map();
let seq=0,gbk;
export function stopReadingRequests(){
 readerNative?.('cancel');
 for(const r of [...pending.values()])r.fail()
}
export function fetched(e){
 const r=pending.get(e.id);
 if(!r)return;
 if(e.error||!e.text)r.fail();else r.pass(e)
}
export function fetchPage(o){
 return new Promise((resolve,reject)=>{
  const id='r'+(++seq);
  const finish=fn=>x=>{clearTimeout(timer);pending.delete(id);fn(x)};
  const fail=finish(()=>reject(Error('书源没有响应，请换一个书源')));
  const timer=setTimeout(fail,18500);
  pending.set(id,{pass:finish(resolve),fail});
  if(!readerNative?.('fetch',JSON.stringify({...o,id})))fail()
 })
}
function http(path,base){
 if(typeof path!=='string'||!path||path.length>3000||/[{}\\\r\n]/.test(path)||path[0]==='#')return '';
 try{const u=new URL(path,base);
  if(!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)||/\.(?:local|lan|internal|localhost|onion|home|arpa)$/i.test(u.hostname))return '';
  if(u.protocol==='https:'&&!u.password&&!u.username&&!u.port){u.hash='';return u.href}
 }catch{}
 return ''
}
function encode(s,charset){
 if(!/gb(?:k|18030|2312)/i.test(charset)||/^[\x00-\x7f]*$/.test(s))return encodeURIComponent(s);
 if(!gbk){
  gbk=new Map();
  const dec=new TextDecoder('gbk');
  for(let hi=129;hi<=254;hi++)for(let lo=64;lo<=254;lo++){
   const ch=dec.decode(new Uint8Array([hi,lo]));
   if(ch.length===1&&ch!=='�'&&!gbk.has(ch))gbk.set(ch,('%'+hi.toString(16)+'%'+lo.toString(16)).toUpperCase())
  }
 }
 return Array.from(s,ch=>gbk.get(ch)||encodeURIComponent(ch)).join('')
}
function searchArgs(r,q){
 const [path,opts,...rest]=r.searchUrl.split(/,\s*(?=\{(?!\{))/);
 const o=opts?JSON.parse(opts):{},method=String(o.method||'GET').toUpperCase();
 const charset=String(o.charset||'utf-8');
 if(rest.length||Object.keys(o).some(k=>!['method','charset','body'].includes(k))||
  !/^(utf-?8|gbk|gb18030|gb2312)$/i.test(charset)||!['GET','POST'].includes(method)||
  (method==='POST')!==!!o.body||typeof (o.body||'')!=='string'||/[{}\r\n]/.test((path+(o.body||'')).replace(/\{\{\s*(key|page)\s*\}\}/g,''))||
  !/\{\{\s*key\s*\}\}/.test(path+(o.body||'')))throw Error('搜索规则不支持');
 const key=encode(q,charset);
 const format=s=>String(s).replace(/\{\{\s*key\s*\}\}/g,()=>key).replace(/\{\{\s*page\s*\}\}/g,'1').replace(/<1,\d+>/g,'1');
 const url=http(format(path),r.bookSourceUrl);
 if(!url||/^(?:https:)?\/\/[^/?#]*\{\{/i.test(path)||(!url.includes(key)&&!o.body))throw Error('搜索地址不支持');
 const res={url,charset};
 if(method==='POST'){
  if(o.body.length>4000||!o.body.replace(/&$/,'').split('&').every(field=>/^[\w.\[\]-]+=[^=&]*$/.test(field)))throw Error('搜索表单不支持');
  res.body=format(o.body).replace(/[^\x00-\x7f]+/g,s=>encode(s,charset))
 }
 return res
}

// Parse only property lookups and array indices. No JSONPath expression evaluator.
const jsonPath=/^\$(?:\.[\w-]+|\[(?:\*|\d{1,6})\]){0,15}$/;
function jsonRule(raw){
 const path=raw.replace(/^@?json:/i,'');
 if(path===raw&&!raw.startsWith('$'))return '';
 const normalized=path.startsWith('$')?path:'$.'+path;
 if(!jsonPath.test(normalized))throw Error('不支持此 JSON 路径');
 return normalized
}
function jsonValues(data,path){
 let list=[data];
 for(const [,prop,idx] of path.matchAll(/\.([\w-]+)|\[(\*|\d+)\]/g)){
  const next=[];
  for(const o of list){
   if(!o||typeof o!=='object')continue;
   if(idx==='*'&&Array.isArray(o))next.push(...o.slice(0,8000-next.length));
   else if(Object.prototype.hasOwnProperty.call(o,prop??idx))next.push(o[prop??idx]);
   if(next.length>=8000)break
  }
  list=next
 }
 return list
}

// The document of a template's contents has no browsing context. Even when the
// page contains images, styles or custom elements, it never enters the app DOM.
function tree(raw){
 const text=raw.trim();
 if(/^[\[{]/.test(text)){
  try{return {data:JSON.parse(text)}}catch{}
 }
 const t=document.createElement('template');
 t.innerHTML=text.slice(0,950000);
 for(const x of t.content.querySelectorAll('script,style,iframe,object,embed,base,svg,noscript,template'))x.remove();
 const root=t.content.ownerDocument.createElement('body');
 root.appendChild(t.content);
 return root
}
const isJSON=x=>Object.prototype.hasOwnProperty.call(x,'data')&&!x.nodeType;
const cap=8000;
const names=/^(?:text|textNodes|ownText|html|all|href|src|title|alt|content|value|data-[\w-]+)$/i;
const isPath=s=>/^(?:@?xpath:|\.?\/)/i.test(s);
const resolver=new Map();
function xpath(root,s){
 s=s.replace(/^@?xpath:/i,'').trim();
 if(s.length>260||s.includes('..')||s.split('/').length>17||/[|$;{}]/.test(s.replace(/'[^']*'|"[^"]*"/g,''))||
  /(?:document|ancestor|preceding|parent)\b/i.test(s)||s.split('[').length>8||
  /\/\/.*\/\/.*\/\//.test(s)||[...s.matchAll(/([\w-]+)\s*\(/g)].some(m=>!['text','last','position','contains','normalize-space','starts-with'].includes(m[1])))throw Error('不支持此 XPath');
 if(s.startsWith('//'))s='descendant-or-self::'+s.slice(2);
 else if(s.startsWith('/'))s='.'+s;
 const doc=root.ownerDocument;
 if(!resolver.has(s)){
  if(resolver.size>180)resolver.clear();
  resolver.set(s,doc.createExpression(s,null))
 }
 const result=resolver.get(s).evaluate(root,7,null),out=[];
 for(let i=0;i<Math.min(cap,result.snapshotLength);i++)out.push(result.snapshotItem(i));
 return out
}
function indices(matches,mode,numbers){
 if(!mode)return matches;
 const ids=numbers.split(':').map(x=>Number(x)<0?matches.length+Number(x):Number(x));
 if(mode==='!')return matches.filter((_,i)=>!ids.includes(i));
 if(mode==='gt')return matches.slice(ids[0]+1);
 if(mode==='lt')return matches.slice(0,ids[0]);
 return ids.map(i=>matches[i]).filter(Boolean)
}
function css(root,token){
 let mode,numbers;
 const order=token.match(/([.!])(-?\d+(?::-?\d+){0,30})$|\[(!?)(-?\d+)\]$|:(eq|gt|lt)\((-?\d+)\)$/);
 if(order){
  mode=order[1]||order[3]||order[5]||'.';numbers=order[2]||order[4]||order[6];
  token=token.slice(0,-order[0].length)
 }
 const txt=token.match(/^text\.(.+)$/);
 const contains=token.match(/:(?:contains|matches)\(([^()]{1,40})\)(.*)$/i);
 if(contains)token=token.slice(0,contains.index);
 let sel=token.replace(/^class\.\s*/i,'.').replace(/^id\./i,'#').replace(/^tag\./i,'');
 if(token.startsWith('class.'))sel=sel.replace(/\s+/g,'.');
 sel=sel.replace(/\[([\w-]+)=([\w:-]+)\]/g,'[$1="$2"]');
 if(!sel||sel.length>220||/[{};\\]|:(?:has|not|is|where|visited|host)\(/i.test(sel))throw Error('不支持此选择器');
 let items=[];
 if(txt){
  // Legado text.foo matches the element's own text. This also finds a
  // nested span in an anchor labelled 下一页 without selecting its ancestors.
  const needle=txt[1].trim();
  for(const el of [root,...root.querySelectorAll('a,option,button,mip-link,[href]')]){
   if((el.textContent||'').trim().includes(needle))items.push(el);
   if(items.length===cap)break
  }
 }else if(sel==='children')items=Array.from(root.children);
 else{
  if(root.matches?.(sel))items.push(root);
  for(const el of root.querySelectorAll(sel)){
   items.push(el);if(items.length===cap)break
  }
 }
 if(contains){
  const [_,wanted,tail]=contains;
  items=items.filter(el=>el.textContent.includes(wanted));
  if(tail){
   if(!/^[+~][\w.# -]+$/.test(tail))throw Error('不支持此选择器');
   const [first,...rest]=tail.slice(1).split(/\s+/);
   const picked=[];
   for(const el of items)for(let sib=el.nextElementSibling;sib;sib=sib.nextElementSibling){
    if(sib.matches(first))picked.push(sib);
    if(tail[0]==='+'||picked.length>=cap)break
   }
   items=rest.length?picked.flatMap(x=>css(x,rest.join(' '))):picked
  }
 }
 return indices(items,mode,numbers)
}
function pick(root,expr){
 if(isPath(expr))return xpath(root,expr);
 const tokens=expr.replace(/^@?css:/i,'').split('@').filter(Boolean);
 if(tokens.length>12)throw Error('选择器过长');
 let list=[root];
 for(const token of tokens){
  const next=[];
  for(const parent of list){
   for(const child of css(parent,token.trim())){
    if(next.length===cap)break;
    next.push(child)
   }
   if(next.length===cap)break
  }
  list=next;
  if(!list.length)break
 }
 return list
}
function parts(expr){
 const opts=expr.split('##')[0].trim().replace(/^[-+]/,'').split('||');
 if(opts.length>8)throw Error('规则分支过多');
 return opts.map(option=>{
  const zip=option.includes('%%');
  const paths=option.split(zip?'%%':'&&').map(s=>s.trim());
  if(paths.length>8||paths.some(s=>!s||s.length>350))throw Error('无法识别规则');
  return {zip,paths}
 })
}
function nodes(root,expr){
 for(const {zip,paths} of parts(expr)){
  const groups=paths.map(path=>{
   if(isJSON(root)){
    const p=jsonRule(path);
    if(!p)return [];
    const rows=jsonValues(root.data,p);
    return (rows.length===1&&Array.isArray(rows[0])?rows[0]:rows).slice(0,cap).map(data=>({data}))
   }
   return pick(root,path)
  });
  let list=[];
  if(zip){
   for(let i=0;i<cap&&list.length<cap;i++){
    let any=false;
    for(const g of groups)if(i<g.length){list.push(g[i]);any=true}
    if(!any)break
   }
  }else list=groups.flat().slice(0,cap);
  if(list.length)return expr.trim().startsWith('-')?list.reverse():list
 }
 return []
}
function field(path){
 if(isPath(path))return [path,'text'];
 const suffix=path.match(/(?:^|@)([\w-]+)(!\d+)?$/);
 if(!suffix||!names.test(suffix[1]))return [path,'text'];
 return [path.slice(0,suffix.index)+(suffix[2]||''),suffix[1]]
}
function value(el,attr,long){
 if(el.nodeType===2||el.nodeType===3)return el.nodeValue;
 if(!/^(text|textNodes|ownText|html|all)$/i.test(attr))return el.getAttribute?.(attr)||'';
 if(/^(textNodes|ownText)$/i.test(attr)){
  const direct=Array.from(el.childNodes).filter(x=>x.nodeType===3).map(x=>x.nodeValue.trim()).filter(Boolean).join(long?'\n':' ');
  if(direct||!long)return direct
 }
 if(!long)return el.textContent||'';
 const copy=el.cloneNode(true);
 for(const x of copy.querySelectorAll('br,p,li,div'))x.after('\n');
 return copy.textContent||''
}
function jsonTemplate(path,data){
 let count=0;
 const v=path.replace(/\{\{([^{}]+)\}\}/g,(_,p)=>{
  count++;
  const key=jsonRule(p);
  if(!key)throw Error('不支持此 JSON 路径');
  const item=jsonValues(data,key)[0];
  return typeof item==='string'||typeof item==='number'?String(item):''
 });
 if(!count||/[{}]/.test(v))throw Error('不支持此 JSON 模板');
 return v
}
function extract(root,expr,long=false){
 if(!expr||typeof expr!=='string')return '';
 for(const {paths} of parts(expr)){
  let out='';
  for(const path of paths){
   if(isJSON(root)){
    const jsonKey=jsonRule(path);
    const result=jsonKey?jsonValues(root.data,jsonKey):[jsonTemplate(path,root.data)];
    out+=result.filter(x=>typeof x==='string'||typeof x==='number').join('\n')
   }else{
    const [sel,attr]=field(path);
    const list=sel?pick(root,sel):[root];
    for(const el of list.slice(0,long?4000:4)){
     out+=value(el,attr,long)+(long?'\n':'');
     if(out.length>220000||(!long&&out.trim()))break
    }
   }
   if(out.length>220000||(!long&&out.trim()))break
  }
  if(out.trim())return out.trim().replace(/\n[ \t\r]*\n+/g,'\n').slice(0,long?220000:1500)
 }
 return ''
}
// Only fixed operations needed by catalogue links. Never compile source-supplied patterns.
function linkTransform(v,expr){
 const [,pattern,to='']=expr.split('##');
 if(!pattern)return v;
 if(pattern==='^'&&to.startsWith('https://'))return /^https:\/\//.test(v)?v:to.replace(/\/$/,'')+'/'+v.replace(/^\/+/,'');
 if(pattern==='$'&&(!to||to==='/'))return v+to;
 if(pattern==='www'&&to==='m')return v.replace('www.','m.');
 if(pattern==='\\.txt'&&!to)return v.replace('.txt','');
 if(pattern==='\\\\'&&to==='/')return v.replaceAll('\\','/');
 if(pattern==='/$'&&to==='_1/')return v.replace(/\/$/,'_1/');
 if(pattern==='page-1.html'&&to==='page-1-1.html')return v.replace(pattern,to);
 if(['(\\d+)','index/(\\d+)'].includes(pattern)&&to.startsWith('https://'))return to.replace('$1',v.match(/\d+/)?.[0]||'');
 throw Error('不支持此链接转换')
}
function links(root,expr,base,many=false,chapter=false){
 if(!expr||expr==='@self')return [];
 for(const {paths} of parts(expr)){
  const out=[];
  for(const path of paths){
   const [sel,fieldName]=field(path);
   const items=isJSON(root)?[root]:sel?pick(root,sel):[root];
   for(const el of items){
    const label=(el.ownerElement||el).textContent?.trim()||'';
    const raw=isJSON(root)?extract(root,path):fieldName==='text'&&el.hasAttribute?.('href')?el.getAttribute('href'):value(el,fieldName,false);
    if(!raw)continue;
    const target=http(linkTransform(raw.trim(),expr),base);
    if(!target)continue;
    if(many){
     if(target===base||new URL(target).origin!==new URL(base).origin||/上一|上一頁|下一章|下一节|下章|末页|尾页|目录|目錄/.test(label))continue;
     if(chapter&&!/下[一页頁]|继续阅读/.test(label)&&!/[_.-]\d{1,3}\.\w+(?:\?|$)|[?&](?:page|p)=\d+/i.test(target))continue
    }
    out.push(target);
    if(!many||out.length>=20)return out
   }
  }
  if(out.length)return out
 }
 return []
}
function validRule(expr,list=false,url=false){
 if(typeof expr!=='string'||!expr.trim()||expr.length>1500)return false;
 if(url)linkTransform('',expr);
 for(const {paths} of parts(expr))for(const path of paths){
  if(path==='@self'&&url)continue;
  if(jsonRule(path))continue;
  if(path.includes('{{')){
   if(!url)return false;
   jsonTemplate(path,{});continue
  }
  if(isPath(path)){
   if(typeof document==='undefined')continue;
   xpath(tree(''),path);continue
  }
  const [sel]=list?[path]:field(path);
  if(!sel&&list)return false;
  const tokens=sel.replace(/^@?css:/i,'').split('@').filter(Boolean);
  if(tokens.length>12)return false;
  for(const token of tokens){
   if(/^[:$]|[{}\\]|@(?:put|get):/i.test(token))return false;
   if(typeof document!=='undefined')css(document.createElement('div'),token.trim())
  }
 }
 return true
}
const checked=new WeakMap();
export function usable(r){
 try{
  if(checked.has(r))return checked.get(r);
  const raw=JSON.stringify(r);
  if(raw.length>48000||!http(r.bookSourceUrl)||Number(r.bookSourceType||0)!==0||
    typeof r.bookSourceName!=='string'||!r.bookSourceName.trim()||r.loginUrl||r.jsLib||r.loginCheckJs||r.coverDecodeJs||
    r.ruleContent?.webJs||r.ruleContent?.sourceRegex||r.ruleContent?.imageDecode||r.ruleContent?.payAction||r.ruleToc?.preUpdateJs||r.ruleToc?.formatJs||
    /@js\s*:|<\s*js|javascript:|webView["']?\s*:\s*true|java\.|@(?:put|get):|authorization|password|bearer\s|cookie\s*[:=]|\{\{(?!\s*(?:key|page)\s*\}\}|\$[.\[]|@json:)/i.test(raw))return false;
  searchArgs(r,'zztest');
  const s=r.ruleSearch,t=r.ruleToc,b=r.ruleBookInfo,c=r.ruleContent;
  const ok=validRule(s.bookList,true)&&validRule(s.name)&&validRule(s.bookUrl,false,true)&&validRule(t.chapterList,true)&&validRule(c.content)&&
   (!t.chapterName||validRule(t.chapterName))&&[b?.tocUrl,t.chapterUrl,t.nextTocUrl,c.nextContentUrl].every(v=>!v||validRule(v,false,true));
  checked.set(r,ok);
  return ok
 }catch{return false}
}
export function imported(text){
 const a=JSON.parse(text.replace(/^\uFEFF/,'').trim()),rows=Array.isArray(a)?a:[a];
 if(rows.length>4000)throw Error('单次最多导入 4000 个书源');
 const out=new Map();
 for(const r of rows)if(usable(r))out.set(r.bookSourceUrl,{...r,enabled:false,local:true});
 return [...out.values()]
}
export async function search(r,q){
 if(!usable(r))throw Error('书源规则不支持');
 const p=await fetchPage(searchArgs(r,q)),s=r.ruleSearch;
 const list=nodes(tree(p.text),s.bookList),hits=new Map();
 for(const el of list.slice(0,50)){
  const name=extract(el,s.name),url=links(el,s.bookUrl,p.url)[0];
  let author='';
  try{author=extract(el,s.author)}catch{}
  if(name&&url)hits.set(url,{name:name.slice(0,100),author:author.slice(0,60),url,source:r.bookSourceUrl,origin:r.bookSourceName})
 }
 return [...hits.values()]
}
export async function contents(r,hit){
 let p=await fetchPage({url:hit.url}),root=tree(p.text);
 const tocUrl=links(root,r.ruleBookInfo?.tocUrl,p.url)[0];
 if(tocUrl&&tocUrl!==p.url){p=await fetchPage({url:tocUrl});root=tree(p.text)}
 const toc=[],urls=[],seen=new Set(),pages=new Set(),queue=[],t=r.ruleToc;
 for(let i=0;i<16&&toc.length<8000;i++){
  if(pages.has(p.url))break;
  pages.add(p.url);
  const before=toc.length;
  for(const el of nodes(root,t.chapterList)){
   const url=links(el,t.chapterUrl||'href',p.url)[0];
   const name=extract(el,t.chapterName||'text');
   if(url&&name&&!seen.has(url)){seen.add(url);urls.push(url);toc.push(name.slice(0,120))}
   if(toc.length>=8000)break
  }
  if(toc.length===before||toc.length>=8000||i===15)break;
  for(const u of links(root,t.nextTocUrl,p.url,true))if(!pages.has(u)&&!queue.includes(u)&&!seen.has(u))queue.push(u);
  const next=queue.shift();
  if(!next||pages.has(next))break;
  try{p=await fetchPage({url:next});root=tree(p.text)}catch{break}
 }
 if(!toc.length)throw Error('未找到目录，请尝试其他书源');
 return {...hit,toc,urls,at:Date.now(),index:0,scroll:0,id:'net-'+crypto.getRandomValues(new Uint32Array(3)).join('-')}
}
export async function readChapter(r,url,nextChapter){
 if(!r)throw Error('书源已移除');
 const pages=new Set(),chunks=[],c=r.ruleContent;
 for(let i=0;i<8&&url&&!pages.has(url)&&url!==nextChapter;i++){
  pages.add(url);
  const p=await fetchPage({url}),root=tree(p.text);
  if(p.url===nextChapter)break;
  pages.add(p.url);
  const content=extract(root,c.content,true);
  if(!content||chunks.includes(content))break;
  chunks.push(content);
  if(chunks.join('').length>=220000)break;
  url=links(root,c.nextContentUrl,p.url,true,true).find(x=>!pages.has(x)&&x!==nextChapter)
 }
 if(!chunks.length)throw Error('未获取到正文，请尝试其他书源');
 return chunks.join('\n').slice(0,220000)
}
