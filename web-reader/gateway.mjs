import {readFileSync} from 'node:fs';
import {createServer} from 'node:https';
import {readerProxy} from './reader-proxy.mjs';
const origin=process.env.READER_ORIGIN, url=new URL(origin);
if(url.protocol!=='https:' || url.origin!==origin || !url.port)throw Error('invalid reader origin');
const secret=name=>readFileSync(process.env.CREDENTIALS_DIRECTORY+'/'+name);
const forward=readerProxy(origin,Number(process.env.READER_PORT||9318));
const srv=createServer({
  key:secret('web.key'),cert:secret('web.pem'),minVersion:'TLSv1.2',maxHeaderSize:12288,
  headersTimeout:10000,requestTimeout:20000,handshakeTimeout:9000,keepAliveTimeout:10000
},(req,res)=>{
  if(req.url==='/' && req.headers.host===url.host && ['GET','HEAD'].includes(req.method)){
    res.writeHead(302,{'Location':'/read/','Cache-Control':'no-store'});res.end();return;
  }
  forward(req,res);
});
srv.maxConnections=96;
srv.maxRequestsPerSocket=150;
srv.setTimeout(36000, s=>s.destroy());
srv.listen(Number(url.port), process.env.GATEWAY_BIND||'127.0.0.1');
process.once('SIGTERM',()=>{srv.close();setTimeout(()=>srv.closeAllConnections(),6000).unref()});
