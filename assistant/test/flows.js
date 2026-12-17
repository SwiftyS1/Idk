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

async function open(browser, base, mock) {
  const context = await browser.newContext({ viewport: VP, deviceScaleFactor: 1 });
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
  const openApp = async (mock = true) => {
    const a = await open(browser, base, mock);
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
    await dlg.getByLabel(/^Day of month/).fill('31');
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
  await page.evaluate(() => { window.__mockFail = 'needs_reauth'; });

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

async function main() {
  const srv = await startServer();
  const base = `http://127.0.0.1:${srv.address().port}`;
  console.log(`Serving ${ROOT} at ${base} (phone ${VP.width}x${VP.height})`);
  const browser = await chromium.launch();
  try {
    const only = (process.env.FLOWS || '').split(',').filter(Boolean);
    const all = { busy, email, planner, budgeter, failure, keyboard };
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
