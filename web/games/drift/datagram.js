// Drift/UDP 1. Only this data channel can use the racing ports. Signalling
// travels inside the existing one-use, seat-bound TLS connection. Neither
// endpoint accepts arbitrary SDP, remote URLs, media tracks or ICE servers.
export const channelOptions=Object.freeze({ordered:false,maxRetransmits:0,negotiated:true,id:0})
export const ports=Object.freeze([49188,49191])
const credential=(v,n)=>typeof v==='string'&&v.length>=n&&v.length<=64&&/^[A-Za-z0-9+/]+$/.test(v)
export function validIce(m){
 return credential(m?.u,4)&&credential(m?.p,22)&&typeof m.f==='string'&&
    /^(?:[a-fA-F0-9]{2}:){31}[a-fA-F0-9]{2}$/.test(m.f)
}
export function credentials(sdp){
 const field=name=>sdp.split(/\r?\n/).find(s=>s.startsWith(name))?.slice(name.length)
 const m={u:field('a=ice-ufrag:'),p:field('a=ice-pwd:'),f:field('a=fingerprint:sha-256 ')}
 if(!validIce(m)||field('a=mid:')!=='0'||field('a=sctp-port:')!=='5000')throw Error('Unsupported race transport')
 return m
}
export function description(m,host){
 if(!validIce(m))throw Error('Missing ICE parameters')
 const lines=['v=0','o=- 1 1 IN IP4 127.0.0.1','s=-','t=0 0','a=group:BUNDLE 0']
 if(host)lines.push('a=ice-lite')
 lines.push('m=application 9 UDP/DTLS/SCTP webrtc-datachannel','c=IN IP4 0.0.0.0',
   'a=mid:0','a=ice-ufrag:'+m.u,'a=ice-pwd:'+m.p,'a=ice-options:trickle',
   'a=fingerprint:sha-256 '+m.f,'a=setup:'+(host?'active':'actpass'),
   'a=sctp-port:5000','a=max-message-size:1024')
 if(host){
   // The offer has no addresses. ICE-Lite answers only an authenticated
   // check from the device. Only the pinned game host can be the answer.
   if(!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)||!Number.isInteger(m.port)||
      m.port<ports[0]||m.port>ports[1])throw Error('Invalid racing address')
   lines.push('a=candidate:1 1 udp 2130706431 '+host+' '+m.port+' typ host','a=end-of-candidates')
 }
 return {type:host?'answer':'offer',sdp:lines.join('\r\n')+'\r\n'}
}

// Roll a small contiguous suffix into each input. A single missing packet
// cannot strand the following release. Reliable votes and pit choices always
// break the suffix, and neither a repeated tap nor a boost gets a new number.
const validSeq=n=>Number.isSafeInteger(n)&&n>0&&n<=1e9
const stage=n=>Number.isInteger(n)&&n>=0&&n<=2
const maxHistory=8
export function inputSuffix(previous,m,ack){
 const {a,q}=m
 if(!validSeq(q)||!stage(a?.stage)||q<=ack)return
 let value
 if(a.k==='boost')value=2
 else if(a.k==='turn'&&Number.isFinite(a.v)&&Math.abs(a.v)<=1&&typeof a.slide==='boolean'){
   // Keep the argument at full precision until the original game rounds it.
   value=[a.v,a.slide?1:0]
 }else return
 const keep=Math.min(maxHistory-1,q-1-(ack||0))
 const trail=keep>0&&previous?.s===a.stage&&previous.q===q-1?previous.a.slice(-keep):[]
 trail.push(value)
 return {s:a.stage,q,a:trail}
}
export function inputCopies(m,round){
 if(!validSeq(m?.q)||!stage(m.s)||!Array.isArray(m.a)||!m.a.length||
    m.a.length>Math.min(maxHistory,m.q))return
 const all=[]
 let q=m.q-m.a.length
 for(const v of m.a){
   let a
   if(v===2)a={k:'boost',stage:m.s}
   else if(Array.isArray(v)&&v.length===2&&Number.isFinite(v[0])&&Math.abs(v[0])<=1&&
     (v[1]===0||v[1]===1))a={k:'turn',stage:m.s,v:v[0],slide:!!v[1]}
   else return
   all.push({t:'i',round,q:++q,a})
 }
 return all
}
