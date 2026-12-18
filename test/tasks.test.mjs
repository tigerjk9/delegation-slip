import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TASK_TYPES, guessTaskType, chipsFor, taskById, LISTS } from '../js/tasks.js';

test('업무 종류 다섯 가지, 칸마다 추천 칩 4개 이상', () => {
  assert.deepEqual(TASK_TYPES.map((t) => t.label), ['파일 정리', '문서 초안', '자료 조사', '시간표', '회의록']);
  for (const t of TASK_TYPES) for (const l of LISTS) assert.ok(t.chips[l].length >= 4, `${t.id}/${l}`);
});

test('문장으로 업무 종류 짐작', () => {
  assert.equal(guessTaskType('2학기 수행평가 파일들 정리해 줘'), 'files');
  assert.equal(guessTaskType('체험학습 가정통신문 초안 적당히 써 줘'), 'draft');
  assert.equal(guessTaskType('AI 디지털교과서 최신 자료 전부 조사해 줘'), 'research');
  assert.equal(guessTaskType('다음 주 시간표 알아서 좀 바꿔 줘'), 'timetable');
  assert.equal(guessTaskType('학년 협의회 회의록 깔끔하게 정리해 줘'), 'minutes');
  assert.equal(guessTaskType('안녕'), null);
  assert.equal(guessTaskType(''), null);
});

test('chipsFor: 업무 칩 + 공통 칩, 겹침 없음, 종류 없으면 공통만', () => {
  const c = chipsFor('files', 'ask');
  assert.ok(c.includes('학생 이름이 든 파일을 만나면'));
  assert.ok(c.includes('되돌리기 어려운 일을 하기 전에'));
  assert.equal(new Set(c).size, c.length);
  assert.deepEqual(chipsFor(null, 'deny'), ['맡긴 일 말고 다른 일까지 하기']);
  assert.equal(taskById('nope'), null);
});
