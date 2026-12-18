/* Today: the home screen. Hero with the living sky, Next up, three tiles, morning brief, due-soon bills,
   routines (Plan my day, Evening shutdown, Weekly review) and About you. See assistant/CONTRACT.md. */
{
  'use strict';
  const h = PA.h, D = PA.date;
  const PREF = 'today';
  const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
  const str = (v, n) => PA.text.clean(typeof v === 'string' ? v : '', n);   // untrusted one-line text for display and prompts
  const amtC = n => Math.round((+n || 0) * 100);

  let events = null;        // latest normalized calendar events (null = not loaded yet)
  let inbox = null;         // latest {unread, important}
  let planning = false, aiOk = false, prefsReady = false, prefsP = null, eventsAsked = false;
  let viewEl = null, greetEl, dateEl, statusEl, noteEl, heroEl, skyEl, skyKey = '', ringShown = false;
  let nextEl, tilesEl, briefBox, dueBox, actsEl, pillsEl, moreBtn, menuEl, planBox, highBox, reviewBox, gridEl, form;
  let welcomeBtn, planBtn, briefBtn;
  let briefBusy = false, review = null, reviewBusy = false, reflecting = false, reflection = '', reviewErr = '';
  let reviewNote;           // persistent textarea so typing survives re-renders
  let lastDay = '', lastHour = -1, tickT = 0, rerender = () => {}, refreshT = 0;
  const cards = {};         // module id -> .card element (cards from modules other than the ones Today already covers)

  const profile = () => PA.store.pref(PREF).profile || {};
  const openTasks = () => PA.store.all('tasks').filter(t => t && !t.done);
  const evDay = e => e.day || (e.start instanceof Date ? D.ymd(e.start) : '');
  const todaysEvents = () => (Array.isArray(events) ? events.filter(e => evDay(e) === D.today()) : []);
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const evHm = (e, k) => e.allDay || !(e[k] instanceof Date) ? '' : D.hm(e[k]);
  const evBrief = e => ({title: str(e.title, 100), day: evDay(e), allDay: !!e.allDay, start: evHm(e, 'start'), end: evHm(e, 'end')});
  const moneyAll = () => PA.store.all('money');
  const billsOf = all => all.filter(x => x && x.kind === 'bill');

  /* ---------- prefs: every write waits for the first cloud snapshot of prefs (r6 bug 1) ---------- */
  // Before the snapshot, pref() is {} on a new device or a stale cache; writing then would overwrite profile, plan and notes.
  function setPrefSafe(key, fn) {
    const go = () => PA.store.setPref(key, fn(PA.store.pref(key)));
    if (prefsReady) go(); else (prefsP || PA.store.ready('prefs')).then(go);
  }
  const setToday = patch => setPrefSafe(PREF, cur => ({...cur, ...patch}));

  // Calendar events for Claude prompts: the latest from the calendar module (asks it, gives up after 8 s). Click-triggered.
  async function loadEvents() {
    const r = await PA.calendarEvents().catch(() => []);
    return Array.isArray(events) ? events : Array.isArray(r) ? r : [];
  }

  /* ---------- money: due-soon bills, Mark paid and Safe to spend (all bill dates from PA.bills) ---------- */
  const dueSoonRows = (all = moneyAll()) => PA.bills.dueSoon(billsOf(all), all, 2, D.today(), {overdue: true}).filter(x => !x.paid);
  // Safe to spend today comes from Money (PA.moneySafeToday), so the tile and the Money hero always show the same number.
  // {amount, daysLeft, left, bills} in dollars, amount may be negative; null with no budget and no income (tile hidden).
  const safeToday = () => { try { const r = typeof PA.moneySafeToday === 'function' ? PA.moneySafeToday() : null; return r && Number.isFinite(+r.amount) && +r.daysLeft > 0 ? r : null; } catch (e) { console.error('money', e); return null; } };
  const dueText = n => n < 0 ? 'Overdue' : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : 'Due in ' + n + ' days';
  function markBillPaid(b, due) {
    const rec = PA.store.put('money', {...PA.newEntry({kind: 'expense', amount: b.amount, date: PA.bills.paidDate(b, due), category: b.category, note: b.name}),
      note: String(b.name ?? '').slice(0, 200)});   // isPaid matches the bill by its exact name
    PA.emit('money:changed'); PA.refreshBadges();
    PA.sound?.('coin'); PA.haptic?.('light');
    PA.toast(str(b.name, 40) + ' marked paid.', {action: {label: 'Undo', onClick: () => {
      PA.store.del('money', rec.id); PA.emit('money:changed'); PA.refreshBadges();
    }}});
  }
  function renderDue() {
    const rows = dueSoonRows();
    if (!rows.length) return dueBox.replaceChildren();
    const mon = s => D.parseYmd(s).toLocaleDateString(undefined, {month: 'short'});
    dueBox.replaceChildren(h('section', {class: 'card td-card td-due', attrs: {'aria-label': 'Due soon'}, style: '--c:var(--sun);--ct:var(--sun-t);--cx:var(--sun-x);--con:var(--sun-on)'},
      h('div', {class: 'td-ch'}, h('h3', {}, chipIc('receipt', 'sun'), 'Due soon'),
        rows.length > 2 ? h('button', {type: 'button', class: 'ghost td-link', text: 'See all ' + rows.length, attrs: {'aria-label': 'See all ' + rows.length + ' bills in Money'}, onclick: () => PA.go('money')}) : null),
      h('ul', {class: 'td-duel'}, rows.slice(0, 2).map(({bill: b, date, inDays}) => h('li', {},
        h('span', {class: 'td-cal' + (inDays < 0 ? ' late' : ''), attrs: {'aria-hidden': 'true'}}, h('small', {text: mon(date)}), h('b', {text: String(+date.slice(8))})),
        h('div', {class: 'grow'}, h('div', {class: 'nm', text: str(b.name, 60)}),
          h('div', {class: 'mt'}, PA.money(Number(b.amount) || 0) + ' \u00b7 ', h('span', {class: 'td-dchip' + (inDays < 0 ? ' late' : ''), text: dueText(inDays)}))),
        h('button', {type: 'button', class: 'td-pay', text: 'Mark paid', attrs: {'aria-label': 'Mark ' + str(b.name, 60) + ' paid'}, onclick: () => markBillPaid(b, date)}))))));
  }

  /* ---------- Next up: the event happening now or the next timed event or task, with a live countdown ---------- */
  function nextUp(now = Date.now()) {
    const today = D.today(), evs = todaysEvents().filter(e => !e.allDay && e.start instanceof Date && e.end instanceof Date);
    const cur = evs.filter(e => +e.start <= now && +e.end > now).sort((a, b) => a.end - b.end)[0] || null;
    const items = evs.filter(e => +e.start > now).map(e => ({kind: 'event', title: e.title, start: +e.start, end: +e.end}));
    for (const t of openTasks()) {
      if (t.due !== today || !HHMM.test(t.time || '')) continue;
      const s = D.parseYmd(today); s.setHours(+t.time.slice(0, 2), +t.time.slice(3, 5), 0, 0);
      if (+s > now) items.push({kind: 'task', title: t.title, start: +s});
    }
    items.sort((a, b) => a.start - b.start);
    return {cur: cur && {kind: 'event', title: cur.title, start: +cur.start, end: +cur.end}, next: items[0] || null};
  }
  const span = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  const minsTo = (t, now) => Math.max(0, Math.ceil((t - now) / 60000));
  function renderNext() {
    const now = Date.now(), {cur, next} = nextUp(now);
    if (!cur && !next) { nextEl.hidden = true; return nextEl.replaceChildren(); }
    const it = cur || next, ev = it.kind === 'event', title = str(it.title, 80) || (ev ? 'Event' : 'Task');
    const at = PA.fmtTime(new Date(it.start));
    let big, small, label, prog = null;
    if (cur) {
      const left = minsTo(cur.end, now);
      big = span(left); small = 'left';
      label = 'Now: ' + title + ', ' + span(left) + ' left' + (next ? '. Then ' + str(next.title, 60) + ' at ' + PA.fmtTime(new Date(next.start)) : '');
      prog = Math.max(0, Math.min(1, (now - cur.start) / Math.max(1, cur.end - cur.start)));
    } else {
      const m = minsTo(next.start, now);
      big = m <= 0 ? 'Now' : span(m); small = m <= 0 ? at : 'at ' + at;
      label = 'Next up: ' + title + ', ' + (m <= 0 ? 'now' : 'in ' + span(m) + ', at ' + at);
    }
    const sub = cur ? (next ? 'Then ' + str(next.title, 40) + ' \u00b7 ' + PA.fmtTime(new Date(next.start)) : 'Until ' + PA.fmtTime(new Date(cur.end))) : (ev ? 'Event' : 'Task') + ' \u00b7 ' + at;
    nextEl.hidden = false;
    nextEl.style.cssText = ev ? '--c:var(--rose);--ct:var(--rose-t);--cx:var(--rose-x)' : '--c:var(--blue);--ct:var(--blue-t);--cx:var(--blue-x)';
    nextEl.setAttribute('aria-label', label + '. Open ' + (ev ? 'Calendar' : 'Tasks'));
    nextEl.onclick = () => PA.go(ev ? 'calendar' : 'tasks');
    nextEl.replaceChildren(
      h('span', {class: 'ic', attrs: {'aria-hidden': 'true'}}, PA.icon(ev ? 'calendar' : 'check-circle', 20)),
      h('span', {class: 'nm'}, h('span', {class: 'nk', text: cur ? 'Now' : 'Next up'}), h('span', {class: 'nt', text: title}), h('span', {class: 'ns', text: sub})),
      h('span', {class: 'nr', attrs: {'aria-hidden': 'true'}}, h('span', {class: 'nc', text: big}), h('span', {class: 'ns', text: small})),
      ...(prog != null ? [h('span', {class: 'td-prog', attrs: {'aria-hidden': 'true'}}, h('i', {style: '--p:' + prog.toFixed(3)}))] : []));
  }
  function minuteTick() {
    if (clockMoved()) return;
    renderSkyNow(); renderNext(); renderTiles();
  }
  // One timer, aligned to the minute, only while Today is the tab showing and the page is visible.
  function stopTick() { clearTimeout(tickT); tickT = 0; }
  function startTick() {
    stopTick();
    if (!PA.isActive('today') || document.hidden) return;
    const d = new Date(), ms = 60000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 40;
    tickT = setTimeout(() => { tickT = 0; minuteTick(); startTick(); }, ms);
  }
  // Midnight rollover and hour change (greeting, sky, evening shutdown, the daily brief): re-render everything.
  function clockMoved() {
    if (D.today() === lastDay && new Date().getHours() === lastHour) return false;
    rerender.now(); autoBrief();
    return true;
  }

  /* ---------- look: scoped styles (td-*); motion off under prefers-reduced-motion by app.css ---------- */
  const STYLE = `
.td-hero{position:relative;min-height:164px;border-radius:var(--r-card,20px);overflow:hidden;margin:2px 0 12px;isolation:isolate;color:var(--td-ink,#17181c)}
.td-hero svg.td-sky{position:absolute;inset:0;width:100%;height:100%;z-index:-1;display:block}
.td-hero .td-txt{padding:20px 20px 40px;max-width:min(600px,90%)}
.td-hero h2{font-size:clamp(26px,7vw,40px);color:inherit;text-wrap:balance}
.td-hero p{margin:0;color:inherit}
.td-date{font-size:14px;font-weight:600;opacity:.88;margin-top:4px!important}
.td-status{font-size:15px;font-weight:700;margin-top:10px!important}
.td-glow{transform-box:fill-box;transform-origin:center;animation:tdglow 9s ease-in-out infinite alternate}
@keyframes tdglow{from{transform:scale(.95);opacity:.82}to{transform:scale(1.07);opacity:1}}
.td-cl{animation:tdcloud linear infinite}
@keyframes tdcloud{from{transform:translate(-220px,var(--y))}to{transform:translate(1020px,var(--y))}}
.td-tw{animation:tdtw ease-in-out infinite}
@keyframes tdtw{0%,100%{opacity:.22}50%{opacity:1}}
.td-rays{animation:tdspin 160s linear infinite}
@keyframes tdspin{to{transform:rotate(360deg)}}
.td-ray{animation:tdray 7s ease-in-out infinite alternate}
@keyframes tdray{from{opacity:.5}to{opacity:1}}
.td-shim{animation:tdshim 6s ease-in-out infinite alternate}
@keyframes tdshim{from{opacity:.04}to{opacity:.24}}
.td-mist{animation:tdmist 40s ease-in-out infinite alternate}
@keyframes tdmist{from{transform:translateX(-50px)}to{transform:translateX(50px)}}
.td-paused .td-sky *{animation-play-state:paused!important}
.td-sky g[class^=td-p]{will-change:transform}
.td-next{display:grid;grid-template-columns:40px minmax(0,1fr) auto;align-items:center;gap:12px;width:100%;min-height:68px;margin:0 0 12px;padding:10px 16px 10px 12px;border:0;border-radius:var(--r-card,20px);background:var(--card);box-shadow:var(--sh1),var(--sh1b);color:var(--ink);text-align:left;font:inherit;position:relative;overflow:hidden;cursor:pointer}
.td-next:hover{background:var(--card);box-shadow:var(--sh1),var(--sh1b),inset 0 0 0 1.5px var(--line)}
.td-next .ic{width:40px;height:40px}
.td-next .nm,.td-next .nr{display:flex;flex-direction:column;line-height:1.25}
.td-next .nk{font-size:12px;font-weight:800;color:var(--cx);letter-spacing:.02em}
.td-next .nt{font-size:16px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.td-next .ns{font-size:13px;font-weight:500;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.td-next .nr{align-items:flex-end;text-align:right}
.td-next .nc{font-size:20px;font-weight:800;letter-spacing:-.02em;color:var(--cx);white-space:nowrap}
.td-prog{position:absolute;left:0;right:0;bottom:0;height:4px;background:var(--ct)}
.td-prog i{display:block;height:100%;background:var(--c);transform-origin:left;transform:scaleX(var(--p,0))}
.td-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 12px}
.td-tile{appearance:none;border:0;font:inherit;color:var(--ink);text-align:left;width:100%;cursor:pointer;background:var(--card);border-radius:var(--r-card,20px);padding:12px 10px;box-shadow:var(--sh1),var(--sh1b);display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:4px;min-height:112px;transform:perspective(700px) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg)) scale(var(--s,1));transition:transform .16s cubic-bezier(.2,.8,.2,1)}
.td-tile:hover{background:var(--card);box-shadow:var(--sh1),var(--sh1b)}
.td-tile:active{--s:.97}.td-tile:focus-visible{outline-offset:-3px}
.td-tile .ic,.td-tile .ring{margin-bottom:4px}
.td-tile .td-k{font-size:12px;font-weight:700;color:var(--muted);line-height:1.2}
.td-tile .td-v{font-size:15px;font-weight:800;line-height:1.2;letter-spacing:-.01em;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.td-tile .td-s{font-size:12px;color:var(--muted);line-height:1.25;font-weight:500}
.td-tile.over .td-v,.td-tile.over .td-s{color:var(--dangerx)}
.td-tile .ic{width:44px;height:44px}
.td-pair{display:grid;gap:12px;margin:0 0 12px}
.td-pair:not(:has(>div:not(:empty))){display:none}
.td-pair>div:empty{display:none}
.td-ch{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.td-ch h3{margin:0}
.td-chb{display:flex;gap:2px;margin-right:-8px}
.td-chb button{background:none;color:var(--muted);width:44px;padding:0;border-radius:50%}
.td-chb button:hover{background:var(--card2);color:var(--ink);box-shadow:none}
.td-brief .ai{margin-bottom:12px}
.td-link{min-height:44px;padding:0 10px;font-size:14px;margin-right:-8px}
.td-duel{list-style:none;margin:0 0 6px;padding:0}
.td-duel li{display:flex;align-items:center;gap:12px;min-height:60px;padding:8px 0;border-top:1px solid var(--line)}
.td-duel li:first-child{border-top:0;padding-top:2px}
.td-duel .grow{flex:1;min-width:0}
.td-duel .nm{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.td-duel .mt{font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.td-cal{flex:none;width:42px;height:44px;border-radius:12px;background:var(--ct);color:var(--cx);display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1;gap:2px}
.td-cal small{font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase}
.td-cal b{font-size:17px;font-weight:800}
.td-cal.late{background:var(--dangert);color:var(--dangerx)}
.td-dchip{font-weight:700;color:var(--cx)}
.td-dchip.late{color:var(--dangerx)}
button.td-pay{flex:none;min-height:44px;padding:0 14px;font-size:14px}
.td-acts{display:flex;align-items:center;gap:8px;margin:4px 0 16px}
.td-pills{display:flex;flex-wrap:wrap;gap:8px;flex:1;min-width:0}
.td-pills:not(:has(>button:not([hidden]))){display:none}
.td-morew{position:relative;flex:none;margin-left:auto}
.td-pill{background:var(--card);box-shadow:var(--sh1),var(--sh1b);padding:0 16px 0 12px;color:var(--ink);gap:8px}
.td-pill svg{color:var(--cx)}
.td-pill.primary{background:var(--c);color:var(--con)}
.td-pill.primary svg{color:inherit}
.td-more{padding:0 12px 0 16px}
.td-more svg{color:var(--muted)}
.td-menu{position:absolute;z-index:6;right:0;top:calc(100% + 6px);min-width:220px;padding:6px;display:grid;gap:2px;background:var(--card);border-radius:var(--r-card,20px);box-shadow:var(--sh2)}
.td-menu.up{top:auto;bottom:calc(100% + 6px)}
.td-menu button{justify-content:flex-start;gap:12px;width:100%;min-height:48px;padding:0 14px;border-radius:var(--r-ctl,14px);background:none;font-weight:600;text-align:left;white-space:nowrap}
.td-menu button:hover{background:var(--card2);box-shadow:none}
.td-menu button svg{color:var(--cx)}
.td-pill{flex:none;white-space:nowrap}
.td-acts{align-items:flex-start}
.td-stack:not(:empty){margin-bottom:16px}
.td-stack>.card+.card{margin-top:12px}
.td-card h3 .chip-ic{width:32px;height:32px;border-radius:50%;background:var(--ct);color:var(--cx);display:inline-grid;place-items:center}
.td-tl{list-style:none;margin:6px 0 4px;padding:0}
.td-tl>li{display:grid;grid-template-columns:48px 20px 1fr;column-gap:8px;align-items:start;min-height:56px;border:0;padding:0}
.td-tl .tm{font-weight:700;font-size:14px;padding-top:1px;text-align:right;color:var(--ink)}
.td-tl .rail{position:relative;align-self:stretch;display:flex;justify-content:center}
.td-tl .rail::before{content:"";position:absolute;top:0;bottom:0;width:2px;background:var(--line)}
.td-tl>li:first-child .rail::before{top:7px}
.td-tl>li:last-child .rail::before{bottom:calc(100% - 17px)}
.td-tl .dt{position:relative;margin-top:5px;width:14px;height:14px;border-radius:50%;background:var(--dc,var(--blue));box-shadow:0 0 0 4px var(--card)}
.td-tl .bd{padding:0 0 14px}
.td-tl .bd .t{font-weight:600;line-height:1.3}
.td-tl li.now .tm{color:var(--dangerx)}
.td-tl li.now .dt{background:var(--danger);box-shadow:0 0 0 4px var(--card),0 0 0 7px var(--dangert)}
.td-tl li.now .bd{padding-bottom:8px}
.td-tl li.now .bd .t{color:var(--dangerx);font-size:13px;font-weight:700}
.td-top3{margin:6px 0 10px;padding:0;list-style:none;display:grid;gap:8px}
.td-top3 li{display:flex;gap:10px;align-items:flex-start;background:var(--ct);border-radius:var(--r2);padding:10px 12px;font-weight:600}
.td-top3 .n{flex:none;width:24px;height:24px;border-radius:50%;background:var(--c);color:var(--con);display:grid;place-items:center;font-size:13px;font-weight:800}
.td-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:4px 0 8px}
.td-stats div{background:var(--card2);border-radius:var(--r2);padding:10px 12px;display:flex;flex-direction:column}
.td-stats .sn{font-size:24px;font-weight:800;line-height:1.1}
.td-stats span{font-size:12px;font-weight:600;color:var(--muted)}
.td-card h4{display:flex;align-items:center;gap:8px;font-size:15px}
.td-about{margin-top:8px;background:var(--card);border-radius:var(--r-card,20px);box-shadow:var(--sh1),var(--sh1b)}
.td-about summary{font-weight:700;cursor:pointer;min-height:52px;display:flex;align-items:center;padding:0 16px;list-style:none;border-radius:var(--r-card,20px)}
.td-about summary::-webkit-details-marker{display:none}
.td-about summary::after{content:"";margin-left:auto;width:8px;height:8px;border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);transform:rotate(45deg) translateY(-2px);transition:transform .2s}
.td-about[open] summary::after{transform:rotate(-135deg)}
.td-wl{margin:6px 0 12px}
.td-wl>li{flex-wrap:wrap;gap:8px 12px;padding:10px 0}
.td-wl .grow{min-width:160px}
.td-seg{flex-wrap:nowrap}
.td-seg>button{padding:0 12px}
.td-night{position:relative;overflow:hidden;text-align:center;padding:40px 16px 24px;border-radius:var(--r3);background:linear-gradient(#0a1432,#27386f);color:#fff;isolation:isolate}
.td-night h3{color:#fff;font-size:26px}
.td-night p{color:#fff;margin:8px 0}
.td-night button{margin-top:12px}
.td-star{position:absolute;width:4px;height:4px;border-radius:50%;background:#fff;opacity:.7;z-index:-1;animation:tdtw 3s ease-in-out infinite}
@media(min-width:760px){
  .td-hero{min-height:216px}.td-hero .td-txt{padding:28px 30px 52px}
  .td-tile{padding:16px;min-height:128px}.td-tile .td-v{font-size:19px}.td-tile .td-k,.td-tile .td-s{font-size:13px}
  .td-next{min-height:72px;padding:12px 20px 12px 14px}
}
@media(min-width:760px){.td-pills{flex:0 1 auto}.td-morew{margin-left:0}}
@media(min-width:980px){.td-pair{grid-template-columns:repeat(auto-fit,minmax(360px,1fr));align-items:start}}
@media(max-width:359px){.td-tile{padding:10px 8px}.td-tile .td-v{font-size:14px}.td-next .nc{font-size:17px}}
@media(prefers-reduced-motion:reduce){.td-star{animation:none}.td-tile{transition:none}}
`;

  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, a, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); for (const c of kids) if (c) e.append(c); return e; };
  const chipIc = (name, tone) => h('span', {class: 'chip-ic', style: tone ? '--ct:var(--' + tone + '-t);--cx:var(--' + tone + '-x)' : ''}, PA.icon(name, 18));
  const PHASES = {
    dawn:  {top: '#ffc9a8', bot: '#fff0e0', ink: '#2b1a14', hills: ['#f7b79c', '#ee9d8f', '#d98285']},
    day:   {top: '#4f9bf0', bot: '#d3ecff', ink: '#0d1b2e', hills: ['#9bdcab', '#69c58f', '#43aa75']},
    dusk:  {top: '#3b2460', mid: '#93407a', bot: '#ff9677', ink: '#ffffff', hills: ['#8d3f69', '#6a2f60', '#4a2350']},
    night: {top: '#0a1432', bot: '#27386f', ink: '#ffffff', hills: ['#2a3866', '#1c2650', '#121a3a']},
  };
  const phaseOf = hr => hr >= 21 || hr < 5 ? 'night' : hr < 11 ? 'dawn' : hr < 17 ? 'day' : 'dusk';
  const rnd = (a, b) => a + Math.random() * (b - a);
  const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let fx = null, fxNodes = null, layers = [], heroLive = false, parRaf = 0;
  function fxStop() { if (fx) { clearTimeout(fx.t); fx.anims.forEach(a => { try { a.cancel(); } catch (e) { /* gone */ } }); } fx = null; }
  function fxSync() {
    const on = heroLive && !document.hidden;
    if (heroEl) heroEl.classList.toggle('td-paused', !on);
    if (fx) fx.anims.forEach(a => { try { if (on) a.play(); else a.pause(); } catch (e) { /* gone */ } });
  }
  function fxAnimate(el, frames, opts) {
    if (!fx || !el.animate) return null;
    try {
      const a = el.animate(frames, opts); fx.anims.add(a);
      a.onfinish = a.oncancel = () => fx && fx.anims.delete(a);
      if (!(heroLive && !document.hidden)) a.pause();
      return a;
    } catch (e) { return null; }
  }
  function fxEvery(min, max, first, fn) {
    const me = fx, go = d => { me.t = setTimeout(() => { if (fx !== me) return; if (heroLive && !document.hidden && !reduced()) fn(); go(rnd(min, max)); }, d); };
    go(first);
  }
  function shootingStar() {
    const g = fxNodes.star, x = rnd(300, 620), y = rnd(14, 64);
    fxAnimate(g, [{transform: `translate(${x}px,${y}px)`, opacity: 0}, {opacity: 1, offset: .15}, {opacity: 1, offset: .55}, {transform: `translate(${x - 190}px,${y + 95}px)`, opacity: 0}], {duration: 1000, easing: 'ease-in'});
  }
  function birdFlight() {
    const g = fxNodes.birds, y = rnd(38, 96), rise = rnd(-24, 16), dur = rnd(24000, 34000);
    fxAnimate(g, [{transform: `translate(-40px,${y}px)`}, {transform: `translate(840px,${y + rise}px)`}], {duration: dur, easing: 'linear'});
    for (const p of g.querySelectorAll('path')) fxAnimate(p, [{d: 'path("M-8 -1 Q-4 -7 0 0 Q4 -7 8 -1")'}, {d: 'path("M-8 3 Q-4 -2 0 0 Q4 -2 8 3")'}], {duration: rnd(420, 600), iterations: Math.ceil(dur / 500), direction: 'alternate', easing: 'ease-in-out', delay: rnd(0, 300)});
  }
  function startFx(phase) {
    fxStop();
    if (reduced()) return;
    fx = {t: 0, anims: new Set()};
    if (phase === 'night') fxEvery(12000, 20000, rnd(3000, 7000), shootingStar);
    if (phase === 'day') fxEvery(16000, 34000, rnd(2500, 5000), birdFlight);
    fxSync();
  }
  function applyParallax() {
    parRaf = 0;
    if (!heroEl || !heroLive || reduced()) return;
    const off = Math.max(0, Math.min(120, -heroEl.getBoundingClientRect().top));
    for (const [g, k] of layers) g.style.transform = 'translateY(' + (off * k).toFixed(1) + 'px)';
  }
  function onScroll() { if (heroLive && !parRaf && !reduced()) parRaf = requestAnimationFrame(applyParallax); }
  function buildSky(phase, hr, min) {
    const P = PHASES[phase], night = phase === 'night', hf = hr + min / 60;
    layers = []; fxNodes = {};
    // sun: rises through the morning, peaks around 13:00, sets about 20:00
    const sp = Math.max(0, Math.min(1, (hf - 6) / 14));
    const t = night ? ((hr + 3) % 24) / 8 : 0;
    const x = night ? 480 + Math.max(0, Math.min(1, t)) * 110 : 450 + sp * 100;
    const y = night ? 104 : 186 - Math.sin(Math.PI * sp) * 100;
    const stops = [['0', P.top], ...(P.mid ? [['.55', P.mid]] : []), ['1', P.bot]];
    const grad = sv('linearGradient', {id: 'tdsky', x1: 0, y1: 0, x2: 0, y2: 1}, ...stops.map(([o, c]) => sv('stop', {offset: o, 'stop-color': c})));
    const gl = night ? '#dfe8ff' : phase === 'dusk' ? '#ffd0a0' : '#fff3c4';
    const glow = sv('radialGradient', {id: 'tdglow'}, sv('stop', {offset: 0, 'stop-color': gl, 'stop-opacity': .95}), sv('stop', {offset: 1, 'stop-color': gl, 'stop-opacity': 0}));
    const mistG = sv('linearGradient', {id: 'tdmist', x1: 0, y1: 0, x2: 0, y2: 1}, sv('stop', {offset: 0, 'stop-color': '#fff', 'stop-opacity': 0}), sv('stop', {offset: .5, 'stop-color': '#fff', 'stop-opacity': .55}), sv('stop', {offset: 1, 'stop-color': '#fff', 'stop-opacity': 0}));
    const rayG = sv('radialGradient', {id: 'tdray', gradientUnits: 'userSpaceOnUse', cx: 0, cy: 0, r: 150}, sv('stop', {offset: 0, 'stop-color': '#ffd9a8', 'stop-opacity': .32}), sv('stop', {offset: 1, 'stop-color': '#ffd9a8', 'stop-opacity': 0}));
    const tailG = sv('linearGradient', {id: 'tdtail', gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 64, y2: -32}, sv('stop', {offset: 0, 'stop-color': '#fff', 'stop-opacity': 1}), sv('stop', {offset: 1, 'stop-color': '#fff', 'stop-opacity': 0}));
    const svg = sv('svg', {class: 'td-sky', viewBox: '0 0 800 240', preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true', focusable: 'false'},
      sv('defs', {}, grad, glow, mistG, rayG, tailG), sv('rect', {width: 800, height: 240, fill: 'url(#tdsky)'}));
    const layer = (k, ...kids) => { const g = sv('g', {class: 'td-p'}, ...kids); layers.push([g, k]); svg.append(g); return g; };
    if (night) {
      const sts = [[420, 40, 1.6], [520, 70, 1.2], [610, 36, 1.8], [700, 78, 1.3], [340, 66, 1.2], [760, 30, 1.4], [460, 118, 1.1], [680, 130, 1.5], [250, 28, 1.3], [300, 100, 1.1], [390, 92, 1.4], [570, 108, 1.2], [640, 70, 1, ], [740, 112, 1.3], [200, 70, 1.2], [160, 40, 1.5], [50, 60, 1.2], [90, 110, 1], [230, 50, 1.3], [275, 124, 1.1], [360, 30, 1.5], [410, 76, 1], [480, 26, 1.2], [545, 52, 1.4], [585, 94, 1.1], [330, 134, 1.2], [450, 140, 1]];
      layer(.04, ...sts.map(([sx, sy, r], i) => sv('circle', {class: 'td-tw', cx: sx, cy: sy, r, fill: '#fff', opacity: .8, style: 'animation-duration:' + (2 + (i * 0.73) % 3.6).toFixed(2) + 's;animation-delay:-' + ((i * 1.37) % 5).toFixed(2) + 's'})));
      fxNodes.star = sv('line', {x1: 0, y1: 0, x2: 64, y2: -32, stroke: 'url(#tdtail)', 'stroke-width': 1.8, 'stroke-linecap': 'round', opacity: 0});
      svg.append(fxNodes.star);
    }
    if (phase === 'day' || phase === 'dawn') {
      const al = phase === 'day' ? .85 : .6;
      const CL = [[60, 44, 30, 210, .55], [330, 82, 34, 190, .55], [520, 30, 36, 170, .6], [240, 70, 54, 140, .85], [690, 58, 42, 120, .85], [450, 96, 64, 100, 1]];
      const clouds = CL.map(([cx, cy, w, dur, o]) => {
        const g = sv('g', {class: 'td-cl', fill: '#fff', opacity: al * o, transform: 'translate(' + cx + ' ' + cy + ')', style: '--y:' + cy + 'px;animation-duration:' + dur + 's;animation-delay:-' + (((cx + 220) / 1240) * dur).toFixed(1) + 's'},
          sv('ellipse', {cx: 0, cy: 0, rx: w, ry: w / 4}), sv('ellipse', {cx: w * .4, cy: -w / 6, rx: w * .5, ry: w / 4}), sv('ellipse', {cx: -w * .45, cy: -w / 8, rx: w * .4, ry: w / 5}));
        return g;
      });
      layer(.05, ...clouds.slice(0, 3)); layer(.09, ...clouds.slice(3));
    }
    // sun / moon with breathing glow (and slowly turning warm rays at dusk)
    const orb = [];
    orb.push(sv('circle', {class: 'td-glow', cx: x, cy: y, r: 62, fill: 'url(#tdglow)'}));
    if (phase === 'dusk') {
      const rays = sv('g', {class: 'td-rays'});
      for (let i = 0; i < 9; i++) rays.append(sv('polygon', {class: 'td-ray', points: '0,0 -11,-150 11,-150', fill: 'url(#tdray)', transform: 'rotate(' + i * 40 + ')', style: 'animation-delay:-' + (i * .8).toFixed(1) + 's'}));
      orb.push(sv('g', {transform: 'translate(' + x + ' ' + y + ')'}, rays));
    }
    if (night) orb.push(sv('circle', {cx: x, cy: y, r: 20, fill: '#f3f0e2'}), sv('circle', {cx: x + 9, cy: y - 5, r: 17, fill: P.top, opacity: .9}));
    else orb.push(sv('circle', {cx: x, cy: y, r: 22, fill: phase === 'dusk' ? '#ffd9a8' : '#fff1b8'}));
    layer(.06, ...orb);
    if (phase === 'day') {
      fxNodes.birds = sv('g', {fill: 'none', stroke: '#27425f', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: .75, transform: 'translate(-60 70)'});
      for (const [bx, by, sc] of [[0, 0, 1], [20, 9, .8], [-18, 12, .7]]) fxNodes.birds.append(sv('g', {transform: 'translate(' + bx + ' ' + by + ') scale(' + sc + ')'}, sv('path', {d: 'M-8 -1 Q-4 -7 0 0 Q4 -7 8 -1'})));
      svg.append(fxNodes.birds);
    }
    const H = ['M0 178 C110 140 230 146 340 176 S600 206 800 160 L800 260 L0 260Z', 'M0 200 C140 168 250 176 380 202 S640 214 800 188 L800 260 L0 260Z', 'M0 222 C120 206 260 214 400 224 S680 230 800 214 L800 260 L0 260Z'];
    if (phase === 'dawn') layer(.1, sv('g', {class: 'td-mist', opacity: .5}, sv('rect', {x: -100, y: 140, width: 1000, height: 52, fill: 'url(#tdmist)'})), sv('g', {class: 'td-mist', opacity: .35, style: 'animation-direction:alternate-reverse;animation-duration:55s'}, sv('rect', {x: -100, y: 170, width: 1000, height: 40, fill: 'url(#tdmist)'})));
    layer(.12, sv('path', {d: H[0], fill: P.hills[0]}), phase === 'dusk' ? sv('path', {class: 'td-shim', d: H[0], fill: '#ff9a6a'}) : null);
    layer(.2, sv('path', {d: H[1], fill: P.hills[1]}), phase === 'dusk' ? sv('path', {class: 'td-shim', d: H[1], fill: '#ff8a5c', style: 'animation-delay:-3s;animation-duration:8s'}) : null);
    layer(.3, sv('path', {d: H[2], fill: P.hills[2]}));
    return svg;
  }
  function renderSky(hr, min) {
    const phase = phaseOf(hr), key = phase + (phase === 'night' ? '' : hr + (min >= 30 ? 'b' : 'a'));
    if (key === skyKey && skyEl.firstChild) return;
    skyKey = key;
    fxStop();
    skyEl.replaceChildren(buildSky(phase, hr, min));
    heroEl.style.setProperty('--td-ink', PHASES[phase].ink);
    startFx(phase);
    applyParallax();
  }
  const renderSkyNow = () => { const d = new Date(); renderSky(d.getHours(), d.getMinutes()); };
  // done today: completed tasks, plus repeating tasks whose latest completion (lastDone) is today, as in Tasks
  const doneToday = () => { const td = D.today(), t0 = D.parseYmd(td).getTime(); return PA.store.all('tasks').filter(t => t && ((t.done && t.doneAt >= t0) || (!t.done && t.repeat && (t.lastDone === td || (+t.lastDone > 0 && D.ymd(new Date(+t.lastDone)) === td))))).length; };
  const dueOpen = () => { const today = D.today(); return openTasks().filter(t => t.due && t.due <= today); };

  /* ---------- tiles: tasks ring, calendar, safe to spend ---------- */
  function tilt(b) {
    const set = (rx, ry, sc) => { b.style.setProperty('--rx', rx + 'deg'); b.style.setProperty('--ry', ry + 'deg'); if (sc) b.style.setProperty('--s', sc); else b.style.removeProperty('--s'); };
    const move = e => { if (reduced()) return; const r = b.getBoundingClientRect(); set((-(((e.clientY - r.top) / r.height) - .5) * 8).toFixed(1), ((((e.clientX - r.left) / r.width) - .5) * 8).toFixed(1), e.type === 'pointerdown' ? .97 : 1.02); };
    b.addEventListener('pointermove', move); b.addEventListener('pointerdown', move);
    for (const ev of ['pointerleave', 'pointerup', 'pointercancel']) b.addEventListener(ev, () => set(0, 0, 0));
    return b;
  }
  function tile(tone, icon, k, v, sub, lead, tab, tabLabel, extra = '') {
    return tilt(h('button', {type: 'button', class: 'td-tile' + extra, attrs: {'aria-label': k + ': ' + v + (sub ? ', ' + sub : '') + '. Open ' + tabLabel}, onclick: () => PA.go(tab),
      style: '--c:var(--' + tone + ');--ct:var(--' + tone + '-t);--cx:var(--' + tone + '-x);--con:var(--' + tone + '-on)'},
      lead || h('span', {class: 'ic'}, PA.icon(icon, 20)), h('span', {class: 'td-k', text: k}), h('span', {class: 'td-v', text: v}), sub ? h('span', {class: 'td-s', text: sub}) : null));
  }
  function renderTiles() {
    const due = dueOpen().length, done = doneToday(), total = done + due, now = Date.now();
    const ring = PA.ring(total ? done / total : 1, {size: 44, label: total ? done + '/' + total : '0'});
    if (!ringShown) {
      const f = ring.querySelector('.ring-fill'), target = f.getAttribute('stroke-dashoffset');
      f.setAttribute('stroke-dashoffset', f.getAttribute('stroke-dasharray'));
      requestAnimationFrame(() => requestAnimationFrame(() => f.setAttribute('stroke-dashoffset', target)));
      ringShown = true;
    }
    const all = todaysEvents(), timed = all.filter(e => !e.allDay && e.end instanceof Date), left = timed.filter(e => +e.end > now);
    const lastEnd = left.reduce((m, e) => Math.max(m, +e.end), 0);
    const cal = !Array.isArray(events) ? tile('rose', 'calendar', 'Calendar', 'Not loaded yet', 'Tap to load', null, 'calendar', 'Calendar')
      : left.length ? tile('rose', 'calendar', 'Calendar', plural(left.length, 'event') + ' left', 'Free after ' + PA.fmtTime(new Date(lastEnd)), null, 'calendar', 'Calendar')
      : tile('rose', 'calendar', 'Calendar', all.length ? 'All done' : 'Nothing today', 'Nothing else today', null, 'calendar', 'Calendar');
    const s = safeToday(), over = s && s.amount < 0;   // whole dollars, rounded down so the tile never overstates
    const money = s ? tile('green', 'wallet', 'Safe to spend', PA.money.fmt(over ? 0 : Math.floor(s.amount), {short: true}) + ' today',
      over ? 'Over by ' + PA.money.fmt(Math.ceil(-s.amount * s.daysLeft), {short: true}) : plural(s.daysLeft, 'day') + ' left', null, 'money', 'Money', over ? ' over' : '') : null;
    const kids = [tile('blue', 'check-circle', 'Tasks', total ? (due ? due + ' left' : 'All done') : 'Nothing due', total ? done + ' done today' : 'Enjoy the space', ring, 'tasks', 'Tasks'), cal, money].filter(Boolean);
    tilesEl.style.gridTemplateColumns = 'repeat(' + kids.length + ',minmax(0,1fr))';
    tilesEl.replaceChildren(...kids);
  }

  /* ---------- hero ---------- */
  function renderHead() {
    const d = new Date(), hr = d.getHours();
    lastDay = D.today(); lastHour = hr;
    renderSky(hr, d.getMinutes());
    const cfg = PA.store.pref('settings'), style = ['minimal', 'motivating'].includes(cfg.greeting) ? cfg.greeting : 'friendly';
    const who = str(cfg.name, 40) || str(profile().name, 40), nm = who ? ', ' + who : '';
    const nDue = dueOpen().length, nDone = doneToday();
    greetEl.textContent = style === 'minimal' ? (hr < 5 ? 'Late' : hr < 12 ? 'Morning' : hr < 18 ? 'Afternoon' : 'Evening') + nm + '.'
      : style === 'motivating' ? (nDue ? (nDone ? nDone + ' done, ' + nDue + ' to go' : plural(nDue, 'thing') + ' today. You\u2019ve got this') : nDone ? 'All clear, ' + nDone + ' done. Proud of you' : 'A clear day. Make it count') + (who ? ', ' + who : '') + '.'
      : (hr < 5 ? 'Still up' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + nm + '.';
    dateEl.textContent = d.toLocaleDateString(undefined, {weekday: 'long', month: 'long', day: 'numeric'});
    const parts = [nDue ? plural(nDue, 'task') : 'No tasks due'];
    if (Array.isArray(events)) parts.push(plural(todaysEvents().length, 'event'));
    statusEl.textContent = hr >= 17 && !nDue && nDone ? 'All clear. Enjoy the evening.' : parts.join(' \u00b7 ');
    noteEl.hidden = PA.store.mode !== 'local';
  }

  /* ---------- cards from other modules (Tasks, Calendar, Inbox and Money are already covered by the tiles) ---------- */
  function renderCards() {
    const els = [];
    for (const m of PA.modules().filter(m => m.todayCard && !['today', 'tasks', 'calendar', 'inbox', 'money'].includes(m.id))) {
      const c = cards[m.id] ||= h('div', {class: 'card'});
      try { m.todayCard(c); }
      catch (e) { console.error(m.id, e); c.replaceChildren(h('h3', {text: m.label}), h('p', {class: 'err', text: 'This card could not load. Reload the page to try again.'})); }
      els.push(c);
    }
    gridEl.replaceChildren(...els);
    gridEl.hidden = !els.length;
  }

  // Re-render keeps keyboard focus and the caret (r6 bug 5): rebuilt buttons are matched by their accessible name.
  const focusKey = e => e.tagName + '|' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 80);
  function keepFocus(fn) {
    const a = document.activeElement, inView = !!(a && a !== document.body && viewEl && viewEl.contains(a));
    const key = inView ? focusKey(a) : '', sel = inView && typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null;
    fn();
    if (!inView || document.activeElement === a) return;
    const target = a.isConnected && viewEl.contains(a) ? a : [...viewEl.querySelectorAll(a.tagName)].find(e => focusKey(e) === key && e.offsetParent !== null);
    if (!target) return;
    target.focus({preventScroll: true});
    if (sel && target === a) try { a.setSelectionRange(sel[0], sel[1]); } catch {}
  }
  function renderAll() {
    renderHead(); renderNext(); renderTiles(); renderBrief(); renderDue(); renderActs(); renderPlan(); renderHighlight(); renderReview(); renderCards(); fillForm(false);
  }
  function refresh() { clearTimeout(refreshT); refreshT = setTimeout(() => rerender(), 30); }

  /* ---------- plan my day ---------- */
  // Claude's output is untrusted: keep strings only, cap lengths and counts, drop blocks without a valid time.
  function cleanPlan(r) {
    if (!r || typeof r !== 'object') return null;
    const top3 = (Array.isArray(r.top3) ? r.top3 : []).map(x => str(x, 200)).filter(Boolean).slice(0, 3);
    const blocks = (Array.isArray(r.blocks) ? r.blocks : []).map(b => ({time: str(b?.time, 5), title: str(b?.title, 200), why: str(b?.why, 300)}))
      .filter(b => HHMM.test(b.time) && b.title).sort((a, b) => a.time.localeCompare(b.time)).slice(0, 16);
    const summary = str(r.summary, 600);
    return summary || top3.length || blocks.length ? {summary, top3, blocks} : null;
  }
  function savedPlan() {
    const p = PA.store.pref(PREF);
    return p.plan && p.planDate === D.today() ? cleanPlan(p.plan) : null;
  }
  function renderPlan(msg) {
    const p = savedPlan(), kids = [];
    planBtn.hidden = !aiOk || !!p || planning;
    if (planning) kids.push(h('div', {class: 'card td-card'}, h('p', {}, h('span', {class: 'spin'}), ' Planning your day\u2026'), h('div', {class: 'skeleton', style: 'height:14px;margin:8px 0'}), h('div', {class: 'skeleton', style: 'height:14px;width:70%;margin-bottom:12px'})));
    if (msg) kids.push(h('p', {class: 'err', text: msg}));
    if (p) {
      const nowHm = D.hm(new Date()), tone = b => /lunch|dinner|breakfast|meal|eat|coffee/i.test(b.title) ? 'sun' : /break|walk|rest|stretch|gym|exercise|run\b/i.test(b.title) ? 'green'
        : /meeting|call|standup|sync|review|interview/i.test(b.title) ? 'rose' : /wind|sleep|bed|reflect|read/i.test(b.title) ? 'indigo' : 'blue';
      const rows = []; let marked = false;
      const nowRow = () => h('li', {class: 'now'}, h('div', {class: 'tm', text: nowHm}), h('div', {class: 'rail'}, h('span', {class: 'dt'})), h('div', {class: 'bd'}, h('div', {class: 't', text: 'Now'})));
      p.blocks.forEach(b => {
        if (!marked && b.time > nowHm) { rows.push(nowRow()); marked = true; }
        rows.push(h('li', {}, h('div', {class: 'tm', text: b.time}), h('div', {class: 'rail'}, h('span', {class: 'dt', style: '--dc:var(--' + tone(b) + ')'})),
          h('div', {class: 'bd'}, h('div', {class: 't', text: b.title}), b.why ? h('div', {class: 'small muted', text: b.why}) : null)));
      });
      if (!marked && p.blocks.length && nowHm < '23:59') rows.push(nowRow());
      kids.push(h('div', {class: 'card td-card'},
        h('h3', {}, chipIc('list-checks', 'sun'), 'Your plan'),
        p.summary ? h('p', {text: p.summary}) : null,
        p.top3.length ? h('div', {}, h('strong', {text: 'Top 3'}), h('ol', {class: 'td-top3'}, p.top3.map((x, i) => h('li', {}, h('span', {class: 'n', text: i + 1, attrs: {'aria-hidden': 'true'}}), h('span', {text: x}))))) : null,
        rows.length ? h('ul', {class: 'td-tl'}, rows) : null,
        h('div', {class: 'row', style: 'margin:6px 0 12px'},
          p.top3.length ? h('button', {type: 'button', text: 'Add top 3 as tasks', onclick: addTop3}) : null,
          h('button', {type: 'button', text: 'Redo plan', disabled: planning, onclick: planMyDay}),
          h('button', {type: 'button', class: 'ghost', text: 'Clear plan', onclick: () => { setToday({plan: null, planDate: ''}); renderPlan(); }}))));
    }
    planBox.replaceChildren(...kids);
  }
  function addTop3() {
    const p = savedPlan(); if (!p) return;
    const have = new Set(openTasks().map(t => String(t.title || '').trim().toLowerCase()));
    let n = 0;
    for (const title of p.top3) {
      const k = title.toLowerCase();
      if (have.has(k)) continue;
      have.add(k); n++;
      PA.store.put('tasks', PA.newTask({title, due: D.today()}));
    }
    if (n) PA.emit('tasks:changed');
    PA.toast(n ? 'Added ' + plural(n, 'task') + '.' : 'Those are already on your list.');
  }
  async function planMyDay() {
    if (planning) return;
    planning = true; renderPlan();
    try {
      await loadEvents();
      const today = D.today(), now = new Date(), pr = profile();
      // due today or overdue, high priority, and undated open tasks (due later is left out)
      const tasks = openTasks().filter(t => !t.due || t.due <= today || t.priority === 'high')
        .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).slice(0, 40)
        .map(t => ({title: str(t.title, 120), due: t.due || '', time: t.time || '', priority: t.priority || 'normal', overdue: !!t.due && t.due < today, noDate: !t.due}));
      const bed = HHMM.test(pr.bed || '') ? pr.bed : '22:00';
      const data = {
        now: D.hm(now), date: today, weekday: now.toLocaleDateString(undefined, {weekday: 'long'}), bedtime: bed,
        profile: {name: str(pr.name, 40), wakeTime: str(pr.wake, 10), workOrSchoolHours: str(pr.hours, 80), goals: str(pr.goals, 600)},
        openTasks: tasks, calendarEventsToday: todaysEvents().slice(0, 30).map(evBrief), calendarLoaded: Array.isArray(events),
      };
      const prompt = 'You are a practical personal planner. Plan the rest of the person\'s day from now (' + data.now + ') until bedtime (' + bed + '), local time. ' +
        'Fit the open tasks around the calendar events and never overlap an event. Do the overdue and high priority work first, respect their work or school hours and goals, ' +
        'and include short breaks and a meal. Schedule nothing before now. ' + PA.ai.DATA_NOTE + '\n\n' +
        'DATA:\n' + JSON.stringify(data) + '\n\n' +
        'Reply with EXACTLY this JSON and nothing else: {"summary":string (two sentences),"top3":[string,string,string],"blocks":[{"time":"HH:MM" (24-hour),"title":string,"why":string (short)}]}. ' +
        'Order blocks by time. Use at most 16 blocks.';
      const plan = cleanPlan(await PA.ai.json(prompt));
      if (!plan) throw {code: 'bad'};
      setToday({plan, planDate: today});
      planning = false; renderPlan();
    } catch (e) {
      planning = false; renderPlan(PA.ai.errText(e));
    }
  }

  /* ---------- routines: morning brief, evening shutdown, weekly review ---------- */
  const aiBox = text => h('div', {class: 'ai', text, attrs: {'aria-live': 'polite'}});
  const errBox = msg => msg ? h('p', {class: 'err', text: msg}) : null;
  const lines = (t, n) => String(t || '').split('\n').map(x => PA.text.clean(x.replace(/^[\s\-*\u2022\d.)]+/, ''), 300)).filter(Boolean).slice(0, n).join('\n');
  const isEvening = () => new Date().getHours() >= 17;
  const shutDoneToday = () => { const s = PA.store.pref(PREF).shutdown; return !!(s && s.date === D.today()); };

  // Pills show what fits the moment; everything else waits in the More menu, so each routine has one button.
  const ROUTINES = [
    {key: 'shutdown', label: 'Evening shutdown', icon: 'moon', run: () => openShutdown(), pill: () => isEvening() && !shutDoneToday(), primary: () => true},
    {key: 'review', label: 'Weekly review', icon: 'list-checks', run: () => openReview(), pill: () => new Date().getDay() === 0, primary: () => false},
    {key: 'about', label: 'About you', icon: 'user', run: () => openAbout(), pill: () => false, primary: () => false},
  ];
  const routinePills = {}, routineItems = {};
  function renderActs() {
    welcomeBtn.hidden = !(PA.settings?.needsWelcome?.() && typeof PA.settings.welcome === 'function');
    briefBtn.hidden = !aiOk || !!briefBox.firstChild || briefBusy;
    planBtn.classList.toggle('primary', !isEvening());
    let inMenu = 0;
    for (const r of ROUTINES) {
      const pill = r.pill();
      routinePills[r.key].hidden = !pill;
      routinePills[r.key].className = 'td-pill' + (pill && r.primary() ? ' primary' : '');
      routineItems[r.key].hidden = pill;
      if (!pill) inMenu++;
    }
    moreBtn.parentElement.hidden = !inMenu;
  }
  function openMenu() {
    const r = moreBtn.getBoundingClientRect();   // open upward when there is no room below (tab bar and the + button)
    menuEl.classList.toggle('up', r.bottom + 220 > innerHeight - 96 && r.top > 240);
    menuEl.hidden = false; moreBtn.setAttribute('aria-expanded', 'true'); (menuEl.querySelector('button:not([hidden])') || moreBtn).focus(); }
  function closeMenu(back) { if (menuEl.hidden) return; menuEl.hidden = true; moreBtn.setAttribute('aria-expanded', 'false'); if (back) moreBtn.focus(); }
  function openAbout() { form.root.open = true; form.root.scrollIntoView({block: 'start', behavior: reduced() ? 'auto' : 'smooth'}); form.name.focus({preventScroll: true}); }

  /* morning brief */
  function savedBrief() {
    const b = PA.store.pref(PREF).brief;
    return b && b.date === D.today() && typeof b.text === 'string' && b.text ? lines(b.text, 4) : '';
  }
  function renderBrief(msg, live) {
    const text = live != null ? live : savedBrief();
    if (!briefBusy && !text && !msg) briefBox.replaceChildren();
    else briefBox.replaceChildren(h('section', {class: 'card td-card td-brief', attrs: {'aria-label': 'Morning brief'}, style: '--c:var(--sun);--ct:var(--sun-t);--cx:var(--sun-x);--con:var(--sun-on)'},
      h('div', {class: 'td-ch'}, h('h3', {}, chipIc('sunrise', 'sun'), 'Morning brief'),
        h('span', {class: 'td-chb'},
          h('button', {type: 'button', class: 'icon', disabled: briefBusy, attrs: {'aria-label': 'Redo brief'}, title: 'Redo brief', onclick: () => morningBrief(true)}, PA.icon('refresh', 18)),
          text && !briefBusy ? h('button', {type: 'button', class: 'icon', attrs: {'aria-label': 'Hide brief'}, title: 'Hide brief', onclick: () => { setToday({brief: null}); briefBox.replaceChildren(); renderActs(); }}, PA.icon('x', 18)) : null)),
      briefBusy && !text ? h('div', {}, h('p', {class: 'small muted'}, h('span', {class: 'spin'}), ' Writing your brief\u2026'),
        h('div', {class: 'skeleton', style: 'height:14px;margin:8px 0'}), h('div', {class: 'skeleton', style: 'height:14px;width:80%;margin:8px 0'}), h('div', {class: 'skeleton', style: 'height:14px;width:60%;margin:8px 0 12px'})) : null,
      text ? aiBox(text) : null, errBox(msg)));
    if (briefBtn) briefBtn.hidden = !aiOk || !!briefBox.firstChild || briefBusy;
  }
  // Once a day, the first time Today is on screen with Claude available, write the brief without a click.
  // It waits for the cloud prefs first (r6 bug 1), so a brief already written on another device is reused, and
  // briefAuto (the day it was tried) stops Hide, an error or a second device from setting off another call.
  async function autoBrief() {
    if (!aiOk || briefBusy || !PA.isActive('today') || document.hidden) return;
    if (!prefsReady) { await prefsP; return autoBrief(); }
    const today = D.today();
    if (PA.store.pref(PREF).briefAuto === today || savedBrief()) return;
    setToday({briefAuto: today});
    morningBrief(false);
  }
  async function morningBrief(redo) {
    if (briefBusy) return;
    if (!redo && savedBrief()) return renderBrief();
    briefBusy = true; renderBrief(); renderActs();
    try {
      await loadEvents();
      const today = D.today(), now = new Date(), all = moneyAll();
      const data = {
        now: D.hm(now), date: today, weekday: now.toLocaleDateString(undefined, {weekday: 'long'}),
        eventsToday: todaysEvents().slice(0, 30).map(evBrief), calendarLoaded: Array.isArray(events),
        tasksDueOrOverdue: openTasks().filter(t => t.due && t.due <= today).slice(0, 30).map(t => ({title: str(t.title, 120), due: t.due, overdue: t.due < today})),
        openTasksWithoutDate: openTasks().filter(t => !t.due).length,
        billsDueWithin7Days: PA.bills.dueSoon(billsOf(all), all, 7, today, {overdue: true}).filter(x => !x.paid).slice(0, 10)
          .map(x => ({name: str(x.bill.name, 60), amount: amtC(x.bill.amount) / 100, due: x.date, overdue: x.date < today})),
        inbox: inbox && typeof inbox.unread === 'number' ? {unread: inbox.unread, important: +inbox.important || 0} : null,
      };
      const prompt = 'Write a morning brief for the person in EXACTLY 4 short lines of plain text (no markdown, no bullets, no numbering): ' +
        'line 1 the shape of the day (events), line 2 what is due or overdue, line 3 bills or mail worth a look, line 4 one clear first move. Be specific and calm. ' +
        PA.ai.DATA_NOTE + '\n\nDATA:\n' + JSON.stringify(data);
      const out = lines(await PA.ai.ask(prompt, {tier: 'quick', onText: t => { renderBrief('', lines(t, 4)); }}), 4);
      if (!out) throw {code: 'bad'};
      setToday({brief: {date: today, text: out}});
      briefBusy = false; renderBrief(); renderActs();
    } catch (e) { briefBusy = false; renderBrief(PA.ai.errText(e)); renderActs(); }
  }

  /* evening shutdown: one sheet. Each open task gets Done, Tomorrow (the default) or Someday; nothing changes until Finish. */
  function shutRows() { const today = D.today(); return openTasks().filter(t => t.due && t.due <= today); }
  function openShutdown() {
    closeMenu();
    const rows = shutRows(), done = doneToday(), today = D.today(), tomorrow = D.addDays(today, 1);
    const pick = new Map(rows.map(t => [t.id, 'tomorrow']));
    const s = PA.store.pref(PREF).shutdown;
    const note = h('input', {type: 'text', maxLength: 300, style: 'width:100%', placeholder: 'One line, optional', value: s && s.date === today ? str(s.note, 300) : ''});
    const segFor = t => {
      const opts = [...(t.repeat ? [] : [['done', 'Done', 'Done: ']]), ['tomorrow', 'Tomorrow', 'Move to tomorrow: '], ['someday', 'Someday', 'Someday: ']];
      const btns = opts.map(([k, label, aria]) => h('button', {type: 'button', text: label, attrs: {'aria-label': aria + str(t.title, 80), 'aria-pressed': String(pick.get(t.id) === k)},
        onclick: () => { pick.set(t.id, k); for (const b of btns) b.setAttribute('aria-pressed', String(b === btns[opts.findIndex(o => o[0] === k)])); }}));
      return h('div', {class: 'seg td-seg', attrs: {role: 'group', 'aria-label': 'What to do with ' + str(t.title, 80)}}, ...btns);
    };
    const m = PA.modal(h('h3', {text: 'Evening shutdown'}),
      h('p', {class: 'muted', text: done ? plural(done, 'task') + ' completed today. Nicely done.' : 'No tasks completed yet today.'}),
      rows.length ? h('div', {}, h('h4', {text: 'Still open today', style: 'margin:4px 0'}),
        h('p', {class: 'small muted', text: 'Tasks move to tomorrow unless you choose otherwise.'}),
        h('ul', {class: 'list td-wl'}, rows.map(t => h('li', {},
          h('div', {class: 'grow'}, h('div', {text: str(t.title, 120), style: 'font-weight:600;overflow-wrap:anywhere'}),
            t.due < today ? h('span', {class: 'tag red', text: 'Overdue'}) : null,
            t.repeat ? h('span', {class: 'small muted', text: ' Repeating task. Finish it in Tasks.'}) : null),
          segFor(t)))))
        : h('p', {class: 'muted', text: 'Nothing left open for today.'}),
      h('label', {style: 'display:block;margin-top:8px'}, 'Highlight of the day', h('div', {}, note)),
      h('div', {class: 'row', style: 'margin-top:14px'},
        h('button', {class: 'primary', type: 'button', text: 'Finish the day', onclick: () => {
          let moved = 0, finished = 0;
          for (const t of rows) {   // exactly one write per task, from the latest copy
            const cur = PA.store.get('tasks', t.id); if (!cur || cur.done) continue;
            const k = pick.get(t.id);
            if (k === 'done' && !cur.repeat) { PA.store.put('tasks', {...cur, done: true, doneAt: Date.now()}); finished++; }
            else if (k === 'someday') PA.store.put('tasks', {...cur, due: ''});
            else { PA.store.put('tasks', {...cur, due: tomorrow}); moved++; }
          }
          const text = PA.text.clean(note.value, 300);
          if (text) setPrefSafe('today.wins', cur => ({items: [...(Array.isArray(cur.items) ? cur.items : []), {date: today, text}].slice(-60)}));
          setToday({shutdown: {date: today, note: text}});
          if (rows.length) PA.emit('tasks:changed');
          goodnight(m, moved, done + finished > 0 && moved === 0, text);
        }}),
        h('button', {class: 'ghost', type: 'button', text: 'Not now', onclick: () => m.close()})));
  }
  function goodnight(m, moved, all, text) {
    const stars = Array.from({length: 14}, (_, i) => h('span', {class: 'td-star', style: `left:${(i * 37 + 8) % 92 + 2}%;top:${(i * 53 + 10) % 70 + 6}%;animation-delay:${(i % 7) * .4}s`}));
    const close = h('button', {class: 'primary', type: 'button', text: 'Close', onclick: () => m.close()});
    m.body.replaceChildren(h('div', {class: 'td-night', attrs: {role: 'status'}}, ...stars,
      h('h3', {text: 'Goodnight.'}),
      h('p', {text: moved ? plural(moved, 'task') + ' moved to tomorrow. Rest well.' : 'Day closed. Rest well.'}),
      text ? h('p', {class: 'small', text: 'Today\u2019s highlight: ' + text}) : null, close));
    close.focus();
    PA.sound?.('allDone');
    if (all) PA.fx?.confetti?.();
    refresh();
  }
  function renderHighlight() {
    const s = PA.store.pref(PREF).shutdown;
    highBox.replaceChildren(...(s && s.date === D.today() && s.note ? [h('div', {class: 'card td-card'}, h('h3', {}, chipIc('star', 'sun'), 'Highlight of the day'), h('p', {text: str(s.note, 300)}))] : []));
  }

  /* weekly review */
  const weekKey = () => { const d = D.parseYmd(D.today()); return D.addDays(D.today(), -((d.getDay() + 6) % 7)); }; // Monday of this week
  function reviewData(evs) {
    const today = D.today(), weekAgo = Date.now() - 7 * D.DAY_MS, end = D.addDays(today, 7), all = PA.store.all('tasks');
    const done = all.filter(t => t.done && t.doneAt >= weekAgo).sort((a, b) => b.doneAt - a.doneAt).map(t => str(t.title, 100));
    const slipped = all.filter(t => !t.done && t.due && t.due < today).sort((a, b) => a.due.localeCompare(b.due)).map(t => ({title: str(t.title, 100), due: t.due}));
    const upcoming = evs.filter(e => evDay(e) >= today && evDay(e) <= end).map(evBrief).sort((a, b) => (a.day + a.start).localeCompare(b.day + b.start));
    const ym = D.ym(today), budgets = PA.store.pref('money').budgets || {}, spent = {};
    let total = 0;
    for (const e of moneyAll()) if (e.kind === 'expense' && typeof e.date === 'string' && e.date.slice(0, 7) === ym) {
      const c = amtC(e.amount), k = str(e.category, 40) || 'Other'; spent[k] = (spent[k] || 0) + c; total += c;
    }
    const cats = [...new Set([...Object.keys(budgets), ...Object.keys(spent)])].map(k => ({category: k, spent: (spent[k] || 0) / 100, budget: Math.max(0, amtC(budgets[k])) / 100}))
      .sort((a, b) => b.spent - a.spent);
    return {done, slipped, upcoming: upcoming.slice(0, 40), money: {month: ym, spent: total / 100, budget: cats.reduce((s, c) => s + c.budget, 0), categories: cats.slice(0, 12)}};
  }
  async function openReview() {
    closeMenu();
    if (reviewBusy) return;
    reviewBusy = true; reflection = ''; reviewErr = ''; renderReview();
    reviewBox.scrollIntoView({block: 'nearest', behavior: reduced() ? 'auto' : 'smooth'});
    const evs = await loadEvents();
    review = reviewData(evs); reviewBusy = false;
    const r = PA.store.pref(PREF).review;
    reviewNote.value = r && r.week === weekKey() ? str(r.note, 600) : '';
    renderReview();
  }
  function renderReview() {
    if (reviewBusy) return reviewBox.replaceChildren(h('div', {class: 'card td-card'}, h('h3', {}, chipIc('list-checks', 'blue'), 'Weekly review'), h('p', {}, h('span', {class: 'spin'}), ' Gathering your week\u2026')));
    if (!review) return reviewBox.replaceChildren();
    const r = review, m = r.money, list = (items, empty, fn) => items.length ? h('ul', {class: 'list'}, items.slice(0, 12).map(fn)) : h('p', {class: 'muted small', text: empty});
    const stat = (n, l) => h('div', {}, h('strong', {class: 'sn', text: n}), h('span', {text: l}));
    reviewBox.replaceChildren(h('div', {class: 'card td-card'}, h('h3', {}, chipIc('list-checks', 'blue'), 'Weekly review'),
      h('div', {class: 'td-stats'}, stat(r.done.length, 'finished'), stat(r.slipped.length, 'slipped'), stat(r.upcoming.length, 'coming up')),
      h('h4', {text: 'Done in the last 7 days (' + r.done.length + ')', style: 'margin:12px 0 4px'}), list(r.done, 'Nothing completed yet.', x => h('li', {text: x})),
      h('h4', {text: 'Slipped (' + r.slipped.length + ')', style: 'margin:12px 0 4px'}),
      list(r.slipped, 'Nothing overdue.', x => h('li', {}, h('div', {class: 'grow', text: x.title}), h('span', {class: 'tag red', text: PA.fmtDate(x.due)}))),
      h('h4', {text: 'Next 7 days (' + plural(r.upcoming.length, 'event') + ')', style: 'margin:12px 0 4px'}),
      list(r.upcoming, Array.isArray(events) ? 'No events.' : 'Calendar not available.', x => h('li', {}, h('div', {class: 'grow', text: x.title}), h('span', {class: 'small muted', text: (x.day ? PA.fmtDate(x.day) : '') + (x.start ? ' ' + D.fmtHM(x.start) : '')}))),
      h('h4', {text: 'Money this month', style: 'margin:12px 0 4px'}),
      h('p', {text: PA.money(m.spent) + ' spent' + (m.budget ? ' of ' + PA.money(m.budget) + ' budgeted' : ', no budget set')}),
      m.budget ? h('div', {class: 'meter'}, h('i', {class: m.spent > m.budget ? 'red' : '', style: 'width:' + Math.min(100, Math.round(m.spent / m.budget * 100)) + '%'})) : null,
      m.categories.filter(c => c.budget && c.spent > c.budget).map(c => h('p', {class: 'small'}, h('span', {class: 'tag red', text: 'Over'}), ' ' + c.category + ': ' + PA.money(c.spent) + ' of ' + PA.money(c.budget))),
      reflection || reflecting ? aiBox(reflection || '\u2026') : null, errBox(reviewErr),
      h('form', {style: 'margin-top:12px', onsubmit: ev => { ev.preventDefault(); saveReview(); }},
        h('label', {}, 'Note for the week', h('div', {}, reviewNote)),
        h('div', {class: 'row', style: 'margin-top:10px'},
          aiOk ? h('button', {type: 'button', text: reflection ? 'Redo reflection' : 'Reflect with Claude', disabled: reflecting, onclick: reflect}) : null,
          h('button', {class: 'primary', type: 'submit', text: 'Save note'}),
          h('button', {class: 'ghost', type: 'button', text: 'Close', onclick: () => { review = null; renderReview(); }})))));
  }
  async function reflect() {
    if (reflecting || !review) return;
    reflecting = true; reviewErr = ''; renderReview();
    try {
      const prompt = 'You are a kind, practical coach. Write a weekly reflection in EXACTLY 5 short lines of plain text (no markdown, no numbering): ' +
        'what went well, what slipped and why it may have, the week ahead, how money is tracking, and one change to try. Be specific and brief. ' +
        PA.ai.DATA_NOTE + '\n\nDATA:\n' + JSON.stringify({today: D.today(), ...review});
      const out = lines(await PA.ai.ask(prompt, {onText: t => { reflection = lines(t, 5); keepFocus(renderReview); }}), 5);
      if (!out) throw {code: 'bad'};
      reflection = out;
      if (!reviewNote.value.trim()) reviewNote.value = out.slice(0, 600);
    } catch (e) { reviewErr = PA.ai.errText(e); }
    reflecting = false; keepFocus(renderReview);
  }
  function saveReview() {
    setToday({review: {week: weekKey(), note: reviewNote.value.trim().slice(0, 600)}});
    PA.toast('Review saved.');
  }

  /* ---------- about you ---------- */
  function fillForm(force) {
    if (!force && form.root.contains(document.activeElement)) return;
    const p = profile();
    for (const k of ['name', 'wake', 'bed', 'hours', 'goals']) form[k].value = typeof p[k] === 'string' ? p[k] : '';
  }
  function saveProfile(e) {
    e.preventDefault();
    setToday({profile: {...profile(),
      name: form.name.value.trim().slice(0, 40), wake: form.wake.value, bed: form.bed.value,
      hours: form.hours.value.trim().slice(0, 80), goals: form.goals.value.trim().slice(0, 600)}});
    PA.toast('Saved.'); refresh();
  }
  function buildForm() {
    const field = (label, el) => h('div', {style: 'margin-bottom:10px'}, h('label', {}, label, h('div', {}, el)));
    const f = {
      name: h('input', {type: 'text', maxLength: 40, autocomplete: 'given-name'}),
      wake: h('input', {type: 'time'}),
      bed: h('input', {type: 'time'}),
      hours: h('input', {type: 'text', maxLength: 80, placeholder: 'e.g. 9:00 AM to 5:00 PM weekdays', style: 'width:100%'}),
      goals: h('textarea', {maxLength: 600, placeholder: 'What are you working toward?'}),
    };
    f.root = h('details', {class: 'td-about'},
      h('summary', {text: 'About you (helps Claude plan)'}),
      h('form', {onsubmit: saveProfile, style: 'max-width:520px;padding:4px 16px 16px'},
        h('p', {class: 'small muted', text: 'Used in the greeting and when Claude plans your day.'}),
        field('Name', f.name),
        h('div', {class: 'row', style: 'align-items:end'}, field('Wake time', f.wake), field('Bedtime', f.bed)),
        field('Work hours', f.hours), field('Goals', f.goals),
        h('button', {class: 'primary', type: 'submit', text: 'Save'})));
    return f;
  }

  PA.register({
    id: 'today', label: 'Today', order: 10,
    mount(el) {
      viewEl = el;
      prefsP = PA.store.ready('prefs').then(() => { prefsReady = true; });
      rerender = PA.lazy('today', () => keepFocus(renderAll));
      greetEl = h('h2'); dateEl = h('p', {class: 'td-date'}); statusEl = h('p', {class: 'td-status'});
      skyEl = h('div'); skyEl.style.display = 'contents';
      heroEl = h('div', {class: 'td-hero'}, skyEl, h('div', {class: 'td-txt'}, greetEl, dateEl, statusEl));
      nextEl = h('button', {type: 'button', class: 'td-next', hidden: true});
      tilesEl = h('div', {class: 'td-tiles'});
      if (window.IntersectionObserver) new IntersectionObserver(es => { heroLive = es[es.length - 1].isIntersecting; fxSync(); if (heroLive) onScroll(); }).observe(heroEl);
      window.addEventListener('scroll', onScroll, {passive: true, capture: true});
      document.addEventListener('visibilitychange', () => {
        fxSync();
        if (document.hidden) return stopTick();
        if (PA.isActive('today')) { if (!clockMoved()) { renderNext(); renderTiles(); } startTick(); }
      });
      PA.on('route', id => { if (id !== 'today') { stopTick(); closeMenu(); } });
      noteEl = h('p', {class: 'note', text: 'Saved on this device only.', hidden: true});
      const pill = (label, icon, onclick, k) => h('button', {type: 'button', class: 'td-pill', attrs: {'data-k': 'td-' + k}, onclick}, PA.icon(icon, 18), label);
      welcomeBtn = pill('Set up your assistant', 'sparkle', () => PA.settings?.welcome?.(), 'welcome'); welcomeBtn.hidden = true;
      planBtn = pill('Plan my day', 'sparkle', planMyDay, 'plan'); planBtn.classList.add('primary'); planBtn.hidden = true;
      briefBtn = pill('Morning brief', 'sunrise', () => morningBrief(false), 'brief'); briefBtn.hidden = true;
      for (const r of ROUTINES) {
        routinePills[r.key] = pill(r.label, r.icon, r.run, r.key);
        routineItems[r.key] = h('button', {type: 'button', attrs: {role: 'menuitem', 'data-k': 'td-m-' + r.key}, onclick: r.run}, PA.icon(r.icon, 18), r.label);
      }
      moreBtn = h('button', {type: 'button', class: 'td-pill td-more', attrs: {'aria-label': 'More for today', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': 'td-menu'},
        onclick: () => (menuEl.hidden ? openMenu() : closeMenu())}, 'More', PA.icon('chevron-down', 16));
      menuEl = h('div', {class: 'td-menu', id: 'td-menu', attrs: {role: 'menu', 'aria-label': 'More for today'}, hidden: true}, ...ROUTINES.map(r => routineItems[r.key]));
      const moreWrap = h('div', {class: 'td-morew'}, moreBtn, menuEl);
      moreWrap.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !menuEl.hidden) { e.stopPropagation(); closeMenu(true); }
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !menuEl.hidden) {
          const items = [...menuEl.querySelectorAll('button:not([hidden])')], i = items.indexOf(document.activeElement);
          if (items.length) { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus(); }
        }
      });
      moreWrap.addEventListener('focusout', e => { if (e.relatedTarget && !moreWrap.contains(e.relatedTarget)) closeMenu(); });
      document.addEventListener('click', e => { if (!menuEl.hidden && !moreWrap.contains(e.target)) closeMenu(); });
      pillsEl = h('div', {class: 'td-pills'}, welcomeBtn, routinePills.shutdown, planBtn, briefBtn, routinePills.review, routinePills.about);
      actsEl = h('div', {class: 'td-acts'}, pillsEl, moreWrap);
      briefBox = h('div'); dueBox = h('div');
      planBox = h('div', {attrs: {'aria-live': 'polite'}, class: 'td-stack'});
      highBox = h('div', {class: 'td-stack'}); reviewBox = h('div', {class: 'td-stack'});
      reviewNote = h('textarea', {maxLength: 600, placeholder: 'What do you want to remember about this week?'});
      gridEl = h('div', {class: 'grid td-stack', hidden: true});
      form = buildForm();
      el.append(h('style', {text: STYLE}), heroEl, nextEl, tilesEl, h('div', {class: 'td-pair'}, briefBox, dueBox), actsEl, planBox, highBox, reviewBox, gridEl, form.root, noteEl);
      PA.on('calendar:events', d => { events = Array.isArray(d) ? d : []; refresh(); });
      PA.on('inbox:summary', d => { inbox = d && typeof d === 'object' ? d : null; });
      PA.on('tasks:changed', refresh);
      PA.on('money:changed', refresh);
      PA.on('store:mode', refresh);
      PA.store.on('tasks', refresh);
      PA.store.on('money', refresh);
      PA.store.on('prefs', () => rerender());   // settings and greeting changes show at once
      PA.ai.available().then(ok => { aiOk = ok; refresh(); autoBrief(); });
      renderAll(); fillForm(true);
    },
    show() {
      rerender.now(); autoBrief(); startTick();
      if (!Array.isArray(events) && !eventsAsked) { eventsAsked = true; PA.emit('calendar:need'); }   // read-only; the calendar module caches
    },
    _test: {nextUp, dueSoonRows},
  });
}
