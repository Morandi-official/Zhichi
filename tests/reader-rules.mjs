import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
try{
 const page=await browser.newPage();
 const attempted=[];
 await page.route('**/*',route=>{attempted.push(route.request().url());return route.abort()});
 const rules=(await readFile(new URL('../web/reader-rules.js',import.meta.url),'utf8')).replace("import {readerNative} from './profile-store.js';","const readerNative=window.readerNative;");
 const catalog=JSON.parse((await readFile(new URL('../web/reader-catalog.js',import.meta.url),'utf8')).replace(/^export default /,'').trim().replace(/;$/,''));
 const output=await page.evaluate(async({rules,catalog})=>{
  const fixtures=new Map(),requests=[];
  let engine;
  window.readerNative=(op,args)=>{
   const req=JSON.parse(args);
   requests.push(req);
   const text=fixtures.get(req.url);
   queueMicrotask(()=>engine.fetched({id:req.id,url:req.url,text,error:!text}));
   return true
  };
  const uri=URL.createObjectURL(new Blob([rules],{type:'text/javascript'}));
  engine=await import(uri);
  const {usable,search,contents,readChapter,imported}=engine;
  const invalid=catalog.filter(r=>!usable(r)).map(r=>r.bookSourceName);
  const host='https://www.example.org';
  const r={bookSourceName:'测试',bookSourceUrl:host,searchUrl:'/s?k={{key}}&p={{page}}',ruleSearch:{bookList:'class.card group@li!0:-1',name:'a.0@text',bookUrl:'a@href'},ruleBookInfo:{tocUrl:'text.目录@tag.a@href'},ruleToc:{chapterList:'//dl/dt[2]/following-sibling::dd/a',chapterName:'/text()',chapterUrl:'/@href',nextTocUrl:'option@value'},ruleContent:{content:'//div[@id="c"]//text()',nextContentUrl:'text.下一页@href'}};
  fixtures.set(host+'/s?k=%E4%B9%A6&p=1','<img src="https://leak.invalid/" onerror="window.leak=1"><script>window.leak=2</script><ul class="group card"><li>first</li><li><a href="/b">书</a></li><li>last</li></ul>');
  fixtures.set(host+'/b','<a href="/t"><span>目录</span></a>');
  fixtures.set(host+'/t','<dl><dt>推荐</dt><dt>正文</dt><dd><a href="/1">一</a></dd></dl><select><option value="/t">一</option><option value="/t2">二</option></select>');
  fixtures.set(host+'/t2','<dl><dt>推荐</dt><dt>正文</dt><dd><a href="/1">一</a></dd><dd><a href="/2">二</a></dd></dl><select><option value="/t">一</option></select>');
  fixtures.set(host+'/1','<div id="c">甲<br>乙</div><a href="/1-2">下一页</a>');
  fixtures.set(host+'/1-2','<div id="c">丙</div><a href="/2">下一页</a>');
  const [hit]=await search(r,'书'),book=await contents(r,hit),chapter=await readChapter(r,book.urls[0],book.urls[1]);
  const json={...r,ruleSearch:{bookList:'$.rows[*]',name:'$.name',bookUrl:'/book/{{$.id}}'},ruleBookInfo:{},ruleToc:{chapterList:'$.chapters',chapterName:'$.title',chapterUrl:'$.url'},ruleContent:{content:'$.text'}};
  fixtures.set(host+'/s?k=x&p=1','{"rows":[{"name":"JSON","id":4}]}');
  fixtures.set(host+'/book/4','{"chapters":[{"url":"/ch","title":"四"}]}');
  fixtures.set(host+'/ch','{"text":"你好"}');
  const [jh]=await search(json,'x'),jb=await contents(json,jh),jc=await readChapter(json,jb.urls[0]);
  const wt=catalog.find(x=>x.bookSourceName==='梧桐中文');
  fixtures.set('https://www.wtzw.com/search-%E4%B9%A6.html?p=1','<ul class="w_picTxt_lr"><li><a href="/cover"></a><a href="/b">梧桐书</a><span>类型</span><span>作者甲</span></li></ul>');
  fixtures.set('https://www.wtzw.com/b','<ul class="w_ulTxt"><li><a href="/c">第一章<i>V</i></a></li></ul>');
  fixtures.set('https://www.wtzw.com/c','<div class="article"><p>正文甲</p><p>正文乙</p></div>');
  const [wh]=await search(wt,'书'),wb=await contents(wt,wh),wc=await readChapter(wt,wb.urls[0]);
  const gb=catalog.find(x=>x.bookSourceName==='书满屋网');
  fixtures.set('https://mip.shumw.com/s.php','<div class="line"><a>武侠</a><a href="/b">正文</a><a>作者乙</a></div>');
  const [gh]=await search(gb,'书');
  const bad=[{...r,bookSourceUrl:'https://127.0.0.1'}, { ...r,searchUrl:'https://{{key}}.example.org/' },{...r,jsLib:'alert(1)'},{...r,searchUrl:'https://x.example/s?q={{key}},{"webView":true}'},{...r,ruleSearch:{...r.ruleSearch,bookList:'$.data[?(@.bad)]'}},{...r,ruleContent:{content:'@js:alert(1)'}}];
  return {wh,wb,wc,gh,invalid,hit,book,chapter,jh,jb,jc,requests,leak:window.leak,imports:imported(JSON.stringify([r,json,...bad])).length,bad:bad.filter(usable).length}
 },{rules,catalog});
 console.log('Reader catalogue',catalog.length,'unsupported',output.invalid);
 assert.deepEqual(output.invalid,[]);
 assert.equal(output.hit.name,'书');
 assert.deepEqual(output.book.toc,['一','二']);
 assert.equal(output.chapter,'甲\n乙\n丙');
 assert.equal(output.jh.name,'JSON');assert.deepEqual(output.jb.toc,['四']);assert.equal(output.jc,'你好');
 assert.equal(output.imports,1);assert.equal(output.bad,0);assert.equal(output.leak,undefined);
 assert.equal(output.wh.name,'梧桐书');assert.equal(output.wh.author,'作者甲');
 assert.deepEqual(output.wb.toc,['第一章']);assert.equal(output.wc,'正文甲\n正文乙');
 assert.equal(output.gh.author,'作者乙');
 assert.equal(output.requests.at(-1).body,'s=%CA%E9&type=articlename');
 assert.equal(output.requests.length,13);assert.deepEqual(attempted,[]);
 console.log('Reader fixtures passed')
}finally{await browser.close()}
