import assert from 'node:assert/strict';
import {gameOrder} from '../web/game-order.js';
const ids=['blade','ice','drift','air','box','papa','slime','sand','rabbit'],saved=['rabbit','blade','unknown','rabbit','__proto__',{},null];
assert.deepEqual(gameOrder(saved,ids),['rabbit',...ids.filter(x=>x!=='rabbit')]);
assert.deepEqual(gameOrder(null,ids),ids);
assert.deepEqual(gameOrder(['rabbit','blade'],['blade','new']),['blade','new']);
assert.deepEqual(gameOrder(saved,ids).filter(id=>['blade','rabbit'].includes(id)),['rabbit','blade']);
console.log('Game ordering and filtered favorites pass');
