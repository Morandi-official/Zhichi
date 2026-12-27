// Only local reading data belongs here. Keep the identity/room and game backup stores separate.
let handle;
function open(){
 if(!handle)handle=new Promise((resolve,reject)=>{
  const req=indexedDB.open('duo-books',1);
  req.onupgradeneeded=()=>{for(const s of ['books','chapters','rules'])req.result.createObjectStore(s)};
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();handle=null};resolve(db)}
 }).catch(e=>{handle=null;throw e});
 return handle
}
async function store(names,mode,fn){
 const db=await open();
 return new Promise((resolve,reject)=>{
  const t=db.transaction(names,mode);
  t.onabort=()=>reject(t.error||Error('存储空间不足'));
  t.oncomplete=()=>resolve(result?.result);
  let result;
  try{result=fn(...names.map(k=>t.objectStore(k)))}catch(e){t.abort();reject(e)}
 })
}
export function chapterize(input){
 const raw=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\x00/g,'').trim();
 if(!raw||raw.length>12582912)throw Error('请导入有文字内容的书籍');
 const chapters=[];
 // Never render markup, even if the book contains an HTML fragment.
 const heads=/^[ \t\u3000]{0,6}((?:第[零〇一二三四五六七八九十百千萬万两0-9０-９]{1,12}[章节卷回部篇集]|卷[零一二三四五六七八九十百千0-9]+|序章|楔子|尾声|后记|番外|chapter\s+[0-9ivxlcdm]+\b)[^\n]{0,72})$/gim;
 let start=0,title='正文',match;
 function cut(end){
  let n=0;
  while(start<end){
   let stop=Math.min(end,start+18000);
   if(stop<end){
    const nl=raw.lastIndexOf('\n',stop);
    if(nl>start+9000)stop=nl+1;
    if(/[\ud800-\udbff]/.test(raw[stop-1]))stop--
   }
   const text=raw.slice(start,stop).trim();
   if(text)chapters.push({title:n?title+' · '+(n+1):title,text});
   n++;start=stop;
   if(chapters.length>18000)throw Error('目录过长，请将书籍分卷导入')
  }
 }
 while((match=heads.exec(raw))){cut(match.index);title=match[1].trim();start=match.index}
 cut(raw.length);
 return chapters
}
export const shelf={
 all:()=>store(['books'],'readonly',s=>s.getAll()),
 cache:(id,i,text)=>store(['chapters'],'readwrite',s=>s.put(text,[id,i])),
 get:(id,i)=>store(['chapters'],'readonly',s=>s.get([id,i])),
 async add(name,raw){
  const list=chapterize(raw),id=Array.from(crypto.getRandomValues(new Uint32Array(3)),n=>n.toString(36)).join('-');
  const book={id,name:String(name).replace(/\.(txt|epub)$/i,'').slice(0,120)||'未命名',toc:list.map(c=>c.title),index:0,scroll:0,at:Date.now()};
  await store(['books','chapters'],'readwrite',(b,c)=>{list.forEach((x,i)=>c.put(x.text,[id,i]));return b.put(book,id)});
  return book
 },
 update:b=>store(['books'],'readwrite',s=>s.put(b,b.id)),
 remove:id=>store(['books','chapters'],'readwrite',(m,c)=>{c.delete(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]));m.delete(id)}),
 rules:()=>store(['rules'],'readonly',s=>s.getAll()),
 putRules:list=>store(['rules'],'readwrite',s=>{for(const v of list)s.put(v,v.bookSourceUrl)}),
 removeRule:url=>store(['rules'],'readwrite',s=>s.delete(url))
}
