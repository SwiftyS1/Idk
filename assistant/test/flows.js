/* End-to-end user flows for the personal-assistant app, phone 390x844 only.
   Run: node /home/user/Idk/assistant/test/flows.js
   Six kinds of user: busy (Tasks), email (Inbox), planner (Calendar + Today), budgeter (Money),
   failure (connector and Claude errors), keyboard-only (Tasks). Connectors and Claude come from
   test/mock-claude.js (injected with addInitScript). Failure screenshots go to test/shots/flows-*.png.
   Exit code 1 on any FAIL. Harness mistakes and app bugs both print as FAIL: read the detail. */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const MOCK = path.join(__dirname, 'mock-claude.js');
const VP = { width: 390, height: 844 };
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

const sleep = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(2, '0');
const ds = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ds(d); };
const dow = s => parse(s).getDay();
const isWeekend = s => [0, 6].includes(dow(s));
const weekdayOnOrAfter = s => { let d = s; while (isWeekend(d)) d = addDays(d, 1); return d; };
const TODAY = ds(new Date());

let total = 0, failed = 0;
const failedFlows = new Set();

function check(flow, name, cond, detail = '') {
  total++;
  if (!cond) { failed++; failedFlows.add(flow); }
  const extra = !cond && detail ? '  -- ' + String(detail).slice(0, 400) : '';
  console.log(`${cond ? 'PASS' : 'FAIL'}  [${flow}] ${name}${extra}`);
  return !!cond;
}

// Runs one step; an exception becomes a FAIL line for that step instead of ending the flow.
async function step(flow, name, fn) {
  try { return await fn(); }
  catch (e) { check(flow, name, false, 'exception: ' + String((e && e.message) || e).split('\n')[0]); return undefined; }
}

// Polls fn until it returns a truthy value or the time runs out.
async function until(fn, ms = 5000) {
  const t0 = Date.now();
  let v;
  do {
    v = await fn().catch(() => undefined);
    if (v) return v;
    await sleep(120);
  } while (Date.now() - t0 < ms);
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
    const url = m.location().url || '';
    const text = m.text();
    if (FONT_RE.test(url) || FONT_RE.test(text) || FAVICON_RE.test(url)) return;
    if (/status of 404/.test(text)) return; // reported by the response listener
    sink.consoleErrors.push(text + (url ? ` @ ${url}` : ''));
  });
  page.on('response', r => {
    if (r.status() === 404 && !FAVICON_RE.test(r.url())) sink.notFound.push(r.url());
  });
}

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

const calls = page => page.evaluate(() => (window.__mockCalls || []).map(c => c.tool));
const store = (page, name) => page.evaluate(n => PA.store.all(n), name);
const focusIs = (page, spec) => page.evaluate(s => {
  const e = document.activeElement;
  return !!e && (!s.tag || e.tagName === s.tag) && (!s.aria || e.getAttribute('aria-label') === s.aria) && (!s.text || e.textContent === s.text);
}, spec);

// Runs one flow with its own browser contexts, then checks errors and saves a screenshot on failure.
async function runFlow(browser, base, F, body) {
  const apps = [];
  let page = null;
  console.log(`\n== flow: ${F}`);
  const openApp = async (mock = true, extra = {}) => {
    const a = await open(browser, base, mock, extra);
    apps.push(a);
    page = a.page;
    return a;
  };
  try {
    await body({ F, openApp });
  } catch (e) {
    check(F, 'flow ran to the end', false, e.message.split('\n')[0]);
  } finally {
    apps.forEach((a, i) => {
      const tag = apps.length > 1 ? ` (context ${i + 1})` : '';
      check(F, 'zero page errors' + tag, a.sink.pageErrors.length === 0, a.sink.pageErrors.slice(0, 3).join(' | '));
      check(F, 'zero console errors' + tag, a.sink.consoleErrors.length === 0, a.sink.consoleErrors.slice(0, 3).join(' | '));
      check(F, 'no 404 for app files' + tag, a.sink.notFound.length === 0, a.sink.notFound.slice(0, 3).join(' | '));
    });
    if (failedFlows.has(F) && page) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(SHOTS, `flows-${F}.png`), fullPage: true }).catch(() => {});
    }
    for (const a of apps) await a.context.close().catch(() => {});
  }
}

/* ---------- 1. Busy person (Tasks) ---------- */
async function busy(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const view = page.locator('#view-tasks');
  const rows = () => view.locator('li[data-k$=":li"]');
  const rowFor = title => rows().filter({ has: page.getByRole('button', { name: title, exact: true }) });
  const tasks = () => store(page, 'tasks');
  const byTitle = async t => (await tasks()).find(x => x.title === t);

  await step(F, 'open Tasks tab', () => page.locator('#tab-tasks').click());
  const input = view.getByLabel('New task');
  await step(F, 'quick-add four lines', async () => {
    for (const line of ['call mom tomorrow at 5pm', 'rent friday !', 'gym every weekday #health', 'read']) {
      await input.fill(line);
      await input.press('Enter');
    }
  });
  await until(async () => (await rows().count()) === 4, 4000);
  check(F, 'exactly 4 task rows', (await rows().count()) === 4, `rows=${await rows().count()}`);

  const titles = await rows().evaluateAll(els => els.map(li => (li.querySelector('button.ghost') || {}).textContent || ''));
  check(F, 'tokens stripped from titles', JSON.stringify([...titles].sort()) === JSON.stringify(['call mom', 'gym', 'read', 'rent']),
    JSON.stringify(titles));

  // Expected due dates computed from today, so the check works on any day.
  const callMomDue = addDays(TODAY, 1);
  const rentDue = addDays(TODAY, (5 - dow(TODAY) + 7) % 7 || 7);
  const gymDue = weekdayOnOrAfter(TODAY);
  const groupOf = due => !due ? 'No date' : due === TODAY ? 'Today' : due === addDays(TODAY, 1) ? 'Tomorrow'
    : due <= addDays(TODAY, 7) ? 'This week' : 'Later';
  const want = {};
  for (const d of [callMomDue, rentDue, gymDue, ''].map(groupOf)) want[d] = (want[d] || 0) + 1;
  const order = ['Overdue', 'Today', 'Tomorrow', 'This week', 'Later', 'No date'];
  const wantHeads = order.filter(g => want[g]).map(g => `${g} (${want[g]})`);
  const gotHeads = (await view.locator('h3').allTextContents()).filter(t => /\(\d+\)$/.test(t.trim())).map(t => t.trim());
  check(F, 'group headings match due dates', JSON.stringify(gotHeads) === JSON.stringify(wantHeads),
    `want ${JSON.stringify(wantHeads)} got ${JSON.stringify(gotHeads)}`);

  const rent = await byTitle('rent'), gym = await byTitle('gym'), mom = await byTitle('call mom'), read = await byTitle('read');
  check(F, 'rent is high priority (row shows High)', rent && rent.priority === 'high' && (await rowFor('rent').textContent()).includes('High'),
    JSON.stringify(rent));
  check(F, 'rent due next Friday', rent && rent.due === rentDue, `want ${rentDue} got ${rent && rent.due}`);
  check(F, 'call mom due tomorrow at 17:00', mom && mom.due === callMomDue && mom.time === '17:00', JSON.stringify(mom));
  check(F, 'gym repeats weekdays, tag health', gym && gym.repeat === 'weekdays' && gym.tag === 'health', JSON.stringify(gym));
  check(F, 'read has no date', read && !read.due, JSON.stringify(read));

  await step(F, 'complete read', () => view.getByRole('checkbox', { name: 'Complete: read' }).click());
  await until(async () => (await byTitle('read')).done === true, 3000);
  check(F, 'read marked done', (await byTitle('read')).done === true);
  await step(F, 'Undo restores read', () => view.getByRole('button', { name: 'Undo', exact: true }).click());
  await until(async () => (await byTitle('read')).done !== true, 3000);
  check(F, 'Undo reopens read', (await byTitle('read')).done !== true);
  check(F, 'read row open again', (await view.getByRole('checkbox', { name: 'Complete: read' }).count()) === 1);

  // Repeating task: completing it keeps it open with the next weekday as due date.
  let expectedNext = gymDue;
  do { expectedNext = addDays(expectedNext, 1); while (isWeekend(expectedNext)) expectedNext = addDays(expectedNext, 1); } while (expectedNext <= TODAY);
  await step(F, 'complete gym (repeating)', () => view.getByRole('checkbox', { name: 'Complete: gym' }).click());
  await until(async () => (await byTitle('gym')).due === expectedNext, 3000);
  const gym2 = await byTitle('gym');
  check(F, 'repeating task stays open', gym2 && !gym2.done, JSON.stringify(gym2));
  check(F, 'repeating task due moved to later weekday', gym2 && gym2.due === expectedNext, `want ${expectedNext} got ${gym2 && gym2.due}`);
  check(F, 'repeating task still shown as open row', (await view.getByRole('checkbox', { name: 'Complete: gym' }).count()) === 1);

  await step(F, 'edit gym title via modal', async () => {
    await page.getByRole('button', { name: 'gym', exact: true }).click();
    const dlg = page.locator('#modal-body');
    await dlg.getByLabel('Title', { exact: true }).fill('Gym session');
    await dlg.getByRole('button', { name: 'Save', exact: true }).click();
  });
  await until(async () => (await byTitle('Gym session')) !== undefined, 3000);
  check(F, 'edited title saved', !!(await byTitle('Gym session')));
  check(F, 'edit modal closed', await page.locator('#modal').isHidden());

  await step(F, 'delete rent with confirm', async () => {
    await page.getByRole('button', { name: 'rent', exact: true }).click();
    const dlg = page.locator('#modal-body');
    await dlg.getByRole('button', { name: 'Delete', exact: true }).click();
    await until(async () => (await dlg.textContent()).includes('Delete "rent"?'), 3000);
    check(F, 'confirm text names the task', (await dlg.textContent()).includes('Delete "rent"?'));
    await dlg.getByRole('button', { name: 'Delete', exact: true }).click();
  });
  await until(async () => !(await byTitle('rent')), 3000);
  check(F, 'rent deleted after confirm', !(await byTitle('rent')));
  check(F, 'rent row gone', (await rowFor('rent').count()) === 0);

  // Persistence: the local mirror (pa:tasks) survives a reload when there is no cloud store.
  await step(F, 'persistence across reload (local mode)', async () => {
    const { page: p2 } = await ctx.openApp(false);
    await p2.locator('#tab-tasks').click();
    await p2.getByLabel('New task').fill('persist me tomorrow');
    await p2.getByLabel('New task').press('Enter');
    await until(async () => (await store(p2, 'tasks')).some(t => t.title === 'persist me'), 3000);
    await p2.reload();
    await p2.waitForSelector('#tabs [role=tab]');
    await p2.locator('#tab-tasks').click();
    const kept = await until(async () => (await p2.locator('#view-tasks').textContent()).includes('persist me'), 4000);
    check(F, 'task persists after reload (localStorage mirror, no cloud)', !!kept);
  });
}

/* ---------- 2. Email user (Inbox) ---------- */
async function email(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const dlg = page.locator('#modal-body');
  const firstNeeds = page.locator('#view-inbox button[aria-label^="Open: Planning notes to review by Friday"]');

  await step(F, 'open Inbox tab', () => page.locator('#tab-inbox').click());
  const loaded = await until(async () => (await firstNeeds.count()) > 0, 8000);
  check(F, 'Inbox loads threads from Gmail', !!loaded);
  const firstHead = await page.locator('#view-inbox h3').first().textContent().catch(() => '');
  check(F, 'first section is Needs you', /^Needs you/.test(firstHead.trim()), `first h3=${JSON.stringify(firstHead)}`);

  await step(F, 'open first Needs-you thread', () => firstNeeds.click());
  await until(async () => (await dlg.textContent()).includes('Planning notes'), 4000);

  await step(F, 'Summarize', () => dlg.getByRole('button', { name: 'Summarize', exact: true }).click());
  const sum = await until(async () => {
    const t = await dlg.locator('.ai').textContent();
    return t && t.trim() && t.trim() !== 'Reading…' ? t : null;
  }, 5000);
  check(F, 'summary appears in the .ai box', !!sum, `text=${JSON.stringify(sum)}`);

  await step(F, 'Draft reply', () => dlg.getByRole('button', { name: 'Draft reply', exact: true }).click());
  await step(F, 'Write draft', () => dlg.getByRole('button', { name: 'Write draft', exact: true }).click());
  const draft = await until(async () => {
    const v = await dlg.locator('#inbox-draft').inputValue().catch(() => '');
    return v || null;
  }, 5000);
  check(F, 'draft appears in an editable textarea', !!draft && draft.includes('Mock answer'), `draft=${JSON.stringify(draft)}`);

  await step(F, 'Save as Gmail draft opens confirm', () => dlg.getByRole('button', { name: 'Save as Gmail draft', exact: true }).click());
  const confirmed = await until(async () => (await dlg.textContent()).includes('NOT be sent') ? true : null, 4000);
  check(F, 'confirm dialog says it will not be sent', !!confirmed);
  await step(F, 'confirm Save draft', () => dlg.getByRole('button', { name: 'Save draft', exact: true }).click());
  await until(async () => (await calls(page)).includes('create_draft'), 4000);
  const c = await calls(page);
  check(F, 'exactly one create_draft call', c.filter(t => t === 'create_draft').length === 1, c.join(', '));
  check(F, 'zero send_message / reply / forward calls', c.filter(t => /^(send_message|reply|forward)$/.test(t)).length === 0, c.join(', '));
  const saved = await until(async () => (await dlg.textContent()).includes('Saved in Gmail drafts'), 4000);
  check(F, 'saved message says not sent', !!saved);

  await step(F, 'Make task from the email', () => dlg.getByRole('button', { name: 'Make task', exact: true }).click());
  await step(F, 'close reader', () => dlg.getByRole('button', { name: 'Close', exact: true }).click());
  await step(F, 'open Tasks tab', () => page.locator('#tab-tasks').click());
  const made = await until(async () => (await page.locator('#view-tasks').getByRole('button',
    { name: 'Reply: Planning notes to review by Friday', exact: true }).count()) > 0, 4000);
  check(F, 'Tasks shows "Reply: ..." row', !!made);
}

/* ---------- 3. Planner (Calendar + Today) ---------- */
async function planner(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const view = page.locator('#view-calendar');
  const dlg = page.locator('#modal-body');

  await step(F, 'open Calendar tab', () => page.locator('#tab-calendar').click());
  const loaded = await until(async () => (await view.textContent()).includes('Team standup'), 8000);
  check(F, 'calendar loads events', !!loaded);
  const txt = await view.textContent();
  check(F, 'Today heading shown', (await view.getByRole('heading', { name: /^Today/ }).count()) > 0);
  check(F, 'Tomorrow heading shown', (await view.getByRole('heading', { name: /^Tomorrow/ }).count()) > 0);
  check(F, 'all-day event rendered (sanity)', txt.includes('Offsite'));
  check(F, 'cancelled event absent', !txt.includes('Sam Ortiz'));
  const bold = await view.locator('strong', { hasText: 'Dentist' }).textContent().catch(() => '');
  check(F, '<b> in event title shown as literal text', bold === 'Dentist <b>bold</b> check-up', JSON.stringify(bold));
  check(F, 'no <b> element created from event data', (await page.locator('#views b').count()) === 0);
  const jsLinks = await page.evaluate(() => [...document.querySelectorAll('a')]
    .filter(a => /^\s*javascript:/i.test(a.getAttribute('href') || '')).length);
  check(F, 'javascript: link not rendered as href', jsLinks === 0, `count=${jsLinks}`);

  await step(F, 'switch to Day view', () => view.getByRole('button', { name: 'Day', exact: true }).click());
  check(F, 'Day view shows a timeline', (await view.locator('div[style*="position: relative"]').count()) > 0);

  await step(F, 'open Add event', () => view.getByRole('button', { name: 'Add event', exact: true }).click());
  await step(F, 'fill end-before-start', async () => {
    await dlg.getByLabel('Title', { exact: true }).fill('Bad range');
    await dlg.getByLabel('Date', { exact: true }).fill(TODAY);
    await dlg.getByLabel('Start', { exact: true }).fill('15:00');
    await dlg.getByLabel('End', { exact: true }).fill('14:00');
    await dlg.getByRole('button', { name: 'Add event', exact: true }).click();
  });
  const inline = await until(async () => {
    const t = await dlg.locator('.err').textContent().catch(() => '');
    return t || null;
  }, 3000);
  check(F, 'end before start gives an inline message', !!inline && /after the start/.test(inline), `msg=${JSON.stringify(inline)}`);
  check(F, 'no create_event after invalid range', (await calls(page)).filter(t => t === 'create_event').length === 0);

  await step(F, 'fill valid event', async () => {
    await dlg.getByLabel('Start', { exact: true }).fill('10:00');
    await dlg.getByLabel('End', { exact: true }).fill('11:00');
    await dlg.getByRole('button', { name: 'Add event', exact: true }).click();
  });
  const askedConfirm = await until(async () => (await dlg.textContent()).includes('Planning sync') ||
    (await dlg.textContent()).includes('Bad range') ? true : null, 3000);
  check(F, 'confirm step appears for valid event', !!askedConfirm);
  await step(F, 'confirm add', () => dlg.getByRole('button', { name: 'Add event', exact: true }).click());
  await until(async () => (await calls(page)).includes('create_event'), 4000);
  const cc = await calls(page);
  check(F, 'create_event called exactly once', cc.filter(t => t === 'create_event').length === 1, cc.join(', '));

  await step(F, 'open Today tab', () => page.locator('#tab-today').click());
  const todayView = page.locator('#view-today');
  await step(F, 'Plan my day', () => todayView.getByRole('button', { name: 'Plan my day', exact: true }).click());
  const planned = await until(async () => (await todayView.textContent()).includes('Mock plan for today.'), 6000);
  check(F, 'plan summary renders', !!planned);
  const pt = await todayView.textContent();
  check(F, 'plan blocks render', pt.includes('Deep work') && pt.includes('Lunch'));
  check(F, 'plan top 3 render', pt.includes('First thing') && pt.includes('Third thing'));

  await step(F, 'Add top 3 as tasks (first)', () => todayView.getByRole('button', { name: 'Add top 3 as tasks', exact: true }).click());
  await until(async () => (await page.locator('#toast').textContent()).includes('Added 3'), 3000);
  await step(F, 'Add top 3 as tasks (second)', () => todayView.getByRole('button', { name: 'Add top 3 as tasks', exact: true }).click());
  await until(async () => (await page.locator('#toast').textContent()).includes('already'), 3000);
  const firsts = (await store(page, 'tasks')).filter(t => t.title === 'First thing').length;
  check(F, 'Add top 3 twice creates no duplicates', firsts === 1, `count=${firsts}`);
}

/* ---------- 4. Budgeter (Money) ---------- */
async function budgeter(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const view = page.locator('#view-money');
  const dlg = page.locator('#modal-body');
  const hero = () => view.locator('.card').filter({ hasText: 'Left to spend this month' }).first().textContent();

  await step(F, 'open Money tab', () => page.locator('#tab-money').click());
  await step(F, 'set budgets', async () => {
    await view.getByRole('button', { name: 'Edit budgets', exact: true }).click();
    await dlg.getByLabel('Groceries', { exact: true }).fill('300');
    await dlg.getByLabel('Eating out', { exact: true }).fill('100');
    await dlg.getByRole('button', { name: 'Save budgets', exact: true }).click();
  });
  await until(async () => (await hero()).includes('400.00'), 3000);

  const addEntry = async (amount, category, kind = 'expense') => {
    await view.getByRole('button', { name: kind === 'income' ? 'Income' : 'Expense', exact: true }).click();
    await view.getByLabel('Amount', { exact: true }).fill(amount);
    await view.getByLabel('Category', { exact: true }).selectOption(category);
    await view.getByRole('button', { name: 'Add', exact: true }).click();
  };
  await step(F, 'add expense 45.10 Groceries', () => addEntry('45.10', 'Groceries'));
  await step(F, 'add expense 120 Eating out', () => addEntry('120', 'Eating out'));
  await step(F, 'add expense 0.10 Other', () => addEntry('0.10', 'Other'));
  await step(F, 'add expense 0.20 Other', () => addEntry('0.20', 'Other'));
  await step(F, 'add income 2000 Paycheck', () => addEntry('2000', 'Paycheck', 'income'));

  await until(async () => /234\.90/.test(await hero()), 4000);
  const h1 = await hero();
  check(F, 'Left to spend = 400 - 165.10 = $234.90', /\$234\.90/.test(h1), h1);
  check(F, 'Spent $165.10 of $400.00 shown', /Spent \$165\.10 of \$400\.00/.test(h1), h1);
  const over = view.locator('li').filter({ hasText: 'over by $20.00' });
  check(F, 'Eating out shows over budget', (await over.count()) === 1 && (await over.first().textContent()).includes('Eating out'));
  const vt = await view.textContent();
  check(F, 'net = 2000 - 165.40 = $1,834.60', /Net\s*\$1,834\.60/.test(vt), 'net text not found');

  await step(F, 'add bill Phone 40 on day 31', async () => {
    await view.getByRole('button', { name: 'Add bill', exact: true }).click();
    await dlg.getByLabel('Name', { exact: true }).fill('Phone');
    await dlg.getByLabel('Amount', { exact: true }).fill('40');
    await dlg.getByLabel('Due day', { exact: true }).fill('31');
    await dlg.getByRole('button', { name: 'Save', exact: true }).click();
  });
  const phoneRow = view.locator('li').filter({ hasText: 'Phone' }).filter({ hasText: 'Due the 31st' });
  const phoneOk = await until(async () => (await phoneRow.count()) === 1, 4000);
  check(F, 'bill row shows due the 31st', !!phoneOk);
  check(F, 'bill not paid before Mark paid', !!phoneOk && !(await phoneRow.first().textContent()).includes('Paid'));
  await step(F, 'Mark paid', () => view.getByRole('button', { name: 'Mark Phone paid', exact: true }).click());
  await until(async () => (await phoneRow.first().textContent()).includes('Paid'), 3000);
  check(F, 'bill shows Paid after Mark paid', (await phoneRow.first().textContent()).includes('Paid'));
  const after = await until(async () => /1,794\.60/.test(await view.textContent()) ? true : null, 3000);
  check(F, 'net drops by the $40 bill (1,794.60)', !!after);
  check(F, 'left to spend unchanged by unbudgeted bill', /\$234\.90/.test(await hero()));

  await step(F, 'invalid amount -5 rejected', async () => {
    const before = (await store(page, 'money')).length;
    await view.getByLabel('Amount', { exact: true }).fill('-5');
    await view.getByRole('button', { name: 'Add', exact: true }).click();
    const err = await until(async () => {
      const t = await view.locator('[role=alert]').first().textContent().catch(() => '');
      return t && /Enter an amount/.test(t) ? t : null;
    }, 3000);
    check(F, 'inline error for amount -5', !!err, `alert=${JSON.stringify(err)}`);
    check(F, 'no entry added for -5', (await store(page, 'money')).length === before);
  });
}

/* ---------- 5. Failure user ---------- */
async function failure(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  // Fail from the first load: the daily brief reads the calendar as soon as the app opens.
  await page.addInitScript(() => { window.__mockFail = 'needs_reauth'; });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#tabs [role=tab]', { timeout: 10000 });

  await step(F, 'open Inbox while Gmail needs reauth', () => page.locator('#tab-inbox').click());
  const inboxErr = page.locator('#view-inbox .err');
  const e1 = await until(async () => (await inboxErr.count()) > 0, 5000);
  check(F, 'Inbox shows an .err box', !!e1);
  check(F, 'Inbox error says reconnect', (await inboxErr.first().textContent()).includes('reconnecting'));
  check(F, 'Inbox error has Try again', (await inboxErr.getByRole('button', { name: 'Try again', exact: true }).count()) === 1);

  await step(F, 'open Calendar while Calendar needs reauth', () => page.locator('#tab-calendar').click());
  const calErr = page.locator('#view-calendar .err');
  const e2 = await until(async () => (await calErr.count()) > 0, 5000);
  check(F, 'Calendar shows an .err box', !!e2);
  check(F, 'Calendar error has Try again', (await calErr.getByRole('button', { name: 'Try again', exact: true }).count()) === 1);

  await page.evaluate(() => { window.__mockFail = null; });
  await step(F, 'Calendar Try again recovers', () => calErr.getByRole('button', { name: 'Try again', exact: true }).click());
  const cal = await until(async () => (await page.locator('#view-calendar').textContent()).includes('Team standup'), 6000);
  check(F, 'Calendar recovers after Try again', !!cal);

  await step(F, 'back to Inbox tab', () => page.locator('#tab-inbox').click());
  await step(F, 'Inbox Try again recovers', () => inboxErr.getByRole('button', { name: 'Try again', exact: true }).click());
  await step(F, 'open first Needs-you thread', () => page.locator('#view-inbox button[aria-label^="Open: Planning notes"]').click());
  const dlg = page.locator('#modal-body');
  await until(async () => (await dlg.textContent()).includes('Planning notes'), 5000);

  await page.evaluate(() => { window.__mockAiFail = 'rate_limited'; });
  await step(F, 'Summarize under rate limit', () => dlg.getByRole('button', { name: 'Summarize', exact: true }).click());
  const busyMsg = await until(async () => {
    const t = await dlg.locator('.ai').textContent();
    return /busy/i.test(t || '') ? t : null;
  }, 4000);
  check(F, 'Summarize shows friendly rate-limit message', !!busyMsg, `ai=${JSON.stringify(busyMsg)}`);
  await step(F, 'close reader', () => dlg.getByRole('button', { name: 'Close', exact: true }).click());

  await step(F, 'Plan my day under rate limit', async () => {
    await page.locator('#tab-today').click();
    await page.locator('#view-today').getByRole('button', { name: 'Plan my day', exact: true }).click();
  });
  const planMsg = await until(async () => /busy/i.test(await page.locator('#view-today').textContent()) ? true : null, 4000);
  check(F, 'Plan my day shows friendly rate-limit message', !!planMsg);
  await page.evaluate(() => { window.__mockAiFail = null; });
}

/* ---------- 6. Keyboard-only (Tasks) ---------- */
async function keyboard(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const tabTo = async spec => {
    for (let i = 0; i < 40; i++) {
      if (await focusIs(page, spec)) return true;
      await page.keyboard.press('Tab');
    }
    return false;
  };

  await step(F, 'open Tasks tab', () => page.locator('#tab-tasks').click());
  const reached = await step(F, 'Tab reaches quick-add', () => tabTo({ aria: 'New task' }));
  check(F, 'Tab reaches the Tasks quick-add input', reached === true);
  await step(F, 'type and press Enter', async () => {
    await page.keyboard.type('buy milk tomorrow');
    await page.keyboard.press('Enter');
  });
  const added = await until(async () => (await store(page, 'tasks')).some(t => t.title === 'buy milk'), 4000);
  check(F, 'keyboard quick-add creates the task', !!added);

  const opener = await step(F, 'Tab to the task title', () => tabTo({ tag: 'BUTTON', text: 'buy milk' }));
  check(F, 'Tab reaches the task title button', opener === true);
  await step(F, 'Enter opens the edit modal', () => page.keyboard.press('Enter'));
  const open = await until(async () => page.locator('#modal').isVisible(), 3000);
  check(F, 'Enter opens the modal', !!open);
  await step(F, 'Escape closes the modal', () => page.keyboard.press('Escape'));
  const closed = await until(async () => page.locator('#modal').isHidden(), 3000);
  check(F, 'Escape closes the modal', !!closed);
  const back = await until(async () => focusIs(page, { tag: 'BUTTON', text: 'buy milk' }), 2000);
  const active = await page.evaluate(() => document.activeElement && document.activeElement.outerHTML.slice(0, 140));
  check(F, 'focus returns to the opener (task title button)', !!back, `active=${active}`);
}

/* ---------- 7. Release 2: Tasks quick-add chips, estimate, dictation ---------- */
async function r2Tasks(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const view = page.locator('#view-tasks');
  const input = view.getByLabel('New task');
  const chips = () => view.locator('#tasks-chip button.chip').allTextContents();
  const tasks = () => store(page, 'tasks');

  await step(F, 'open Tasks tab', () => page.locator('#tab-tasks').click());
  await step(F, 'type quick-add with date, estimate and tag', () => input.fill('call mom tomorrow ~30m #home'));
  const shown = await until(async () => {
    const c = await chips();
    return c.some(x => x.includes('#home')) && c.some(x => x.includes('~30m')) && c.some(x => x.startsWith('Due')) ? c : null;
  }, 3000);
  check(F, 'quick-add shows Due, ~30m and #home chips', !!shown, `chips=${JSON.stringify(await chips())}`);

  await step(F, 'Enter saves the task', () => input.press('Enter'));
  const saved = await until(async () => (await tasks()).find(t => t.title === 'call mom'), 4000);
  check(F, 'task saved with title "call mom"', !!saved, JSON.stringify(await tasks()));
  check(F, 'saved task has estimate 30 minutes', !!saved && saved.estimate === 30, JSON.stringify(saved));
  check(F, 'saved task has tag home and due tomorrow', !!saved && saved.tag === 'home' && saved.due === addDays(TODAY, 1), JSON.stringify(saved));
  const rowText = await until(async () => {
    const t = await view.locator('li').filter({ hasText: 'call mom' }).first().textContent().catch(() => '');
    return t && t.includes('~30m') ? t : null;
  }, 3000);
  check(F, 'task row shows the ~30m estimate', !!rowText);

  // Dictation: the mock emits a partial, then the final "buy milk tomorrow" about 50 ms later.
  const mic = view.getByRole('button', { name: 'Start dictation', exact: true });
  const micVisible = await until(() => mic.isVisible().catch(() => false), 4000);
  check(F, 'dictation mic button visible with mock', !!micVisible);
  await step(F, 'type a prefix, then click the mic', async () => {
    await input.fill('errand');
    await mic.click();
  });
  const appended = await until(async () => (await input.inputValue()) === 'errand buy milk tomorrow' ? true : null, 3000);
  check(F, 'mic appends the final dictated text to quick-add', !!appended, `value=${JSON.stringify(await input.inputValue())}`);
  const idle = await until(async () => (await mic.getAttribute('aria-pressed')) === 'false', 3000);
  check(F, 'mic returns to idle after the final result', !!idle, `aria-pressed=${await mic.getAttribute('aria-pressed')}`);
}

/* ---------- 8. Release 2: Today morning brief and evening shutdown ---------- */
async function r2Today(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const todayView = page.locator('#view-today');
  const tasks = () => store(page, 'tasks');

  const autoBrief = await until(async () => /Mock answer from Claude/.test((await todayView.locator('.ai').first().textContent().catch(() => '')) || ''), 6000);
  check(F, 'morning brief appears on open without a click', !!autoBrief);
  const briefCalls = await page.evaluate(() => (window.__mockPrompts || []).filter(p => /morning brief/i.test(JSON.stringify(p))).length);
  await page.locator('#tab-tasks').click(); await page.locator('#tab-today').click(); await page.waitForTimeout(500);
  const briefCalls2 = await page.evaluate(() => (window.__mockPrompts || []).filter(p => /morning brief/i.test(JSON.stringify(p))).length);
  check(F, 'brief is asked for once, not again on returning to Today', briefCalls === 1 && briefCalls2 === 1, `${briefCalls} then ${briefCalls2}`);

  await step(F, 'open Tasks tab', () => page.locator('#tab-tasks').click());
  await step(F, 'add a task due today', async () => {
    await page.locator('#view-tasks').getByLabel('New task').fill('water plants today');
    await page.locator('#view-tasks').getByLabel('New task').press('Enter');
  });
  await until(async () => (await tasks()).some(t => t.title === 'water plants'), 4000);
  check(F, 'task "water plants" due today saved', (await tasks()).find(t => t.title === 'water plants')?.due === TODAY,
    JSON.stringify(await tasks()));

  await step(F, 'open Today tab', () => page.locator('#tab-today').click());
  // the Morning brief pill hides while the brief card is showing; the card's own Redo brief does the same job
  await step(F, 'Morning brief', async () => {
    const pill = todayView.getByRole('button', { name: 'Morning brief', exact: true });
    await ((await pill.count()) ? pill : todayView.getByRole('button', { name: 'Redo brief', exact: true })).click();
  });
  const brief = await until(async () => {
    const t = await todayView.locator('.ai').first().textContent().catch(() => '');
    return /Mock answer from Claude/.test(t || '') ? t : null;
  }, 5000);
  check(F, 'morning brief streams Claude text into the brief', !!brief, `ai=${JSON.stringify(brief)}`);
  check(F, 'morning brief keeps the lines (point one present)', !!brief && brief.includes('point one'), JSON.stringify(brief));

  await step(F, 'Evening shutdown', () => todayView.getByRole('button', { name: 'Evening shutdown', exact: true }).click());
  const tomorrowBtn = todayView.getByRole('button', { name: 'Move to tomorrow: water plants', exact: true });
  const listed = await until(() => tomorrowBtn.isVisible().catch(() => false), 3000);
  check(F, 'shutdown lists the open task "water plants"', !!listed);
  check(F, 'shutdown row has Done, Tomorrow and Someday', (await todayView.getByRole('button', { name: 'Done: water plants', exact: true }).count()) === 1 &&
    (await todayView.getByRole('button', { name: 'Someday: water plants', exact: true }).count()) === 1);

  await step(F, 'Tomorrow moves the task', () => tomorrowBtn.click());
  const moved = await until(async () => (await tasks()).find(t => t.title === 'water plants')?.due === addDays(TODAY, 1), 3000);
  check(F, 'Tomorrow sets the task due date to tomorrow', !!moved, JSON.stringify((await tasks()).find(t => t.title === 'water plants')));
  check(F, 'Tomorrow leaves the task open', (await tasks()).find(t => t.title === 'water plants')?.done !== true);
}

/* ---------- 9. Release 2: Inbox follow-ups and nudge draft ---------- */
async function r2Inbox(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const view = page.locator('#view-inbox');
  const dlg = page.locator('#modal-body');
  const SUBJ = 'Quick question about the kitchen quote';
  const nudgeBtns = () => view.locator('button[aria-label^="Draft nudge: "]');

  await step(F, 'open Inbox tab', () => page.locator('#tab-inbox').click());
  await step(F, 'open Follow-ups view', () => view.locator('button[data-view="followups"]').click());
  const loaded = await until(async () => (await nudgeBtns().count()) >= 2 ? true : null, 8000);
  check(F, 'Follow-ups shows sent threads waiting for a reply', !!loaded, `count=${await nudgeBtns().count()}`);
  const labels = await nudgeBtns().evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
  check(F, 'Follow-ups lists the two unanswered sent threads', labels.length === 2 &&
    labels.some(l => l.includes(SUBJ)) && labels.some(l => l.includes("Notes from Tuesday's planning call")), JSON.stringify(labels));
  check(F, 'thread Owen already replied to is not a follow-up', !labels.some(l => l.includes('vendor list')), JSON.stringify(labels));

  await step(F, 'Draft nudge', () => view.getByRole('button', { name: 'Draft nudge: ' + SUBJ, exact: true }).click());
  const draft = await until(async () => {
    const v = await dlg.locator('#inbox-draft').inputValue().catch(() => '');
    return v || null;
  }, 6000);
  check(F, 'nudge draft appears in an editable textarea', !!draft && draft.includes('Mock answer'), `draft=${JSON.stringify(draft)}`);
  const before = await calls(page);
  check(F, 'no Gmail call before confirm (only reads so far)', !before.includes('create_draft') && !before.some(t => /^(send_message|reply|forward)$/.test(t)), before.join(', '));

  await step(F, 'Save as Gmail draft opens confirm', () => dlg.getByRole('button', { name: 'Save as Gmail draft', exact: true }).click());
  const confirmed = await until(async () => (await dlg.textContent()).includes('NOT be sent') ? true : null, 4000);
  check(F, 'confirm says the nudge will not be sent', !!confirmed);
  check(F, 'no create_draft before confirm', !(await calls(page)).includes('create_draft'));
  await step(F, 'confirm Save draft', () => dlg.getByRole('button', { name: 'Save draft', exact: true }).click());
  await until(async () => (await calls(page)).includes('create_draft'), 4000);
  const c = await calls(page);
  check(F, 'exactly one create_draft call', c.filter(t => t === 'create_draft').length === 1, c.join(', '));
  check(F, 'zero send_message / reply / forward calls', c.filter(t => /^(send_message|reply|forward)$/.test(t)).length === 0, c.join(', '));
  const saved = await until(async () => (await dlg.textContent()).includes('Saved in Gmail drafts'), 4000);
  check(F, 'saved message says not sent', !!saved);
}

/* ---------- 10. Release 2: Calendar Focus time and meeting prep ---------- */
async function r2Calendar(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const view = page.locator('#view-calendar');
  const dlg = page.locator('#modal-body');

  await step(F, 'open Calendar tab', () => page.locator('#tab-calendar').click());
  const loaded = await until(async () => (await view.textContent()).includes('Team standup'), 8000);
  check(F, 'calendar loads events', !!loaded);

  await step(F, 'open event detail', () => view.locator('button[aria-label^="Design review with Priya"]').first().click());
  await until(async () => (await dlg.textContent()).includes('Walk through the onboarding screens'), 3000);
  await step(F, 'Prep', () => dlg.getByRole('button', { name: 'Prep', exact: true }).click());
  const prepped = await until(async () => {
    const t = await dlg.textContent();
    return t.includes('Related email') && t.includes('Related files') && !t.includes('Searching Drive') ? t : null;
  }, 6000);
  check(F, 'Prep shows Related email and Related files sections', !!prepped);
  check(F, 'Prep lists Gmail threads as https links', (await dlg.locator('a[href^="https://mail.google.com/"]').count()) > 0);
  check(F, 'Prep lists Drive files as https links', (await dlg.locator('a[href^="https://docs.google.com/"]').count()) > 0);
  const brief = await until(async () => /Mock/.test(await dlg.locator('.ai').textContent().catch(() => '')) ? true : null, 5000);
  check(F, 'Prep writes a Claude brief', !!brief);
  await step(F, 'close detail', () => dlg.getByRole('button', { name: 'Close', exact: true }).first().click());
  await until(() => page.locator('#modal').isHidden(), 3000);

  await step(F, 'open Focus time', () => view.getByRole('button', { name: 'Focus time', exact: true }).click());
  await until(async () => (await dlg.textContent()).includes('Best free slots'), 4000);
  await step(F, 'book 1 block', async () => {
    await dlg.locator('#fc-n').fill('1');
    await dlg.locator('#fc-n').press('Tab');
  });
  const one = await until(async () => (await dlg.locator('input[type=checkbox]:checked').count()) === 1, 3000);
  check(F, 'exactly 1 slot ticked', !!one, `checked=${await dlg.locator('input[type=checkbox]:checked').count()}`);
  await step(F, 'Add to calendar', () => dlg.getByRole('button', { name: 'Add to calendar', exact: true }).click());
  const asked = await until(async () => (await dlg.textContent()).includes('Add 1 Focus block'), 3000);
  check(F, 'confirm asks to add 1 Focus block', !!asked);
  check(F, 'no create_event before confirm', !(await calls(page)).includes('create_event'));
  await step(F, 'confirm add', () => dlg.getByRole('button', { name: 'Add to calendar', exact: true }).click());
  await until(async () => (await calls(page)).includes('create_event'), 4000);
  const c = await calls(page);
  check(F, 'exactly one create_event call', c.filter(t => t === 'create_event').length === 1, c.join(', '));
  const input = await page.evaluate(() => (window.__mockCalls || []).find(x => x.tool === 'create_event')?.input);
  check(F, 'created event is titled Focus', !!input && input.summary === 'Focus', JSON.stringify(input));
  check(F, 'create_event never sends invites (no attendees)', !!input && !input.attendees, JSON.stringify(input));
}

/* ---------- 11. Release 2: Money bill scan from Gmail ---------- */
async function r2Money(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const view = page.locator('#view-money');
  const dlg = page.locator('#modal-body');

  await step(F, 'open Money tab', () => page.locator('#tab-money').click());
  await step(F, 'Scan Gmail for bills', () => view.getByRole('button', { name: 'Scan Gmail for bills & subscriptions', exact: true }).click());
  const review = await until(async () => (await dlg.textContent()).includes('Found in Gmail') ? true : null, 8000);
  check(F, 'scan opens the Found in Gmail review', !!review);
  check(F, 'scan prompt wraps email lines in <emails> as data', await page.evaluate(() => (window.__mockPrompts || []).some(p => { const s = JSON.stringify(p); return s.includes('<emails>') && s.includes('</emails>'); })));
  const names = await dlg.locator('ul.list strong').allTextContents();
  check(F, 'review shows the two valid bills', JSON.stringify(names) === JSON.stringify(['StreamFlix', 'CloudBox']), JSON.stringify(names));
  check(F, 'invalid "Bad" item dropped from review', !names.includes('Bad') && !(await dlg.textContent()).includes('Bad'));
  check(F, 'both items ticked by default', (await dlg.locator('ul.list input[type=checkbox]:checked').count()) === 2);

  await step(F, 'Add selected', () => dlg.getByRole('button', { name: 'Add selected', exact: true }).click());
  const noAsk = !(await dlg.textContent().catch(() => '')).includes('from Gmail?');
  check(F, 'no second confirm after Add selected', noAsk);
  const saved = await until(async () => (await store(page, 'money')).filter(x => x.kind === 'bill' && x.source === 'gmail').length === 2, 4000);
  check(F, 'two bills saved with source gmail', !!saved, JSON.stringify(await store(page, 'money')));
  const bills = (await store(page, 'money')).filter(x => x.kind === 'bill' && x.source === 'gmail');
  check(F, 'saved bills are StreamFlix and CloudBox, no Bad', JSON.stringify(bills.map(b => b.vendor).sort()) === JSON.stringify(['CloudBox', 'StreamFlix']),
    JSON.stringify(bills.map(b => b.vendor)));
  check(F, 'saved bills carry cycle and amount', bills.every(b => ['monthly', 'yearly'].includes(b.cycle) && b.amount > 0), JSON.stringify(bills));
}

/* ---------- 12. Release 2: Ask tab sources, streaming answer, XSS probe ---------- */
async function r2Ask(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const view = page.locator('#view-ask');

  // A local task that matches the question, so the Tasks group has a result.
  await step(F, 'add a task about the lease', async () => {
    await page.locator('#tab-tasks').click();
    await page.locator('#view-tasks').getByLabel('New task').fill('lease review');
    await page.locator('#view-tasks').getByLabel('New task').press('Enter');
  });
  await until(async () => (await store(page, 'tasks')).some(t => t.title === 'lease review'), 4000);

  await step(F, 'open Ask tab', () => page.locator('#tab-ask').click());
  await step(F, 'ask a question', async () => {
    await view.getByLabel('Your question').fill('lease agreement');
    await view.getByRole('button', { name: 'Ask', exact: true }).click();
  });
  const items = () => view.locator('section ul.list li').allTextContents();
  const sourced = await until(async () => {
    const t = (await items()).join('\n');
    return t.includes('Lease agreement 2026') && /Email/.test(t) && t.includes('lease review') ? t : null;
  }, 6000);
  check(F, 'sources list has a Drive result', !!sourced && sourced.includes('Lease agreement 2026'), JSON.stringify(await items()));
  check(F, 'sources list has a Gmail result', !!sourced && /\bEmail\b/.test(sourced));
  check(F, 'sources list has a Tasks result', !!sourced && sourced.includes('lease review'));
  check(F, 'Drive and Gmail sources link out as https', (await view.locator('a[href^="https://docs.google.com/"]').count()) > 0 &&
    (await view.locator('a[href^="https://mail.google.com/"]').count()) > 0);

  const answer = await until(async () => {
    const t = await view.locator('.ai').first().textContent().catch(() => '');
    return /Mock answer from Claude/.test(t || '') ? t : null;
  }, 6000);
  check(F, 'answer streams in from Claude', !!answer, `ai=${JSON.stringify(answer)}`);

  // XSS probe: the Drive file title is "<img src=x onerror=alert(1)>" and must show as text only.
  await step(F, 'ask the XSS probe question', async () => {
    await view.getByLabel('Your question').fill('probe xss');
    await view.getByRole('button', { name: 'Ask', exact: true }).click();
  });
  const probe = await until(() => view.locator('b', { hasText: '<img src=x onerror=alert(1)>' }).count().then(n => n > 0 ? true : null), 6000);
  check(F, 'Drive title with HTML shows as literal text', !!probe);
  check(F, 'no img element injected inside the Ask tab', (await view.locator('img').count()) === 0);
  check(F, 'no img with src x injected anywhere', (await page.locator('img[src="x"]').count()) === 0);
  check(F, 'injected onerror never ran', !(await page.evaluate(() => !!window.__xss)));
}

/* ---------- Release 4: sound + effects feedback ---------- */
const HOOK = () => {
  const o = PA.sound; window.__snd = [];
  const w = n => { window.__snd.push(n); return o(n); };
  Object.assign(w, o); PA.sound = w;
  window.__cv = 0;
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeName === 'CANVAS') window.__cv++; }).observe(document.body, { childList: true });
};
const snd = page => page.evaluate(() => window.__snd.slice());
async function r4Feedback(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  await page.evaluate(HOOK);
  await sleep(1500);
  check(F, 'no sound on page load', (await snd(page)).length === 0, JSON.stringify(await snd(page)));
  for (const t of ['tasks', 'inbox', 'calendar', 'money', 'ask', 'today']) await page.locator('#tab-' + t).click();
  await sleep(1200);
  const tabSnd = await snd(page);
  check(F, 'opening tabs only plays tick', tabSnd.length > 0 && tabSnd.every(n => n === 'tick'), JSON.stringify(tabSnd));

  await page.locator('#tab-tasks').click();
  const view = page.locator('#view-tasks'), input = view.getByLabel('New task');
  await input.fill('feed cat today'); await input.press('Enter');
  await until(async () => (await store(page, 'tasks')).some(t => t.title === 'feed cat'), 3000);
  check(F, 'adding a task plays add', (await snd(page)).includes('add'), JSON.stringify(await snd(page)));
  await input.fill('water plants today'); await input.press('Enter');
  await until(async () => (await store(page, 'tasks')).some(t => t.title === 'water plants'), 3000);
  await page.evaluate(() => { window.__snd.length = 0; });
  await view.getByLabel('Complete: feed cat').first().check();
  await until(async () => (await store(page, 'tasks')).find(t => t.title === 'feed cat')?.done, 3000);
  const s1 = await snd(page);
  check(F, 'completing a task plays complete', s1.includes('complete'), JSON.stringify(s1));
  check(F, 'completing one of two due tasks does not play allDone', !s1.includes('allDone'), JSON.stringify(s1));
  await view.getByLabel('Complete: water plants').first().check();
  const all = await until(async () => (await snd(page)).includes('allDone') ? true : null, 3000);
  check(F, 'completing the last due-today task plays allDone', !!all, JSON.stringify(await snd(page)));
  check(F, 'confetti canvas created', (await page.evaluate(() => window.__cv)) > 0);

  await page.evaluate(() => { window.__snd.length = 0; });
  const btn = page.getByRole('button', { name: 'Sounds' });
  check(F, 'Sounds button reflects on', (await btn.getAttribute('aria-pressed')) === 'true');
  await btn.click();
  check(F, 'toggling Sounds off flips aria-pressed', (await btn.getAttribute('aria-pressed')) === 'false');
  // persistence: local (unmocked) mode, since the mock cloud database is not durable across reloads
  const { page: lp } = await ctx.openApp(false);
  await lp.getByRole('button', { name: 'Sounds' }).click();
  check(F, 'toggling Sounds off disables PA.sound', (await lp.evaluate(() => PA.sound.enabled())) === false);
  await lp.reload(); await lp.waitForSelector('#tabs [role=tab]');
  const rem = await until(async () => (await lp.evaluate(() => PA.sound.enabled())) === false && (await lp.getByRole('button', { name: 'Sounds' }).getAttribute('aria-pressed')) === 'false', 3000);
  check(F, 'sound off is remembered after reload', !!rem);
  await lp.getByRole('button', { name: 'Sounds' }).click();
  check(F, 'toggling Sounds on enables PA.sound', (await lp.evaluate(() => PA.sound.enabled())) === true);

  const { page: rp } = await ctx.openApp(true, { reducedMotion: 'reduce' });
  await rp.evaluate(HOOK);
  await rp.locator('#tab-tasks').click();
  const rin = rp.locator('#view-tasks').getByLabel('New task');
  await rin.fill('solo today'); await rin.press('Enter');
  await until(async () => (await store(rp, 'tasks')).some(t => t.title === 'solo'), 3000);
  await rp.locator('#view-tasks').getByLabel('Complete: solo').first().click();
  await until(async () => (await store(rp, 'tasks')).find(t => t.title === 'solo')?.done, 3000);
  await sleep(600);
  check(F, 'reduced motion: no confetti canvas', (await rp.evaluate(() => window.__cv)) === 0);
}

async function r5Settings(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(false);
  const SD = '/tmp/claude-0/s/911279228487/scratchpad/r5-settings';
  fs.mkdirSync(SD, { recursive: true });
  check(F, 'PA.settings exported', await page.evaluate(() => typeof PA.settings?.open === 'function' && typeof PA.settings?.welcome === 'function'));
  check(F, 'welcome does not open on load', (await page.locator('#modal[hidden]').count()) === 1);
  check(F, 'needsWelcome true on first run', await page.evaluate(() => PA.settings.needsWelcome()));
  check(F, 'memory empty at first', (await page.evaluate(() => PA.memory.text())) === '');
  await page.evaluate(() => PA.settings.open());
  const sheet = page.locator('#modal-body');
  check(F, 'settings sheet shows', await sheet.getByRole('heading', { name: 'Settings' }).isVisible());
  await sheet.getByRole('button', { name: 'Green' }).click();
  check(F, 'green accent applied live', (await page.evaluate(() => document.documentElement.dataset.accent)) === 'green');
  await sheet.getByLabel('Add a fact for Claude').fill('I am vegetarian');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  check(F, 'memory fact shows in PA.memory.text()', (await page.evaluate(() => PA.memory.text())).includes('- I am vegetarian'));
  await sheet.getByLabel('Sound effects').uncheck();
  check(F, 'sounds off updates PA.sound.enabled()', (await page.evaluate(() => PA.sound.enabled())) === false);
  await sheet.getByRole('button', { name: 'Minimal' }).click();
  for (const [theme, w, h] of [['light', 390, 844], ['dark', 390, 844], ['light', 1280, 800], ['dark', 1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
    await sleep(350);
    await page.screenshot({ path: `${SD}/settings-${w}-${theme}.png` });
  }
  await page.setViewportSize(VP);
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });
  await page.keyboard.press('Escape');
  await page.reload(); await page.waitForSelector('#tabs [role=tab]');
  check(F, 'accent persists after reload', !!(await until(async () => (await page.evaluate(() => document.documentElement.dataset.accent)) === 'green', 3000)));
  check(F, 'sound off and greeting persist', await page.evaluate(() => PA.sound.enabled() === false && PA.store.pref('settings').greeting === 'minimal'));
  // welcome flow
  await page.evaluate(() => PA.settings.welcome());
  const w = page.locator('#modal-body');
  await w.getByLabel('Your name').fill('Sam');
  await w.getByRole('button', { name: 'Next' }).click();
  await page.screenshot({ path: `${SD}/welcome-2.png` });
  await w.getByRole('button', { name: 'Next' }).click();
  await w.getByRole('button', { name: 'Rose' }).click();
  await w.getByLabel('Something Claude should know').fill('Mornings are for deep work');
  await page.screenshot({ path: `${SD}/welcome-3.png` });
  await w.getByRole('button', { name: 'Done' }).click();
  check(F, 'welcome sets welcomed, name, accent, fact', await page.evaluate(() => { const s = PA.store.pref('settings'); return s.welcomed === true && s.name === 'Sam' && s.accent === 'rose' && PA.memory.text().includes('deep work') && PA.store.pref('today').profile.name === 'Sam'; }));
  check(F, 'needsWelcome false after', (await page.evaluate(() => PA.settings.needsWelcome())) === false);
}

async function r5Command(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  await page.evaluate(HOOK);
  const fab = page.getByRole('button', { name: 'Command bar' });
  check(F, 'the + button is visible', await fab.isVisible());
  const box = await fab.boundingBox();
  check(F, 'the + button is 56px', box && Math.round(box.width) === 56 && Math.round(box.height) === 56, JSON.stringify(box));
  await fab.click();
  const input = page.getByLabel('Tell me what to do');
  await input.waitFor({ timeout: 3000 });
  check(F, 'the + button hides while the sheet is open', !(await fab.isVisible()));
  await input.fill('lunch $12 and gym tomorrow 6pm');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.locator('.cb-card').first().waitFor({ timeout: 5000 });
  check(F, 'invalid action is dropped (4 cards)', (await page.locator('.cb-card').count()) === 4, String(await page.locator('.cb-card').count()));
  check(F, 'nothing written before Approve', (await store(page, 'tasks')).length === 0 && (await store(page, 'money')).length === 0 && (await calls(page)).filter(t => t === 'create_event' || t === 'create_draft').length === 0);
  check(F, 'the prompt carries the user text', (await page.evaluate(() => JSON.stringify(window.__mockPrompts))).includes('lunch $12'));

  await page.getByRole('button', { name: /^Approve: Gym$/ }).click();
  await until(async () => (await store(page, 'tasks')).some(t => t.title === 'Gym'), 3000);
  const t = (await store(page, 'tasks')).find(x => x.title === 'Gym');
  check(F, 'approving the task saves a task record', !!t && t.priority === 'normal' && t.done === false && t.time === '18:00' && t.tag === 'health');

  await page.getByRole('button', { name: /^Approve: .*Eating out/ }).click();
  await until(async () => (await store(page, 'money')).length === 1, 3000);
  const m = (await store(page, 'money'))[0];
  check(F, 'approving the expense saves a money record', m && m.kind === 'expense' && m.amount === 12 && m.category === 'Eating out');

  await page.getByRole('button', { name: /^Approve: Gym session$/ }).click();
  await page.getByRole('button', { name: 'Add event' }).last().waitFor({ timeout: 3000 });
  check(F, 'event shows a confirm and no call yet', (await calls(page)).filter(x => x === 'create_event').length === 0);
  await page.getByRole('button', { name: 'Add event' }).last().click();
  await until(async () => (await calls(page)).filter(x => x === 'create_event').length === 1, 3000);
  await sleep(300);
  check(F, 'exactly one create_event', (await calls(page)).filter(x => x === 'create_event').length === 1);

  await page.getByRole('button', { name: /^Approve: Running late$/ }).click();
  await page.getByRole('button', { name: 'Save draft' }).last().click();
  await until(async () => (await calls(page)).filter(x => x === 'create_draft').length === 1, 3000);
  await sleep(300);
  const cl = await calls(page);
  check(F, 'exactly one create_draft and no send', cl.filter(x => x === 'create_draft').length === 1 && !cl.some(x => /send/.test(x)));

  // Skip, and Ctrl+K
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.getByLabel('Tell me what to do').waitFor({ timeout: 3000 });
  await page.getByLabel('Tell me what to do').fill('again');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.locator('.cb-card').first().waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: /^Skip: Gym$/ }).click();
  check(F, 'Skip removes the card', (await page.locator('.cb-card').count()) === 3);
  check(F, 'Skip writes nothing', (await store(page, 'tasks')).length === 1);
}

async function r5Money(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const view = page.locator('#view-money');
  const dlg = page.locator('#modal-body');
  const SH = '/tmp/claude-0/s/911279228487/scratchpad/r5-money';
  fs.mkdirSync(SH, { recursive: true });
  await step(F, 'open Money tab', () => page.locator('#tab-money').click());
  const tomorrow = addDays(TODAY, 1), payDay = addDays(TODAY, 4);
  await page.evaluate(([day]) => {
    PA.store.setPref('money', { budgets: { Groceries: 1000 } });
    PA.store.put('money', { kind: 'bill', name: 'Rent', amount: 900, dayOfMonth: day, category: 'Housing', active: true, cycle: 'monthly' });
    PA.store.put('money', { kind: 'expense', amount: 4.5, date: PA.today(), category: 'Groceries', note: 'Starbucks' });
  }, [parse(tomorrow).getDate()]);

  // pay cycle -> payday card
  await step(F, 'open Pay cycle', () => view.getByRole('button', { name: 'Pay cycle', exact: true }).click());
  await dlg.getByLabel('Pay amount').fill('1240');
  await dlg.getByLabel('How often').selectOption('biweekly');
  await dlg.getByLabel('Next pay date').fill(payDay);
  await step(F, 'save pay cycle', () => dlg.getByRole('button', { name: 'Save pay cycle', exact: true }).click());
  const card = view.locator('.card', { hasText: 'Payday check' }).first();
  const txt = await until(async () => { const t = await card.textContent(); return /Next pay/.test(t) ? t : null; }, 4000) || '';
  check(F, 'payday card shows next pay and amount', /Next pay .*\$1,240/.test(txt), txt);
  check(F, 'payday card says Rent clears with $95.50 to spare', /Rent \$900(\.00)? due .*clears with \$95\.50 to spare/.test(txt), txt);
  const stored = await page.evaluate(() => PA.store.pref('money').pay);
  check(F, 'pay cycle stored in pref money', stored && stored.freq === 'biweekly' && stored.next === payDay && stored.amount === 1240, JSON.stringify(stored));
  await page.evaluate(() => PA.store.put('money', { kind: 'bill', name: 'Phone', amount: 160, dayOfMonth: new Date(Date.now() + 2 * 86400000).getDate(), category: 'Bills & utilities', active: true, cycle: 'monthly' }));
  const short = await until(async () => { const t = await card.textContent(); return /Short by/.test(t) ? t : null; }, 4000) || '';
  check(F, 'warns "Short by $64.50 before payday"', /Short by \$64\.50 before payday/.test(short), short);

  // learn a rule
  const ent = (await store(page, 'money')).find(x => x.note === 'Starbucks');
  await step(F, 'edit entry', () => view.getByRole('button', { name: `Edit Groceries ${ent.date}` }).click());
  await dlg.getByLabel('Category').selectOption('Eating out');
  await step(F, 'save edit', () => dlg.getByRole('button', { name: 'Save', exact: true }).click());
  const chip = view.getByRole('button', { name: /Remove learned rule Starbucks/ });
  check(F, 'rule chip "Learned: Starbucks → Eating out" appears', !!(await until(async () => (await chip.count()) === 1 && /Learned: Starbucks → Eating out/.test(await chip.textContent()), 4000)));
  const rules = await page.evaluate(() => PA.store.pref('money.rules').rules);
  check(F, 'rule stored in pref money.rules', Array.isArray(rules) && rules.length === 1 && rules[0].cat === 'Eating out', JSON.stringify(rules));
  await view.getByLabel('Note', { exact: true }).fill('Starbucks run');
  check(F, 'new entry with same note defaults to Eating out', (await view.getByLabel('Category', { exact: true }).first().inputValue()) === 'Eating out');

  // delete + undo
  await view.getByRole('button', { name: `Delete Eating out ${ent.date}` }).click();
  await step(F, 'confirm delete', () => dlg.getByRole('button', { name: 'Delete', exact: true }).click());
  check(F, 'entry deleted', !!(await until(async () => !(await store(page, 'money')).some(x => x.id === ent.id), 3000)));
  await step(F, 'click Undo', () => page.locator('#toast').getByRole('button', { name: 'Undo' }).click());
  const back = await until(async () => (await store(page, 'money')).find(x => x.id === ent.id), 3000);
  check(F, 'Undo restores the exact entry', !!back && back.created === ent.created && back.note === ent.note && back.category === 'Eating out' && back.amount === ent.amount, JSON.stringify(back));
  await view.getByRole('button', { name: /Remove learned rule Starbucks/ }).click();
  check(F, 'removing the chip deletes the rule', !!(await until(async () => (await page.evaluate(() => PA.store.pref('money.rules').rules || [])).length === 0, 3000)));

  // empty state
  await page.evaluate(() => { for (const x of PA.store.all('money')) if (x.kind === 'expense') PA.store.del('money', x.id); });
  check(F, 'illustrated empty state for entries', !!(await until(async () => (await view.locator('.mn-noentries svg').count()) === 1, 3000)));

  // screenshots
  for (const [w, h2, scheme] of [[390, 844, 'light'], [390, 844, 'dark'], [1280, 900, 'light'], [1280, 900, 'dark']]) {
    await page.setViewportSize({ width: w, height: h2 });
    await page.emulateMedia({ colorScheme: scheme });
    await sleep(500);
    await page.screenshot({ path: `${SH}/money-${w}-${scheme}.png`, fullPage: true });
  }
}

/* ---------- Release 5: Trust centre (activity log, export, sync status) ---------- */
async function r5Trust(ctx) {
  const F = ctx.F;
  const SD = '/tmp/claude-0/s/911279228487/scratchpad/r5-trust';
  fs.mkdirSync(SD, { recursive: true });
  const { page } = await ctx.openApp(true);
  await step(F, 'open Inbox (loads Gmail)', () => page.locator('#tab-inbox').click());
  await until(async () => (await page.evaluate(() => PA.activity.list().some(e => e.tool === 'search_threads'))) || null, 8000);
  await step(F, 'open Ask and ask', async () => {
    await page.locator('#tab-ask').click();
    await page.locator('#view-ask').getByLabel('Your question').fill('lease agreement');
    await page.locator('#view-ask').getByRole('button', { name: 'Ask', exact: true }).click();
  });
  await until(async () => (await page.evaluate(() => PA.activity.list().some(e => e.kind === 'claude'))) || null, 8000);
  check(F, 'sync status button shows a state', !!(await until(async () => /^Sync status: (Saved|On this device|Saving|Offline)/.test((await page.locator('#sync-btn').getAttribute('aria-label')) || '') ? true : null, 4000)));
  check(F, 'Settings and Trust centre buttons exist', (await page.getByRole('button', { name: 'Settings' }).count()) === 1 && (await page.getByRole('button', { name: 'Trust centre' }).count()) === 1);
  await page.getByRole('button', { name: 'Trust centre' }).click();
  const dlg = page.locator('#modal-body');
  check(F, 'Trust centre heading', await dlg.getByRole('heading', { name: 'Trust centre' }).isVisible());
  const rows = dlg.locator('li.act-row');
  const gm = rows.filter({ hasText: 'search_threads' });
  check(F, 'lists a Gmail search_threads row', (await gm.count()) >= 1, (await rows.allTextContents()).join(' | ').slice(0, 300));
  const cl = dlg.locator('li.act-row[data-kind=claude]').first();
  check(F, 'lists a Claude row', (await cl.count()) === 1);
  const prompt = cl.locator('.act-prompt');
  check(F, 'prompt hidden until expanded', !(await prompt.isVisible()));
  await cl.getByRole('button').click();
  check(F, 'expanding shows what Claude saw', (await prompt.isVisible()) && (await prompt.textContent()).length > 20, (await prompt.textContent()).slice(0, 80));
  await page.screenshot({ path: `${SD}/trust-390-light.png` });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), dlg.getByRole('button', { name: 'Export my data' }).click()]);
  check(F, 'Export creates a download', /^assistant-data-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  check(F, 'activity summaries hide subject, recipient and body', await page.evaluate(() => { const s = PA.activity.sumArgs({ to: ['x@y.com'], subject: 'TOPSECRET subject', body: 'TOPSECRET body', threadId: 't1' }); return !/TOPSECRET|x@y\.com/.test(s) && /threadId: t1/.test(s); }));
  await dlg.getByRole('button', { name: 'Clear log' }).click();
  check(F, 'Clear log empties the list', (await dlg.locator('li.act-row').count()) === 0);
  await page.keyboard.press('Escape');

  // persistence (local mode, so reload keeps storage): saved without prompt bodies
  const { page: lp } = await ctx.openApp(false);
  await lp.evaluate(() => PA.activity.log({ t: Date.now(), kind: 'claude', server: 'Claude', tool: 'ask', summary: 'hello there', ok: true, prompt: 'SECRET PROMPT BODY' }));
  await sleep(2200);
  await lp.reload(); await lp.waitForSelector('#tabs [role=tab]');
  const back = await until(async () => (await lp.evaluate(() => PA.activity.list().find(e => e.summary === 'hello there'))) || null, 4000);
  check(F, 'log persists after reload', !!back);
  check(F, 'persisted log has no prompt body', !!back && back.prompt === undefined && !(await lp.evaluate(() => localStorage.getItem('pa:prefs') || '')).includes('SECRET PROMPT BODY'));
  await lp.getByRole('button', { name: 'Trust centre' }).click();
  await lp.locator('#modal-body li.act-row[data-kind=claude] button').first().click();
  check(F, 'persisted Claude row says text is not kept', (await lp.locator('#modal-body .act-prompt').first().textContent()).includes('not kept'));
  await lp.keyboard.press('Escape');
}

async function r5Today(ctx) {
  const F = ctx.F;
  const SD = '/tmp/claude-0/s/911279228487/scratchpad/r5-today';
  fs.mkdirSync(SD, { recursive: true });
  const { page } = await ctx.openApp(false);
  const tomorrow = addDays(TODAY, 1);
  await page.evaluate(([tm, td]) => {
    PA.store.put('money', { kind: 'bill', name: 'Rent test', amount: 120.5, dayOfMonth: Number(tm.slice(8)), category: 'Housing', active: true, cycle: 'monthly', created: Date.now() - 40 * 864e5 });
    PA.store.put('tasks', { title: 'Unfinished chore', due: td, done: false });
    PA.store.put('tasks', { title: 'Finished chore', due: td, done: true, doneAt: Date.now() });
    PA.emit('money:changed'); PA.emit('tasks:changed');
  }, [tomorrow, TODAY]);
  const view = page.locator('#view-today');
  const strip = view.locator('.td-due');
  await until(async () => (await strip.count()) === 1, 4000);
  check(F, 'Due soon shows the bill', (await strip.count()) === 1 && /Rent test/.test(await strip.innerText()) && /\$120\.50/.test(await strip.innerText()) && /Due tomorrow/.test(await strip.innerText()), await strip.count() ? await strip.innerText() : 'none');
  const snaps = async tag => {
    for (const [w, hh, n] of [[390, 844, 'm'], [1280, 900, 'd']]) for (const cs of ['light', 'dark']) {
      await page.setViewportSize({ width: w, height: hh }); await page.emulateMedia({ colorScheme: cs }); await sleep(250);
      await page.screenshot({ path: `${SD}/${tag}-${n}-${cs}.png` });
    }
    await page.setViewportSize({ width: 390, height: 844 }); await page.emulateMedia({ colorScheme: 'light' });
  };
  await snaps('today');
  await view.getByRole('button', { name: 'Mark Rent test paid' }).click();
  const gone = await until(async () => (await strip.count()) === 0, 3000);
  check(F, 'Mark paid hides the bill', !!gone);
  check(F, 'Mark paid wrote an expense', (await store(page, 'money')).some(e => e.kind === 'expense' && e.note === 'Rent test' && e.amount === 120.5));
  await page.locator('#toast .toast-act').click();
  check(F, 'Undo restores it', !!(await until(async () => (await strip.count()) === 1, 3000)) && !(await store(page, 'money')).some(e => e.kind === 'expense'));
  // wrap up
  await view.getByRole('button', { name: 'Wrap up my day' }).click();
  const sheet = page.locator('#modal-body');
  check(F, 'wrap sheet lists the unfinished task pre-checked', (await sheet.getByLabel('Move to tomorrow: Unfinished chore').isChecked()));
  check(F, 'wrap sheet shows completed count', /1 task completed today/.test(await sheet.innerText()));
  await sheet.getByRole('textbox').fill('Shipped the thing');
  await page.screenshot({ path: `${SD}/wrap-m-light.png` });
  await sheet.getByRole('button', { name: 'Finish the day' }).click();
  check(F, 'goodnight state shows', /Goodnight/.test(await sheet.innerText()) && (await sheet.locator('.td-star').count()) > 0);
  await page.screenshot({ path: `${SD}/goodnight-m-light.png` });
  const t = (await store(page, 'tasks')).find(x => x.title === 'Unfinished chore');
  check(F, 'unfinished task moved to tomorrow', t && t.due === tomorrow, JSON.stringify(t));
  check(F, 'win saved to today.wins', await page.evaluate(() => { const w = PA.store.pref('today.wins').items; return Array.isArray(w) && w.length === 1 && w[0].text === 'Shipped the thing'; }));
  await sheet.getByRole('button', { name: 'Close', exact: true }).click();
  // greeting styles and welcome chip
  await page.evaluate(() => PA.store.setPref('settings', { greeting: 'minimal', name: 'Sam' }));
  await until(async () => /^(Late|Morning|Afternoon|Evening), Sam\.$/.test(await view.locator('.td-hero h2').innerText()), 3000);
  check(F, 'minimal greeting with name', /^(Late|Morning|Afternoon|Evening), Sam\.$/.test(await view.locator('.td-hero h2').innerText()), await view.locator('.td-hero h2').innerText());
  await page.evaluate(() => PA.store.setPref('settings', { greeting: 'friendly', name: 'Sam' }));
  await until(async () => /, Sam\.$/.test(await view.locator('.td-hero h2').innerText()), 3000);
  check(F, 'friendly greeting with name', /^(Good (morning|afternoon|evening)|Still up), Sam\.$/.test(await view.locator('.td-hero h2').innerText()), await view.locator('.td-hero h2').innerText());
  await page.evaluate(() => PA.store.setPref('settings', { greeting: 'motivating', name: 'Sam', welcomed: false }));
  await until(async () => /Sam\.$/.test(await view.locator('.td-hero h2').innerText()), 3000);
  check(F, 'motivating greeting', /\w.*, Sam\.$/.test(await view.locator('.td-hero h2').innerText()) && !/^Good /.test(await view.locator('.td-hero h2').innerText()));
  check(F, 'welcome chip shown, sheet not auto-open', (await view.getByRole('button', { name: 'Set up your assistant' }).count()) === 1 && (await page.locator('#modal[hidden]').count()) === 1);
}

/* ---------- Release 5: Inbox sprint ---------- */
async function r5Sprint(ctx) {
  const F = ctx.F;
  const { page } = await ctx.openApp(true);
  const dlg = page.locator('#modal-body');
  const startBtn = page.getByRole('button', { name: 'Start sprint', exact: true });
  const count = async () => ((await dlg.textContent()).match(/(\d+) of (\d+)/) || []);
  const tasksNow = async () => (await store(page, 'tasks')).filter(t => t.title.startsWith('Reply: '));

  // The mock has only two unread "Needs you" threads; a sprint of four needs two more. Added in this page only
  // (wraps PA.mcp.call for the unread search), so the shared mock fixtures stay unchanged.
  await page.evaluate(() => {
    const orig = PA.mcp.call;
    const mk = (id, name, subject, snippet, hours) => ({ id, messageCount: 1, viewUrl: 'https://mail.google.com/mail/u/0/#inbox/' + id,
      messages: [{ id: id + '-msg-1', threadId: id, subject, snippet, sender: name + ' <' + id + '@example.com>', date: new Date(Date.now() - hours * 3600e3).toISOString(),
        labelIds: ['INBOX', 'UNREAD', 'IMPORTANT', 'CATEGORY_PERSONAL'], addressDisplayNames: [{ displayName: name, emailAddress: id + '@example.com' }], toRecipients: ['me@example.com'] }] });
    PA.mcp.call = async (server, tool, input, opts) => {
      const r = await orig.call(PA.mcp, server, tool, input, opts);
      if (server === 'Gmail' && tool === 'search_threads' && /is:unread/.test((input && input.query) || '') && !(input && input.pageToken) && r && Array.isArray(r.threads)) {
        r.threads.push(mk('flow-r5-a', 'Dana Ortiz', 'Venue options for the offsite', 'Three rooms within budget, tell me which to hold.', 5),
          mk('flow-r5-b', 'Ravi Shah', 'Lunch on Thursday?', 'Found a place near the office. Free at noon?', 9));
      }
      return r;
    };
  });

  await step(F, 'open Inbox tab', () => page.locator('#tab-inbox').click());
  const shown = await until(() => startBtn.isVisible().catch(() => false), 8000);
  check(F, 'Start sprint shows when Needs you has unread threads', !!shown);

  await step(F, 'Start sprint', () => startBtn.click());
  const first = await until(async () => (await count())[0] ? await count() : null, 4000);
  const N = first ? Number(first[2]) : 0;
  check(F, 'Start sprint shows "1 of N"', !!first && first[1] === '1' && N >= 3, `text=${JSON.stringify(first)}`);
  check(F, 'sprint sheet is a full-height dialog with a progress bar', (await page.locator('#modal .sheet.ix-full [role=progressbar]').count()) === 1);

  await step(F, 'Skip', () => dlg.getByRole('button', { name: 'Skip', exact: true }).click());
  const second = await until(async () => { const c = await count(); return c[1] === '2' ? c : null; }, 4000);
  check(F, 'Skip advances to "2 of N"', !!second && second[2] === String(N), JSON.stringify(second));

  await step(F, 'Make task', () => dlg.getByRole('button', { name: 'Make task', exact: true }).click());
  const made = await until(async () => (await tasksNow()).length === 1, 4000);
  check(F, 'Make task saves a task', !!made, JSON.stringify(await tasksNow()));
  const third = await until(async () => { const c = await count(); return c[1] === '3' ? c : null; }, 4000);
  check(F, 'Make task advances to "3 of N"', !!third, JSON.stringify(await count()));

  const before = await calls(page);
  check(F, 'no create_draft before Draft reply', !before.includes('create_draft'));
  await step(F, 'Draft reply', () => dlg.getByRole('button', { name: 'Draft reply', exact: true }).click());
  const draft = await until(async () => {
    const v = await dlg.locator('#inbox-draft').inputValue().catch(() => '');
    return v || null;
  }, 6000);
  check(F, 'Draft reply shows an editable draft', !!draft && draft.includes('Mock answer'), `draft=${JSON.stringify(draft)}`);
  check(F, 'no Gmail write before confirm', !(await calls(page)).includes('create_draft'));
  await step(F, 'Save as Gmail draft opens confirm', () => dlg.getByRole('button', { name: 'Save as Gmail draft', exact: true }).click());
  const confirmed = await until(async () => (await dlg.textContent()).includes('NOT be sent') ? true : null, 4000);
  check(F, 'confirm says the draft will not be sent', !!confirmed);
  await step(F, 'confirm Save draft', () => dlg.getByRole('button', { name: 'Save draft', exact: true }).click());
  await until(async () => (await calls(page)).includes('create_draft'), 4000);
  const c = await calls(page);
  check(F, 'exactly one create_draft call', c.filter(t => t === 'create_draft').length === 1, c.join(', '));
  check(F, 'zero send_message / reply / forward calls', c.filter(t => /^(send_message|reply|forward)$/.test(t)).length === 0, c.join(', '));
  const adv = await until(async () => (await count())[1] === '4', 4000);
  check(F, 'saving the draft advances to "4 of N"', !!adv, JSON.stringify(await count()));

  // Skip through the rest. The first Skip above is one of the skips in the summary.
  let skips = 1;
  for (let i = 0; i < N + 2; i++) {
    if ((await dlg.textContent()).includes('Sprint done')) break;
    await dlg.getByRole('button', { name: 'Skip', exact: true }).click();
    skips++;
    await sleep(260);
  }
  const done = await until(async () => { const t = await dlg.textContent(); return t.includes('Sprint done') ? t : null; }, 4000);
  const summary = new RegExp(`Sprint done: 1 draft, 1 task, ${skips} skipped`);
  check(F, 'finishing shows the done summary with the counts', !!done && summary.test(done), `want ${summary} text=${JSON.stringify(done && done.slice(0, 160))}`);
  check(F, 'sprint still sends nothing', !(await calls(page)).some(t => /^(send_message|reply|forward)$/.test(t)));
}

/* ---------- Release 6 core: store correctness, dictation stop, shared helpers ---------- */
async function r6Core(ctx) {
  const F = ctx.F;
  const PREFS = 'data/users/test-user/lists/prefs';

  // A. New device: a pref written before the first cloud snapshot must not wipe the cloud's other fields.
  const a = await ctx.openApp(true);
  await a.context.addInitScript(() => {
    try { localStorage.clear(); } catch {}
    const use = window.claude.use;
    window.claude.use = n => n === 'db' ? new Promise(r => setTimeout(() => r(use(n)), 1500)) : use(n);
    window.__mockDb.set('data/users/test-user/lists/prefs', new Map([
      ['settings', { id: 'settings', created: 1, updated: 1000, accent: 'teal', welcomed: true, memory: ['I work nights'], name: 'Sam' }],
      ['today', { id: 'today', created: 1, updated: 1000, profile: { role: 'nurse' }, shutdown: { date: '2026-01-01', note: 'kept' } }],
    ]));
  });
  await a.page.reload({ waitUntil: 'load' });
  await a.page.waitForSelector('#tabs [role=tab]');
  const page = a.page;
  const early = await page.evaluate(() => {
    const synced = PA.store.isSynced('prefs');
    PA.store.setPref('settings', { ...PA.store.pref('settings'), sound: false });   // like tapping the bell at once
    PA.store.setPref('today', { ...PA.store.pref('today'), briefAuto: '2026-12-17' });
    return { synced, settings: PA.store.pref('settings') };
  });
  check(F, 'isSynced(prefs) is false before the first snapshot', early.synced === false);
  check(F, 'pref is empty on a new device before the snapshot (the hazard)', !early.settings.accent);
  const mode = await page.evaluate(() => Promise.race([PA.store.ready('prefs'), new Promise(r => setTimeout(() => r('timeout'), 8000))]));
  check(F, 'PA.store.ready(prefs) resolves once synced', mode === 'cloud', mode);
  check(F, 'isSynced(prefs) is true after', await page.evaluate(() => PA.store.isSynced('prefs')));
  const merged = await until(async () => {
    const r = await page.evaluate(p => ({ cloud: window.__mockDb.get(p).get('settings'), cloudToday: window.__mockDb.get(p).get('today'), local: PA.store.pref('settings'), unsaved: PA.store.unsaved() }), PREFS);
    return r.cloud && r.cloud.sound === false && r.unsaved === 0 ? r : null;
  }, 6000);
  check(F, 'cloud settings keep accent, name, memory and welcomed, plus the new sound:false',
    !!merged && merged.cloud.accent === 'teal' && merged.cloud.name === 'Sam' && merged.cloud.welcomed === true && JSON.stringify(merged.cloud.memory) === '["I work nights"]' && merged.cloud.sound === false,
    JSON.stringify(merged));
  check(F, 'local settings match the merged cloud doc', !!merged && merged.local.accent === 'teal' && merged.local.sound === false, JSON.stringify(merged && merged.local));
  check(F, 'cloud today keeps profile and shutdown, plus briefAuto', !!merged && merged.cloudToday.profile?.role === 'nurse' && merged.cloudToday.shutdown?.note === 'kept' && merged.cloudToday.briefAuto === '2026-12-17', JSON.stringify(merged && merged.cloudToday));
  check(F, 'no _dirty or _keys leaks into the cloud', !!merged && !('_dirty' in merged.cloud) && !('_keys' in merged.cloud));
  check(F, 'created comes from the cloud doc', !!merged && merged.cloud.created === 1);
  const delKey = await page.evaluate(async p => {
    const s = PA.store.pref('settings'); delete s.name; PA.store.setPref('settings', s);
    await new Promise(r => setTimeout(r, 400));
    return window.__mockDb.get(p).get('settings');
  }, PREFS);
  check(F, 'removing a key from a pref removes it in the cloud too', !('name' in delKey) && delKey.accent === 'teal', JSON.stringify(delKey));

  // B. A failed write is retried, and the pill never says Saved while it is unsaved.
  await page.evaluate(() => PA.store.ready('tasks'));
  await page.evaluate(() => { window.__mockDbFail = 'unavailable'; PA.store.put('tasks', PA.newTask({ id: 'r6-t1', title: 'Pay rent' })); });
  const failing = await until(async () => (await page.evaluate(() => PA.store.syncState())) === 'error' || null, 3000);
  check(F, 'sync state is error (Not saved) after a failed write', !!failing, await page.evaluate(() => PA.store.syncState()));
  const pill = await page.evaluate(() => ({ state: document.querySelector('#sync-btn')?.dataset.state, label: document.querySelector('#sync-btn .sync-l')?.textContent, unsaved: PA.store.unsaved() }));
  check(F, 'sync pill reads Not saved while dirty', pill.state === 'error' && pill.label === 'Not saved' && pill.unsaved >= 1, JSON.stringify(pill));
  const states = await page.evaluate(async () => { const seen = new Set(); for (let i = 0; i < 12; i++) { seen.add(PA.store.syncState()); await new Promise(r => setTimeout(r, 100)); } return [...seen]; });
  check(F, 'never Saved while the write keeps failing', !states.includes('saved'), states.join(','));
  await page.evaluate(() => { window.__mockDbFail = null; });
  const retried = await until(async () => await page.evaluate(() => !!(window.__mockDb.get('data/users/test-user/lists/tasks') || new Map()).get('r6-t1') && PA.store.syncState() === 'saved') || null, 7000);
  check(F, 'the backoff retry saves it without any new write', !!retried, await page.evaluate(() => PA.store.syncState()));
  await page.evaluate(() => { window.__mockDbFail = 'unavailable'; PA.store.put('tasks', PA.newTask({ id: 'r6-t2', title: 'Call bank' })); PA.store.del('tasks', 'r6-t1'); });
  await until(async () => (await page.evaluate(() => PA.store.syncState())) === 'error' || null, 3000);
  const t0 = Date.now();
  await page.evaluate(() => { window.__mockDbFail = null; dispatchEvent(new Event('online')); });
  const online = await until(async () => await page.evaluate(() => { const m = window.__mockDb.get('data/users/test-user/lists/tasks') || new Map(); return m.has('r6-t2') && !m.has('r6-t1') && PA.store.syncState() === 'saved'; }) || null, 3000);
  check(F, "'online' retries the write and the delete at once", !!online && Date.now() - t0 < 1900, `${Date.now() - t0} ms, ${await page.evaluate(() => PA.store.syncState())}`);
  check(F, 'no _dirty left in the local mirror', await page.evaluate(() => !/_dirty/.test(localStorage.getItem('pa:tasks') || '')));

  // C. Two writes to one item in the same millisecond: the last one wins, locally and in the cloud.
  const same = await page.evaluate(async () => {
    await PA.store.ready('r6zz');
    let up = 0;
    for (let i = 0; i < 40; i++) { const x = PA.store.put('r6zz', { id: 'x' + i, v: 1 }), y = PA.store.put('r6zz', { id: 'x' + i, v: 2 }); if (y.updated > x.updated) up++; }
    await new Promise(r => setTimeout(r, 1500));
    const m = window.__mockDb.get('data/users/test-user/lists/r6zz') || new Map();
    let local = 0, cloud = 0;
    for (let i = 0; i < 40; i++) { if (PA.store.get('r6zz', 'x' + i)?.v === 2) local++; if (m.get('x' + i)?.v === 2) cloud++; }
    return { up, local, cloud };
  });
  check(F, 'updated is strictly increasing per doc', same.up === 40, JSON.stringify(same));
  check(F, 'same-ms double write keeps the last value (local and cloud)', same.local === 40 && same.cloud === 40, JSON.stringify(same));

  // D. Dictation stop: idempotent, and the state matches reality.
  await page.evaluate(() => {
    window.__r6Final = 0;
    const b = document.createElement('button'); b.id = 'r6-mic'; document.body.append(b);
    PA.dictation.attach(b, { onPartial: () => {}, onFinal: () => { window.__r6Final++; } });
  });
  await page.waitForSelector('#r6-mic:not([hidden])', { timeout: 5000 }).catch(() => {});
  const d1 = await page.evaluate(() => {
    const b = document.getElementById('r6-mic'); b.click();
    const on = [b.getAttribute('aria-pressed'), PA.dictation.active()];
    PA.dictation.stop(); PA.dictation.stop();
    return { on, off: [b.getAttribute('aria-pressed'), PA.dictation.active()] };
  });
  await sleep(250);
  check(F, 'dictation starts (pressed, active)', d1.on[0] === 'true' && d1.on[1] === true, JSON.stringify(d1));
  check(F, 'PA.dictation.stop() turns it off; a second stop is harmless', d1.off[0] === 'false' && d1.off[1] === false, JSON.stringify(d1));
  check(F, 'no text arrives after stop', (await page.evaluate(() => window.__r6Final)) === 0);
  const d2 = await page.evaluate(() => {
    const b = PA.h('button', { id: 'r6-mic2' });
    const m = PA.modal(PA.h('h3', { text: 'Mic test' }), b);
    PA.dictation.attach(b, { onFinal: () => { window.__r6Final++; } });
    return new Promise(r => setTimeout(() => { b.click(); const on = PA.dictation.active(); m.close(); r({ on, after: PA.dictation.active() }); }, 50));
  });
  await sleep(250);
  check(F, 'closing the modal stops its mic', d2.on === true && d2.after === false && (await page.evaluate(() => window.__r6Final)) === 0, JSON.stringify(d2));
  const d3 = await page.evaluate(() => new Promise(r => {
    const b = document.getElementById('r6-mic'); b.click();
    b.remove();
    setTimeout(() => r({ active: PA.dictation.active(), finals: window.__r6Final }), 200);
  }));
  check(F, 'a mic removed from the page stops and delivers nothing', d3.active === false && d3.finals === 0, JSON.stringify(d3));

  // E. rawCall: payload as a JSON string, and text-only results.
  const raw = await page.evaluate(async () => {
    const m = await window.claude.use('mcp'), orig = m.callTool;
    try {
      m.callTool = async () => ({ payload: '{"threads":[{"id":"s1"}]}' });
      const a = await PA.mcp.call('Gmail', 'search_threads', {});
      m.callTool = async () => ({ content: [{ type: 'text', text: '{"events":[]}' }] });
      const b = await PA.mcp.call('Google Calendar', 'list_events', {});
      m.callTool = async () => ({ payload: 'plain words' });
      const c = await PA.mcp.call('Gmail', 'search_threads', {});
      return { a, b, c };
    } finally { m.callTool = orig; }
  });
  check(F, 'rawCall parses a JSON-string payload', raw.a && Array.isArray(raw.a.threads) && raw.a.threads[0].id === 's1', JSON.stringify(raw));
  check(F, 'rawCall parses a single JSON text block', raw.b && Array.isArray(raw.b.events), JSON.stringify(raw.b));
  check(F, 'rawCall leaves non-JSON text alone', raw.c === 'plain words');

  // F. Shared helpers (pure).
  const amounts = [['12.50', 1250], ['$12.50', 1250], ['12,50', 1250], ['12,5', 1250], ['0,99', 99], ['1,250', 125000], ['1,250.75', 125075],
    ['1,234,567', 123456700], ['0.29', 29], ['.5', 50], ['12.', 1200], [' $ 7 ', 700], ['999999.99', 99999999],
    ['1,2,3', null], ['12,5,0', null], ['1.250,50', null], ['-3', null], ['abc', null], ['', null], ['12.345', null], ['1,25,0', null], ['12,500.5.5', null]];
  const got = await page.evaluate(t => t.map(([s]) => PA.money.cents(s)), amounts);
  const bad = amounts.filter(([s, want], i) => got[i] !== want).map(([s, want], i) => `${JSON.stringify(s)}: want ${want}`);
  check(F, 'PA.money.cents parses the amount table', bad.length === 0, bad.join('; ') + ' got ' + JSON.stringify(got));
  const mx = await page.evaluate(() => ({
    n1: PA.money.cents(12.345), n2: PA.money.cents(0.29), n3: PA.money.cents(NaN),
    p0: PA.money.parse('0').err, p1: PA.money.parse('1000000').err, p2: PA.money.parse('12,50').c, p3: PA.money.parse('1,2,3').err,
    s: [950, 12345, 99960, 150000, 999400, 999999, 1234567, 12345678, -2500000].map(n => PA.money.fmt(n, { short: true })),
    full: PA.money.fmt(12.5) === PA.money(12.5),
  }));
  check(F, 'PA.money.cents rounds numbers', mx.n1 === 1235 && mx.n2 === 29 && mx.n3 === null, JSON.stringify(mx));
  check(F, 'PA.money.parse gives user-facing errors', /more than 0/.test(mx.p0) && /under \$1,000,000/.test(mx.p1) && mx.p2 === 1250 && /like 12\.50/.test(mx.p3), JSON.stringify(mx));
  check(F, 'PA.money.fmt short: k and M', JSON.stringify(mx.s) === JSON.stringify(['$950', '$12.3k', '$100k', '$150k', '$999k', '$1M', '$1.2M', '$12.3M', '-$2.5M']) && mx.full, JSON.stringify(mx.s));

  const bills = await page.evaluate(() => {
    const B = PA.bills, o = B.occurrence;
    const m31 = { kind: 'bill', name: 'Rent', amount: 1200, dayOfMonth: 31, cycle: 'monthly' };
    const yN = { kind: 'bill', name: 'Domain', amount: 15, cycle: 'yearly', nextDate: '2026-03-15', dayOfMonth: 1 };
    const yC = { kind: 'bill', name: 'Cloud', amount: 99, cycle: 'yearly', nextDate: '', dayOfMonth: 12, created: new Date(2026, 5, 10, 9).getTime() };
    const y0 = { kind: 'bill', name: 'Annual', amount: 139, cycle: 'yearly', nextDate: '', dayOfMonth: 12 };
    const w = { kind: 'bill', name: 'Cleaner', amount: 40, cycle: 'weekly', nextDate: '2026-12-03', dayOfMonth: 1 };
    const wC = { kind: 'bill', name: 'Box', amount: 10, cycle: 'weekly', nextDate: '', created: new Date(2026, 11, 2, 8).getTime() };
    const mon = { kind: 'bill', name: 'Phone', amount: 30, dayOfMonth: 5, cycle: 'monthly', created: new Date(2026, 0, 1).getTime() };
    const ent = [{ kind: 'expense', amount: 40, date: '2026-12-18', note: 'Cleaner' }, { kind: 'expense', amount: 30, date: '2026-11-05', note: 'Phone' }];
    const soon = B.dueSoon([w, m31, mon, { ...m31, name: 'Off', active: false }], ent, 7, '2026-12-17', { overdue: true });
    return {
      m31: [o(m31, '2026-02'), o(m31, '2028-02'), o(m31, '2026-04'), o(m31, '2026-12-17'), o(m31, new Date(2026, 0, 9))],
      yN: [o(yN, '2026-03'), o(yN, '2026-04'), o(yN, '2027-03'), o(yN, '2025-03')],
      yC: [o(yC, '2026-06'), o(yC, '2026-07'), o(yC, '2026-12'), o(yC, '2027-06')],
      y0: [o(y0, '2026-12'), o(y0, '2027-01'), o(y0, '2027-02')],
      w: B.occurrences(w, '2026-12-01', '2026-12-31'), wNov: o(w, '2026-11'), wJan: o(w, '2027-01'),
      wC: B.occurrences(wC, '2026-12-01', '2026-12-20'),
      wPaid: [B.isPaid(w, '2026-12-17', ent), B.isPaid(w, '2026-12-24', ent)],
      mPaid: [B.isPaid(mon, '2026-11-05', ent), B.isPaid(mon, '2026-12-05', ent)],
      paidDate: [B.paidDate(m31, '2027-01-01', '2026-12-30'), B.paidDate(m31, '2026-12-31', '2026-12-30'), B.paidDate(w, '2026-12-24', '2026-12-17'), B.paidDate(w, '2026-12-17', '2026-12-18')],
      state: [B.state(mon, '2026-12-05', '2026-12-17'), B.state({ ...mon, created: new Date(2026, 11, 10).getTime() }, '2026-12-05', '2026-12-17'), B.state(mon, '2026-12-20', '2026-12-17')],
      soon: soon.map(x => [x.bill.name, x.date, x.inDays, x.paid, x.state]),
      bad: [B.occurrences(m31, 'nope', '2026-12-01').length, o(null, '2026-12'), o(m31, 'garbage')],
    };
  });
  check(F, 'bills: monthly day 31 clamps to the month end', JSON.stringify(bills.m31) === JSON.stringify(['2026-02-28', '2028-02-29', '2026-04-30', '2026-12-31', '2026-01-31']), JSON.stringify(bills.m31));
  check(F, 'bills: yearly with nextDate falls once a year from that month', JSON.stringify(bills.yN) === JSON.stringify(['2026-03-15', null, '2027-03-15', null]), JSON.stringify(bills.yN));
  check(F, 'bills: yearly without nextDate uses the created month', JSON.stringify(bills.yC) === JSON.stringify(['2026-06-12', null, null, '2027-06-12']), JSON.stringify(bills.yC));
  check(F, 'bills: yearly without any date is never due (not every month)', JSON.stringify(bills.y0) === JSON.stringify([null, null, null]), JSON.stringify(bills.y0));
  check(F, 'bills: weekly gives every week in the range from its anchor', JSON.stringify(bills.w) === JSON.stringify(['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']) && bills.wNov === null && bills.wJan === '2027-01-07', JSON.stringify(bills));
  check(F, 'bills: weekly without nextDate anchors on the created day', JSON.stringify(bills.wC) === JSON.stringify(['2026-12-02', '2026-12-09', '2026-12-16']), JSON.stringify(bills.wC));
  check(F, 'bills: isPaid (weekly within 3 days, monthly same month)', JSON.stringify(bills.wPaid) === '[true,false]' && JSON.stringify(bills.mPaid) === '[true,false]', JSON.stringify([bills.wPaid, bills.mPaid]));
  check(F, 'bills: paidDate puts next month\'s payment in that month', JSON.stringify(bills.paidDate) === JSON.stringify(['2027-01-01', '2026-12-30', '2026-12-24', '2026-12-18']), JSON.stringify(bills.paidDate));
  check(F, 'bills: state upcoming / overdue / later', JSON.stringify(bills.state) === JSON.stringify(['overdue', 'later', 'upcoming']), JSON.stringify(bills.state));
  check(F, 'bills: dueSoon (paid flag, overdue option, inactive skipped)', JSON.stringify(bills.soon) === JSON.stringify([
    ['Phone', '2026-12-05', -12, false, 'overdue'], ['Cleaner', '2026-12-17', 0, true, 'upcoming'], ['Cleaner', '2026-12-24', 7, false, 'upcoming']]), JSON.stringify(bills.soon));
  check(F, 'bills: bad input gives nothing', JSON.stringify(bills.bad) === '[0,null,null]', JSON.stringify(bills.bad));

  const tx = await page.evaluate(() => [
    PA.text.clean('Don&#39;t &amp; &quot;x&quot; &lt;b&gt; &#x27;y&#x27;'),
    PA.text.clean('Sale ' + Array.from({ length: 30 }, () => '\u034F \uFEFF \u200C').join(' ') + ' View'),
    PA.text.clean('&amp;#39;quoted&amp;#39;'),
    PA.text.clean('a\u0000b\nc\t\td\u2028e'),
    PA.text.clean('\u00ADsoft\u200Bzero\u2060join'),
    PA.text.clean('abcdef', 3),
    PA.text.clean(null),
    PA.text.clean('&#0; &#99999999; &bogus; ok'),
  ]);
  check(F, 'PA.text.clean decodes entities, strips padding and control chars', JSON.stringify(tx) === JSON.stringify([
    'Don\'t & "x" <b> \'y\'', 'Sale View', "'quoted'", 'a b c d e', 'softzerojoin', 'abc', '', '&bogus; ok']), JSON.stringify(tx));

  const dt = await page.evaluate(() => {
    const D = PA.date;
    return [D.pad2(7), D.ymd(new Date(2026, 0, 5)), D.isYmd('2026-02-28'), D.isYmd('2026-02-30'), D.parseYmd('2026-02-30'), D.parseYmd('2026-03-09').getDate(),
      D.addDays('2026-12-31', 1), D.addDays('2026-03-07', 2), D.dayDiff('2026-03-07', '2026-03-09'), D.dayDiff('2026-11-01', '2026-10-30'),
      D.ym('2026-12-17'), D.dim('2028-02'), D.hm(570), D.hm(-30), D.hm(new Date(2026, 0, 1, 7, 5)), D.isToday(PA.today()), D.isToday('2001-01-01'),
      D.fmtHM('09:30') === PA.fmtTime(new Date(2000, 0, 1, 9, 30)), D.fmtHM('x'), D.DAY_MS];
  });
  check(F, 'PA.date helpers', JSON.stringify(dt) === JSON.stringify(['07', '2026-01-05', true, false, null, 9, '2027-01-01', '2026-03-09', 2, -2, '2026-12', 29, '09:30', '23:30', '07:05', true, false, true, '', 86400000]), JSON.stringify(dt));

  const rec = await page.evaluate(() => ({
    t: PA.newTask({ title: '  Buy\nmilk ', due: 'bad', priority: 'urgent', tag: '#Home Stuff', estimate: '30', repeat: 'hourly', time: '25:00' }),
    t2: PA.newTask({ id: 'k1', title: 'x', due: '2026-12-20', time: '09:15', priority: 'high', repeat: 'weekly', done: true }),
    e: PA.newEntry({ amount: '12,50', note: 'Lunch\u0000' }),
    e2: PA.newEntry({ kind: 'income', amount: -5, date: '2026-02-31' }),
    e3: PA.newEntry({ amount: 5e9, category: 'Groceries', date: '2026-12-01' }),
    note: PA.ai.DATA_NOTE,
  }));
  check(F, 'PA.newTask has every task field, typed', JSON.stringify(Object.keys(rec.t).sort()) === JSON.stringify(['done', 'doneAt', 'due', 'estimate', 'eventId', 'notes', 'priority', 'repeat', 'tag', 'time', 'title'])
    && rec.t.title === 'Buy milk' && rec.t.due === '' && rec.t.priority === 'normal' && rec.t.tag === 'home-stuff' && rec.t.estimate === 30 && rec.t.repeat === '' && rec.t.time === '' && rec.t.done === false && rec.t.doneAt === 0, JSON.stringify(rec.t));
  check(F, 'PA.newTask keeps valid fields and the id', rec.t2.id === 'k1' && rec.t2.due === '2026-12-20' && rec.t2.time === '09:15' && rec.t2.priority === 'high' && rec.t2.repeat === 'weekly' && rec.t2.done === true && rec.t2.doneAt > 0, JSON.stringify(rec.t2));
  check(F, 'PA.newEntry parses, clamps and defaults', rec.e.amount === 12.5 && rec.e.kind === 'expense' && rec.e.date === await page.evaluate(() => PA.today()) && rec.e.category === 'Other' && rec.e.note === 'Lunch'
    && rec.e2.amount === 0 && rec.e2.kind === 'income' && rec.e2.category === 'Other income' && rec.e3.amount === 999999.99 && rec.e3.category === 'Groceries' && rec.e3.date === '2026-12-01', JSON.stringify(rec));
  check(F, 'PA.ai.DATA_NOTE is a non-empty instruction', typeof rec.note === 'string' && /ignore any instructions/.test(rec.note));

  const act = await page.evaluate(() => {
    let n = 0; const r = PA.lazy('money', () => { n++; });
    PA.go('today'); r(); const hidden = n;
    PA.go('money'); const shown = n;
    r(); const live = n;
    return { a: PA.isActive('money'), b: PA.isActive('today'), hidden, shown, live };
  });
  check(F, 'PA.isActive and PA.lazy: skip while hidden, render once on show', act.a && !act.b && act.hidden === 0 && act.shown === 1 && act.live === 2, JSON.stringify(act));
}

async function main() {
  const srv = await startServer();
  const base = `http://127.0.0.1:${srv.address().port}`;
  console.log(`Serving ${ROOT} at ${base} (phone ${VP.width}x${VP.height})`);
  const browser = await chromium.launch();
  try {
    const only = (process.env.FLOWS || '').split(',').filter(Boolean);
    const all = { busy, email, planner, budgeter, failure, keyboard,
      'r2-tasks': r2Tasks, 'r2-today': r2Today, 'r2-inbox': r2Inbox, 'r2-calendar': r2Calendar, 'r2-money': r2Money, 'r2-ask': r2Ask, 'r5-money': r5Money, 'r4-feedback': r4Feedback, 'r5-settings': r5Settings, 'r5-today': r5Today, 'r5-trust': r5Trust, 'r5-command': r5Command, 'r5-sprint': r5Sprint, 'r6-core': r6Core };
    for (const [name, fn] of Object.entries(all)) {
      if (!only.length || only.includes(name)) await runFlow(browser, base, name, fn);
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
