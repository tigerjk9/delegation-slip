// 맡김 쪽지 — 쪽지 '틀'을 주소 해시(#t=...)에 담아 나누기. 서버 없음.
// 틀에는 문장·업무 종류·네 줄 목록만 담는다(체크 결과·일지는 담지 않는다).
import { normalizeSlip } from './slip.js';

const PREFIX = 'v1.';

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** 쪽지 → 짧은 틀 글자열 */
export function encodeTemplate(slip) {
  const s = normalizeSlip(slip);
  const compact = { s: s.sentence, t: s.taskType || '', a: s.allow, d: s.deny, c: s.done, q: s.ask, x: s.dismissed };
  return PREFIX + toBase64Url(new TextEncoder().encode(JSON.stringify(compact)));
}

/** 틀 글자열 → 쪽지(새 id). 깨졌으면 null */
export function decodeTemplate(str) {
  if (typeof str !== 'string' || !str.startsWith(PREFIX) || str.length > 12000) return null;
  try {
    const json = new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(str.slice(PREFIX.length)));
    const o = JSON.parse(json);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const slip = normalizeSlip({ sentence: o.s, taskType: o.t, allow: o.a, deny: o.d, done: o.c, ask: o.q, dismissed: o.x });
    const empty = !slip.sentence && !slip.allow.length && !slip.deny.length && !slip.done.length && !slip.ask.length;
    return empty ? null : slip;
  } catch {
    return null;
  }
}

/** location.hash에서 틀 꺼내기 */
export function readHash(hash) {
  if (typeof hash !== 'string') return null;
  const m = hash.replace(/^#/, '').match(/(?:^|&)t=([^&]+)/);
  return m ? decodeTemplate(decodeURIComponent(m[1])) : null;
}

/** 나눔 주소 만들기 */
export function shareUrl(base, slip) {
  const clean = String(base).split('#')[0];
  return `${clean}#t=${encodeTemplate(slip)}`;
}
