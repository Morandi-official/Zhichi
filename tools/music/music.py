"""Render the six original lobby miniatures and their music library index."""
from engine import ROOT,export
from motifs import titles
import json,sys,time
rooms=json.loads((ROOT/'web'/'score-rooms.json').read_text())
assert len(rooms)==1 and rooms[0]['id']=='menu'
titles=[titles[0]]
def folder(i):
 r=rooms[i];return r['id']+'-'+str(r['zone'])
def getscore(i,v):
 r=rooms[i]
 return (r['title']+' · '+titles[i].split()[v],ROOT/'web'/'score'/(folder(i)+'-'+str(v)+'.ogg'))
def manifest():
 # Static names only. Never build a URL using a multiplayer field.
 m={}
 for i,t in enumerate(titles):
   m[folder(i)]=[x for x in t.split()]
 (ROOT/'web'/'score-index.js').write_text('export const suites='+json.dumps(m,ensure_ascii=False,indent=1)+';\n')
def movement(i,v):
    if i!=0 or not 0<=v<len(titles[0].split()):
        raise ValueError('Unknown recording')
    from meadow import landscape
    return landscape(v)
def write(i,v):
 t=time.perf_counter()
 name,path=getscore(i,v)
 bus,mode,bpm=movement(i,v)
 props=export(bus.finish(),path,name,quality=5.25)
 print(name,mode,bpm,bus.notes,*[round(n,4) for n in props],round(time.perf_counter()-t,3),flush=True)
if __name__=='__main__':
 manifest()
 if len(sys.argv)>1:
   if sys.argv[1]=='all':
      modified=(ROOT/'tools/music/meadow.py').stat().st_mtime
      for v in range(len(titles[0].split())):
          path=getscore(0,v)[1]
          if not path.exists() or path.stat().st_mtime<modified:
              write(0,v)
   else:
     for q in sys.argv[1:]:
        i,v=map(int,q.split('/'));write(i,v)

