// Only the fixed browser reader may use this private upstream. Do not forward
// OpenList, administration, day, or app authorization headers to the reader.
import {request as httpRequest} from 'node:http';

const base = '/read/';
const files = new Set(['','index.html','icon-180.png','icon-192.png','icon-512.png',
  'manifest.webmanifest','sw.js','favicon.ico','api/session']);
const actions = new Set(['api/link','api/unlink','api/import','api/sync','api/login','api/logout','api/save','api/search','api/toc','api/chapter']);
const fields = ['cache-control','content-type','content-length','content-encoding','vary','location','set-cookie',
  'content-security-policy','x-frame-options','referrer-policy','permissions-policy',
  'cross-origin-resource-policy','x-content-type-options'];

export function readerProxy(origin,port=9318) {
  const host = new URL(origin).host;
  let active = 0;
  return (req,res)=>{
    const h=req.headers;
    const refuse=(status)=>{
      if(!res.headersSent && !res.destroyed) {
        res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
        res.end(JSON.stringify({error:status===503?'阅读服务暂时不可用':'无法打开此页面'}));
      } else res.destroy();
    };
    if(!req.socket.encrypted || h.host!==host || (h.origin && h.origin!==origin))return refuse(403);
    if(req.url==='/read' && req.method==='GET'){res.writeHead(308,{Location:base});res.end();return}
    const path=req.url.slice(base.length), post=req.method==='POST';
    if(!req.url.startsWith(base) || !(post?actions.has(path):
        (req.method==='GET'||req.method==='HEAD') && (files.has(path) || /^assets\/[A-Za-z0-9_.-]+\.(?:css|js|ico|svg|jpg|jpeg|png|webp|woff2?|ttf)$/.test(path))))return refuse(404);
    if(h['transfer-encoding'] || !/^\d{1,8}$/.test(h['content-length']??'0'))return refuse(400);
    const len=Number(h['content-length']??0);
    if(post && (h.origin!==origin || h['x-reader']!=='1' || !/^application\/json(?:;|$)/i.test(h['content-type']||'')))return refuse(403);
    if(len>(post?(path==='api/sync'?8388608:path==='api/import'?1572864:path==='api/save'?2097408:16384):0))return refuse(413);
    if(active>=19)return refuse(503);
    const headers={Host:host,'X-Reader-Addr':req.socket.remoteAddress};
    if(post)Object.assign(headers,{'Content-Length':String(len),'Content-Type':'application/json','X-Reader':'1',Origin:h.origin});
    if(/^(?:api\/sync|api\/unlink)$/.test(path)){
      if(!/^[a-zA-Z0-9_-]{43}$/.test(h['x-reader-native']||''))return refuse(401);
      headers['X-Reader-Native']=h['x-reader-native'];
    }
    if(/(?:^|,\s*)gzip(?:,|$)/.test(h['accept-encoding']||''))headers['Accept-Encoding']='gzip';
    if(h['sec-fetch-site']) headers['Sec-Fetch-Site']=h['sec-fetch-site'];
    const cookie=/(?:^|;\s*)(__Secure-zhichi-books=[\w-]{43})(?=;|$)/.exec(h.cookie||'');
    if(cookie && path.startsWith('api/'))headers.Cookie=cookie[1];
    const upstream=httpRequest({agent:false,host:'127.0.0.1',port,method:req.method,path:req.url,headers},r=>{
      const allowed={};
      for(const name of fields)if(r.headers[name]!==undefined)allowed[name]=r.headers[name];
      r.on('error',()=>res.destroy());
      if(res.destroyed)return r.destroy();
      res.writeHead(r.statusCode,allowed);
      r.pipe(res);
    });
    active++;
    const timeout=setTimeout(()=>upstream.destroy(Error('timeout')),30000);
    upstream.once('close',()=>{active--;clearTimeout(timeout)});
    upstream.on('error',()=>refuse(503));
    res.once('close',()=>upstream.destroy());
    req.once('aborted',()=>upstream.destroy());
    req.pipe(upstream);
  }
}
