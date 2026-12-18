import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KEY, emptyState, parseState, upsertSlip, removeSlip, findSlip, recordReturn, suggestAsks, violationToAsk,
  journalSummary, removeJournal, createStore, MAX_SLIPS,
} from '../js/store.js';
import { emptySlip, addItem, buildChecklist } from '../js/slip.js';

function memStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}

function filesSlip() {
  let s = { ...emptySlip(1), sentence: '2학기 수행평가 파일들 정리해 줘', taskType: 'files' };
  s = addItem(s, 'allow', '파일 이름 바꾸기');
  s = addItem(s, 'deny', '원본 파일 지우기');
  s = addItem(s, 'done', '반별 폴더가 따로 있다');
  s = addItem(s, 'ask', '같은 이름의 파일이 겹치면');
  return s;
}

test('parseState: 깨진 값·빈 값은 빈 상태', () => {
  assert.deepEqual(parseState(null), emptyState());
  assert.deepEqual(parseState('{bad'), emptyState());
  assert.deepEqual(parseState('7').slips, []);
  const st = parseState(JSON.stringify({ slips: [{ sentence: 'a' }, null], journal: [{ id: 'j', items: [] }, { nope: 1 }], sound: false }));
  assert.equal(st.slips.length, 2);
  assert.equal(st.journal.length, 1);
  assert.equal(st.sound, false);
  assert.equal(st.detail, false, '지시문은 짧게가 기본');
  assert.equal(parseState(JSON.stringify({ detail: true })).detail, true);
  assert.equal(parseState(JSON.stringify({ detail: 'yes' })).detail, false);
});

test('쪽지 저장: 번호 매기기, 같은 id는 바꿔 끼움, 맨 앞으로, 최대 개수', () => {
  let st = emptyState();
  const a = filesSlip();
  st = upsertSlip(st, a, 10);
  assert.equal(st.slips[0].no, 1);
  assert.equal(st.counter, 1);
  st = upsertSlip(st, { ...st.slips[0], sentence: '바뀐 문장' }, 20);
  assert.equal(st.slips.length, 1);
  assert.equal(st.slips[0].no, 1, '같은 쪽지는 번호 그대로');
  assert.equal(st.slips[0].sentence, '바뀐 문장');
  assert.equal(st.slips[0].updatedAt, 20);
  const b = { ...emptySlip(2), id: 'b', sentence: 'b' };
  st = upsertSlip(st, b, 30);
  assert.equal(st.slips[0].id, 'b');
  assert.equal(st.slips[0].no, 2);
  assert.equal(findSlip(st, 'b').sentence, 'b');
  st = removeSlip(st, 'b');
  assert.equal(findSlip(st, 'b'), null);
  for (let i = 0; i < MAX_SLIPS + 5; i++) st = upsertSlip(st, { ...emptySlip(i), id: 'x' + i });
  assert.equal(st.slips.length, MAX_SLIPS);
});

test('쪽지 일지 → 어긴 줄이 다음 쪽지의 물어볼 조건 추천이 된다', () => {
  const s = filesSlip();
  const items = buildChecklist(s);
  const checks = {};
  checks[items.find((i) => i.kind === 'deny').id] = 'bad';
  checks[items.find((i) => i.kind === 'done').id] = 'ok';
  checks[items.find((i) => i.kind === 'ask').id] = 'bad';
  let st = recordReturn(emptyState(), { ...s, checks }, 100);
  assert.equal(st.journal.length, 1);
  assert.deepEqual(journalSummary(st.journal[0]), { ok: 1, bad: 2, none: 0 });
  assert.deepEqual(suggestAsks(st, 'files'), ["'원본 파일 지우기'를 해야 할 것 같으면", '같은 이름의 파일이 겹치면']);
  assert.deepEqual(suggestAsks(st, 'draft'), [], '다른 업무 종류에는 추천하지 않는다');
  assert.equal(suggestAsks(st, null).length, 2);
  // 같은 줄을 또 어겨도 추천은 한 번
  st = recordReturn(st, { ...s, checks }, 200);
  assert.equal(suggestAsks(st, 'files').length, 2);
  assert.equal(suggestAsks(st, 'files', 1).length, 1);
  st = removeJournal(st, st.journal[0].id);
  assert.equal(st.journal.length, 1);
});

test('violationToAsk 문장 꼴', () => {
  assert.equal(violationToAsk({ kind: 'done', source: '반별 폴더가 따로 있다' }), "'반별 폴더가 따로 있다'를 맞추기 어려우면");
  assert.equal(violationToAsk({ kind: 'done', source: 'A4 한 쪽' }), "'A4 한 쪽'을 맞추기 어려우면");
  assert.equal(violationToAsk({ kind: 'deny', source: '원본은 지우지 않는다' }), "'원본은 지우지 않는다'를 지키기 어려우면");
  assert.equal(violationToAsk({ kind: 'ask', source: '같은 이름이면' }), '같은 이름이면');
  assert.equal(violationToAsk({ kind: 'done', source: '  ' }), '');
});

test('createStore: 저장·다시 읽기·저장 실패 대비', () => {
  const mem = memStorage();
  const a = createStore(mem);
  assert.equal(a.persistent, true);
  const r = a.set(upsertSlip(a.get(), filesSlip()));
  assert.equal(r.ok, true);
  assert.ok(mem.map.has(KEY));
  const b = createStore(mem);
  assert.equal(b.get().slips.length, 1);
  assert.equal(b.get().slips[0].sentence, '2학기 수행평가 파일들 정리해 줘');

  const broken = { getItem: () => { throw new Error('막힘'); }, setItem: () => { throw new Error('가득'); } };
  const c = createStore(broken);
  assert.equal(c.persistent, false);
  const r2 = c.set({ ...c.get(), sound: false });
  assert.equal(r2.ok, false);
  assert.equal(c.get().sound, false, '메모리에는 남는다');

  const d = createStore(null);
  assert.equal(d.persistent, false);
  assert.equal(d.set(emptyState()).ok, false);
});
