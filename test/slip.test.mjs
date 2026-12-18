import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptySlip, normalizeSlip, addItem, removeItem, toggleItem, splitEntry, cardStatus, josa, isNegative,
  buildChecklist, buildMarkdown, slipTitle, checklistText, cleanText, mdFileName, CHECK_KIND, MAX_ITEMS,
} from '../js/slip.js';

function sceneSlip() {
  let s = emptySlip(1);
  s = { ...s, sentence: '2학기 수행평가 파일들 정리해 줘', taskType: 'files' };
  s = addItem(s, 'allow', '이름 바꾸기는 해도 된다');
  s = addItem(s, 'deny', '원본은 지우지 않는다');
  for (const p of splitEntry('반별 폴더 6개, 파일 이름은 반_번호_과목', 'done')) s = addItem(s, 'done', p);
  s = addItem(s, 'ask', '학생 이름이 든 파일을 만나면 멈추고 묻기');
  return s;
}

test('빈 쪽지와 칸 채움 판정', () => {
  const s = emptySlip();
  assert.deepEqual(cardStatus(s), { scope: false, done: false, ask: false, all: false });
  const half = addItem(s, 'allow', '이름 바꾸기');
  assert.equal(cardStatus(half).scope, false, '판단 범위는 두 줄(해도/안 돼) 다 있어야');
  const both = addItem(half, 'deny', '지우기');
  assert.equal(cardStatus(both).scope, true);
  assert.equal(cardStatus({ ...sceneSlip(), sentence: ' ' }).all, false, '문장이 없으면 다 찬 게 아님');
  assert.equal(cardStatus(sceneSlip()).all, true);
});

test('줄 더하기·빼기·토글: 겹침 없음, 빈 줄 무시, 최대 개수', () => {
  let s = emptySlip();
  s = addItem(s, 'done', '  표가   있다 ');
  s = addItem(s, 'done', '표가 있다');
  s = addItem(s, 'done', '   ');
  s = addItem(s, 'nope', 'x');
  assert.deepEqual(s.done, ['표가 있다']);
  s = toggleItem(s, 'done', '표가 있다');
  assert.deepEqual(s.done, []);
  s = toggleItem(s, 'done', '표가 있다');
  s = removeItem(s, 'done', '표가 있다');
  assert.deepEqual(s.done, []);
  for (let i = 0; i < MAX_ITEMS + 5; i++) s = addItem(s, 'ask', `줄 ${i}`);
  assert.equal(s.ask.length, MAX_ITEMS);
});

test('splitEntry: 완료 기준은 쉼표로도 나누고, 다른 칸은 줄바꿈으로만', () => {
  assert.deepEqual(splitEntry('반별 폴더 6개, 파일 이름은 반_번호_과목', 'done'), ['반별 폴더 6개', '파일 이름은 반_번호_과목']);
  assert.deepEqual(splitEntry('학생 이름을 만나면, 멈추고 묻기', 'ask'), ['학생 이름을 만나면, 멈추고 묻기']);
  assert.deepEqual(splitEntry('- 하나\n2) 둘\n\n', 'allow'), ['하나', '둘']);
  assert.deepEqual(splitEntry(null, 'done'), []);
});

test('josa와 부정형 판별', () => {
  assert.equal(josa('정리', '은', '는'), '는');
  assert.equal(josa('파일들', '은', '는'), '은');
  assert.equal(josa('표', '을', '를'), '를');
  assert.equal(josa('A4', '을', '를'), '를');
  assert.equal(josa('3', '을', '를'), '을');
  assert.ok(isNegative('원본은 지우지 않는다'));
  assert.ok(isNegative('외부 공유 금지'));
  assert.ok(!isNegative('원본 파일 지우기'));
});

test('확인표: 아이디어 장면은 4줄(완료 기준 2 + 하지 않기 1 + 멈추고 묻기 1), 글은 적은 그대로', () => {
  const items = buildChecklist(sceneSlip());
  assert.equal(items.length, 4);
  assert.deepEqual(items.map((i) => i.kind), ['done', 'done', 'deny', 'ask']);
  assert.deepEqual(items.map((i) => i.text), ['반별 폴더 6개', '파일 이름은 반_번호_과목', '원본은 지우지 않는다', '학생 이름이 든 파일을 만나면 멈추고 묻기']);
  assert.deepEqual(Object.values(CHECK_KIND), ['완료 기준', '하지 않기', '멈추고 묻기']);
  assert.equal(new Set(items.map((i) => i.id)).size, 4, 'id가 겹치지 않는다');
  assert.ok(items.every((i) => !/—/.test(i.text)), '줄표를 덧붙이지 않는다');
});

test('지시문(짧게): 맡기는 일과 네 목록, 보고 한 문단만', () => {
  const md = buildMarkdown(sceneSlip());
  assert.match(md, /^## 맡기는 일\n2학기 수행평가 파일들 정리해 줘\n\n## 해도 되는 것\n- 이름 바꾸기는 해도 된다\n/);
  assert.match(md, /## 하면 안 되는 것\n- 원본은 지우지 않는다\n- 여기 적지 않은 일은 하기 전에 먼저 물어봐 주세요\./);
  assert.match(md, /## 완료 기준\n- 반별 폴더 6개\n- 파일 이름은 반_번호_과목\n/);
  assert.match(md, /## 물어볼 조건\n아래 상황이 되면 멈추고 먼저 물어봐 주세요\.\n- 학생 이름이 든 파일을 만나면 멈추고 묻기/);
  assert.match(md, /## 끝나면\n한 일을 목록으로 보고하고/);
  assert.match(md, /학생 이름·성적은 보고에 옮겨 적지 마세요\.$/);
  assert.ok(!md.includes('업무 종류'), '짧게에는 업무 종류를 넣지 않는다');
  assert.ok(!md.includes('낱말'), '짧게에는 낱말 풀이가 없다');
  assert.ok(!/^# /m.test(md), '큰 제목으로 문장을 되풀이하지 않는다');
  assert.ok(md.split('\n').length <= 22, `짧게는 짧다: ${md.split('\n').length}줄`);
});

test('지시문(자세히): 업무 종류, 낱말 뜻, 확인표 꼴 보고', () => {
  const md = buildMarkdown(sceneSlip(), { detail: true });
  assert.match(md, /## 맡기는 일\n2학기 수행평가 파일들 정리해 줘\n업무 종류: 파일 정리\n/);
  assert.match(md, /## 문장 속 낱말의 뜻\n- '파일들'은 '해도 되는 것'에 적은 일까지만입니다\.\n- '정리해'는 '해도 되는 것'에 적은 일까지만입니다\./);
  assert.match(md, /## 끝나면 보고할 것\n- 한 일 목록: 무엇을, 어디서, 어떻게 바꿨는지/);
  assert.match(md, /  - \[ \] \(완료 기준\) 반별 폴더 6개\n/);
  assert.match(md, /  - \[ \] \(하지 않기\) 원본은 지우지 않는다\n/);
  assert.match(md, /  - \[ \] \(멈추고 묻기\) 학생 이름이 든 파일을 만나면 멈추고 묻기\n/);
  assert.match(md, /개인정보는 보고에 옮겨 적지 마세요\.$/);
});

test('지시문(자세히): 칸마다 낱말 뜻이 달라지고, 끈 낱말은 빠진다', () => {
  let s = { ...emptySlip(), sentence: '회의록 깔끔하게 다 공유해 줘', dismissed: ['다'] };
  s = addItem(s, 'done', 'A4 한 쪽');
  let md = buildMarkdown(s, { detail: true });
  assert.ok(!md.includes("'다'"), '괜찮다고 끈 낱말은 빠진다');
  assert.match(md, /'깔끔하게'는 '완료 기준'에 적은 상태를 말합니다\./);
  assert.match(md, /'공유해'는 뜻을 정하지 않았습니다\. 해석이 갈리면 먼저 물어봐 주세요\./);
  assert.match(md, /## 해도 되는 것\n- \(비어 있음\)/);
  s = addItem(s, 'ask', '보내기 전에');
  md = buildMarkdown(s, { detail: true });
  assert.match(md, /'공유해'에 해당하는 일이라도 '물어볼 조건'에 걸리면 먼저 물어봐 주세요\./);
  assert.ok(!buildMarkdown(s, { detail: true }).includes('업무 종류'), '업무 종류가 없으면 줄도 없다');
  assert.match(buildMarkdown(emptySlip()), /맡길 일을 아직 쓰지 않았습니다/);
});

test('mdFileName: 날짜와 문장 앞 네 낱말, 파일 이름에 못 쓰는 글자는 뺀다', () => {
  const at = new Date(2026, 11, 18).getTime();
  assert.equal(mdFileName(sceneSlip(), at), '맡김쪽지-20261218-2학기-수행평가-파일들-정리해.md');
  assert.equal(mdFileName({ sentence: 'a/b: "c"? <d>' }, at), '맡김쪽지-20261218-a-b-c-d.md');
  assert.equal(mdFileName(emptySlip(), at), '맡김쪽지-20261218.md');
});

test('normalizeSlip: 이상한 값 바로잡기', () => {
  const s = normalizeSlip({ sentence: 123, taskType: 'zzz', allow: ['a', 'a', '', 5, 'b'], checks: { x: 'ok', y: 'maybe' }, dismissed: ['다', 3], no: -3 });
  assert.equal(s.sentence, '');
  assert.equal(s.taskType, null);
  assert.deepEqual(s.allow, ['a', 'b']);
  assert.deepEqual(s.checks, { x: 'ok' });
  assert.deepEqual(s.dismissed, ['다']);
  assert.equal(s.no, 0);
  assert.deepEqual(normalizeSlip(null).allow, []);
  assert.equal(normalizeSlip({ sentence: 'x'.repeat(500) }).sentence.length, 200);
});

test('제목·확인표 글·cleanText', () => {
  assert.equal(slipTitle(emptySlip()), '제목 없는 쪽지');
  assert.equal(slipTitle({ sentence: '가'.repeat(50) }, 10), '가'.repeat(9) + '…');
  const s = sceneSlip();
  const id = buildChecklist(s)[0].id;
  const txt = checklistText({ ...s, checks: { [id]: 'ok' } });
  assert.match(txt, /^\[v\] \(완료 기준\) 반별 폴더 6개/);
  assert.match(txt, /\[ \] \(하지 않기\) 원본은 지우지 않는다/);
  assert.equal(cleanText(' a \n b '), 'a b');
});
