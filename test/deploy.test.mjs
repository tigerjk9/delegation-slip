// 정적 호스팅(Vercel 등 저장소 뿌리에서 바로 서빙) 준비: 상대 경로, 서비스 워커 목록, 외부 주소 없음.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('index.html: 모든 src·href가 상대 경로이고 실제로 있다', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/\s(?:src|href)="([^"#]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 5);
  for (const r of refs) {
    assert.ok(!/^(?:\/|https?:)/.test(r), `상대 경로가 아님: ${r}`);
    assert.ok(existsSync(new URL(r, root)), `없는 파일: ${r}`);
  }
});

test('sw.js: 앱 껍데기 목록에 js 파일이 모두 있고, 경로는 모두 ./로 시작한다', () => {
  const sw = read('sw.js');
  const shell = [...sw.matchAll(/'(\.\/[^']*)'/g)].map((m) => m[1]);
  for (const f of readdirSync(new URL('js/', root))) assert.ok(shell.includes(`./js/${f}`), `sw.js에 빠짐: js/${f}`);
  for (const p of shell) if (p !== './') assert.ok(existsSync(new URL(p, root)), `없는 파일: ${p}`);
  assert.match(sw, /const VERSION = 'ds-[\w-]+'/);
});

test('manifest: start_url·scope가 상대 경로, 아이콘이 있다', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  for (const i of m.icons) assert.ok(existsSync(new URL(i.src, root)), i.src);
});

test('앱 코드에 외부 주소가 없다', () => {
  for (const f of ['index.html', 'style.css', 'sw.js', ...readdirSync(new URL('js/', root)).map((x) => `js/${x}`)]) {
    assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(read(f)), `${f}에 외부 주소`);
  }
});

test('vercel.json: sw.js는 늘 새로 받는다', () => {
  const v = JSON.parse(read('vercel.json'));
  const sw = v.headers.find((x) => x.source === '/sw.js');
  assert.ok(sw.headers.some((x) => x.key === 'Cache-Control' && /no-cache/.test(x.value)));
});
