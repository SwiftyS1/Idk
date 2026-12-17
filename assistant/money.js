/* Money & side hustle. Owns the `money` list and the `money` pref. See CONTRACT.md. */
{ 'use strict';
  const INCOME_SOURCES = ['Depop', 'eBay', 'FB Marketplace', 'Gig', 'Job', 'Other'];
  const CATEGORIES = ['Food', 'Transport', 'Bills', 'Shopping', 'Fun', 'Inventory', 'Fees', 'Other'];
  const COST_CATS = ['Inventory', 'Fees'];
  const DEF_HUSTLE = ['Depop', 'eBay', 'FB Marketplace', 'Gig'];
  const DEF_GOAL = 1000;

  /* ---------- pure math (all money in integer cents, months as 'YYYY-MM') ---------- */
  const cents = x => Math.round((+x || 0) * 100);
  const fromC = c => c / 100;
  const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };
  const daysInMonth = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  // days left in month `ym` as of `today` (YYYY-MM-DD), counting today. Past month 0, future month all days.
  const daysLeft = (ym, today) => { const cur = today.slice(0, 7); if (ym < cur) return 0; if (ym > cur) return daysInMonth(ym); return daysInMonth(ym) - Number(today.slice(8, 10)) + 1; };
  // cents needed per day to close remaining gap (rounded up to the cent)
  const perDayC = (goalC, hustleC, left) => { const rem = Math.max(0, goalC - hustleC); return left > 0 ? Math.ceil(rem / left) : rem; };
  const monthTotals = (entries, ym, hustle) => {
    const t = {incomeC: 0, expenseC: 0, hustleC: 0, costC: 0, bySource: {}, byCat: {}};
    for (const e of entries) {
      if (!e || typeof e.date !== 'string' || e.date.slice(0, 7) !== ym) continue;
      const c = cents(e.amount); if (!(c > 0)) continue;
      if (e.kind === 'income') {
        const s = e.source || 'Other';
        t.incomeC += c; t.bySource[s] = (t.bySource[s] || 0) + c;
        if (hustle.includes(s)) t.hustleC += c;
      } else if (e.kind === 'expense') {
        const k = e.category || 'Other';
        t.expenseC += c; t.byCat[k] = (t.byCat[k] || 0) + c;
        if (COST_CATS.includes(k)) t.costC += c;
      }
    }
    t.profitC = t.hustleC - t.costC; t.netC = t.incomeC - t.expenseC;
    return t;
  };
  const series = (entries, endYm, n, hustle) => { const out = []; for (let i = n - 1; i >= 0; i--) { const ym = shiftMonth(endYm, -i); out.push({ym, hustleC: monthTotals(entries, ym, hustle).hustleC}); } return out; };
  // returns cents (positive, < 1,000,000.00) or null
  const parseAmt = s => { const t = String(s ?? '').replace(/[$,\s]/g, ''); if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null; const c = cents(Number(t)); return c >= 1 && c < 100000000 ? c : null; };
  const csvCell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

  PA.register({
    id: 'money', label: 'Money', order: 50,
    mount(el) { mountMoney(el); },
    badge() { return null; },
    todayCard(el) { fillCard(el); },
  });

  /* ---------- shared settings helpers ---------- */
  function settings() {
    const p = PA.store.pref('money') || {};
    const goal = +p.goal > 0 ? +p.goal : DEF_GOAL;
    const hustle = Array.isArray(p.hustleSources) ? p.hustleSources.filter(x => typeof x === 'string') : DEF_HUSTLE;
    const budgets = p.budgets && typeof p.budgets === 'object' ? p.budgets : {};
    return {goal, goalC: cents(goal), hustle, budgets, saved: p};
  }
  const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString(undefined, {month: 'long', year: 'numeric'}); };
  const shortMonth = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString(undefined, {month: 'short'}); };
  const M = c => PA.money(fromC(c));
  const option = (v, sel) => PA.h('option', {value: v, text: v, selected: v === sel});
  let fid = 0;
  const field = (label, input) => { const id = 'mf' + (++fid); input.id = id; return PA.h('div', {class: 'stack-v', style: 'gap:2px'}, PA.h('label', {for: id, text: label}), input); };
  const amountInput = () => PA.h('input', {type: 'text', inputMode: 'decimal', placeholder: '0.00', autocomplete: 'off'});
  const saveEntry = o => { const r = PA.store.put('money', o); PA.emit('money:changed'); return r; };

  /* ---------- Today card ---------- */
  function fillCard(el) {
    const S = settings(), today = PA.today(), ym = today.slice(0, 7);
    const t = monthTotals(PA.store.all('money'), ym, S.hustle);
    const left = daysLeft(ym, today), need = perDayC(S.goalC, t.hustleC, left);
    const pct = Math.min(100, S.goalC ? t.hustleC / S.goalC * 100 : 0);
    const err = PA.h('p', {class: 'accent small', role: 'alert'});
    const amt = amountInput(), src = PA.h('select', {}, ...INCOME_SOURCES.map(s => option(s, 'Depop')));
    amt.setAttribute('aria-label', 'Sale amount'); src.setAttribute('aria-label', 'Sale source');
    const form = PA.h('form', {class: 'row', onsubmit: ev => {
      ev.preventDefault();
      const c = parseAmt(amt.value);
      if (c == null) { err.textContent = 'Enter an amount above 0 and under 1,000,000.'; amt.focus(); return; }
      saveEntry({kind: 'income', amount: fromC(c), date: PA.today(), category: '', source: src.value, note: ''});
      PA.toast('Logged ' + M(c)); fillCard(el);
    }}, amt, src, PA.h('button', {class: 'primary', type: 'submit', text: '+ Log sale'}));
    el.replaceChildren(
      PA.h('h3', {text: 'Side hustle'}),
      PA.h('div', {class: 'row', style: 'align-items:baseline'}, PA.h('span', {class: 'big', style: 'font-size:44px', text: M(t.hustleC)}), PA.h('span', {class: 'muted', text: 'of ' + PA.money(S.goal)})),
      PA.h('div', {class: 'meter', style: 'margin:10px 0', attrs: {role: 'img', 'aria-label': Math.round(pct) + ' percent of goal'}}, PA.h('i', {style: 'width:' + pct + '%'})),
      PA.h('p', {class: 'small muted', text: t.hustleC >= S.goalC ? 'Goal reached this month.' : (left > 0 ? M(need) + '/day to hit goal' : M(S.goalC - t.hustleC) + ' short this month')}),
      form, err);
  }

  /* ---------- main view ---------- */
  function mountMoney(el) {
    let ym = PA.today().slice(0, 7), qTab = 'income', search = '';
    const monthEl = PA.h('span', {style: 'font-weight:800;min-width:150px;text-align:center', attrs: {'aria-live': 'polite'}});
    const prev = PA.h('button', {class: 'icon', text: '\u2039', attrs: {'aria-label': 'Previous month'}, onclick: () => { ym = shiftMonth(ym, -1); render(); }});
    const next = PA.h('button', {class: 'icon', text: '\u203A', attrs: {'aria-label': 'Next month'}, onclick: () => { ym = shiftMonth(ym, 1); render(); }});
    const heroEl = PA.h('div', {style: 'margin-bottom:20px'});
    const cardsEl = PA.h('div', {class: 'grid', style: 'margin-bottom:24px'});
    const listEl = PA.h('div');
    const countEl = PA.h('span', {class: 'muted small'});

    const head = PA.h('div', {class: 'head'},
      PA.h('div', {}, PA.h('h2', {text: 'Money'}), PA.h('p', {text: 'Budget and side-hustle goal.'})),
      PA.h('div', {class: 'row'}, prev, monthEl, next));

    /* quick add (persistent so typing is never lost) */
    const qErr = PA.h('p', {class: 'accent small', role: 'alert', style: 'margin:6px 0 0'});
    const tabInc = PA.h('button', {type: 'button', text: 'Income', attrs: {role: 'tab'}, onclick: () => setTab('income')});
    const tabExp = PA.h('button', {type: 'button', text: 'Expense', attrs: {role: 'tab'}, onclick: () => setTab('expense')});
    const qAmt = amountInput(), qSel = PA.h('select'), qDate = PA.h('input', {type: 'date', value: PA.today()}), qNote = PA.h('input', {type: 'text', maxLength: 120, placeholder: 'Optional'});
    const qSelWrap = field('Source', qSel);
    const qSelLabel = qSelWrap.querySelector('label');
    function setTab(t) {
      qTab = t;
      tabInc.className = t === 'income' ? 'primary' : ''; tabExp.className = t === 'expense' ? 'primary' : '';
      tabInc.setAttribute('aria-selected', t === 'income'); tabExp.setAttribute('aria-selected', t === 'expense');
      qSelLabel.textContent = t === 'income' ? 'Source' : 'Category';
      qSel.replaceChildren(...(t === 'income' ? INCOME_SOURCES : CATEGORIES).map(s => option(s, t === 'income' ? 'Depop' : 'Food')));
      qErr.textContent = '';
    }
    const quick = PA.h('form', {class: 'card', onsubmit: ev => {
      ev.preventDefault();
      const c = parseAmt(qAmt.value);
      if (c == null) { qErr.textContent = 'Enter an amount above 0 and under 1,000,000.'; qAmt.focus(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(qDate.value)) { qErr.textContent = 'Pick a date.'; qDate.focus(); return; }
      qErr.textContent = '';
      saveEntry({kind: qTab, amount: fromC(c), date: qDate.value, category: qTab === 'expense' ? qSel.value : '', source: qTab === 'income' ? qSel.value : '', note: qNote.value.trim().slice(0, 120)});
      qAmt.value = ''; qNote.value = ''; qAmt.focus();
      ym = qDate.value.slice(0, 7); render();
      PA.toast((qTab === 'income' ? 'Income' : 'Expense') + ' added: ' + M(c));
    }},
      PA.h('h3', {text: 'Quick add'}),
      PA.h('div', {class: 'row', role: 'tablist', attrs: {'aria-label': 'Entry type'}, style: 'margin-bottom:10px'}, tabInc, tabExp),
      PA.h('div', {class: 'row', style: 'align-items:flex-end'},
        field('Amount', qAmt), qSelWrap, field('Date', qDate), field('Note', qNote),
        PA.h('button', {class: 'primary', type: 'submit', text: 'Add'})),
      qErr);
    setTab('income');

    /* coach (persistent) */
    const coachEl = PA.h('div', {style: 'margin:24px 0'});
    (async () => {
      let ok = false; try { ok = await PA.ai.available(); } catch {}
      if (!ok) return;
      const out = PA.h('div', {class: 'ai', hidden: true, attrs: {'aria-live': 'polite'}});
      const btn = PA.h('button', {text: 'Ask money coach', onclick: async () => {
        const S = settings(), today = PA.today(), cur = today.slice(0, 7), all = PA.store.all('money');
        const t = monthTotals(all, ym, S.hustle);
        const conv = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fromC(v)]));
        const data = {month: ym, today, goal: S.goal, hustleIncome: fromC(t.hustleC), hustleProfit: fromC(t.profitC), daysLeft: daysLeft(ym, today),
          incomeBySource: conv(t.bySource), spendingByCategory: conv(t.byCat), budgets: S.budgets, hustleSources: S.hustle,
          last3MonthsHustleIncome: series(all, shiftMonth(cur, -1), 3, S.hustle).map(x => ({month: x.ym, hustleIncome: fromC(x.hustleC)}))};
        btn.disabled = true; out.hidden = false; out.textContent = 'Thinking...';
        try {
          await PA.ai.ask('You are a practical money coach for someone who resells on Depop, eBay and Facebook Marketplace and does gig work. Using only these numbers (USD), give exactly 3 concrete, realistic actions to hit the monthly side-income goal this month (pricing, listing, or cutting a spending category). Under 120 words, plain text, numbered 1-3, no markdown.\n\nDATA:\n' + JSON.stringify(data), {tier: 'quick', onText: s => { out.textContent = s; }});
        } catch (e) { out.textContent = PA.ai.errText(e); }
        btn.disabled = false;
      }});
      coachEl.append(PA.h('h3', {text: 'Money coach', style: 'margin-bottom:10px'}), PA.h('div', {class: 'row', style: 'margin-bottom:10px'}, btn, PA.h('span', {class: 'note', text: 'Not financial advice.'})), out);
    })();

    /* entries header (persistent search) */
    const searchEl = PA.h('input', {type: 'search', placeholder: 'Search notes', attrs: {'aria-label': 'Search entries'}, oninput: () => { search = searchEl.value.trim().toLowerCase(); renderList(); }});
    const csvBtn = PA.h('button', {text: 'Copy as CSV', onclick: copyCsv});

    el.append(head, heroEl, quick, PA.h('div', {style: 'height:20px'}), cardsEl,
      PA.h('div', {class: 'head', style: 'margin-bottom:8px'}, PA.h('h3', {text: 'Entries'}), PA.h('div', {class: 'row'}, countEl, searchEl, csvBtn)),
      listEl, coachEl);

    /* ---------- rendering data parts ---------- */
    const monthEntries = () => PA.store.all('money').filter(e => e && typeof e.date === 'string' && e.date.slice(0, 7) === ym && (e.kind === 'income' || e.kind === 'expense'))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.created || 0) - (a.created || 0)));

    function barRow(label, valueText, pct, red) {
      return PA.h('div', {style: 'margin:0 0 10px'},
        PA.h('div', {class: 'row', style: 'justify-content:space-between;flex-wrap:nowrap'}, PA.h('span', {text: label, style: 'font-weight:700'}), PA.h('span', {class: red ? 'accent' : 'muted', text: valueText})),
        PA.h('div', {class: 'meter', style: 'height:10px'}, PA.h('i', {class: red ? 'red' : '', style: 'width:' + Math.max(0, Math.min(100, pct)) + '%'})));
    }

    function render() {
      monthEl.textContent = monthLabel(ym);
      const S = settings(), all = PA.store.all('money'), t = monthTotals(all, ym, S.hustle), today = PA.today();
      const left = daysLeft(ym, today), need = perDayC(S.goalC, t.hustleC, left), togo = Math.max(0, S.goalC - t.hustleC);
      const pct = Math.min(100, t.hustleC / S.goalC * 100);
      let sub;
      if (t.hustleC >= S.goalC) sub = 'Goal reached. ' + M(t.hustleC - S.goalC) + ' over.';
      else if (left === 0) sub = M(togo) + ' short \u00B7 month closed';
      else sub = `${M(togo)} to go \u00B7 ${left} day${left === 1 ? '' : 's'} left \u00B7 need ${M(need)}/day`;
      heroEl.replaceChildren(
        PA.h('p', {class: 'muted', style: 'margin:0 0 6px;font-weight:700', text: 'Side hustle this month'}),
        PA.h('div', {class: 'row', style: 'align-items:baseline;gap:14px'}, PA.h('span', {class: 'big', text: M(t.hustleC)}), PA.h('span', {class: 'muted', text: 'of ' + PA.money(S.goal) + ' goal'})),
        PA.h('div', {class: 'meter', style: 'margin:12px 0', attrs: {role: 'img', 'aria-label': Math.round(pct) + ' percent of goal'}}, PA.h('i', {style: 'width:' + pct + '%'})),
        PA.h('p', {style: 'margin:0', text: sub}),
        PA.h('p', {class: 'small', style: 'margin:4px 0 0'}, 'Hustle profit: ', PA.h('b', {class: t.profitC < 0 ? 'accent' : '', text: M(t.profitC)}), PA.h('span', {class: 'muted', text: ' (hustle income minus Inventory and Fees)'})));

      /* income by source */
      const srcs = Object.entries(t.bySource).sort((a, b) => b[1] - a[1]), maxS = srcs.length ? srcs[0][1] : 1;
      const cIncome = PA.h('div', {class: 'card'}, PA.h('h3', {text: 'Income by source'}),
        srcs.length ? srcs.map(([k, v]) => barRow(k + (S.hustle.includes(k) ? '' : ' (not hustle)'), M(v), v / maxS * 100)) : PA.h('p', {class: 'empty', text: 'No income logged this month.'}));

      /* spending vs budget */
      const budgeted = CATEGORIES.filter(k => +S.budgets[k] > 0), plain = Object.entries(t.byCat).filter(([k]) => !(+S.budgets[k] > 0)).sort((a, b) => b[1] - a[1]);
      const cBudget = PA.h('div', {class: 'card'}, PA.h('h3', {text: 'Spending vs budget'}),
        budgeted.length ? budgeted.map(k => { const lim = cents(S.budgets[k]), sp = t.byCat[k] || 0; return barRow(k, `${M(sp)} of ${M(lim)}${sp > lim ? ' \u00B7 over by ' + M(sp - lim) : ''}`, sp / lim * 100, sp > lim); })
          : PA.h('p', {class: 'muted small', text: 'No budgets set yet.'}),
        plain.length ? PA.h('div', {style: 'margin-top:8px'}, PA.h('p', {class: 'note', style: 'margin:0 0 4px', text: 'Without a budget'}), PA.h('ul', {class: 'list'}, plain.map(([k, v]) => PA.h('li', {style: 'padding:6px 0'}, PA.h('span', {class: 'grow', text: k}), PA.h('span', {text: M(v)}))))) : null,
        PA.h('button', {style: 'margin-top:8px', text: 'Edit budgets', onclick: editSettings}));

      /* net */
      const cNet = PA.h('div', {class: 'card'}, PA.h('h3', {text: 'Net this month'}),
        PA.h('div', {class: 'big' + (t.netC < 0 ? ' accent' : ''), text: (t.netC < 0 ? '\u2212' : '') + M(Math.abs(t.netC))}),
        PA.h('p', {class: 'muted small', style: 'margin-top:8px', text: `${M(t.incomeC)} in \u00B7 ${M(t.expenseC)} out`}));

      /* last 6 months */
      const ser = series(all, ym, 6, S.hustle), mx = Math.max(S.goalC, ...ser.map(x => x.hustleC), 1);
      const cChart = PA.h('div', {class: 'card'}, PA.h('h3', {text: 'Last 6 months'}),
        PA.h('div', {style: 'position:relative;height:140px;margin-top:8px', attrs: {role: 'img', 'aria-label': 'Side hustle income by month: ' + ser.map(x => shortMonth(x.ym) + ' ' + M(x.hustleC)).join(', ')}},
          PA.h('div', {style: `position:absolute;left:0;right:0;bottom:${S.goalC / mx * 100}%;border-top:2px dashed var(--red)`}),
          PA.h('div', {style: 'position:absolute;inset:0;display:flex;align-items:flex-end;gap:8px'}, ser.map(x =>
            PA.h('div', {style: 'flex:1;height:100%;display:flex;align-items:flex-end'}, PA.h('div', {style: `width:100%;height:${x.hustleC / mx * 100}%;min-height:${x.hustleC ? 2 : 0}px;background:${x.ym === ym ? 'var(--ink)' : 'var(--grey)'}`, title: M(x.hustleC)}))))),
        PA.h('div', {style: 'display:flex;gap:8px;margin-top:4px'}, ser.map(x => PA.h('span', {class: 'note', style: 'flex:1;text-align:center', text: shortMonth(x.ym)}))),
        PA.h('p', {class: 'note', style: 'margin-top:6px', text: 'Dashed line: ' + PA.money(S.goal) + ' goal'}));
      cardsEl.replaceChildren(cIncome, cBudget, cNet, cChart);
      renderList();
    }

    function renderList() {
      const all = monthEntries(), rows = search ? all.filter(e => [e.note, e.source, e.category].some(x => String(x || '').toLowerCase().includes(search))) : all;
      countEl.textContent = rows.length + (rows.length === 1 ? ' entry' : ' entries');
      if (!rows.length) { listEl.replaceChildren(PA.h('p', {class: 'empty', text: all.length ? 'Nothing matches your search.' : 'No entries this month. Add one above.'})); return; }
      listEl.replaceChildren(PA.h('ul', {class: 'list'}, rows.map(e => {
        const inc = e.kind === 'income', c = cents(e.amount), label = inc ? (e.source || 'Other') : (e.category || 'Other');
        return PA.h('li', {},
          PA.h('div', {class: 'grow'}, PA.h('div', {style: 'font-weight:700', text: label}), PA.h('div', {class: 'small muted', text: PA.fmtDate(e.date) + (e.note ? ' \u00B7 ' + e.note : '')})),
          PA.h('div', {style: 'font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap' + (inc ? '' : ';color:var(--grey)'), text: (inc ? '+' : '\u2212') + M(c)}),
          PA.h('button', {class: 'ghost', text: 'Edit', attrs: {'aria-label': `Edit ${label} ${M(c)}`}, onclick: () => editEntry(e)}),
          PA.h('button', {class: 'ghost danger', text: 'Delete', attrs: {'aria-label': `Delete ${label} ${M(c)}`}, onclick: async () => {
            if (await PA.confirm(`Delete ${label} ${M(c)} on ${PA.fmtDate(e.date)}?`, 'Delete')) { PA.store.del('money', e.id); PA.emit('money:changed'); PA.toast('Deleted'); }
          }}));
      })));
    }

    /* ---------- modals ---------- */
    function editEntry(e) {
      const inc = e.kind === 'income';
      const err = PA.h('p', {class: 'accent small', role: 'alert'});
      const list = inc ? INCOME_SOURCES.slice() : CATEGORIES.slice(), cur = inc ? e.source : e.category;
      if (cur && !list.includes(cur)) list.push(cur);
      const amt = amountInput(); amt.value = (cents(e.amount) / 100).toFixed(2);
      const sel = PA.h('select', {}, ...list.map(s => option(s, cur))), date = PA.h('input', {type: 'date', value: e.date}), note = PA.h('input', {type: 'text', maxLength: 120, value: e.note || ''});
      let m;
      const form = PA.h('form', {class: 'stack-v', onsubmit: ev => {
        ev.preventDefault();
        const c = parseAmt(amt.value);
        if (c == null) { err.textContent = 'Enter an amount above 0 and under 1,000,000.'; amt.focus(); return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { err.textContent = 'Pick a date.'; return; }
        saveEntry({...e, amount: fromC(c), date: date.value, category: inc ? '' : sel.value, source: inc ? sel.value : '', note: note.value.trim().slice(0, 120)});
        m.close(); PA.toast('Saved');
      }}, PA.h('h3', {text: inc ? 'Edit income' : 'Edit expense'}), field('Amount', amt), field(inc ? 'Source' : 'Category', sel), field('Date', date), field('Note', note), err,
        PA.h('div', {class: 'row'}, PA.h('button', {class: 'primary', type: 'submit', text: 'Save'}), PA.h('button', {type: 'button', text: 'Cancel', onclick: () => m.close()})));
      m = PA.modal(form);
    }

    function editSettings() {
      const S = settings(), err = PA.h('p', {class: 'accent small', role: 'alert'});
      const goal = amountInput(); goal.value = S.saved.goal > 0 ? String(S.saved.goal) : ''; goal.placeholder = String(DEF_GOAL);
      const bIn = {}; for (const k of CATEGORIES) { bIn[k] = amountInput(); bIn[k].value = +S.budgets[k] > 0 ? String(S.budgets[k]) : ''; bIn[k].placeholder = 'No budget'; }
      const cb = {}; for (const s of INCOME_SOURCES) cb[s] = PA.h('input', {type: 'checkbox', checked: S.hustle.includes(s)});
      let m;
      const form = PA.h('form', {class: 'stack-v', style: 'gap:12px', onsubmit: ev => {
        ev.preventDefault();
        const next = {...S.saved, budgets: {}, hustleSources: INCOME_SOURCES.filter(s => cb[s].checked)};
        delete next.id; delete next.created; delete next.updated;
        if (goal.value.trim()) { const c = parseAmt(goal.value); if (c == null) { err.textContent = 'Goal must be above 0 and under 1,000,000.'; goal.focus(); return; } next.goal = fromC(c); } else delete next.goal;
        for (const k of CATEGORIES) { const v = bIn[k].value.trim(); if (!v) continue; const c = parseAmt(v); if (c == null) { err.textContent = `${k} budget must be above 0 and under 1,000,000, or left empty.`; bIn[k].focus(); return; } next.budgets[k] = fromC(c); }
        PA.store.setPref('money', next); PA.emit('money:changed'); m.close(); PA.toast('Settings saved');
      }},
        PA.h('h3', {text: 'Goal and budgets'}), field('Monthly side-income goal ($)', goal),
        PA.h('p', {class: 'note', style: 'margin:0', text: 'Monthly spending limits. Leave empty for no budget.'}),
        ...CATEGORIES.map(k => field(k, bIn[k])),
        PA.h('fieldset', {style: 'border:2px solid var(--grey);padding:8px 12px'}, PA.h('legend', {class: 'small', style: 'font-weight:700', text: 'Sources that count as side hustle'}),
          ...INCOME_SOURCES.map(s => PA.h('label', {class: 'row', style: 'padding:4px 0;font-weight:400'}, cb[s], s))),
        err, PA.h('div', {class: 'row'}, PA.h('button', {class: 'primary', type: 'submit', text: 'Save'}), PA.h('button', {type: 'button', text: 'Cancel', onclick: () => m.close()})));
      m = PA.modal(form);
    }

    async function copyCsv() {
      const rows = monthEntries();
      const csv = [['date', 'type', 'source_or_category', 'amount', 'note'].join(',')].concat(rows.map(e => [e.date, e.kind, e.kind === 'income' ? e.source : e.category, (cents(e.amount) / 100).toFixed(2), e.note].map(csvCell).join(','))).join('\n');
      try { await navigator.clipboard.writeText(csv); PA.toast('CSV copied'); }
      catch {
        const ta = PA.h('textarea', {readOnly: true, value: csv, attrs: {'aria-label': 'CSV text'}}); ta.addEventListener('focus', () => ta.select());
        let m; m = PA.modal(PA.h('h3', {text: 'Copy this CSV', style: 'margin-bottom:10px'}), PA.h('p', {class: 'small muted', text: 'Copying was blocked. Select all and copy by hand.'}), ta, PA.h('div', {class: 'row', style: 'margin-top:10px'}, PA.h('button', {text: 'Close', onclick: () => m.close()})));
      }
    }

    PA.store.on('money', render);
    PA.store.on('prefs', render);
    render();
  }
}
