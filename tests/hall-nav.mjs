import assert from 'node:assert/strict';
globalThis.window=globalThis;
globalThis.CanvasRenderingContext2D=class {};
globalThis.document={};
globalThis.localStorage={getItem:()=>null};
const ui=await import('../web/views.js');
const {renderReader}=await import('../web/reader.js');
const state={self:{avatar:0,name:'测试'},room:null,cat:'all',fav:[],focus:'tree',
 prefs:{gameOrder:['ice','blade']},net:'online',page:'home'};
for(const [page,selected] of Object.entries({home:'home',reader:'reader',lobby:'home',day:'day',my:'me'})){
 const nav=ui.tabsHtml({...state,page});
 const tabs=[...nav.matchAll(/<button data-action="(\w+)"([^>]*)>.*?<span>(.*?)<\/span><\/button>/g)];
 assert.deepEqual(tabs.map(t=>[t[1],t[3]]),[['home','大厅'],['reader','阅读'],['day','日常'],['me','我的']]);
 assert.deepEqual(tabs.filter(t=>t[2].includes('aria-current="page"')).map(t=>t[1]),[selected]);
 assert(!nav.includes('undefined'));
}
assert.match(renderReader(),/<main id="reader"/);
const home=ui.home(state);
for(const key of ['friends','join','tree','cinema','cinema/xt','cinema/hg','gameOrder','detail/drift']){
 assert(home.includes('data-action="'+key+'"'));
}
assert(!home.includes('id="code"'));
const join=ui.dialog(state,'join'),create=ui.dialog(state,'friends');
for(const view of [join,create])assert.equal(view.match(/data-arrival checked/g)?.length,1);
assert(join.includes('id="enter"')&&join.includes('id="code"'));
assert(create.includes('data-action="create/ice"'));
const room={phase:'lobby',game:'ice',seat:0,host:0,code:'123456',
 players:[{...state.self,online:true,ready:false},null]};
Object.assign(state,{page:'lobby',room});
let open=ui.lobby(state);
assert(open.includes('data-watch-caption>打开<')&&open.includes('等待好友')&&open.includes('aria-expanded="true"'));
room.players[1]={name:'<b>好友</b>',avatar:1,ready:true,online:true};
open=ui.lobby(state);
assert(open.includes('&lt;b&gt;好友&lt;/b&gt;')&&open.includes('已准备')&&!open.includes('先自己看'));
for(const key of ['copy','friends','quit','call','chooseNew','how','practice/ice','ready','cinema','cinema/xt','cinema/hg','gameOrder','day','reader']){
 assert.equal(open.split('data-action="'+key+'"').length,2,key);
}
room.players[0].ready=true;
assert(ui.roomPanel(state).includes('取消准备'));
room.game='sand';
assert(!ui.roomPanel(state).includes('data-action="ready"'));
const collapsed=ui.home({...state,page:'home'});
assert(collapsed.includes('aria-expanded="false"')&&!collapsed.includes('data-action="quit"'));
assert(collapsed.includes('复制房间码 123456')&&!collapsed.includes('data-action="join"'));
console.log('PASS four tabs, hall room controls, opt-in video, spectator mode and shared activities');
