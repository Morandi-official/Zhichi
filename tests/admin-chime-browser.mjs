// Optional functional smoke test. Run with Node and Playwright installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {origin,panel,immediate} from './chime-fixture.mjs';

test('admin mobile controls, Beijing time outside China, replacement and stale cancel',async t=>{
 const {chromium}=createRequire(import.meta.url)('playwright');
 const executablePath=process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
 const browser=await chromium.launch({headless:true,executablePath});
 t.after(()=>browser.close());
 const p=await panel(t),errors=[];
 let delayStatus,releaseStatus;
 const ctx=await browser.newContext({viewport:{width:360,height:800},isMobile:true,
   hasTouch:true,timezoneId:'America/Los_Angeles',locale:'zh-CN',serviceWorkers:'block'});
 // Route every request into the in-memory admin fixture, including login.
 await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin||!url.pathname.startsWith('/admin/')){
     errors.push(url.pathname);return route.abort();
   }
   const headers={host:url.host,...await req.allHeaders()};
   const {status,headers:responseHeaders,text}=await p.request(url.pathname,req.method(),headers,req.postData());
   if(delayStatus&&url.pathname==='/admin/api/status'){
     delayStatus();delayStatus=null;
     await new Promise(resolve=>{releaseStatus=resolve});
   }
   await route.fulfill({status,headers:responseHeaders,body:text});
 });
 const page=await ctx.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(5000);
 const el=selector=>page.locator(selector);
 const tap=selector=>el(selector).tap();
 const waitText=(id,part)=>el(id).filter({hasText:part}).waitFor();
 const approve=async()=>{
   await tap('#approve');
   await el('#confirm').waitFor({state:'hidden'});
 };
 const noOverflow=async()=>{
   const result=await page.evaluate(()=>({
     doc:document.documentElement.scrollWidth<=window.innerWidth,
     panel:document.querySelector('#chime').scrollWidth<=document.querySelector('#chime').clientWidth,
     buttons:[...document.querySelectorAll('#chime button')].every(b=>!b.offsetWidth||b.offsetHeight>=44)
   }));
   assert.deepEqual(result,{doc:true,panel:true,buttons:true});
 };
 await page.goto(origin+'/admin/#chime');
 await el('[name=username]').fill('fixture');
 await el('[name=password]').fill('unused');
 await tap('#login button');
 await waitText('#chimeStatus','未设置');
 await waitText('#chime','星愿新年');
 assert.equal(await el('#chime a').count(),0);
 await noOverflow();
 await el('#chimeTime').fill('2000-01-01T00:00');
 await tap('#chimeForm button');
 assert.equal(await el('#chimeTime').evaluate(field=>field.checkValidity()),false);
 assert.equal(p.events.length,0);
 // Keep the old, empty snapshot in flight while the administrator schedules.
 const pending=new Promise(resolve=>{delayStatus=resolve});
 await tap('#refresh');
 await pending;
 const year=new Date().getUTCFullYear()+2;
 const date=year+'-01-01T00:00';
 await el('#chimeTime').fill(date);
 await tap('#chimeForm button');
 await waitText('#description',(year-1)+'-12-31 23:59:50');
 await waitText('#description',year+'-01-01 00:00:00');
 await approve();
 await waitText('#chimeTarget',year+'-01-01 00:00:00');
 assert.equal(p.events[0].target,Date.parse(date+':00+08:00'));
 const fresh=page.waitForResponse(async response=>response.url().endsWith('/api/status')&&
   (await response.json()).chime?.id===p.events[0].id);
 releaseStatus();
 await fresh;
 await waitText('#chimeTarget',year+'-01-01 00:00:00');
 await noOverflow();
 for(const width of [320,390,768,1024,1366]){
   await page.setViewportSize({width,height:800});
   await noOverflow();
   if(process.env.CHIME_SHOTS&&[320,390,1366].includes(width))
     await el('#chime').screenshot({path:process.env.CHIME_SHOTS+'/chime-'+width+'.png'});
 }
 await page.setViewportSize({width:360,height:800});
 await tap('#startChime');
 await waitText('#description','将替换原定');
 await waitText('#description','星愿新年');
 await approve();
 assert.equal(p.events.length,2);
 assert.notEqual(p.events[0].id,p.events[1].id);
 await tap('#cancelChime');
 await waitText('#cancel','保留倒计时');
 // Another administrator supersedes this run while confirmation is open.
 await p.login();
 const replacement=await p.post('chime',{...immediate,expectedId:p.events[1].id});
 assert.equal(replacement.status,200);
 await tap('#approve');
 await waitText('#problem','倒计时已变更或结束');
 assert.equal(p.events.length,3);
 const updated=page.waitForResponse(r=>r.url().endsWith('/api/status'));
 await tap('#cancel');
 await updated;
 await tap('#cancelChime');
 await approve();
 await waitText('#chimeStatus','未设置');
 assert.deepEqual(p.events.slice(3),[null]);
 await tap('#logout');
 await el('#signin').waitFor();
 assert.equal(await el('#chimeClock').textContent(),'');
 assert.deepEqual(errors,[]);
});
