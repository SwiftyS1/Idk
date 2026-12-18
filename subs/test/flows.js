/* End-to-end flows for the subscription tracker, phone 390x844.
   Run: node test/flows.js (all flows) or FLOWS=core,safety node test/flows.js.
   Connectors and Claude come from test/mock-claude.js (addInitScript). Failure screenshots: test/shots/flows-<flow>.png.
   Squads add their flows to ALL at the bottom (one async function per flow, using ctx.openApp()).
   Exit code 1 on any FAIL. */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const MOCK = path.join(__dirname, 'mock-claude.js');
const VP = { width: 390, height: 844 };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const FONT_RE = /fonts\.(googleapis|gstatic)\.com/;
const FAVICON_RE = /favicon\.ico/;
const TABS = ['overview', 'list', 'find', 'insights'];

const sleep = ms => new Promise(r => setTimeout(r, ms));
let total = 0, failed = 0;
const failedFlows = new Set();

function check(flow, name, cond, detail = '') {
  total++;
  if (!cond) { failed++; failedFlows.add(flow); }
  console.log(`${cond ? 'PASS' : 'FAIL'}  [${flow}] ${name}${!cond && detail ? '  -- ' + String(detail).slice(0, 500) : ''}`);
  return !!cond;
}
// One step; an exception becomes a FAIL line instead of ending the flow.
async function step(flow, name, fn) {
  try { return await fn(); } catch (e) { check(flow, name, false, 'exception: ' + String((e && e.message) || e).split('\n')[0]); return undefined; }
}
// Polls fn until it returns a truthy value or the time runs out.
async function until(fn, ms = 5000) {
  const t0 = Date.now(); let v;
  do { v = await fn().catch(() => undefined); if (v) return v; await sleep(120); } while (Date.now() - t0 < ms);
  return v;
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

// opens the app; mock = true injects test/mock-claude.js (cloud mode), false = no window.claude (local mode)
async function open(browser, base, mock, extra = {}) {
  const context = await browser.newContext({ viewport: VP, deviceScaleFactor: 1, ...extra });
  await context.route(FONT_RE, r => r.abort());
  await context.addInitScript(() => { window.alert = () => { window.__xss = true; }; });
  if (mock) await context.addInitScript({ path: MOCK });
  const page = await context.newPage();
  const sink = { pageErrors: [], consoleErrors: [], notFound: [] };
  watch(page, sink);
  await page.goto(base + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#tabs [role=tab]', { timeout: 10000 });
  return { context, page, sink };
}

async function runFlow(browser, base, F, body) {
  const apps = []; let page = null;
  console.log(`\n== flow: ${F}`);
  const openApp = async (mock = true, extra = {}) => { const a = await open(browser, base, mock, extra); apps.push(a); page = a.page; return a; };
  try { await body({ F, openApp }); }
  catch (e) { check(F, 'flow ran to the end', false, e.message.split('\n')[0]); }
  finally {
    apps.forEach((a, i) => {
      const tag = apps.length > 1 ? ` (context ${i + 1})` : '';
      check(F, 'zero page errors' + tag, a.sink.pageErrors.length === 0, a.sink.pageErrors.slice(0, 3).join(' | '));
      check(F, 'zero console errors' + tag, a.sink.consoleErrors.length === 0, a.sink.consoleErrors.slice(0, 3).join(' | '));
      check(F, 'no 404 for app files' + tag, a.sink.notFound.length === 0, a.sink.notFound.slice(0, 3).join(' | '));
    });
    if (failedFlows.has(F) && page) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `flows-${F}.png`), fullPage: true }).catch(() => {}); }
    for (const a of apps) await a.context.close().catch(() => {});
  }
}

/* ---------- core: PA.subs golden table, text helpers, store persistence ---------- */
async function core(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(false);
  const r = await page.evaluate(() => {
    const S = PA.subs, sub = (cycle, amount, nextDate, extra) => ({ name: 'X', amount, cycle, nextDate, status: 'active', currency: 'USD', ...extra });
    return {
      monthly: [S.monthly(sub('weekly', 1000)), S.monthly(sub('monthly', 1599)), S.monthly(sub('quarterly', 1000)), S.monthly(sub('yearly', 9999)), S.monthly(sub('yearly', 12000)), S.monthly(sub('weekly', 499))],
      yearly: [S.yearly(sub('weekly', 1000)), S.yearly(sub('monthly', 1599)), S.yearly(sub('quarterly', 1000)), S.yearly(sub('yearly', 9999))],
      junk: [S.monthly({}), S.monthly(null), S.monthly(sub('monthly', NaN)), S.monthly(sub('daily', 500)), S.yearly(sub('monthly', -5))],
      jan31: [S.nextAfter(sub('monthly', 1, '2027-01-31'), '2027-01-31'), S.nextAfter(sub('monthly', 1, '2027-01-31'), '2027-02-28'), S.nextAfter(sub('monthly', 1, '2027-01-31'), '2027-03-31')],
      leapMonth: S.nextAfter(sub('monthly', 1, '2028-01-31'), '2028-01-31'),
      leapYear: [S.nextAfter(sub('yearly', 1, '2024-02-29'), '2024-02-29'), S.nextAfter(sub('yearly', 1, '2024-02-29'), '2027-03-01')],
      anchorKept: S.nextAfter(sub('monthly', 1, '2027-02-28', { startDate: '2027-01-31' }), '2027-02-28'),
      quarterly: S.dates(sub('quarterly', 1, '2026-11-30'), '2026-11-01', '2027-12-31'),
      weekly: S.nextOnOrAfter(sub('weekly', 1, '2026-01-07'), '2026-12-18'),
      onOrAfter: [S.nextOnOrAfter(sub('monthly', 1, '2026-12-18'), '2026-12-18'), S.nextAfter(sub('monthly', 1, '2026-12-18'), '2026-12-18')],
      future: S.nextAfter(sub('monthly', 1, '2027-06-15'), '2026-12-18'),
      roll: S.roll(sub('monthly', 1, '2026-10-31'), '2026-12-18'),
      upcoming: S.upcoming([
        sub('weekly', 499, '2026-12-20', { name: 'W' }),
        { name: 'T', amount: 6999, cycle: 'yearly', nextDate: '2026-12-21', status: 'trial', trialEnd: '2026-12-21' },
        { name: 'Late', amount: 100, cycle: 'yearly', nextDate: '2027-01-30', status: 'trial', trialEnd: '2027-01-30' },
        sub('monthly', 1000, '2026-12-21', { name: 'M' }),
        sub('monthly', 1000, '2026-12-19', { name: 'P', status: 'paused' }),
        sub('monthly', 1000, '2026-12-19', { name: 'C', status: 'cancelled' }),
      ], 14, '2026-12-18').map(x => [x.sub.name, x.date, x.inDays, x.kind]),
      upcomingOnce: S.upcoming([sub('weekly', 499, '2026-12-20', { name: 'W' })], 30, '2026-12-18', { once: true }).length,
      totals: S.totals([sub('monthly', 1000), sub('yearly', 12000), { ...sub('weekly', 1000), status: 'trial', trialEnd: '2026-12-30' }, sub('monthly', 500, '', { status: 'cancelled' }), sub('monthly', 700, '', { currency: 'EUR' })], { currency: 'USD' }),
      vendor: ['Netflix', 'netflix.com', 'info@account.netflix.com', 'Netflix <info@mailer.netflix.com>', 'https://www.netflix.com/account', 'N\u0435tfl\u0456x', 'Spotify Premium', 'spotify.com', 'Apple Music', 'bbc.co.uk', 'Disney+', '\uff2e\uff45\uff54\uff46\uff4c\uff49\uff58', '', null].map(S.vendorKey),
      fmt: [S.fmt(1599, 'USD'), S.fmt(1500, 'USD', { short: true }), S.fmt(1599, 'nope'), S.fmt(NaN)],
      per: [S.per('weekly'), S.per('monthly'), S.per('quarterly'), S.per('yearly'), S.cycleLabel('quarterly')],
      price: S.priceChange({ priceHistory: [{ date: '2026-01-01', amount: 1199 }, { date: '2026-06-01', amount: 1199 }, { date: '2027-01-10', amount: 1299 }] }),
      priceNone: S.priceChange({ priceHistory: [{ date: '2026-01-01', amount: 1199 }] }),
      parse: [S.parseAmount('12.50'), S.parseAmount('$1,250.75'), S.parseAmount('12,50'), S.parseAmount('-3'), S.parseAmount('abc'), S.parseAmount('2000000')],
      settings: S.settings(),
    };
  });
  const eq = (name, got, want) => check(F, name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
  eq('monthly(): weekly x52/12, monthly, quarterly /3, yearly /12, rounded to the cent', r.monthly, [4333, 1599, 333, 833, 1000, 2162]);
  eq('yearly(): weekly x52, monthly x12, quarterly x4, yearly x1', r.yearly, [52000, 19188, 4000, 9999]);
  eq('monthly()/yearly(): junk is 0, unknown cycle counts as monthly', r.junk, [0, 0, 0, 500, 0]);
  eq('nextAfter: Jan 31 monthly -> Feb 28 -> Mar 31 -> Apr 30 (anchor day kept)', r.jan31, ['2027-02-28', '2027-03-31', '2027-04-30']);
  eq('nextAfter: Jan 31 2028 monthly -> Feb 29 (leap year)', r.leapMonth, '2028-02-29');
  eq('nextAfter: Feb 29 yearly -> Feb 28 2025, and back to Feb 29 in 2028', r.leapYear, ['2025-02-28', '2028-02-29']);
  eq('nextAfter: a clamped Feb 28 with startDate Jan 31 goes back to Mar 31', r.anchorKept, '2027-03-31');
  eq('dates(): quarterly from Nov 30 clamps Feb and keeps the 30th', r.quarterly, ['2026-11-30', '2027-02-28', '2027-05-30', '2027-08-30', '2027-11-30']);
  eq('nextOnOrAfter: an old weekly nextDate rolls to the right weekday', r.weekly, '2026-12-23');
  eq('nextOnOrAfter includes the day itself, nextAfter does not', r.onOrAfter, ['2026-12-18', '2027-01-18']);
  eq('nextAfter: a future nextDate is returned as is', r.future, '2027-06-15');
  eq('roll(): moves a past nextDate forward and keeps the anchor in startDate', [r.roll.nextDate, r.roll.startDate], ['2026-12-31', '2026-10-31']);
  eq('upcoming(): renewals and trial ends in the window, sorted, trial-end first on a tie, paused/cancelled skipped', r.upcoming,
    [['W', '2026-12-20', 2, 'renewal'], ['T', '2026-12-21', 3, 'trial-end'], ['M', '2026-12-21', 3, 'renewal'], ['W', '2026-12-27', 9, 'renewal']]);
  eq('upcoming({once}) gives one row per sub', r.upcomingOnce, 1);
  eq('totals(): active + trial only, other currencies kept apart', [r.totals.monthly, r.totals.yearly, r.totals.count, r.totals.active, r.totals.trial, r.totals.other],
    [1000 + 1000 + 4333, 12000 + 12000 + 52000, 3, 2, 1, [{ currency: 'EUR', monthly: 700, yearly: 8400, count: 1 }]]);
  eq('vendorKey(): names, domains, emails, URLs, Cyrillic look-alikes and full-width letters fold together', r.vendor,
    ['netflix', 'netflix', 'netflix', 'netflix', 'netflix', 'netflix', 'spotify', 'spotify', 'applemusic', 'bbc', 'disney', 'netflix', '', '']);
  check(F, 'fmt(): Intl currency text', r.fmt[0] === '$15.99' && r.fmt[1] === '$15' && r.fmt[2] === '$15.99' && r.fmt[3] === '$0.00', JSON.stringify(r.fmt));
  eq('per() and cycleLabel()', r.per, ['/wk', '/mo', '/qtr', '/yr', 'Every 3 months']);
  eq('priceChange(): newest change in the history', r.price, { from: 1199, to: 1299, diff: 100, pct: 8.3, date: '2027-01-10' });
  eq('priceChange(): null without a change', r.priceNone, null);
  eq('parseAmount()', r.parse, [{ c: 1250 }, { c: 125075 }, { c: 1250 }, { err: 'Enter an amount like 12.50.' }, { err: 'Enter an amount like 12.50.' }, { err: 'Amount is too large.' }]);
  eq('settings(): defaults', r.settings, { currency: 'USD', remindDays: 3, monthlyBudget: 0 });

  // newSub validation
  const v = await page.evaluate(() => {
    const S = PA.subs;
    const good = S.newSub({ name: '  Netflix  ', vendor: 'https://www.netflix.com', amount: 1799, cycle: 'monthly', nextDate: '2027-01-12', category: 'streaming', cancelUrl: 'https://www.netflix.com/cancelplan',
      sourceThreadIds: ['a1', 'bad id!', 'a1', ...Array.from({ length: 20 }, (_, i) => 't' + i)], priceHistory: [{ date: '2026-12-12', amount: 1799 }, { date: 'x', amount: 5 }, { date: '2026-06-12', amount: 1549 }], notes: 'line1\nline2', usage: 'often', extra: 'dropped' });
    const bad = S.newSub({ name: '', amount: -1, cycle: 'daily', nextDate: '2027-02-30', status: 'trial', cancelUrl: 'javascript:alert(1)', currency: 'dollars', startDate: 'soon' });
    const str = S.newSub({ name: 'A', amount: '12.50', cycle: 'monthly', nextDate: '2027-01-01' });
    const http = S.newSub({ name: 'A', amount: 100, cycle: 'monthly', nextDate: '2027-01-01', cancelUrl: 'http://example.com' });
    const big = S.newSub({ name: 'A', amount: 100000000, cycle: 'monthly', nextDate: '2027-01-01' });
    const trial = S.newSub({ name: 'T', amount: 100, cycle: 'yearly', nextDate: '2027-01-01', status: 'trial', trialEnd: '2026-12-21' });
    const canc = S.newSub({ name: 'C', amount: 100, cycle: 'yearly', nextDate: '2027-01-01', status: 'cancelled' });
    const long = S.newSub({ name: 'x'.repeat(100), amount: 100, cycle: 'weekly', nextDate: '2027-01-01', notes: 'n'.repeat(900), currency: 'eur' });
    return { good, bad, str, http, big, trial, canc, long, today: PA.today() };
  });
  check(F, 'newSub(): a good record is ok with every contract field', v.good.ok && JSON.stringify(Object.keys(v.good.sub).sort()) === JSON.stringify(['amount', 'calendarEventId', 'cancelSource', 'cancelUrl', 'cancelledAt', 'category', 'currency', 'cycle', 'name', 'nextDate', 'notes', 'priceHistory', 'sourceThreadIds', 'startDate', 'status', 'trialEnd', 'usage', 'vendor'].sort()), JSON.stringify(v.good));
  check(F, 'newSub(): trims, normalises vendor and category, caps thread ids at 10, sorts and filters price history', v.good.sub && v.good.sub.name === 'Netflix' && v.good.sub.vendor === 'netflix' && v.good.sub.category === 'Streaming' && v.good.sub.sourceThreadIds.length === 10 && !v.good.sub.sourceThreadIds.includes('bad id!') && v.good.sub.priceHistory.length === 2 && v.good.sub.priceHistory[0].amount === 1549 && v.good.sub.cancelSource === 'user', JSON.stringify(v.good.sub));
  check(F, 'newSub(): every bad field gets its own message', !v.bad.ok && ['name', 'amount', 'cycle', 'nextDate', 'trialEnd', 'cancelUrl', 'currency', 'startDate'].every(k => typeof v.bad.errors[k] === 'string'), JSON.stringify(v.bad.errors));
  check(F, 'newSub(): amount must be a number of cents (a string is refused)', !v.str.ok && !!v.str.errors.amount);
  check(F, 'newSub(): http cancel links are refused', !v.http.ok && !!v.http.errors.cancelUrl);
  check(F, 'newSub(): amount must be under 100000000 cents', !v.big.ok && !!v.big.errors.amount);
  check(F, 'newSub(): a trial with trialEnd is ok', v.trial.ok && v.trial.sub.trialEnd === '2026-12-21');
  check(F, 'newSub(): cancelled gets cancelledAt = today', v.canc.ok && v.canc.sub.cancelledAt === v.today);
  check(F, 'newSub(): name capped at 60, notes at 500, currency upper-cased', v.long.ok && v.long.sub.name.length === 60 && v.long.sub.notes.length === 500 && v.long.sub.currency === 'EUR', JSON.stringify(v.long));

  // text helpers
  const t = await page.evaluate(() => ({
    clean: PA.text.clean('Don&#39;t miss &amp; save \u034f \ufeff \u200c\u00a0 \uff21\uff22 <b>x</b>'),
    redact: PA.text.redact('| APPLE ACCOUNT jordan.example@example.com | | BILLED TO Visa \u2022\u2022\u2022\u2022 4242 Jordan Example 123 Example Street Apt 4 Springfield, IL 62704 USA |\n' +
      '| | iCloud+ with 200 GB (Monthly) Renews Jan 9, 2027 | |\n| $2.99 |\nPayment method: MasterCard ending in 5555\nCall +1 415-555-0134 or (555) 010-4477\n' +
      'Card 4111 1111 1111 1111\n42 Fake Road, Suite 9\nOrder number: SOP.3312-4455-6677-88990..6\nOrder #112-3344556-7788990 total $34.18 on Dec 12, 2026'),
    fold: PA.text.fold('\u0410\u0440\u0440\u04cf\u0435 M\u03c5sic'),
  }));
  check(F, 'text.clean(): entities decoded, padding removed, NFKC applied, markup stays text', t.clean === "Don't miss & save AB <b>x</b>", JSON.stringify(t.clean));
  const red = t.redact;
  check(F, 'text.redact(): no email, name, street, city/ZIP, phone, card number or last-4 left', !/@|Jordan|Example Street|Springfield|62704|4242|5555|415-555|010-4477|4111/.test(red), red);
  check(F, 'text.redact(): keeps what the parser needs (Renews line, prices, order ids, dates)', /Renews Jan 9, 2027/.test(red) && /\$2\.99/.test(red) && /SOP\.3312-4455-6677-88990\.\.6/.test(red) && /112-3344556-7788990/.test(red) && /\$34\.18/.test(red) && /Dec 12, 2026/.test(red), red);
  check(F, 'text.fold(): Cyrillic look-alikes become Latin', t.fold.startsWith('apple'), t.fold);

  // store: put/all/get/del, prefs, coercion of junk, persistence across a reload (local mode)
  await page.evaluate(() => {
    const a = PA.subs.newSub({ name: 'Keep me', amount: 999, cycle: 'monthly', nextDate: '2027-01-05', category: 'Music' }).sub;
    PA.store.put('subs', a);
    const b = PA.store.put('subs', PA.subs.newSub({ name: 'Delete me', amount: 100, cycle: 'yearly', nextDate: '2027-03-01' }).sub);
    PA.store.del('subs', b.id);
    PA.store.setPref('settings', { currency: 'EUR', remindDays: 7, monthlyBudget: 5000 });
    PA.store.setPref('scan', { lastScan: '2026-12-18', dismissed: ['netflix'] });
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#tabs [role=tab]');
  const after = await page.evaluate(() => ({ subs: PA.store.all('subs'), settings: PA.subs.settings(), scan: PA.store.pref('scan'), mode: PA.store.mode, ls: Object.keys(localStorage).sort() }));
  check(F, 'store: a saved sub survives a reload, a deleted one does not', after.subs.length === 1 && after.subs[0].name === 'Keep me' && after.subs[0].amount === 999 && typeof after.subs[0].id === 'string' && after.subs[0].created > 0, JSON.stringify(after.subs));
  check(F, 'store: prefs survive a reload and settings() reads them', after.settings.currency === 'EUR' && after.settings.remindDays === 7 && after.settings.monthlyBudget === 5000 && after.scan.dismissed[0] === 'netflix', JSON.stringify(after));
  check(F, 'store: local mode, data under the subs: prefix only', after.mode === 'local' && after.ls.every(k => k.startsWith('subs:')), after.ls.join(','));
  await page.evaluate(() => localStorage.setItem('subs:subs', JSON.stringify([{ id: 'j1', name: { x: 1 }, amount: '12', sourceThreadIds: 'x', priceHistory: 5, status: 7 }, 5, null, { name: 'no id' }])));
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#tabs [role=tab]');
  const junk = await page.evaluate(() => PA.store.all('subs'));
  check(F, 'store: wrong-typed saved fields are coerced (strings, numbers, arrays) and junk rows skipped', junk.length === 1 && junk[0].name === '' && junk[0].amount === 12 && Array.isArray(junk[0].sourceThreadIds) && Array.isArray(junk[0].priceHistory) && junk[0].status === '7', JSON.stringify(junk));
  for (const tab of TABS) await page.click('#tab-' + tab);

  // cloud mode: writes reach the db and the sync dot says Saved
  const { page: cp } = await ctx.openApp(true);
  await cp.evaluate(() => PA.store.put('subs', PA.subs.newSub({ name: 'Cloud', amount: 500, cycle: 'monthly', nextDate: '2027-01-01' }).sub));
  const cloud = await until(() => cp.evaluate(() => { const m = window.__mockDb.get('data/users/test-user/lists/subs'); return m && [...m.values()].some(d => d.name === 'Cloud') && PA.store.syncState() === 'saved' ? true : null; }), 5000);
  check(F, 'store: cloud mode writes the sub to data/users/<id>/lists/subs and reaches Saved', !!cloud);
}

/* ---------- safety: nothing runs at load; the mock behaves like the real connectors ---------- */
async function safety(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  await sleep(1200);
  for (const t of TABS) { await page.click('#tab-' + t); await sleep(250); }
  const calls = await page.evaluate(() => ({ mcp: window.__mockCalls.length, ai: window.__mockPrompts.length, act: PA.activity.list().length }));
  check(F, 'zero connector calls at load and on a tour of every tab', calls.mcp === 0, JSON.stringify(calls));
  check(F, 'zero Claude calls at load and on a tour of every tab', calls.ai === 0, JSON.stringify(calls));
  check(F, 'the activity log is empty', calls.act === 0, JSON.stringify(calls));
  const scan = await page.evaluate(() => PA.store.all('subs').length + PA.store.all('prefs').filter(p => p.id !== 'activity').length);
  check(F, 'no starter data written on load', scan === 0, String(scan));

  // the mock's Gmail shapes (other squads build on these)
  const g = await page.evaluate(async () => {
    const all = await PA.mcp.call('Gmail', 'search_threads', { query: 'newer_than:400d', pageSize: 10, view: 'THREAD_VIEW_SUMMARY' });
    const p2 = await PA.mcp.call('Gmail', 'search_threads', { query: 'newer_than:400d', pageSize: 10, pageToken: all.nextPageToken });
    const stripe = await PA.mcp.call('Gmail', 'search_threads', { query: 'from:stripe.com', pageSize: 50 });
    const promo = await PA.mcp.call('Gmail', 'search_threads', { query: 'subject:(trial) -category:promotions', pageSize: 50 });
    const none = await PA.mcp.call('Gmail', 'search_threads', { query: 'from:nobody.example.org', pageSize: 50 });
    const apple = await PA.mcp.call('Gmail', 'get_thread', { threadId: 'mock-apple-receipt-1', messageFormat: 'PLAIN_TEXT' });
    let err = null; try { await PA.mcp.call('Gmail', 'get_thread', { threadId: 'nope' }); } catch (e) { err = e.code; }
    const cal = await PA.mcp.call('Google Calendar', 'list_events', { startTime: PA.today() + 'T00:00:00', endTime: PA.addDays(PA.today(), 7) + 'T00:00:00', orderBy: 'startTime', pageSize: 50 });
    const msgs = [...all.threads, ...p2.threads].map(t => t.messages[0]);
    const body = apple.messages[0].plaintextBody;
    return {
      n1: all.threads.length, est1: all.resultCountEstimate, est2: p2.resultCountEstimate, token: all.nextPageToken,
      labels: msgs.every(m => Array.isArray(m.labelIds) && m.labelIds.some(l => l.startsWith('CATEGORY_'))),
      names: msgs.every(m => Array.isArray(m.addressDisplayNames) && m.addressDisplayNames[0].emailAddress === m.sender),
      entity: msgs.some(m => /&#39;|&amp;/.test(m.snippet || '')), padding: msgs.some(m => /\u034f/.test(m.snippet || '')),
      missing: [...all.threads, ...p2.threads, ...(await PA.mcp.call('Gmail', 'search_threads', { query: 'newer_than:400d', pageSize: 50 })).threads].some(t => !('snippet' in t.messages[0])),
      stripe: stripe.threads.map(t => t.messages[0].sender).every(s => /\+acct_\w+@stripe\.com$/.test(s)),
      promoGone: !promo.threads?.some(t => t.id === 'mock-sub-trial-1'),
      none, err,
      appleTwice: (body.match(/Renews/g) || []).length === 4 && /In-App Purchase/.test(body) && /BILLED TO/.test(body),
      calTz: cal.timeZone && cal.events.every(e => e.start.date || e.start.timeZone),
      calls: window.__mockCalls.every(c => typeof c.t === 'number'),
    };
  });
  check(F, 'mock search: paginates with an opaque numeric nextPageToken', g.n1 === 10 && /^\d+$/.test(g.token), JSON.stringify(g));
  check(F, 'mock search: resultCountEstimate is inconsistent across pages (never trust it)', g.est1 === '201' && g.est2 !== g.est1, g.est1 + ' / ' + g.est2);
  check(F, 'mock search: every message has CATEGORY_* labels and addressDisplayNames', g.labels && g.names);
  check(F, 'mock search: snippets carry entities, invisible padding, and one snippet field is missing', g.entity && g.padding && g.missing, JSON.stringify(g));
  check(F, 'mock search: from:stripe.com returns +acct_ senders only', g.stripe);
  check(F, 'mock search: -category:promotions drops the promotions trial mail', g.promoGone);
  check(F, 'mock search: no results is {}', JSON.stringify(g.none) === '{}', JSON.stringify(g.none));
  check(F, 'mock get_thread: App Store body is doubled, mixes Renews and In-App Purchase lines, has a BILLED TO cell', g.appleTwice);
  check(F, 'mock get_thread: unknown id is a tool_error', g.err === 'tool_error', g.err);
  check(F, 'mock calendar: timeZone on the result and on timed events', !!g.calTz);
  check(F, 'mock: __mockCalls entries carry t', g.calls);

  // default Claude extraction: one invalid item that newSub must refuse
  const x = await page.evaluate(async () => {
    const out = await PA.ai.json('Return {"subscriptions": [...]} ' + PA.ai.DATA_NOTE);
    const res = out.subscriptions.map(s => PA.subs.newSub({ ...s, amount: Math.round(s.amount * 100) }));
    return { n: out.subscriptions.length, ok: res.filter(r => r.ok).length, bad: res.filter(r => !r.ok).map(r => Object.keys(r.errors).sort()) };
  });
  check(F, 'mock Claude: extraction has 9 items, exactly 1 invalid (amount, currency, cycle, nextDate, status)', x.n === 9 && x.ok === 8 && x.bad.length === 1 && ['amount', 'currency', 'cycle', 'nextDate', 'status'].every(k => x.bad[0].includes(k)), JSON.stringify(x));
  const act = await page.evaluate(() => PA.activity.list().map(e => e.server + '/' + e.tool));
  check(F, 'every connector and Claude call is in the activity log', act.length >= 9, act.join(', '));
  check(F, 'no write tool was called', !act.some(a => /create_|send|delete|update|trash/.test(a)), act.join(', '));

  // failure hooks
  const f = await page.evaluate(async () => {
    window.__mockFailPlan = [{ server: 'Gmail', tool: 'search_threads', code: 'rate_limited', times: 1 }];
    let a = null; try { await PA.mcp.call('Gmail', 'search_threads', { query: 'x' }); } catch (e) { a = PA.mcp.errText(e, 'Gmail'); }
    window.__mockAiFail = 'rate_limited';
    let b = null; try { await PA.ai.json('x'); } catch (e) { b = PA.ai.errText(e); }
    window.__mockAiFail = undefined;
    window.__mockJsonNext = { subscriptions: 'nope' };
    const c = await PA.ai.json('x');
    return { a, b, c };
  });
  check(F, 'failure hooks: __mockFailPlan, __mockAiFail and __mockJsonNext work with the core error texts', /Gmail is busy/.test(f.a) && /Claude is busy/.test(f.b) && f.c.subscriptions === 'nope', JSON.stringify(f));
}

const ALL = { core, safety };

async function main() {
  const srv = await startServer();
  const base = `http://127.0.0.1:${srv.address().port}`;
  console.log(`Serving ${ROOT} at ${base} (phone ${VP.width}x${VP.height})`);
  const browser = await chromium.launch();
  try {
    const only = (process.env.FLOWS || '').split(',').filter(Boolean);
    for (const [name, fn] of Object.entries(ALL)) if (!only.length || only.includes(name)) await runFlow(browser, base, name, fn);
  } finally {
    await browser.close().catch(() => {});
    srv.close();
  }
  console.log(`\nSummary: ${total - failed} passed, ${failed} failed, ${total} checks`);
  process.exitCode = failed ? 1 : 0;
}

main().catch(err => { console.log(`FAIL  harness error: ${err && err.message}`); process.exitCode = 1; });
