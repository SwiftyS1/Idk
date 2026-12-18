/* Overview screen (Overview squad): hero total + budget ring, trials ending, renewal alert, 30-day timeline,
   price increases, Google Calendar reminders (click + confirm only). See team/API.md and CONTRACT.md. */
{
  'use strict';
  const S = () => PA.subs;
  const VIEW_KEY = 'subs:overview:view';
  const CAL = 'Google Calendar';
  let root = null, view = 'monthly', lastShown = null, calBusy = false;
  try { const v = localStorage.getItem(VIEW_KEY); if (v === 'yearly' || v === 'monthly') view = v; } catch (e) { /* private mode */ }

  const h = (...a) => PA.h(...a);
  const subs = () => PA.store.all('subs');
  const money = (c, cur) => S().fmt(c, cur || 'USD');
  const dayDiff = (a, b) => PA.date.dayDiff(a, b);

  function avatar(sub, size) {
    const slug = S().catSlug(sub.category) || 'other';
    const letter = (Array.from(String(sub.name || '?').trim())[0] || '?').toUpperCase();
    return h('span', {
      class: 'ov-av', attrs: {'aria-hidden': 'true'},
      style: `display:inline-grid;place-items:center;flex:none;width:${size}px;height:${size}px;border-radius:${size > 32 ? 12 : 9}px;`
        + `background:var(--cat-${slug}-t);color:var(--cat-${slug}-x);font-weight:800;font-size:${size > 32 ? 1 : 0.8125}rem`,
      text: letter,
    });
  }

  function rel(days, date) {
    if (days <= 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    return PA.fmtDate(date);
  }

  function weekGroup(date, today) {
    // weeks run Monday to Sunday; "This week" is through Sunday
    const dow = (PA.parseDate(today).getDay() + 6) % 7; // Mon=0
    const thisEnd = 6 - dow, d = dayDiff(today, date);
    return d <= thisEnd ? 0 : d <= thisEnd + 7 ? 1 : 2;
  }

  function trialInfo(sub, today) {
    const end = sub.trialEnd || sub.nextDate;
    return {sub, end, days: dayDiff(today, end)};
  }

  function trialList(all, today) {
    return all.filter(s => s.status === 'trial' && PA.date.isYmd(s.trialEnd || s.nextDate))
      .map(s => trialInfo(s, today)).sort((a, b) => a.days - b.days);
  }

  function remindDate(date, today) {
    const d = PA.addDays(date, -S().settings().remindDays);
    return d < today ? today : d;
  }
  const eventTitle = (sub, kind) => (kind === 'trial-end' ? 'Trial ends: ' : 'Renewal: ') + sub.name;

  /* ---------- Google Calendar: only from a click, only after a confirm ---------- */
  async function setReminder(sub, date, kind) {
    if (calBusy) return;
    const today = PA.today(), on = remindDate(date, today), title = eventTitle(sub, kind);
    const ok = await PA.confirm(`Add to Google Calendar? Title: "${title}". Date: ${PA.fmtDate(on)} (all-day event, ${PA.fmtDate(date)} is the ${kind === 'trial-end' ? 'trial end' : 'renewal'}). Calendar: your primary Google Calendar. The event holds only the name and date, no amounts or notes.`, 'Add event');
    if (!ok) return;
    calBusy = true;
    try {
      const ev = await PA.mcp.call(CAL, 'create_event', {
        summary: title,
        startTime: on + 'T00:00:00', endTime: PA.addDays(on, 1) + 'T00:00:00', allDay: true,
        description: `Reminder from your subscription tracker: ${kind === 'trial-end' ? 'the free trial ends' : 'this subscription renews'} on ${PA.fmtDate(date)}.`,
      });
      const id = ev && typeof ev.id === 'string' ? ev.id.slice(0, 200) : '';
      if (!id) throw {code: 'tool_error', message: 'No event came back.', server: CAL};
      const fresh = PA.store.get('subs', sub.id) || sub;
      PA.store.put('subs', {...fresh, calendarEventId: id});
      PA.sound('event');
      PA.toast('Reminder set on ' + PA.fmtDate(on));
    } catch (e) {
      PA.toast(PA.mcp.errText(e, 'Google Calendar'));
    } finally { calBusy = false; }
  }

  async function checkCalendar() {
    if (calBusy) return;
    calBusy = true;
    try {
      const today = PA.today();
      const r = await PA.mcp.call(CAL, 'list_events', {startTime: today + 'T00:00:00', endTime: PA.addDays(today, 61) + 'T00:00:00'});
      const events = Array.isArray(r && r.events) ? r.events : [];
      const titles = new Map();
      for (const e of events) if (e && typeof e.summary === 'string' && typeof e.id === 'string') titles.set(e.summary, e.id);
      let n = 0;
      for (const s of subs()) {
        if (s.calendarEventId) continue;
        const id = titles.get('Renewal: ' + s.name) || titles.get('Trial ends: ' + s.name);
        if (id) { PA.store.put('subs', {...s, calendarEventId: id.slice(0, 200)}); n++; }
      }
      PA.toast(n ? `Found ${n} existing reminder${n === 1 ? '' : 's'}.` : 'No existing reminders found.');
    } catch (e) {
      PA.toast(PA.mcp.errText(e, 'Google Calendar'));
    } finally { calBusy = false; }
  }

  function bell(sub, date, kind) {
    if (sub.calendarEventId) {
      return h('span', {class: 'tag', style: 'flex:none;gap:4px', attrs: {role: 'status'}}, PA.icon('check', 14), 'Reminder set');
    }
    return h('button', {
      class: 'icon ghost', type: 'button', style: 'flex:none',
      attrs: {'aria-label': `Add a Google Calendar reminder for ${sub.name}`, title: 'Add to Google Calendar'},
      onclick: () => setReminder(sub, date, kind),
    }, PA.icon('bell', 18));
  }

  const open = id => { if (S() && typeof PA.subs.open === 'function') PA.subs.open(id); else PA.toast('Details are not ready yet.'); };

  /* ---------- sections ---------- */
  function hero(all, T) {
    const set = S().settings(), yearly = view === 'yearly';
    const value = yearly ? T.yearly : T.monthly, budget = set.monthlyBudget, cur = T.currency;
    const num = h('div', {class: 'big', style: 'min-width:0;overflow-wrap:anywhere', attrs: {'data-testid': 'ov-total'}, text: money(value, cur)});
    const fmt = n => money(Math.round(n), cur);
    if (PA.fx && PA.fx.countUp && lastShown !== null && lastShown !== value) PA.fx.countUp(num, lastShown, value, 600, fmt);
    else if (PA.fx && PA.fx.countUp && lastShown === null && value > 0) PA.fx.countUp(num, 0, value, 700, fmt);
    lastShown = value;

    const seg = h('div', {class: 'seg', attrs: {role: 'group', 'aria-label': 'Show totals per'}},
      ...[['monthly', 'Monthly'], ['yearly', 'Yearly']].map(([k, label]) => h('button', {
        type: 'button', text: label, attrs: {'aria-pressed': String(view === k)},
        onclick: () => { view = k; try { localStorage.setItem(VIEW_KEY, k); } catch (e) { /* ignore */ } PA.sound('toggle'); render(); },
      })));

    const counts = `${T.active} active subscription${T.active === 1 ? '' : 's'}${T.trial ? `, ${T.trial} on trial` : ''}`;
    let side;
    if (budget > 0) {
      const cap = yearly ? budget * 12 : budget, ratio = value / cap, over = value > cap;
      const left = Math.abs(cap - value);
      const ring = PA.ring(ratio, {size: 72, label: Math.round(ratio * 100) + '%'});
      if (over) ring.style.color = 'var(--dangerx)';
      const fillC = ring.querySelector('.ring-fill'); if (over && fillC) fillC.style.stroke = 'var(--danger)';
      side = h('div', {style: 'display:flex;align-items:center;gap:12px', attrs: {'data-testid': 'ov-ring'}}, ring,
        h('p', {class: 'small' + (over ? '' : ' muted'), style: over ? 'color:var(--dangerx);font-weight:600;margin:0' : 'margin:0',
          text: over ? `${money(left, cur)} over ${yearly ? 'the yearly' : 'your'} budget` : `${money(left, cur)} left of ${money(cap, cur)}${yearly ? '/yr' : ''} budget`}));
    } else {
      side = h('button', {class: 'ghost', type: 'button', style: 'align-self:flex-start;padding-left:0',
        onclick: () => { if (PA.settings && PA.settings.open) PA.settings.open(); else PA.toast('Settings are not ready yet.'); }}, PA.icon('piggy-bank', 18), 'Set a monthly budget');
    }
    const other = (T.other || []).map(o => money(yearly ? o.yearly : o.monthly, o.currency) + (yearly ? '/yr' : '/mo')).join(', ');
    return h('section', {class: 'card', style: 'display:grid;gap:12px;padding-bottom:18px', attrs: {'aria-label': 'Spending total'}},
      h('div', {class: 'row', style: 'justify-content:space-between'}, h('h3', {style: 'margin:0', text: yearly ? 'This year' : 'This month'}), seg),
      h('div', {class: 'row', style: 'justify-content:space-between;align-items:center;gap:16px'}, num, side),
      h('p', {class: 'muted small', style: 'margin:0', text: counts}),
      other ? h('p', {class: 'note', style: 'margin:0', text: 'Also: ' + other + ' (not converted)'}) : null);
  }

  function trialCards(trials) {
    if (!trials.length) return null;
    const cards = trials.map(({sub, end, days}) => {
      const urgent = days <= 3, past = days < 0;
      const left = past ? 'Trial ended, now billing' : days === 0 ? 'Ends today' : days === 1 ? 'Ends tomorrow' : `${days} days left`;
      const style = 'flex:0 0 min(240px,78%);scroll-snap-align:start;display:grid;gap:8px;align-content:start;border-radius:var(--r3);padding:14px;box-sizing:border-box;'
        + (past ? 'background:var(--dangert);border:2px solid var(--dangerx)' : urgent ? 'background:var(--warnt);border:2px solid var(--warnx)' : 'background:var(--card2);border:2px solid transparent');
      const cancelBy = PA.addDays(end, -1);
      return h('li', {class: 'ov-trial' + (urgent ? ' urgent' : ''), style: style + ';list-style:none', attrs: {'data-urgent': String(urgent), 'data-days': String(days)}},
        h('div', {style: 'display:flex;gap:10px;align-items:center;min-width:0'}, avatar(sub, 40),
          h('div', {style: 'min-width:0'}, h('div', {style: 'font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', text: sub.name}), h('div', {class: 'note', text: 'Free trial'}))),
        h('div', {style: 'display:flex;align-items:center;gap:6px;font-weight:800;font-size:1.125rem;' + (past ? 'color:var(--dangerx)' : urgent ? 'color:var(--warnx)' : '')},
          urgent || past ? PA.icon('clock', 18) : null, h('span', {text: left})),
        h('div', {class: 'note', text: `then ${money(sub.amount, sub.currency)}${S().per(sub.cycle)}`}),
        past ? null : h('div', {class: 'small', style: 'font-weight:600', text: 'Cancel by ' + PA.fmtDate(cancelBy)}),
        h('div', {class: 'row', style: 'gap:6px'},
          h('button', {class: 'primary', type: 'button', text: 'Keep it', attrs: {'aria-label': `Keep ${sub.name}`}, onclick: () => keepIt(sub)}),
          h('button', {class: 'ghost', type: 'button', text: 'Cancel helper', attrs: {'aria-label': `Cancel helper for ${sub.name}`}, onclick: () => open(sub.id)}),
          past ? null : bell(sub, end, 'trial-end')));
    });
    return h('section', {attrs: {'aria-label': 'Trials ending'}},
      h('h3', {style: 'margin:0 0 10px', text: 'Trials ending'}),
      h('ul', {class: 'list', style: 'display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:2px 2px 8px;margin:0 -2px;border:0'}, ...cards));
  }

  function keepIt(sub) {
    const fresh = PA.store.get('subs', sub.id) || sub;
    const res = S().newSub({...fresh, status: 'active', trialEnd: ''});
    if (!res.ok) { PA.toast('Could not update ' + sub.name + '.'); return; }
    const next = S().roll(res.sub);
    PA.store.put('subs', next);
    PA.sound('complete');
    PA.toast(`Keeping ${sub.name}`, {action: {label: 'Undo', onClick: () => PA.store.put('subs', fresh)}});
  }

  function alertBanner(up) {
    const days = S().settings().remindDays;
    const soon = up.filter(u => u.kind === 'renewal' && u.inDays >= 0 && u.inDays <= days);
    if (!soon.length) return null;
    const first = soon[0], total = soon.reduce((n, u) => n + (u.sub.currency === first.sub.currency ? u.sub.amount : 0), 0);
    const text = soon.length === 1
      ? `${first.sub.name} renews ${first.inDays <= 1 ? rel(first.inDays, first.date).toLowerCase() : 'on ' + rel(first.inDays, first.date)} for ${money(first.sub.amount, first.sub.currency)}`
      : `${soon.length} renewals in the next ${days} day${days === 1 ? '' : 's'}, ${money(total, first.sub.currency)} in all`;
    return h('div', {class: 'card', style: 'display:flex;gap:12px;align-items:center;padding:12px 16px;background:var(--warnt);color:var(--warnx);border:2px solid var(--warnx)', attrs: {role: 'status', 'data-testid': 'ov-alert'}},
      PA.icon('bell', 20), h('p', {style: 'margin:0;font-weight:600;flex:1 1 0', text}),
      h('button', {class: 'ghost', type: 'button', style: 'color:inherit', text: 'View', onclick: () => open(first.sub.id)}));
  }

  function timeline(up, today) {
    const groups = [[], [], []], names = ['This week', 'Next week', 'Later in 30 days'];
    for (const u of up) groups[weekGroup(u.date, today)].push(u);
    const head = h('div', {class: 'row', style: 'justify-content:space-between'},
      h('h3', {style: 'margin:0', text: 'Upcoming, next 30 days'}),
      h('button', {class: 'ghost', type: 'button', text: 'Check calendar', attrs: {'aria-label': 'Check Google Calendar for existing reminders'}, onclick: checkCalendar}));
    const body = groups.map((g, i) => {
      if (!g.length) return null;
      const byCur = new Map();
      for (const u of g) if (u.kind === 'renewal') byCur.set(u.sub.currency, (byCur.get(u.sub.currency) || 0) + u.sub.amount);
      const total = [...byCur].map(([c, v]) => money(v, c)).join(' + ');
      return h('div', {class: 'ov-group', attrs: {'data-group': names[i]}},
        h('div', {class: 'row', style: 'justify-content:space-between;padding:8px 0 2px;position:sticky;top:0;background:var(--card);z-index:1'},
          h('h4', {class: 'small muted', style: 'margin:0;font-weight:700', text: names[i]}), total ? h('span', {class: 'small muted', text: total}) : null),
        h('ul', {class: 'list', style: 'margin:0'}, ...g.map(u => row(u, today))));
    });
    return h('section', {class: 'card', style: 'padding-bottom:10px', attrs: {'aria-label': 'Upcoming'}}, head, ...body);
  }

  function row(u, today) {
    const {sub, date, inDays, kind} = u, isTrial = kind === 'trial-end';
    const dot = h('span', {style: `flex:none;width:8px;height:8px;border-radius:50%;margin-top:6px;border:2px solid var(--cx);${inDays <= 0 ? 'background:var(--cx)' : ''}`, attrs: {'aria-hidden': 'true'}});
    const main = h('button', {class: 'ghost', type: 'button', attrs: {'aria-label': `${sub.name}, ${isTrial ? 'trial ends' : 'renews'} ${rel(inDays, date)}, ${money(sub.amount, sub.currency)}`},
      style: 'flex:1 1 0;min-width:0;display:flex;align-items:center;gap:10px;text-align:left;padding:0 4px;color:var(--ink);background:none',
      onclick: () => open(sub.id)},
      avatar(sub, 28),
      h('span', {style: 'min-width:0;display:grid;gap:2px'},
        h('span', {style: 'font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', text: sub.name}),
        h('span', {class: 'note', style: 'display:flex;gap:6px;align-items:center;flex-wrap:wrap'}, h('span', {text: rel(inDays, date)}),
          h('span', {class: 'tag' + (isTrial ? ' red' : ''), style: 'font-size:0.75rem;padding:1px 8px', text: isTrial ? 'Trial ends' : S().cycleLabel(sub.cycle)}))),
      h('span', {style: 'margin-left:auto;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap', text: money(sub.amount, sub.currency)}));
    return h('li', {class: 'ov-row', style: 'align-items:center;gap:8px;padding:4px 0', attrs: {'data-sub': sub.id, 'data-kind': kind}}, dot, main, bell(sub, date, kind));
  }

  function priceCard(all) {
    const rows = all.filter(s => s.status === 'active' || s.status === 'trial').map(s => ({s, c: S().priceChange(s)})).filter(x => x.c && x.c.diff > 0);
    if (!rows.length) return null;
    return h('section', {class: 'card', style: 'padding-bottom:10px', attrs: {'aria-label': 'Price increases', 'data-testid': 'ov-price'}},
      h('h3', {style: 'margin:0 0 6px'}, h('span', {class: 'chip-ic'}, PA.icon('trend-up', 18)), 'Price went up'),
      h('ul', {class: 'list', style: 'margin:0'}, ...rows.slice(0, 3).map(({s, c}) => h('li', {style: 'align-items:center;padding:4px 0;min-height:44px'},
        h('button', {class: 'ghost', type: 'button', style: 'flex:1 1 0;display:flex;justify-content:space-between;gap:8px;text-align:left;padding:0 4px;color:var(--ink);background:none', onclick: () => open(s.id)},
          h('span', {style: 'font-weight:600', text: s.name}),
          h('span', {class: 'small', style: 'color:var(--warnx);font-weight:600', text: `${money(c.from, s.currency)} to ${money(c.to, s.currency)} (+${c.pct}%)`}))))));
  }

  function empty() {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 96 80'); svg.setAttribute('aria-hidden', 'true');
    [[0.18, 10, 0], [0.32, 5, 14], [0.6, 0, 28]].forEach(([op, dx, y]) => {
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', 12 + dx); r.setAttribute('y', 8 + y); r.setAttribute('width', 72 - dx * 2); r.setAttribute('height', 34); r.setAttribute('rx', 10);
      r.setAttribute('fill', 'currentColor'); r.setAttribute('opacity', op); svg.append(r);
    });
    return h('section', {class: 'card empty', style: 'padding-bottom:28px', attrs: {'data-testid': 'ov-empty'}},
      svg, h('h3', {text: 'No subscriptions yet'}), h('p', {text: 'Find them in your email or add one by hand.'}),
      h('div', {class: 'row', style: 'justify-content:center'},
        h('button', {class: 'primary', type: 'button', text: 'Scan Gmail', onclick: () => PA.go('find')}),
        h('button', {class: 'ghost', type: 'button', text: 'Add manually', onclick: () => { if (S() && typeof PA.subs.openEdit === 'function') PA.subs.openEdit(null); else PA.toast('The add form is not ready yet.'); }})));
  }

  /* ---------- render ---------- */
  function render() {
    if (!root) return;
    const all = subs(), today = PA.today();
    const kids = [h('div', {class: 'head'}, h('div', null, h('h2', {text: 'Overview'}),
      h('p', {text: all.length ? 'Your spending, renewals and trials in one place.' : 'Your monthly and yearly totals, renewals and trials ending will show here.'})))];
    if (!all.length) kids.push(empty());
    else {
      const T = S().totals(all), up = S().upcoming(all, 30, today);
      kids.push(hero(all, T), alertBanner(up), trialCards(trialList(all, today)), up.length ? timeline(up, today) : null, priceCard(all));
    }
    const wrap = h('div', {class: 'stack-v', style: 'gap:16px;max-width:760px'}, ...kids.slice(1).filter(Boolean));
    root.replaceChildren(kids[0], wrap);
    PA.refreshBadges && PA.refreshBadges();
  }

  PA.register({
    id: 'overview', label: 'Overview', order: 10,
    mount(el) {
      root = el;
      const r = PA.lazy('overview', render);
      PA.store.on('subs', () => { r(); PA.refreshBadges && PA.refreshBadges(); });
      PA.store.on('prefs', r);
      document.addEventListener('scan:done', r);
      render();
    },
    show() { render(); },
    badge() {
      try { const t = PA.today(); const n = trialList(subs(), t).filter(x => x.days <= 3).length; return n || null; } catch (e) { return null; }
    },
  });
}
