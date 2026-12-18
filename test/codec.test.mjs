import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeTemplate, decodeTemplate, readHash, shareUrl } from '../js/codec.js';
import { emptySlip } from '../js/slip.js';

const sample = {
  ...emptySlip(),
  sentence: '학년 협의회 회의록 깔끔하게 정리해 줘 🙂',
  taskType: 'minutes',
  allow: ['결정된 일과 할 일 따로 뽑기'],
  deny: ['말하지 않은 내용 덧붙이기'],
  done: ['A4 한 쪽 안에 들어간다'],
  ask: ['결정인지 의견인지 헷갈리면'],
  dismissed: ['잘'],
  checks: { 'done:A4 한 쪽 안에 들어간다': 'bad' },
};

test('틀 담기·꺼내기: 한글·이모지 그대로, 체크 결과는 빠짐', () => {
  const code = encodeTemplate(sample);
  assert.match(code, /^v1\.[A-Za-z0-9_-]+$/);
  const back = decodeTemplate(code);
  assert.equal(back.sentence, sample.sentence);
  assert.equal(back.taskType, 'minutes');
  assert.deepEqual(back.allow, sample.allow);
  assert.deepEqual(back.deny, sample.deny);
  assert.deepEqual(back.done, sample.done);
  assert.deepEqual(back.ask, sample.ask);
  assert.deepEqual(back.dismissed, ['잘']);
  assert.deepEqual(back.checks, {});
  assert.notEqual(back.id, sample.id, '받은 틀은 새 쪽지');
});

test('깨진 틀은 null', () => {
  assert.equal(decodeTemplate(''), null);
  assert.equal(decodeTemplate('v2.abc'), null);
  assert.equal(decodeTemplate('v1.@@@'), null);
  assert.equal(decodeTemplate('v1.' + Buffer.from('not json').toString('base64url')), null);
  assert.equal(decodeTemplate('v1.' + Buffer.from('[1,2]').toString('base64url')), null);
  assert.equal(decodeTemplate('v1.' + Buffer.from('{}').toString('base64url')), null, '빈 틀');
  assert.equal(decodeTemplate('v1.' + Buffer.from([0xff, 0xfe]).toString('base64url')), null, 'UTF-8 아님');
  assert.equal(decodeTemplate('v1.' + 'A'.repeat(20000)), null, '너무 김');
  assert.equal(decodeTemplate(null), null);
});

test('나쁜 값은 바로잡혀 들어온다', () => {
  const evil = { s: 'x'.repeat(999), t: 'bad', a: ['<img src=x onerror=alert(1)>', 7], d: 'no', c: [], q: [] };
  const back = decodeTemplate('v1.' + Buffer.from(JSON.stringify(evil)).toString('base64url'));
  assert.equal(back.sentence.length, 200);
  assert.equal(back.taskType, null);
  assert.deepEqual(back.allow, ['<img src=x onerror=alert(1)>'], '글자 그대로(화면은 textContent로만 그림)');
  assert.deepEqual(back.deny, []);
});

test('주소 해시 읽기·나눔 주소 만들기', () => {
  const url = shareUrl('https://ex.com/slip/index.html#old', sample);
  assert.ok(url.startsWith('https://ex.com/slip/index.html#t=v1.'));
  const hash = url.slice(url.indexOf('#'));
  assert.equal(readHash(hash).sentence, sample.sentence);
  assert.equal(readHash('#x=1&t=' + encodeURIComponent(encodeTemplate(sample))).taskType, 'minutes');
  assert.equal(readHash('#nothing'), null);
  assert.equal(readHash(undefined), null);
});
