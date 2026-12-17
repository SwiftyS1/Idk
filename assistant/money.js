/* Money: a plain personal budget tracker. See assistant/CONTRACT.md.
   Docs in list 'money': {kind:'income'|'expense', amount, date, category, note}
                      and {kind:'bill', name, amount, dayOfMonth, category, active}.
   Pref 'money': {budgets:{category: monthlyLimit}}. All math is in integer cents, local dates only. */
{ 'use strict';
  const h = PA.h;
  const EXP = ['Housing', 'Bills & utilities', 'Groceries', 'Eating out', 'Transport', 'Shopping', 'Health', 'Fun', 'Subscriptions', 'Other'];
  const INC = ['Paycheck', 'Gift', 'Refund', 'Other income'];
  const MAX_CENTS = 99999999; // amounts must be below 1,000,000

  /* ---------- pure math (copyable; no DOM) ---------- */
  const pad2 = n => String(n).padStart(2, '0');
  const cents = n => Math.round((+n || 0) * 100);
  const ymOf = s => String(s).slice(0, 7);
  const dim = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const shiftYm = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); };
  const dueDate = (ym, day) => ym + '-' + pad2(Math.min(Math.max(1, Math.floor(+day) || 1), dim(ym)));
  // days left in the month, today included; 0 for past months
  const daysLeft = (ym, today) => { const cur = ymOf(today); return ym < cur ? 0 : ym > cur ? dim(ym) : dim(ym) - Number(today.slice(8, 10)) + 1; };
  const isEntry = e => e && (e.kind === 'income' || e.kind === 'expense');
  function summarize(entries, budgets, ym, today) {
    const spent = {};
    let income = 0, total = 0;
    for (const e of entries) {
      if (!isEntry(e) || ymOf(e.date) !== ym) continue;
      const c = cents(e.amount);
      if (e.kind === 'income') income += c; else { total += c; spent[e.category] = (spent[e.category] || 0) + c; }
    }
    const budget = {};
    let budgetTotal = 0, spentBudgeted = 0;
    for (const cat of Object.keys(budgets || {})) {
      const b = cents(budgets[cat]);
      if (b > 0) { budget[cat] = b; budgetTotal += b; spentBudgeted += spent[cat] || 0; }
    }
    const left = budgetTotal - spentBudgeted, dl = daysLeft(ym, today);
    return { spent, budget, income, total, budgetTotal, spentBudgeted, left, daysLeft: dl,
      perDay: left > 0 && dl > 0 ? Math.floor(left / dl) : 0, net: income - total };
  }
  const monthTotals = (entries, ym, n) => Array.from({ length: n }, (_, i) => {
    const m = shiftYm(ym, i - n + 1);
    return { ym: m, c: entries.reduce((s, e) => s + (e.kind === 'expense' && ymOf(e.date) === m ? cents(e.amount) : 0), 0) };
  });
  const billPaid = (entries, bill, due) => entries.some(e => e.kind === 'expense' && ymOf(e.date) === ymOf(due) && e.note === bill.name && cents(e.amount) === cents(bill.amount));
  const dayDiff = (a, b) => Math.round((PA.parseDate(b) - PA.parseDate(a)) / 86400000);
  // active bills due from `from` through from+days (inclusive), across a month boundary
  function dueSoon(bills, entries, from, days) {
    const end = PA.addDays(from, days), out = [];
    for (const b of bills) {
      if (b.active === false) continue;
      for (const ym of new Set([ymOf(from), ymOf(end)])) {
        const date = dueDate(ym, b.dayOfMonth);
        if (date >= from && date <= end) out.push({ bill: b, date, inDays: dayDiff(from, date), paid: billPaid(entries, b, date) });
      }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }
  function parseAmount(s) {
    const t = String(s).trim().replace(/^\$/, '').replace(/,/g, '');
    if (!/^\d*\.?\d{0,2}$/.test(t) || t === '' || t === '.') return { err: 'Enter an amount like 12.50.' };
    const c = cents(t);
    if (c <= 0) return { err: 'Amount must be more than 0.' };
    if (c > MAX_CENTS) return { err: 'Amount must be under $1,000,000.' };
    return { c };
  }
  const csvCell = v => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s) || /^[=+\-@]/.test(s.trimStart())) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const toCsv = entries => ['Date,Type,Category,Amount,Note'].concat(entries.map(e =>
    [e.date, e.kind, e.category, (cents(e.amount) / 100).toFixed(2), e.note].map(csvCell).join(','))).join('\n');

  /* ---------- formatting ---------- */
  const $c = c => PA.money(c / 100);
  const short = c => { const d = Math.round(c / 100); return '$' + (d >= 10000 ? (d / 1000).toFixed(d >= 100000 ? 0 : 1).replace(/\.0$/, '') + 'k' : d.toLocaleString()); };
  const monthName = (ym, long = true) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString(undefined, { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined });
  const ordinal = n => { const v = n % 100; return n + (['th', 'st', 'nd', 'rd'][(v - 20) % 10] || ['th', 'st', 'nd', 'rd'][v] || 'th'); };
  const when = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;

  /* ---------- data access ---------- */
  const load = () => {
    const all = PA.store.all('money');
    return { entries: all.filter(isEntry), bills: all.filter(x => x && x.kind === 'bill'), budgets: PA.store.pref('money').budgets || {} };
  };
  const changed = () => { PA.emit('money:changed'); PA.refreshBadges(); };
  const putEntry = o => { PA.store.put('money', o); changed(); };
  const delDoc = id => { PA.store.del('money', id); changed(); };

  /* ---------- form helpers ---------- */
  let uidn = 0;
  const field = (label, input) => { const id = 'mn' + (++uidn); input.id = id; return h('div', { style: 'display:grid;gap:4px;align-content:start' }, h('label', { htmlFor: id, text: label }), input); };
  const setOptions = (sel, list, val) => sel.replaceChildren(...list.map(c => h('option', { value: c, text: c, selected: c === val })));
  const catSelect = (list, val) => { const s = h('select'); setOptions(s, list, val); return s; };
  const catsFor = k => k === 'income' ? INC : EXP;
  const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const amt = e => $c(cents(e.amount));
  const errBox = () => h('p', { class: 'small accent', role: 'alert', style: 'margin:0;min-height:0' });
  const showErr = (box, input, msg) => { box.textContent = msg || ''; if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); };
  const gridStyle = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;align-items:start';
  const kindToggle = (get, set) => {
    const b = k => h('button', { type: 'button', text: k === 'expense' ? 'Expense' : 'Income', onclick: () => { set(k); sync(); } });
    const be = b('expense'), bi = b('income');
    const sync = () => { for (const [x, k] of [[be, 'expense'], [bi, 'income']]) { x.classList.toggle('primary', get() === k); x.setAttribute('aria-pressed', get() === k); } };
    sync();
    return h('div', { class: 'row', role: 'group', attrs: { 'aria-label': 'Entry type' } }, be, bi);
  };

  /* ---------- modals ---------- */
  function entryModal(e) {
    let kind = e.kind;
    const amount = h('input', { type: 'text', value: (cents(e.amount) / 100).toFixed(2), attrs: { inputmode: 'decimal' } });
    const cat = catSelect(catsFor(kind), e.category);
    const date = h('input', { type: 'date', value: e.date });
    const note = h('input', { type: 'text', value: e.note || '', maxLength: 120 });
    const err = errBox();
    const toggle = kindToggle(() => kind, k => { kind = k; setOptions(cat, catsFor(k)); });
    const m = PA.modal(h('h3', { text: 'Edit entry' }), h('form', { style: 'display:grid;gap:12px', onsubmit: ev => {
      ev.preventDefault();
      const p = parseAmount(amount.value);
      showErr(err, amount, p.err);
      if (p.err) return amount.focus();
      if (!validDate(date.value)) { showErr(err, date, 'Pick a date.'); return date.focus(); }
      putEntry({ ...e, kind, amount: p.c / 100, category: cat.value, date: date.value, note: note.value.trim() });
      m.close();
    } }, toggle, field('Amount', amount), err, field('Category', cat), field('Date', date), field('Note', note),
      h('div', { class: 'row' }, h('button', { class: 'primary', type: 'submit', text: 'Save' }), h('button', { type: 'button', text: 'Cancel', onclick: () => m.close() }))));
  }
  function billModal(b) {
    b = b || { name: '', amount: '', dayOfMonth: 1, category: 'Bills & utilities', active: true };
    const name = h('input', { type: 'text', value: b.name, maxLength: 60 });
    const amount = h('input', { type: 'text', value: b.amount === '' ? '' : (cents(b.amount) / 100).toFixed(2), attrs: { inputmode: 'decimal' } });
    const day = h('input', { type: 'number', value: b.dayOfMonth, min: 1, max: 31, step: 1 });
    const cat = catSelect(EXP, b.category);
    const active = h('input', { type: 'checkbox', checked: b.active !== false });
    const err = errBox();
    const m = PA.modal(h('h3', { text: b.id ? 'Edit bill' : 'Add bill' }), h('form', { style: 'display:grid;gap:12px', onsubmit: ev => {
      ev.preventDefault();
      if (!name.value.trim()) { showErr(err, name, 'Give the bill a name.'); return name.focus(); }
      showErr(err, name, '');
      const p = parseAmount(amount.value);
      showErr(err, amount, p.err);
      if (p.err) return amount.focus();
      const d = Math.floor(+day.value);
      if (!(d >= 1 && d <= 31)) { showErr(err, day, 'Day must be 1 to 31.'); return day.focus(); }
      putEntry({ ...b, kind: 'bill', name: name.value.trim(), amount: p.c / 100, dayOfMonth: d, category: cat.value, active: active.checked });
      m.close();
    } }, field('Name', name), field('Amount', amount), field('Day of month (31 uses the last day of shorter months)', day), err, field('Category', cat),
      h('div', { class: 'row' }, active, h('label', { htmlFor: (active.id = 'mn' + (++uidn)), text: 'Active' })),
      h('div', { class: 'row' },
        h('button', { class: 'primary', type: 'submit', text: 'Save' }),
        h('button', { type: 'button', text: 'Cancel', onclick: () => m.close() }),
        b.id && h('button', { type: 'button', class: 'danger', text: 'Delete', onclick: async () => { m.close(); if (await PA.confirm(`Delete the bill "${b.name}"?`, 'Delete')) delDoc(b.id); } }))));
  }
  function budgetsModal() {
    const cur = PA.store.pref('money').budgets || {};
    const inputs = EXP.map(c => h('input', { type: 'text', value: cur[c] > 0 ? (cents(cur[c]) / 100).toFixed(2) : '', attrs: { inputmode: 'decimal', placeholder: 'No budget' } }));
    const err = errBox();
    const m = PA.modal(h('h3', { text: 'Edit budgets' }), h('p', { class: 'muted small', text: 'Monthly limit per category. Leave blank for no budget.' }),
      h('form', { style: 'display:grid;gap:12px', onsubmit: ev => {
        ev.preventDefault();
        const out = {};
        for (let i = 0; i < EXP.length; i++) {
          const v = inputs[i].value.trim();
          if (!v) { showErr(err, inputs[i], ''); continue; }
          const p = parseAmount(v);
          if (p.err) { showErr(err, inputs[i], `${EXP[i]}: ${p.err}`); return inputs[i].focus(); }
          out[EXP[i]] = p.c / 100;
        }
        PA.store.setPref('money', { ...PA.store.pref('money'), budgets: out });
        changed(); m.close(); PA.toast('Budgets saved');
      } }, h('div', { style: gridStyle }, EXP.map((c, i) => field(c, inputs[i]))), err,
        h('div', { class: 'row' }, h('button', { class: 'primary', type: 'submit', text: 'Save budgets' }), h('button', { type: 'button', text: 'Cancel', onclick: () => m.close() }))));
  }
  async function copyCsv() {
    const csv = toCsv(load().entries.sort((a, b) => b.date.localeCompare(a.date)));
    try { await navigator.clipboard.writeText(csv); PA.toast('CSV copied'); return; } catch {}
    const ta = h('textarea', { readOnly: true, value: csv, attrs: { 'aria-label': 'CSV text' } });
    PA.modal(h('h3', { text: 'Copy as CSV' }), h('p', { class: 'muted small', text: 'Copy this text with Select all, then Copy.' }), ta);
    setTimeout(() => { ta.focus(); ta.select(); }, 20);
  }

  /* ---------- the view ---------- */
  let ym = PA.today().slice(0, 7), query = '', showAll = false;
  const R = {}; // data regions

  function renderHero(S) {
    const kids = [h('p', { class: 'muted', style: 'margin:0 0 6px;font-weight:700', text: 'Left to spend this month' })];
    if (!S.budgetTotal) {
      kids.push(h('p', { class: 'big', text: 'No budget yet' }),
        h('p', { class: 'muted', text: 'Set a monthly limit for the categories you want to track.' }),
        h('button', { class: 'primary', text: 'Set budgets', onclick: budgetsModal }));
    } else {
      kids.push(h('p', { class: ['big', S.left < 0 ? 'accent' : ''].join(' '), text: (S.left < 0 ? '-' : '') + $c(Math.abs(S.left)) }),
        h('p', { class: 'muted', style: 'margin-top:10px', text: `Spent ${$c(S.spentBudgeted)} of ${$c(S.budgetTotal)}` +
          ` · ${S.daysLeft} ${S.daysLeft === 1 ? 'day' : 'days'} left` + (S.perDay ? ` · about ${$c(S.perDay)}/day` : S.left < 0 ? ` · over by ${$c(-S.left)}` : '') }));
    }
    R.hero.replaceChildren(...kids);
  }

  function renderCats(S) {
    const rows = [];
    const cats = [...new Set([...EXP, ...Object.keys(S.spent)])];
    for (const c of cats) {
      const b = S.budget[c], sp = S.spent[c] || 0;
      if (!b && !sp) continue;
      if (b) {
        const over = sp > b;
        rows.push(h('li', { style: 'display:block' },
          h('div', { class: 'row', style: 'justify-content:space-between;gap:8px;margin-bottom:6px' },
            h('strong', { text: c }),
            h('span', { class: ['small', over ? 'accent' : 'muted'].join(' '), style: over ? 'font-weight:700' : '', text: over ? `${$c(sp)} of ${$c(b)} · over by ${$c(sp - b)}` : `${$c(sp)} of ${$c(b)} · ${$c(b - sp)} left` })),
          h('div', { class: 'meter', attrs: { 'aria-hidden': 'true' } }, h('i', { class: over ? 'red' : '', style: `width:${Math.min(100, Math.round(sp / b * 100))}%` }))));
      } else {
        rows.push(h('li', { style: 'justify-content:space-between' }, h('span', { text: c }), h('span', { class: 'muted', text: `${$c(sp)} · no budget` })));
      }
    }
    R.cats.replaceChildren(rows.length ? h('ul', { class: 'list' }, rows) : h('p', { class: 'empty', text: 'No spending this month yet.' }));
  }

  function renderIvs(S) {
    const big = (label, c, cls) => h('div', {}, h('p', { class: 'muted small', style: 'margin:0', text: label }), h('p', { class: 'big ' + (cls || ''), style: 'font-size:clamp(30px,7vw,44px)', text: $c(c) }));
    R.ivs.replaceChildren(
      h('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:12px' }, big('Income', S.income), big('Spending', S.total)),
      h('p', { style: 'margin:12px 0 0;font-weight:700' }, 'Net ', h('span', { class: S.net < 0 ? 'accent' : '', text: (S.net < 0 ? '-' : '') + $c(Math.abs(S.net)) })));
  }

  function renderHist(entries) {
    const t = monthTotals(entries, ym, 6), max = Math.max(1, ...t.map(x => x.c));
    const avg = Math.round(t.reduce((s, x) => s + x.c, 0) / t.length), H = 100;
    if (t.every(x => !x.c)) { R.hist.replaceChildren(h('p', { class: 'empty', text: 'No spending in the last 6 months yet.' })); return; }
    const summary = t.map(x => `${monthName(x.ym, false)} ${$c(x.c)}`).join(', ');
    const cols = t.map(x => h('div', { style: 'flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px' },
      h('div', { style: `width:70%;max-width:44px;height:${Math.max(2, Math.round(x.c / max * H))}px;border-radius:4px 4px 0 0;background:var(${x.ym === ym ? '--ink' : '--grey'})` })));
    const labels = t.map(x => h('span', { class: 'small', style: 'flex:1;text-align:center;font-variant-numeric:tabular-nums;line-height:1.3;font-weight:' + (x.ym === ym ? 800 : 400) }, monthName(x.ym, false), h('br'), short(x.c)));
    R.hist.replaceChildren(
      h('div', { role: 'img', attrs: { 'aria-label': 'Spending per month: ' + summary + '. Average ' + $c(avg) + '.' } },
        h('div', { style: 'position:relative;display:flex;gap:6px;align-items:flex-end;height:' + H + 'px;border-bottom:2px solid var(--ink)' },
          h('div', { style: `position:absolute;left:0;right:0;bottom:${Math.round(avg / max * H)}px;border-top:2px dashed var(--grey);pointer-events:none` }), cols),
        h('div', { style: 'display:flex;gap:6px;margin-top:4px', attrs: { 'aria-hidden': 'true' } }, labels)),
      h('p', { class: 'note', style: 'margin:8px 0 0', text: `Dashed line: average ${$c(avg)} a month. Darker bar: selected month.` }));
  }

  function renderBills(bills, entries) {
    const today = PA.today(), soon = new Map(dueSoon(bills, entries, today, 7).map(x => [x.bill.id + x.date, x]));
    const rows = bills.slice().sort((a, b) => dueDate(ym, a.dayOfMonth).localeCompare(dueDate(ym, b.dayOfMonth))).map(b => {
      const due = dueDate(ym, b.dayOfMonth), paid = billPaid(entries, b, due), s = soon.get(b.id + due);
      const state = b.active === false ? h('span', { class: 'tag muted', text: 'Paused' })
        : paid ? h('span', { class: 'tag', text: 'Paid' })
        : s ? h('span', { class: 'tag', style: 'background:var(--ink);color:var(--bg);border-color:var(--ink)', text: 'Due ' + when(s.inDays) })
        : h('span', { class: 'tag muted', text: due < today ? 'Overdue' : 'Upcoming' });
      return h('li', { style: s && !paid ? 'border-left:5px solid var(--ink);padding-left:10px' : '' },
        h('div', { class: 'grow' }, h('strong', { text: b.name }), h('div', { class: 'muted small', text: `Due the ${ordinal(Math.min(b.dayOfMonth, dim(ym)))} · ${amt(b)} · ${b.category}` })),
        h('div', { class: 'row', style: 'justify-content:flex-end' }, state,
          b.active !== false && !paid && h('button', { text: 'Mark paid', attrs: { 'aria-label': `Mark ${b.name} paid` }, onclick: () => {
            putEntry({ kind: 'expense', amount: cents(b.amount) / 100, date: ym === ymOf(today) ? today : due, category: b.category, note: b.name });
            PA.toast(`${b.name} marked paid`);
          } }),
          h('button', { class: 'ghost', text: 'Edit', attrs: { 'aria-label': `Edit ${b.name}` }, onclick: () => billModal(b) })));
    });
    R.bills.replaceChildren(rows.length ? h('ul', { class: 'list' }, rows) : h('p', { class: 'empty', text: 'No recurring bills yet. Add rent, phone or subscriptions to see when they are due.' }));
  }

  function renderList(entries) {
    const q = query.trim().toLowerCase();
    let rows = entries.filter(e => q ? [e.note, e.category, e.date, (cents(e.amount) / 100).toFixed(2)].join(' ').toLowerCase().includes(q) : ymOf(e.date) === ym);
    rows.sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
    const total = rows.length;
    if (!showAll) rows = rows.slice(0, 40);
    const items = rows.map(e => h('li', {},
      h('div', { class: 'grow' }, h('strong', { text: e.category }), h('span', { class: 'muted small', text: ' · ' + PA.fmtDate(e.date) }), e.note && h('div', { class: 'small', style: 'overflow-wrap:anywhere', text: e.note })),
      h('strong', { style: 'font-variant-numeric:tabular-nums', text: (e.kind === 'income' ? '+' : '-') + amt(e) }),
      h('div', { class: 'row' },
        h('button', { class: 'ghost', text: 'Edit', attrs: { 'aria-label': `Edit ${e.category} ${e.date}` }, onclick: () => entryModal(e) }),
        h('button', { class: 'ghost', text: 'Delete', attrs: { 'aria-label': `Delete ${e.category} ${e.date}` }, onclick: async () => { if (await PA.confirm('Delete this entry?', 'Delete')) delDoc(e.id); } }))));
    R.list.replaceChildren(items.length ? h('ul', { class: 'list' }, items) : h('p', { class: 'empty', text: q ? 'No entries match your search.' : 'No entries this month yet.' }),
      ...(total > rows.length ? [h('button', { text: `Show all ${total}`, onclick: () => { showAll = true; render(); } })] : []));
  }

  function render() {
    if (!R.hero) return;
    const { entries, bills, budgets } = load(), S = summarize(entries, budgets, ym, PA.today());
    R.month.textContent = monthName(ym);
    R.status.textContent = S.budgetTotal ? (S.left < 0 ? `Over budget by ${$c(-S.left)}` : `${$c(S.left)} left to spend`) : 'Track spending against monthly budgets';
    renderHero(S); renderCats(S); renderIvs(S); renderHist(entries); renderBills(bills, entries); renderList(entries);
  }

  function checkin(out, btn) {
    return async () => {
      const { entries, budgets } = load(), S = summarize(entries, budgets, ym, PA.today());
      const cats = Object.keys(S.budget).map(c => `${c}: spent ${$c(S.spent[c] || 0)} of ${$c(S.budget[c])}`).join('; ') || 'no budgets set';
      const hist = monthTotals(entries, ym, 4).slice(0, 3).map(x => `${monthName(x.ym, false)} ${$c(x.c)}`).join(', ');
      const prompt = 'You are a friendly budgeting helper. Give exactly 3 short, practical suggestions to stay within budget for the rest of this month. Plain text, a numbered list, under 100 words, no markdown, no judgment.\n' +
        `Budget by category: ${cats}\nIncome this month: ${$c(S.income)}\nTotal spent this month: ${$c(S.total)}\nDays left in month: ${S.daysLeft}\nSpending in the 3 months before this one: ${hist}`;
      btn.disabled = true; out.hidden = false; out.textContent = 'Thinking...';
      try { await PA.ai.ask(prompt, { tier: 'quick', onText: t => { out.textContent = t; } }); }
      catch (e) { out.textContent = PA.ai.errText(e); }
      btn.disabled = false;
    };
  }

  function mount(el) {
    const today = PA.today();
    R.month = h('span', { style: 'min-width:9ch;text-align:center;font-weight:700', attrs: { 'aria-live': 'polite' } });
    R.status = h('p', {});
    const go = n => { ym = shiftYm(ym, n); showAll = false; render(); };

    // quick add form (built once)
    let kind = 'expense';
    const amount = h('input', { type: 'text', attrs: { inputmode: 'decimal', placeholder: '0.00' } });
    const cat = catSelect(EXP, 'Groceries');
    const date = h('input', { type: 'date', value: today });
    const note = h('input', { type: 'text', maxLength: 120, attrs: { placeholder: 'Optional' } });
    const err = errBox();
    const toggle = kindToggle(() => kind, k => { kind = k; setOptions(cat, catsFor(k)); });
    const form = h('form', { style: 'display:grid;gap:10px', onsubmit: e => {
      e.preventDefault();
      const p = parseAmount(amount.value);
      showErr(err, amount, p.err);
      if (p.err) return amount.focus();
      if (!validDate(date.value)) { showErr(err, amount, 'Pick a date.'); return date.focus(); }
      putEntry({ kind, amount: p.c / 100, date: date.value, category: cat.value, note: note.value.trim() });
      ym = ymOf(date.value); showAll = false;
      amount.value = ''; note.value = ''; amount.focus(); render();
      PA.toast(kind === 'income' ? 'Income added' : 'Expense added');
    } }, toggle,
      h('div', { style: gridStyle }, field('Amount', amount), field('Category', cat), field('Date', date), field('Note', note)), err,
      h('div', { class: 'row' }, h('button', { class: 'primary', type: 'submit', text: 'Add' })));

    const search = h('input', { type: 'search', attrs: { placeholder: 'Search all entries' }, oninput: e => { query = e.target.value; showAll = false; render(); } });
    R.hero = h('div', { class: 'card' }); R.cats = h('div'); R.ivs = h('div'); R.hist = h('div'); R.bills = h('div'); R.list = h('div');
    const card = (title, ...kids) => h('div', { class: 'card' }, h('h3', { text: title }), ...kids);

    const aiOut = h('div', { class: 'ai', hidden: true, attrs: { 'aria-live': 'polite' } });
    const aiBtn = h('button', { text: 'Get 3 suggestions' });
    aiBtn.onclick = checkin(aiOut, aiBtn);
    const aiCard = card('Budget check-in', h('p', { class: 'muted small', text: 'Claude sees only totals per category, never your notes.' }), aiBtn, aiOut, h('p', { class: 'note', style: 'margin:8px 0 0', text: 'Not financial advice.' }));
    aiCard.hidden = true;
    PA.ai.available().then(ok => { aiCard.hidden = !ok; });

    el.append(
      h('div', { class: 'head' }, h('div', {}, h('h2', { text: 'Money' }), R.status),
        h('div', { class: 'row' },
          h('button', { class: 'icon', text: '\u2039', attrs: { 'aria-label': 'Previous month' }, onclick: () => go(-1) }), R.month,
          h('button', { class: 'icon', text: '\u203A', attrs: { 'aria-label': 'Next month' }, onclick: () => go(1) }),
          h('button', { text: 'Edit budgets', onclick: budgetsModal }), h('button', { text: 'Copy as CSV', onclick: copyCsv }))),
      R.hero,
      h('div', { class: 'grid', style: 'margin-top:16px' },
        card('Add entry', form),
        card('Spending by category', R.cats),
        card('Income vs spending', R.ivs),
        card('Last 6 months', R.hist),
        card('Bills this month', R.bills, h('div', { style: 'margin-top:8px' }, h('button', { text: 'Add bill', onclick: () => billModal() }))),
        aiCard),
      h('div', { class: 'card', style: 'margin-top:16px' }, h('h3', { text: 'Entries' }),
        h('div', { style: 'margin-bottom:8px' }, field('Search (shows all months while searching)', search)), R.list));

    PA.store.on('money', () => { render(); PA.refreshBadges(); });
    PA.store.on('prefs', render);
    render();
  }

  PA.register({
    id: 'money', label: 'Money', order: 50, mount,
    show() { ym = ymOf(PA.today()); render(); },
    badge() {
      const { entries, bills } = load();
      const n = dueSoon(bills, entries, PA.today(), 3).filter(x => !x.paid).length;
      return n || null;
    },
    todayCard(el) {
      const { entries, bills, budgets } = load(), today = PA.today(), S = summarize(entries, budgets, ymOf(today), today);
      const soon = dueSoon(bills, entries, today, 7).filter(x => !x.paid);
      const amount = h('input', { type: 'text', attrs: { inputmode: 'decimal', placeholder: '0.00' } });
      const cat = catSelect(EXP, 'Groceries');
      const err = errBox();
      el.replaceChildren(
        h('h3', { text: 'Money' }),
        S.budgetTotal
          ? h('div', {}, h('p', { class: 'big ' + (S.left < 0 ? 'accent' : ''), text: (S.left < 0 ? '-' : '') + $c(Math.abs(S.left)) }),
            h('p', { class: 'muted small', text: 'left to spend' + (S.perDay ? ` · about ${$c(S.perDay)}/day` : '') }))
          : h('p', { class: 'muted', text: 'No budgets set yet. Open Money to set them.' }),
        soon.length ? h('p', { class: 'small', text: 'Bills due in 7 days: ' + soon.map(x => `${x.bill.name} ${amt(x.bill)} (${when(x.inDays)})`).join(', ') }) : h('p', { class: 'muted small', text: 'No bills due in the next 7 days.' }),
        h('form', { class: 'row', onsubmit: e => {
          e.preventDefault();
          const p = parseAmount(amount.value);
          showErr(err, amount, p.err);
          if (p.err) return amount.focus();
          putEntry({ kind: 'expense', amount: p.c / 100, date: PA.today(), category: cat.value, note: '' });
          PA.toast('Expense added');
        } }, h('label', { style: 'position:absolute;left:-9999px', htmlFor: (amount.id = 'mn' + (++uidn)), text: 'Expense amount' }), amount,
          h('label', { style: 'position:absolute;left:-9999px', htmlFor: (cat.id = 'mn' + (++uidn)), text: 'Expense category' }), cat,
          h('button', { type: 'submit', text: '+ Expense' })), err);
    },
  });
}
