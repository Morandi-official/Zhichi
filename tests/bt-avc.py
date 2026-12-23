import subprocess as sp,struct,re
from pathlib import Path
import tempfile, os
tmp=tempfile.TemporaryDirectory()
E=Path(tmp.name)
platform=Path(os.environ.get('ANDROID_SDK_ROOT', 'tools/sdk'))/'android-35/android.jar'
sp.run(['java','-m','jdk.compiler/com.sun.tools.javac.Main','-cp',str(platform),'-d',str(E/'classes'),'android/src/cn/twoplay/arcade/BtEncoder.java','tests/CheckUnits.java','tests/CheckAvcBudget.java'],check=True)
sp.run(['java','-cp',str(E/'classes')+os.pathsep+str(platform),'cn.twoplay.arcade.CheckAvcBudget'],check=True)
def run(cmd,data=b''):return sp.check_output(cmd,input=data)
data=run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=size=640x352:rate=120','-frames:v','72','-c:v','libx264','-threads','2','-tune','zerolatency','-preset','ultrafast','-profile:v','baseline','-x264-params','keyint=24:min-keyint=24:scenecut=0:aud=1','-f','h264','-'])
def decode(x):
 a=run(['ffmpeg','-v','error','-f','h264','-i','-','-threads','1','-fps_mode','passthrough','-pix_fmt','yuv420p','-f','framehash','-'],x)
 return [line.split(b',')[-1].strip() for line in a.splitlines() if not line.startswith(b'#')]
images=decode(data)
units=[]
for v in re.split(rb'\x00\x00(?:\x00)?\x01',data):
 if not v:continue
 if v[0]&31 == 9:units.append([])
 units[-1].append(v)
assert len(units)==len(images)==72,(len(units),len(images))
i32=lambda n:struct.pack('>i',n)
def wrap(kind,data):return i32(kind)+i32(len(data))+data
def key(n):return (n[0]&31) in (7,8)
for mode in range(4):
 jobs=[]
 for i,unit in enumerate(units):
  if i==0 and mode in (1,2):
   jobs.extend(wrap(-1,b'\x00\x00\x00\x01'+x) for x in unit if key(x))
  if mode==3 and not i:
   jobs.append(wrap(-2,b''.join(b'\x00\x00\x00\x01'+x for x in unit if key(x))))
  if mode:unit=[x for x in unit if not key(x)]
  jobs.append(wrap(int(i%24==0), b''.join(((i32(len(x)) if mode==2 else b'\x00\x00\x01' if mode==3 else b'\x00\x00\x00\x01')+x) for x in unit)))
 body=i32(len(jobs))+b''.join(jobs)
 for restart in [False,True]:
  frames=run(['java','-cp',str(E/'classes')+os.pathsep+str(platform),'cn.twoplay.arcade.CheckUnits']+(['after-drop'] if restart else []),body)
  decoded=decode(frames)
  assert decoded==images[24 if restart else 0:],(mode,len(decoded))
 print('Verified all frames and midstream IDR startup',mode)
