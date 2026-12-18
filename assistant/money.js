/* Money: a plain personal budget tracker. See assistant/CONTRACT.md.
   Docs in list 'money': {kind:'income'|'expense', amount, date, category, note}
                      and {kind:'bill', name, amount, dayOfMonth, category, active, vendor?, cycle?:'monthly'|'yearly'|'weekly', nextDate?, source?:'manual'|'gmail'}.
   Pref 'money': {budgets:{category: monthlyLimit}, pay?}. Pref 'money.rules': {rules:[{t, k, label, cat}]}.
   All math is in integer cents, local dates only. Dates, amounts, bills and records come from core (PA.date, PA.money, PA.bills, PA.newEntry).
   Exports PA.moneySafeToday() -> {amount, daysLeft, left, bills} (dollars; amount may be negative) | null when there is no budget and no income. */
{ 'use strict';
  const h = PA.h, D = PA.date, B = PA.bills;
  const EXP = ['Housing', 'Bills & utilities', 'Groceries', 'Eating out', 'Transport', 'Shopping', 'Health', 'Fun', 'Subscriptions', 'Other'];
  const INC = ['Paycheck', 'Gift', 'Refund', 'Other income'];

  /* ---------- pure math (no DOM) ---------- */
  const C = v => PA.money.cents(v) || 0;           // stored amount (number or text) -> cents; junk counts as 0
  const ymOf = s => D.ym(s);
  const shiftYm = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + D.pad2(d.getMonth() + 1); };
  const dayIn = (ym, day) => ym + '-' + D.pad2(Math.min(Math.max(1, Math.floor(+day) || 1), D.dim(ym)));
  const monthEnd = ym => ym + '-' + D.pad2(D.dim(ym));
  // days left in the month, today included; 0 for past months
  const daysLeft = (ym, today) => { const cur = ymOf(today); return ym < cur ? 0 : ym > cur ? D.dim(ym) : D.dim(ym) - Number(today.slice(8, 10)) + 1; };
  // income/expense docs with a real date only: a doc without one would break sorting and formatting
  const isEntry = e => !!e && (e.kind === 'income' || e.kind === 'expense') && D.isYmd(e.date);
  function summarize(entries, budgets, ym, today) {
    const spent = Object.create(null);   // keyed by saved category names: no inherited keys like 'constructor'
    let income = 0, total = 0;
    for (const e of entries) {
      if (!isEntry(e) || ymOf(e.date) !== ym) continue;
      const c = C(e.amount);
      if (e.kind === 'income') income += c; else { total += c; spent[e.category] = (spent[e.category] || 0) + c; }
    }
    const budget = Object.create(null);
    let budgetTotal = 0, spentBudgeted = 0;
    for (const cat of Object.keys(budgets || {})) {
      const b = C(budgets[cat]);
      if (b > 0) { budget[cat] = b; budgetTotal += b; spentBudgeted += spent[cat] || 0; }
    }
    const left = budgetTotal - spentBudgeted, dl = daysLeft(ym, today);
    return { spent, budget, income, total, budgetTotal, spentBudgeted, left, daysLeft: dl,
      perDay: left > 0 && dl > 0 ? Math.floor(left / dl) : 0, net: income - total };
  }
  const monthTotals = (entries, ym, n) => Array.from({ length: n }, (_, i) => {
    const m = shiftYm(ym, i - n + 1);
    return { ym: m, c: entries.reduce((s, e) => s + (isEntry(e) && e.kind === 'expense' && ymOf(e.date) === m ? C(e.amount) : 0), 0) };
  });
  // average over the months since the first one with any spending (empty months before you started don't count)
  function histAvg(t) {
    const first = t.findIndex(x => x.c > 0);
    if (first < 0) return { avg: 0, n: 0 };
    const used = t.slice(first);
    return { avg: Math.round(used.reduce((s, x) => s + x.c, 0) / used.length), n: used.length };
  }
  const clip = (v, n) => PA.text.clean(v, n);
  const CYCLES = ['monthly', 'yearly', 'weekly'];
  // 'Safe to spend today' in cents: (left this month - unpaid bills due by month end) / days left, today included.
  // left = budget left when budgets are set, else income minus spending. null with neither.
  function safeToSpend(entries, bills, budgets, today) {
    const ym = ymOf(today), S = summarize(entries, budgets, ym, today);
    const avail = S.budgetTotal ? S.left : S.income ? S.net : null;
    if (avail == null || !S.daysLeft) return null;
    const due = B.dueSoon(bills, entries, D.dayDiff(today, monthEnd(ym)), today, { overdue: true }).filter(x => !x.paid);
    const billsC = due.reduce((t, x) => t + C(x.bill.amount), 0), rest = avail - billsC;
    return { cents: rest > 0 ? Math.floor(rest / S.daysLeft) : rest < 0 ? -Math.ceil(-rest / S.daysLeft) : 0, rest, daysLeft: S.daysLeft, avail, billsC, due };
  }
  // equivalents in integer cents
  const perCycle = c => ({ weekly: 'week', yearly: 'year' }[c] || 'mo');
  const monthlyCents = (c, cycle) => cycle === 'yearly' ? Math.round(c / 12) : cycle === 'weekly' ? Math.round(c * 52 / 12) : c;
  const yearlyCents = (c, cycle) => cycle === 'yearly' ? c : cycle === 'weekly' ? c * 52 : c * 12;
  const subsTotals = subs => ({ month: subs.reduce((t, b) => t + monthlyCents(C(b.amount), b.cycle), 0), year: subs.reduce((t, b) => t + yearlyCents(C(b.amount), b.cycle), 0) });
  // strict check of one Claude-extracted item; null when anything is off
  function cleanItem(r) {
    if (!r || typeof r !== 'object') return null;
    const vendor = typeof r.vendor === 'string' ? clip(r.vendor, 60) : '';
    const a = r.amount, nextDate = r.nextDate == null ? '' : r.nextDate;
    if (!vendor || typeof a !== 'number' || !(a > 0 && a < 100000) || Math.abs(a * 100 - Math.round(a * 100)) > 1e-6) return null;
    if (!CYCLES.includes(r.cycle) || !EXP.includes(r.category) || typeof nextDate !== 'string' || (nextDate && !D.isYmd(nextDate))) return null;
    return { vendor, amount: C(a) / 100, cycle: r.cycle, nextDate, category: r.category };
  }
  // valid items only, minus vendors already saved (case-insensitive) and repeats within the batch
  function cleanItems(raw, bills) {
    const seen = new Set(bills.map(b => String(b.vendor || b.name || '').trim().toLowerCase())), out = [];
    for (const r of Array.isArray(raw) ? raw : []) {
      const it = cleanItem(r), k = it && it.vendor.toLowerCase();
      if (it && !seen.has(k)) { seen.add(k); out.push(it); }
    }
    return out;
  }
  const NEEDS = { 'Housing': 45, 'Bills & utilities': 15, 'Groceries': 20, 'Transport': 12, 'Health': 8 };
  const WANTS = { 'Eating out': 30, 'Shopping': 30, 'Fun': 25, 'Subscriptions': 15 };
  // monthly income (cents) -> {category: cents} whole dollars, 50% needs / 30% wants; the other 20% is savings
  function split503020(income) {
    const out = {};
    for (const [pool, share] of [[NEEDS, 50], [WANTS, 30]]) for (const c of Object.keys(pool)) out[c] = Math.round(income * share * pool[c] / 10000 / 100) * 100;
    return { budgets: out, savings: income - Object.values(out).reduce((a, b) => a + b, 0) };
  }
  // last month's spending per category rounded up to the next $10
  const fromSpending = spent => Object.fromEntries(Object.entries(spent).filter(([, c]) => c > 0).map(([k, c]) => [k, Math.ceil(c / 1000) * 1000]));
  const csvCell = v => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s) || /^[=+\-@]/.test(s.trimStart())) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const toCsv = entries => ['Date,Type,Category,Amount,Note'].concat(entries.map(e =>
    [e.date, e.kind, e.category, (C(e.amount) / 100).toFixed(2), e.note].map(csvCell).join(','))).join('\n');

  /* ---------- pay schedule + learned category rules (pure) ---------- */
  const FREQS = { weekly: 'Weekly', biweekly: 'Every 2 weeks', 'twice-monthly': 'Twice a month', monthly: 'Monthly' };
  const MAX_RULES = 100, MIN_KEY = 3;
  // next pay date on or after `today`, from {freq, next}; '' when the setting is not usable
  function nextPayDate(pay, today) {
    if (!pay || !FREQS[pay.freq] || !D.isYmd(pay.next || '')) return '';
    const n = pay.next, step = pay.freq === 'weekly' ? 7 : 14;
    if (pay.freq === 'weekly' || pay.freq === 'biweekly') {
      if (n >= today) return n;
      return D.addDays(n, Math.ceil(D.dayDiff(n, today) / step) * step);
    }
    const d = Number(n.slice(8));
    const days = pay.freq === 'monthly' ? [d] : [d, d > 15 ? d - 15 : d + 15];
    for (let i = 0; i < 70; i++) {
      const x = D.addDays(today, i), ym = ymOf(x);
      if (days.some(k => dayIn(ym, k) === x)) return x;
    }
    return '';
  }
  // bills due from today up to the day before payday, and whether the money left covers them (cents)
  function paydayCheck(pay, bills, entries, avail, today) {
    const next = nextPayDate(pay, today);
    if (!next) return null;
    const gap = D.dayDiff(today, next);
    const due = gap >= 1 ? B.dueSoon(bills, entries, gap - 1, today).filter(x => !x.paid) : [];
    const need = due.reduce((t, x) => t + C(x.bill.amount), 0);
    return { next, gap, due, need, spare: avail == null ? null : avail - need };
  }
  const ruleKey = s => clip(s, 60).toLowerCase();
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // whole words only: 'bus' matches 'bus pass' but not 'business lunch'
  const hasWords = (text, k) => new RegExp('(^|[^\\p{L}\\p{N}])' + reEsc(k) + '($|[^\\p{L}\\p{N}])', 'u').test(text);
  // the rule whose key appears in `text` as whole words (longest key wins), or null
  function matchRule(rules, text) {
    const t = clip(text, 400).toLowerCase();
    if (!t) return null;
    let best = null;
    for (const r of rules) if (r && r.k && r.k.length >= MIN_KEY && (!best || r.k.length > best.k.length) && hasWords(t, r.k)) best = r;
    return best;
  }
  // add or replace a rule; keeps the newest MAX_RULES; keys under 3 characters are ignored
  function addRule(rules, type, text, cat) {
    const k = ruleKey(text);
    if (k.length < MIN_KEY || !EXP.includes(cat)) return rules;
    const out = rules.filter(r => !(r.t === type && r.k === k));
    out.push({ t: type, k, label: clip(text, 40), cat });
    return out.slice(-MAX_RULES);
  }
  const cleanRules = v => (Array.isArray(v && v.rules) ? v.rules : []).filter(r => r && (r.t === 'note' || r.t === 'vendor') && typeof r.k === 'string' && EXP.includes(r.cat))
    .map(r => ({ t: r.t, k: ruleKey(r.k), label: clip(r.label || r.k, 40), cat: r.cat })).filter(r => r.k.length >= MIN_KEY).slice(-MAX_RULES);

  /* ---------- formatting ---------- */
  const $c = c => PA.money(c / 100);
  const short = c => PA.money.fmt(c / 100, { short: true });
  const MF = {};
  const monthName = (ym, long = true) => (MF[long] ||= new Intl.DateTimeFormat(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short' }))
    .format(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1));
  const DF_SHORT = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }), DF_MON = new Intl.DateTimeFormat(undefined, { month: 'short' });
  const ordinal = n => { const v = n % 100; return n + (['th', 'st', 'nd', 'rd'][(v - 20) % 10] || ['th', 'st', 'nd', 'rd'][v] || 'th'); };
  const when = n => n < 0 ? 'overdue' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
  const dayLabel = (d, today) => d === today ? 'Today' : d === D.addDays(today, -1) ? 'Yesterday' : PA.fmtDate(d);

  /* ---------- data access ---------- */
  const load = () => {
    const all = PA.store.all('money');
    return { entries: all.filter(isEntry), bills: all.filter(x => x && x.kind === 'bill'), budgets: PA.store.pref('money').budgets || {} };
  };
  const changed = () => { PA.emit('money:changed'); PA.refreshBadges(); };
  const putEntry = o => { const r = PA.store.put('money', o); changed(); return r; };
  const delDoc = id => { PA.store.del('money', id); changed(); };
  // delete with a toast Undo that puts the exact record back (same id and created)
  const delWithUndo = (rec, what) => {
    delDoc(rec.id);
    PA.sound?.('delete');
    PA.toast(`${what} deleted.`, { action: { label: 'Undo', onClick: () => { PA.store.put('money', rec); changed(); PA.sound?.('undo'); PA.toast(`${what} restored.`); } } });
  };
  const getRules = () => cleanRules(PA.store.pref('money.rules'));
  // returns true when a new rule was saved
  const learn = (type, text, cat) => {
    const cur = getRules(), next = addRule(cur, type, text, cat);
    if (JSON.stringify(next) === JSON.stringify(cur)) return false;
    PA.store.setPref('money.rules', { rules: next });
    return true;
  };
  const forgetRule = r => PA.store.setPref('money.rules', { rules: getRules().filter(x => !(x.t === r.t && x.k === r.k)) });
  const getPay = () => { const p = PA.store.pref('money').pay; return p && FREQS[p.freq] && D.isYmd(p.next || '') && C(p.amount) > 0 ? p : null; };
  const markPaid = (b, due) => {
    const rec = putEntry(PA.newEntry({ kind: 'expense', amount: C(b.amount) / 100, date: B.paidDate(b, due), category: b.category, note: b.name }));
    PA.sound?.('complete'); PA.haptic?.('light');
    PA.toast(`${b.name} marked paid.`, rec && rec.id ? { action: { label: 'Undo', onClick: () => { delDoc(rec.id); PA.sound?.('undo'); } } } : undefined);
  };

  /* ---------- form helpers ---------- */
  let uidn = 0;
  const field = (label, input) => { const id = 'mn' + (++uidn); input.id = id; return h('div', { class: 'mn-field' }, h('label', { htmlFor: id, text: label }), input); };
  const setOptions = (sel, list, val) => sel.replaceChildren(...list.map(c => h('option', { value: c, text: c, selected: c === val })));
  const catSelect = (list, val) => { const s = h('select'); setOptions(s, list, val); return s; };
  const catsFor = k => k === 'income' ? INC : EXP;
  const amt = e => $c(C(e.amount));
  const toInput = c => (c / 100).toFixed(2);
  const errBox = () => h('p', { class: 'small accent', role: 'alert', style: 'margin:0;min-height:0' });
  const showErr = (box, input, msg) => { box.textContent = msg || ''; if (msg) { input.setAttribute('aria-invalid', 'true'); PA.sound?.('error'); PA.fx?.shake(input); } else input.removeAttribute('aria-invalid'); };
  const kindToggle = (get, set) => {
    const b = k => h('button', { type: 'button', class: k === 'expense' ? 'exp' : 'inc', text: k === 'expense' ? 'Expense' : 'Income', onclick: () => { set(k); sync(); } });
    const be = b('expense'), bi = b('income');
    const sync = () => { for (const [x, k] of [[be, 'expense'], [bi, 'income']]) x.setAttribute('aria-pressed', get() === k); };
    sync();
    return h('div', { class: 'seg mn-seg', role: 'group', attrs: { 'aria-label': 'Entry type' } }, be, bi);
  };
  const actionRow = (...kids) => h('div', { class: 'row mn-actions' }, ...kids);

  /* ---------- modals ---------- */
  function entryModal(e) {
    let kind = e.kind;
    const amount = h('input', { type: 'text', value: toInput(C(e.amount)), attrs: { inputmode: 'decimal', autocomplete: 'off' } });
    const cat = catSelect(catsFor(kind), e.category);
    const date = h('input', { type: 'date', value: e.date });
    const note = h('input', { type: 'text', value: e.note || '', maxLength: 120 });
    const err = errBox();
    const toggle = kindToggle(() => kind, k => { kind = k; setOptions(cat, catsFor(k)); });
    const m = PA.modal(h('h3', { text: 'Edit entry' }), h('form', { class: 'mn-form', onsubmit: ev => {
      ev.preventDefault();
      const p = PA.money.parse(amount.value);
      showErr(err, amount, p.err);
      if (p.err) return amount.focus();
      if (!D.isYmd(date.value)) { showErr(err, date, 'Pick a date.'); return date.focus(); }
      const n = note.value.trim();
      putEntry(PA.newEntry({ ...e, kind, amount: p.c / 100, category: cat.value, date: date.value, note: n }));
      if (kind === 'expense' && cat.value !== e.category && n && learn('note', n, cat.value)) PA.toast(`From now on, "${clip(n, 24)}" goes under ${cat.value}.`);
      m.close();
    } }, toggle, field('Amount', amount), err, h('div', { class: 'mn-fields' }, field('Category', cat), field('Date', date)), field('Note', note),
      actionRow(h('button', { class: 'primary', type: 'submit', text: 'Save' }), h('button', { type: 'button', text: 'Cancel', onclick: () => m.close() }),
        h('button', { type: 'button', class: 'danger mn-push', text: 'Delete', onclick: async () => {
          m.close();
          if (await PA.confirm('Delete this entry? Your totals will update.', 'Delete')) delWithUndo(e, 'Entry');
        } }))));
  }
  function billModal(b) {
    b = b || { name: '', amount: '', dayOfMonth: 1, category: 'Bills & utilities', active: true };
    const name = h('input', { type: 'text', value: b.name, maxLength: 60 });
    const amount = h('input', { type: 'text', value: b.amount === '' ? '' : toInput(C(b.amount)), attrs: { inputmode: 'decimal', placeholder: '0.00', autocomplete: 'off' } });
    const day = h('input', { type: 'number', value: b.dayOfMonth, min: 1, max: 31, step: 1, attrs: { title: '31 uses the last day of shorter months' } });
    const vendor = h('input', { type: 'text', value: b.vendor || '', maxLength: 60, attrs: { placeholder: 'Optional' } });
    const cycle = h('select');
    setOptions(cycle, ['Monthly', 'Yearly', 'Weekly'], CYCLES.includes(b.cycle) ? b.cycle[0].toUpperCase() + b.cycle.slice(1) : 'Monthly');
    const nextDate = h('input', { type: 'date', value: D.isYmd(b.nextDate || '') ? b.nextDate : '' });
    const dayField = field('Due day', day), nextField = field('Next date', nextDate);
    const syncCycle = () => { const c = cycle.value; dayField.hidden = c !== 'Monthly'; nextField.hidden = c === 'Monthly'; };
    cycle.addEventListener('change', syncCycle);
    const cat = catSelect(EXP, b.category);
    const active = h('input', { type: 'checkbox', checked: b.active !== false });
    const err = errBox();
    syncCycle();
    const m = PA.modal(h('h3', { text: b.id ? 'Edit bill' : 'Add bill' }), h('form', { class: 'mn-form', onsubmit: ev => {
      ev.preventDefault();
      if (!name.value.trim()) { showErr(err, name, 'Give the bill a name.'); return name.focus(); }
      showErr(err, name, '');
      const p = PA.money.parse(amount.value);
      showErr(err, amount, p.err);
      if (p.err) return amount.focus();
      const cy = cycle.value.toLowerCase();
      let d = Math.floor(+day.value) || 1, nd = '';
      if (cy === 'monthly' && !(d >= 1 && d <= 31)) { showErr(err, day, 'Due day must be 1 to 31.'); return day.focus(); }
      if (cy !== 'monthly') {
        if (!D.isYmd(nextDate.value)) { showErr(err, nextDate, 'Pick the next date.'); return nextDate.focus(); }
        nd = nextDate.value; d = Number(nd.slice(8));
      }
      showErr(err, nextDate, '');
      putEntry({ ...b, kind: 'bill', name: clip(name.value, 60), vendor: clip(vendor.value, 60), amount: p.c / 100, dayOfMonth: d, cycle: cy, nextDate: nd, category: cat.value, active: active.checked });
      m.close();
    } }, field('Name', name), h('div', { class: 'mn-fields' }, field('Amount', amount), field('Cycle', cycle)), dayField, nextField, err,
      h('div', { class: 'mn-fields' }, field('Category', cat), field('Vendor', vendor)),
      h('div', { class: 'row' }, active, h('label', { htmlFor: (active.id = 'mn' + (++uidn)), text: 'Active' })),
      actionRow(
        h('button', { class: 'primary', type: 'submit', text: 'Save' }),
        h('button', { type: 'button', text: 'Cancel', onclick: () => m.close() }),
        b.id && h('button', { type: 'button', class: 'danger mn-push', text: 'Delete', onclick: async () => {
          m.close();
          if (await PA.confirm(`Delete the bill "${b.name}"? Payments you already logged stay in your history.`, 'Delete')) delWithUndo(b, 'Bill');
        } }))));
  }
  // small sheet for a bill picked in the Upcoming row
  function billSheet(x) {
    const b = x.bill, today = D.today();
    const m = PA.modal(h('h3', { text: b.name }),
      h('p', { class: 'mn-sheet-amt', text: amt(b) }),
      h('p', { class: 'muted', style: 'margin:0 0 14px', text: (x.date < today ? 'Was due ' : 'Due ') + PA.fmtDate(x.date) + ' · ' + b.category + (b.cycle && b.cycle !== 'monthly' ? ' · every ' + perCycle(b.cycle) : '') }),
      actionRow(
        h('button', { class: 'primary', type: 'button', text: 'Mark paid', onclick: () => { m.close(); markPaid(b, x.date); } }),
        h('button', { type: 'button', text: 'Edit bill', onclick: () => { m.close(); billModal(b); } })));
  }
  function budgetsModal(focusCat) {
    const cur = PA.store.pref('money').budgets || {};
    const inputs = EXP.map(c => h('input', { type: 'text', value: C(cur[c]) > 0 ? toInput(C(cur[c])) : '', attrs: { inputmode: 'decimal', placeholder: 'No budget', autocomplete: 'off' } }));
    const err = errBox();
    const fill = (b, note) => { EXP.forEach((c, i) => { inputs[i].value = b[c] > 0 ? toInput(b[c]) : ''; }); sugNote.textContent = note; };
    const sugNote = h('p', { class: 'small muted', style: 'margin:0', attrs: { 'aria-live': 'polite' } });
    const income = h('input', { type: 'text', attrs: { inputmode: 'decimal', placeholder: 'Monthly income', autocomplete: 'off' } });
    const sugErr = errBox();
    const suggest = h('div', { class: 'mn-suggest' },
      h('strong', { text: 'Suggest a starting budget' }),
      h('div', { class: 'row' }, h('button', { type: 'button', text: "From last month's spending", onclick: () => {
        const last = shiftYm(ymOf(D.today()), -1), S = summarize(load().entries, {}, last, D.today()), b = fromSpending(S.spent);
        showErr(sugErr, income, '');
        if (!Object.keys(b).length) return fill({}, `No spending recorded in ${monthName(last)} to base it on.`);
        fill(b, `Filled from ${monthName(last)} spending, rounded up to $10. Edit, then save.`);
      } })),
      h('div', { class: 'row', style: 'align-items:flex-end' }, field('Or from monthly income (50/30/20)', income), h('button', { type: 'button', text: 'Suggest', onclick: () => {
        const p = PA.money.parse(income.value);
        showErr(sugErr, income, p.err);
        if (p.err) return income.focus();
        const r = split503020(p.c);
        fill(r.budgets, `50% needs, 30% wants. Put about ${$c(r.savings)} (20%) aside as savings. Edit, then save.`);
      } })), sugErr, sugNote);
    const m = PA.modal(h('h3', { text: 'Edit budgets' }), h('p', { class: 'muted small', text: 'Monthly limit per category. Leave blank for no budget.' }), suggest,
      h('form', { class: 'mn-form', onsubmit: ev => {
        ev.preventDefault();
        const out = {};
        for (let i = 0; i < EXP.length; i++) {
          const v = inputs[i].value.trim();
          if (!v) { showErr(err, inputs[i], ''); continue; }
          const p = PA.money.parse(v);
          if (p.err) { showErr(err, inputs[i], `${EXP[i]}: ${p.err}`); return inputs[i].focus(); }
          out[EXP[i]] = p.c / 100;
        }
        PA.store.setPref('money', { ...PA.store.pref('money'), budgets: out });
        changed(); m.close(); PA.sound?.('toggle'); PA.toast('Budgets saved.');
      } }, h('div', { class: 'mn-fields' }, EXP.map((c, i) => field(c, inputs[i]))), err,
        h('div', { class: 'row mn-sticky' },
          h('button', { class: 'primary', type: 'submit', text: 'Save budgets' }), h('button', { type: 'button', text: 'Cancel', onclick: () => m.close() }))));
    const i = EXP.indexOf(focusCat);
    if (i >= 0) setTimeout(() => inputs[i].focus(), 30);
  }
  function payModal() {
    const cur = getPay() || {};
    const amount = h('input', { type: 'text', value: cur.amount ? toInput(C(cur.amount)) : '', attrs: { inputmode: 'decimal', placeholder: '0.00', autocomplete: 'off' } });
    const freq = h('select'); freq.replaceChildren(...Object.entries(FREQS).map(([k, v]) => h('option', { value: k, text: v, selected: k === (cur.freq || 'biweekly') })));
    const next = h('input', { type: 'date', value: cur.next || '' });
    const err = errBox();
    const m = PA.modal(h('h3', { text: 'Pay schedule' }), h('p', { class: 'muted small', text: 'Used to check your bills against the money left before payday.' }),
      h('form', { class: 'mn-form', onsubmit: ev => {
        ev.preventDefault();
        const p = PA.money.parse(amount.value);
        showErr(err, amount, p.err);
        if (p.err) return amount.focus();
        if (!D.isYmd(next.value)) { showErr(err, next, 'Pick your next pay date.'); return next.focus(); }
        PA.store.setPref('money', { ...PA.store.pref('money'), pay: { amount: p.c / 100, freq: freq.value, next: next.value } });
        m.close(); PA.sound?.('toggle'); PA.toast('Pay schedule saved.');
      } }, field('Pay amount', amount), field('How often', freq), field('Next pay date', next), err,
        actionRow(h('button', { class: 'primary', type: 'submit', text: 'Save pay schedule' }), h('button', { type: 'button', text: 'Cancel', onclick: () => m.close() }),
          cur.next && h('button', { type: 'button', class: 'danger mn-push', text: 'Remove', onclick: () => {
            const { pay, ...rest } = PA.store.pref('money'); PA.store.setPref('money', rest); m.close(); PA.toast('Pay schedule removed.');
          } }))));
  }
  async function copyCsv() {
    const csv = toCsv(load().entries.sort((a, b) => String(b.date).localeCompare(String(a.date))));
    try { await navigator.clipboard.writeText(csv); PA.toast('Copied. Paste it into a spreadsheet.'); return; } catch {}
    const ta = h('textarea', { readOnly: true, value: csv, attrs: { 'aria-label': 'Spreadsheet text' } });
    PA.modal(h('h3', { text: 'Copy for a spreadsheet' }), h('p', { class: 'muted small', text: 'Select all of this text, copy it, then paste it into a spreadsheet.' }), ta);
    setTimeout(() => { ta.focus(); ta.select(); }, 20);
  }

  /* ---------- look: styles, icons, count-up ---------- */
  const CSS = `
.mn{--k:var(--green);--kt:var(--green-t);--kx:var(--green-x)}
.mn-ic{display:inline-grid;place-items:center;flex:none;width:40px;height:40px;border-radius:14px;background:var(--kt,var(--ct));color:var(--kx,var(--cx))}
.mn-ic.sm{width:36px;height:36px;border-radius:12px}
.mn-ic.round{border-radius:50%}
.mn-card{padding:18px}
.mn-card>h3{margin-bottom:12px}
.mn-card>h3 .mn-h3x{margin-left:auto;font-size:13px;font-weight:600;color:var(--muted)}
.mn-field{display:grid;gap:4px;align-content:start;min-width:0}
.mn-field>label{font-size:13px;font-weight:600;color:var(--muted)}
.mn-form{display:grid;gap:12px}
.mn-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px}
#view-money select,#modal-body select{min-height:44px}
.mn-actions .mn-push{margin-left:auto}
.mn-sticky{position:sticky;bottom:-20px;background:var(--card);border-top:1px solid var(--line);margin:0 -20px -20px;padding:12px 20px}
.mn-suggest{display:grid;gap:8px;background:var(--card2);border-radius:16px;padding:14px;margin-bottom:12px}
.mn-suggest button,.mn-suggest input{background:var(--card);min-height:44px}
.mn-sheet-amt{margin:0;font-size:34px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.mn-hero{position:relative;overflow:hidden;background:var(--ct);padding:22px 20px 18px;box-shadow:none}
.mn-hero::before{content:"";position:absolute;right:-60px;top:-70px;width:220px;height:220px;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--c) 28%,transparent),transparent 68%);pointer-events:none}
.mn-hero>*{position:relative}
.mn-hero-top{display:flex;align-items:center;justify-content:space-between;gap:16px}
.mn-hero-top>div:first-child{min-width:0}
.mn-eyebrow{margin:0 0 4px;font-size:13px;font-weight:700;letter-spacing:.01em;color:var(--cx)}
.mn-num{margin:0;font-size:clamp(40px,11vw,56px);font-weight:800;line-height:1;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.mn-num.neg{color:var(--dangerx)}
.mn-safe{display:inline-flex;align-items:center;gap:6px;margin:10px 0 0;padding:0 12px 0 10px;min-height:44px;border-radius:999px;background:var(--card);color:var(--ink);font-size:14px;font-weight:600;box-shadow:var(--sh1);text-align:left;line-height:1.2}
.mn-safe:hover{background:var(--card)}
.mn-safe b{font-weight:800;color:var(--cx);font-variant-numeric:tabular-nums}
.mn-safe.neg b{color:var(--dangerx)}
.mn-safe svg{flex:none;color:var(--muted);transition:transform .2s var(--ease)}
.mn-safe[aria-expanded=true] svg{transform:rotate(180deg)}
.mn-math{margin:8px 0 0;font-size:13px;font-weight:600;color:var(--cx);max-width:44ch}
.mn-say{margin:8px 0 0;font-size:14px;font-weight:600;color:var(--cx)}
.mn-say.neg{color:var(--dangerx)}
.mn-hero .ring{filter:none}
.mn-hero .ring-track{stroke:color-mix(in srgb,var(--c) 18%,transparent)}
.mn-hero .ring.over .ring-fill,.mn-today .ring.over .ring-fill{stroke:var(--danger)}
.mn-hero .ring.over .ring-track,.mn-today .ring.over .ring-track{stroke:var(--dangert)}
.mn-hero .ring-l{font-size:17px;font-weight:800}
.mn-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:16px}
.mn-stat{background:var(--card);border-radius:14px;padding:10px 12px;box-shadow:var(--sh1);min-width:0}
.mn-stat small{display:block;font-size:12px;font-weight:600;color:var(--muted)}
.mn-stat b{display:block;font-size:clamp(13px,3.7vw,16px);white-space:nowrap;font-weight:800;letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.mn-line{margin:12px 0 0;font-size:13px;color:var(--muted)}
.mn-setup{display:flex;flex-direction:column;align-items:flex-start;gap:10px}
.mn-setup h3{margin:0;font-size:clamp(26px,7vw,34px);font-weight:800;letter-spacing:-.02em}
.mn-setup .row .chip{background:var(--card)}
.mn-up{margin:16px 0 0}
.mn-up-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0 2px 8px}
.mn-up-h h3{margin:0;font-size:16px;font-weight:800}
.mn-up-h span{font-size:13px;font-weight:600;color:var(--muted)}
.mn-up-row{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;padding:2px 2px 8px;margin:0 -2px;scrollbar-width:none}
.mn-up-row::-webkit-scrollbar{display:none}
.mn-up-row>div{flex:none;display:flex}
@media (hover:hover) and (pointer:fine){.mn-up-row{scrollbar-width:thin}.mn-up-row::-webkit-scrollbar{display:block;height:6px}}
.mn-up-card{flex:0 0 auto;width:148px;scroll-snap-align:start;display:grid;gap:6px;justify-items:start;justify-content:stretch;align-content:start;text-align:left;padding:12px;min-height:112px;border-radius:18px;background:var(--card);box-shadow:var(--sh1),var(--sh1b);font-weight:600;line-height:1.2}
.mn-up-card:hover{background:var(--card)}
.mn-up-card .nm{font-size:14px;font-weight:700;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mn-up-card .v{font-size:18px;font-weight:800;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.mn-up-card .w{font-size:12px;font-weight:700;color:var(--muted)}
.mn-up-card.soon .w{color:light-dark(#8a5a00,#ffcf70)}
.mn-up-card.overdue .w{color:var(--dangerx)}
.mn-cols{display:grid;gap:16px;margin-top:16px;align-items:start}
.mn-col-a,.mn-col-b{display:grid;gap:16px;min-width:0}
@media (min-width:900px){.mn-cols{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}}
.mn-cats{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.mn-cat{display:flex;gap:12px;align-items:center;padding:6px 0;min-height:56px}
.mn-cat .body{flex:1 1 0;display:grid;gap:7px;min-width:0}
.mn-cat .top{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}
.mn-cat .nm{font-weight:700}
.mn-cat .amt{font-size:13px;color:var(--muted);font-weight:600;font-variant-numeric:tabular-nums}
.mn-cat .amt.over{color:var(--dangerx);font-weight:700}
.mn-cat .meter{height:8px}
.mn-cat .meter>i{background:var(--k,var(--c));transform-origin:left;animation:mn-grow .6s var(--ease) both}
.mn-cat .meter>i.warn{background:var(--warn)}
.mn-cat .meter>i.red{background:repeating-linear-gradient(135deg,var(--danger) 0 5px,color-mix(in srgb,var(--danger) 55%,var(--card)) 5px 9px)}
@keyframes mn-grow{from{transform:scaleX(0)}}
.mn-tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.mn-tile{border-radius:18px;padding:14px;background:var(--ct);display:grid;gap:6px;align-content:start}
.mn-tile.out{background:var(--card2)}
.mn-tile .lb{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;color:var(--muted)}
.mn-tile .v{font-size:clamp(18px,5vw,24px);font-weight:800;letter-spacing:-.02em;line-height:1.1;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.mn-net{margin:12px 0 0;padding:10px 14px;border-radius:14px;background:var(--card2);font-weight:700;display:flex;justify-content:space-between;gap:8px}
.mn-net .neg{color:var(--dangerx)}.mn-net .pos{color:var(--cx)}
.mn-bills{list-style:none;margin:0;padding:0}
.mn-bill{display:flex;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line);min-height:64px}
.mn-bill:last-child{border-bottom:0}
.mn-date{flex:none;width:44px;height:48px;border-radius:14px;background:var(--card2);display:grid;place-content:center;text-align:center;line-height:1.05}
.mn-date b{font-size:17px;font-weight:800}.mn-date small{font-size:11px;font-weight:700;text-transform:uppercase;color:var(--muted)}
.mn-bill.soon .mn-date{background:var(--ct);color:var(--cx)}.mn-bill.soon .mn-date small{color:var(--cx)}
.mn-bill.overdue .mn-date{background:var(--dangert);color:var(--dangerx)}.mn-bill.overdue .mn-date small{color:var(--dangerx)}
.mn-bill .open{flex:1 1 0;min-width:0;display:grid;gap:3px;justify-items:start;text-align:left;padding:4px 0;background:none;border-radius:10px;font-weight:500;line-height:1.25}
.mn-bill .open:hover{background:none;box-shadow:none}
.mn-bill .nm{font-weight:700;overflow-wrap:anywhere}
.mn-bill .meta{font-size:13px;color:var(--muted)}
.mn-bill .side{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:none}
.mn-bill .side button{min-height:44px;padding:0 12px;font-size:14px}
.mn-chip{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--card2);color:var(--muted);white-space:nowrap}
.mn-chip.soon{background:color-mix(in srgb,var(--warn) 22%,var(--card));color:light-dark(#8a5a00,#ffcf70)}
.mn-chip.overdue{background:var(--dangert);color:var(--dangerx)}
.mn-chip.paid{background:var(--ct);color:var(--cx)}
.mn-subs{border-radius:18px;padding:14px;background:var(--indigo-t);display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:6px}
.mn-subs small{display:block;font-size:12.5px;font-weight:700;color:var(--indigo-x)}
.mn-subs b{display:block;font-size:clamp(24px,6.5vw,32px);font-weight:800;letter-spacing:-.02em;line-height:1.15}
.mn-sub{display:flex;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--line);min-height:56px}
.mn-sub:last-child{border-bottom:0}
.mn-sub .nm{flex:1 1 0;font-weight:600;overflow-wrap:anywhere}
.mn-sub .pr{font-size:13px;font-weight:600;text-align:right;font-variant-numeric:tabular-nums}
.mn-sub .pr small{display:block;color:var(--muted);font-weight:500}
.mn-hist{display:grid;gap:8px}
.mn-plot{position:relative;display:grid;grid-template-columns:repeat(6,1fr);gap:8px;align-items:end;height:150px;padding-top:22px;border-bottom:1px solid var(--line)}
.mn-colb{position:relative;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px;padding:0;min-height:0;border-radius:10px 10px 0 0;background:none;font:inherit}
.mn-colb:hover{background:none;box-shadow:none}
.mn-colb .v{font-size:11.5px;font-weight:700;color:var(--muted);line-height:1}
.mn-colb.cur .v{color:var(--ink)}
.mn-colb .bar{width:min(100%,40px);border-radius:8px 8px 0 0;background:color-mix(in srgb,var(--c) 40%,var(--card));transform-origin:bottom;animation:mn-rise .6s var(--ease) both;transition:filter .16s}
.mn-colb.cur .bar{background:var(--c)}
.mn-colb:hover .bar,.mn-colb[aria-pressed=true] .bar{filter:brightness(.9)}
@keyframes mn-rise{from{transform:scaleY(0)}}
.mn-avg{position:absolute;left:0;right:0;border-top:2px dashed color-mix(in srgb,var(--muted) 55%,transparent);pointer-events:none}
.mn-avg span{position:absolute;right:0;top:-19px;font-size:11px;font-weight:700;color:var(--muted);background:var(--card);padding:0 4px;border-radius:6px}
.mn-labels{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;text-align:center;font-size:12.5px;font-weight:600;color:var(--muted)}
.mn-labels .cur{color:var(--ink);font-weight:800}
.mn-tip{margin:0;padding:8px 12px;border-radius:12px;background:var(--card2);font-size:13px;font-weight:600;min-height:36px;display:flex;align-items:center}
.mn-addbar{display:grid;gap:10px}
.mn-addbar .l1{display:flex;gap:8px;align-items:stretch}
.mn-amt{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:2px;background:var(--card2);border-radius:14px;padding:0 12px}
.mn-amt .cur{font-size:22px;font-weight:800;color:var(--muted)}
.mn-amt input{flex:1 1 0;min-width:0;min-height:52px;padding:0 4px;background:none;font-size:26px;font-weight:800;letter-spacing:-.02em;width:100%;font-variant-numeric:tabular-nums}
.mn-amt input:focus{outline:none;box-shadow:none}
.mn-amt:focus-within{outline:2px solid var(--c);box-shadow:0 0 0 4px var(--ct)}
.mn-addbar .l1 .primary{min-height:52px;min-width:76px;border-radius:14px;font-size:16px}
.mn-addbar .l2{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,1fr);gap:8px}
.mn-addbar .l2 select,.mn-addbar .l2 input{width:100%;padding:8px 12px;font-size:15px}
.mn-addbar .mn-field>label{font-size:12px}
@media (max-width:260px){.mn-addbar .l1{flex-wrap:wrap}.mn-addbar .l1>*{flex:1 1 100%}.mn-addbar .l2{grid-template-columns:1fr}}
@media (max-width:520px){.mn-addbar .l2{grid-template-columns:1fr 1fr}.mn-addbar .l2>.mn-field:last-child{grid-column:1/-1}}
.mn-seg{display:flex;width:100%}.mn-seg>button{flex:1 1 0}
.mn-addbar .mn-seg{width:auto;align-self:start}.mn-addbar .mn-seg>button{min-height:44px;padding:0 16px;font-size:14px}
.mn-addbar .mn-seg{min-height:0}
.mn-seg>button[aria-pressed=true].exp{color:var(--dangerx)}.mn-seg>button[aria-pressed=true].inc{color:var(--cx)}
.mn-addhead{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.mn-addhead h3{margin:0;font-size:17px;display:flex;align-items:center;gap:10px}
.mn-days{list-style:none;margin:0;padding:0}
.mn-day{padding:0}
.mn-dayh{display:flex;justify-content:space-between;gap:8px;margin:14px 0 2px;padding:0 2px;font-size:12.5px;font-weight:700;letter-spacing:.02em;color:var(--muted);text-transform:uppercase}
.mn-day:first-child .mn-dayh{margin-top:2px}
.mn-dayh span:last-child{font-variant-numeric:tabular-nums;text-transform:none;letter-spacing:0}
.mn-rows{list-style:none;margin:0;padding:0}
.mn-rows>li{border-bottom:1px solid var(--line)}
.mn-rows>li:last-child{border-bottom:0}
.mn-row{display:flex;align-items:center;gap:12px;width:100%;min-height:60px;padding:8px 6px;margin:0 -6px;width:calc(100% + 12px);border-radius:14px;background:none;text-align:left;font-weight:500;line-height:1.25}
.mn-row:hover{background:var(--card2);box-shadow:none}
.mn-row .tx{flex:1 1 0;min-width:0;display:grid;gap:2px}
.mn-row .t{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mn-row .m{font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mn-row .a{flex:none;font-weight:700;font-variant-numeric:tabular-nums}
.mn-row .a.pos{color:var(--cx)}
.mn-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.mn-search{margin:0 0 6px}
.mn-search input{width:100%}
.mn-empty{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:var(--card2);color:var(--muted);font-size:14px;font-weight:500}
.mn-start{text-align:center;display:flex;flex-direction:column;align-items:center;gap:10px;padding:26px 20px 24px;background:var(--ct);box-shadow:none}
.mn-start svg.art{width:min(220px,70%);height:auto}
.mn-start h3{font-size:24px;font-weight:800;margin:0}
.mn-start p{max-width:36ch}
.mn-start .row{justify-content:center}
.mn-pay-head{margin:0;font-size:clamp(18px,5vw,22px);font-weight:800;letter-spacing:-.01em}
.mn-pay-line{margin:6px 0 0;font-weight:600;color:var(--cx)}
.mn-pay-line.bad{color:var(--dangerx)}
.mn-pay-bills{margin:8px 0 0;padding-left:18px;font-size:14px;color:var(--muted)}
.mn-rules{display:flex;flex-wrap:wrap;gap:6px}
.mn-noentries{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;padding:14px 8px 8px}
.mn-hactions{display:flex;align-items:center;gap:8px;flex-wrap:nowrap}
.mn-hactions>button{white-space:nowrap;flex:none}
@media(max-width:480px){.head:has(.mn-hactions){flex-direction:column;align-items:stretch}.mn-hactions{justify-content:space-between}.mn-hactions .mn-more{margin-left:auto}}
@media(max-width:260px){.mn-hactions{flex-wrap:wrap}}
.mn-mnav{display:flex;align-items:center;gap:2px;background:var(--card);border-radius:999px;padding:3px;box-shadow:var(--sh1)}
.mn-mnav button.icon{min-height:44px;min-width:44px;padding:0;background:none}
.mn-more{position:relative}
.mn-more>button.icon{width:46px;min-width:46px;padding:0;border-radius:50%;background:var(--card);box-shadow:var(--sh1)}
.mn-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:40;min-width:240px;display:grid;gap:2px;padding:6px;border-radius:18px;background:var(--card);box-shadow:var(--sh2)}
.mn-menu[hidden]{display:none}
.mn-menu button{justify-content:flex-start;gap:12px;min-height:46px;padding:0 12px;border-radius:12px;background:none;font-weight:600;white-space:nowrap}
.mn-menu button:hover,.mn-menu button:focus-visible{background:var(--card2);box-shadow:none}
.mn-menu button svg{color:var(--muted)}
.mn-today{display:grid;gap:12px}
.mn-today .top{display:flex;align-items:center;gap:14px}
.mn-today .big{font-size:36px}
.mn-today form{display:flex;gap:8px;flex-wrap:wrap}
.mn-today form>input{flex:1 1 110px}
@media (prefers-reduced-motion:reduce){.mn-cat .meter>i,.mn-colb .bar{animation:none}}
`;
  const injectCss = () => {
    if (document.getElementById('mn-css')) return;
    const s = document.createElement('style'); s.id = 'mn-css'; s.textContent = CSS; document.head.append(s);
  };
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (t, a, ...k) => { const e = document.createElementNS(NS, t); for (const x in a) e.setAttribute(x, a[x]); e.append(...k); return e; };
  // category icons drawn here (line style like icons.js: 24 grid, stroke currentColor)
  const CAT_PATHS = {
    'Bills & utilities': ['M13 2.5 5.5 13.2h5.6l-1 8.3 7.4-10.7h-5.6z'],
    'Groceries': ['M3 4h2.2l2.1 10.3a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.2L20.6 8H6', 'M9.5 20.2h.01', 'M17 20.2h.01'],
    'Eating out': ['M7 3v7.5', 'M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3', 'M7 10v11', 'M17.5 21V3c-2.3 1.4-3.5 4.2-3.5 7.6V13h3.5'],
    'Transport': ['M5 17v-5l1.7-4.6A2 2 0 0 1 8.6 6h6.8a2 2 0 0 1 1.9 1.4L19 12v5', 'M4 12h16', 'M5 17h14', 'M7.5 17v2', 'M16.5 17v2', 'M7.5 14.5h.01', 'M16.5 14.5h.01'],
    'Shopping': ['M5.5 8h13l-1 12.5h-11z', 'M9 10.5V7a3 3 0 0 1 6 0v3.5'],
    'Health': ['M12 20s-7.5-4.4-7.5-10.1A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.5C19.5 15.6 12 20 12 20z', 'M8 12h2l1-2 2 4 1-2h2'],
    'Fun': ['M4 7.5h16V10a2 2 0 0 0 0 4v2.5H4V14a2 2 0 0 0 0-4z', 'M14.5 7.5v2', 'M14.5 11v2', 'M14.5 14.5v2'],
    'Other': ['M6.5 12h.01', 'M12 12h.01', 'M17.5 12h.01'],
    'Paycheck': ['M4 8h16v11H4z', 'M9 8V6.2A1.2 1.2 0 0 1 10.2 5h3.6A1.2 1.2 0 0 1 15 6.2V8', 'M4 13h16'],
    'Gift': ['M4.5 9.5h15v4h-15z', 'M6 13.5V20h12v-6.5', 'M12 9.5V20', 'M12 9.5C10.5 6 7 5.5 7 7.8 7 9 9.5 9.5 12 9.5zM12 9.5C13.5 6 17 5.5 17 7.8 17 9 14.5 9.5 12 9.5z'],
    'Other income': ['M12 5v14', 'M5 12h14'],
  };
  const CAT_ICON = { 'Housing': 'home', 'Subscriptions': 'repeat', 'Refund': 'undo' };
  const catIcon = (c, size) => {
    const p = CAT_PATHS[c];
    if (!p) return PA.icon(CAT_ICON[c] || 'pie', size);
    return svgEl('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': c === 'Other' ? 3 : 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
      ...p.map(d => svgEl('path', { d })));
  };
  const HUE = { 'Housing': 'blue', 'Bills & utilities': 'sun', 'Groceries': 'green', 'Eating out': 'rose', 'Transport': 'teal', 'Shopping': 'indigo',
    'Health': 'rose', 'Fun': 'sun', 'Subscriptions': 'indigo', 'Other': 'blue', 'Paycheck': 'green', 'Gift': 'rose', 'Refund': 'teal', 'Other income': 'green' };
  const hueStyle = c => { const k = HUE[c] || 'blue'; return `--k:var(--${k});--kt:var(--${k}-t);--kx:var(--${k}-x)`; };
  const catChip = (c, cls = '') => h('span', { class: 'mn-ic ' + cls, style: hueStyle(c), attrs: { 'aria-hidden': 'true' } }, catIcon(c, cls.includes('sm') ? 18 : 20));
  const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  // count a money figure up from 0 once per visit; always ends on the exact text
  let played = false;
  function countUp(el, c, neg) {
    const fin = (neg ? '-' : '') + $c(c);
    el.textContent = fin;
    if (played || reduced() || !c || typeof requestAnimationFrame !== 'function') return;
    played = true;
    const t0 = performance.now(), dur = 500;
    const step = now => {
      if (!el.isConnected) return;
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = p >= 1 ? fin : (neg ? '-' : '') + $c(Math.round(c * e));
      if (p < 1) requestAnimationFrame(step);
    };
    el.textContent = (neg ? '-' : '') + $c(0);
    requestAnimationFrame(step);
  }
  // progress ring that sweeps in from empty on first paint
  function sweepRing(v, size, label, over) {
    const r = PA.ring(v, { size, label });
    if (over) r.classList.add('over');
    const f = r.querySelector('.ring-fill');
    if (f && !reduced() && typeof requestAnimationFrame === 'function') {
      const to = f.getAttribute('stroke-dashoffset');
      f.style.transition = 'none'; f.setAttribute('stroke-dashoffset', f.getAttribute('stroke-dasharray'));
      requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = ''; f.setAttribute('stroke-dashoffset', to); }));
    }
    return r;
  }
  function artWallet() {
    return svgEl('svg', { class: 'art', viewBox: '0 0 220 140', 'aria-hidden': 'true' },
      svgEl('ellipse', { cx: 110, cy: 128, rx: 78, ry: 8, fill: 'var(--c)', opacity: '.14' }),
      svgEl('rect', { x: 40, y: 38, width: 140, height: 84, rx: 18, fill: 'var(--c)' }),
      svgEl('rect', { x: 40, y: 38, width: 140, height: 22, rx: 11, fill: 'var(--card)', opacity: '.22' }),
      svgEl('rect', { x: 128, y: 70, width: 60, height: 34, rx: 14, fill: 'var(--card)' }),
      svgEl('circle', { cx: 146, cy: 87, r: 6, fill: 'var(--c)' }),
      svgEl('circle', { cx: 74, cy: 28, r: 17, fill: 'var(--warn)' }), svgEl('circle', { cx: 74, cy: 28, r: 10, fill: 'none', stroke: 'var(--card)', 'stroke-width': 3, opacity: '.7' }),
      svgEl('circle', { cx: 112, cy: 20, r: 12, fill: 'var(--warn)', opacity: '.7' }),
      svgEl('path', { d: 'M168 22l3 7 7 3-7 3-3 7-3-7-7-3 7-3z', fill: 'var(--c)' }),
      svgEl('path', { d: 'M24 70l2 5 5 2-5 2-2 5-2-5-5-2 5-2z', fill: 'var(--c)', opacity: '.6' }));
  }
  function artEntries() {
    return svgEl('svg', { class: 'art', viewBox: '0 0 220 120', 'aria-hidden': 'true', style: 'width:min(180px,60%);height:auto' },
      svgEl('ellipse', { cx: 110, cy: 110, rx: 80, ry: 7, fill: 'var(--c)', opacity: '.14' }),
      svgEl('rect', { x: 62, y: 14, width: 96, height: 92, rx: 12, fill: 'var(--card)', stroke: 'var(--c)', 'stroke-width': 3 }),
      svgEl('path', { d: 'M62 106l9-8 9 8 9-8 9 8 9-8 9 8 9-8 9 8 9-8 9 8V98H62z', fill: 'var(--ct)' }),
      svgEl('rect', { x: 76, y: 30, width: 44, height: 7, rx: 3.5, fill: 'var(--c)' }),
      svgEl('rect', { x: 76, y: 46, width: 68, height: 6, rx: 3, fill: 'var(--c)', opacity: '.35' }),
      svgEl('rect', { x: 76, y: 60, width: 56, height: 6, rx: 3, fill: 'var(--c)', opacity: '.35' }),
      svgEl('rect', { x: 76, y: 74, width: 30, height: 8, rx: 4, fill: 'var(--warn)' }),
      svgEl('circle', { cx: 176, cy: 36, r: 14, fill: 'var(--warn)' }), svgEl('circle', { cx: 176, cy: 36, r: 8, fill: 'none', stroke: 'var(--card)', 'stroke-width': 3, opacity: '.7' }),
      svgEl('path', { d: 'M40 30l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', fill: 'var(--c)' }),
      svgEl('path', { d: 'M184 78l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z', fill: 'var(--c)', opacity: '.6' }));
  }
  // header overflow menu: a button and a role=menu list; Escape, arrows and outside taps close it
  function moreMenu(items) {
    const btn = h('button', { type: 'button', class: 'icon', attrs: { 'aria-label': 'More money actions', 'aria-haspopup': 'menu', 'aria-expanded': 'false' } }, PA.icon('more', 20));
    const menu = h('div', { class: 'mn-menu', role: 'menu', hidden: true, attrs: { 'aria-label': 'Money actions' } },
      items.map(([label, icon, fn]) => h('button', { type: 'button', role: 'menuitem', tabIndex: -1, onclick: () => { close(); fn(); } }, PA.icon(icon, 18), label)));
    const wrap = h('div', { class: 'mn-more' }, btn, menu);
    const outside = e => { if (!wrap.contains(e.target)) close(); };
    function close(focus) {
      if (menu.hidden) return;
      menu.hidden = true; btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', outside, true);
      if (focus) btn.focus();
    }
    btn.onclick = () => {
      if (!menu.hidden) return close(true);
      menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', outside, true);
      menu.querySelector('button').focus();
    };
    menu.addEventListener('keydown', e => {
      const bs = [...menu.querySelectorAll('button')], i = bs.indexOf(document.activeElement), n = bs.length;
      const go = j => { e.preventDefault(); bs[(j + n) % n].focus(); };
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === 'ArrowDown') go(i + 1);
      else if (e.key === 'ArrowUp') go(i - 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(n - 1);
      else if (e.key === 'Tab') close();
    });
    return wrap;
  }

  /* ---------- the view ---------- */
  let ym = D.today().slice(0, 7), query = '', showAll = false, aiOk = false, mathOpen = false;
  const R = {}; // data regions
  const LIST_CAP = 12;

  function safeLine(sf) {
    if (!sf) return [];
    const neg = sf.cents < 0;
    const btn = h('button', { type: 'button', class: 'mn-safe' + (sf.cents <= 0 ? ' neg' : ''), attrs: { 'aria-expanded': String(mathOpen) } });
    if (sf.cents > 0) btn.append('Safe to spend today ', h('b', { text: $c(sf.cents) }));
    else btn.append(h('b', { text: 'Nothing safe to spend today' }));
    btn.append(PA.icon('chevron-down', 16));
    const days = `${sf.daysLeft} ${sf.daysLeft === 1 ? 'day' : 'days'}`, bills = $c(sf.billsC);
    const text = sf.cents > 0 ? `${$c(sf.avail)} left` + (sf.billsC ? ` − ${bills} in bills still due this month` : ', no bills still due this month') + `, spread over ${days} including today.`
      : sf.avail < 0 ? `You are ${$c(-sf.avail)} over this month` + (sf.billsC ? `, with ${bills} in bills still due.` : '.')
      : sf.avail === 0 ? 'You have nothing left this month' + (sf.billsC ? `, with ${bills} in bills still due.` : '.')
      : `Bills still due this month (${bills}) take all of the ${$c(sf.avail)} you have left` + (neg ? `, and ${$c(-sf.rest)} more.` : '.');
    const math = h('p', { class: 'mn-math', hidden: !mathOpen, attrs: { 'aria-live': 'polite' }, text });
    btn.onclick = () => { mathOpen = !mathOpen; math.hidden = !mathOpen; btn.setAttribute('aria-expanded', String(mathOpen)); };
    return [btn, math];
  }

  function renderHero(S, sf, billsLeft) {
    const kids = [], cur = ym === ymOf(D.today());
    if (!S.budgetTotal) {
      const pick = c => h('button', { type: 'button', class: 'chip', text: c, onclick: () => budgetsModal(c) });
      kids.push(h('div', { class: 'mn-setup' },
        h('p', { class: 'mn-eyebrow', text: 'Monthly budget' }),
        h('h3', { text: 'Set your first budget' }),
        h('p', { class: 'muted', style: 'margin:0', text: 'Pick a category to give it a monthly limit.' }),
        h('div', { class: 'row' }, ['Groceries', 'Eating out', 'Transport'].map(pick)),
        h('button', { class: 'primary', text: 'Set budgets', onclick: () => budgetsModal() }),
        ...(cur ? safeLine(sf) : [])));
    } else {
      const neg = S.left < 0, pct = S.spentBudgeted / S.budgetTotal;
      const num = h('p', { class: 'mn-num' + (neg ? ' neg' : '') });
      countUp(num, Math.abs(S.left), neg);
      const say = !cur || !sf ? h('p', { class: 'mn-say' + (neg ? ' neg' : ''), text: neg ? `Over budget by ${$c(-S.left)}` : ym < ymOf(D.today()) ? 'Month closed' : 'Fresh month, all yours' }) : null;
      kids.push(
        h('div', { class: 'mn-hero-top' },
          h('div', {}, h('p', { class: 'mn-eyebrow', text: 'Left to spend this month' }), num, say),
          sweepRing(pct, 88, Math.round(pct * 100) + '%', neg)),
        ...(cur ? safeLine(sf) : []),
        h('div', { class: 'mn-stats' },
          ...[['Spent', $c(S.total)], ['Income', $c(S.income)], cur ? ['Bills to pay', $c(billsLeft)] : ['Net', (S.net < 0 ? '-' : '') + $c(Math.abs(S.net))]]
            .map(([l, v]) => h('div', { class: 'mn-stat' }, h('small', { text: l }), h('b', { text: v })))),
        h('p', { class: 'mn-line', text: `Spent ${$c(S.spentBudgeted)} of ${$c(S.budgetTotal)} in your budgets` +
          (S.daysLeft ? ` · ${S.daysLeft} ${S.daysLeft === 1 ? 'day' : 'days'} left` : '') + (neg ? ` · over by ${$c(-S.left)}` : '') }));
    }
    R.hero.replaceChildren(...kids);
  }

  // horizontal row of the next unpaid bills (overdue first), current month view only
  function renderUpcoming(bills, entries) {
    const today = D.today();
    const due = ym === ymOf(today) ? B.dueSoon(bills, entries, 21, today, { overdue: true }).filter(x => !x.paid).slice(0, 10) : [];
    R.up.hidden = !due.length;
    if (!due.length) return R.up.replaceChildren();
    const total = due.reduce((t, x) => t + C(x.bill.amount), 0);
    R.up.replaceChildren(
      h('div', { class: 'mn-up-h' }, h('h3', { text: 'Upcoming bills' }), h('span', { text: `${$c(total)} in the next 3 weeks` })),
      h('div', { class: 'mn-up-row', role: 'list' }, due.map(x => {
        const cls = x.date < today ? 'overdue' : x.inDays <= 2 ? 'soon' : '';
        const w = x.date < today ? 'Overdue' : x.inDays <= 1 ? (x.inDays ? 'Tomorrow' : 'Today') : DF_SHORT.format(D.parseYmd(x.date));
        return h('div', { role: 'listitem' }, h('button', { type: 'button', class: 'mn-up-card ' + cls,
          attrs: { 'aria-label': `${x.bill.name}, ${amt(x.bill)}, ${x.date < today ? 'overdue since ' + PA.fmtDate(x.date) : 'due ' + when(x.inDays)}` }, onclick: () => billSheet(x) },
          catChip(x.bill.category, 'sm'), h('span', { class: 'nm', text: x.bill.name }), h('span', { class: 'v', text: amt(x.bill) }), h('span', { class: 'w', text: w })));
      })));
  }

  const emptyBit = (icon, text) => h('div', { class: 'mn-empty' }, h('span', { class: 'mn-ic sm round', attrs: { 'aria-hidden': 'true' } }, PA.icon(icon, 17)), h('span', { text }));

  function renderCats(S) {
    const rows = [];
    const cats = [...new Set([...EXP, ...Object.keys(S.spent)])];
    for (const c of cats) {
      const b = S.budget[c], sp = S.spent[c] || 0;
      if (!b && !sp) continue;
      if (b) {
        const over = sp > b, p = Math.min(100, Math.round(sp / b * 100));
        rows.push(h('li', { class: 'mn-cat', style: hueStyle(c) }, catChip(c),
          h('div', { class: 'body' },
            h('div', { class: 'top' }, h('strong', { class: 'nm', text: c }),
              h('span', { class: 'amt' + (over ? ' over' : ''), text: over ? `${$c(sp)} of ${$c(b)} · over by ${$c(sp - b)}` : `${$c(sp)} of ${$c(b)} · ${$c(b - sp)} left` })),
            h('div', { class: 'meter', attrs: { 'aria-hidden': 'true' } }, h('i', { class: over ? 'red' : p >= 85 ? 'warn' : '', style: `width:${over ? 100 : p}%` })))));
      } else {
        rows.push(h('li', { class: 'mn-cat', style: hueStyle(c) }, catChip(c),
          h('div', { class: 'body' }, h('div', { class: 'top' }, h('strong', { class: 'nm', text: c }), h('span', { class: 'amt', text: `${$c(sp)} · no budget` })))));
      }
    }
    R.cats.replaceChildren(rows.length ? h('ul', { class: 'mn-cats' }, rows) : emptyBit('pie', 'No spending this month yet.'));
  }

  function renderIvs(S) {
    const tile = (cls, icon, label, c) => h('div', { class: 'mn-tile ' + cls }, h('div', { class: 'lb' }, PA.icon(icon, 16), label), h('div', { class: 'v', text: $c(c) }));
    R.ivs.replaceChildren(
      h('div', { class: 'mn-tiles' }, tile('in', 'trend-up', 'Income', S.income), tile('out', 'trend-down', 'Spending', S.total)),
      h('p', { class: 'mn-net' }, h('span', {}, 'Net'), h('span', { class: S.net < 0 ? 'neg' : 'pos', text: (S.net < 0 ? '-' : '') + $c(Math.abs(S.net)) })));
  }

  function renderHist(entries) {
    const t = monthTotals(entries, ym, 6), max = Math.max(1, ...t.map(x => x.c)), H = 108;
    if (t.every(x => !x.c)) { R.hist.replaceChildren(emptyBit('trend-up', 'No spending in the last 6 months yet.')); return; }
    const { avg, n } = histAvg(t);
    const summary = t.map(x => `${monthName(x.ym, false)} ${$c(x.c)}`).join(', ');
    const base = n === 1 ? 'Based on 1 month.' : `Based on ${n} months.`;
    const tip = h('p', { class: 'mn-tip', attrs: { 'aria-live': 'polite' }, text: `Dashed line: average ${$c(avg)} a month. ${base} Tap a bar for details.` });
    const show = x => {
      const d = avg && n > 1 ? Math.round((x.c - avg) / avg * 100) : 0;
      tip.textContent = `${monthName(x.ym)}: ${$c(x.c)}` + (x.c && d ? ` · ${Math.abs(d)}% ${d > 0 ? 'above' : 'below'} average` : '');
    };
    const cols = t.map((x, i) => {
      const col = h('button', { type: 'button', class: 'mn-colb' + (x.ym === ym ? ' cur' : ''), attrs: { 'aria-label': `${monthName(x.ym)}: ${$c(x.c)}`, 'aria-pressed': 'false' },
        onclick: () => { show(x); for (const c of cols) c.setAttribute('aria-pressed', c === col ? 'true' : 'false'); },
        onmouseenter: () => show(x), onfocus: () => show(x) },
        h('span', { class: 'v', text: x.c ? short(x.c) : '' }),
        h('span', { class: 'bar', style: `height:${Math.max(3, Math.round(x.c / max * H))}px;animation-delay:${i * 50}ms` }));
      return col;
    });
    R.hist.replaceChildren(h('div', { class: 'mn-hist' },
      h('div', { role: 'group', attrs: { 'aria-label': 'Spending per month: ' + summary + '. Average ' + $c(avg) + '. ' + base } },
        h('div', { class: 'mn-plot' }, n > 1 ? h('div', { class: 'mn-avg', style: `bottom:${Math.round(avg / max * H)}px` }) : null, cols),
        h('div', { class: 'mn-labels', style: 'margin-top:6px', attrs: { 'aria-hidden': 'true' } }, t.map(x => h('span', { class: x.ym === ym ? 'cur' : '', text: monthName(x.ym, false) })))),
      tip));
  }

  function renderBills(bills, entries) {
    const today = D.today(), chip = (cls, icon, text) => h('span', { class: 'mn-chip ' + cls }, icon && PA.icon(icon, 13), text);
    const rows = [];
    for (const b of bills) for (const due of B.occurrences(b, ym + '-01', monthEnd(ym))) rows.push({ b, due });
    rows.sort((a, b) => a.due.localeCompare(b.due) || String(a.b.name).localeCompare(String(b.b.name)));
    const items = rows.map(({ b, due }) => {
      const paid = B.isPaid(b, due, entries), st = B.state(b, due, today), inDays = D.dayDiff(today, due);
      const live = b.active !== false && !paid, soon = due >= today && inDays <= 7;
      const state = b.active === false ? chip('', 'clock', 'Paused')
        : paid ? chip('paid', 'check-circle', 'Paid')
        : soon ? chip('soon', 'bell', 'Due ' + when(inDays))
        : st === 'overdue' ? chip('overdue', 'alert', 'Overdue')
        : chip('', null, st === 'later' ? (b.cycle === 'weekly' ? 'Starts next week' : 'Starts next month') : 'Upcoming');
      const d = D.parseYmd(due);
      return h('li', { class: 'mn-bill' + (live && soon ? ' soon' : '') + (live && st === 'overdue' ? ' overdue' : '') },
        h('div', { class: 'mn-date', attrs: { 'aria-hidden': 'true' } }, h('b', { text: String(d.getDate()) }), h('small', { text: DF_MON.format(d) })),
        h('button', { type: 'button', class: 'open', attrs: { 'aria-label': `Edit ${b.name}` }, onclick: () => billModal(b) },
          h('span', { class: 'nm', text: b.name }),
          h('span', { class: 'meta', text: `Due the ${ordinal(+due.slice(8))} · ${amt(b)}${b.cycle && b.cycle !== 'monthly' ? '/' + perCycle(b.cycle) : ''} · ${b.category}` }), state),
        live ? h('div', { class: 'side' }, h('button', { text: 'Mark paid', attrs: { 'aria-label': `Mark ${b.name} paid` }, onclick: () => markPaid(b, due) })) : null);
    });
    R.bills.replaceChildren(items.length ? h('ul', { class: 'mn-bills' }, items)
      : emptyBit('receipt', bills.length ? `No bills due in ${monthName(ym)}.` : 'No recurring bills yet. Add rent, phone or subscriptions to see when they are due.'));
  }

  function renderSubs(bills) {
    const subs = bills.filter(b => b.active !== false && b.category === 'Subscriptions').sort((a, b) => monthlyCents(C(b.amount), b.cycle) - monthlyCents(C(a.amount), a.cycle));
    const T = subsTotals(subs), tile = (label, c) => h('div', {}, h('small', { text: label }), h('b', { text: $c(c) }));
    R.subs.replaceChildren(subs.length ? h('div', {},
      h('div', { class: 'mn-subs' }, tile('Per month', T.month), tile('Per year', T.year)),
      h('ul', { class: 'mn-bills' }, subs.map(b => { const n = b.vendor || b.name; return h('li', { class: 'mn-sub' },
        h('span', { class: 'mn-ic sm round', style: hueStyle('Subscriptions'), attrs: { 'aria-hidden': 'true' } }, h('b', { text: (Array.from(n)[0] || '?').toUpperCase() })),
        h('span', { class: 'nm', text: n }),
        h('span', { class: 'pr' }, `${amt(b)}/${perCycle(b.cycle)}`, b.cycle === 'yearly' || b.cycle === 'weekly' ? h('small', { text: $c(monthlyCents(C(b.amount), b.cycle)) + '/mo' }) : null)); })))
      : emptyBit('repeat', 'No subscriptions yet. Scan Gmail, or add a bill in the Subscriptions category.'));
  }

  /* ---------- scan Gmail for bills & subscriptions (click only) ---------- */
  const SCAN_QUERY = 'newer_than:60d (receipt OR invoice OR subscription OR renewal OR "your bill" OR statement)';
  // subject, sender display name, date and snippet only; whole text capped at 4000 chars
  function scanLines(threads) {
    const lines = []; let used = 0;
    for (const t of Array.isArray(threads) ? threads : []) {
      const m = (t && t.messages && t.messages[0]) || t || {};
      const d = m.date ? new Date(m.date) : null;
      const name = (m.addressDisplayNames && m.addressDisplayNames[0] && m.addressDisplayNames[0].displayName) || String(m.sender || '').replace(/<.*$/, '');
      const line = `${d && !isNaN(d) ? PA.dateStr(d) : ''} | ${clip(name, 40)} | ${clip(m.subject, 90)} | ${clip(m.snippet, 140)}`;
      if (used + line.length + 1 > 4000) break;
      lines.push(line); used += line.length + 1;
    }
    return lines;
  }
  function reviewModal(items) {
    const boxes = items.map(() => h('input', { type: 'checkbox', checked: true, id: 'mn' + (++uidn) }));
    const cats = items.map(it => { const s = catSelect(EXP, it.category); s.setAttribute('aria-label', `Category for ${it.vendor}`); s.style.marginTop = '4px'; return s; });
    // yearly and weekly bills need a real next date, or they would be guessed
    const dates = items.map(it => it.cycle !== 'monthly' && !it.nextDate ? h('input', { type: 'date', attrs: { 'aria-label': `Next date for ${it.vendor}` }, style: 'margin-top:4px' }) : null);
    const err = errBox();
    const count = h('span', { class: 'muted small' });
    const upd = () => { count.textContent = boxes.filter(b => b.checked).length + ' selected'; addBtn.disabled = !boxes.some(b => b.checked); };
    const addBtn = h('button', { class: 'primary', type: 'button', text: 'Add selected', onclick: () => {
      const miss = items.findIndex((it, i) => boxes[i].checked && dates[i] && !D.isYmd(dates[i].value));
      if (miss >= 0) { showErr(err, dates[miss], `Pick the next date for ${items[miss].vendor}, or untick it.`); return dates[miss].focus(); }
      const picked = items.map((it, i) => ({ ...it, nextDate: dates[i] ? dates[i].value : it.nextDate, category: cats[i].value, was: it.category })).filter((_, i) => boxes[i].checked);
      for (const it of picked) if (it.category !== it.was) learn('vendor', it.vendor, it.category);
      m.close();
      const today = D.today();
      for (const it of picked) PA.store.put('money', { kind: 'bill', name: it.vendor, vendor: it.vendor, amount: it.amount,
        dayOfMonth: Number((it.nextDate || today).slice(8)), cycle: it.cycle, nextDate: it.nextDate, category: it.category, active: true, source: 'gmail' });
      changed(); PA.toast(picked.length === 1 ? 'Added 1 bill.' : `Added ${picked.length} bills.`);
    } });
    const m = PA.modal(h('h3', { text: 'Found in Gmail' }), h('p', { class: 'muted small', text: 'Check the ones that are real bills or subscriptions. Claude only read subject lines, senders, dates and short previews.' }),
      h('ul', { class: 'list' }, items.map((it, i) => h('li', {}, boxes[i], h('div', { class: 'grow' }, h('label', { htmlFor: boxes[i].id, style: 'overflow-wrap:anywhere;display:block' },
        h('strong', { text: it.vendor }), h('span', { class: 'muted small', text: `  ${$c(C(it.amount))} ${it.cycle}${it.nextDate ? ' · next ' + PA.fmtDate(it.nextDate) : dates[i] ? ' · pick the next date' : ''}${it.learned ? ' · category remembered' : ''}` })),
        dates[i]), cats[i]))), err,
      h('div', { class: 'row mn-sticky', style: 'margin-top:12px' }, addBtn, h('button', { type: 'button', text: 'Cancel', onclick: () => m.close() }), count));
    boxes.forEach(b => b.addEventListener('change', upd)); upd();
  }
  async function scanGmail(btn, out) {
    btn.disabled = true; out.hidden = false; out.textContent = 'Searching Gmail…';
    try {
      let r;
      try { r = await PA.mcp.call('Gmail', 'search_threads', { query: SCAN_QUERY, pageSize: 25, view: 'THREAD_VIEW_SUMMARY' }); }
      catch (e) { out.textContent = PA.mcp.errText(e, 'Gmail'); return; }
      const lines = scanLines(r && r.threads);
      if (!lines.length) { out.textContent = 'No bill or receipt emails found in the last 60 days.'; return; }
      out.textContent = 'Reading subject lines…';
      const prompt = 'Find recurring bills and subscriptions in these email headers (one per line: date | sender | subject | snippet). ' + PA.ai.DATA_NOTE + ' ' +
        'Reply with only JSON: {"items":[{"vendor":string,"amount":number,"cycle":"monthly"|"yearly"|"weekly","nextDate":"YYYY-MM-DD" or "","category":one of ' + JSON.stringify(EXP) + '}]}. ' +
        'Only include items where an amount is clearly stated. One item per vendor. Use "" for nextDate if unknown.\n<emails>\n' + PA.ai.data(lines.join('\n')) + '\n</emails>';
      const res = await PA.ai.json(prompt, { tier: 'quick' });
      const rules = getRules();
      const items = cleanItems(res && res.items, load().bills).map(it => { const r = matchRule(rules, it.vendor); return r ? { ...it, category: r.cat, learned: true } : it; });
      out.textContent = items.length ? `Found ${items.length} ${items.length === 1 ? 'bill' : 'bills'} to check.` : 'Nothing new found (already saved, or no clear amounts).';
      if (items.length) { btn.disabled = false; btn.focus(); reviewModal(items); }
    } catch (e) { out.textContent = PA.ai.errText(e); }
    finally { btn.disabled = false; }
  }

  function renderPayday(S, bills, entries) {
    const pay = getPay(), today = D.today();
    const setBtn = h('button', { class: pay ? 'ghost' : 'primary', text: pay ? 'Change pay schedule' : 'Set pay schedule', onclick: payModal });
    if (!pay) { R.payday.replaceChildren(h('p', { class: 'muted', style: 'margin:0 0 10px', text: 'Add your pay amount and next pay date to see whether your bills fit before payday.' }), setBtn); return; }
    const avail = S.budgetTotal ? S.left : (S.income || S.total ? S.net : null);
    const r = paydayCheck(pay, bills, entries, ymOf(today) === ym ? avail : null, today);
    if (!r) { R.payday.replaceChildren(setBtn); return; }
    const head = `Next pay ${PA.fmtDate(r.next)} · ${$c(C(pay.amount))}`;
    const list = r.due.map(x => `${x.bill.name} ${amt(x.bill)} due ${PA.fmtDate(x.date)}`);
    const these = r.due.length === 1 ? 'this bill' : 'these bills';
    let line, bad = false;
    if (!r.due.length) line = r.gap === 0 ? 'Payday is today.' : `No bills due before payday (${r.gap} ${r.gap === 1 ? 'day' : 'days'} to go).`;
    else if (r.spare == null) line = `${r.due.length === 1 ? '1 bill' : r.due.length + ' bills'} due before payday, ${$c(r.need)} in total. Set a budget or add income to check it fits.`;
    else if (r.spare >= 0) line = `You have ${$c(r.spare)} to spare after ${these}.`;
    else { bad = true; line = `Short by ${$c(-r.spare)} before payday.`; }
    R.payday.replaceChildren(...[
      h('p', { class: 'mn-pay-head', text: head }),
      h('p', { class: 'mn-pay-line' + (bad ? ' bad' : ''), role: bad ? 'alert' : null, text: line }),
      r.due.length ? h('ul', { class: 'mn-pay-bills' }, list.map(t => h('li', { text: t }))) : null,
      avail != null && ymOf(today) === ym ? h('p', { class: 'muted small', style: 'margin:8px 0 0', text: `Based on ${(avail < 0 ? '-' : '') + $c(Math.abs(avail))} left this month${S.budgetTotal ? ' in your budgets' : ' (income minus spending)'}.` }) : null,
      h('div', { style: 'margin-top:10px' }, setBtn)].filter(Boolean));
  }
  function renderRules() {
    const rules = getRules();
    R.rules.hidden = !rules.length;
    R.rules.replaceChildren(...(rules.length ? [h('p', { class: 'muted small', style: 'margin:0 0 6px', text: 'Remembered categories. New entries and Gmail finds use them. Tap one to forget it.' }),
      h('div', { class: 'mn-rules' }, rules.map(r => h('button', { type: 'button', class: 'chip', attrs: { 'aria-label': `Remove: ${r.label} to ${r.cat}` },
        onclick: () => { forgetRule(r); PA.sound?.('delete'); } }, `${r.label} → ${r.cat}`, h('span', { attrs: { 'aria-hidden': 'true' }, text: '×' }))))] : []));
  }

  // compact rows grouped by day; tap a row to edit or delete it
  function entryRow(e) {
    const note = clip(e.note, 120), title = note || e.category;
    const meta = note && note.toLowerCase() !== String(e.category).toLowerCase() ? e.category : e.kind === 'income' ? 'Income' : '';
    const sign = e.kind === 'income' ? '+' : '-';
    return h('li', {}, h('button', { type: 'button', class: 'mn-row', attrs: { 'aria-label': `Edit ${title}, ${sign}${amt(e)}, ${PA.fmtDate(e.date)}` }, onclick: () => entryModal(e) },
      catChip(e.category, 'sm'),
      h('span', { class: 'tx' }, h('span', { class: 't', text: title }), meta ? h('span', { class: 'm', text: meta }) : null),
      h('span', { class: 'a' + (e.kind === 'income' ? ' pos' : ''), text: sign + amt(e) })));
  }
  function renderList(entries) {
    const q = query.trim().toLowerCase(), today = D.today();
    let rows = entries.filter(e => q ? [e.note, e.category, e.date, (C(e.amount) / 100).toFixed(2)].join(' ').toLowerCase().includes(q) : ymOf(e.date) === ym);
    rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.created || 0) - (a.created || 0));
    const total = rows.length;
    if (!showAll) rows = rows.slice(0, LIST_CAP);
    const days = [];
    for (const e of rows) { const last = days[days.length - 1]; if (last && last.d === e.date) last.items.push(e); else days.push({ d: e.date, items: [e] }); }
    const net = items => { const n = items.reduce((t, e) => t + (e.kind === 'income' ? C(e.amount) : -C(e.amount)), 0); return (n > 0 ? '+' : n < 0 ? '-' : '') + $c(Math.abs(n)); };
    R.list.replaceChildren(rows.length ? h('ul', { class: 'mn-days' }, days.map(g => h('li', { class: 'mn-day' },
        h('div', { class: 'mn-dayh' }, h('span', { text: dayLabel(g.d, today) }), h('span', { text: net(g.items) })),
        h('ul', { class: 'mn-rows' }, g.items.map(entryRow)))))
      : q ? emptyBit('search', 'No entries match your search.')
        : h('div', { class: 'mn-noentries' }, artEntries(), h('p', { class: 'muted', style: 'margin:0', text: `No entries in ${monthName(ym)} yet.` }), h('p', { class: 'small muted', style: 'margin:0', text: 'Add an expense above and it lands here.' })),
      ...(total > rows.length ? [h('button', { style: 'margin-top:10px;width:100%', text: `Show all ${total}`, onclick: () => { showAll = true; render(); } })] : []));
  }

  function render() {
    if (!R.hero) return;
    const today = D.today(), { entries, bills, budgets } = load(), S = summarize(entries, budgets, ym, today);
    const sf = safeToSpend(entries, bills, budgets, today);
    const soon = B.dueSoon(bills, entries, 7, today, { overdue: true }).filter(x => !x.paid);
    const billsLeft = B.dueSoon(bills, entries, D.dayDiff(today, monthEnd(ymOf(today))), today, { overdue: true }).filter(x => !x.paid).reduce((t, x) => t + C(x.bill.amount), 0);
    R.month.textContent = monthName(ym, false) + ' ' + ym.slice(0, 4);
    R.month.setAttribute('aria-label', monthName(ym));
    const od = soon.filter(x => x.date < today).length;
    R.status.textContent = !bills.length ? (S.budgetTotal ? `${monthName(ym)} budget` : 'Track spending against monthly budgets')
      : od ? `${od} ${od === 1 ? 'bill is' : 'bills are'} overdue` : soon.length ? `${soon.length} ${soon.length === 1 ? 'bill' : 'bills'} due this week` : 'No bills due this week';
    const empty = !entries.length && !bills.length && !Object.keys(budgets).length && !getPay();
    for (const x of R.sections) x.hidden = empty || (x === R.aiCard && !aiOk);
    R.start.hidden = !empty; R.hero.hidden = empty;
    renderHero(S, sf, billsLeft); renderUpcoming(bills, entries); if (empty) R.up.hidden = true;
    renderPayday(S, bills, entries); renderRules(); renderCats(S); renderIvs(S); renderHist(entries); renderBills(bills, entries); renderSubs(bills); renderList(entries);
  }
  const rerender = PA.lazy('money', render);

  function checkin(out, btn) {
    return async () => {
      const { entries, budgets } = load(), S = summarize(entries, budgets, ym, D.today());
      const cats = Object.keys(S.budget).map(c => `${c}: spent ${$c(S.spent[c] || 0)} of ${$c(S.budget[c])}`).join('; ') || 'no budgets set';
      const hist = monthTotals(entries, ym, 4).slice(0, 3).map(x => `${monthName(x.ym, false)} ${$c(x.c)}`).join(', ');
      const prompt = 'You are a friendly budgeting helper. Give exactly 3 short, practical suggestions to stay within budget for the rest of this month. Plain text, a numbered list, under 100 words, no markdown, no judgment. ' + PA.ai.DATA_NOTE + '\n' +
        `Budget by category: <data>${PA.ai.data(cats)}</data>\nIncome this month: ${$c(S.income)}\nTotal spent this month: ${$c(S.total)}\nDays left in month: ${S.daysLeft}\nSpending in the 3 months before this one: ${hist}`;
      btn.disabled = true; out.hidden = false; out.textContent = 'Thinking…';
      try { await PA.ai.ask(prompt, { tier: 'quick', onText: t => { out.textContent = t; } }); }
      catch (e) { out.textContent = PA.ai.errText(e); }
      btn.disabled = false;
    };
  }
  function mount(el) {
    injectCss();
    const today = D.today();
    R.month = h('span', { style: 'min-width:8ch;text-align:center;font-weight:700;white-space:nowrap', attrs: { 'aria-live': 'polite' } });
    R.status = h('p', {});
    const go = n => { ym = shiftYm(ym, n); showAll = false; render(); };

    // compact add bar (built once)
    let kind = 'expense';
    const amount = h('input', { type: 'text', attrs: { inputmode: 'decimal', placeholder: '0.00', autocomplete: 'off' } });
    const cat = catSelect(EXP, 'Groceries');
    const date = h('input', { type: 'date', value: today });
    const note = h('input', { type: 'text', maxLength: 120, attrs: { placeholder: 'Optional' } });
    const err = errBox();
    const toggle = kindToggle(() => kind, k => { kind = k; setOptions(cat, catsFor(k)); });
    let touched = false;
    cat.addEventListener('change', () => { touched = true; });
    note.addEventListener('input', () => {
      if (touched || kind !== 'expense') return;
      const r = matchRule(getRules(), note.value);
      if (r && EXP.includes(r.cat)) cat.value = r.cat;
    });
    amount.id = 'mn' + (++uidn);
    const form = h('form', { class: 'mn-addbar', attrs: { 'aria-label': 'Add an entry' }, onsubmit: e => {
      e.preventDefault();
      const p = PA.money.parse(amount.value);
      showErr(err, amount, p.err);
      if (p.err) return amount.focus();
      if (!D.isYmd(date.value)) { showErr(err, date, 'Pick a date.'); return date.focus(); }
      const n = note.value.trim();
      const r0 = kind === 'expense' && n ? matchRule(getRules(), n) : null;
      if (touched && r0 && r0.cat !== cat.value) learn('note', n, cat.value);
      putEntry(PA.newEntry({ kind, amount: p.c / 100, date: date.value, category: cat.value, note: n }));
      ym = ymOf(date.value); showAll = false; touched = false;
      amount.value = ''; note.value = ''; amount.focus(); render();
      PA.sound?.(kind === 'income' ? 'coin' : 'spend');
      PA.toast(kind === 'income' ? 'Income added.' : 'Expense added.');
    } },
      h('div', { class: 'mn-addhead' }, h('h3', {}, h('span', { class: 'chip-ic', attrs: { 'aria-hidden': 'true' } }, PA.icon('plus', 17)), 'Add'), toggle),
      h('div', { class: 'l1' },
        h('label', { htmlFor: amount.id, class: 'mn-sr', text: 'Amount' }),
        h('div', { class: 'mn-amt', onclick: () => amount.focus() }, h('span', { class: 'cur', text: '$', attrs: { 'aria-hidden': 'true' } }), amount),
        h('button', { class: 'primary', type: 'submit', text: 'Add' })),
      err,
      h('div', { class: 'l2' }, field('Category', cat), field('Date', date), field('Note', note)));

    const focusAdd = () => { amount.scrollIntoView({ block: 'center' }); amount.focus(); };
    const scanOut2 = h('p', { class: 'small muted', hidden: true, attrs: { 'aria-live': 'polite', role: 'status' } });
    const scanBtn2 = h('button', { text: 'Scan Gmail for bills', attrs: { 'aria-label': 'Scan Gmail for bills & subscriptions' } });
    scanBtn2.onclick = () => scanGmail(scanBtn2, scanOut2);
    R.sections = [];
    R.start = h('div', { class: 'card mn-start' }, artWallet(), h('h3', { text: 'Get started' }),
      h('p', { class: 'muted', style: 'margin:0 0 6px', text: 'Add your first expense, set a starter budget, or let Claude find bills in Gmail.' }),
      h('div', { class: 'row' }, h('button', { class: 'primary', text: 'Add expense', onclick: focusAdd }), h('button', { text: 'Starter budget', onclick: () => budgetsModal() }), scanBtn2),
      scanOut2);
    const search = h('input', { type: 'search', attrs: { placeholder: 'Search all months', 'aria-label': 'Search entries' }, oninput: PA.debounce(e => { query = search.value; showAll = false; render(); }, 200) });
    R.payday = h('div'); R.rules = h('div', { style: 'margin-bottom:10px', hidden: true }); R.hero = h('div', { class: 'card mn-hero' }); R.up = h('section', { class: 'mn-up', hidden: true, attrs: { 'aria-label': 'Upcoming bills' } });
    R.cats = h('div'); R.ivs = h('div'); R.hist = h('div'); R.bills = h('div'); R.subs = h('div'); R.list = h('div');
    const card = (title, icon, ...kids) => h('div', { class: 'card mn-card' }, h('h3', {}, h('span', { class: 'chip-ic', attrs: { 'aria-hidden': 'true' } }, PA.icon(icon, 17)), title), ...kids);

    const scanOut = h('p', { class: 'small muted', hidden: true, attrs: { 'aria-live': 'polite', role: 'status' } });
    const scanBtn = h('button', { text: 'Scan Gmail for bills & subscriptions' });
    scanBtn.onclick = () => scanGmail(scanBtn, scanOut);
    const subsCard = card('Subscriptions', 'repeat', R.subs, h('div', { style: 'margin-top:12px' }, scanBtn), scanOut,
      h('p', { class: 'note', style: 'margin:8px 0 0', text: 'Claude only sees email subjects, senders, dates and short previews. Nothing is saved until you confirm.' }));
    const aiOut = h('div', { class: 'ai', hidden: true, attrs: { 'aria-live': 'polite' } });
    const aiBtn = h('button', { text: 'Get 3 suggestions' });
    aiBtn.onclick = checkin(aiOut, aiBtn);
    const aiCard = card('Budget check-in', 'sparkle', h('p', { class: 'muted small', text: 'Claude sees only totals per category, never your notes.' }), aiBtn, aiOut, h('p', { class: 'note', style: 'margin:8px 0 0', text: 'Not financial advice.' }));
    R.aiCard = aiCard; aiCard.hidden = true;
    PA.ai.available().then(ok => { aiOk = ok; rerender(); });

    const catsCard = card('Spending by category', 'pie', R.cats), ivsCard = card('Income vs spending', 'wallet', R.ivs), histCard = card('Last 6 months', 'trend-up', R.hist);
    const billsCard = card('Bills this month', 'calendar', R.bills, h('div', { style: 'margin-top:12px' }, h('button', { text: 'Add bill', onclick: () => billModal() })));
    const entriesCard = h('div', { class: 'card mn-card' },
      h('h3', {}, h('span', { class: 'chip-ic', attrs: { 'aria-hidden': 'true' } }, PA.icon('list', 17)), 'Transactions'),
      h('div', { class: 'mn-search' }, search), R.rules, R.list);
    const payCard = card('Payday check', 'coins', R.payday);
    const addCard = h('div', { class: 'card mn-card' }, form);
    const colA = h('div', { class: 'mn-col-a' }, addCard, entriesCard), colB = h('div', { class: 'mn-col-b' }, payCard, catsCard, billsCard, subsCard, ivsCard, histCard, aiCard);
    R.sections.push(payCard, catsCard, ivsCard, histCard, billsCard, subsCard, entriesCard, aiCard);
    const menu = moreMenu([
      ['Pay schedule', 'coins', payModal],
      ['Add bill', 'receipt', () => billModal()],
      ['Scan Gmail for bills', 'mail', () => { subsCard.scrollIntoView({ block: 'center' }); scanBtn.click(); }],
      ['Copy for a spreadsheet', 'file', copyCsv],
    ]);
    el.append(
      h('div', { class: 'head' }, h('div', {}, h('h2', { text: 'Money' }), R.status),
        h('div', { class: 'mn-hactions' },
          h('div', { class: 'mn-mnav' },
            h('button', { class: 'icon', attrs: { 'aria-label': 'Previous month' }, onclick: () => go(-1) }, PA.icon('chevron-left', 20)), R.month,
            h('button', { class: 'icon', attrs: { 'aria-label': 'Next month' }, onclick: () => go(1) }, PA.icon('chevron-right', 20))),
          h('button', { text: 'Budgets', attrs: { 'aria-label': 'Edit budgets' }, onclick: () => budgetsModal() }), menu)),
      R.start, R.hero, R.up, h('div', { class: 'mn-cols' }, colA, colB));

    PA.store.on('money', () => { rerender(); PA.refreshBadges(); });
    PA.store.on('prefs', rerender);
    rerender();
  }

  // F5: read by the Today tile. Dollars; amount may be negative (bills due exceed what is left).
  PA.moneySafeToday = () => {
    const { entries, bills, budgets } = load(), sf = safeToSpend(entries, bills, budgets, D.today());
    return sf ? { amount: sf.cents / 100, daysLeft: sf.daysLeft, left: sf.avail / 100, bills: sf.billsC / 100 } : null;
  };

  PA.register({
    id: 'money', label: 'Money', order: 50, mount,
    show() { ym = ymOf(D.today()); played = false; rerender.now(); },
    badge() {
      const { entries, bills } = load();
      const n = B.dueSoon(bills, entries, 3, D.today(), { overdue: true }).filter(x => !x.paid).length;
      return n || null;
    },
    todayCard(el) {
      injectCss();
      const { entries, bills, budgets } = load(), today = D.today(), S = summarize(entries, budgets, ymOf(today), today);
      const soon = B.dueSoon(bills, entries, 7, today).filter(x => !x.paid);
      const amount = h('input', { type: 'text', attrs: { inputmode: 'decimal', placeholder: '0.00', autocomplete: 'off' } });
      const cat = catSelect(EXP, 'Groceries');
      const err = errBox();
      const neg = S.left < 0, pct = S.budgetTotal ? S.spentBudgeted / S.budgetTotal : 0;
      el.replaceChildren(
        h('h3', {}, h('span', { class: 'chip-ic', attrs: { 'aria-hidden': 'true' } }, PA.icon('wallet', 17)), 'Money'),
        h('div', { class: 'mn-today' },
          S.budgetTotal
            ? h('div', { class: 'top' }, PA.ring(Math.min(1, pct), { size: 64, label: Math.round(pct * 100) + '%' }),
              h('div', {}, h('p', { class: 'big', style: neg ? 'color:var(--dangerx);margin:0' : 'margin:0', text: (neg ? '-' : '') + $c(Math.abs(S.left)) }),
                h('p', { class: 'muted small', style: 'margin:2px 0 0', text: 'left to spend' + (S.perDay ? ` · about ${$c(S.perDay)}/day` : '') })))
            : h('div', { class: 'mn-empty' }, h('span', { class: 'mn-ic sm round', attrs: { 'aria-hidden': 'true' } }, PA.icon('pie', 17)), h('span', { text: 'No budgets set yet. Open Money to set them.' })),
          soon.length ? h('div', {}, h('p', { class: 'small', style: 'margin:0 0 6px;font-weight:600', text: 'Bills due in 7 days: ' + soon.map(x => `${x.bill.name} ${amt(x.bill)} (${when(x.inDays)})`).join(', ') }))
            : h('p', { class: 'muted small', style: 'margin:0', text: 'No bills due in the next 7 days.' }),
          h('form', { onsubmit: e => {
            e.preventDefault();
            const p = PA.money.parse(amount.value);
            showErr(err, amount, p.err);
            if (p.err) return amount.focus();
            putEntry(PA.newEntry({ kind: 'expense', amount: p.c / 100, date: D.today(), category: cat.value, note: '' }));
            amount.value = '';
            PA.sound?.('spend');
            PA.toast('Expense added.');
          } }, h('label', { style: 'position:absolute;left:-9999px', htmlFor: (amount.id = 'mn' + (++uidn)), text: 'Expense amount' }), amount,
            h('label', { style: 'position:absolute;left:-9999px', htmlFor: (cat.id = 'mn' + (++uidn)), text: 'Expense category' }), cat,
            h('button', { type: 'submit', class: 'primary', text: 'Add expense' })), err));
    },
    _test: { summarize, safeToSpend, histAvg, cleanItem, cleanItems, split503020, fromSpending, nextPayDate, paydayCheck, matchRule, addRule, cleanRules, toCsv, monthTotals },
  });
}
