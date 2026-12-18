// 맡김 쪽지 — 쪽지 한 장의 모양, 칸 채움 판정, 붙여 넣을 지시문(마크다운)과 돌아왔을 때 확인표 만들기.
import { findVague } from './vague.js';
import { taskById, LISTS } from './tasks.js';

export const MAX_ITEMS = 12;
export const MAX_TEXT = 160;
export const MAX_SENTENCE = 200;

/** 빈 쪽지 */
export function emptySlip(now = Date.now()) {
  return {
    id: 's' + now.toString(36) + Math.random().toString(36).slice(2, 6),
    sentence: '',
    taskType: null,
    allow: [],
    deny: [],
    done: [],
    ask: [],
    dismissed: [],
    checks: {},
    no: 0,
    createdAt: now,
    updatedAt: now,
  };
}

/** 글 한 줄을 다듬는다: 앞뒤 공백·줄바꿈 정리, 길이 제한 */
export function cleanText(s, max = MAX_TEXT) {
  if (typeof s !== 'string') return '';
  return s.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** 쪽지 모양을 바로잡는다(저장소·링크에서 들어온 값도 이걸 거친다) */
export function normalizeSlip(raw, now = Date.now()) {
  const base = emptySlip(now);
  if (!raw || typeof raw !== 'object') return base;
  const out = { ...base };
  if (typeof raw.id === 'string' && raw.id) out.id = raw.id.slice(0, 40);
  out.sentence = cleanText(raw.sentence, MAX_SENTENCE);
  out.taskType = taskById(raw.taskType) ? raw.taskType : null;
  for (const k of LISTS) {
    const arr = Array.isArray(raw[k]) ? raw[k] : [];
    out[k] = [...new Set(arr.map((x) => cleanText(x)).filter(Boolean))].slice(0, MAX_ITEMS);
  }
  out.dismissed = Array.isArray(raw.dismissed) ? [...new Set(raw.dismissed.filter((x) => typeof x === 'string'))].slice(0, 40) : [];
  out.checks = {};
  if (raw.checks && typeof raw.checks === 'object') {
    for (const [k, v] of Object.entries(raw.checks)) if (v === 'ok' || v === 'bad') out.checks[k] = v;
  }
  out.no = Number.isInteger(raw.no) && raw.no > 0 && raw.no < 1e6 ? raw.no : 0;
  out.createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : now;
  out.updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : now;
  return out;
}

/** 칸에 한 줄 더하기(겹치면 그대로). 바뀐 새 쪽지를 돌려준다 */
export function addItem(slip, list, text) {
  const t = cleanText(text);
  if (!t || !LISTS.includes(list)) return slip;
  if (slip[list].includes(t) || slip[list].length >= MAX_ITEMS) return slip;
  return { ...slip, [list]: [...slip[list], t] };
}

export function removeItem(slip, list, text) {
  if (!LISTS.includes(list)) return slip;
  return { ...slip, [list]: slip[list].filter((x) => x !== text) };
}

export function toggleItem(slip, list, text) {
  return slip[list].includes(cleanText(text)) ? removeItem(slip, list, cleanText(text)) : addItem(slip, list, text);
}

/**
 * 직접 쓴 글을 줄로 나눈다. 완료 기준은 쉼표로 이어 쓴 여러 결과를 따로 나눠야 확인표에서 하나씩 체크할 수 있다.
 * "반별 폴더 6개, 파일 이름은 반_번호_과목" → 두 줄
 */
export function splitEntry(text, list) {
  if (typeof text !== 'string') return [];
  const byLine = text.split(/\n|;|；/);
  const parts = list === 'done' ? byLine.flatMap((l) => l.split(/,|，|、/)) : byLine;
  return parts.map((p) => cleanText(p.replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, ''))).filter(Boolean);
}

/** 세 칸이 찼는지. 판단 범위는 '해도 되는 것'과 '하면 안 되는 것'이 한 줄씩은 있어야 찬다 */
export function cardStatus(slip) {
  const scope = slip.allow.length > 0 && slip.deny.length > 0;
  const done = slip.done.length > 0;
  const ask = slip.ask.length > 0;
  return { scope, done, ask, all: scope && done && ask && cleanText(slip.sentence).length > 0 };
}

/** 받침이 있으면 a, 없으면 b (을/를, 이/가 고르기) */
export function josa(word, withBatchim, without) {
  const s = String(word || '').trim();
  const ch = s.charCodeAt(s.length - 1);
  if (ch >= 0xac00 && ch <= 0xd7a3) return (ch - 0xac00) % 28 ? withBatchim : without;
  if (/[013678]$/.test(s)) return withBatchim; // 일·삼·육·칠·팔·영
  return without;
}

/** 이미 '않는다·말기·금지' 꼴로 쓴 줄인지 */
export function isNegative(text) {
  return /(않|말기|말 것|말것|말아|금지|안 됨|안됨|안 된다|안된다|못 하|하지 마|없이)/.test(text);
}

/** 확인표 줄의 종류 이름(화면·인쇄·글 모두 같은 이름) */
export const CHECK_KIND = { done: '완료 기준', deny: '하지 않기', ask: '멈추고 묻기' };

/**
 * 돌아왔을 때 확인표. 완료 기준(결과가 보이는가) + 하면 안 되는 것(선을 지켰는가) + 물어볼 조건(멈췄는가).
 * 글은 칸에 적은 그대로 두고, 무엇을 볼지는 종류 이름이 말한다.
 * @returns {Array<{id,kind,source,text}>}
 */
export function buildChecklist(slip) {
  const items = [];
  for (const kind of ['done', 'deny', 'ask']) {
    const list = kind === 'done' ? slip.done : kind === 'deny' ? slip.deny : slip.ask;
    for (const t of list) items.push({ id: `${kind}:${t}`, kind, source: t, text: t });
  }
  return items;
}

/** 쪽지 제목(문장 앞부분) */
export function slipTitle(slip, max = 40) {
  const s = cleanText(slip.sentence);
  if (!s) return '제목 없는 쪽지';
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function bullets(arr) {
  return arr.length ? arr.map((x) => `- ${x}`) : ['- (비어 있음)'];
}

/** 모호한 낱말이 어느 칸으로 풀렸는지 지시문에 적는 한 줄 */
function wordNote(h, filled) {
  const w = `'${h.text}'`;
  if (!filled[h.card]) return `- ${w}${josa(h.text, '은', '는')} 뜻을 정하지 않았습니다. 해석이 갈리면 먼저 물어봐 주세요.`;
  if (h.card === 'scope') return `- ${w}${josa(h.text, '은', '는')} '해도 되는 것'에 적은 일까지만입니다.`;
  if (h.card === 'done') return `- ${w}${josa(h.text, '은', '는')} '완료 기준'에 적은 상태를 말합니다.`;
  return `- ${w}에 해당하는 일이라도 '물어볼 조건'에 걸리면 먼저 물어봐 주세요.`;
}

/**
 * 에이전트(Claude·Cowork 등)에 붙여 넣을 작업 지시문.
 * 짧게(기본): 맡기는 일과 네 목록, 보고 방법만. 자세히: 업무 종류, 낱말 뜻, 확인표 형식의 보고.
 * @param {object} slip
 * @param {{detail?: boolean}} [opts]
 */
export function buildMarkdown(slip, { detail = false } = {}) {
  const sentence = cleanText(slip.sentence) || '(맡길 일을 아직 쓰지 않았습니다)';
  const type = taskById(slip.taskType);
  const L = [];
  L.push('## 맡기는 일', sentence);
  if (detail && type) L.push(`업무 종류: ${type.label}`);
  L.push('', '## 해도 되는 것', ...bullets(slip.allow));
  L.push('', '## 하면 안 되는 것', ...bullets(slip.deny), '- 여기 적지 않은 일은 하기 전에 먼저 물어봐 주세요.');
  L.push('', '## 완료 기준', ...bullets(slip.done));
  L.push('', '## 물어볼 조건', '아래 상황이 되면 멈추고 먼저 물어봐 주세요.', ...bullets(slip.ask));

  if (detail) {
    const off = new Set(slip.dismissed);
    const filled = cardStatus(slip);
    const seen = new Set();
    const notes = [];
    for (const h of findVague(slip.sentence)) {
      if (off.has(h.key) || seen.has(h.text)) continue;
      seen.add(h.text);
      notes.push(wordNote(h, filled));
    }
    if (notes.length) L.push('', '## 문장 속 낱말의 뜻', ...notes);
    L.push('', '## 끝나면 보고할 것');
    L.push('- 한 일 목록: 무엇을, 어디서, 어떻게 바꿨는지');
    L.push('- 아래 표의 줄마다 [v] 또는 [x], [x]면 까닭 한 줄');
    for (const it of buildChecklist(slip)) L.push(`  - [ ] (${CHECK_KIND[it.kind]}) ${it.text}`);
    L.push('- 학생 이름·성적 같은 개인정보는 보고에 옮겨 적지 마세요.');
  } else {
    L.push('', '## 끝나면', '한 일을 목록으로 보고하고, 완료 기준마다 맞췄는지 표시해 주세요. 학생 이름·성적은 보고에 옮겨 적지 마세요.');
  }
  return L.join('\n');
}

/** 확인표를 글로(인쇄·복사용) */
export function checklistText(slip) {
  return buildChecklist(slip).map((it) => {
    const v = slip.checks[it.id];
    const box = v === 'ok' ? '[v]' : v === 'bad' ? '[x]' : '[ ]';
    return `${box} (${CHECK_KIND[it.kind]}) ${it.text}`;
  }).join('\n');
}

/** 내려받을 .md 파일 이름: 맡김쪽지-20261218-2학기-수행평가-파일들.md */
export function mdFileName(slip, now = Date.now()) {
  const d = new Date(now);
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const words = cleanText(slip.sentence)
    .replace(/[\\/:*?"<>|#%&{}$!'`@+=^~.,;()[\]]/g, ' ')
    .split(/\s+/).filter(Boolean).slice(0, 4).join('-').slice(0, 40);
  return `맡김쪽지-${ymd}${words ? '-' + words : ''}.md`;
}
