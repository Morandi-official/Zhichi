import {readFileSync} from 'node:fs';

// systemd supplies just the two approved mappings. An owner is the immutable
// account identity, never a display name, client-provided index or device ID.
export function readerCodes(file){
 try{
  const rows=JSON.parse(readFileSync(file,'utf8'));
  const owners=new Map(),seen=new Set();
  if(!Array.isArray(rows)||rows.length!==2)return null;
  for(const [i,{owner,code}] of rows.entries()){
   if(typeof owner!=='string'||!/^[a-f0-9]{64}$/.test(owner)||owners.has(owner)||
      typeof code!=='string'||!/^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){3}$/.test(code)||seen.has(code))return null;
   owners.set(owner,Object.freeze({user:i===0?'读者一':'读者二',code}));
   seen.add(code);
  }
  return owner=>owners.get(owner);
 }catch{return null}
}

export async function reveal(req,res,members,lookup){
 const end=status=>{res.statusCode=status;res.end()};
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Cross-Origin-Resource-Policy','same-origin');
 const h=req.headers,device=h['x-zhichi-install'];
 if(!req.socket.encrypted||!members||req.method!=='POST'||'origin' in h||
    !/^[0-9a-f]{64}$/.test(device??''))return end(403);
 const len=Number(h['content-length']);
 if(h['transfer-encoding']||!(len>=42&&len<=96)||
    !/^application\/json(?:;\s*charset=utf-8)?$/i.test(h['content-type']||''))return end(400);
 let data='';
 for await(const chunk of req){
  data+=chunk.toString('latin1');
  if(data.length>96)return end(400);
 }
 // Only accept the sole field from the native client. Reject extra selectors
 // and duplicate JSON fields before reading the per-account mapping.
 const match=/^\s*\{\s*"key"\s*:\s*"([0-9a-f]{32})"\s*\}\s*$/.exec(data);
 if(!match||data.length!==len)return end(400);
 const owner=members.authorizedOwner(match[1],device);
 if(!owner)return end(403);
 const card=lookup?.(owner);
 if(!card)return end(503);
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.end(JSON.stringify(card));
}
