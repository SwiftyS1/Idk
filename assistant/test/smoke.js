/* Smoke test for the personal-assistant app. Run: node assistant/test/smoke.js
   Serves assistant/ on a random port, opens it headless at a phone and a desktop size, clicks every
   tab, and fails on page errors, console errors, sideways overflow or an empty/hidden panel.
   Two passes per viewport: with the fake window.claude (mock-claude.js), and a plain browser with none.
   A module file that returns HTTP 404 is a WARNING (teammate still writing it), not a failure. */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const MOCK = path.join(__dirname, 'mock-claude.js');
const MODULES = ['today.js', 'tasks.js', 'inbox.js', 'calendar.js', 'money.js'];
const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 900 },
];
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
const FAVICON_RE = /\/favicon\.ico$/;

let failures = 0;
const warned = new Set();

function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? '  -- ' + detail : ''}`);
}

function warn(key, msg) {
  if (warned.has(key)) return;
  warned.add(key);
  console.log(`WARN  ${msg}`);
}

function startServer() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      let p;
      try { p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { p = '/'; }
      if (p.endsWith('/')) p += 'index.html';
      const file = path.normalize(path.join(ROOT, p));
      if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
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

// Inspects the tab's panel after a click. Runs in the page.
function panelState(tabId) {
  const tab = document.getElementById(tabId);
  const panel = tab && document.getElementById(tab.getAttribute('aria-controls'));
  if (!tab || !panel) return { error: 'tab or panel missing' };
  const cs = getComputedStyle(panel);
  const rect = panel.getBoundingClientRect();
  const visible = !panel.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && rect.height > 0;
  const nonEmpty = (panel.textContent || '').trim().length > 0 || panel.children.length > 0;
  const offenders = [...document.body.querySelectorAll('*')]
    .filter(e => e.getBoundingClientRect().right > window.innerWidth + 1)
    .slice(0, 3)
    .map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ').join('.') : ''));
  return {
    selected: tab.getAttribute('aria-selected') === 'true',
    visible,
    nonEmpty,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    offenders,
  };
}

async function runPass(browser, baseUrl, vp, withMock) {
  const label = `${vp.name}/${withMock ? 'mock' : 'plain'}`;
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const unexpected404 = [];

  await page.route(FONT_RE, route => route.abort());
  if (withMock) await page.addInitScript({ path: MOCK });

  page.on('console', msg => {
    if (msg.type() !== 'error') return;
    const url = msg.location().url || '';
    const text = msg.text();
    if (FONT_RE.test(url) || FONT_RE.test(text)) return;          // offline font requests (aborted on purpose)
    if (FAVICON_RE.test(url)) return;                              // no favicon in the app
    if (/status of 404/.test(text) && MODULES.includes(path.posix.basename(new URL(url || 'http://x/').pathname))) return; // reported as WARN below
    consoleErrors.push(text + (url ? ' @ ' + url : ''));
  });
  page.on('pageerror', err => pageErrors.push(err.message));
  page.on('response', resp => {
    if (resp.status() !== 404) return;
    const url = resp.url();
    if (FAVICON_RE.test(url)) return;
    const base = path.posix.basename(new URL(url).pathname);
    if (MODULES.includes(base)) warn(base, `module ${base} returned 404 (not written yet?); its tab is skipped`);
    else unexpected404.push(url);
  });

  await page.goto(baseUrl + '/index.html', { waitUntil: 'load' });
  const haveTabs = await page.waitForSelector('#tabs [role=tab]', { timeout: 10000 }).then(() => true, () => false);
  check(`${label}: tab bar renders`, haveTabs, 'no #tabs [role=tab] found');

  const tabIds = haveTabs ? await page.$$eval('#tabs [role=tab]', els => els.map(e => e.id)) : [];
  if (haveTabs) check(`${label}: at least one tab`, tabIds.length > 0);

  for (const tabId of tabIds) {
    const name = tabId.replace(/^tab-/, '');
    const tag = `${label}: tab "${name}"`;
    try {
      await page.click(`[id="${tabId}"]`, { timeout: 5000 });
    } catch (e) {
      check(tag + ' clickable', false, e.message.split('\n')[0]);
      continue;
    }
    await page.waitForTimeout(800);
    const s = await page.evaluate(panelState, tabId);
    if (s.error) { check(tag + ' panel present', false, s.error); continue; }
    check(tag + ' selected and panel visible', s.selected && s.visible, `selected=${s.selected} visible=${s.visible}`);
    check(tag + ' panel non-empty', s.nonEmpty);
    check(tag + ' no sideways overflow', s.scrollWidth <= s.innerWidth + 1,
      `scrollWidth=${s.scrollWidth} innerWidth=${s.innerWidth} wide: ${s.offenders.join(', ')}`);
    if (withMock) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `${vp.name}-${name}.png`), fullPage: true });
    }
  }

  check(`${label}: zero page errors`, pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  check(`${label}: zero console errors`, consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  check(`${label}: no unexpected 404s`, unexpected404.length === 0, unexpected404.slice(0, 3).join(' | '));

  await context.close();
}

async function main() {
  const srv = await startServer();
  const baseUrl = `http://127.0.0.1:${srv.address().port}`;
  console.log(`Serving ${ROOT} at ${baseUrl}`);
  const browser = await chromium.launch();
  try {
    for (const vp of VIEWPORTS) {
      await runPass(browser, baseUrl, vp, true);
      await runPass(browser, baseUrl, vp, false);
    }
  } finally {
    await browser.close();
    srv.close();
  }
  console.log(failures ? `\nFAILED: ${failures} check(s) failed` : '\nALL CHECKS PASSED');
  if (warned.size) console.log(`Warnings: ${[...warned].join(', ')} (module files not present yet)`);
  process.exitCode = failures ? 1 : 0;
}

main().catch(err => {
  console.error('FAIL  harness error:', err);
  process.exitCode = 1;
});
