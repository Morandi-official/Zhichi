import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {suites} from '../web/score-index.js';
import {catalog} from '../web/catalog.js';
import {packageFlash} from './flash-assets.mjs';
const lean=process.argv.includes('--lean');
const prod='wss://games.example.invalid/v1/play';
const laboratory=process.argv.includes('--lab');
if(!laboratory && prod.includes('.invalid/'))throw Error('Select a game service with python3 tools/service.py first');
const host=laboratory?'ws://127.0.0.1:4316/v1/play':prod;
assert.deepEqual(Object.keys(catalog),['blade','ice','drift','air','box','papa','slime','sand','rabbit']);
const dest=path.resolve(lean?'lab/leanweb':laboratory?'lab/fixture':'lab/assets');
fs.mkdirSync(dest,{recursive:true});
assert.equal(fs.realpathSync(dest),dest);
const versionCode=Number(fs.readFileSync('android/AndroidManifest.xml','utf8').match(/android:versionCode="(\d+)"/)?.[1]);
assert(Number.isSafeInteger(versionCode)&&versionCode>0);
const bundle=await build({entryPoints:['web/app.js'],bundle:true,minify:true,charset:'utf8',format:'iife',
 platform:'browser',legalComments:'none',target:'chrome73',define:{__PLAY_HOST__:JSON.stringify(host),__DUO_BUILD__:String(versionCode)},write:false});
let code=bundle.outputFiles[0].text;
assert.ok(code.includes(host));
assert.ok(!code.includes('arcadeQA'));
if(!laboratory){
 assert.ok(!code.includes('ws://127.0.0.1'));
 assert.ok(!code.includes('PRIVATE KEY'));
}
for(const game of Object.values(catalog))assert.ok(code.includes(game.name),game.name);
fs.writeFileSync(dest+'/app.js',code);
const html=fs.readFileSync('web/index.html','utf8').replace('type="module" ','');
fs.writeFileSync(dest+'/index.html',html);
await build({entryPoints:['web/style.css'],minify:true,charset:'utf8',bundle:false,target:'chrome73',outfile:dest+'/style.css'});
const media=['mirror.css',...fs.readdirSync('web/christmas')
 .filter(f=>/^[a-z0-9_-]+[.](?:html|js|webp|jpg)$/.test(f)).map(f=>'christmas/'+f),
 'flash-layout.css','game-keyboard.css','cinema.css','calls/phone.css','calls/audio-worklet.js','art/duo.webp','art/sand-sky.svg',
 ...fs.readdirSync('web/art/air').filter(f=>/^[a-z0-9_]+\.(png|wav)$/.test(f)).map(f=>'art/air/'+f),
 'portraits/friends.webp',
 'art/studio/0.webp'
];

for(const k of Object.keys(catalog))for(let n=0;n<3;n++)media.push('previews/'+k+'-'+n+'.webp')
const tracks=Object.entries(suites).flatMap(([slug,songs])=>songs.map((song,i)=>'score/'+slug+'-'+i+'.ogg'));
assert.deepEqual(Object.keys(suites),['menu-0']);
assert.equal(tracks.length,6);
assert.equal(new Set(tracks).size,tracks.length);
assert(tracks.every(s=>/^score\/[a-z]+-\d+-\d+\.ogg$/.test(s)));
if(!lean)media.push(...tracks);
// Only remove previously generated game assets from this build's own folder.
// Keep the source art, recordings and any unrecognised files untouched.
for(const [dir,retired] of [
 ['flash/ruffle',/^ruffle_web-wasm_mvp_bg\.[A-Z0-9]+\.wasm$/],
 ['art/conquest',/^[a-z0-9]+\.(webp|ogg|webm)$/],
 ['previews',/^(sky|bastion|conquest)-[012]\.webp$/],
 ['score',/^sky-[0-5]-[012]\.ogg$/]
]){
 const root=path.join(dest,dir);
 if(!fs.existsSync(root))continue;
 assert(fs.lstatSync(root).isDirectory());
 for(const entry of fs.readdirSync(root,{withFileTypes:true})){
   if(entry.isFile()&&retired.test(entry.name))fs.unlinkSync(path.join(root,entry.name));
 }
}
for(const f of media){
 const file=process.env.DUO_SAND_PREVIEWS&&/^previews\/sand-[012]\.webp$/.test(f)
  ?path.join(process.env.DUO_SAND_PREVIEWS,path.basename(f)):'web/'+f;
 assert(fs.lstatSync(file).isFile(),f);
 assert(fs.statSync(file).size>80,f);
 fs.mkdirSync(path.dirname(dest+'/'+f),{recursive:true});
 fs.copyFileSync(file,dest+'/'+f)
}
const flash=packageFlash(dest);
// Only the pinned, offline game is extracted. Never package the desktop
// launcher, source HTML or the ZIP itself. Reject any stale asset types.
const sandRoot=path.join(dest,'sand');
const sandZip=process.env.DUO_SAND_ZIP||path.join(process.env.DUO_SWF_ROOT||'.','沙桶消消乐.zip');
execFileSync('python3',['-I','tools/sand.py',sandZip,sandRoot],{stdio:'inherit'});
const sandAPK=process.env.DUO_SAND_APK||'shahuaxiaoxiaoxiao.apk';
for(const tool of ['sand-world','sand-art'])execFileSync('python3',['-I','tools/'+tool+'.py',sandAPK,sandRoot],{stdio:'inherit'});
execFileSync('python3',['-I','tools/sand-icon.py',sandRoot],{stdio:'inherit'});
const sand=fs.readdirSync(sandRoot,{recursive:true,withFileTypes:true}).filter(f=>!f.isDirectory()).map(f=>{
 const name=path.relative(dest,path.join(f.parentPath,f.name)).split(path.sep).join('/');
 assert(f.isFile()&&(name==='sand/runtime.html'||/^sand\/.+\.(?:js|json|css|dbbin|txt|png|jpg|mp3|ogg|wav)$/.test(name)),name);
 return name
});
assert(sand.includes('sand/runtime.html')&&sand.includes('sand/host.js')&&sand.includes('sand/launcher.png'));
const files=fs.readdirSync(dest,{recursive:true,withFileTypes:true}).filter(f=>!f.isDirectory());
const expected=new Set(['app.js','index.html','style.css',...media,...flash,...sand]);
assert.equal(files.length,expected.size);
assert(files.every(f=>f.isFile() && expected.has(path.relative(dest,path.join(f.parentPath,f.name)))));
console.log({target:host,games:Object.keys(catalog).length,assetCount:files.length,bundleBytes:Buffer.byteLength(code),music:lean?0:tracks.length});
