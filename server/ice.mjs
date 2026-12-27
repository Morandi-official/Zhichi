// Private, optional ICE service. No public STUN list or static password in clients.
// Only a valid room invitation obtains short-lived, seat-specific credentials.
import {createHmac,randomBytes} from 'node:crypto';
import {isIPv4} from 'node:net';
import {readFileSync} from 'node:fs';

export function iceProvider({ip,secret}={}){
 if(typeof ip!=='string'||!isIPv4(ip)||typeof secret!=='string'||!/^[0-9a-f]{64}$/.test(secret))return null;
 return now=>{
   // coturn time-limited REST credentials. The username contains no profile or room data.
   const username=Math.floor(now/1000)+3600+':'+randomBytes(12).toString('hex');
   const credential=createHmac('sha1',secret).update(username).digest('base64');
   return [{urls:'stun:'+ip+':3478'},{urls:'turn:'+ip+':3478?transport=udp',username,credential}]
 }
}
export function optionalIce(directory){
 if(!directory)return null;
 try{return iceProvider(JSON.parse(readFileSync(directory+'/ice.json','utf8')))}
 catch{return null}
}
