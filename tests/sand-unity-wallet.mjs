// Exercise a switch across native, classic and redemption boundaries. Unity
// and the WebView persist independently and can be killed between commits.
import assert from 'node:assert/strict';
import {SandLedger,key,snapshot,walletPort} from '../web/games/sand-wallet.js';
const values=new Map(),storage={
 setItem(k,v){assert.equal(k,key);values.set(k,v)},
 getItem(k){return values.get(k)||null}
};
const home=[520,3,3,3,0,1],board=[520,3,3,3,0,2];
for(const bad of [null,{},[520],[-1,3,3,3,0,1],[520,3,3,3,1.5,0],[520,3,3,3,0,3],[520,3,3,100000,0,1]])assert(!snapshot(bad));
assert(snapshot(home)&&snapshot(board));
const start=new SandLedger(storage);
const first=start.begin(home);
assert.deepEqual(first.items,[3,3,3]);
assert.throws(()=>start.begin(home));
first.coins-=380;first.items[2]++;start.save(first);
let commits=0;
async function purchase(...args){
 assert.deepEqual(args,[520,3,140,4]);commits++;return [140,3,3,4,0,1]
}
assert(!await start.settle([530,3,3,3,0,1],purchase)); // independent edits
assert(!await start.settle([520,3,3,4,0,1],purchase));
assert(!await start.settle(null,purchase));
assert(!await start.settle(board,async()=>null));
assert(start.load().base);assert.equal(commits,0);
const reopened=new SandLedger(storage);
assert(await reopened.settle(board,purchase));
assert.equal(commits,1);
assert(!reopened.load().base);
assert(await reopened.settle(board,purchase));assert.equal(commits,1);
const prize=reopened.begin([140,0,1,4,19,1]);
prize.gifts.push('079');prize.coins+=500;reopened.save(prize);
// Simulate an ack lost after a successful native commit.
assert(!await reopened.settle([140,0,1,4,19,1],async()=>null));
const got=[640,0,1,4,19,1];
assert(await new SandLedger(storage).settle(got,purchase));
assert.equal(commits,1);assert.deepEqual(start.load().gifts,['079']);
start.begin(got);
assert(await start.settle(got,purchase));assert.equal(commits,1);
globalThis.window={};
let args;
const port=walletPort({sandWallet(...a){args=a}},'round');
const pending=port.send('read');
assert.equal(args.length,7);
const [token,id]=args;
window.duoSandWallet('wrong',id,got);
window.duoSandWallet(token,id+1,got);
window.duoSandWallet(token,id,board);
assert.deepEqual(await pending,board);
const stale=port.send('return',520,3,140,4);
port.close();
assert.equal(await stale,null);assert.equal(window.duoSandWallet,undefined);
assert.equal(await port.send('read'),null);
values.set(key,'invalid');assert.throws(()=>start.begin(got));
console.log('Unity wallet: CAS, recovery, idempotence, gifts, token checks, invalid data and exits OK');
