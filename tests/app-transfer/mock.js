
(()=>{
 let profile=false,stores=[{id:'mobile',label:'移动 139'},{id:'quark',label:'夸克'},{id:'local',label:'阿里云服务器'}],db=[],key=0
 const now=()=>Date.now()
 function add(name,kind,text='',rich=false,store='mobile',ttl=600){
  const entry={name,id:'id'+key++,text,kind,rich,store,size:text?.length||52428800,created:now(),expires:now()+1000*ttl}
  db.push(entry)
 }
 add('移动·归档.zip','file')
 add('差旅报销.pdf','file','',false,'quark')
 add('富文本.html','text','<b>原格式</b><img src="https://evil.invalid" onerror="window.leaked=1"><style>b{color:red}</style><script>window.leaked=1</script>',true,'local')
 window.stationDB=db
 window.Duo.stationAction=(token,raw)=>{
  const b=JSON.parse(raw),{op,seq}=b
  if(token!=='token'+sessionStorage.boot)throw Error('token')
  const send=(r={},ms=12)=>setTimeout(()=>window.dispatchEvent(new CustomEvent('duoStation',{detail:{ok:true,now:now(),seq,...r}})),ms)
  if(op==='status')send({mounts:profile?stores:null})
  else if(op==='login'){
   if(b.password!=='test-only')send({ok:false,message:'密码错误，请重试',signedOut:true})
   else{profile=true;send({mounts:stores})}
  }else if(!profile)send({ok:false,message:'请重新登录',signedOut:true})
  else if(op==='list')send({rows:db.filter(x=>x.store===b.store).map(x=>({...x,text:undefined,rich:undefined}))})
  else if(op==='text'){add(b.rich?'富文本.html':'文字.txt','text',b.text,b.rich,b.store,b.ttl);send()}
  else if(op==='read'){send({...db.find(x=>x.id===b.id)})}
  else if(op==='download'||op==='upload'){
   send({progress:45},30)
   if(op==='upload')add('秀丽的山川 - 旅行相册.jpg','file','',false,b.store,b.ttl)
   send({},300)
  }else if(op==='remove'&&b.confirm){db.splice(db.findIndex(x=>x.id===b.id),1);send()}
  else if(op==='logout'){profile=false;send()}
  return true
 }
})()
