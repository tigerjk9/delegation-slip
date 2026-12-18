#!/usr/bin/env python3
"""맡김 쪽지 브라우저 시험(Playwright).

  python3 -m http.server 8781 &
  python3 test/e2e.py [http://localhost:8781/] [--shots screenshots]

흐름: 첫 화면 → 모호한 문장 쓰기 → 낱말 풀이·괜찮아요 → 세 칸 채우기 → 도장·사본·지시문(짧게·자세히)·확인표
→ 복사·.md 받기 → 쪽지 일지(어긴 줄이 다음 추천으로) → 저장·새로 고침·서랍 → 틀 링크 → 키보드만으로 쓰기
→ 개인정보 경고 → 명암비 → 오프라인 → 인쇄 → 움직임 줄이기 → 모바일(390px).
콘솔 오류·페이지 오류·외부 요청이 하나라도 있으면 실패.
"""
import json, os, shutil, sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

args = [a for a in sys.argv[1:] if not a.startswith('--')]
URL = args[0] if args else 'http://localhost:8781/'
SHOTS = None
if '--shots' in sys.argv:
    SHOTS = sys.argv[sys.argv.index('--shots') + 1]
    os.makedirs(SHOTS, exist_ok=True)
HOST = urlparse(URL).netloc

report = {'url': URL, 'checks': [], 'console_errors': [], 'page_errors': [], 'external_requests': []}


def check(name, cond, detail=''):
    report['checks'].append({'name': name, 'ok': bool(cond), 'detail': str(detail)})
    print(('  ok  ' if cond else '  FAIL ') + name + (f' — {detail}' if detail and not cond else ''))
    if not cond:
        raise AssertionError(f'{name}: {detail}')


def shot(page, name, full=False):
    if SHOTS:
        page.screenshot(path=os.path.join(SHOTS, name), full_page=full)


def watch(page):
    page.on('console', lambda m: m.type == 'error' and report['console_errors'].append(m.text))
    page.on('pageerror', lambda e: report['page_errors'].append(str(e)))
    def on_req(r):
        u = urlparse(r.url)
        if u.scheme in ('http', 'https') and u.netloc != HOST:
            report['external_requests'].append(r.url)
    page.on('request', on_req)


def counter(page):
    c = page.locator('#counter')
    return int(c.get_attribute('data-open')), int(c.get_attribute('data-found'))


def chip(page, lst, text):
    page.locator(f'.field[data-list="{lst}"] .opt', has_text=text).first.click()


def no_overflow(page):
    return page.evaluate('() => document.documentElement.scrollWidth <= window.innerWidth + 1')


def active(page, js='el => el.className'):
    return page.evaluate(f'() => {{ const el = document.activeElement; return el ? ({js})(el) : null; }}')


# 글자색과 그 뒤 첫 불투명 배경의 명암비(WCAG). 반투명 배경은 건너뛴다.
CONTRAST_JS = """(sel) => {
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const rgb = (s) => (s.match(/[\\d.]+/g) || []).map(Number);
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;
    const fg = rgb(getComputedStyle(el).color);
    let n = el, bg = null;
    while (n && n.nodeType === 1) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length === 3 || c[3] === 1) { bg = c; break; } n = n.parentElement; }
    bg = bg || [255, 255, 255];
    const [a, b] = [lum(fg.slice(0, 3)), lum(bg.slice(0, 3))];
    out.push(Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100);
  }
  return out.length ? Math.min(...out) : null;
}"""


def contrast_ok(page, selectors, need=4.5):
    bad = {}
    for sel in selectors:
        v = page.evaluate(CONTRAST_JS, sel)
        if v is not None and v < need:
            bad[sel] = v
    return bad


def run():
    chrome = shutil.which('google-chrome') or shutil.which('chromium')
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=chrome) if chrome else p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1366, 'height': 860}, locale='ko-KR', accept_downloads=True)
        ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=URL.rstrip('/'))
        page = ctx.new_page()
        watch(page)
        page.goto(URL, wait_until='networkidle')

        # 처음 연 화면: 제목, 한 문장 칸, 예시만. 나머지는 문장을 쓰면 열린다
        check('첫 화면 제목', page.locator('h1').inner_text().replace(' ', '') == '맡김쪽지')
        check('개인정보 메모가 입력 칸 설명으로 묶여 있다', '파일 위치만' in page.locator('#memo').inner_text() and page.locator('#sentence').get_attribute('aria-describedby') == 'memo')
        check('처음엔 지도·세 칸·사본이 숨어 있다', page.locator('#result').is_hidden() and page.locator('#boxes').is_hidden() and page.locator('#carbon').is_hidden())
        check('처음엔 한 줄 안내만', '세 칸이 열려요' in page.locator('#sheet-foot').inner_text())
        check('예시 문장 5개', page.locator('.example').count() == 5)
        check('저장 0개면 개수를 안 보인다', page.locator('#saved-count').is_hidden())
        check('첫 화면 가로 넘침 없음', no_overflow(page))
        shot(page, 'desktop-1-start.png')

        # 1. 모호한 문장 쓰기
        page.locator('#sentence').click()
        page.keyboard.type('2학기 수행평가 파일들 정리해 줘', delay=15)
        open_, found = counter(page)
        check('계기: 말하지 않은 판단 2곳', (open_, found) == (2, 2), (open_, found))
        lands = page.locator('#map .land')
        check('지도에 빗금 낱말 2개', lands.count() == 2, lands.count())
        check('빗금 낱말은 파일들·정리해', [lands.nth(i).locator('.land-text').inner_text() for i in range(2)] == ['파일들', '정리해'])
        check('빗금 상태는 open', lands.nth(0).get_attribute('data-state') == 'open')
        check('업무 종류를 파일 정리로 짐작', page.locator('.type-chip[data-type="files"]').get_attribute('aria-pressed') == 'true')
        check('계기 글', page.locator('#counter').inner_text().replace('\n', '') == '말하지 않은 판단 2곳', page.locator('#counter').inner_text())
        check('문장을 쓰면 세 칸이 열린다', page.locator('#boxes').is_visible() and page.locator('.card').count() == 3)
        check('칸 상태 알약·배지 없음', page.locator('.pill, .badge').count() == 0)
        page.wait_for_timeout(600)
        shot(page, 'desktop-2-hatched.png')

        # 낱말 풀이와 '괜찮아요'
        lands.nth(1).click()
        panel = page.locator('#word-panel')
        check('낱말 풀이가 열린다', panel.is_visible())
        check('풀이에 이유와 풀어 줄 칸', '판단 범위 칸에 적기' in panel.inner_text() and '바꿔도 되는지' in panel.inner_text(), panel.inner_text())
        shot(page, 'desktop-3-word-panel.png')
        panel.get_by_role('button', name='이 낱말은 괜찮아요').click()
        check('괜찮아요 → 남은 곳 1', counter(page) == (1, 1), counter(page))
        check('괜찮아요 → 낱말 상태 ok', lands.nth(1).get_attribute('data-state') == 'ok')
        check('괜찮아요 뒤에도 초점은 그 단추에', active(page) and 'ok-toggle' in active(page))
        panel.get_by_role('button', name='다시 짚기').click()
        check('다시 짚기 → 2곳', counter(page) == (2, 2))
        page.keyboard.press('Escape')
        check('Esc로 풀이 닫기', panel.is_hidden())
        check('Esc 뒤 초점이 그 낱말로 돌아온다', active(page, 'el => el.dataset.i') == '1')
        lands.nth(0).click()
        panel.get_by_role('button', name='판단 범위 칸에 적기').click()
        page.wait_for_timeout(450)
        check('칸에 적기 → 해도 되는 것 입력 칸으로 초점', active(page, 'el => el.getAttribute("aria-label")') == '해도 되는 것 직접 쓰기')
        page.keyboard.press('Escape')

        # 2. 세 칸 채우기
        chip(page, 'allow', '파일 이름 바꾸기')
        check('고른 줄은 눌린 상태(aria-pressed)', page.locator('.field[data-list="allow"] .opt[data-text="파일 이름 바꾸기"]').get_attribute('aria-pressed') == 'true')
        check('고른 뒤에도 초점은 그 줄에', active(page, 'el => el.dataset.text') == '파일 이름 바꾸기')
        check('해도 되는 것만으론 판단 범위가 아직 비었다', page.locator('.card[data-card="scope"]').get_attribute('data-filled') == 'false')
        check('남은 칸 안내', '하면 안 되는 것' in page.locator('#sheet-foot').inner_text(), page.locator('#sheet-foot').inner_text())
        chip(page, 'deny', '원본 파일 지우기')
        check('판단 범위 칸이 찼다', page.locator('.card[data-card="scope"]').get_attribute('data-filled') == 'true')
        check('빗금이 걷히고 경계선(bounded)', lands.nth(0).get_attribute('data-state') == 'bounded' and lands.nth(1).get_attribute('data-state') == 'bounded')
        check('남은 판단 0곳', counter(page)[0] == 0)
        page.wait_for_timeout(900)
        page.locator('.card[data-card="scope"]').scroll_into_view_if_needed()
        shot(page, 'desktop-4-bounded.png')

        done_in = page.locator('.field[data-list="done"] .add input')
        done_in.fill('반별 폴더 6개, 파일 이름은 반_번호_과목')
        done_in.press('Enter')
        picked = page.locator('.field[data-list="done"] .opt[aria-pressed="true"]')
        check('쉼표로 이은 완료 기준이 두 줄로', picked.count() == 2, picked.count())
        check('Enter로 적은 뒤 초점은 입력 칸에', active(page, 'el => el.getAttribute("aria-label")') == '완료 기준 직접 쓰기')
        check('아직 도장 없음', page.locator('#carbon').is_hidden() and 'stamped' not in (page.locator('#stamp').get_attribute('class') or ''))

        chip(page, 'ask', '학생 이름이 든 파일을 만나면')
        page.wait_for_timeout(640)
        check('세 칸이 차면 도장이 찍힌다', 'stamped' in (page.locator('#stamp').get_attribute('class') or ''))
        page.wait_for_timeout(1400)
        check('도장이 화면 안에 보인다', page.evaluate("(() => { const r = document.getElementById('stamp').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()"))
        shot(page, 'desktop-5-stamp.png')
        check('파란 사본이 내려온다', page.locator('#carbon').is_visible())
        md = page.locator('#md').inner_text()
        for frag in ['## 맡기는 일\n2학기 수행평가 파일들 정리해 줘', '## 해도 되는 것\n- 파일 이름 바꾸기', '## 하면 안 되는 것\n- 원본 파일 지우기',
                     '## 완료 기준\n- 반별 폴더 6개\n- 파일 이름은 반_번호_과목', '- 학생 이름이 든 파일을 만나면', '## 끝나면']:
            check(f'지시문(짧게)에 「{frag[:24]}」', frag in md, md[:400])
        check('짧게가 기본, 낱말 풀이 없음', page.locator('#btn-short').get_attribute('aria-pressed') == 'true' and '낱말' not in md)
        ck = page.locator('#checklist li')
        check('확인표 4줄', ck.count() == 4, ck.count())
        texts = [ck.nth(i).locator('.ck-text').inner_text() for i in range(4)]
        kinds = [ck.nth(i).locator('.ck-kind').inner_text() for i in range(4)]
        check('확인표 글은 적은 그대로', texts == ['반별 폴더 6개', '파일 이름은 반_번호_과목', '원본 파일 지우기', '학생 이름이 든 파일을 만나면'], texts)
        check('확인표 종류 이름', kinds == ['완료 기준', '완료 기준', '하지 않기', '멈추고 묻기'], kinds)

        # 복사(짧게)
        page.locator('#btn-copy').click()
        page.wait_for_timeout(200)
        clip = page.evaluate('navigator.clipboard.readText()')
        check('지시문 복사(Clipboard API)', clip.strip() == md.strip(), clip[:80])
        check('복사 알림', '복사했어요' in page.locator('#toast').inner_text())

        # 자세히
        page.locator('#btn-detail').click()
        md2 = page.locator('#md').inner_text()
        check('자세히: 낱말 뜻과 확인표 꼴 보고', "'파일들'은 '해도 되는 것'에 적은 일까지만입니다." in md2 and '- [ ] (완료 기준) 반별 폴더 6개' in md2 and '업무 종류: 파일 정리' in md2, md2[-400:])
        check('자세히 눌림 상태', page.locator('#btn-detail').get_attribute('aria-pressed') == 'true' and page.locator('#btn-short').get_attribute('aria-pressed') == 'false')
        page.locator('#carbon').scroll_into_view_if_needed()
        shot(page, 'desktop-6-detail.png')

        # .md 파일로 받기(지금 고른 길이 그대로)
        with page.expect_download() as dl:
            page.locator('#btn-download').click()
        d = dl.value
        path = d.path()
        body = open(path, encoding='utf-8').read() if path else ''
        check('.md 파일 이름', d.suggested_filename.startswith('맡김쪽지-') and d.suggested_filename.endswith('-2학기-수행평가-파일들-정리해.md'), d.suggested_filename)
        check('.md 파일 내용 = 화면의 지시문', body.strip() == md2.strip(), body[:80])
        page.locator('#btn-short').click()
        check('짧게로 되돌리기', '낱말' not in page.locator('#md').inner_text())
        page.locator('#btn-detail').click()

        # 쪽지 일지
        page.locator('#btn-journal').click()
        check('표시 없이 일지 적기는 안내만', '한 줄 이상' in page.locator('#toast').inner_text())
        ck.nth(0).get_by_role('button', name='지켰어요').click()
        check('표시한 뒤에도 초점은 그 단추에', active(page, 'el => el.textContent') == '지켰어요')
        ck.nth(2).get_by_role('button', name='어겼어요').click()
        check('체크 표시가 반영', ck.nth(0).get_attribute('data-state') == 'ok' and ck.nth(2).get_attribute('data-state') == 'bad')
        page.locator('#btn-journal').click()
        check('일지에 적었다', '어김 1' in page.locator('#journal-note').inner_text(), page.locator('#journal-note').inner_text())
        fj = page.locator('.field[data-list="ask"] .opt.from-journal')
        check('어긴 줄이 물어볼 조건 추천으로', fj.count() == 1 and "'원본 파일 지우기'를 해야 할 것 같으면" in fj.first.inner_text(), fj.count())

        # 저장
        page.locator('#btn-save').click()
        check('저장 개수 1', page.locator('#saved-count').inner_text() == '1' and page.locator('#saved-count').is_visible())
        check('쪽지 번호 0001', page.locator('#slip-no').inner_text() == 'No. 0001')
        shot(page, 'desktop-7-carbon-full.png', full=True)

        # 새로 고침 → 쓰던 쪽지 그대로, 자세히 설정도 그대로
        page.wait_for_timeout(400)
        page.reload(wait_until='networkidle')
        check('새로 고침 뒤 문장 그대로', page.locator('#sentence').input_value() == '2학기 수행평가 파일들 정리해 줘')
        check('새로 고침 뒤 도장·사본 그대로', page.locator('#carbon').is_visible() and 'static' in page.locator('#stamp').get_attribute('class'))
        check('새로 고침 뒤 체크 그대로', page.locator('#checklist li').nth(2).get_attribute('data-state') == 'bad')
        check('새로 고침 뒤 자세히 그대로', page.locator('#btn-detail').get_attribute('aria-pressed') == 'true')

        # 명암비(AA)
        bad = contrast_ok(page, ['.part-label', '.example', '.card-q', '.opt', '.land-tag', '.counter', '.field-label', '.ck-kind', '.ck-text',
                                 '.link-btn', '.tool', '.sheet-foot', '.tick', '.seg button', '#md', '.jtag', '.types-label', '.memo'])
        check('글자 명암비 4.5 이상', not bad, bad)

        # 새 쪽지 → 서랍에서 펼치기
        page.locator('#btn-new').click()
        check('새 쪽지: 빈 문장', page.locator('#sentence').input_value() == '')
        check('새 쪽지: 사본 숨김', page.locator('#carbon').is_hidden())
        check('새 쪽지 번호 0002', page.locator('#slip-no').inner_text() == 'No. 0002')
        page.locator('#btn-drawer').click()
        dlg = page.locator('#drawer')
        check('서랍 열림', dlg.is_visible())
        check('저장한 쪽지 1개', page.locator('#saved-list .saved-item').count() == 1)
        check('일지 1개, 어긴 줄 보임', page.locator('#journal-list .journal-item').count() == 1 and '원본 파일 지우기' in page.locator('#journal-list').inner_text())
        check('서랍 글 명암비', not contrast_ok(page, ['.drawer-note', '.si-meta', '.bad-list']), contrast_ok(page, ['.drawer-note', '.si-meta', '.bad-list']))
        shot(page, 'desktop-8-drawer.png')
        page.keyboard.press('Escape')
        check('Esc로 서랍 닫기', dlg.is_hidden())
        page.locator('#btn-drawer').click()
        page.locator('#saved-list .saved-item').first.get_by_role('button', name='펼치기').click()
        check('펼치기: 문장', page.locator('#sentence').input_value() == '2학기 수행평가 파일들 정리해 줘')
        check('펼치기: 사본·확인표 4줄', page.locator('#carbon').is_visible() and page.locator('#checklist li').count() == 4)

        # 틀 나누기 링크
        page.locator('#btn-share').click()
        page.wait_for_timeout(200)
        link = page.evaluate('navigator.clipboard.readText()')
        check('틀 링크 복사', '#t=v1.' in link, link[:80])
        p2 = ctx.new_page()
        watch(p2)
        p2.goto(link, wait_until='networkidle')
        check('틀 링크로 열면 알림 띠', p2.locator('#banner').is_visible() and '나눠 받은' in p2.locator('#banner').inner_text())
        check('틀 링크: 문장·칸 채움', p2.locator('#sentence').input_value() == '2학기 수행평가 파일들 정리해 줘' and p2.locator('#carbon').is_visible())
        check('틀 링크: 체크 결과는 안 담김', p2.locator('#checklist li[data-state="bad"]').count() == 0)
        check('틀 링크: 주소창 해시 지움', '#t=' not in p2.url)
        p2.close()
        p3 = ctx.new_page()
        watch(p3)
        p3.goto(URL + '#t=v1.broken', wait_until='networkidle')
        check('깨진 틀 링크 안내', '깨져서' in p3.locator('#toast').inner_text(), p3.locator('#toast').inner_text())
        p3.close()

        # 새 쪽지(파일 정리)에서 지난번 어긋남 추천
        page.locator('#btn-new').click()
        page.locator('#sentence').fill('사진 파일 옮겨 줘')
        check('새 쪽지에도 지난번 어김 추천', page.locator('.field[data-list="ask"] .opt.from-journal').count() == 1)
        page.locator('.type-chip[data-type="draft"]').click()
        check('업무 종류는 키보드 초점 유지', active(page, 'el => el.dataset.type') == 'draft')
        check('다른 업무 종류엔 추천 없음', page.locator('.field[data-list="ask"] .opt.from-journal').count() == 0)

        # 키보드만으로: 문장 → Tab으로 빗금 낱말 → Enter 풀이 → Esc → 칸 고르기(Space)
        page.locator('#btn-new').click()
        page.locator('#sentence').fill('회의록 깔끔하게 정리해 줘')
        page.locator('#sentence').focus()
        for _ in range(12):
            page.keyboard.press('Tab')
            if 'land' in (active(page) or ''):
                break
        check('Tab으로 빗금 낱말에 닿는다', 'land' in (active(page) or ''), active(page))
        check('초점 테두리가 보인다', page.evaluate('() => getComputedStyle(document.activeElement).outlineStyle') != 'none')
        page.keyboard.press('Enter')
        check('Enter로 풀이 열기', page.locator('#word-panel').is_visible())
        page.keyboard.press('Escape')
        check('Esc로 닫고 낱말로 돌아오기', page.locator('#word-panel').is_hidden() and 'land' in (active(page) or ''))
        opt = page.locator('.field[data-list="done"] .opt').first
        opt.focus()
        page.keyboard.press('Space')
        check('Space로 줄 고르기', page.locator('.field[data-list="done"] .opt').first.get_attribute('aria-pressed') == 'true')

        # 개인정보 경고
        page.locator('#sentence').fill('김민수 학생 80점 파일 정리해 줘')
        check('개인정보 경고', page.locator('#privacy-warn').is_visible() and '학생 이름' in page.locator('#privacy-warn').inner_text())
        page.locator('#btn-new').click()
        page.locator('#sentence').fill('정리해 줘')
        page.locator('#sentence').fill('')
        check('문장을 지우면 지도가 닫히고 안내 한 줄', page.locator('#result').is_hidden() and '세 칸이 열려요' in page.locator('#sheet-foot').inner_text())

        # 오프라인
        page.evaluate('navigator.serviceWorker.ready.then(() => true)')
        page.wait_for_timeout(500)
        ctx.set_offline(True)
        page.reload(wait_until='domcontentloaded')
        page.wait_for_selector('#sentence')
        page.locator('#sentence').fill('회의록 깔끔하게 정리해 줘')
        check('오프라인에서도 열리고 찾는다', counter(page)[1] == 2, counter(page))
        ctx.set_offline(False)

        # 인쇄 모양
        page.locator('#btn-drawer').click()
        page.locator('#saved-list .saved-item').first.get_by_role('button', name='펼치기').click()
        page.wait_for_timeout(300)
        page.emulate_media(media='print')
        check('인쇄: 도구·입력 칸·안 고른 줄 숨김', page.locator('.desk-bar').is_hidden() and page.locator('.add').first.is_hidden()
              and page.locator('.opt[aria-pressed="false"]').first.is_hidden())
        check('인쇄: 고른 줄·사본은 보임', page.locator('.opt[aria-pressed="true"]').first.is_visible() and page.locator('#md').is_visible())
        shot(page, 'print-preview.png', full=True)
        page.emulate_media(media='screen')
        ctx.close()

        # 움직임 줄이기: 도장이 바로 찍힌 채로 나온다
        rctx = b.new_context(viewport={'width': 1280, 'height': 800}, locale='ko-KR', reduced_motion='reduce')
        r = rctx.new_page()
        watch(r)
        r.goto(URL, wait_until='networkidle')
        r.locator('.example', has_text='시간표').click()
        chip(r, 'allow', '바뀐 칸에 색 표시하기')
        chip(r, 'deny', '원래 시간표 파일 덮어쓰기')
        chip(r, 'done', '바뀐 칸이 색으로 보인다')
        chip(r, 'ask', '시수가 맞지 않게 되면')
        check('움직임 줄이기: 도장이 곧바로(static)', 'static' in (r.locator('#stamp').get_attribute('class') or '') and r.locator('#carbon').is_visible())
        rctx.close()

        # 모바일 390px
        mctx = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, locale='ko-KR', device_scale_factor=2)
        m = mctx.new_page()
        watch(m)
        m.goto(URL, wait_until='networkidle')
        check('모바일 첫 화면 가로 넘침 없음', no_overflow(m))
        check('모바일: 첫 화면에 입력 칸과 예시가 보인다', m.locator('#sentence').is_visible() and m.evaluate("document.querySelector('.example').getBoundingClientRect().bottom < innerHeight"))
        shot(m, 'mobile-1-start.png')
        m.locator('.example', has_text='회의록').click()
        check('모바일: 예시 문장 → 4곳', counter(m) == (4, 4), counter(m))
        check('모바일: 회의록 짐작', m.locator('.type-chip[data-type="minutes"]').get_attribute('aria-pressed') == 'true')
        check('모바일 빗금 상태 가로 넘침 없음', no_overflow(m))
        m.locator('#map').scroll_into_view_if_needed()
        m.wait_for_timeout(600)
        shot(m, 'mobile-2-hatched.png')
        m.locator('#map .land').first.tap()
        check('모바일: 낱말 풀이', m.locator('#word-panel').is_visible() and no_overflow(m))
        chip(m, 'allow', '결정된 일과 할 일 따로 뽑기')
        chip(m, 'deny', '말하지 않은 내용 덧붙이기')
        chip(m, 'done', 'A4 한 쪽 안에 들어간다')
        check("모바일: 범위·완료 채움 → '공유해' 하나 남음", counter(m)[0] == 1, counter(m))
        chip(m, 'ask', '결정인지 의견인지 헷갈리면')
        check('모바일: 물어볼 조건까지 → 0곳', counter(m)[0] == 0, counter(m))
        m.wait_for_timeout(2200)
        shot(m, 'mobile-3-stamp.png')
        check('모바일: 사본', m.locator('#carbon').is_visible() and m.locator('#checklist li').count() == 3)
        check('모바일 사본 가로 넘침 없음', no_overflow(m))
        m.locator('#carbon').scroll_into_view_if_needed()
        shot(m, 'mobile-4-carbon.png')
        m.locator('#btn-drawer').tap()
        check('모바일 서랍 가로 넘침 없음', m.locator('#drawer').is_visible() and no_overflow(m))
        mctx.close()
        b.close()

    check('콘솔 오류 0', not report['console_errors'], report['console_errors'])
    check('페이지 오류 0', not report['page_errors'], report['page_errors'])
    check('외부 요청 0', not report['external_requests'], report['external_requests'])


ok = True
try:
    run()
except AssertionError as e:
    ok = False
    print('FAILED:', e)
report['passed'] = ok
report['total'] = len(report['checks'])
if SHOTS:
    with open(os.path.join(SHOTS, 'e2e-report.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
print(f"\n{'PASS' if ok else 'FAIL'} — {sum(c['ok'] for c in report['checks'])}/{len(report['checks'])} checks")
sys.exit(0 if ok else 1)
