// 맡김 쪽지 — 모호어(말하지 않은 판단) 찾기. 규칙 기반, 서버 없음.
// 어절(띄어쓰기 단위)마다 사전의 어간이 앞에 오는지 보고, 남은 꼬리가 조사·어미 규칙에 맞을 때만 짚는다.
// 예: "파일들을"(파일들 + 을), "정리해"(정리 + 해), "깔끔하게"(깔끔 + 하게). "다른"·"다만"은 '다'로 짚지 않는다.

/** 어느 칸이 이 낱말의 빈자리를 메우는지 */
export const CARDS = {
  scope: { id: 'scope', label: '판단 범위', short: '범위' },
  done: { id: 'done', label: '완료 기준', short: '완료' },
  ask: { id: 'ask', label: '물어볼 조건', short: '물음' },
};

/** 낱말 무리: 왜 모호한지, 어느 칸이 풀어 주는지 */
export const GROUPS = {
  action: {
    card: 'scope',
    why: '무엇을 어디까지 바꿔도 되는지 말하지 않았어요.',
    question: '이름만 바꾸나요, 옮기나요, 지우기까지 하나요?',
  },
  extent: {
    card: 'scope',
    why: '맡기는 대상이 어디까지인지 경계가 없어요.',
    question: '어느 폴더의, 어떤 것까지인가요? 빼야 할 것은요?',
  },
  pointer: {
    card: 'scope',
    why: '가리키는 것이 무엇인지 에이전트는 몰라요.',
    question: '정확한 파일 위치나 이름으로 바꿔 쓸 수 있나요?',
  },
  outward: {
    card: 'ask',
    why: '보내기·올리기·공유는 되돌리기 어려워요. 누구에게, 언제 나가는지 말하지 않았어요.',
    question: '내보내기 전에 한 번 보여 달라고 할까요? 받는 사람은 누구인가요?',
  },
  trust: {
    card: 'ask',
    why: '판단을 통째로 넘겼어요. 애매할 때 멈출 곳이 없어요.',
    question: '어떤 때는 멈추고 먼저 물어봐야 하나요?',
  },
  quality: {
    card: 'done',
    why: "'잘 됐다'의 모습이 사람마다 달라요.",
    question: '무엇이 눈에 보이면 끝난 건가요?',
  },
  amount: {
    card: 'done',
    why: '얼마만큼인지(몇 개, 몇 줄, 몇 쪽) 정하지 않았어요.',
    question: '개수나 분량을 숫자로 말할 수 있나요?',
  },
  time: {
    card: 'done',
    why: '언제까지, 얼마나 빨리인지 정하지 않았어요.',
    question: '언제까지 무엇이 되어 있으면 되나요?',
  },
  fresh: {
    card: 'done',
    why: "무엇을 기준으로 '최신'인지(날짜? 판 번호?) 말하지 않았어요.",
    question: '어느 날짜 이후, 어떤 판을 최신으로 볼까요?',
  },
  soft: {
    card: 'done',
    why: "'좀'이 '조금'인지 그냥 부탁하는 말투인지 갈려요. 말투라면 '괜찮아요'로 끄세요.",
    question: '얼마만큼을 바라는지 숫자로 말할 수 있나요?',
  },
};

/*
 꼬리 규칙(class)
  '0'  : 낱말 그대로만 (예: 다, 모든)
  'x'  : 그대로이거나 요·도·은·는·만 정도만 붙음 (예: 잘, 알아서요)
  'n'  : 이름씨 + 조사 (예: 전부를, 파일들을, 등의)
  'v'  : 하다·되다가 붙는 이름씨 (예: 정리해, 정리하고, 정리된, 정리를) — 붙여 쓴 합성어 안에서도 찾음(폴더정리해).
         꼬리 없이 홀로 쓰면 뒤 어절이 '해·부탁·좀'처럼 움직임일 때만 짚는다('수정 사항', '공유 폴더'는 안 짚음)
  'w'  : 'v'와 같되 '~을/를' 같은 이름씨 꼴로는 짚지 않는다 (예: 공지해, 발송해 — '발송 계획'은 안 짚음)
  'm'  : 꾸밈말로 홀로 쓰거나 된/한/해서가 붙음 (예: 관련, 관련된)
  'a'  : 꾸밈 뿌리 + 하게/히/한 (예: 깔끔하게, 자세히) — 뿌리 혼자는 짚지 않음
  '*'  : 어간 뒤에 무엇이 와도 됨 (예: 고쳐, 고치고, 다듬어)
*/
const D = [
  // 판단 범위 — 무엇을 해도 되는가 (동작이 넓다)
  ['정리', 'v', 'action'], ['처리', 'v', 'action'], ['정돈', 'v', 'action'], ['손질', 'v', 'action'],
  ['관리', 'v', 'action'], ['수정', 'v', 'action'], ['개선', 'v', 'action'], ['보완', 'v', 'action'],
  ['반영', 'v', 'action'], ['업데이트', 'v', 'action'], ['최적화', 'v', 'action'], ['통합', 'v', 'action'],
  ['편집', 'v', 'action'], ['분류', 'v', 'action'], ['세팅', 'v', 'action'], ['취합', 'v', 'action'],
  ['수합', 'v', 'action'], ['챙기', '*', 'action'], ['챙겨', '*', 'action'],
  ['셋팅', 'v', 'action'], ['갈무리', 'v', 'action'], ['손보', '*', 'action'], ['손봐', '*', 'action'],
  ['고치', '*', 'action'], ['고쳐', '*', 'action'], ['다듬', '*', 'action'], ['바꾸', '*', 'action'],
  ['바꿔', '*', 'action'], ['치우', '*', 'action'], ['치워', '*', 'action'], ['합치', '*', 'action'],
  ['합쳐', '*', 'action'],
  // 판단 범위 — 어디까지인가 (대상이 넓다)
  ['다', '0', 'extent'], ['전부', 'n', 'extent'], ['전부다', 'x', 'extent'], ['모두', 'n', 'extent'],
  ['모두다', 'x', 'extent'], ['모든', '0', 'extent'], ['싹', '0', 'extent'], ['싹다', 'x', 'extent'],
  ['죄다', 'x', 'extent'], ['몽땅', 'x', 'extent'], ['전체', 'n', 'extent'], ['각종', '0', 'extent'],
  ['여러', '0', 'extent'], ['여러가지', 'n', 'extent'], ['이것저것', 'n', 'extent'], ['기타', 'n', 'extent'],
  ['등', 'n', 'extent'], ['등등', 'n', 'extent'], ['관련', 'm', 'extent'], ['빠짐없이', 'x', 'extent'],
  ['일괄', 'n', 'extent'], ['나머지', 'n', 'extent'],
  ['일부', 'n', 'extent'], ['몇몇', 'n', 'extent'], ['파일들', 'n', 'extent'], ['자료들', 'n', 'extent'],
  ['문서들', 'n', 'extent'], ['서류들', 'n', 'extent'], ['사진들', 'n', 'extent'], ['폴더들', 'n', 'extent'],
  ['내용들', 'n', 'extent'], ['것들', 'n', 'extent'],
  // 판단 범위 — 무엇을 가리키나
  ['그거', 'n', 'pointer'], ['그것', 'n', 'pointer'], ['이거', 'n', 'pointer'], ['저거', 'n', 'pointer'],
  ['거기', 'n', 'pointer'], ['저번', 'n', 'pointer'], ['예전', 'n', 'pointer'], ['아까', 'x', 'pointer'],
  ['지난번', 'n', 'pointer'], ['해당', 'n', 'pointer'],
  // 물어볼 조건 — 밖으로 내보냄(되돌리기 어려움)
  ['공유', 'w', 'outward'], ['공지', 'w', 'outward'], ['발송', 'w', 'outward'], ['배포', 'w', 'outward'],
  ['게시', 'w', 'outward'], ['전달', 'w', 'outward'], ['보내', '*', 'outward'], ['올려', '*', 'outward'],
  // 물어볼 조건 — 판단을 통째로 넘김
  ['알아서', 'x', 'trust'], ['마음대로', 'x', 'trust'], ['맘대로', 'x', 'trust'], ['편하게', 'x', 'trust'],
  ['판단', 'v', 'trust'], ['눈치', '*', 'trust'], ['센스', '*', 'trust'], ['융통성', '*', 'trust'],
  ['웬만하면', 'x', 'trust'], ['가능하면', 'x', 'trust'], ['되도록', 'x', 'trust'], ['가급적', 'x', 'trust'],
  ['필요', '*', 'trust'], ['아무거나', 'x', 'trust'], ['어떻게든', 'x', 'trust'], ['재량', '*', 'trust'],
  // 완료 기준 — '잘 됐다'의 모습
  ['깔끔', 'a', 'quality'], ['깨끗', 'a', 'quality'], ['예쁘', '*', 'quality'], ['이쁘', '*', 'quality'],
  ['좋게', 'x', 'quality'], ['잘', 'x', 'quality'], ['제대로', 'x', 'quality'], ['완벽', 'a', 'quality'],
  ['꼼꼼', 'a', 'quality'], ['적절', 'a', 'quality'], ['알맞', '*', 'quality'], ['간단', 'a', 'quality'],
  ['간략', 'a', 'quality'], ['간결', 'a', 'quality'], ['자세', 'a', 'quality'], ['상세', 'a', 'quality'],
  ['매끄럽', '*', 'quality'], ['매끄러', '*', 'quality'], ['멋지', '*', 'quality'], ['멋있', '*', 'quality'],
  ['그럴듯', 'a', 'quality'], ['세련', 'a', 'quality'], ['정확', 'a', 'quality'], ['쉽게', 'x', 'quality'],
  ['대충', 'x', 'quality'], ['대강', 'x', 'quality'], ['얼추', 'x', 'quality'], ['무난', 'a', 'quality'],
  ['자연스럽', '*', 'quality'], ['자연스러', '*', 'quality'], ['그럴싸', 'a', 'quality'], ['한눈에', 'x', 'quality'],
  ['확인', 'v', 'quality'], ['검토', 'v', 'quality'], ['마무리', 'v', 'quality'],
  ['준비', 'v', 'quality'],
  // 완료 기준 — 얼마만큼
  ['적당', 'a', 'amount'], ['요약', 'v', 'amount'], ['조금', 'n', 'amount'], ['약간', 'n', 'amount'],
  ['많이', 'x', 'amount'], ['많은', '0', 'amount'], ['짧게', 'x', 'amount'], ['길게', 'x', 'amount'],
  ['충분', 'a', 'amount'], ['대부분', 'n', 'amount'], ['웬만큼', 'x', 'amount'], ['몇', '0', 'amount'],
  ['최대한', 'x', 'amount'], ['대략', 'n', 'amount'], ['한두', '0', 'amount'], ['좀', 'x', 'soft'],
  // 완료 기준 — 언제
  ['빨리', 'x', 'time'], ['얼른', 'x', 'time'], ['금방', 'x', 'time'], ['빠르게', 'x', 'time'],
  ['나중에', 'x', 'time'], ['조만간', 'x', 'time'], ['틈틈이', 'x', 'time'], ['이따가', 'x', 'time'],
  ['급하게', 'x', 'time'], ['언제든', 'x', 'time'],
  // 완료 기준 — 최신
  ['최신', 'n', 'fresh'], ['최신화', 'v', 'fresh'],
];

/** 두 어절 이상으로 된 말(앞 어절은 그대로, 마지막 어절만 꼬리 규칙) */
const PHRASES = [
  [['보기', '좋'], '*', 'quality'],
  [['읽기', '좋'], '*', 'quality'],
  [['어느', '정도'], 'n', 'amount'],
  [['할', '수', '있는', '만큼'], 'n', 'amount'],
  [['보기', '편'], 'a', 'quality'],
  [['필요한', '것'], 'n', 'trust'],
  [['되는', '대로'], 'n', 'trust'],
  [['그런', '거'], 'n', 'pointer'],
  [['그런', '것'], 'n', 'pointer'],
  [['이런', '거'], 'n', 'pointer'],
  [['이런', '것'], 'n', 'pointer'],
  [['가능한', '한'], '0', 'amount'],
];

export const DICTIONARY = D.map(([stem, cls, group]) => ({ key: stem, stem, cls, group, card: GROUPS[group].card }));
export const PHRASE_DICTIONARY = PHRASES.map(([words, cls, group]) => ({
  key: words.join(' '), words, cls, group, card: GROUPS[group].card,
}));

const PARTICLE = '(?:을|를|이|가|은|는|도|만|의|에|에서|에게|께|으로|로|와|과|랑|이랑|하고|까지|부터|처럼|이나|나|만큼|별로|마다|씩|좀|요|이요|들)';
const NOUN_TAIL = new RegExp(`^(?:들)?${PARTICLE}*$`);
const VERB_TAIL = /^(?:하|해|했|한|할|함|합|되|돼|됐|된|될|됨|시키|시켜|시킨|좀)/;
const ADJ_TAIL = /^(?:하|해|했|한|할|함|합|히|되|돼|된|스럽|스러)/;
const X_TAIL = new Set(['', '요', '도', '은', '는', '만', '좀']);
const M_TAIL = new Set(['', '된', '한', '해서', '하여', '돼', '되는']);

/** 홀로 쓴 'v'·'w' 이름씨 뒤에 이 어절이 오면 움직임으로 본다(정리 좀 해, 검토 부탁해요, 정리 다 해) */
const ACTION_NEXT = /^(?:해|하|했|할|한|합|됐|돼|되|될|부탁|요청|바랍|바람|좀|싹|모두|전부|잘|빨리|얼른|먼저|좀)|^다$/;

/** 'v'·'w'가 꼬리 없이 홀로 쓰였을 때, 이름씨를 꾸미는 말('수정 사항')이 아니라 움직임인지 */
export function bareActionOk(next) {
  return next == null || ACTION_NEXT.test(next);
}

/** 꼬리 규칙에 맞는지 */
export function tailOk(cls, rest) {
  switch (cls) {
    case '0': return rest === '';
    case 'x': return X_TAIL.has(rest);
    case 'n': return NOUN_TAIL.test(rest);
    case 'v': return rest === '' || NOUN_TAIL.test(rest) || VERB_TAIL.test(rest);
    case 'w': return rest === '' || VERB_TAIL.test(rest);
    case 'm': return M_TAIL.has(rest);
    case 'a': return ADJ_TAIL.test(rest);
    case '*': return true;
    default: return false;
  }
}

const WORDCH = /[가-힣A-Za-z0-9_]/;

/** 띄어쓰기로 어절을 나누고, 앞뒤 문장부호를 떼어 낸 알맹이와 위치를 돌려준다 */
export function tokenize(text) {
  const out = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[0];
    let s = 0;
    let e = raw.length;
    while (s < e && !WORDCH.test(raw[s])) s++;
    while (e > s && !WORDCH.test(raw[e - 1])) e--;
    if (e > s) out.push({ core: raw.slice(s, e), start: m.index + s, end: m.index + e });
  }
  return out;
}

// 긴 어간부터 맞춰 본다('전부다'가 '전부'보다 먼저)
const BY_LENGTH = [...DICTIONARY].sort((a, b) => b.stem.length - a.stem.length);

/** 한 어절에서 사전 낱말을 찾는다. 없으면 null */
export function matchToken(core, next = null) {
  for (const entry of BY_LENGTH) {
    if (!core.startsWith(entry.stem)) continue;
    const rest = core.slice(entry.stem.length);
    if (!tailOk(entry.cls, rest)) continue;
    if ((entry.cls === 'v' || entry.cls === 'w') && rest === '' && !bareActionOk(next)) continue;
    return { entry, offset: 0, length: core.length };
  }
  // 붙여 쓴 합성어(예: 폴더정리해줘)는 'v'·'w' 무리의 두 글자 이상 어간만 안쪽에서도 찾는다
  for (const entry of BY_LENGTH) {
    if ((entry.cls !== 'v' && entry.cls !== 'w') || entry.stem.length < 2) continue;
    const i = core.indexOf(entry.stem, 1);
    if (i <= 0 || !/[가-힣]/.test(core[i - 1])) continue;
    const rest = core.slice(i + entry.stem.length);
    if (!tailOk(entry.cls, rest)) continue;
    if (rest === '' && !bareActionOk(next)) continue;
    return { entry, offset: i, length: core.length - i };
  }
  return null;
}

function hitFrom(entry, text, start, end) {
  const g = GROUPS[entry.group];
  return {
    key: entry.key,
    stem: entry.key,
    text: text.slice(start, end),
    start,
    end,
    group: entry.group,
    card: entry.card,
    why: g.why,
    question: g.question,
  };
}

/**
 * 문장 속 모호어를 모두 찾는다.
 * @returns {Array<{key,stem,text,start,end,group,card,why,question}>} 위치 순서
 */
export function findVague(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const toks = tokenize(text);
  const hits = [];
  for (let i = 0; i < toks.length; i++) {
    // 여러 어절 말 먼저
    let phraseHit = null;
    for (const p of PHRASE_DICTIONARY) {
      const n = p.words.length;
      if (i + n > toks.length) continue;
      let ok = true;
      for (let k = 0; k < n - 1; k++) if (toks[i + k].core !== p.words[k]) { ok = false; break; }
      if (!ok) continue;
      const last = toks[i + n - 1].core;
      const lw = p.words[n - 1];
      if (!last.startsWith(lw) || !tailOk(p.cls, last.slice(lw.length))) continue;
      phraseHit = { p, n };
      break;
    }
    if (phraseHit) {
      hits.push(hitFrom(phraseHit.p, text, toks[i].start, toks[i + phraseHit.n - 1].end));
      i += phraseHit.n - 1;
      continue;
    }
    const m = matchToken(toks[i].core, toks[i + 1] ? toks[i + 1].core : null);
    if (m) {
      const s = toks[i].start + m.offset;
      hits.push(hitFrom(m.entry, text, s, s + m.length));
    }
  }
  return hits;
}

/** 문장을 [보통 글, 모호어, 보통 글, ...] 조각으로 나눈다(화면 그리기용) */
export function segment(text, hits) {
  const segs = [];
  let pos = 0;
  hits.forEach((h, idx) => {
    if (h.start > pos) segs.push({ type: 'text', text: text.slice(pos, h.start) });
    segs.push({ type: 'vague', text: text.slice(h.start, h.end), hit: h, index: idx });
    pos = h.end;
  });
  if (pos < text.length) segs.push({ type: 'text', text: text.slice(pos) });
  return segs;
}

/**
 * 셈: 찾은 곳, 괜찮다고 끈 곳, 경계를 그은 곳(칸을 채움), 아직 남은 곳
 * @param hits findVague 결과
 * @param dismissed 끈 낱말 key 목록
 * @param filled {scope,done,ask} 칸 채움 여부
 */
export function tally(hits, dismissed = [], filled = {}) {
  const off = new Set(dismissed);
  let found = 0, bounded = 0, open = 0, ok = 0;
  for (const h of hits) {
    if (off.has(h.key)) { ok++; continue; }
    found++;
    if (filled[h.card]) bounded++; else open++;
  }
  return { found, bounded, open, ok };
}

const SURNAMES = '김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용';
const NOT_NAMES = new Set(['이번에', '우리반', '전학년', '전교생', '고학년', '저학년', '이학년', '오학년', '육학년', '사학년', '삼학년', '일학년', '해당반', '신입생', '전체반', '이번주', '유치원', '초등학', '중학교', '고등학', '장애인', '이주민', '다문화', '전학온', '한부모']);

/** 학생 정보가 들어간 듯한 흔적(점수·전화번호·주민번호 꼴)을 찾는다 — 경고용, 막지는 않는다 */
export function privacyHints(text) {
  if (typeof text !== 'string') return [];
  const out = [];
  if (/\d{6}\s*-\s*[1-4]\d{6}/.test(text)) out.push('주민등록번호처럼 보이는 숫자');
  if (/01[016789][-\s]?\d{3,4}[-\s]?\d{4}/.test(text)) out.push('전화번호처럼 보이는 숫자');
  if (/\d{1,3}(?:\.\d+)?\s*점(?:[이을은과도의]|\s|$|[,.)])/.test(text) || /[1-9]\s*등급/.test(text)) out.push('성적·점수');
  const toks = tokenize(text);
  for (let i = 0; i < toks.length - 1; i++) {
    const t = toks[i].core;
    if (/^[가-힣]{3}$/.test(t) && SURNAMES.includes(t[0]) && !NOT_NAMES.has(t) && /^(?:학생|군|양)(?:[이가은는을를의에]|에게|께)?$/.test(toks[i + 1].core)) {
      out.push('학생 이름');
      break;
    }
  }
  return out;
}
