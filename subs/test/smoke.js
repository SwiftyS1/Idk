/* Smoke test for the subscription tracker. Run: node test/smoke.js (from subs/) or node /home/user/Idk/subs/test/smoke.js
   Serves subs/ on a random port. Passes: {phone 390x844, desktop 1280x800} x {light, dark} x {mock, nocaps, plain}.
   Per pass it opens every tab and checks: selected + visible panel, a heading, no undefined/NaN/null/[object Object]
   text, no sideways overflow, every visible button and link has an accessible name, no page/console errors, no 404s.
   Mock passes also check: no connector or Claude call at load or while touring the tabs, no XSS probe rendered.
   Screenshots of mock passes go to test/shots/<viewport>-<scheme>-<tab>.png. Exit code 1 on any failure. */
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
  { name: 'desktop', width: 1280, height: 800 },
];
const SCHEMES = ['light', 'dark'];
const MODES = ['mock', 'nocaps', 'plain'];
const TABS = ['overview', 'list', 'find', 'insights'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const FONT_RE = /fonts\.(googleapis|gstatic)\.com/;
const FAVICON_RE = /favicon\.ico/;
const BAD_WORD_RE = /\b(undefined|NaN|null)\b|\[object Object\]/;

let total = 0, failed = 0;
function check(name, cond, detail = '') {
  total++;
  if (!cond) failed++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail ? '  -- ' + String(detail).slice(0, 400) : ''}`);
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
        res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(data);
      });
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

function watch(page, sink) {
  page.on('pageerror', e => sink.pageErrors.push(e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = m.location().url || '', text = m.text();
    if (FONT_RE.test(url) || FONT_RE.test(text) || FAVICON_RE.test(url) || /status of 404/.test(text)) return;
    sink.consoleErrors.push(text + (url ? ` @ ${url}` : ''));
  });
  page.on('response', r => { if (r.status() === 404 && !FAVICON_RE.test(r.url())) sink.notFound.push(r.url()); });
}

// Runs in the page once a tab is open.
function panelState(tabId) {
  const tab = document.getElementById(tabId);
  const panel = tab && document.getElementById(tab.getAttribute('aria-controls'));
  if (!tab || !panel) return { error: 'tab or panel missing' };
  const r = panel.getBoundingClientRect(), cs = getComputedStyle(panel);
  const shown = e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const wide = [...document.body.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3)
    .map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''));
  // accessible name: aria-label, aria-labelledby, visible text, or title
  const nameOf = e => (e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') || '').split(' ').map(id => document.getElementById(id)?.textContent || '').join(' ') || e.textContent || e.getAttribute('title') || '').trim();
  const unnamed = [...document.querySelectorAll('button, a[href], [role=button], [role=tab]')].filter(e => shown(e) && !nameOf(e))
    .slice(0, 5).map(e => e.outerHTML.slice(0, 80));
  return {
    selected: tab.getAttribute('aria-selected') === 'true',
    visible: !panel.hidden && cs.display !== 'none' && r.height > 0,
    heading: !!panel.querySelector('h2'),
    text: panel.innerText || '',
    scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, wide, unnamed,
  };
}

async function runPass(browser, base, vp, scheme, mode) {
  const label = `${vp.name}/${scheme}/${mode}`;
  const sink = { pageErrors: [], consoleErrors: [], notFound: [] };
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, colorScheme: scheme });
  try {
    await context.route(FONT_RE, r => r.abort());
    await context.addInitScript(() => { window.alert = () => { window.__xss = true; }; });
    if (mode === 'nocaps') await context.addInitScript(() => { window.__mockNoCaps = true; });
    if (mode !== 'plain') await context.addInitScript({ path: MOCK });
    const page = await context.newPage();
    watch(page, sink);
    await page.goto(base + '/index.html', { waitUntil: 'load' });
    const haveTabs = await page.waitForSelector('#tabs [role=tab]', { timeout: 10000 }).then(() => true, () => false);
    check(`${label}: tab bar renders`, haveTabs);
    if (haveTabs) {
      const ids = await page.$$eval('#tabs [role=tab]', els => els.map(e => e.id));
      check(`${label}: the four tabs in order`, JSON.stringify(ids) === JSON.stringify(TABS.map(t => 'tab-' + t)), ids.join(','));
      check(`${label}: brand reads Subscriptions`, (await page.locator('#brand').innerText()).trim() === 'Subscriptions');
      if (mode === 'mock') {
        await page.waitForTimeout(600);
        const early = await page.evaluate(() => ({ calls: (window.__mockCalls || []).map(c => c.server + '.' + c.tool), prompts: (window.__mockPrompts || []).length }));
        check(`${label}: no connector call at load`, early.calls.length === 0, early.calls.join(', '));
        check(`${label}: no Claude call at load`, early.prompts === 0, String(early.prompts));
      }
      for (const name of TABS) {
        const tag = `${label}: tab "${name}"`;
        try { await page.click(`#tab-${name}`, { timeout: 5000 }); } catch (e) { check(tag + ' clickable', false, e.message.split('\n')[0]); continue; }
        await page.waitForTimeout(400);
        const s = await page.evaluate(panelState, 'tab-' + name);
        if (s.error) { check(tag + ' panel present', false, s.error); continue; }
        check(tag + ' selected and visible', s.selected && s.visible, `selected=${s.selected} visible=${s.visible}`);
        check(tag + ' has a heading and text', s.heading && s.text.trim().length > 10, `heading=${s.heading} length=${s.text.trim().length}`);
        const bad = s.text.split('\n').filter(l => BAD_WORD_RE.test(l)).slice(0, 3);
        check(tag + ' no undefined/NaN/null/[object Object]', bad.length === 0, bad.join(' | '));
        check(tag + ' no sideways overflow', s.scrollWidth <= s.innerWidth + 1, `scrollWidth=${s.scrollWidth} wide: ${s.wide.join(', ')}`);
        check(tag + ' every visible button and link is named', s.unnamed.length === 0, s.unnamed.join(' | '));
        if (mode === 'mock') {
          fs.mkdirSync(SHOTS, { recursive: true });
          await page.screenshot({ path: path.join(SHOTS, `${vp.name}-${scheme}-${name}.png`), fullPage: true });
        }
      }
      // keyboard: ArrowRight moves to the next tab
      await page.click('#tab-overview');
      await page.focus('#tab-overview');
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(150);
      check(`${label}: ArrowRight selects the next tab`, (await page.getAttribute('#tab-list', 'aria-selected')) === 'true');
      // More menu opens and holds Activity and data
      await page.click('#more-btn');
      check(`${label}: More menu shows Activity and data`, await page.locator('#trust-btn').isVisible());
      await page.keyboard.press('Escape');
      if (mode === 'mock') {
        const after = await page.evaluate(() => ({ calls: (window.__mockCalls || []).map(c => c.server + '.' + c.tool), prompts: (window.__mockPrompts || []).length }));
        check(`${label}: touring every tab made no connector or Claude call`, after.calls.length === 0 && after.prompts === 0, after.calls.join(', ') + ' prompts=' + after.prompts);
        const xss = await page.evaluate(() => ({ flag: window.__xss, img: document.querySelectorAll('#views img[onerror], #views img[src=x]').length, js: [...document.querySelectorAll('a')].filter(a => /^\s*javascript:/i.test(a.getAttribute('href') || '')).length }));
        check(`${label}: no XSS probe executed or rendered`, xss.flag === undefined && xss.img === 0 && xss.js === 0, JSON.stringify(xss));
      } else if (mode === 'plain') {
        check(`${label}: window.claude absent`, !(await page.evaluate(() => typeof window.claude !== 'undefined')));
      }
    }
    // hash routing: a fresh page opened on #insights
    const p2 = await context.newPage();
    watch(p2, sink);
    await p2.goto(base + '/index.html#insights', { waitUntil: 'load' });
    await p2.waitForSelector('#tabs [role=tab]', { timeout: 10000 }).catch(() => {});
    check(`${label}: #insights opens the Insights tab`, (await p2.getAttribute('#tab-insights', 'aria-selected').catch(() => null)) === 'true');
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
    for (const vp of VIEWPORTS) for (const scheme of SCHEMES) for (const mode of MODES) await runPass(browser, base, vp, scheme, mode);
  } finally {
    await browser.close().catch(() => {});
    srv.close();
  }
  console.log(`\nSummary: ${total - failed} passed, ${failed} failed, ${total} checks`);
  process.exitCode = failed ? 1 : 0;
}

main().catch(err => { console.log(`FAIL  harness error: ${err && err.message}`); process.exitCode = 1; });
