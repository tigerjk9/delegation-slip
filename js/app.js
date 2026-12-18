// 맡김 쪽지 — 화면. 순수 논리(vague·slip·tasks·codec·store)를 묶어 그린다.
import { findVague, segment, tally, privacyHints, CARDS } from './vague.js';
import { TASK_TYPES, taskById, guessTaskType, chipsFor } from './tasks.js';
import {
  emptySlip, normalizeSlip, addItem, removeItem, toggleItem, splitEntry, cardStatus,
  buildMarkdown, buildChecklist, slipTitle, cleanText, mdFileName, CHECK_KIND, josa,
} from './slip.js';
import { readHash, shareUrl } from './codec.js';
import {
  createStore, upsertSlip, removeSlip, findSlip, recordReturn, suggestAsks, journalSummary, removeJournal,
} from './store.js';
import { playThud, playRustle, setSoundEnabled } from './audio.js';

const $ = (sel, root = document) => root.querySelector(sel);

const EXAMPLES = [
  '2학기 수행평가 파일들 정리해 줘',
  '체험학습 가정통신문 초안 적당히 써 줘',
  '다음 주 시간표 알아서 좀 바꿔 줘',
  '학년 협의회 회의록 깔끔하게 요약해서 다 공유해 줘',
  'AI 디지털교과서 최신 자료 전부 조사해 줘',
];

const CARD_DEFS = [
  {
    id: 'scope', letter: '가', title: '판단 범위', q: '어디까지 해도 되나요?',
    fields: [
      { list: 'allow', label: '해도 되는 것', ph: '예: 이름 바꾸기는 해도 된다' },
      { list: 'deny', label: '하면 안 되는 것', ph: '예: 원본은 지우지 않는다' },
    ],
  },
  {
    id: 'done', letter: '나', title: '완료 기준', q: '무엇이 보이면 끝인가요?',
    fields: [{ list: 'done', label: '완료 기준', ph: '예: 반별 폴더 6개, 파일 이름은 반_번호_과목' }],
  },
  {
    id: 'ask', letter: '다', title: '물어볼 조건', q: '언제 멈추고 물어야 하나요?',
    fields: [{ list: 'ask', label: '물어볼 조건', ph: '예: 학생 이름이 든 파일을 만나면' }],
  },
];

const store = createStore(safeLocalStorage());
let slip = emptySlip();
let typeLocked = false;
let wasComplete = false;
let selectedLand = -1;
let prevLandIds = new Set();
let saveTimer = 0;
let undoSlip = null;
const fieldDrafts = {};

function safeLocalStorage() {
  try {
    const ls = globalThis.localStorage;
    const k = '__ds_probe__';
    ls.setItem(k, '1');
    ls.removeItem(k);
    return ls;
  } catch {
    return null;
  }
}

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

function fmtDate(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const scrollBehavior = () => (reducedMotion() ? 'auto' : 'smooth');
const no4 = (n) => `No. ${String(n || 0).padStart(4, '0')}`;

// ───────── 알림 ─────────
let toastTimer = 0;
function toast(msg, action) {
  const el = $('#toast');
  el.replaceChildren(h('span', { text: msg }));
  if (action) el.append(h('button', { type: 'button', class: 'toast-btn', onclick: () => { action.run(); el.classList.remove('show'); } }, action.label));
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? 6500 : 3200);
}

// ───────── 저장 ─────────
function persistDraft() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    store.set({ ...store.get(), draft: slip });
  }, 250);
}

const hasSentence = () => !!slip.sentence.trim();
const hasItems = () => ['allow', 'deny', 'done', 'ask'].some((k) => slip[k].length);

/** 문장이 생기면 지도·업무 종류를, 문장이나 적은 줄이 있으면 세 칸을 편다 */
function renderVisibility() {
  $('#result').hidden = !hasSentence();
  $('#boxes').hidden = !hasSentence() && !hasItems();
}

// ───────── 1. 문장과 지도 ─────────
function currentHits() {
  return findVague(slip.sentence);
}

function landId(hit, occurrence) {
  return `${hit.key}|${hit.text}|${occurrence}`;
}

function renderMap() {
  const map = $('#map');
  const text = slip.sentence;
  renderVisibility();
  if (!text.trim()) {
    map.replaceChildren();
    prevLandIds = new Set();
    closeWordPanel();
    renderCounter();
    return;
  }
  const hits = currentHits();
  const segs = segment(text, hits);
  const seen = {};
  const nextIds = new Set();
  const line = h('p', { class: 'map-line' });
  for (const seg of segs) {
    if (seg.type === 'text') { line.append(h('span', { class: 't', text: seg.text })); continue; }
    const hit = seg.hit;
    seen[hit.key + hit.text] = (seen[hit.key + hit.text] || 0) + 1;
    const id = landId(hit, seen[hit.key + hit.text]);
    nextIds.add(id);
    line.append(h('button', {
      type: 'button',
      class: 'land' + (prevLandIds.has(id) ? '' : ' fresh'),
      'data-i': String(seg.index),
      'data-card': hit.card,
      'data-key': hit.key,
      'aria-expanded': 'false',
      'aria-controls': 'word-panel',
      onclick: () => (selectedLand === seg.index ? closeWordPanel() : openWordPanel(seg.index)),
    }, h('span', { class: 'land-text', text: seg.text }), h('span', { class: 'land-tag', 'aria-hidden': 'true', text: CARDS[hit.card].short })));
  }
  prevLandIds = nextIds;
  map.replaceChildren(line);
  if (selectedLand >= hits.length) closeWordPanel();
  updateLandStates();
}

function updateLandStates() {
  const st = cardStatus(slip);
  const off = new Set(slip.dismissed);
  const hits = currentHits();
  document.querySelectorAll('#map .land').forEach((btn) => {
    const hit = hits[Number(btn.dataset.i)];
    if (!hit) return;
    const state = off.has(hit.key) ? 'ok' : st[hit.card] ? 'bounded' : 'open';
    btn.dataset.state = state;
    const where = CARDS[hit.card].label;
    const what = state === 'ok' ? '괜찮다고 표시함' : state === 'bounded' ? `${where}${josa(where, '으로', '로')} 풀림` : `말하지 않은 판단, ${where} 칸에서 풀기`;
    btn.setAttribute('aria-label', `${hit.text}: ${what}`);
  });
  renderCounter();
  if (selectedLand >= 0) renderWordPanel();
}

function renderCounter() {
  const el = $('#counter');
  const t = tally(currentHits(), slip.dismissed, cardStatus(slip));
  el.dataset.open = String(t.open);
  el.dataset.found = String(t.found);
  el.classList.toggle('zero', t.open === 0);
  if (!hasSentence()) { el.replaceChildren(); return; }
  el.replaceChildren('말하지 않은 판단 ', h('b', { class: 'n', text: String(t.open) }), '곳');
  if (t.found > 0 && t.open === 0) el.append(h('span', { class: 'sub', text: ' 모두 풀었어요' }));
  const n = el.querySelector('.n');
  if (n && el.dataset.prev !== String(t.open) && !reducedMotion()) {
    n.classList.add('pulse');
    setTimeout(() => n.classList.remove('pulse'), 500);
  }
  el.dataset.prev = String(t.open);
}

function renderPrivacy() {
  const el = $('#privacy-warn');
  const found = privacyHints(slip.sentence);
  if (!found.length) { el.hidden = true; return; }
  el.hidden = false;
  el.replaceChildren(`${found.join(', ')}처럼 보이는 글이 있어요. 지우고 파일 위치만 적어 주세요.`);
}

function openWordPanel(i) {
  selectedLand = i;
  document.querySelectorAll('#map .land').forEach((b) => b.setAttribute('aria-expanded', String(Number(b.dataset.i) === i)));
  renderWordPanel();
}

function closeWordPanel({ refocus = false } = {}) {
  const was = selectedLand;
  selectedLand = -1;
  const p = $('#word-panel');
  if (p) { p.hidden = true; p.replaceChildren(); }
  document.querySelectorAll('#map .land').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  if (refocus && was >= 0) $(`#map .land[data-i="${was}"]`)?.focus();
}

function renderWordPanel() {
  const panel = $('#word-panel');
  const hit = currentHits()[selectedLand];
  if (!hit) { closeWordPanel(); return; }
  const st = cardStatus(slip);
  const dismissed = slip.dismissed.includes(hit.key);
  const card = CARDS[hit.card];
  panel.hidden = false;
  panel.replaceChildren(
    h('div', { class: 'wp-head' },
      h('h2', { class: 'wp-word', text: `‘${hit.text}’` }),
      h('button', { type: 'button', class: 'wp-close', 'aria-label': '풀이 닫기', onclick: () => closeWordPanel({ refocus: true }) }, '닫기')),
    h('p', { class: 'wp-why', text: hit.why }),
    h('p', { class: 'wp-q', text: hit.question }),
    h('div', { class: 'wp-actions' },
      st[hit.card]
        ? h('span', { class: 'wp-done', text: `${card.label} 칸에 적었어요` })
        : h('button', { type: 'button', class: 'btn goto', onclick: () => gotoCard(hit.card) }, `${card.label} 칸에 적기`),
      h('button', {
        type: 'button',
        class: 'btn subtle ok-toggle',
        'aria-pressed': String(dismissed),
        onclick: () => toggleDismiss(hit.key),
      }, dismissed ? '다시 짚기' : '이 낱말은 괜찮아요')),
  );
}

function toggleDismiss(key) {
  const set = new Set(slip.dismissed);
  if (set.has(key)) set.delete(key); else set.add(key);
  slip = { ...slip, dismissed: [...set] };
  afterChange({ map: false });
  $('#word-panel .ok-toggle')?.focus();
}

function gotoCard(id) {
  const el = document.querySelector(`.card[data-card="${id}"]`);
  if (!el) return;
  el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
  if (!reducedMotion()) {
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 900);
  }
  const input = el.querySelector('.add input');
  if (input) setTimeout(() => input.focus({ preventScroll: true }), reducedMotion() ? 0 : 350);
}

// ───────── 업무 종류 ─────────
function renderTypes() {
  $('#type-chips').replaceChildren(...TASK_TYPES.map((t) => h('button', {
    type: 'button',
    class: 'type-chip',
    'aria-pressed': String(slip.taskType === t.id),
    'data-type': t.id,
    onclick: () => {
      typeLocked = true;
      slip = { ...slip, taskType: slip.taskType === t.id ? null : t.id };
      afterChange({ map: false, types: true, cards: true, focusType: t.id });
    },
  }, t.label)));
}

// ───────── 2. 세 칸 ─────────
function renderCards() {
  const box = $('#cards');
  const st = cardStatus(slip);
  const suggestions = suggestAsks(store.get(), slip.taskType);
  box.replaceChildren(...CARD_DEFS.map((def) => h('section', {
    class: 'card', 'data-card': def.id, 'data-filled': String(st[def.id]), 'aria-labelledby': `card-${def.id}-title`,
  },
  h('div', { class: 'card-head' },
    h('span', { class: 'card-letter', 'aria-hidden': 'true', text: def.letter }),
    h('h2', { id: `card-${def.id}-title`, class: 'card-title' }, def.title, h('span', { class: 'card-state', text: st[def.id] ? ' 채움' : '' })),
    h('p', { class: 'card-q', text: def.q })),
  def.fields.length > 1
    ? h('div', { class: 'field-pair' }, ...def.fields.map((f) => renderField(f, [], true)))
    : renderField(def.fields[0], def.id === 'ask' ? suggestions : [], false))));
}

/** 칸 하나: 고를 줄(추천 + 직접 쓴 줄)과 직접 쓰기 */
function renderField(f, fromJournal, showLabel) {
  const items = slip[f.list];
  const recommended = chipsFor(slip.taskType, f.list);
  const offered = [...new Set([...fromJournal, ...recommended])];
  const custom = items.filter((x) => !offered.includes(x));
  const field = h('div', { class: 'field', 'data-list': f.list });
  const labelId = `lbl-${f.list}`;
  field.append(h('h3', { id: labelId, class: showLabel ? 'field-label' : 'sr-only', text: f.label }));
  const opts = h('div', { class: 'opts', role: 'group', 'aria-labelledby': labelId });
  for (const text of [...custom, ...offered]) {
    const journal = fromJournal.includes(text);
    opts.append(h('button', {
      type: 'button',
      class: 'opt' + (journal ? ' from-journal' : '') + (custom.includes(text) ? ' own' : ''),
      'aria-pressed': String(items.includes(text)),
      'data-text': text,
      onclick: () => { slip = toggleItem(slip, f.list, text); afterChange({ cards: true, focusOpt: { list: f.list, text } }); },
    }, h('span', { class: 'box', 'aria-hidden': 'true' }),
    h('span', { class: 'opt-text' }, text, journal ? h('span', { class: 'jtag', text: '지난번 어김' }) : null)));
  }
  field.append(opts);
  const input = h('input', {
    type: 'text', maxlength: '160', placeholder: f.ph, 'aria-label': `${f.label} 직접 쓰기`,
    oninput: (e) => { fieldDrafts[f.list] = e.target.value; },
  });
  input.value = fieldDrafts[f.list] || '';
  field.append(h('form', {
    class: 'add',
    onsubmit: (e) => {
      e.preventDefault();
      const parts = splitEntry(input.value, f.list);
      if (!parts.length) { input.focus(); return; }
      for (const p of parts) slip = addItem(slip, f.list, p);
      fieldDrafts[f.list] = '';
      afterChange({ cards: true, focusInput: f.list });
    },
  }, input, h('button', { type: 'submit', class: 'btn add-btn' }, '적기')));
  return field;
}

function updateCardFilled() {
  const st = cardStatus(slip);
  document.querySelectorAll('.card').forEach((c) => {
    c.dataset.filled = String(st[c.dataset.card]);
    const s = c.querySelector('.card-state');
    if (s) s.textContent = st[c.dataset.card] ? ' 채움' : '';
  });
}

// ───────── 도장과 사본 ─────────
function renderFoot() {
  const st = cardStatus(slip);
  const foot = $('#sheet-foot');
  if (st.all) { foot.textContent = ''; return; }
  if (!hasSentence() && !hasItems()) { foot.textContent = '문장을 쓰면 판단 범위, 완료 기준, 물어볼 조건 세 칸이 열려요.'; return; }
  const need = [];
  if (!hasSentence()) need.push('맡길 일');
  if (!st.scope) need.push(slip.allow.length ? '하면 안 되는 것' : slip.deny.length ? '해도 되는 것' : '판단 범위(해도 되는 것, 하면 안 되는 것)');
  if (!st.done) need.push('완료 기준');
  if (!st.ask) need.push('물어볼 조건');
  foot.textContent = `남은 칸: ${need.join(', ')}`;
}

function renderStamp(animate) {
  const st = cardStatus(slip);
  const stamp = $('#stamp');
  const sheet = $('#sheet');
  const carbon = $('#carbon');
  $('#stamp-date').textContent = fmtDate(slip.updatedAt || Date.now());
  if (st.all && !wasComplete) {
    stamp.classList.remove('lifted');
    if (animate && !reducedMotion()) {
      stamp.classList.remove('stamped', 'static');
      // 도장 자리(쪽지 아래 끝)가 화면 밖이면 먼저 그쪽으로 데려간 뒤 찍는다
      const r = stamp.getBoundingClientRect();
      let wait = 0;
      if (r.bottom > innerHeight - 16 || r.top < 0) {
        window.scrollBy({ top: r.bottom - innerHeight * 0.6, behavior: 'smooth' });
        wait = 450;
      }
      setTimeout(() => {
        void stamp.offsetWidth; // 애니메이션 다시 시작
        stamp.classList.add('stamped');
      }, wait);
      setTimeout(() => { playThud(); sheet.classList.add('thud'); }, wait + 290);
      setTimeout(() => sheet.classList.remove('thud'), wait + 700);
      setTimeout(() => { showCarbon(true); playRustle(); }, wait + 700);
    } else {
      stamp.classList.add('stamped', 'static');
      if (animate) playThud();
      showCarbon(false);
    }
  } else if (!st.all && wasComplete) {
    stamp.classList.remove('stamped', 'static');
    stamp.classList.add('lifted');
    carbon.hidden = true;
    carbon.classList.remove('slide');
  } else if (st.all) {
    renderCarbon();
  }
  wasComplete = st.all;
}

function showCarbon(animate) {
  const carbon = $('#carbon');
  renderCarbon();
  carbon.hidden = false;
  carbon.classList.remove('slide');
  if (animate) {
    void carbon.offsetWidth;
    carbon.classList.add('slide');
    setTimeout(() => {
      const r = carbon.getBoundingClientRect();
      if (r.top > innerHeight * 0.55) window.scrollBy({ top: r.top - innerHeight * 0.35, behavior: scrollBehavior() });
    }, 120);
  }
}

const detailOn = () => store.get().detail === true;
const markdown = () => buildMarkdown(slip, { detail: detailOn() });

function renderLength() {
  $('#btn-short').setAttribute('aria-pressed', String(!detailOn()));
  $('#btn-detail').setAttribute('aria-pressed', String(detailOn()));
}

function setDetail(on) {
  store.set({ ...store.get(), detail: on });
  renderLength();
  $('#md').textContent = markdown();
}

function renderCarbon() {
  renderLength();
  $('#md').textContent = markdown();
  const items = buildChecklist(slip);
  $('#checklist').replaceChildren(...items.map((it) => {
    const v = slip.checks[it.id] || 'none';
    const mk = (val, label) => h('button', {
      type: 'button',
      class: `tick tick-${val}`,
      'aria-pressed': String(v === val),
      onclick: (e) => {
        const li = e.currentTarget.closest('li');
        const idx = [...li.parentElement.children].indexOf(li);
        const checks = { ...slip.checks };
        if (checks[it.id] === val) delete checks[it.id]; else checks[it.id] = val;
        slip = { ...slip, checks };
        persistDraft();
        renderCarbon();
        $(`#checklist li:nth-child(${idx + 1}) .tick-${val}`)?.focus();
      },
    }, label);
    return h('li', { class: `ck ck-${it.kind}`, 'data-state': v },
      h('span', { class: 'ck-box', 'aria-hidden': 'true', text: v === 'ok' ? '✓' : v === 'bad' ? '✗' : '' }),
      h('span', { class: 'ck-body' }, h('span', { class: 'ck-kind', text: CHECK_KIND[it.kind] }), h('span', { class: 'ck-text', text: it.text })),
      h('span', { class: 'ck-btns', role: 'group', 'aria-label': `${it.text}: 결과` }, mk('ok', '지켰어요'), mk('bad', '어겼어요')));
  }));
}

// ───────── 바뀜 처리 ─────────
function afterChange(opts = {}) {
  const { map = true, types = false, cards = false, animate = true, focusOpt = null, focusInput = null, focusType = null } = opts;
  slip = { ...slip, updatedAt: Date.now() };
  if (map) renderMap(); else { renderVisibility(); updateLandStates(); }
  if (types) renderTypes();
  if (cards) renderCards(); else updateCardFilled();
  if (focusOpt) {
    const btn = [...document.querySelectorAll(`.field[data-list="${focusOpt.list}"] .opt`)].find((b) => b.dataset.text === focusOpt.text);
    (btn || document.querySelector(`.field[data-list="${focusOpt.list}"] .add input`))?.focus({ preventScroll: true });
  }
  if (focusInput) document.querySelector(`.field[data-list="${focusInput}"] .add input`)?.focus({ preventScroll: true });
  if (focusType) document.querySelector(`.type-chip[data-type="${focusType}"]`)?.focus({ preventScroll: true });
  renderFoot();
  renderStamp(animate);
  persistDraft();
}

function onSentenceInput(e) {
  const value = e.target.value;
  slip = { ...slip, sentence: value };
  const before = slip.taskType;
  if (!typeLocked) slip = { ...slip, taskType: guessTaskType(value) };
  renderPrivacy();
  afterChange({ map: true, types: true, cards: before !== slip.taskType });
}

/** 쪽지 하나를 화면에 펼친다 */
function loadSlip(s, { animate = false, message = '' } = {}) {
  slip = normalizeSlip(s);
  typeLocked = !!slip.taskType && slip.taskType !== guessTaskType(slip.sentence);
  wasComplete = false;
  selectedLand = -1;
  prevLandIds = new Set();
  for (const k of Object.keys(fieldDrafts)) delete fieldDrafts[k];
  $('#sentence').value = slip.sentence;
  $('#stamp').classList.remove('stamped', 'static', 'lifted');
  $('#carbon').hidden = true;
  $('#journal-note').textContent = '';
  renderNo();
  renderPrivacy();
  renderTypes();
  renderCards();
  renderMap();
  renderFoot();
  renderStamp(animate);
  closeWordPanel();
  persistDraft();
  if (message) toast(message);
}

function renderNo() {
  $('#slip-no').textContent = no4(slip.no || store.get().counter + 1);
  $('#slip-date').textContent = fmtDate(slip.createdAt);
  $('#slip-date').setAttribute('datetime', new Date(slip.createdAt).toISOString().slice(0, 10));
}

// ───────── 복사·받기·저장·나누기·인쇄 ─────────
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 아래 대체 방법 */ }
  const ta = h('textarea', { class: 'copy-buffer', readonly: true, 'aria-hidden': 'true' });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

function selectPre() {
  const sel = getSelection();
  const r = document.createRange();
  r.selectNodeContents($('#md'));
  sel.removeAllRanges();
  sel.addRange(r);
}

async function onCopy() {
  const ok = await copyText(markdown());
  if (ok) toast('지시문을 복사했어요.');
  else { selectPre(); toast('자동 복사가 막혔어요. 지시문을 골라 두었으니 Ctrl+C로 복사하세요.'); }
}

function onDownload() {
  const name = mdFileName(slip);
  const url = URL.createObjectURL(new Blob([markdown() + '\n'], { type: 'text/markdown;charset=utf-8' }));
  const a = h('a', { href: url, download: name, class: 'copy-buffer' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`${name} 파일로 받았어요.`);
}

function onSave() {
  const next = upsertSlip(store.get(), slip);
  const saved = findSlip(next, slip.id);
  slip = { ...slip, no: saved.no };
  const res = store.set({ ...next, draft: slip });
  renderNo();
  renderSavedCount();
  toast(res.ok ? `${no4(saved.no)}로 저장했어요.` : '이 브라우저는 저장이 막혀 있어요. 창을 닫으면 사라져요.');
}

async function onShare() {
  const url = shareUrl(location.href, slip);
  const ok = await copyText(url);
  if (ok) toast('틀 링크를 복사했어요. 확인표 체크는 담기지 않아요.');
  else {
    history.replaceState(null, '', url);
    toast('복사가 막혔어요. 주소창의 주소를 복사하세요.');
  }
}

function onJournal() {
  const items = buildChecklist(slip);
  if (!items.some((it) => slip.checks[it.id])) { toast('확인표에서 한 줄 이상 지켰어요나 어겼어요를 눌러 주세요.'); return; }
  const next = recordReturn(store.get(), slip);
  store.set({ ...next, draft: slip });
  const s = journalSummary(next.journal[0]);
  $('#journal-note').textContent = `일지에 적음: 지킴 ${s.ok}, 어김 ${s.bad}`;
  renderSavedCount();
  renderCards();
  toast(s.bad
    ? `어긴 ${s.bad}줄은 다음 ${taskById(slip.taskType)?.label || ''} 쪽지에서 물어볼 조건으로 나와요.`
    : '일지에 적었어요.');
}

function onNew() {
  undoSlip = slip;
  typeLocked = false;
  loadSlip(emptySlip());
  $('#sentence').focus();
  if (cleanText(undoSlip.sentence)) toast('새 쪽지를 폈어요.', { label: '되돌리기', run: () => loadSlip(undoSlip, { message: '쓰던 쪽지로 돌아왔어요.' }) });
}

// ───────── 저장한 쪽지·일지 서랍 ─────────
function renderSavedCount() {
  const n = store.get().slips.length;
  const el = $('#saved-count');
  el.textContent = String(n);
  el.hidden = n === 0;
}

function renderDrawer() {
  const st = store.get();
  $('#store-note').textContent = store.persistent
    ? '이 기기 브라우저에만 저장돼요. 남에게 줄 때는 틀 링크를 쓰세요.'
    : '이 브라우저는 저장이 막혀 있어요. 창을 닫으면 사라져요.';
  const list = $('#saved-list');
  if (!st.slips.length) list.replaceChildren(h('li', { class: 'none', text: '아직 없어요. 사본 아래 쪽지 저장을 누르면 여기 쌓여요.' }));
  else {
    list.replaceChildren(...st.slips.map((s) => {
      const del = h('button', { type: 'button', class: 'btn subtle' }, '지우기');
      del.addEventListener('click', () => {
        if (del.dataset.armed !== '1') { del.dataset.armed = '1'; del.textContent = '한 번 더 누르면 지워요'; return; }
        store.set(removeSlip(store.get(), s.id));
        renderSavedCount();
        renderDrawer();
        toast('쪽지를 지웠어요.');
        $('#btn-drawer-close').focus();
      });
      const meta = [no4(s.no), taskById(s.taskType)?.label, cardStatus(s).all ? null : '덜 채움', fmtDate(s.updatedAt)].filter(Boolean).join(', ');
      return h('li', { class: 'saved-item' },
        h('div', { class: 'si-main' }, h('b', { class: 'si-title', text: slipTitle(s, 48) }), h('span', { class: 'si-meta', text: meta })),
        h('div', { class: 'si-btns' },
          h('button', { type: 'button', class: 'btn primary', onclick: () => { $('#drawer').close(); loadSlip(s, { message: '저장한 쪽지를 펼쳤어요.' }); playRustle(0.35); } }, '펼치기'),
          del));
    }));
  }
  const jl = $('#journal-list');
  if (!st.journal.length) jl.replaceChildren(h('li', { class: 'none', text: '아직 없어요. 결과가 돌아오면 확인표를 표시하고 일지에 적으세요.' }));
  else {
    jl.replaceChildren(...st.journal.map((e) => {
      const s = journalSummary(e);
      const bad = e.items.filter((it) => it.result === 'bad');
      const meta = [taskById(e.taskType)?.label, `지킴 ${s.ok}`, `어김 ${s.bad}`, fmtDate(e.at)].filter(Boolean).join(', ');
      return h('li', { class: 'journal-item' },
        h('div', { class: 'si-main' },
          h('b', { class: 'si-title', text: e.sentence || '제목 없는 쪽지' }),
          h('span', { class: 'si-meta', text: meta }),
          bad.length ? h('ul', { class: 'bad-list' }, ...bad.map((it) => h('li', { text: it.source }))) : null),
        h('div', { class: 'si-btns' }, h('button', {
          type: 'button', class: 'btn subtle',
          onclick: () => { store.set(removeJournal(store.get(), e.id)); renderDrawer(); renderCards(); $('#btn-drawer-close').focus(); },
        }, '지우기')));
    }));
  }
}

function openDrawer() {
  renderDrawer();
  const d = $('#drawer');
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
}

// ───────── 시작 ─────────
export function start() {
  const st = store.get();
  setSoundEnabled(st.sound);
  const soundBtn = $('#btn-sound');
  const paintSound = () => {
    const on = store.get().sound;
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.textContent = on ? '소리 켬' : '소리 끔';
  };
  paintSound();
  soundBtn.addEventListener('click', () => {
    const on = !store.get().sound;
    store.set({ ...store.get(), sound: on });
    setSoundEnabled(on);
    paintSound();
  });

  $('#examples').replaceChildren(h('span', { class: 'ex-label', 'aria-hidden': 'true', text: '예' }), ...EXAMPLES.map((ex) => h('button', {
    type: 'button', class: 'example',
    onclick: () => {
      typeLocked = false;
      $('#sentence').value = ex;
      onSentenceInput({ target: $('#sentence') });
      $('#sentence').focus();
    },
  }, ex)));

  $('#sentence').addEventListener('input', onSentenceInput);
  $('#btn-copy').addEventListener('click', onCopy);
  $('#btn-download').addEventListener('click', onDownload);
  $('#btn-short').addEventListener('click', () => setDetail(false));
  $('#btn-detail').addEventListener('click', () => setDetail(true));
  $('#btn-save').addEventListener('click', onSave);
  $('#btn-share').addEventListener('click', onShare);
  $('#btn-print').addEventListener('click', () => window.print());
  $('#btn-journal').addEventListener('click', onJournal);
  $('#btn-new').addEventListener('click', onNew);
  $('#btn-drawer').addEventListener('click', openDrawer);
  $('#btn-drawer-close').addEventListener('click', () => $('#drawer').close());
  $('#drawer').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && selectedLand >= 0 && !$('#drawer').open) closeWordPanel({ refocus: true });
  });

  renderSavedCount();

  // 나눠 받은 틀(#t=...)이 있으면 그것을, 없으면 쓰던 쪽지를 편다
  const hadHash = /(?:^#|&)t=/.test(location.hash);
  const shared = hadHash ? readHash(location.hash) : null;
  if (hadHash) history.replaceState(null, '', location.pathname + location.search);
  const banner = $('#banner');
  loadSlip(shared || st.draft || emptySlip());
  if (shared) {
    banner.hidden = false;
    banner.replaceChildren(h('span', { text: '나눠 받은 틀이에요. 내 업무에 맞게 고쳐 쓰세요.' }),
      h('button', { type: 'button', class: 'btn subtle', onclick: () => { banner.hidden = true; } }, '닫기'));
  } else if (hadHash) {
    toast('틀 링크가 깨져서 열지 못했어요. 링크를 다시 받아 주세요.');
  }
  if (!store.persistent) {
    banner.hidden = false;
    banner.replaceChildren(h('span', { text: '이 브라우저는 저장이 막혀 있어요. 창을 닫으면 쪽지가 사라져요.' }));
  }
}
