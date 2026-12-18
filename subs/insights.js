/* Insights screen (Insights squad). Charts are inline SVG built with createElementNS; text only via textContent. See CONTRACT.md and team/design.md section 6.
   PA.insights.model(subs, cur, today) is the pure calculation (used by tests). Claude is only called from the review button. */
{
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const S = () => PA.subs;
  const DUP_CATS = ['Music', 'Streaming', 'Cloud storage'];
  const CAT_ICON = {Streaming: 'play', Music: 'note', Software: 'grid', 'Cloud storage': 'cloud', News: 'book', Fitness: 'heart', Gaming: 'gamepad', Shopping: 'bag', Food: 'fork', Education: 'book', 'Phone & internet': 'signal', Other: 'tag'};
  const SR = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap';
  const MON = (y, m, long) => new Date(y, m, 1).toLocaleString(undefined, {month: long ? 'long' : 'short'});

  const svg = (tag, attrs, ...kids) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs || {}) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    for (const c of kids) if (c != null) e.append(c instanceof Node ? c : String(c));
    return e;
  };
  const icon = (n, s) => PA.icon(n, s);
  const live = s => s && (s.status === 'active' || s.status === 'trial');
  const cur = s => s.currency || 'USD';
  const catX = c => `var(--cat-${S().catSlug(c)}-x)`, catT = c => `var(--cat-${S().catSlug(c)}-t)`;
  const open = id => { if (typeof S().open === 'function') S().open(id); else PA.toast('The detail view is not available yet.'); };

  // ---------- model (pure) ----------
  function model(subs, currency, today) {
    today = today || PA.today();
    const all = (subs || []).filter(s => live(s) && cur(s) === currency);
    const byCat = new Map();
    for (const s of all) { const m = S().monthly(s); const e = byCat.get(s.category) || {category: s.category, monthly: 0, yearly: 0, count: 0}; e.monthly += m; e.yearly += S().yearly(s); e.count++; byCat.set(s.category, e); }
    const cats = [...byCat.values()].sort((a, b) => b.monthly - a.monthly || a.category.localeCompare(b.category));
    const catTotal = cats.reduce((n, c) => n + c.monthly, 0);

    // 12 months from the start of this month, from actual renewal dates of active subs
    const y0 = +today.slice(0, 4), m0 = +today.slice(5, 7) - 1;
    const months = [];
    for (let i = 0; i < 12; i++) { const d = new Date(y0, m0 + i, 1); months.push({y: d.getFullYear(), m: d.getMonth(), key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), regular: 0, yearly: 0, total: 0}); }
    const from = months[0].key + '-01', last = months[11];
    const to = last.key + '-' + String(PA.date.dim ? PA.date.dim(last.key) : new Date(last.y, last.m + 1, 0).getDate()).padStart(2, '0');
    for (const s of all) {
      if (s.status !== 'active') continue;
      for (const d of S().dates(s, from, to)) { const mo = months.find(x => x.key === d.slice(0, 7)); if (!mo) continue; const c = Math.round(s.amount) || 0; if (s.cycle === 'yearly') mo.yearly += c; else mo.regular += c; }
    }
    months.forEach(x => { x.total = x.regular + x.yearly; });
    const projTotal = months.reduce((n, x) => n + x.total, 0);

    // price increases
    const rises = [];
    for (const s of all) {
      const pc = S().priceChange(s);
      if (pc && pc.diff > 0) rises.push({sub: s, pc, yearly: S().yearly(s) - S().yearly({...s, amount: pc.from})});
    }
    rises.sort((a, b) => b.yearly - a.yearly);

    // savings (each subscription counted once in the total)
    const cancel = new Map(); // id -> yearly saving
    const cards = [];
    const rare = all.filter(s => s.usage === 'rarely');
    for (const s of rare) { cancel.set(s.id, S().yearly(s)); cards.push({kind: 'rarely', subs: [s], saving: S().yearly(s)}); }
    const groups = new Map();
    for (const s of all) {
      let key = null;
      if (DUP_CATS.includes(s.category)) key = 'c:' + s.category;
      else { const v = S().vendorKey(s.vendor || s.name); if (v) key = 'v:' + v; }
      if (!key) continue;
      (groups.get(key) || groups.set(key, []).get(key)).push(s);
    }
    for (const [key, g] of groups) {
      if (g.length < 2) continue;
      const sorted = g.slice().sort((a, b) => S().yearly(b) - S().yearly(a));
      const drop = sorted.slice(1); // keep the priciest, so the estimate is cautious
      const saving = drop.reduce((n, s) => n + S().yearly(s), 0);
      drop.forEach(s => cancel.set(s.id, Math.max(cancel.get(s.id) || 0, S().yearly(s))));
      cards.push({kind: 'duplicate', label: key.startsWith('c:') ? key.slice(2) : 'Same service', subs: sorted, saving});
    }
    for (const s of all) {
      if (s.status !== 'trial' || !PA.date.isYmd(s.trialEnd)) continue;
      const days = PA.date.dayDiff(today, s.trialEnd);
      if (days > 14) continue;
      cancel.set(s.id, S().yearly(s)); cards.push({kind: 'trial', subs: [s], days, saving: S().yearly(s)});
    }
    const savingTotal = [...cancel.values()].reduce((n, v) => n + v, 0);
    return {currency, subs: all, cats, catTotal, months, projTotal, rises, cards, savingTotal};
  }

  // ---------- small pieces ----------
  const avatar = s => PA.h('span', {class: 'ic', attrs: {'aria-hidden': 'true'}, style: `background:${catT(s.category)};color:${catX(s.category)};font-weight:700;width:36px;height:36px`, text: (s.name || '?').trim().charAt(0).toUpperCase()});
  const openBtn = s => PA.h('button', {class: 'ghost', text: 'Open', attrs: {type: 'button', 'aria-label': 'Open ' + s.name}, onclick: () => open(s.id)});
  const srTable = (caption, heads, rows) => PA.h('table', {class: 'sr-table', style: SR},
    PA.h('caption', {text: caption}),
    PA.h('thead', null, PA.h('tr', null, heads.map(h => PA.h('th', {scope: 'col', text: h})))),
    PA.h('tbody', null, rows.map(r => PA.h('tr', {attrs: r.attrs}, r.cells.map(c => PA.h('td', {text: c}))))));
  const cardHead = (ic, title) => PA.h('h3', null, PA.h('span', {class: 'chip-ic', attrs: {'aria-hidden': 'true'}}, icon(ic, 18)), title);
  const empty = (title, line, ic = 'pie') => PA.h('div', {class: 'empty'}, icon(ic, 40), PA.h('strong', {text: title}), PA.h('p', {class: 'small', text: line}));

  function categoryCard(M) {
    const f = (c, o) => S().fmt(c, M.currency, o);
    const card = PA.h('section', {class: 'card', attrs: {'aria-labelledby': 'ins-cat-h'}}, cardHead('pie', 'Spend by category'));
    card.firstChild.id = 'ins-cat-h';
    const yearly = M.subs.reduce((n, s) => n + S().yearly(s), 0);
    card.append(PA.h('p', {class: 'big', text: f(M.catTotal)}), PA.h('p', {class: 'muted small', text: `per month (monthly equivalent) · ${f(yearly, {short: true})} per year · ${M.subs.length} subscriptions`}));
    const summary = 'Monthly spend by category in ' + M.currency + ': ' + M.cats.map(c => `${c.category} ${f(c.monthly)}`).join(', ') + '.';
    const fig = PA.h('div', {class: 'stack-v', style: 'margin:12px 0', attrs: {role: 'img', 'aria-label': summary}});
    const max = M.cats[0] ? M.cats[0].monthly : 0;
    for (const c of M.cats) {
      const pct = M.catTotal ? Math.round(c.monthly / M.catTotal * 100) : 0;
      const w = max ? Math.max(c.monthly / max * 100, 1.5) : 0;
      fig.append(PA.h('div', {attrs: {'aria-hidden': 'true'}},
        PA.h('div', {class: 'row', style: 'flex-wrap:nowrap;gap:8px;margin-bottom:4px'},
          PA.h('span', {style: `color:${catX(c.category)};display:inline-flex`}, icon(CAT_ICON[c.category] || 'tag', 18)),
          PA.h('span', {style: 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600', text: c.category}),
          PA.h('span', {style: 'font-weight:700', text: f(c.monthly)}), PA.h('span', {class: 'muted small', style: 'min-width:3ch;text-align:right', text: pct + '%'})),
        svg('svg', {width: '100%', height: 10, 'aria-hidden': 'true', focusable: 'false'},
          svg('rect', {x: 0, y: 0, width: '100%', height: 10, rx: 5, style: 'fill:var(--card2)'}),
          svg('rect', {x: 0, y: 0, width: w + '%', height: 10, rx: 5, style: `fill:${catX(c.category)}`}))));
    }
    card.append(fig, srTable('Spend by category in ' + M.currency, ['Category', 'Per month', 'Per year', 'Subscriptions'],
      M.cats.map(c => ({attrs: {'data-cat': c.category, 'data-cents': String(c.monthly)}, cells: [c.category, f(c.monthly), f(c.yearly), String(c.count)]}))));
    card.append(PA.h('p', {class: 'note', text: 'Estimates from the details you saved. Weekly, quarterly and yearly prices are converted to a monthly equivalent. Trials are included.'}));
    return card;
  }

  const topRound = (x, y, w, h, r) => { r = Math.min(r, h, w / 2); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };

  function projectionCard(M) {
    const f = (c, o) => S().fmt(c, M.currency, o);
    const card = PA.h('section', {class: 'card', attrs: {'aria-labelledby': 'ins-proj-h'}}, cardHead('calendar', 'Next 12 months'));
    card.firstChild.id = 'ins-proj-h';
    const mo = M.months, max = Math.max(0, ...mo.map(x => x.total));
    if (!M.projTotal) { card.append(empty('No renewals ahead', 'Nothing is due in the next 12 months.', 'calendar')); return card; }
    const avg = Math.round(M.projTotal / 12);
    card.append(PA.h('p', {class: 'big', text: f(M.projTotal, {short: true})}), PA.h('p', {class: 'muted small', text: `Next 12 months, average ${f(avg, {short: true})} a month. Active subscriptions only; trials are not included.`}));
    const W = 300, H = 176, L = 4, T = 22, B = 34, pw = (W - L * 2) / 12, bw = Math.min(18, pw - 6), base = H - B, ph = base - T;
    const root = svg('svg', {viewBox: `0 0 ${W} ${H}`, width: '100%', style: 'max-width:560px;display:block;height:auto', focusable: 'false', 'aria-hidden': 'true'});
    root.append(svg('line', {x1: L, x2: W - L, y1: base + .5, y2: base + .5, style: 'stroke:var(--line);stroke-width:1'}));
    const readout = PA.h('p', {class: 'small', style: 'min-height:2.9em;margin:6px 0 0', attrs: {'aria-live': 'polite'}, text: 'Tap a month for its total.'});
    // labels: current month, plus the biggest months, never two neighbours
    const order = mo.map((x, i) => i).filter(i => mo[i].total > 0).sort((a, b) => (b === 0) - (a === 0) || mo[b].total - mo[a].total).slice(0, 4);
    const labelled = new Set(); for (const i of order) if (![i - 1, i + 1].some(j => labelled.has(j))) labelled.add(i);
    mo.forEach((x, i) => {
      const cx = L + pw * i + pw / 2, bx = cx - bw / 2;
      const hr = max ? x.regular / max * ph : 0, hy = max ? x.yearly / max * ph : 0;
      const g = svg('g', {style: 'cursor:pointer'});
      g.append(svg('rect', {x: L + pw * i, y: 0, width: pw, height: H, style: 'fill:transparent'}));
      if (x.regular > 0) { const h = Math.max(hr, 2); g.append(svg('path', {d: x.yearly > 0 ? `M${bx},${base}V${base - h}H${bx + bw}V${base}Z` : topRound(bx, base - h, bw, h, 4), style: 'fill:var(--violet)'})); }
      if (x.yearly > 0) { const h = Math.max(hy, 2), y = base - (x.regular > 0 ? Math.max(hr, 2) + 2 : 0) - h; g.append(svg('path', {d: topRound(bx, y, bw, h, 4), style: 'fill:var(--cat-shopping-x)'})); }
      if (labelled.has(i)) { const top = base - (x.regular > 0 ? Math.max(hr, 2) : 0) - (x.yearly > 0 ? Math.max(hy, 2) + (x.regular > 0 ? 2 : 0) : 0); g.append(svg('text', {x: cx, y: top - 5, 'text-anchor': 'middle', style: 'fill:var(--ink);font:600 11px var(--font)'}, f(Math.round(x.total / 100) * 100, {short: true}))); }
      g.append(svg('text', {x: cx, y: base + 14, 'text-anchor': 'middle', style: `fill:${i === 0 ? 'var(--ink)' : 'var(--muted)'};font:${i === 0 ? 700 : 500} 10px var(--font)`}, MON(x.y, x.m)));
      const sub2 = i === 0 ? 'now' : x.m === 0 ? String(x.y) : '';
      if (sub2) g.append(svg('text', {x: cx, y: base + 26, 'text-anchor': 'middle', style: `fill:${i === 0 ? 'var(--cx)' : 'var(--muted)'};font:${i === 0 ? 700 : 500} 9px var(--font)`}, sub2));
      if (i === 0) g.append(svg('rect', {x: cx - 8, y: base + 2, width: 16, height: 2, rx: 1, style: 'fill:var(--cx)'}));
      g.addEventListener('click', () => { readout.textContent = `${MON(x.y, x.m, true)} ${x.y}: ${f(x.total)}` + (x.yearly ? `, including ${f(x.yearly)} in yearly renewals.` : '.'); });
      root.append(g);
    });
    const sw = c => PA.h('span', {class: 'small muted', style: 'display:inline-flex;align-items:center;gap:6px'}, PA.h('span', {style: `width:10px;height:10px;border-radius:3px;background:${c};flex:none`, attrs: {'aria-hidden': 'true'}}));
    const legend = PA.h('div', {class: 'row', style: 'gap:14px;margin-top:6px', attrs: {'aria-hidden': 'true'}}, (() => { const a = sw('var(--violet)'); a.append('Monthly and other cycles'); const b = sw('var(--cat-shopping-x)'); b.append('Yearly renewals'); return [a, b]; })());
    const summary = `Projected spend for the next 12 months in ${M.currency}, ${f(M.projTotal)} in total: ` + mo.map(x => `${MON(x.y, x.m)} ${x.y} ${f(x.total)}`).join(', ') + '.';
    card.append(PA.h('div', {attrs: {role: 'img', 'aria-label': summary}, style: 'margin-top:10px'}, root, legend), readout,
      srTable('Projected spend per month in ' + M.currency, ['Month', 'Total', 'Yearly renewals'], mo.map(x => ({attrs: {'data-month': x.key, 'data-cents': String(x.total)}, cells: [MON(x.y, x.m, true) + ' ' + x.y, f(x.total), f(x.yearly)]}))));
    card.append(PA.h('p', {class: 'note', text: 'Based on each renewal date and cycle. Prices may change.'}));
    return card;
  }

  function risesCard(M) {
    const f = (c, o) => S().fmt(c, M.currency, o);
    const card = PA.h('section', {class: 'card', attrs: {'aria-labelledby': 'ins-rise-h'}}, cardHead('trend-up', 'Price increases'));
    card.firstChild.id = 'ins-rise-h';
    if (!M.rises.length) { card.append(PA.h('p', {class: 'muted', style: 'margin:4px 0 14px', text: 'No price changes spotted.'})); return card; }
    card.append(PA.h('ul', {class: 'list'}, M.rises.map(r => PA.h('li', {attrs: {'data-id': r.sub.id}}, avatar(r.sub),
      PA.h('div', {class: 'grow'}, PA.h('div', {style: 'font-weight:600', text: r.sub.name}),
        PA.h('div', {class: 'small muted', text: `${f(r.pc.from)} to ${f(r.pc.to)} (+${r.pc.pct}%)${r.pc.date ? ' · ' + PA.fmtDate(r.pc.date) : ''}`}),
        PA.h('div', {class: 'row', style: 'margin-top:4px'}, PA.h('span', {class: 'tag', style: 'background:var(--warnt);color:var(--warnx)'}, icon('arrow-up-right', 14), ' +' + f(r.yearly, {short: true}) + ' a year'))),
      openBtn(r.sub)))));
    return card;
  }

  const WHY = {
    rarely: c => `You marked ${c.subs[0].name} as rarely used.`,
    duplicate: c => `${c.subs.map(s => s.name).join(', ')} may overlap (${c.label}). Keeping the most expensive one saves the rest.`,
    trial: c => `${c.subs[0].name} trial ${c.days < 0 ? 'ended ' + -c.days + (c.days === -1 ? ' day' : ' days') + ' ago and may be billing now' : c.days === 0 ? 'ends today' : 'ends in ' + c.days + (c.days === 1 ? ' day' : ' days')}, then it renews.`,
  };
  const HEAD = {rarely: 'Rarely used', duplicate: 'Possible overlap', trial: 'Trial about to convert'};

  function savingsCard(M) {
    const f = (c, o) => S().fmt(c, M.currency, o);
    const card = PA.h('section', {class: 'card', style: 'grid-column:1/-1', attrs: {'aria-labelledby': 'ins-save-h'}}, cardHead('coins', 'You could save'));
    card.firstChild.id = 'ins-save-h';
    if (!M.cards.length) { card.append(empty('No easy savings right now', 'Mark a subscription as rarely used in its details and it will show up here.', 'check-circle')); return card; }
    card.append(PA.h('p', {class: 'big', style: 'color:var(--green-x)', attrs: {'data-total': String(M.savingTotal)}, text: 'Up to ' + f(M.savingTotal, {short: true}) + '/yr'}),
      PA.h('p', {class: 'muted small', text: 'Estimates from the details you saved. Nothing is cancelled for you.'}));
    card.append(PA.h('ul', {class: 'list', style: 'margin-top:8px'}, M.cards.map(c => PA.h('li', {attrs: {'data-kind': c.kind, 'data-saving': String(c.saving)}},
      PA.h('span', {class: 'ic', style: 'background:var(--green-t);color:var(--green-x)', attrs: {'aria-hidden': 'true'}}, icon('coins', 18)),
      PA.h('div', {class: 'grow'},
        PA.h('div', {style: 'font-weight:700', text: `${HEAD[c.kind]}: save ${f(c.saving, {short: true})}/yr`}),
        PA.h('div', {class: 'small muted', text: WHY[c.kind](c)}),
        PA.h('div', {class: 'row', style: 'margin-top:8px'}, c.subs.map(s => PA.h('button', {class: 'ghost', text: 'Open ' + s.name, attrs: {type: 'button'}, onclick: () => open(s.id)})))
      )))));
    return card;
  }

  // ---------- screen ----------
  let sel = null, review = {state: 'idle', text: '', err: ''}, aiOk = false, reviewBox = null, host = null;

  function prompt(subs) {
    const lines = subs.filter(live).map(s => `${s.name} | ${S().fmt(s.amount, cur(s))} ${cur(s)} ${S().cycleLabel(s.cycle)} | ${s.category} | usage: ${s.usage || 'unknown'}`);
    return 'Review this person\'s subscription list and give exactly 3 concrete, specific suggestions to spend less or avoid waste (for example which to cancel, downgrade or share). Plain text, a numbered list, no markdown formatting, under 120 words in total. Say which service each suggestion is about.\n<subscriptions>\n' + PA.ai.data(lines.join('\n')) + '\n</subscriptions>\n' + PA.ai.DATA_NOTE;
  }

  function paintReview() {
    if (!reviewBox) return;
    const subs = PA.store.all('subs');
    reviewBox.replaceChildren();
    if (!aiOk || !subs.some(live)) return;
    const card = PA.h('section', {class: 'card', style: 'grid-column:1/-1', attrs: {'aria-labelledby': 'ins-ai-h'}}, cardHead('sparkle', 'Ask Claude for a review'));
    card.firstChild.id = 'ins-ai-h';
    card.append(PA.h('p', {class: 'muted small', text: 'Sends only names, prices, cycles, categories and how often you use each one. Nothing is sent until you tap the button.'}));
    const busy = review.state === 'loading';
    card.append(PA.h('div', {class: 'row', style: 'margin-bottom:12px'}, PA.h('button', {class: 'primary', id: 'ins-ask', text: busy ? 'Reading your list...' : review.state === 'done' ? 'Ask again' : 'Ask Claude for a review', attrs: {type: 'button', disabled: busy || null}, onclick: ask})));
    if (review.state === 'done') card.append(PA.h('div', {class: 'ai', id: 'ins-ai-out', attrs: {'aria-live': 'polite'}, text: review.text}));
    if (review.state === 'error') card.append(PA.h('div', {class: 'err', attrs: {role: 'alert'}}, icon('alert', 18), PA.h('span', {text: review.err + ' '}), PA.h('button', {class: 'ghost', text: 'Try again', attrs: {type: 'button'}, onclick: ask})));
    reviewBox.append(card);
  }
  async function ask() {
    if (review.state === 'loading') return;
    const subs = PA.store.all('subs').filter(live);
    if (!subs.length) return;
    review = {state: 'loading', text: '', err: ''}; paintReview();
    try {
      const t = await PA.ai.ask(prompt(subs), {tier: 'quick'});
      const text = String(t || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n').trim().slice(0, 1500);
      review = text ? {state: 'done', text, err: ''} : {state: 'error', text: '', err: 'Claude did not send back a review.'};
    } catch (e) { review = {state: 'error', text: '', err: PA.ai.errText(e)}; }
    paintReview();
  }

  function render() {
    if (!host) return;
    const subs = PA.store.all('subs');
    const livers = subs.filter(live);
    host.replaceChildren();
    const pref = S().settings().currency;
    const curs = [...new Set(livers.map(cur))].sort((a, b) => (b === pref) - (a === pref) || a.localeCompare(b));
    if (livers.length < 2 || !curs.length) {
      host.append(empty('Add a few subscriptions to see insights', 'Charts and savings appear once you track two or more.', 'pie'));
      reviewBox = null; return;
    }
    if (!curs.includes(sel)) sel = curs[0];
    if (curs.length > 1) {
      host.append(PA.h('div', {class: 'stack-v', style: 'margin-bottom:14px'},
        PA.h('div', {class: 'seg', attrs: {role: 'group', 'aria-label': 'Currency'}}, curs.map(c => PA.h('button', {text: c, attrs: {type: 'button', 'aria-pressed': c === sel ? 'true' : 'false'}, onclick: () => { sel = c; render(); }}))),
        PA.h('p', {class: 'note', text: 'You track more than one currency. They are shown one at a time and never added together or converted.'})));
    }
    const M = model(subs, sel);
    host.append(PA.h('div', {class: 'grid'}, categoryCard(M), projectionCard(M), risesCard(M), savingsCard(M), (reviewBox = PA.h('div', {style: 'display:contents'}))));
    paintReview();
  }

  PA.insights = {model};
  PA.register({
    id: 'insights', label: 'Insights', order: 40,
    mount(el) {
      el.append(PA.h('div', {class: 'head'}, PA.h('div', null, PA.h('h2', {text: 'Insights'}), PA.h('p', {text: 'Spending by category, the year ahead, price increases and possible savings.'}))));
      host = PA.h('div', {id: 'ins-body'}); el.append(host);
      const lazy = PA.lazy('insights', render);
      PA.store.on('subs', lazy);
      PA.store.on('prefs', lazy);
      render();
    },
    show() {
      PA.ai.available().then(ok => { if (ok !== aiOk) { aiOk = !!ok; paintReview(); } }).catch(() => {});
    },
  });
}
