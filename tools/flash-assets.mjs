import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';

const runtime=path.dirname(createRequire(import.meta.url).resolve('@ruffle-rs/ruffle'));
// Verify both original game files before localizing temporary copies. Read
// only the movie from the offline bundle. Never execute its launcher.
export function packageFlash(dest){
 const root=process.env.DUO_SWF_ROOT||'.';
 const bytes=(name,want)=>{
  const b=fs.readFileSync(path.join(root,name));
  assert.equal(createHash('sha256').update(b).digest('hex'),want,name);
  return b
 };
 const files=[];
 function add(file,name){
  const rel='flash/'+name;
  files.push(rel);
  const output=dest+'/'+rel;
  fs.mkdirSync(path.dirname(output),{recursive:true});
  if(Buffer.isBuffer(file)){fs.writeFileSync(output+'.tmp',file);fs.renameSync(output+'.tmp',output)}
  else if(path.resolve(file)!==path.resolve(output))fs.copyFileSync(file,output)
 }
 const zip=bytes('双刃战士_离线启动包_Windows.zip','c69826c61eddc42cf5008ec31812eff04abe56c45a219756705b7f631f352903');
 const blade=execFileSync('python3',['-I','-c',
  "import sys,io,zipfile; sys.stdout.buffer.write(zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())).read('Double_Edged_Offline/game.swf'))"
 ],{input:zip,maxBuffer:4194304});
 assert.equal(createHash('sha256').update(blade).digest('hex'),'85ef58fee0dcf25e25ec878e99da9e4b589251c99072168f5eb516af532a07ed');
 assert.equal(blade.toString('latin1').split('<FighterLevel>').length-1,12);
 const ice=bytes('坏蛋冰淇淋_44369.swf','8e728a011aef59775f4136e64905a48b40619f79871468b516a43d74104da2cf');
 const dir=fs.mkdtempSync(path.join(path.dirname(dest),'zh-'));
 try{
  // Author-supplied offline ZIP. Read only the exact SWF entry; never run
  // the bundled desktop launcher or extract paths from the archive.
  const rabbitZip=process.env.DUO_RABBIT_ZIP||path.join(root,'兔子过河.zip');
  const rabbit=execFileSync('python3',['-I','-c',[
   'import hashlib,sys,zipfile',
   'with open(sys.argv[1],"rb") as f:',
   ' if hashlib.file_digest(f,"sha256").hexdigest()!="49244575ac1d7916af803029c0f1f6a6aa238787cccffcd0ce196cb2bb0b9226": raise SystemExit("Wrong RabbitCrossing archive")',
   ' with zipfile.ZipFile(f) as z: sys.stdout.buffer.write(z.read("RabbitCrossing_7968/game.swf"))'
  ].join('\n'),rabbitZip],{maxBuffer:1100000});
  assert.equal(createHash('sha256').update(rabbit).digest('hex'),'b888758d0828528051425d6eda6eb7e8c74f86475bd7fdced31add8c28f745a6');
  fs.writeFileSync(dir+'/rabbit.swf',rabbit);
  execFileSync('python3',['-B','tools/zh/rabbit/translate.py',dir+'/rabbit.swf',dir+'/rabbit-zh.swf'],{stdio:'inherit'});
  add(dir+'/rabbit-zh.swf','rabbit.swf');
  fs.writeFileSync(dir+'/blade.swf',blade);
  fs.writeFileSync(dir+'/ice.swf',ice);
  const translate=(tool,input,output)=>execFileSync('python3',['-B','tools/zh/'+tool+'/build.py',dir+'/'+input,dir+'/'+output],{stdio:'inherit'});
  for(const [name,hash] of [
    ['box','34ff145d96891ddea20278700c8b1fb6fd6273ca0e71b73d8bdf0df183fdbece'],
    ['papa','8b3ac80fe6dbbaaccb0cfa649453a883f771ca5366680a029d8e551da1aa8490'],
    ['slime','a96508cb354cc9bef2a7bd8965c7af213dfcb25a26c90206ac7ebb99fc4180c5']
  ]){
    const file=name+'.swf';
    const src=fs.readFileSync('lab/extra/'+file);
    assert.equal(createHash('sha256').update(src).digest('hex'),hash,file);
    fs.writeFileSync(dir+'/'+file,src);
    translate(name,file,name+'-zh.swf');
    add(dir+'/'+name+'-zh.swf',file)
  }
  translate('blade','blade.swf','story.swf');
  translate('bladeui','story.swf','warriors.swf');
  translate('ice','ice.swf','frost.swf');
  translate('blademobile','warriors.swf','touch.swf');
  translate('bladehit','touch.swf','reach.swf');
  translate('blademobile/statues','reach.swf','statue.swf');
  add(dir+'/statue.swf','blade.swf');
  translate('ice/popup','frost.swf','popup.swf');
  add(dir+'/popup.swf','ice.swf');
  add('tools/zh/blade/OFL.txt','fonts/OFL.txt');
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
 // The supported WebView has WASM SIMD, reference types and bulk memory.
 // Package only the modern core. Keep both upstream license files.
 const members=fs.readdirSync(runtime);
 const cores=members.filter(f=>/^ruffle_web_bg\.[A-Z0-9]+\.wasm$/.test(f));
 assert.equal(cores.length,1,'Unexpected Ruffle distribution');
 const js=fs.readFileSync(path.join(runtime,'ruffle.js'),'utf8');
 const loader=js.replace(/var ta="\.\/ruffle_web-wasm_mvp_bg\.[A-Z0-9]+\.wasm";/,'')
   .replace('A||console.log("Some WebAssembly extensions are NOT available, falling back to the vanilla WebAssembly module"),JA.options',
     'if(!A)throw Error("请更新 Android 系统 WebView");JA.options')
   .replace('A?Promise.resolve().then(()=>(qa(),ga)):Promise.resolve().then(()=>(Pa(),ya))','Promise.resolve().then(()=>(qa(),ga))')
   .replace('A?new URL(aa,i):new URL(ta,i)','new URL(aa,i)');
 assert(loader.includes(cores[0])&&loader.includes('请更新 Android 系统 WebView')&&
  !loader.includes('new URL(ta,i)')&&!loader.includes('Pa(),ya')&&!loader.includes('var ta="./ruffle_web-wasm_mvp_bg.'));
 add(Buffer.from(loader),'ruffle/ruffle.js');
 for(const file of members)if(file===cores[0]||file.startsWith('LICENSE_')){
  add(path.join(runtime,file),'ruffle/'+file)
 }
 for(const file of ['runtime.html','bridge.js'])add('web/flash/'+file,file);
 return files
}
