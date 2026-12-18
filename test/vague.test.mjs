import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findVague, tokenize, tailOk, matchToken, segment, tally, privacyHints, bareActionOk, DICTIONARY, PHRASE_DICTIONARY, GROUPS, CARDS } from '../js/vague.js';

const words = (s) => findVague(s).map((h) => h.text);
const stems = (s) => findVague(s).map((h) => h.stem);

test('사전: 약 80개 이상 낱말, 모두 무리와 칸이 있다', () => {
  assert.ok(DICTIONARY.length >= 80, `사전 크기 ${DICTIONARY.length}`);
  const keys = new Set();
  for (const d of [...DICTIONARY, ...PHRASE_DICTIONARY]) {
    assert.ok(GROUPS[d.group], `${d.key}의 무리`);
    assert.ok(CARDS[d.card], `${d.key}의 칸`);
    assert.ok(!keys.has(d.key), `겹친 낱말 ${d.key}`);
    keys.add(d.key);
  }
  for (const g of Object.values(GROUPS)) { assert.ok(g.why.length > 5); assert.ok(g.question.length > 5); }
});

test('아이디어 장면: "2학기 수행평가 파일들 정리해 줘" → 2곳(파일들, 정리해)', () => {
  const hits = findVague('2학기 수행평가 파일들 정리해 줘');
  assert.deepEqual(hits.map((h) => h.text), ['파일들', '정리해']);
  assert.deepEqual(hits.map((h) => h.card), ['scope', 'scope']);
});

test('조사·어미 떼기: 을/를/이/가/도/만/들, 해/하고/해서/하게', () => {
  assert.deepEqual(stems('파일들을 옮겨'), ['파일들']);
  assert.deepEqual(stems('정리해'), ['정리']);
  assert.deepEqual(stems('정리하고'), ['정리']);
  assert.deepEqual(stems('정리해서'), ['정리']);
  assert.deepEqual(stems('정리해줘'), ['정리']);
  assert.deepEqual(stems('정리를 부탁해'), ['정리']);
  assert.deepEqual(stems('정리된 폴더'), ['정리']);
  assert.deepEqual(stems('깔끔하게'), ['깔끔']);
  assert.deepEqual(stems('깔끔히'), ['깔끔']);
  assert.deepEqual(stems('전부를'), ['전부']);
  assert.deepEqual(stems('전부도'), ['전부']);
  assert.deepEqual(stems('전부만'), ['전부']);
  assert.deepEqual(stems('자료들이'), ['자료들']);
  assert.deepEqual(stems('최신으로'), ['최신']);
  assert.deepEqual(stems('적당히'), ['적당']);
  assert.deepEqual(stems('알아서'), ['알아서']);
  assert.deepEqual(stems('등을'), ['등']);
  assert.deepEqual(stems('요약해서'), ['요약']);
  assert.deepEqual(stems('업데이트하고'), ['업데이트']);
});

test('헛짚기 피하기: 다른·다만·다음·다시, 등록·등교, 잘라, 여러분, 좀비', () => {
  assert.deepEqual(words('다른 파일은 다만 다음에 다시 보기'), []);
  assert.deepEqual(words('등록 서류와 등교 시간'), []);
  assert.deepEqual(words('잘라 낸 그림'), []);
  assert.deepEqual(words('여러분 안녕하세요'), []);
  assert.deepEqual(words('좀비 영화'), []);
  assert.deepEqual(words('수정본 파일'), []);
  assert.deepEqual(words('준비물 목록'), []);
  assert.deepEqual(words('자세'), [], "뿌리 혼자인 '자세'는 짚지 않음");
  assert.deepEqual(words('모두의 마블'), ['모두의'], "'모두의'는 조사가 붙은 모두");
});

test("'다'는 홀로 쓴 낱말일 때만, '모두·전부'도 짚는다", () => {
  assert.deepEqual(words('회의록 다 공유해 줘'), ['다', '공유해']);
  assert.deepEqual(findVague('회의록 다 공유해 줘').map((h) => h.card), ['scope', 'ask'], '공유는 내보내는 일이라 물어볼 조건');
  assert.deepEqual(words('모두 옮겨'), ['모두']);
  assert.deepEqual(words('전부다 지워'), ['전부다']);
});

test('문장부호를 떼고 위치를 정확히 돌려준다', () => {
  const s = '“정리해 줘.” 그리고 깔끔하게!';
  const hits = findVague(s);
  assert.deepEqual(hits.map((h) => s.slice(h.start, h.end)), ['정리해', '깔끔하게']);
  assert.deepEqual(tokenize('  가, 나!  ').map((t) => t.core), ['가', '나']);
});

test('붙여 쓴 합성어 안의 동작 낱말도 찾는다(폴더정리해줘)', () => {
  const s = '폴더정리해줘';
  const [h] = findVague(s);
  assert.equal(h.stem, '정리');
  assert.equal(s.slice(h.start, h.end), '정리해줘');
  assert.deepEqual(matchToken('폴더정리'), { entry: matchToken('정리').entry, offset: 2, length: 2 });
  assert.equal(findVague('정리정돈').length, 1);
});

test('두 어절 말: 보기 좋게, 어느 정도', () => {
  assert.deepEqual(words('보기 좋게 만들어 줘'), ['보기 좋게']);
  assert.deepEqual(words('어느 정도 줄여 줘'), ['어느 정도']);
  assert.deepEqual(words('좋게 써 줘'), ['좋게']);
});

test('여러 낱말이 섞인 문장과 칸 분류', () => {
  const hits = findVague('등록 서류 등을 알아서 좀 잘 처리해줘.');
  assert.deepEqual(hits.map((h) => [h.text, h.card]), [
    ['등을', 'scope'], ['알아서', 'ask'], ['좀', 'done'], ['잘', 'done'], ['처리해줘', 'scope'],
  ]);
});

test('꼬리 규칙', () => {
  assert.ok(tailOk('0', ''));
  assert.ok(!tailOk('0', '른'));
  assert.ok(tailOk('n', '들을'));
  assert.ok(!tailOk('n', '록'));
  assert.ok(tailOk('v', '해'));
  assert.ok(tailOk('v', '하고'));
  assert.ok(!tailOk('v', '본'));
  assert.ok(tailOk('a', '하게'));
  assert.ok(!tailOk('a', ''));
  assert.ok(tailOk('x', '요'));
  assert.ok(!tailOk('x', '라'));
  assert.ok(!tailOk('?', ''));
});

test('빈 입력·이상한 입력', () => {
  assert.deepEqual(findVague(''), []);
  assert.deepEqual(findVague('   '), []);
  assert.deepEqual(findVague(null), []);
  assert.deepEqual(findVague(42), []);
});

test('segment: 원문을 빠짐없이 조각낸다', () => {
  const s = '2학기 파일들 정리해 줘';
  const hits = findVague(s);
  const segs = segment(s, hits);
  assert.equal(segs.map((x) => x.text).join(''), s);
  assert.deepEqual(segs.filter((x) => x.type === 'vague').map((x) => x.index), [0, 1]);
});

test('tally: 찾은 곳·경계 그은 곳·남은 곳·괜찮다고 한 곳', () => {
  const hits = findVague('회의록 깔끔하게 요약해서 다 공유해 줘'); // done, done, scope, ask
  assert.deepEqual(tally(hits), { found: 4, bounded: 0, open: 4, ok: 0 });
  assert.deepEqual(tally(hits, [], { done: true }), { found: 4, bounded: 2, open: 2, ok: 0 });
  assert.deepEqual(tally(hits, ['다'], { scope: true }), { found: 3, bounded: 0, open: 3, ok: 1 });
  assert.deepEqual(tally(hits, ['다'], { done: true, ask: true }), { found: 3, bounded: 3, open: 0, ok: 1 });
});

test('개인정보 흔적 경고', () => {
  assert.deepEqual(privacyHints('2학기 수행평가 파일들 정리해 줘'), []);
  assert.deepEqual(privacyHints('모든 학생 2학기 성적 파일'), []);
  assert.ok(privacyHints('김민수 학생 80점을 고쳐').includes('성적·점수'));
  assert.ok(privacyHints('김민수 학생 80점을 고쳐').includes('학생 이름'));
  assert.ok(privacyHints('010-1234-5678로 연락').length === 1);
  assert.ok(privacyHints('900101-1234567').length >= 1);
  assert.deepEqual(privacyHints('이번에 학생 회의'), []);
  assert.deepEqual(privacyHints(undefined), []);
});

test('홀로 쓴 동작 이름씨: 뒤에 움직임이 올 때만 짚는다', () => {
  assert.ok(bareActionOk(null));
  assert.ok(bareActionOk('좀'));
  assert.ok(bareActionOk('부탁해요'));
  assert.ok(bareActionOk('해'));
  assert.ok(bareActionOk('다'));
  assert.ok(!bareActionOk('다음'));
  assert.ok(!bareActionOk('사항'));
  assert.ok(!bareActionOk('폴더에'));
  assert.deepEqual(words('수정 사항 정리'), ['정리'], "'수정 사항'은 이름씨, 끝의 '정리'는 움직임");
  assert.deepEqual(words('공유 폴더 열어 줘'), []);
  assert.deepEqual(words('공지 사항 초안'), []);
});

// 학교에서 실제로 칠 법한 문장들: [문장, 짚어야 할 낱말(위치 순), 그 낱말들이 풀릴 칸]
const SCHOOL = [
  ['공유 폴더에 있는 2학기 평가 계획 파일 정리해 줘', ['정리해'], ['scope']],
  ['수정 사항 반영해서 다시 올려 줘', ['반영해서', '올려'], ['scope', 'ask']],
  ['학부모 상담 주간 안내 가정통신문 만들어 줘', [], []],
  ['학년별 방과후 신청 결과 취합해 줘', ['취합해'], ['scope']],
  ['출석 확인 명단 엑셀로 만들어 줘', [], []],
  ['체험학습 준비 계획 초안 써 줘', [], []],
  ['교육과정 운영 계획서 검토 부탁해요', ['검토'], ['done']],
  ['업데이트 내용 요약해서 선생님들께 보내 줘', ['요약해서', '보내'], ['done', 'ask']],
  ['지난번 회의 자료 참고해서 대충 써 줘', ['지난번', '대충'], ['scope', 'done']],
  ['해당 파일 찾아서 학년 폴더로 옮겨 줘', ['해당'], ['scope']],
  ['학교폭력 예방 교육 자료 이것저것 찾아 줘', ['이것저것'], ['scope']],
  ['필요하면 표로 바꿔도 돼', ['필요하면', '바꿔도'], ['ask', 'scope']],
  ['보기 편하게 한 장으로 줄여 줘', ['보기 편하게'], ['done']],
  ['되는 대로 빨리 처리해 줘', ['되는 대로', '빨리', '처리해'], ['ask', 'done', 'scope']],
  ['전체 학년 시간표에서 전담 시간 겹치는 곳 찾아 줘', ['전체'], ['scope']],
  ['생활기록부 행동특성 문장 자연스럽게 다듬어 줘', ['자연스럽게', '다듬어'], ['done', 'scope']],
  ['관련 공문 다 찾아서 정리', ['관련', '다', '정리'], ['scope', 'scope', 'scope']],
  ['연수 신청서 양식 그대로 채워 줘', [], []],
  ['3월 학사일정 표 만들어 줘', [], []],
  ['1학기 성적 처리 일정 공지해 줘', ['공지해'], ['ask']],
  ['교실 사진들 날짜별 폴더로 옮겨 줘', ['사진들'], ['scope']],
  ['회의록 발송 전에 보여 줘', [], []],
  ['이번 주 보강 시간표 짜 줘', [], []],
  ['학급 문고 목록 무난하게 만들어 줘', ['무난하게'], ['done']],
  ['그런 거 알아서 챙겨 줘', ['그런 거', '알아서', '챙겨'], ['scope', 'ask', 'scope']],
  ['등교 시간 변경 안내문 써 줘', [], []],
  ['다음 주 금요일까지 수업 자료 준비해 줘', ['준비해'], ['done']],
  ['정리 좀 해 줘', ['정리', '좀'], ['scope', 'done']],
  ['확인 부탁드립니다', ['확인'], ['done']],
  ['졸업식 안내장 학부모님께 배포해 주세요', ['배포해'], ['ask']],
  ['결재 올린 공문 내용 꼼꼼히 다시 확인해 줘', ['꼼꼼히', '확인해'], ['done', 'done']],
  ['가능한 한 짧게 써 줘', ['가능한 한', '짧게'], ['amount', 'amount'].map(() => 'done')],
];

for (const [sentence, expected, cards] of SCHOOL) {
  test(`학교 문장: ${sentence}`, () => {
    const hits = findVague(sentence);
    assert.deepEqual(hits.map((h) => h.text), expected);
    assert.deepEqual(hits.map((h) => h.card), cards);
  });
}

test('학교 문장 표: 20개 넘게, 짚지 않아야 할 문장도 여럿', () => {
  assert.ok(SCHOOL.length >= 30);
  assert.ok(SCHOOL.filter(([, e]) => e.length === 0).length >= 8);
});
