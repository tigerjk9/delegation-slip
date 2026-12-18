// 맡김 쪽지 — 기기 안 저장(localStorage). 쪽지·쓰던 쪽지·쪽지 일지·소리와 지시문 길이 설정.
// 저장소가 막힌 브라우저(사생활 보호 창 등)에서는 메모리에만 담고 알린다.
import { normalizeSlip, buildChecklist, cleanText, josa, isNegative } from './slip.js';

export const KEY = 'delegation-slip:v1';
export const MAX_SLIPS = 60;
export const MAX_JOURNAL = 120;

export function emptyState() {
  return { slips: [], journal: [], draft: null, sound: true, detail: false, counter: 0 };
}

/** 저장된 글을 읽어 바로잡는다 */
export function parseState(text) {
  const st = emptyState();
  if (typeof text !== 'string' || !text) return st;
  let o;
  try { o = JSON.parse(text); } catch { return st; }
  if (!o || typeof o !== 'object') return st;
  if (Array.isArray(o.slips)) st.slips = o.slips.map((s) => normalizeSlip(s)).slice(0, MAX_SLIPS);
  if (Array.isArray(o.journal)) st.journal = o.journal.filter(validEntry).slice(0, MAX_JOURNAL);
  if (o.draft) st.draft = normalizeSlip(o.draft);
  st.sound = o.sound !== false;
  st.detail = o.detail === true;
  st.counter = Number.isInteger(o.counter) && o.counter >= 0 ? o.counter : st.slips.length;
  return st;
}

function validEntry(e) {
  return e && typeof e === 'object' && typeof e.id === 'string' && Array.isArray(e.items);
}

/** 쪽지 저장(같은 id면 바꿔 끼우고 맨 앞으로) */
export function upsertSlip(state, slip, now = Date.now()) {
  const s = normalizeSlip({ ...slip, updatedAt: now });
  const rest = state.slips.filter((x) => x.id !== s.id);
  const counter = s.no ? Math.max(state.counter, s.no) : state.counter + 1;
  if (!s.no) s.no = counter;
  return { ...state, slips: [s, ...rest].slice(0, MAX_SLIPS), counter };
}

export function removeSlip(state, id) {
  return { ...state, slips: state.slips.filter((x) => x.id !== id) };
}

export function findSlip(state, id) {
  return state.slips.find((x) => x.id === id) || null;
}

/**
 * 쪽지 일지: 돌아온 결과를 확인표로 본 뒤 적는다.
 * 어긴 줄(bad)은 다음 쪽지의 '물어볼 조건' 추천이 된다.
 */
export function recordReturn(state, slip, now = Date.now()) {
  const items = buildChecklist(slip).map((it) => ({
    kind: it.kind,
    source: it.source,
    result: slip.checks[it.id] || 'none',
  }));
  const entry = {
    id: 'j' + now.toString(36) + Math.random().toString(36).slice(2, 5),
    slipId: slip.id,
    sentence: cleanText(slip.sentence),
    taskType: slip.taskType,
    at: now,
    items,
  };
  return { ...state, journal: [entry, ...state.journal].slice(0, MAX_JOURNAL) };
}

/** 어긴 줄을 '물어볼 조건' 문장으로 바꾼다 */
export function violationToAsk(item) {
  const t = cleanText(item.source);
  if (!t) return '';
  if (item.kind === 'ask') return t;
  const core = t.replace(/[.。]$/, '');
  const quoted = `'${core}'${josa(core, '을', '를')}`;
  if (item.kind === 'deny') return isNegative(core) ? `${quoted} 지키기 어려우면` : `${quoted} 해야 할 것 같으면`;
  return `${quoted} 맞추기 어려우면`;
}

/** 같은 업무 종류의 지난 일지에서 어긴 줄 → 물어볼 조건 추천(최근 것부터, 겹침 없이) */
export function suggestAsks(state, taskType, limit = 4) {
  const out = [];
  for (const e of state.journal) {
    if (taskType && e.taskType && e.taskType !== taskType) continue;
    for (const it of e.items) {
      if (it.result !== 'bad') continue;
      const q = violationToAsk(it);
      if (q && !out.includes(q)) out.push(q);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

export function journalSummary(entry) {
  let ok = 0, bad = 0, none = 0;
  for (const it of entry.items) {
    if (it.result === 'ok') ok++; else if (it.result === 'bad') bad++; else none++;
  }
  return { ok, bad, none };
}

export function removeJournal(state, id) {
  return { ...state, journal: state.journal.filter((e) => e.id !== id) };
}

/**
 * 저장소 어댑터. storage는 getItem/setItem을 가진 것(브라우저 localStorage나 시험용 가짜).
 * 저장이 실패하면 ok:false를 돌려주고 메모리 값은 유지한다.
 */
export function createStore(storage) {
  let state = emptyState();
  let persistent = true;
  try {
    state = parseState(storage ? storage.getItem(KEY) : null);
    if (!storage) persistent = false;
  } catch {
    persistent = false;
  }
  return {
    get: () => state,
    get persistent() { return persistent; },
    set(next) {
      state = next;
      if (!storage) return { ok: false };
      try {
        storage.setItem(KEY, JSON.stringify(state));
        persistent = true;
        return { ok: true };
      } catch {
        persistent = false;
        return { ok: false };
      }
    },
  };
}
