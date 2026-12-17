/* Smoke test for the personal-assistant app. Run: node /home/user/Idk/assistant/test/smoke.js
   Serves assistant/ on a random port and runs 6 passes: {phone 390x844, desktop 1280x900} x
   {mock: test/mock-claude.js, nocaps: mock with window.__mockNoCaps=true, plain: no window.claude}.
   Per pass it clicks every tab and checks: selected + visible panel, text, no undefined/NaN/null/
   [object Object] words, no sideways overflow, no page/console errors, no 404 of app files.
   Mock passes also run the XSS probe check, the no-early-connector and no-write checks.
   Exit code 1 on any failure. Harness only: app defects show up as FAIL lines, never as crashes. */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const MOCK = path.join(__dirname, 'mock-claude.js');
const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 900 },
];
const MODES = ['mock', 'nocaps', 'plain'];
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};
const FONT_RE = /fonts\.(googleapis|gstatic)\.com/;
const FAVICON_RE = /favicon\.ico/;
const WRITE_RE = /^(send|reply|forward|create|delete|update|trash|modify|insert)/i;
const BAD_WORD_RE = /\b(undefined|NaN|null)\b|\[object Object\]/;
const LOADER_TABS = ['inbox', 'calendar'];
const LOADER_BTN_RE = /^\s*(Check email|Load calendar|Refresh)\s*$/;

let total = 0;
let failed = 0;

function check(name, cond, detail = '') {
  total++;
  if (!cond) failed++;
  const extra = !cond && detail ? '  -- ' + String(detail) : '';
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra}`);
  return !!cond;
}

function startServer() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      let p;
      try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { p = '/'; }
      if (p.endsWith('/')) p += 'index.html';
      const file = path.join(ROOT, path.normalize(p));
      if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('not found'); }
        res.writeHead(200, {
          'content-type': TYPES[path.extname(file)] || 'application/octet-stream',
          'cache-control': 'no-store',
        });
        res.end(data);
      });
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

// Collects page errors, console errors and app 404s into sink. Font requests are aborted on purpose.
function watch(page, sink) {
  page.on('pageerror', e => sink.pageErrors.push(e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = m.location().url || '';
    const text = m.text();
    if (FONT_RE.test(url) || FONT_RE.test(text)) return;
    if (FAVICON_RE.test(url)) return;
    if (/status of 404/.test(text)) return; // reported by the response listener below
    sink.consoleErrors.push(text + (url ? ` @ ${url}` : ''));
  });
  page.on('response', r => {
    if (r.status() === 404 && !FAVICON_RE.test(r.url())) sink.notFound.push(r.url());
  });
}

// Runs in the page once a tab is open.
function panelState(tabId) {
  const tab = document.getElementById(tabId);
  const panel = tab && document.getElementById(tab.getAttribute('aria-controls'));
  if (!tab || !panel) return { error: 'tab or panel missing' };
  const r = panel.getBoundingClientRect();
  const cs = getComputedStyle(panel);
  const wide = [...document.body.querySelectorAll('*')]
    .filter(e => e.getBoundingClientRect().right > innerWidth + 1)
    .slice(0, 3)
    .map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : ''));
  return {
    selected: tab.getAttribute('aria-selected') === 'true',
    visible: !panel.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && r.height > 0,
    text: panel.innerText || '',
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    wide,
  };
}

// Clicks read-only loaders (Check email / Load calendar / Refresh) so the XSS probes render.
async function clickLoaders(page, name) {
  const btn = page.locator(`#view-${name} button`).filter({ hasText: LOADER_BTN_RE }).first();
  if (!(await btn.count())) return;
  await btn.click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(1000);
}

async function checkTabs(page, label, mode, vp, tabIds) {
  for (const tabId of tabIds) {
    const name = tabId.replace(/^tab-/, '');
    const tag = `${label}: tab "${name}"`;
    try {
      await page.click(`[id="${tabId}"]`, { timeout: 5000 });
    } catch (e) {
      check(tag + ' clickable', false, e.message.split('\n')[0]);
      continue;
    }
    await page.waitForTimeout(700);
    if (mode === 'mock' && LOADER_TABS.includes(name)) {
      await clickLoaders(page, name);
    }
    const s = await page.evaluate(panelState, tabId);
    if (s.error) { check(tag + ' panel present', false, s.error); continue; }
    check(tag + ' selected and visible', s.selected && s.visible, `selected=${s.selected} visible=${s.visible}`);
    check(tag + ' panel text > 20 chars', s.text.trim().length > 20, `length=${s.text.trim().length}`);
    const bad = s.text.split('\n').filter(l => BAD_WORD_RE.test(l)).slice(0, 3);
    check(tag + ' no undefined/NaN/null/[object Object]', bad.length === 0,
      bad.map(l => JSON.stringify(l.trim())).join(' | '));
    check(tag + ' no sideways overflow', s.scrollWidth <= s.innerWidth + 1,
      `scrollWidth=${s.scrollWidth} innerWidth=${s.innerWidth} wide: ${s.wide.join(', ')}`);
    if (mode === 'plain') {
      // Without window.claude there is no dictation capability, so no visible mic button may appear.
      const mics = await page.evaluate(() => [...document.querySelectorAll('button, [role=button], [aria-label], [title]')]
        .filter(e => /dictat|microphone|\bmic\b/i.test((e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('title') || '') + ' ' + (e.textContent || '')))
        .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[hidden]'); })
        .map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '')));
      check(tag + ' no mic (dictation) button visible without capability', mics.length === 0, mics.slice(0, 3).join(', '));
    }
    if (mode === 'mock') {
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `${vp.name}-${name}.png`), fullPage: true });
    }
  }
}

async function runPass(browser, base, vp, mode) {
  const label = `${vp.name}/${mode}`;
  const withMock = mode !== 'plain';
  const sink = { pageErrors: [], consoleErrors: [], notFound: [] };
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
  try {
    await context.route(FONT_RE, r => r.abort());
    await context.addInitScript(() => { window.alert = () => { window.__xss = true; }; });
    if (mode === 'nocaps') await context.addInitScript(() => { window.__mockNoCaps = true; });
    if (withMock) await context.addInitScript({ path: MOCK });

    const page = await context.newPage();
    watch(page, sink);
    await page.goto(base + '/index.html', { waitUntil: 'load' });
    const haveTabs = await page.waitForSelector('#tabs [role=tab]', { timeout: 10000 }).then(() => true, () => false);
    check(`${label}: tab bar renders`, haveTabs, 'no #tabs [role=tab] found');

    if (haveTabs) {
      if (withMock) {
        // Only the daily morning brief may read the calendar on open; nothing else, and never a write.
        await page.waitForTimeout(400);
        const early = await page.evaluate(() => (window.__mockCalls || []).map(c => c.server + '.' + c.tool).filter(c => c !== 'Google Calendar.list_events'));
        check(`${label}: no connector calls on open except the brief's calendar read`, early.length === 0, early.join(', '));
      } else {
        const hasClaude = await page.evaluate(() => typeof window.claude !== 'undefined');
        check(`${label}: window.claude absent`, !hasClaude);
      }

      const tabIds = await page.$$eval('#tabs [role=tab]', els => els.map(e => e.id));
      check(`${label}: at least one tab`, tabIds.length > 0);
      await checkTabs(page, label, mode, vp, tabIds);

      if (tabIds.length > 1) {
        await page.click(`[id="${tabIds[0]}"]`, { timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(700);
        await page.focus(`[id="${tabIds[0]}"]`);
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(200);
        const sel = await page.getAttribute(`[id="${tabIds[1]}"]`, 'aria-selected');
        const dbg = await page.evaluate(() => `hash=${location.hash} focus=${document.activeElement && document.activeElement.id}`);
        check(`${label}: ArrowRight selects the next tab`, sel === 'true', `${tabIds[1]} aria-selected=${sel} ${dbg}`);
      }
    }

    if (withMock) {
      const xss = await page.evaluate(() => ({
        flag: window.__xss,
        img: [...document.querySelectorAll('#views img')]
          .filter(i => i.getAttribute('src') === 'x' || i.hasAttribute('onerror')).length,
        bold: [...document.querySelectorAll('#views b')].filter(b => /bold/.test(b.textContent)).length,
        js: [...document.querySelectorAll('#views a')]
          .filter(a => /^\s*javascript:/i.test(a.getAttribute('href') || '')).length,
      }));
      check(`${label}: no XSS (window.__xss undefined)`, xss.flag === undefined, `__xss=${xss.flag}`);
      check(`${label}: no probe <img> rendered from data`, xss.img === 0, `count=${xss.img}`);
      check(`${label}: no probe <b> rendered from data`, xss.bold === 0, `count=${xss.bold}`);
      check(`${label}: no javascript: links`, xss.js === 0, `count=${xss.js}`);

      const calls = await page.evaluate(() => (window.__mockCalls || []).map(c => c.server + '.' + c.tool));
      const writes = calls.filter(c => WRITE_RE.test(c.split('.').pop()));
      check(`${label}: no write or send calls fired`, writes.length === 0, writes.join(', '));
    }

    // Hash routing: a fresh page opened on #money.
    const p2 = await context.newPage();
    watch(p2, sink);
    try {
      await p2.goto(base + '/index.html#money', { waitUntil: 'load' });
      await p2.waitForSelector('#tabs [role=tab]', { timeout: 10000 });
      const sel = await p2.getAttribute('[id="tab-money"]', 'aria-selected');
      check(`${label}: #money opens the Money tab`, sel === 'true', `aria-selected=${sel}`);
    } catch (e) {
      check(`${label}: #money opens the Money tab`, false, e.message.split('\n')[0]);
    }
    await p2.close();

    check(`${label}: zero page errors`, sink.pageErrors.length === 0, sink.pageErrors.slice(0, 3).join(' | '));
    check(`${label}: zero console errors`, sink.consoleErrors.length === 0, sink.consoleErrors.slice(0, 3).join(' | '));
    check(`${label}: no 404 for app files`, sink.notFound.length === 0, sink.notFound.slice(0, 3).join(' | '));
  } catch (e) {
    check(`${label}: harness error`, false, e.message.split('\n')[0]);
  } finally {
    await context.close().catch(() => {});
  }
}

async function main() {
  const srv = await startServer();
  const base = `http://127.0.0.1:${srv.address().port}`;
  console.log(`Serving ${ROOT} at ${base}`);
  const browser = await chromium.launch();
  try {
    for (const vp of VIEWPORTS) {
      for (const mode of MODES) await runPass(browser, base, vp, mode);
    }
  } finally {
    await browser.close().catch(() => {});
    srv.close();
  }
  console.log(`\nSummary: ${total - failed} passed, ${failed} failed, ${total} checks`);
  process.exitCode = failed ? 1 : 0;
}

main().catch(err => {
  console.log(`FAIL  harness error: ${err && err.message}`);
  process.exitCode = 1;
});
