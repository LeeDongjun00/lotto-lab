import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateDraw, validNumberSet, getFrequency, pickNumbers, randomInt } from '../lib.js';

const data = JSON.parse((await readFile(new URL('../data/draws.json', import.meta.url), 'utf8')).replace(/^\uFEFF/, ''));
const valid = { drawNo: 1251, date: '2026-11-21', numbers: [1, 7, 15, 25, 33, 45], bonusNo: 9 };

test('archive contains 1,253 valid, consecutive, weekly draws', () => {
  assert.equal(data.draws.length, 1253);
  const sorted = [...data.draws].sort((a,b)=>a.drawNo-b.drawNo);
  sorted.forEach((draw, index) => {
    assert.equal(validateDraw(draw), '', `round ${draw.drawNo}`);
    assert.equal(draw.drawNo, index+1);
    if (index) assert.equal(Date.parse(draw.date)-Date.parse(sorted[index-1].date),604800000);
  });
  assert.deepEqual(sorted[0].numbers,[10,23,29,33,37,40]);
  assert.equal(sorted.at(-1).date,'2026-12-05');
});

test('validation rejects duplicate, out of range, bonus overlap and invalid dates', () => {
  assert.equal(validateDraw(valid),'');
  for(const change of [{numbers:[1,1,2,3,4,5]}, {numbers:[0,1,2,3,4,5]}, {numbers:[1,2,3,4,5,46]}, {numbers:[1,2,3,4,5]}, {numbers:[1,2,3,4,5,6.5]}, {bonusNo:1}, {bonusNo:46}, {date:'2026-02-30'}, {date:'invalid'}, {drawNo:0}, {drawNo:1.5}]) assert.ok(validateDraw({...valid,...change}));
});

test('a fixed pick requires exactly six distinct integer numbers in the lottery range', () => {
  assert.ok(validNumberSet([45, 34, 23, 12, 8, 3]));
  for (const value of [null, {}, [], [1,2,3,4,5], [1,2,3,4,5,5], [0,1,2,3,4,5], [1,2,3,4,5,46], [1,2,3,4,5,NaN], [1,2,3,4,5,'6'], [1,2,3,4,5,6.5]]) assert.equal(validNumberSet(value), false);
});

test('statistics count six main numbers per draw and exclude bonuses', () => {
  const frequency=getFrequency([valid]);
  assert.equal(frequency.find(n=>n.number===9).count,0);
  assert.equal(frequency.find(n=>n.number===45).count,1);
  assert.equal(getFrequency(data.draws).reduce((sum,n)=>sum+n.count,0),7518);
});

test('all modes return six unique valid numbers, including with no archive', () => {
  for(const mode of ['random','hot','cold']) for(const source of [[],data.draws]) for(let i=0;i<150;i++) {
    const pick=pickNumbers(mode,source);
    assert.equal(pick.length,6);
    assert.equal(new Set(pick).size,6);
    assert.ok(pick.every(n=>Number.isInteger(n)&&n>=1&&n<=45));
  }
});

test('unbiased random selection retries values outside divisible range', () => {
  let calls=0;
  const fakeCrypto={getRandomValues(buffer){buffer[0]=calls++===0?4294967295:91;}};
  assert.equal(randomInt(45,fakeCrypto),1);
  assert.equal(calls,2);
});

test('variable-sized draws return exactly the requested count without duplicates', () => {
  for (const mode of ['random', 'hot', 'cold']) for (const count of [1,3,6,7,15,45]) {
    const numbers = pickNumbers(mode, data.draws, count);
    assert.ok(validNumberSet(numbers, count));
    if (count === 45) assert.deepEqual([...numbers].sort((a,b)=>a-b), Array.from({length:45},(_,i)=>i+1));
  }
  for (const count of [0,46,-1,1.5,NaN,'6']) assert.throws(()=>pickNumbers('random',[],count),RangeError);
  assert.equal(validNumberSet([1],1),true);
  assert.equal(validNumberSet([1,1],2),false);
  assert.equal(validNumberSet([1],0),false);
});
