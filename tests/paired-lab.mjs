// Run from the source root. The caller supplies its own signed APK.
// No Android SDK, release endpoint, live room or actual device is used.
import {mkdtempSync,readFileSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import {X509Certificate,createHash} from 'node:crypto';
import net from 'node:net';
import {once} from 'node:events';
import {listen} from '../server/network.mjs';
import {catalog} from '../web/catalog.js';

const modes={
 blade:['--blade-outage','--calls','--call-full','--camera30','--frame-stats'],
 bt:['--cinema','--avc','--camera30','--sustained','--frame-stats','--framing','--call-full','--observe-pipeline'],
 xt:['--cinema','--xt','--avc','--camera30','--sustained','--frame-stats','--framing','--call-full','--observe-pipeline'],
 world:['--world'],handoff:['--native-sand','--switch-sand'],spectate:['--spectate'],
 metrics:['--diagnostics']
};
for (const app of ['bt', 'xt']) modes[app+'-recover']=[...modes[app],'--resume-avc'];
const mode=process.argv[2];
if(!Object.hasOwn(modes,mode)||!process.env.APK)
 throw new Error('Set APK, then choose '+Object.keys(modes).join(', '));
const scratch=mkdtempSync(join(tmpdir(),'paired-room-'));
const out=resolve(process.env.QA_OUT||'inspections',mode);
mkdirSync(out,{recursive:true});
const keyFile=join(scratch,'test.key'),certFile=join(scratch,'test.crt');
let service,runner;
try{
 execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
  '-nodes','-subj','/CN=localhost','-days','1','-keyout',keyFile,'-out',certFile],{stdio:'ignore'});
 const tls={key:readFileSync(keyFile),cert:readFileSync(certFile)};
 const pub=new X509Certificate(tls.cert).publicKey.export({type:'spki',format:'der'});
 const pin=createHash('sha256').update(pub).digest('base64');
 // Override the packaged TLS wildcard bind only for this isolated
 // test process. Restore the Node API immediately after creating it.
 const orig=net.Server.prototype.listen;
 net.Server.prototype.listen=function(p,addr,...args){return orig.call(this,p,'127.0.0.1',...args)};
 try{service=listen(catalog,{tls,port:0,dir:scratch})}
 finally{net.Server.prototype.listen=orig}
 if(!service.srv.listening)await once(service.srv,'listening');
 const {port,address}=service.srv.address();
 if(address!=='127.0.0.1')throw new Error('Expected loopback');
 runner=spawn('python3',['-IBu','tests/apk-flow.py','--direct-wss',...modes[mode]],{
  stdio:'inherit',env:{...process.env,QA_OUT:out,QA_PORT:String(port),QA_TLS_SPKI:pin}
 });
 process.once('SIGTERM',()=>runner.kill());
 process.once('SIGINT',()=>runner.kill());
 const [code]=await once(runner,'exit');
 process.exitCode=code??1;
}finally{
 service?.close();
 rmSync(scratch,{recursive:true,force:true});
}
