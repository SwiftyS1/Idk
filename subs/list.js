/* Subscriptions screen, add/edit form, detail sheet and cancel helper (Subscriptions squad). See team/API.md, CONTRACT.md.
   Never sends email: the cancellation draft is saved with Gmail create_draft only after a click and a PA.confirm. */
{
  'use strict';
  const S = PA.subs, h = PA.h;
  const css = o => Object.entries(o).map(([k, v]) => k + ':' + v).join(';');
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const ERR_STYLE = 'color:var(--dangerx);margin:0;font-weight:500';

  /* ---------- small helpers ---------- */
  const fmtShort = ymd => {
    if (!PA.date.isYmd(ymd)) return '';
    const d = PA.parseDate(ymd), same = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(undefined, same ? {month: 'short', day: 'numeric'} : {month: 'short', day: 'numeric', year: 'numeric'});
  };
  const rel = ymd => {
    if (!PA.date.isYmd(ymd)) return '';
    const n = PA.date.dayDiff(PA.today(), ymd);
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n === -1) return 'yesterday';
    if (n > 1 && n <= 30) return 'in ' + n + ' days';
    if (n < -1 && n >= -30) return -n + ' days ago';
    return fmtShort(ymd);
  };
  const near = ymd => PA.date.isYmd(ymd) && Math.abs(PA.date.dayDiff(PA.today(), ymd)) <= 30;
  const vendorFor = sub => PA.vendors.find(v => v.key === sub.vendor) || PA.vendors.find(v => v.key === S.vendorKey(sub.name)) || null;
  const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const avatar = (sub, size = 40) => {
    const slug = S.catSlug(sub.category);
    return h('span', {attrs: {'aria-hidden': 'true'}, text: (sub.name || '?').trim().charAt(0).toUpperCase(),
      style: css({width: size + 'px', height: size + 'px', 'border-radius': size >= 48 ? '14px' : '12px', display: 'inline-grid', 'place-items': 'center', flex: 'none',
        background: `var(--cat-${slug}-t)`, color: `var(--cat-${slug}-x)`, 'font-weight': 700, 'font-size': Math.round(size * 0.42) + 'px'})});
  };
  const statusChip = status => {
    const m = {trial: ['hourglass', 'Trial'], paused: ['pause', 'Paused'], cancelled: ['x', 'Cancelled'], active: ['check', 'Active']}[status];
    if (!m) return null;
    const muted = status === 'paused' || status === 'cancelled';
    return h('span', {class: 'tag', style: css({gap: '4px', ...(muted ? {background: 'var(--card2)', color: 'var(--muted)'} : {})})}, PA.icon(m[0], 14), m[1]);
  };
  // the date that matters on the list: next charge, or the end of the trial
  const keyDate = sub => sub.status === 'trial' ? (sub.trialEnd || sub.nextDate) : sub.status === 'active' ? S.nextOnOrAfter(sub) : '';

  /* ---------- store helpers ---------- */
  const update = (sub, patch) => {
    const r = S.newSub({...sub, ...patch});
    if (!r.ok) { PA.toast(Object.values(r.errors)[0] || 'Could not save that.'); return null; }
    return PA.store.put('subs', r.sub);
  };
  const rollAll = () => {
    const today = PA.today();
    for (const s of PA.store.all('subs')) {
      if (s.status !== 'active' || !PA.date.isYmd(s.nextDate) || s.nextDate >= today) continue;
      const r = S.roll(s, today);
      if (r && r.nextDate && r.nextDate !== s.nextDate) PA.store.put('subs', r);
    }
  };

  /* ---------- add / edit form ---------- */
  const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'JPY', 'INR', 'CHF', 'SEK'];
  S.openEdit = function openEdit(fields, opts = {}) {
    const f = fields && typeof fields === 'object' ? fields : {};
    const old = f.id ? PA.store.get('subs', f.id) : null;
    const editing = !!old;
    const cancel = {url: String(f.cancelUrl || ''), source: String(f.cancelSource || ''), picked: ''};
    const els = {};
    const errEls = {};
    const field = (key, label, control, hint) => {
      const err = h('p', {id: 'sf-' + key + '-err', class: 'small', style: ERR_STYLE, hidden: true, attrs: {role: 'alert'}});
      errEls[key] = err; els[key] = control;
      control.id = 'sf-' + key;
      return h('div', {class: 'stack-v', style: 'gap:4px', attrs: {'data-field': key}}, h('label', {for: 'sf-' + key, text: label}), control, hint ? h('p', {class: 'small muted', style: 'margin:0', text: hint}) : null, err);
    };
    const sel = (opts2, value) => { const s = h('select'); for (const [v, l] of opts2) s.append(h('option', {value: v, text: l})); s.value = value; return s; };
    const cur = String(f.currency || S.settings().currency || 'USD').toUpperCase();
    const cents = typeof f.amount === 'number' && f.amount > 0 ? (f.amount / 100).toFixed(2) : '';

    const name = h('input', {type: 'text', value: String(f.name || ''), maxLength: 60, attrs: {autocomplete: 'off', autocapitalize: 'words'}});
    const sugg = h('div', {class: 'stack-v', style: 'gap:4px', hidden: true, attrs: {'aria-label': 'Suggested services', role: 'group'}});
    const vendorNote = h('p', {class: 'small muted', style: 'margin:0', hidden: true, attrs: {'aria-live': 'polite'}});
    const amount = h('input', {type: 'text', value: cents, attrs: {inputmode: 'decimal', autocomplete: 'off', placeholder: '9.99'}});
    const currency = sel((CURRENCIES.includes(cur) ? CURRENCIES : [cur, ...CURRENCIES]).map(c => [c, c]), cur);
    const cycle = sel(S.CYCLES.map(c => [c, S.cycleLabel(c)]), S.CYCLES.includes(f.cycle) ? f.cycle : 'monthly');
    const nextDate = h('input', {type: 'date', value: PA.date.isYmd(f.nextDate) ? f.nextDate : ''});
    const status = sel(S.STATUSES.map(s => [s, cap(s)]), S.STATUSES.includes(f.status) ? f.status : 'active');
    const trialEnd = h('input', {type: 'date', value: PA.date.isYmd(f.trialEnd) ? f.trialEnd : ''});
    const category = sel(S.CATEGORIES.map(c => [c, c]), S.CATEGORIES.includes(f.category) ? f.category : 'Other');
    const usage = sel([['', 'Not set'], ['often', 'Often'], ['sometimes', 'Sometimes'], ['rarely', 'Rarely']], S.USAGES.includes(f.usage) ? f.usage : '');
    const cancelUrl = h('input', {type: 'url', value: cancel.url, attrs: {placeholder: 'https://...', autocomplete: 'off', inputmode: 'url'}});
    const notes = h('textarea', {value: String(f.notes || ''), maxLength: 500, style: 'min-height:80px'});

    const wName = field('name', 'Name', name);
    wName.insertBefore(sugg, errEls.name); wName.insertBefore(vendorNote, errEls.name);
    const wAmount = field('amount', 'Price', amount, 'What you pay each time, like 9.99');
    const wCur = field('currency', 'Currency', currency);
    const wCycle = field('cycle', 'Billed', cycle);
    const wNext = field('nextDate', 'Next renewal date', nextDate);
    const wStatus = field('status', 'Status', status);
    const wTrial = field('trialEnd', 'Trial ends on', trialEnd);
    const wCat = field('category', 'Category', category);
    const wUsage = field('usage', 'How often do you use it?', usage);
    const wUrl = field('cancelUrl', 'Cancel link (optional)', cancelUrl, 'Only https links. The cancel helper shows this as "Your link".');
    const wNotes = field('notes', 'Notes (optional)', notes);
    const syncTrial = () => { wTrial.hidden = status.value !== 'trial'; };
    status.addEventListener('change', syncTrial); syncTrial();

    const hideSugg = () => { sugg.hidden = true; sugg.replaceChildren(); };
    const pick = v => {
      name.value = v.name; category.value = S.CATEGORIES.includes(v.category) ? v.category : 'Other';
      const safe = PA.safeUrl(v.cancelUrl);
      cancel.url = safe || ''; cancel.source = safe ? 'curated' : ''; cancel.picked = safe || '';
      cancelUrl.value = cancel.url;
      vendorNote.textContent = safe ? `Filled in the category and the official cancel page for ${v.name}.` : `Filled in the category for ${v.name}. We have no official cancel page for it.`;
      vendorNote.hidden = false; hideSugg(); amount.focus();
    };
    const suggest = () => {
      const q = PA.text.fold(name.value).trim(), k = S.vendorKey(name.value);
      if (q.length < 2) return hideSugg();
      const hits = PA.vendors.filter(v => PA.text.fold(v.name).includes(q) || (k && v.key.includes(k)) || v.domains.some(d => d.includes(q))).slice(0, 5);
      sugg.replaceChildren(...hits.map(v => h('button', {type: 'button', class: 'ghost', style: 'justify-content:flex-start;text-align:left;gap:10px;background:var(--card2);color:var(--ink)',
        attrs: {'data-vendor': v.key}, onclick: () => pick(v)}, avatar({name: v.name, category: v.category}, 28), h('span', {text: v.name}), h('span', {class: 'small muted', text: v.category}))));
      sugg.hidden = !hits.length;
    };
    name.addEventListener('input', () => { vendorNote.hidden = true; suggest(); });
    name.addEventListener('keydown', e => { if (e.key === 'ArrowDown' && !sugg.hidden) { e.preventDefault(); sugg.querySelector('button')?.focus(); } });
    sugg.addEventListener('keydown', e => {
      const b = [...sugg.querySelectorAll('button')], i = b.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); (b[i + 1] || b[0]).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? b[i - 1] : name).focus(); }
    });

    const showErrors = errs => {
      let first = null;
      for (const key of Object.keys(errEls)) {
        const msg = errs[key], ctl = els[key];
        errEls[key].textContent = msg || ''; errEls[key].hidden = !msg;
        if (msg) { ctl.setAttribute('aria-invalid', 'true'); ctl.setAttribute('aria-describedby', 'sf-' + key + '-err'); first ||= ctl; }
        else { ctl.removeAttribute('aria-invalid'); ctl.removeAttribute('aria-describedby'); }
      }
      if (first) { first.focus(); PA.sound?.('error'); }
    };
    const submit = () => {
      const am = S.parseAmount(amount.value), cents2 = am.err ? 0 : am.c;
      const url = cancelUrl.value.trim();
      const src = !url ? '' : url === cancel.picked ? 'curated' : url === String(f.cancelUrl || '') && f.cancelSource ? f.cancelSource : 'user';
      let history = Array.isArray(f.priceHistory) ? f.priceHistory.slice() : [];
      if (!am.err) {
        if (old && old.amount !== cents2) {
          if (!history.length) {
            const made = PA.dateStr(new Date(old.created)), seed = PA.date.isYmd(old.startDate) && old.startDate < PA.today() ? old.startDate : PA.date.isYmd(made) && made < PA.today() ? made : PA.addDays(PA.today(), -1);
            history.push({date: seed, amount: old.amount});
          }
          history.push({date: PA.today(), amount: cents2});
        } else if (!old && !history.length) history.push({date: PA.date.isYmd(f.startDate) ? f.startDate : PA.today(), amount: cents2});
      }
      const raw = {...f, name: name.value, amount: cents2, currency: currency.value, cycle: cycle.value, nextDate: nextDate.value, status: status.value,
        trialEnd: status.value === 'trial' ? trialEnd.value : '', category: category.value, usage: usage.value, notes: notes.value,
        cancelUrl: url, cancelSource: src, priceHistory: history};
      if (status.value !== 'cancelled') raw.cancelledAt = '';
      const r = S.newSub(raw);
      const errs = {...(r.errors || {})};
      if (am.err) errs.amount = am.err;
      if (!r.ok || am.err) return showErrors(errs);
      if (editing && !PA.store.get('subs', f.id)) {
        done = true; m.close();
        return PA.toast(`${name.value || 'This subscription'} was deleted, so the changes weren't saved.`);
      }
      const saved = PA.store.put('subs', r.sub);
      PA.sound?.(editing ? 'complete' : 'add');
      PA.toast(editing ? `Saved ${saved.name}` : `Added ${saved.name}`);
      done = true; m.close();
      if (opts.fromDetail && editing) S.open(saved.id);
      try { opts.onSaved?.(saved); } catch (e) { console.error(e); }
    };
    let done = false;
    const form = h('form', {class: 'stack-v', style: 'gap:14px', attrs: {novalidate: true}, onsubmit: e => { e.preventDefault(); submit(); }},
      wName, h('div', {class: 'row', style: 'align-items:flex-start;flex-wrap:nowrap'}, h('div', {style: 'flex:1 1 0;min-width:0'}, wAmount), h('div', {style: 'flex:0 0 110px'}, wCur)),
      wCycle, wNext, wStatus, wTrial, wCat, wUsage, wUrl, wNotes,
      h('div', {class: 'row', style: 'margin-top:4px'},
        h('button', {type: 'submit', class: 'primary', text: editing ? 'Save changes' : 'Add subscription'}),
        h('button', {type: 'button', text: 'Cancel', onclick: () => { done = true; m.close(); if (opts.fromDetail && editing) S.open(old.id); }})));
    const m = PA.modal(h('h2', {text: editing ? 'Edit subscription' : 'Add a subscription'}), form);
    return m;
  };

  /* ---------- detail sheet ---------- */
  const drafts = new Map();   // sub id -> {subject, body, to, error} so a draft survives the confirm dialog
  const channelOf = sub => {
    const t = `${sub.name} ${sub.vendor} ${sub.notes}`.toLowerCase();
    if (/google\s?play/.test(t)) return 'Google Play';
    if (/app\s?store|itunes|icloud|apple/.test(t)) return 'the App Store';
    return '';
  };
  const sparkline = sub => {
    const pts = (sub.priceHistory || []).filter(p => p && typeof p === 'object' && PA.date.isYmd(p.date) && p.amount > 0);
    const cur = sub.currency;
    if (pts.length < 2) return h('p', {class: 'muted', style: 'margin:0', text: 'Price has not changed since we started tracking.'});
    const W = 280, H = 64, px = 14, py = 12;
    const t0 = PA.parseDate(pts[0].date).getTime(), t1 = PA.parseDate(pts[pts.length - 1].date).getTime();
    const lo = Math.min(...pts.map(p => p.amount)), hi = Math.max(...pts.map(p => p.amount));
    const X = (p, i) => px + (t1 > t0 ? (PA.parseDate(p.date).getTime() - t0) / (t1 - t0) : i / (pts.length - 1)) * (W - 2 * px);
    const Y = p => hi > lo ? H - py - (p.amount - lo) / (hi - lo) * (H - 2 * py) : H / 2;
    let d = '';
    pts.forEach((p, i) => { d += i === 0 ? `M${X(p, i).toFixed(1)} ${Y(p).toFixed(1)}` : `H${X(p, i).toFixed(1)}V${Y(p).toFixed(1)}`; });
    const NS = 'http://www.w3.org/2000/svg';
    const mk = (tag, a) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
    const first = pts[0], last = pts[pts.length - 1], diff = last.amount - first.amount, pct = first.amount ? Math.round(diff / first.amount * 1000) / 10 : 0;
    const word = diff > 0 ? 'Up' : diff < 0 ? 'Down' : 'No change';
    const caption = diff === 0 ? 'No change in price' : `${word} ${S.fmt(Math.abs(diff), cur)} since ${fmtShort(first.date)} (${diff > 0 ? '+' : '-'}${Math.abs(pct)}%)`;
    const svg = mk('svg', {viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, role: 'img', 'aria-label': 'Price history. ' + caption, focusable: 'false'});
    svg.style.cssText = 'display:block;max-width:360px;overflow:visible';
    svg.append(mk('path', {d, fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', style: 'stroke:var(--cx)'}));
    pts.forEach((p, i) => {
      const c = mk('circle', {cx: X(p, i).toFixed(1), cy: Y(p).toFixed(1), r: 5, 'stroke-width': 2, style: `stroke:var(--card);fill:${i === pts.length - 1 ? 'var(--cx)' : 'var(--cx)'}`});
      if (i < pts.length - 1) c.style.fill = 'var(--ct)', c.style.stroke = 'var(--cx)';
      const t = mk('title', {}); t.textContent = `${fmtShort(p.date)}: ${S.fmt(p.amount, cur)}`; c.append(t); svg.append(c);
    });
    return h('div', {class: 'stack-v', style: 'gap:8px'}, svg,
      h('p', {style: 'margin:0;font-weight:600', text: caption}), diff > 0 ? h('span', {class: 'tag', style: 'width:fit-content;background:var(--warnt);color:var(--warnx);gap:4px'}, PA.icon('trend-up', 14), 'Price went up') : null,
      h('details', null, h('summary', {text: 'All prices', style: 'min-height:44px;display:flex;align-items:center;cursor:pointer'}),
        h('ul', {class: 'list', attrs: {'aria-label': 'Price history'}}, [...pts].reverse().map(p => h('li', {style: 'min-height:40px;padding:6px 0;justify-content:space-between'}, h('span', {text: fmtShort(p.date)}), h('strong', {text: S.fmt(p.amount, cur)}))))));
  };

  S.open = function open(id, o = {}) {
    const sub0 = PA.store.get('subs', id);
    if (!sub0) { PA.toast('That subscription is not in your list any more.'); return null; }
    const body = h('div', {class: 'stack-v', style: 'gap:18px'});
    const m = PA.modal(h('h2', {style: 'display:flex;align-items:center;gap:12px'}, avatar(sub0, 48), h('span', {text: sub0.name, style: 'min-width:0;overflow-wrap:anywhere'})), body);
    let cancelPanel = false;

    const section = (title, ...kids) => h('section', {class: 'stack-v', style: 'gap:10px', attrs: {'aria-label': title}}, h('h3', {text: title, style: 'font-size:1.125rem;font-weight:700;margin:0'}), ...kids);
    const card = (...kids) => h('div', {class: 'card', style: 'padding:16px;display:grid;gap:12px'}, ...kids);

    const summary = sub => {
      const date = keyDate(sub);
      let line = '';
      if (sub.status === 'active') line = `Next renewal ${fmtShort(date)}${near(date) ? ` (${rel(date)})` : ''}`;
      else if (sub.status === 'trial') line = `Trial ends ${fmtShort(sub.trialEnd)}${near(sub.trialEnd) ? ` (${rel(sub.trialEnd)})` : ''}. Then ${S.fmt(sub.amount, sub.currency)}${S.per(sub.cycle)}.`;
      else if (sub.status === 'paused') line = 'Paused. It is not counted in your totals.';
      else line = sub.cancelledAt ? `Cancelled on ${fmtShort(sub.cancelledAt)}. It is not counted in your totals.` : 'Cancelled.';
      const acts = h('div', {class: 'row'},
        h('button', {type: 'button', class: 'ghost', style: 'background:var(--ct)', onclick: () => S.openEdit(sub, {fromDetail: true})}, PA.icon('edit', 18), 'Edit'),
        sub.status === 'active' || sub.status === 'trial' ? h('button', {type: 'button', 'data-act': 'pause', onclick: () => { if (update(sub, {status: 'paused', trialEnd: ''})) { PA.toast('Paused'); render(); } }}, PA.icon('pause', 18), 'Pause') : null,
        sub.status === 'paused' || sub.status === 'cancelled' ? h('button', {type: 'button', class: 'primary', 'data-act': 'reactivate', onclick: () => {
          const nd = S.roll({...sub, status: 'active'}).nextDate || sub.nextDate;
          if (update(sub, {status: 'active', trialEnd: '', cancelledAt: '', nextDate: nd})) { PA.toast('Reactivated'); render(); }
        }}, PA.icon('play', 18), 'Reactivate') : null,
        sub.status !== 'cancelled' ? h('button', {type: 'button', 'data-act': 'mark-cancelled', attrs: {'aria-expanded': String(cancelPanel)}, onclick: () => { cancelPanel = !cancelPanel; render(); }}, PA.icon('x', 18), 'Mark cancelled') : null);
      let panel = null;
      if (cancelPanel && sub.status !== 'cancelled') {
        const dateIn = h('input', {type: 'date', id: 'cancel-date', value: PA.today()});
        const err = h('p', {class: 'small', style: ERR_STYLE, hidden: true, attrs: {role: 'alert'}});
        panel = h('div', {class: 'stack-v', style: 'gap:8px;background:var(--card2);border-radius:var(--r2);padding:12px'},
          h('label', {for: 'cancel-date', text: 'When did you cancel it?'}), dateIn, err,
          h('p', {class: 'small muted', style: 'margin:0', text: 'This only records it here. Cancel with the service itself first.'}),
          h('div', {class: 'row'},
            h('button', {type: 'button', class: 'primary', text: 'Save as cancelled', onclick: () => {
              if (!PA.date.isYmd(dateIn.value)) { err.textContent = 'Pick the date you cancelled.'; err.hidden = false; dateIn.setAttribute('aria-invalid', 'true'); dateIn.focus(); return; }
              if (update(sub, {status: 'cancelled', cancelledAt: dateIn.value, trialEnd: ''})) { cancelPanel = false; PA.toast('Marked as cancelled'); render(); }
            }}),
            h('button', {type: 'button', text: 'Back', onclick: () => { cancelPanel = false; render(); }})));
      }
      return card(
        h('div', null,
          h('div', {class: 'big', style: sub.status === 'cancelled' ? 'text-decoration:line-through;color:var(--muted)' : ''}, S.fmt(sub.amount, sub.currency), h('span', {class: 'muted', style: 'font-size:1.125rem;font-weight:600', text: ' ' + S.per(sub.cycle)})),
          h('p', {class: 'muted', style: 'margin:6px 0 0', text: `About ${S.fmt(S.monthly(sub), sub.currency)} a month, ${S.fmt(S.yearly(sub), sub.currency)} a year`})),
        h('div', {class: 'row'}, statusChip(sub.status), h('span', {class: 'tag', style: 'background:var(--card2);color:var(--muted)', text: S.cycleLabel(sub.cycle)}), h('span', {class: 'tag', style: `background:var(--cat-${S.catSlug(sub.category)}-t);color:var(--cat-${S.catSlug(sub.category)}-x)`, text: sub.category})),
        h('p', {style: 'margin:0', text: line}), acts, panel);
    };

    const usageSection = sub => {
      const opts2 = [['often', 'Often'], ['sometimes', 'Sometimes'], ['rarely', 'Rarely']];
      const group = h('div', {class: 'seg', attrs: {role: 'radiogroup', 'aria-label': 'How often do you use it?'}});
      const paint = () => group.querySelectorAll('button').forEach(b => {
        const on = b.dataset.v === (PA.store.get('subs', sub.id)?.usage || '');
        b.setAttribute('aria-checked', String(on)); b.tabIndex = on || (!PA.store.get('subs', sub.id)?.usage && b.dataset.v === 'often') ? 0 : -1;
        b.style.cssText = on ? 'background:var(--c);color:var(--con);font-weight:700' : '';
      });
      const choose = v => { if (update(PA.store.get('subs', sub.id) || sub, {usage: v})) { paint(); PA.sound?.('tick'); } };
      for (const [v, l] of opts2) group.append(h('button', {type: 'button', text: l, attrs: {role: 'radio', 'data-v': v}, onclick: () => choose(v),
        onkeydown: e => {
          const b = [...group.querySelectorAll('button')], i = b.indexOf(e.currentTarget), step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
          if (!step) return; e.preventDefault(); const n = b[(i + step + b.length) % b.length]; n.focus(); choose(n.dataset.v);
        }}));
      paint();
      return section('How often do you use it?', group, sub.usage === 'rarely' ? h('p', {class: 'small muted', style: 'margin:0', text: 'Marked as rarely used: it shows up in your savings ideas.'}) : null);
    };

    const cancelHelper = sub => {
      const v = vendorFor(sub);
      let url = PA.safeUrl(sub.cancelUrl), source = sub.cancelSource;
      const ignored = !!sub.cancelUrl && !url;
      if (!url && v) { url = PA.safeUrl(v.cancelUrl); source = url ? 'curated' : ''; }
      if (url && !['curated', 'email', 'user'].includes(source)) source = 'user';
      const label = source === 'curated' ? 'Official cancel page' : source === 'email' ? 'Link from your email' : 'Your link';
      const channel = channelOf(sub);
      const steps = v && v.cancelSteps && v.cancelSteps.length ? v.cancelSteps : ['Sign in to your account on the service\'s website or app', 'Look for Billing, Plan or Membership in the settings', 'Choose Cancel and keep the confirmation email'];
      const draftBox = h('div', {class: 'stack-v', style: 'gap:10px'});
      const link = url ? h('a', {class: 'btn primary', href: url, target: '_blank', rel: 'noopener noreferrer', attrs: {'data-cancel-link': source}, style: 'justify-content:flex-start'},
        PA.icon('arrow-up-right', 18), h('span', null, label, h('span', {style: 'font-weight:500;opacity:.9', text: ' · ' + hostOf(url)}))) : null;
      const el = h('div', {class: 'card', style: 'padding:16px;display:grid;gap:12px;background:var(--ct);box-shadow:none'},
        channel ? h('p', {style: 'margin:0;font-weight:600', text: `Billing channel: ${channel}. Subscriptions billed there are cancelled in ${channel === 'Google Play' ? 'the Google Play app under Payments and subscriptions' : 'your device settings under your name, then Subscriptions'}, not on the service\'s site.`})
          : h('p', {class: 'small muted', style: 'margin:0;color:var(--ink)', text: 'First check how you are billed. If you subscribed through the App Store or Google Play, cancel there instead.'}),
        h('ol', {style: 'margin:0;padding-left:22px;display:grid;gap:6px'}, steps.map(s => h('li', {text: PA.text.clean(s, 200)}))),
        v && v.cancelSteps?.length ? null : h('p', {class: 'small muted', style: 'margin:0;color:var(--ink)', text: 'General steps. We have no checked steps for this service.'}),
        link, ignored ? h('p', {class: 'small', style: ERR_STYLE, text: 'The saved cancel link was ignored because it is not a secure https link.'}) : null,
        link && source === 'curated' && v ? h('p', {class: 'small muted', style: 'margin:0;color:var(--ink)', text: 'Checked against ' + hostOf(v.source || url) + '.'}) : null,
        draftBox,
        h('p', {class: 'small muted', style: 'margin:0;color:var(--ink)', text: 'We never cancel for you.'}));
      renderDraft(draftBox, sub, v);
      return section('Cancel helper', el);
    };

    const renderDraft = (box, sub, v) => {
      const d = drafts.get(sub.id);
      box.replaceChildren();
      if (!d) {
        const err = h('p', {class: 'small', style: ERR_STYLE, hidden: true, attrs: {role: 'alert'}});
        const btn = h('button', {type: 'button', 'data-act': 'draft', onclick: async () => {
          btn.disabled = true; err.hidden = true; btn.replaceChildren(h('span', {class: 'spin'}), 'Writing...');
          try {
            const text = await PA.ai.ask(`Write a short, polite email asking a company to cancel a subscription. Use only the details inside <request>. Do not invent any account number, name, address, date or other personal detail. Plain text, under 110 words, no subject line, end with "Thank you," and nothing after it (the sender adds their own name). Return only the email body.\n${PA.ai.DATA_NOTE}\n<request>Subscription: ${PA.ai.data(sub.name)}\nCompany: ${PA.ai.data(v ? v.name : sub.vendor || sub.name)}</request>`, {tier: 'quick'});
            const bodyText = String(text || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r/g, '').trim().slice(0, 2000);
            if (!bodyText) throw {code: 'empty'};
            drafts.set(sub.id, {subject: `Please cancel my ${PA.text.clean(sub.name, 60)} subscription`, body: bodyText, to: '', error: ''});
            renderDraft(box, sub, v); box.querySelector('textarea')?.focus();
          } catch (e) {
            err.textContent = PA.ai.errText(e); err.hidden = false;
            btn.disabled = false; btn.replaceChildren(PA.icon('mail', 18), 'Try again');
          }
        }}, PA.icon('mail', 18), 'Draft cancellation email');
        box.append(btn, err);
        return;
      }
      const dom = v && v.domains && v.domains[0] ? v.domains[0] : '';
      const subject = h('input', {type: 'text', id: 'dr-subject', value: d.subject, maxLength: 200, oninput: () => { d.subject = subject.value; }});
      const text = h('textarea', {id: 'dr-body', value: d.body, style: 'min-height:170px', oninput: () => { d.body = text.value; }});
      const to = h('input', {type: 'email', id: 'dr-to', value: d.to, attrs: {placeholder: dom ? 'support@' + dom : 'support@example.com', autocomplete: 'off', inputmode: 'email'}, oninput: () => { d.to = to.value; }});
      const err = h('p', {class: 'small', style: ERR_STYLE, hidden: !d.error, text: d.error || '', attrs: {role: 'alert'}});
      box.append(
        h('h4', {text: 'Your cancellation email', style: 'margin:0;font-size:1rem'}),
        h('p', {class: 'small muted', style: 'margin:0;color:var(--ink)', text: 'Claude wrote this. Read it and change anything you like. Add your name at the end.'}),
        h('label', {for: 'dr-subject', text: 'Subject'}), subject, h('label', {for: 'dr-body', text: 'Message'}), text,
        h('label', {for: 'dr-to', text: 'Send to (support email)'}), to,
        h('p', {class: 'small muted', style: 'margin:0;color:var(--ink)', text: 'We do not know this address. The grey example is only a guess: type the support address from the service\'s help page or your emails.'}),
        err,
        h('div', {class: 'row'},
          h('button', {type: 'button', class: 'primary', 'data-act': 'save-draft', onclick: async () => {
            const addr = to.value.trim(), subj = subject.value.trim(), msg = text.value.trim();
            const bad = !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/.test(addr) ? 'Type the support email address to send to.' : !subj ? 'Add a subject.' : !msg ? 'The message is empty.' : '';
            if (bad) { err.textContent = bad; err.hidden = false; (/address/.test(bad) ? to : /subject/.test(bad) ? subject : text).focus(); return; }
            d.to = addr; d.subject = subj; d.body = msg; d.error = '';
            const ok = await PA.confirm(`Recipient: ${addr}. Subject: ${subj}. It will not be sent. It is saved as a Gmail draft.`, 'Save draft');
            if (!ok) { S.open(sub.id); return; }
            try {
              const r = await PA.mcp.call('Gmail', 'create_draft', {to: [addr], subject: subj, body: msg});
              drafts.delete(sub.id);
              const link = PA.safeUrl(r && r.viewUrl);
              S.open(sub.id);   // the toast goes up after the sheet, which clears any toast when it opens
              PA.toast('Draft saved in Gmail. Nothing was sent.', link ? {action: {label: 'Open Gmail', onClick: () => window.open(link, '_blank', 'noopener')}} : undefined);
              return;
            } catch (e) { d.error = PA.mcp.errText(e, 'Gmail'); }
            S.open(sub.id);
          }}, PA.icon('mail', 18), 'Save as Gmail draft'),
          h('button', {type: 'button', text: 'Discard', onclick: () => { drafts.delete(sub.id); renderDraft(box, sub, v); }})),
        h('p', {class: 'small muted', style: 'margin:0;color:var(--ink)', text: 'It will not be sent. You send it from Gmail yourself.'}));
    };

    const dangerZone = sub => section('Remove', h('div', {class: 'row'},
      h('button', {type: 'button', class: 'danger', 'data-act': 'delete', onclick: () => {
        const snap = PA.store.get('subs', sub.id);
        PA.store.del('subs', sub.id); drafts.delete(sub.id); m.close(); PA.sound?.('delete');
        PA.toast(`Deleted ${sub.name}`, {action: {label: 'Undo', onClick: () => { if (snap) { PA.store.put('subs', snap); PA.sound?.('undo'); PA.toast('Restored'); } }}});
      }}, PA.icon('trash', 18), 'Delete')));

    function render() {
      const sub = PA.store.get('subs', id);
      if (!sub) return;
      body.replaceChildren(summary(sub), section('Price history', sparkline(sub)), usageSection(sub), cancelHelper(sub), dangerZone(sub));
    }
    render();
    return m;
  };

  /* ---------- the Subscriptions tab ---------- */
  let renderFn = null;
  PA.register({
    id: 'list', label: 'Subscriptions', order: 20,
    mount(el) {
      const st = {q: '', filter: 'all', sort: 'date', view: 'monthly'};
      const FILTERS = [['all', 'All'], ['active', 'Active'], ['trial', 'Trials'], ['paused', 'Paused'], ['cancelled', 'Cancelled']];
      const sub = h('p', {text: ''});
      const search = h('input', {type: 'search', id: 'list-search', attrs: {placeholder: 'Search subscriptions', 'aria-label': 'Search subscriptions', autocomplete: 'off'}, style: 'width:100%', oninput: () => { st.q = search.value; render(); }});
      const chips = h('div', {class: 'row', attrs: {role: 'group', 'aria-label': 'Filter by status'}, style: 'flex-wrap:nowrap;overflow-x:auto;gap:8px;padding:2px 2px 6px'});
      const sort = h('select', {id: 'list-sort', attrs: {'aria-label': 'Sort by'}, onchange: () => { st.sort = sort.value; render(); }},
        h('option', {value: 'date', text: 'Sort: Next date'}), h('option', {value: 'price', text: 'Sort: Price'}), h('option', {value: 'name', text: 'Sort: Name'}));
      const view = h('div', {class: 'seg', attrs: {role: 'group', 'aria-label': 'Show amounts'}});
      const results = h('div', {attrs: {'aria-live': 'polite'}});
      const addBtn = h('button', {type: 'button', class: 'primary', id: 'list-add', onclick: () => S.openEdit(null)}, PA.icon('plus', 18), 'Add');
      el.append(
        h('div', {class: 'head'}, h('div', null, h('h2', {text: 'Subscriptions'}), sub), h('div', {class: 'row'}, addBtn)),
        h('div', {class: 'stack-v', style: 'gap:10px;margin-bottom:14px', attrs: {role: 'search'}}, search, chips, h('div', {class: 'row', style: 'justify-content:space-between'}, sort, view)),
        results);

      const matches = (s, q) => !q || [s.name, s.vendor, s.category, s.notes].some(x => PA.text.fold(String(x || '')).includes(q));
      const monthlyView = () => st.view === 'monthly';
      const amountOf = s => monthlyView() ? S.monthly(s) : S.yearly(s);

      const row = s => {
        const date = keyDate(s);
        const meta = s.status === 'active' ? `Renews ${rel(date)}` : s.status === 'trial' ? (s.trialEnd && s.trialEnd < PA.today() ? 'Trial ended' : `Trial ends ${rel(s.trialEnd)}`) : s.status === 'paused' ? 'Paused' : (s.cancelledAt ? 'Cancelled ' + fmtShort(s.cancelledAt) : 'Cancelled');
        const dead = s.status === 'cancelled';
        const live = s.status === 'active' || s.status === 'trial';
        return h('li', {style: 'padding:0;border-bottom:1px solid var(--line)'},
          h('button', {type: 'button', 'data-k': s.id, 'data-status': s.status, onclick: () => S.open(s.id),
            attrs: {'aria-label': `${s.name}, ${S.fmt(amountOf(s), s.currency)} ${monthlyView() ? 'a month' : 'a year'}, ${meta}${live ? '' : ', ' + s.status}`},
            style: css({width: '100%', 'min-height': '64px', padding: '12px 4px', background: 'none', 'box-shadow': 'none', 'border-radius': 'var(--r2)', 'justify-content': 'flex-start', 'text-align': 'left', gap: '12px', color: 'var(--ink)', 'font-weight': 400})},
            avatar(s, 40),
            h('span', {style: 'flex:1 1 0;min-width:0;display:grid;gap:4px'},
              h('span', {text: s.name, style: 'font-size:1rem;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'}),
              h('span', {class: 'small muted', style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;line-height:1.3'},
                h('span', {class: 'tag', style: 'background:var(--card2);color:var(--muted);padding:1px 8px', text: S.cycleLabel(s.cycle)}), h('span', {text: meta}))),
            h('span', {style: 'display:grid;justify-items:end;gap:4px;flex:none;text-align:right'},
              h('span', {style: css({'font-size': '1rem', 'font-weight': 700, 'font-variant-numeric': 'tabular-nums', ...(dead ? {'text-decoration': 'line-through', color: 'var(--muted)'} : {})}), text: S.fmt(amountOf(s), s.currency)}),
              live && s.status === 'active' ? h('span', {class: 'small muted', style: 'font-size:.75rem', text: monthlyView() ? '/mo' : '/yr'}) : statusChip(s.status))));
      };

      function render() {
        const all = PA.store.all('subs'), q = PA.text.fold(st.q).trim();
        const count = k => k === 'all' ? all.length : all.filter(s => s.status === k).length;
        chips.replaceChildren(...FILTERS.map(([k, l]) => {
          const on = st.filter === k;
          return h('button', {type: 'button', class: 'chip', attrs: {'aria-pressed': String(on), 'data-filter': k}, onclick: () => { st.filter = k; render(); },
            style: css({flex: 'none', ...(on ? {'box-shadow': 'inset 0 0 0 1.5px var(--cx)', 'font-weight': 700} : {background: 'var(--card2)', color: 'var(--muted)'})})}, `${l} ${count(k)}`);
        }));
        view.replaceChildren(...[['monthly', 'Monthly'], ['yearly', 'Yearly']].map(([k, l]) => h('button', {type: 'button', text: l, attrs: {'aria-pressed': String(st.view === k), 'data-view': k}, onclick: () => { st.view = k; render(); }})));
        const t = S.totals(all);
        sub.textContent = all.length ? `${t.active + t.trial} paying, ${S.fmt(monthlyView() ? t.monthly : t.yearly, t.currency)} ${monthlyView() ? 'a month' : 'a year'}` : 'Everything you pay for, in one place.';
        let rows = all.filter(s => (st.filter === 'all' || s.status === st.filter) && matches(s, q));
        const cmp = {
          date: (a, b) => { const x = keyDate(a) || (a.status === 'paused' ? '9999' : '9999z'), y = keyDate(b) || (b.status === 'paused' ? '9999' : '9999z'); return x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name); },
          price: (a, b) => S.monthly(b) - S.monthly(a) || a.name.localeCompare(b.name),
          name: (a, b) => a.name.localeCompare(b.name, undefined, {sensitivity: 'base'}),
        }[st.sort];
        rows = rows.sort(cmp);
        if (!all.length) {
          results.replaceChildren(h('div', {class: 'card empty'}, PA.icon('repeat', 96), h('h3', {text: 'No subscriptions yet'}), h('p', {text: 'Find them in your email or add one by hand.'}),
            h('div', {class: 'row', style: 'justify-content:center'},
              h('button', {type: 'button', class: 'primary', text: 'Add a subscription', onclick: () => S.openEdit(null)}),
              h('button', {type: 'button', text: 'Scan Gmail', onclick: () => PA.go('find')}))));
        } else if (!rows.length) {
          const msg = q ? `Nothing matches "${PA.text.clean(st.q, 40)}".` : st.filter === 'cancelled' ? 'Nothing cancelled yet.' : st.filter === 'trial' ? 'No free trials right now.' : `Nothing is ${st.filter} right now.`;
          results.replaceChildren(h('div', {class: 'card empty'}, PA.icon('search', 96), h('h3', {text: msg}),
            h('button', {type: 'button', text: 'Show everything', onclick: () => { st.q = ''; search.value = ''; st.filter = 'all'; render(); }})));
        } else results.replaceChildren(h('div', {class: 'card', style: 'padding:6px 14px'}, h('ul', {class: 'list', attrs: {'aria-label': 'Subscriptions'}}, rows.map(row))));
      }
      renderFn = PA.lazy('list', render);
      PA.store.on('subs', renderFn);
      PA.on('subs:open', id => { if (id) S.open(id); });
      PA.store.ready('subs').then(() => { rollAll(); }).catch(() => {});
      render();
    },
    show() { renderFn?.now(); PA.store.ready('subs').then(() => rollAll()).catch(() => {}); },
  });
}
