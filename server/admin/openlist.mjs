// No OpenList cookie, credential or bearer token reaches the console session.
export async function verifyAdmin(base,{username,password,otp_code}){
 if(![username,password].every(v=>typeof v==='string'&&v.length&&v.length<=512)||
   (otp_code!=null&&!(typeof otp_code==='string'&&/^(?:\d{6})?$/.test(otp_code))))return false;
 const local=new URL(base);
 if(local.protocol!=='http:'||local.hostname!=='127.0.0.1')throw Error('loopback required');
 const request=async(path,options)=>{
   const r=await fetch(new URL(path,local),{...options,redirect:'error',signal:AbortSignal.timeout(3250)});
   if(!r.ok){await r.body?.cancel();throw Error('auth failed')}
   const {code,data}=await r.json();
   return code===200?data:null
 };
 const login=await request('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({username,password,otp_code:otp_code||''})});
 if(typeof login?.token!=='string'||!login.token)return false;
 const me=await request('/api/me',{headers:{Authorization:login.token}});
 return !!me&&me.role===2&&me.username===username&&!me.disabled
}
