// 맡김 쪽지 — 소리는 두 가지뿐: 도장 '쿵'과 종이 '사락'. Web Audio로 그 자리에서 합성(소리 파일 없음).
let ctx = null;
let enabled = true;

export function setSoundEnabled(on) { enabled = !!on; }
export function soundEnabled() { return enabled; }

function audio() {
  if (!enabled) return null;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  try {
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function noiseBuffer(ac, seconds) {
  const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** 도장이 종이에 닿는 낮고 짧은 '쿵' */
export function playThud() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  const out = ac.createGain();
  out.gain.value = 0.9;
  out.connect(ac.destination);

  // 몸통: 내려가는 사인파
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(140, t);
  osc.frequency.exponentialRampToValueAtTime(42, t + 0.16);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.85, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + 0.3);

  // 고무가 종이를 누르는 짧은 '툭' 잡음
  const n = ac.createBufferSource();
  n.buffer = noiseBuffer(ac, 0.08);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  const ng = ac.createGain();
  ng.gain.setValueAtTime(0.5, t);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  n.connect(lp).connect(ng).connect(out);
  n.start(t);
  n.stop(t + 0.08);
}

/** 사본 종이가 미끄러져 나오는 '사락' */
export function playRustle(duration = 0.45) {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  const n = ac.createBufferSource();
  n.buffer = noiseBuffer(ac, duration);
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1800, t);
  bp.frequency.linearRampToValueAtTime(3600, t + duration);
  bp.Q.value = 0.8;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  // 종이 결처럼 들쭉날쭉한 세기
  const steps = 9;
  for (let i = 1; i <= steps; i++) {
    const at = t + (duration * i) / (steps + 1);
    const env = Math.sin((Math.PI * i) / (steps + 1));
    g.gain.linearRampToValueAtTime(0.05 + env * (0.12 + Math.random() * 0.1), at);
  }
  g.gain.linearRampToValueAtTime(0.0001, t + duration);
  n.connect(bp).connect(g).connect(ac.destination);
  n.start(t);
  n.stop(t + duration + 0.02);
}
