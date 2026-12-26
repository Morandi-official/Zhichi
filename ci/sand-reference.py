"""Compare an original Sand APK to a signed Zhichi build, offline.

Usage: python3 -IB ci/sand-reference.py ORIGINAL.apk TEST.apk EMPTY_REPORT_DIRECTORY
Only on approved local copies. The reports contain internal asset names and
digests. Do not publish the reports, the APKs or the reference footage.
Use UnityPy 1.25.4 and Pillow. This does not execute either APK.
"""
from pathlib import Path
import sys,hashlib,os,collections,csv,struct,json,re,io,gc
from zipfile import ZipFile
from PIL import Image
if not __debug__ or len(sys.argv)!=4:
 raise SystemExit(__doc__)
if os.environ.get("DUO_UNITY_LIB"):
 sys.path.insert(0,os.environ["DUO_UNITY_LIB"])
os.umask(0o077)
import UnityPy
S,C,D=map(Path,sys.argv[1:4]); D.mkdir(exist_ok=False,parents=True)
groups=('Texture2D','Sprite','AnimationClip','Mesh','Font','Material','Shader','Cubemap','AudioClip')
game=('sandartgameassets','sandartlevelcontent')
sha=lambda b: hashlib.sha256(b).hexdigest()
def write(tag,keys,records):
 with (D/(tag+'.tsv')).open('w',encoding='utf-8-sig') as f:
  w=csv.writer(f,delimiter='\t',lineterminator='\n')
  w.writerow(keys); w.writerows(records)
def uniq(v,limit=100):
 a=sorted(set(v));return '|'.join(a[:limit])+(' …' if len(a)>limit else '')
def pix(im):return (im.size,sha(im.convert('RGBA').tobytes()))
def origin(k):return k.split('/')[-1].split('_')[0]
def envkeys(z):
 return [n for n in z.namelist() if (n.startswith('assets/aa/') and n.endswith('.bundle')) or n in ('assets/bin/Data/data.unity3d','assets/bin/Data/unity default resources')]
src,dst=ZipFile(S),ZipFile(C)
if len(envkeys(src))!=9 or sorted(envkeys(src))!=sorted(envkeys(dst)):
 raise ValueError("Different set of bundles or unsupported source revision")
apaths={}; pimgs=collections.defaultdict(list)
for n in dst.namelist():
 if n.startswith(('assets/sand_story/','assets/sand/art/','res/drawable-nodpi-v4/sand_')) and n.lower().endswith(('.png','.webp','.jpg')):
  with Image.open(io.BytesIO(dst.read(n))) as im: pimgs[pix(im)].append(n.removeprefix('assets/'))
# IL2CPP declaration strings and exact managed literals are different. Do not infer use from a type name.
meta=dst.read('assets/bin/Data/Managed/Metadata/global-metadata.dat')
def segment(i):
 a,n=struct.unpack_from('<II',meta,8+i*8)
 return meta[a:a+n]
arr=segment(1)
literals={arr[p:p+n].decode('utf-8','replace') for n,p in struct.iter_unpack('<II',segment(0))}
def weak(nm):
 return len(nm)>=3 and not re.fullmatch('[0-9]+',nm) and nm in literals
# Unity PPtr in typetree
def refs(t):
 if isinstance(t,dict):
  if 'm_FileID' in t and 'm_PathID' in t:
   if t['m_PathID']:yield t['m_FileID'],t['m_PathID']
  else:
   for v in t.values():yield from refs(v)
 elif isinstance(t,(list,tuple)):
  for v in t:yield from refs(v)
def key(o):return (o.assets_file.name,o.path_id)
def label(k):return k[0]+':'+str(k[1])
def timeKeys(x):
 if isinstance(x,dict):
  for k,v in x.items():
   if k=='time' and isinstance(v,(int,float)):yield v
   else:yield from timeKeys(v)
 if isinstance(x,list):
  for v in x:yield from timeKeys(v)
def signature(o):
 raw=o.get_raw_data()
 if o.type.name=='Texture2D':
  t=o.read();return sha(raw)+':'+sha(t.get_image_data() if t.image_data or t.m_StreamData and t.m_StreamData.size>0 else b'')
 return sha(raw)
names={};typ={};finger={};category={};addr=collections.defaultdict(set);info={};newfinger={};edges=collections.defaultdict(set)
cover=collections.defaultdict(set)
scripts={};objgo={};trans={};parents={};tr={};rootpaths={};flag={};bindings={};mono=collections.defaultdict(list);bad=collections.Counter();anim={};registered=set();compiled=collections.defaultdict(set)
config=collections.defaultdict(set)
themes=collections.defaultdict(list)
clip={}
bonuses=set()
def key2(file,ref):
 i,b=ref
 if not b:return None
 if i==0:return (file.name,b)
 return (file.externals[i-1].path.split('/')[-1],b) if 0<i<=len(file.externals) else None
def read(z,fn,orig,same):
 group=origin(fn)
 # Explicit names avoid process-specific labels for the raw default resources.
 env=UnityPy.Environment()
 env.load_file(z.read(fn),name=Path(fn).name)
 if not orig:
  for path,obj in env.container.items():addr[(obj.assetsfile.name,obj.path_id)].add(path)
 for o in env.objects:
  k=key(o);t=o.type.name
  if t in groups or t=='TextAsset' and o.peek_name().endswith(('.json_Compatible','.atlas')):
   h=signature(o)
   if orig:finger[k]=h;continue
   newfinger[k]=h
   if same:finger[k]=h
  if orig:continue
  category[k]=group
  try:names[k]=o.peek_name() or ''
  except Exception:names[k]=''
  typ[k]=t
  if t=='Texture2D':
   tex=o.read();info[k]=f"{tex.m_Width}x{tex.m_Height}"
   size=(tex.m_Width,tex.m_Height)
   if size in {s[0] for s in pimgs}:
    try:cover[k].update(pimgs[pix(tex.image)])
    except Exception:bad['pixel']+=1
  if t=='TextAsset' and group in game:
   name=names[k];txt=o.read().m_Script
   if name=='levelSHCfg':
    cfg=sorted(json.loads(txt).values(),key=lambda e:int(e['id']))
    assert len(cfg)==2500 and all(int(e['bg'])==int(e['ui'])==1+i//5%10 for i,e in enumerate(cfg))
    for i,e in enumerate(cfg):
     themes[int(e['ui'])].append(i+1)
   if name.endswith('Cfg'):
    config[name].update(re.findall(r'[a-z0-9_/.-]+\.(?:png|jpg|prefab|json)',txt,flags=re.I))
   if name.endswith('.json_Compatible'):
    try:
     rec=json.loads(txt)
     anim[k]={a:max(timeKeys(spec),default=0) for a,spec in rec.get('animations',{}).items()}
    except ValueError:bad['SpineJson']+=1
  if t=='AnimationClip':
   a=o.read()
   clip[k]=(getattr(a,'m_SampleRate',None),getattr(getattr(a,'m_MuscleClip',None),'m_StopTime',None))
  if t=='MonoBehaviour':
   raw=o.get_raw_data()
   registered.update(map(bytes.decode,re.findall(rb'Assets/Addressables/[a-zA-Z0-9/_\.-]+?\.prefab',raw)))
  if t not in ('MonoBehaviour','GameObject','Sprite','Transform','RectTransform','Animation','MeshRenderer','SkinnedMeshRenderer','MeshFilter','Material','Font','AnimationClip','Animator','SpriteRenderer','AnimatorController','CanvasRenderer'):continue
  try:tree=o.read_typetree()
  except Exception:
   bad[group+'-'+t]+=1;continue
  def ptr(field,tree=tree):
   v=tree.get(field)
   return key2(o.assets_file,(v['m_FileID'],v['m_PathID'])) if v and v.get('m_PathID') else None
  go=ptr('m_GameObject')
  if go:objgo[k]=go
  if t=='GameObject':flag[k]=bool(tree.get('m_IsActive'))
  if t in ('RectTransform','Transform'):
   trans[go]=k
   parents[k]=ptr('m_Father')
   tr[go]={kk:tree.get(kk) for kk in ('m_LocalScale','m_LocalPosition','m_AnchoredPosition','m_SizeDelta')}
  if t=='MonoBehaviour':
   script=ptr('m_Script')
   scripts[k]=script;mono[go].append(k)
   if tree.get('sourceFile'): bindings[go]=tree['sourceFile']
   if tree.get('customComponentsJson'):
    for name in re.findall(r'[a-z0-9_/.-]+\.(?:png|jpg|prefab|json)',tree['customComponentsJson'],flags=re.I):
     compiled[name].add(go)
  if t not in ('GameObject','Transform','RectTransform','CanvasRenderer'):
   edges[k].update(key2(o.assets_file,p) for p in refs(tree))
def assetPath(k):
 if k in rootpaths:return rootpaths[k]
 p=trans.get(k)
 r=k;items=[];on=True;seen=set()
 while p and p not in seen:
  seen.add(p);go=objgo[p]
  r=go;items.append(names.get(go,'?'))
  on=on and flag.get(go,False)
  p=parents.get(p)
 pref=next((v for v in sorted(addr[r]) if v.endswith('.prefab')),None)
 if not pref:pref=bindings.get(k,category[k]+'@'+k[0])
 path='/'.join(reversed(items)) or names.get(k,'?')
 out=(pref,path,on)
 rootpaths[k]=out
 return out
ziprows=[]
for fn in envkeys(src):
 orig=sha(src.read(fn));new=sha(dst.read(fn));same=orig==new
 print('Loading',origin(fn),same,flush=True)
 ziprows.append((fn,orig,new,'一致' if same else '有调整'))
 if not same:read(src,fn,True,False); gc.collect()
 read(dst,fn,False,same);gc.collect()
write('bundle',('资源包','原SHA256','现SHA256','比对'),ziprows)
print('read errors',bad,'bundles',[(k,sum(1 for p in category.values() if k==p)) for k in sorted(set(category.values()))],flush=True)
trace=collections.defaultdict(set);links=[]
walktypes=('MonoBehaviour','Material','Sprite','Mesh','AnimationClip','Font','TextAsset','Texture2D','AudioClip','Shader','Cubemap')
for start,go in objgo.items():
 if typ[start] not in ('MonoBehaviour','Animation','MeshRenderer','SkinnedMeshRenderer','MeshFilter','Animator','SpriteRenderer'):continue
 pre,node,on=assetPath(go)
 script=names.get(scripts.get(start),'') or typ[start]
 seen=set();todo=[start]
 while todo:
  origin_key=todo.pop()
  for other in edges[origin_key]:
   if not other or other in seen or other in objgo or typ.get(other) not in walktypes:continue
   seen.add(other);todo.append(other)
   if typ[other] not in groups and other not in anim: continue
   trace[other].add((pre,node,on,script))
   links.append((pre,node,int(on),script,typ[other],names[other],label(other),json.dumps(tr.get(go),ensure_ascii=False,separators=(',',':'))))
write('links',('预制体','节点','预设可见','组件','资源类别','名称','资源定位','组件坐标'),sorted(set(links)))
write('clips',('名称','出处','帧率','m_StopTime','预制体'),[(names[k],uniq(addr[k]),*v,uniq(pre.split('/')[-1] for pre,node,on,sc in trace[k])) for k,v in clip.items()])
write('spine',('名称','路径','动画名及末帧秒数','被引界面'),[(names[k],uniq(addr[k]),uniq(a+'='+str(sec) for a,sec in names_.items()),uniq(pre.split('/')[-1] for pre,node,on,sc in trace[k])) for k,names_ in sorted(anim.items())])
counts=collections.defaultdict(collections.Counter)
rows=[]
for k in sorted(newfinger,key=lambda j:(category[j],typ[j],names[j],j)):
 eq=finger.get(k)==newfinger[k];name=names[k];path=uniq(addr[k])
 if trace[k]:
  state='预制体或场景静态引用'
 elif k in cover and any('sand_story' in im for im in cover[k]):
  state='安卓层有相同像素'
 elif addr[k].intersection(literals):
  state='程序集内含完整地址'
 elif weak(name) or weak(Path(name).stem):
  state='程序集含同名字面量'
 else:state='未检出直接引用'
 reason=uniq(pre.split('/')[-1] for pre,node,on,s in trace[k])
 counts[category[k],typ[k]][state]+=1
 rows.append((category[k],typ[k],name,info.get(k,''),'一致' if eq else '有调整',state,reason,uniq(cover[k]),path,label(k),newfinger[k]))
write('manifest',('来源包','资源类别','名称','尺寸','对象比对','静态证据分类','关联预制体','包内同像素图片','地址','资源定位','对象和纹理SHA256'),rows)
write('counts',('来源包','资源类别','总数','预制体或场景静态引用','安卓层有相同像素','程序集内含完整地址','程序集含同名字面量','未检出直接引用'),[(*k,sum(v.values()),*[v[t] for t in ('预制体或场景静态引用','安卓层有相同像素','程序集内含完整地址','程序集含同名字面量','未检出直接引用')]) for k,v in sorted(counts.items())])
write('config',('来源配置','主题值','关卡数','首组关卡','同编号资源名','注记'),[('levelSHCfg',theme,len(levels),str(levels[0])+'-'+str(levels[4]),uniq(names[k] for k in newfinger if typ[k]=='Texture2D' and re.fullmatch('(bg|di|ding|dik|shezhi|sx|zt|ct)'+str(theme),names[k]) and any('/uiSprites/game/' in a for a in addr[k])),'配置有 bg / ui 字段，不能断言同名资源均在画面显示') for theme,levels in themes.items()])
write('overlay',('包内图片','原纹理匹配','地址'),[(path,uniq(names[k] for k in cover if path in cover[k]),uniq(a for k in cover if path in cover[k] for a in addr[k])) for paths in pimgs.values() for path in paths])
write('registry',('原生预制体','注册','全路径字面量'),[(p,str(int(p in registered)),str(int(p in literals))) for k in addr for p in addr[k] if p.endswith('.prefab')])
print('pixel matches',len([k for k in cover if cover[k]]),'missing',set(finger)-set(newfinger),'new',set(newfinger)-set(finger),'changed',[(names[k],category[k],typ[k]) for k in newfinger if newfinger[k]!=finger.get(k)])
print(len(rows),'objects',len(links),'links',len(anim),'spines',len(registered),'registered')
if finger.keys()!=newfinger.keys():
 raise ValueError('Unity resource inventory changed. Review missing/extra records before drawing conclusions.')
if any(n.startswith(('sandartgameassets','sandartlevelcontent')) for n in bad):
 raise ValueError('Incomplete SandArt graph. Review unreadable assets.')

# An identical bundle is fingerprinted once. For any edited bundle compare
# object records and external texture streams individually. Configuration
# and game rules are checked separately by tests/sand-package.py.
if any(finger[k]!=newfinger[k] for k in newfinger):
 raise ValueError("Object fingerprint changed. Review manifest.tsv before delivery")
if bad['pixel'] or bad['SpineJson'] or len(rows)!=1727 or len(anim)!=21 or len(clip)!=13 or len(themes)!=10:
 raise ValueError("Missing visual evidence or unsupported baseline revision")
print('Reference check passed. Runtime visibility still needs Android evidence.')
