/* Tasks: fast to-do list with natural-language quick add, repeats, brain dump and break-it-down. Store list: `tasks`. See CONTRACT.md. */
{
  'use strict';
  const h = PA.h, D = PA.date, pad2 = D.pad2;
  const LIST = 'tasks';
  const PRI = {high: 0, normal: 1, low: 2};
  const DAYS = {sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, weds: 3, wed: 3,
    thursday: 4, thurs: 4, thur: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6};
  const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const END = '(?=\\s|[,.;]|$)';
  // words after "1/2" or "3/4" that mean a fraction, not a date ("1/2 cup", "3/4 full", "1/2 of the cake")
  const FRACTION_NEXT = /^\s*(cups?|tsps?|tbsps?|teaspoons?|tablespoons?|oz|ounces?|lbs?|pounds?|grams?|g|kg|kilos?|ml|litres?|liters?|gallons?|pints?|quarts?|inch(?:es)?|ft|feet|foot|miles?|km|full|empty|done|finished|complete|of|portions?|servings?|slices?|pieces?|hours?|hrs?|mins?|minutes?|days?|weeks?|times|way|price|off)\b/i;

  /* ---------- date helpers (local dates only, PA.date) ---------- */
  const isWeekend = ds => [0, 6].includes(PA.parseDate(ds).getDay());
  const validYMD = (y, m, d) => D.isYmd(ymd(y, m, d));
  const ymd = (y, m, d) => y + '-' + pad2(m) + '-' + pad2(d);
  // month + day with no year: this year if still ahead, otherwise the next year it exists (handles Feb 29)
  function monthDay(m, d, now) {
    const today = D.ymd(now);
    for (let y = now.getFullYear(); y < now.getFullYear() + 9; y++) {
      if (validYMD(y, m, d) && ymd(y, m, d) >= today) return ymd(y, m, d);
    }
    return '';
  }
  // n months after ds, on `anchor` (the day of month the task was set for; defaults to ds's day), clamped to the month end
  function addMonths(ds, n, anchor) {
    const d = PA.parseDate(ds), day = anchor >= 1 && anchor <= 31 ? anchor : d.getDate();
    const y = d.getFullYear(), m = d.getMonth() + n;
    return D.ymd(new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate())));
  }
  // the day of month a monthly task belongs on: stored `anchor`, else the day of its due date
  const anchorOf = t => Number.isInteger(t.anchor) && t.anchor >= 1 && t.anchor <= 31 ? t.anchor : t.due ? +t.due.slice(8, 10) : 0;
  // next occurrence of a repeating task: always after `today`, and at least one step after its current due date
  function nextDue(t, today) {
    let d = t.due || today, guard = 0;
    const anchor = anchorOf(t);
    do {
      if (t.repeat === 'daily') d = D.addDays(d, 1);
      else if (t.repeat === 'weekdays') { do d = D.addDays(d, 1); while (isWeekend(d)); }
      else if (t.repeat === 'weekly') d = D.addDays(d, 7);
      else d = addMonths(d, 1, anchor);
    } while (d <= today && ++guard < 800);
    return d;
  }

  /* ---------- estimates: "~30m", "~1h", "~1h30", "~90m"; shown as "30 min", "1 h 30 min" ---------- */
  const EST_SRC = '(?:(?<hr>\\d+(?:\\.\\d+)?)\\s*(?:h|hrs?|hours?)(?:(?<a>\\d{1,2})(?:m|mins?)?|\\s(?<b>\\d{1,2})\\s*(?:m|mins?))?|(?<mn>\\d+)\\s*(?:m|mins?|minutes?))';
  const estMinutes = g => {
    const n = g.hr ? Math.round(parseFloat(g.hr) * 60) + +(g.a || g.b || 0) : +g.mn;
    return n >= 1 && n <= 1440 ? n : 0;
  };
  // "30m", "1h30", "~2h", "1 h 30 min" or a bare number of minutes -> minutes; '' -> 0; anything else -> null
  function parseEst(str) {
    str = String(str || '').trim().replace(/^~/, '');
    if (!str) return 0;
    if (/^\d+$/.test(str)) return +str >= 1 && +str <= 1440 ? +str : null;
    const m = str.match(new RegExp('^' + EST_SRC + '$', 'i'));
    return m && estMinutes(m.groups) || null;
  }
  const fmtEst = n => n < 60 ? n + ' min' : Math.floor(n / 60) + ' h' + (n % 60 ? ' ' + (n % 60) + ' min' : '');

  /* ---------- natural-language quick add (local, no AI) ---------- */
  // `skip` = set of fields (due, time, priority, tag, repeat, estimate) the user removed: those words stay in the title
  function parseQuick(text, now = new Date(), skip = new Set()) {
    let s = ' ' + String(text || '').replace(/\s+/g, ' ') + ' ';
    const out = {title: '', due: '', time: '', priority: 'normal', tag: '', repeat: '', estimate: 0};
    const on = f => !skip.has(f);
    const today = D.ymd(now);
    let pm = false; // "tonight", "this evening": a bare "at 8" means 8 PM
    // remove the first match of re that fn accepts (fn(match, textAfter, textBefore) returns false to reject)
    const take = (re, fn) => {
      for (const m of s.matchAll(new RegExp('(^|\\s)(?:' + re + ')' + END, 'gi'))) {
        const before = s.slice(0, m.index), rest = s.slice(m.index + m[0].length);
        if (fn(m, rest, before) === false) continue;
        s = before + ' ' + rest;
        return true;
      }
      return false;
    };
    const setDue = d => d ? (out.due = d, true) : false;

    on('priority') && (take('!(high|low|normal)?!*', m => { out.priority = (m[2] || 'high').toLowerCase(); }) ||
      take('high\\s+priority', () => { out.priority = 'high'; }) ||
      take('low\\s+priority', () => { out.priority = 'low'; }));
    if (on('tag')) take('#([\\w-]+)', m => { out.tag = m[2].toLowerCase().slice(0, 20); }); // first tag only; later ones stay in the title
    on('repeat') && take('every\\s+(day|weekday|week|month)|(daily|weekdays|weekly|monthly)', m => {
      const w = (m[2] || m[3]).toLowerCase();
      out.repeat = /^(day|daily)/.test(w) ? 'daily' : /^weekday/.test(w) ? 'weekdays' : /^week/.test(w) ? 'weekly' : 'monthly';
    });
    on('estimate') && take('~' + EST_SRC, m => { const n = estMinutes(m.groups); if (!n) return false; out.estimate = n; });

    // dates (first rule that matches wins)
    const dayNames = Object.keys(DAYS).join('|');
    const rules = [
      ['(\\d{4})-(\\d{2})-(\\d{2})', m => validYMD(+m[2], +m[3], +m[4]) && setDue(m[2] + '-' + m[3] + '-' + m[4])],
      ['(today|tonight|this\\s+(morning|afternoon|evening))', m => { pm = !/^(today|this\s+morning)$/i.test(m[2]); return setDue(today); }],
      ['(?:tomorrow|tmrw|tmr)(\\s+(night|morning|afternoon|evening))?', m => { pm = !!m[2] && !/morning/i.test(m[3]); return setDue(D.addDays(today, 1)); }],
      ['in\\s+(\\d{1,3})\\s*(d|days?|w|weeks?|months?)', m => {
        const n = +m[2], u = m[3][0].toLowerCase();
        return setDue(u === 'm' ? addMonths(today, n) : D.addDays(today, n * (u === 'w' ? 7 : 1)));
      }],
      ['next\\s+(week|month)', m => m[2].toLowerCase() === 'week'
        ? setDue(D.addDays(today, (1 - now.getDay() + 7) % 7 || 7)) // next Monday
        : setDue(D.ymd(new Date(now.getFullYear(), now.getMonth() + 1, 1)))],
      [MONTH_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?', m => {
        const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
        if (m[4]) return validYMD(+m[4], mo, +m[3]) && setDue(ymd(+m[4], mo, +m[3]));
        return setDue(monthDay(mo, +m[3], now));
      }],
      ['(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MONTH_RE + '(?:,?\\s+(\\d{4}))?', m => {
        const mo = MONTHS.indexOf(m[3].slice(0, 3).toLowerCase()) + 1;
        if (m[4]) return validYMD(+m[4], mo, +m[2]) && setDue(ymd(+m[4], mo, +m[2]));
        return setDue(monthDay(mo, +m[2], now));
      }],
      ['(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?', (m, rest, before) => {
        const mo = +m[2], d = +m[3];
        if (m[4]) { const y = +m[4] < 100 ? 2000 + +m[4] : +m[4]; return validYMD(y, mo, d) && setDue(ymd(y, mo, d)); }
        if (FRACTION_NEXT.test(rest) || /\d\s*$/.test(before)) return false; // "1/2 cup", "2 1/2"
        return setDue(monthDay(mo, d, now));
      }],
      ['(?:(next|every|this)\\s+)?(' + dayNames + ')', m => {
        const w = (m[2] || '').toLowerCase(), wd = DAYS[m[3].toLowerCase()];
        let diff = (wd - now.getDay() + 7) % 7;
        if (w !== 'this' && !diff) diff = 7; // plain "fri" on a Friday means next week; "this fri" means today
        if (w === 'next') diff += 7;
        if (w === 'every' && on('repeat')) out.repeat ||= 'weekly';
        return setDue(D.addDays(today, diff));
      }],
    ];
    if (on('due')) for (const [re, fn] of rules) if (take(re, fn)) break;

    // times
    const setTime = (hh, mm, ap, atOnly) => {
      hh = +hh; mm = mm ? +mm : 0;
      if (ap) { if (hh < 1 || hh > 12) return false; hh = hh % 12 + (ap.toLowerCase() === 'pm' ? 12 : 0); }
      else if (pm && hh >= 1 && hh <= 11) hh += 12;          // "tonight at 8" means 8 PM
      else if (atOnly && hh >= 1 && hh <= 7) hh += 12;       // "at 5" means 5 PM
      if (hh > 23 || mm > 59) return false;
      out.time = pad2(hh) + ':' + pad2(mm);
      return true;
    };
    on('time') && (take('(?:at\\s+)?(noon|midnight)', m => { out.time = m[2].toLowerCase() === 'noon' ? '12:00' : '00:00'; }) ||
      take('at\\s+(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?', m => setTime(m[2], m[3], m[4], true)) ||
      take('(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)', m => setTime(m[2], m[3], m[4], false)) ||
      take('([01]?\\d|2[0-3]):([0-5]\\d)', m => setTime(m[2], m[3], '', false)));

    // "urgent" is a flag only as the last word ("do it urgent"), so "urgent care visit" stays a title
    on('priority') && out.priority === 'normal' && take('urgent', (m, rest) => rest.trim() ? false : (out.priority = 'high', true));

    // defaults
    if (!out.due && out.time && on('due')) out.due = out.time > D.hm(now) ? today : D.addDays(today, 1); // a bare time: the next time it happens
    if (!out.due && out.repeat && on('due')) out.due = today;
    if (out.repeat === 'weekdays' && out.due && isWeekend(out.due)) { while (isWeekend(out.due)) out.due = D.addDays(out.due, 1); }
    let t = s.replace(/\s+/g, ' ').replace(/^[\s,;:-]+|[\s,;:-]+$/g, '');
    for (let i = 0; i < 3; i++) t = t.replace(/\s+(on|at|by|for|due|until|every|this|next|in)$/i, '').replace(/^(on|at|by)\s+/i, '').trim();
    out.title = t;
    return out;
  }

  /* ---------- task helpers ---------- */
  const nowHM = () => D.hm(new Date());
  const isOverdue = t => !t.done && !!t.due && (t.due < PA.today() || (t.due === PA.today() && !!t.time && t.time < nowHM()));
  const fmtHM = s => D.fmtHM(s);
  function dueLabel(t) {
    if (!t.due) return t.time ? fmtHM(t.time) : '';
    const today = PA.today();
    const d = t.due === today ? 'Today' : t.due === D.addDays(today, 1) ? 'Tomorrow' : PA.fmtDate(t.due);
    return d + (t.time ? ' ' + fmtHM(t.time) : '');
  }
  const cmpPri = (a, b) => (PRI[a.priority] ?? 1) - (PRI[b.priority] ?? 1) || (a.time || '99:99').localeCompare(b.time || '99:99') || (a.created || 0) - (b.created || 0);
  const cmpDate = (a, b) => (a.due || '').localeCompare(b.due || '') || cmpPri(a, b);
  const dueNow = (all = PA.store.all(LIST)) => { const today = PA.today(); return all.filter(t => !t.done && t.due && t.due <= today); };
  const dueMs = t => PA.parseDate(t.due).setHours(...t.time.split(':').map(Number));
  // completed today: one-off tasks by doneAt, repeating tasks by lastDone (they stay open with a later due date)
  const doneTodayCount = all => all.filter(t => { const at = t.done ? t.doneAt : t.repeat ? t.lastDone : 0; return at > 0 && D.isToday(new Date(at)); }).length;
  // an existing task with changes, normalised by PA.newTask; extra fields (anchor, lastDone) are kept
  const upd = (cur, ch) => ({...cur, ...ch, ...PA.newTask({...cur, ...ch})});
  // short tag from the first 2-3 words, at most 20 chars, cut at a word boundary
  const slug = s => {
    const w = String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, 3);
    let out = w.join('-');
    while (out.length > 20 && w.length > 1) { w.pop(); out = w.join('-'); }
    return out.slice(0, 20);
  };

  const TK_CSS = `
.tk-head{align-items:center;flex-wrap:nowrap;margin-bottom:14px}.tk-ht{flex:1 1 auto}
.tk-sub{display:flex;flex-wrap:wrap;align-items:center;column-gap:6px}
.tk-sub>span{white-space:nowrap}.tk-sub .tk-over{color:var(--dangerx);font-weight:600}
.tk-sub button.ghost{min-height:44px;margin:-12px 0 -12px -8px;padding:0 8px;font-size:15px}
.tk-tools{display:flex;gap:6px;flex:none;align-self:flex-start;margin-top:4px}
.tk-tools button.icon{width:44px;padding:0;border-radius:50%}
.tk-dumpbtn{padding:0 16px 0 12px;background:var(--ct);color:var(--cx)}.tk-dumpbtn:hover{background:var(--ct);filter:brightness(.97)}
.tk-add{display:flex;align-items:center;gap:4px;margin:0;padding:4px 4px 4px 16px;background:var(--card);border-radius:999px;color:var(--cx);box-shadow:var(--sh1),var(--sh1b);transition:box-shadow .16s var(--ease)}
.tk-add:focus-within{box-shadow:0 0 0 2px var(--c),0 0 0 6px var(--ct)}
.tk-add>svg{flex:none}
.tk-add input{flex:1 1 0;min-width:0;background:none;box-shadow:none;outline:none;padding:0 6px;min-height:48px;border-radius:0;color:var(--ink)}
.tk-add input:focus,.tk-add input:focus-visible{outline:none;box-shadow:none}
.tk-add .tk-mic{background:none;color:var(--muted);border-radius:50%;padding:0}
.tk-add .tk-mic[aria-pressed=true]{background:var(--ct);color:var(--cx)}
.tk-add button.primary{min-height:44px;padding:0 20px}
.tk-chips{gap:6px;margin:8px 2px 0}.tk-chips:empty{display:none}
.tk-pchip{min-height:36px;padding:0 10px 0 12px;gap:6px}
.tk-pchip svg:last-child{opacity:.6}
.tk-hint{font-size:13px;line-height:1.4}.tk-hint.bad{color:var(--dangerx);font-weight:600}
.tk-find{margin:12px 0 0}
.tk-find input[type=search]{width:100%;border-radius:999px;padding:8px 18px;background:var(--card);box-shadow:var(--sh1),var(--sh1b)}
.tk-tags{display:flex;flex-wrap:nowrap;gap:6px;overflow-x:auto;scrollbar-width:none;margin:12px -16px 0;padding:2px 16px}.tk-tags::-webkit-scrollbar{display:none}.tk-tags:empty{display:none}
.tk-tagbtn{flex:none;min-height:44px;padding:0 16px;font-size:14px}
.tk-nudge{display:flex;align-items:center;gap:10px;margin:14px 0 0;padding:10px 14px;border-radius:var(--r2);background:var(--sun-t);color:var(--ink);font-size:15px}
.tk-nudge>svg{flex:none;color:var(--sun-x)}.tk-nudge b{font-weight:700}
.tk-list{margin-top:16px;padding:6px 18px 6px}
.tk-sec+.tk-sec,.tk-sec+.tk-done{margin-top:6px;border-top:1px solid var(--line)}
.tk-lh{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;padding-top:6px}
.tk-label{margin:0;display:flex;align-items:baseline;gap:8px;font-size:13px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--cx)}
.tk-label.over{color:var(--dangerx)}
.tk-n{color:var(--muted);font-weight:700;letter-spacing:0}
.tk-lh button.ghost{min-height:44px;padding:0 10px;margin-right:-10px;font-size:14px}
.tk-lh.over button.ghost{color:var(--dangerx)}.tk-lh.over button.ghost:hover{background:var(--dangert)}
.tk-ul>li{padding:0;min-height:0;border:0;gap:10px}
.tk-ul>li+li>.grow{border-top:1px solid var(--line)}
.tk-row{flex-wrap:nowrap!important;align-items:flex-start;max-height:400px;transition:opacity .28s var(--ease),transform .28s var(--ease),max-height .3s var(--ease) .1s;overflow:hidden}
.tk-row.tk-out{opacity:0;transform:translateX(28px);max-height:0!important}
.tk-row>.grow{padding:2px 0 8px}
.tk-cb{display:flex;align-items:center;justify-content:center;flex:none;width:44px;height:48px;margin:0 -6px 0 -11px;cursor:pointer}
.tk-cb input{width:22px;height:22px;margin:0}
.tk-cb input.p-high:not(:checked){box-shadow:inset 0 0 0 2px var(--danger)}
.tk-cb input.p-low:not(:checked){box-shadow:inset 0 0 0 2px var(--muted)}
.tk-cb input.p-normal:not(:checked){box-shadow:inset 0 0 0 2px var(--cx)}
.tk-row .tk-title{display:flex;width:100%;padding:0;min-height:44px;text-align:left;font-weight:500;font-size:16px;line-height:1.3;overflow-wrap:anywhere;color:var(--ink);justify-content:flex-start;border-radius:var(--r1)}
.tk-row .tk-title:hover{background:none;box-shadow:none}
.tk-row.is-done .tk-title{text-decoration:line-through;color:var(--muted)}
.tk-notes{overflow-wrap:anywhere;margin:-8px 0 4px;line-height:1.35}
.tk-meta{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;margin:0 0 2px}
.tk-c,.tk-due{display:inline-flex;align-items:center;gap:4px;font-size:13px;font-weight:600;line-height:1.3;color:var(--muted)}
.tk-c svg,.tk-due svg{opacity:.85}
.tk-c.tg{color:var(--cx)}
.tk-c.pri-high{color:var(--dangerx)}
.tk-due.over{color:var(--dangerx)}.tk-due.today{color:var(--sun-x)}
.tk-done summary{display:flex;align-items:center;gap:8px;min-height:48px;cursor:pointer;list-style:none;padding-top:6px}.tk-done summary::-webkit-details-marker{display:none}
.tk-done summary>svg{margin-left:auto;color:var(--muted);transition:transform .2s var(--ease)}
.tk-done[open] summary>svg{transform:rotate(180deg)}
.tk-done .tk-label{color:var(--muted)}
.tk-clear{margin:6px 0 10px;min-height:44px}
.tk-more{display:flex;width:100%;margin-top:10px}
.tk-empty{padding:30px 20px 26px;gap:10px;margin-top:16px}.tk-empty h3{display:block;font-size:20px;margin-top:4px}.tk-empty p{margin:0;max-width:32ch}.tk-empty .tk-art{margin-bottom:2px;animation:tkfloat 5s ease-in-out infinite}@keyframes tkfloat{50%{transform:translateY(-4px)}}@media (prefers-reduced-motion:reduce){.tk-empty .tk-art{animation:none}}
.tk-undo{position:fixed;z-index:10;left:50%;bottom:calc(var(--bar) + 16px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;align-items:center;gap:10px;
  max-width:calc(100vw - 32px);width:max-content;padding:4px 6px 4px 16px;border-radius:999px;background:light-dark(#17181c,#2a2f3a);color:#fff;font-size:15px;font-weight:600;box-shadow:var(--sh2);animation:tkup .24s var(--ease)}
.tk-undo>svg{flex:none;color:#7fe0a8}
.tk-undo-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.tk-undo button{color:#ffb27a;flex:none}.tk-undo button:hover{background:rgba(255,255,255,.12);box-shadow:none}
@keyframes tkup{from{opacity:0;transform:translate(-50%,12px)}}
@media (min-width:760px){.tk-undo{bottom:28px}.tk-wrap{max-width:720px}.tk-tags{margin:12px 0 0;padding:2px 0}}
.tk-f{display:block;margin:0 0 14px}.tk-f>span,.tk-fl{display:block;font-size:14px;font-weight:700;margin:0 0 6px}
.tk-f input,.tk-f select,.tk-f textarea{width:100%}
.tk-f textarea{min-height:72px}
.tk-2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.tk-2 select{appearance:none;-webkit-appearance:none;padding-right:36px;background:var(--card2) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238a8d99' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") right 12px center/16px no-repeat}
.tk-seg{display:flex;width:100%}.tk-seg>button{flex:1 1 0;padding:0 8px}
.tk-ests{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.tk-ests>button{min-height:44px;padding:0 16px;font-size:14px}
.tk-ests>input{flex:1 1 110px;min-width:96px}
.tk-help{margin:18px 0 6px;padding:14px 16px;border-radius:var(--r2);background:var(--card2)}
.tk-help h4{margin:0 0 10px;font-size:14px;display:flex;align-items:center;gap:6px;color:var(--ink)}
.tk-help h4 svg{color:var(--indigo-x)}
.tk-help .row{gap:8px}.tk-help .row>button{background:var(--card)}
.tk-help .tk-picks{margin-top:10px}
.tk-picks ul{margin:6px 0 10px}
.tk-picks{scroll-margin-bottom:96px}
@media(max-width:260px){.tk-add{flex-wrap:wrap;border-radius:var(--r2,20px);padding:4px 8px 8px 12px}.tk-add input{flex:1 1 100%;order:-1}.tk-add button.primary{flex:1 1 auto}.tk-head{flex-wrap:wrap}.tk-dumpbtn{width:44px;padding:0;justify-content:center}.tk-dumpbtn span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}.tk-sub{font-size:13px}}
.tk-pick{display:flex;gap:12px;align-items:center;min-height:44px;cursor:pointer;overflow-wrap:anywhere}
.tk-pick input[type=checkbox]{width:22px;height:22px;margin:0}
.tk-foot{position:sticky;bottom:-20px;z-index:2;background:var(--card);border-top:1px solid var(--line);margin:14px -20px -20px;padding:12px 20px calc(12px + env(safe-area-inset-bottom))}
.tk-foot button.primary{width:100%;min-height:50px;font-size:16px}
.tk-del{margin-top:4px}
.tk-dump textarea{min-height:150px;font-size:17px;line-height:1.45}
.tk-dumpbar{display:flex;gap:8px;align-items:center;margin-top:10px}
.tk-dumpbar .tk-mic2{width:50px;min-height:50px;padding:0;border-radius:50%;flex:none}
.tk-dumpbar .tk-mic2[aria-pressed=true]{background:var(--c);color:var(--con)}
.tk-dumpbar button.primary{flex:1 1 auto;min-height:50px}
.tk-rv{margin:4px 0 0;padding:0;list-style:none}
.tk-rv>li{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--line)}
.tk-rv>li:last-child{border-bottom:0}
.tk-rv .tk-cb{height:44px;margin:0 -4px 0 -10px}
.tk-rv .grow{flex:1 1 0}
.tk-rv textarea{display:block;min-height:44px;resize:none;overflow:hidden;font-weight:600;line-height:1.35;background:transparent;padding:10px 10px;margin-left:-10px;width:calc(100% + 10px)}
.tk-rv textarea:hover{background:var(--card2)}
.tk-rv .tk-meta{margin:0}
.tk-rv li.off textarea{color:var(--muted);text-decoration:line-through}
.tk-busy{display:flex;align-items:center;gap:10px;color:var(--muted);padding:16px 0}
`;

  /* ---------- state ---------- */
  let viewEl, listEl, nudgeEl, undoEl, tagEl, chipEl, input, subEl, findEl, findInput, findBtn, dumpBtn;
  let skipped = new Set(), calCheck = null; // calCheck: {date, free (minutes)} from the last click on "Check calendar"
  let tagFilter = '', search = '', doneOpen = false, undo = null, undoTimer = 0, limit = 50, lastDay = '', lastRender = 0;
  let lazyRender = () => {};

  function pushUndo(label, fn) {
    undo = {label, fn};
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => { undo = null; renderUndo(); }, 6000);
    renderUndo();
    if (viewEl.hidden) PA.toast(label, {action: {label: 'Undo', onClick: () => runUndo()}});
  }
  function runUndo() {
    if (!undo) return;
    PA.sound?.('undo');
    const u = undo; undo = null; clearTimeout(undoTimer); renderUndo(); u.fn();
  }
  function renderUndo() {
    undoEl.replaceChildren(...(undo ? [h('div', {class: 'tk-undo', role: 'status'},
      icon('check-circle', 18),
      h('span', {class: 'tk-undo-t', text: undo.label}),
      h('button', {class: 'ghost', type: 'button', text: 'Undo', onclick: runUndo}))] : []));
  }

  /* ---------- actions ---------- */
  function complete(id) {
    const before = PA.store.get(LIST, id);
    if (!before) return;
    if (before.repeat) {
      const due = nextDue(before, PA.today());
      PA.store.put(LIST, {...upd(before, {due}), lastDone: Date.now(), ...(before.repeat === 'monthly' ? {anchor: anchorOf(before)} : {})});
      pushUndo('Next due: ' + before.title + ', ' + PA.fmtDate(due), () => PA.store.put(LIST, before));
    } else {
      PA.store.put(LIST, upd(before, {done: true, doneAt: Date.now()}));
      pushUndo('Completed ' + before.title, () => PA.store.put(LIST, before));
    }
  }
  const reopen = id => { const t = PA.store.get(LIST, id); if (t) PA.store.put(LIST, upd(t, {done: false, doneAt: 0})); };
  function remove(t) {
    PA.store.del(LIST, t.id);
    PA.sound?.('delete');
    pushUndo('Deleted ' + t.title, () => PA.store.put(LIST, t));
  }
  function moveOverdue() {
    const today = PA.today(), old = PA.store.all(LIST).filter(t => !t.done && t.due && t.due < today);
    if (!old.length) return;
    old.forEach(t => PA.store.put(LIST, upd(t, {due: today})));
    pushUndo('Moved ' + old.length + (old.length === 1 ? ' overdue task' : ' overdue tasks') + ' to today', () => old.forEach(t => PA.store.put(LIST, t)));
  }
  // a new task from parsed or reviewed fields; monthly repeats remember their day of month
  const addTask = f => { const t = PA.newTask(f); return PA.store.put(LIST, t.repeat === 'monthly' && t.due ? {...t, anchor: +t.due.slice(8)} : t); };

  /* ---------- rows ---------- */
  const icon = (n, sz) => (typeof PA.icon === 'function' ? PA.icon(n, sz) : null);
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
  const REPEAT_TXT = {daily: 'Repeats daily', weekdays: 'Repeats weekdays', weekly: 'Repeats weekly', monthly: 'Repeats monthly'};
  // noDay: the row sits under a Today or Tomorrow label, so only its time is shown
  function chips(t, noDay) {
    const out = [], lbl = noDay ? (t.time ? fmtHM(t.time) : '') : dueLabel(t), over = isOverdue(t), isToday = t.due === PA.today() && !t.done;
    if (lbl) out.push(h('span', {class: 'tk-due' + (over ? ' over' : isToday ? ' today' : '')}, icon(t.due && !noDay ? 'calendar' : 'clock', 14), h('span', {text: lbl})));
    if (t.repeat) out.push(h('span', {class: 'tk-c'}, icon('repeat', 14), h('span', {text: REPEAT_TXT[t.repeat] || 'Repeats'})));
    if (t.priority === 'high') out.push(h('span', {class: 'tk-c pri-high'}, icon('flag', 14), h('span', {text: 'High'})));
    else if (t.priority === 'low') out.push(h('span', {class: 'tk-c pri-low'}, icon('flag', 14), h('span', {text: 'Low'})));
    if (t.tag) out.push(h('span', {class: 'tk-c tg', text: '#' + t.tag}));
    if (t.estimate > 0) out.push(h('span', {class: 'tk-c'}, icon('clock', 14), h('span', {text: fmtEst(t.estimate)})));
    return out;
  }
  // Things-style completion: tick pops (CSS on :checked), row fades and slides out (~400ms), then the real change re-renders the list.
  const finishing = new Set();
  function finish(e, id, fn0) {
    if (finishing.has(id)) return;
    const cb = e.target, rect = cb && cb.getBoundingClientRect ? cb.getBoundingClientRect() : null;
    const wasDue = dueNow().length;
    PA.sound?.('complete'); PA.haptic?.('light'); if (cb) PA.fx?.burst(cb);
    const fn = () => {
      fn0();
      if (wasDue >= 1 && dueNow().length === 0) {
        PA.sound?.('allDone'); PA.haptic?.('success');
        PA.fx?.confetti(rect ? {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2} : undefined);
      }
    };
    const li = e.target.closest && e.target.closest('li');
    if (!li || reduced()) return fn();
    finishing.add(id);
    li.style.maxHeight = li.offsetHeight + 'px';
    void li.offsetHeight;
    li.classList.add('tk-out');
    setTimeout(() => { finishing.delete(id); fn(); }, 400);
  }
  const checkbox = (t, onchange, key) => h('label', {class: 'tk-cb'},
    h('input', {type: 'checkbox', checked: !!t.done, class: t.done ? '' : 'p-' + (t.priority || 'normal'), onchange, attrs: {'aria-label': (t.done ? 'Reopen: ' : 'Complete: ') + t.title, 'data-k': key}}));
  function row(t, noDay) {
    const c = chips(t, noDay);
    return h('li', {class: 'tk-row' + (t.done ? ' is-done' : ''), attrs: {'data-k': t.id + ':li'}},
      checkbox(t, e => t.done ? reopen(t.id) : finish(e, t.id, () => complete(t.id)), t.id + (t.done ? ':cbd' : ':cb')),
      h('div', {class: 'grow'},
        h('button', {class: 'ghost tk-title', type: 'button', text: t.title, attrs: {'data-k': t.id + ':t'}, onclick: () => editTask(t.id)}),
        t.notes ? h('div', {class: 'small muted tk-notes', text: t.notes.slice(0, 120)}) : null,
        c.length ? h('div', {class: 'tk-meta'}, c) : null));
  }

  /* ---------- Claude: break it down (F2) and brain dump (F1). Output is untrusted: validated strictly, shown as text ---------- */
  const stepsPrompt = (title, notes) => 'Break this task into 3 to 6 small, concrete subtasks, in the order they should be done. Each is a short action under 60 characters, with no numbering and no dates.\n' +
    PA.ai.DATA_NOTE + '\n<request>' + PA.ai.data(PA.text.clean(title, 200)) + (notes ? '\nNotes: ' + PA.ai.data(PA.text.clean(notes, 500)) : '') + '</request>\n' +
    'Reply with ONLY this JSON: {"steps": ["subtask", "subtask"]}';
  const validSteps = (r, parent = '') => {
    if (!Array.isArray(r?.steps)) return [];
    const seen = new Set([String(parent).trim().toLowerCase()]), out = [];
    for (const x of r.steps) {
      if (typeof x !== 'string') continue;
      const s = PA.text.clean(x, 200).replace(/^\d+[.)]\s*/, '');
      if (!s || s.length > 80 || seen.has(s.toLowerCase())) continue;
      seen.add(s.toLowerCase()); out.push(s);
      if (out.length === 6) break;
    }
    return out;
  };
  const WEEKDAY = new Intl.DateTimeFormat('en-US', {weekday: 'long'});
  const dumpPrompt = (text, now = new Date()) => 'Turn this brain dump into a short to-do list.\n' + PA.ai.DATA_NOTE + '\n' +
    'Today is ' + WEEKDAY.format(now) + ' ' + D.ymd(now) + ' and the local time is ' + D.hm(now) + '.\n' +
    '<request>' + PA.ai.data(String(text).slice(0, 4000)) + '</request>\n' +
    'Rules: one item per separate thing to do, at most 12. title: short, starts with a verb, under 80 characters, without the date or time words. ' +
    'due: "YYYY-MM-DD" when a day is said or clearly meant, else "". time: "HH:MM" (24 hour) only when a time is said, else "". ' +
    'priority: "high" only when the user says urgent or important, "low" when they say it can wait, else "normal". ' +
    'tag: one lowercase word for the area of life (home, work, school, health, errands, family, money) or "". estimate: minutes as a whole number when said or obvious, else 0.\n' +
    'Reply with ONLY this JSON: {"tasks": [{"title": "", "due": "", "time": "", "priority": "normal", "tag": "", "estimate": 0}]}';
  // strict check of Claude's brain-dump JSON: any item with a wrong type or value is dropped, never repaired into something else
  function validDump(r, today = PA.today()) {
    const arr = Array.isArray(r?.tasks) ? r.tasks : [], out = [], seen = new Set(), max = D.addDays(today, 3 * 366);
    for (const x of arr) {
      if (out.length >= 12) break;
      if (!x || typeof x !== 'object' || Array.isArray(x) || typeof x.title !== 'string') continue;
      const title = PA.text.clean(x.title, 200);
      if (!title || title.length > 120 || seen.has(title.toLowerCase())) continue;
      const opt = v => v == null ? '' : v;
      const due = opt(x.due), time = opt(x.time), priority = opt(x.priority) || 'normal', tag0 = opt(x.tag), est = x.estimate == null || x.estimate === '' ? 0 : x.estimate;
      if (typeof due !== 'string' || (due && (!D.isYmd(due) || due < today || due > max))) continue;
      if (typeof time !== 'string' || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) continue;
      if (!Object.hasOwn(PRI, priority)) continue;
      if (typeof tag0 !== 'string') continue;
      const tag = tag0.trim().replace(/^#/, '').toLowerCase();
      if (tag && !/^[a-z0-9][a-z0-9-]{0,19}$/.test(tag)) continue;
      if (typeof est !== 'number' || !Number.isInteger(est) || est < 0 || est > 1440) continue;
      seen.add(title.toLowerCase());
      out.push({title, due, time, priority, tag, estimate: est});
    }
    return out;
  }

  function brainDump(draft = '') {
    const area = h('textarea', {value: draft, maxLength: 4000, placeholder: 'Dentist on Friday, email Prof Lee about the essay, buy milk, sort out the car insurance…', attrs: {'aria-label': 'What is on your mind'}});
    const box = h('div', {attrs: {'aria-live': 'polite'}});
    const mic = h('button', {type: 'button', class: 'tk-mic2', hidden: true}, icon('mic', 22));
    const go = h('button', {type: 'button', class: 'primary', onclick: run}, icon('sparkle', 18), h('span', {text: 'Make tasks'}));
    if (typeof PA.dictation?.attach === 'function') {
      PA.dictation.attach(mic, {
        onPartial: () => {},
        onFinal: text => { area.value = (area.value.trim() + (area.value.trim() ? ' ' : '') + text).slice(0, 4000); area.focus(); }});
    }
    const intro = h('div', {class: 'tk-dump'},
      h('p', {class: 'muted', style: 'margin:0 0 12px', text: 'Say or type everything on your mind, in any order. Claude turns it into tasks you check before anything is saved.'}),
      area, h('div', {class: 'tk-dumpbar'}, mic, go));
    async function run() {
      const text = area.value.trim();
      if (!text) { PA.toast('Type or say a few things first.'); PA.sound?.('error'); PA.fx?.shake(area); area.focus(); return; }
      PA.dictation?.stop?.();
      go.disabled = true;
      box.replaceChildren(h('div', {class: 'tk-busy'}, h('span', {class: 'spin'}), h('span', {text: 'Sorting your thoughts…'})));
      let items;
      try { items = validDump(await PA.ai.json(dumpPrompt(text))); }
      catch (e) { if (box.isConnected) { box.replaceChildren(h('p', {class: 'err', text: PA.ai.errText(e)})); go.disabled = false; } return; }
      if (!box.isConnected) return;
      go.disabled = false;
      if (!items.length) { box.replaceChildren(h('p', {class: 'err', text: 'Claude found no tasks in that. Try listing a few things to do.'})); return; }
      review(text, items);
    }
    function review(text, items) {
      const rows = items.map((it, i) => {
        const cb = h('input', {type: 'checkbox', checked: true, attrs: {'aria-label': 'Add task ' + (i + 1)}});
        const ttl = h('textarea', {value: it.title, maxLength: 200, rows: 1, attrs: {'aria-label': 'Task ' + (i + 1) + ' title'},
          onkeydown: e => { if (e.key === 'Enter') e.preventDefault(); }, oninput: () => { ttl.value = ttl.value.replace(/\s*\n\s*/g, ' '); fit(ttl); }});
        const li = h('li', {}, h('label', {class: 'tk-cb'}, cb), h('div', {class: 'grow'}, ttl, chips(it).length ? h('div', {class: 'tk-meta'}, chips(it)) : null));
        cb.onchange = () => { li.classList.toggle('off', !cb.checked); count(); };
        return {it, cb, ttl, li};
      });
      const add = h('button', {type: 'button', class: 'primary', onclick: () => {
        const pick = rows.filter(r => r.cb.checked && r.ttl.value.trim());
        if (!pick.length) { PA.toast('Tick at least one task.'); return; }
        pick.forEach(r => addTask({...r.it, title: r.ttl.value}));
        PA.sound?.('add');
        m.close();
        PA.toast('Added ' + pick.length + (pick.length === 1 ? ' task.' : ' tasks.'));
      }});
      const count = () => { const n = rows.filter(r => r.cb.checked).length; add.textContent = n ? 'Add ' + n + (n === 1 ? ' task' : ' tasks') : 'Add tasks'; add.disabled = !n; };
      count();
      m.body.replaceChildren(m.body.firstChild,
        h('p', {class: 'muted', style: 'margin:0', text: 'Check each one. Untick what you do not want and tap a title to change it. Nothing is saved until you add them.'}),
        h('ul', {class: 'tk-rv'}, rows.map(r => r.li)),
        h('div', {class: 'tk-foot', style: 'display:grid;gap:8px'}, add,
          h('button', {type: 'button', class: 'ghost', text: 'Start over', onclick: () => brainDump(text)})));
      rows.forEach(r => fit(r.ttl));
      add.focus();
    }
    const fit = el => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; };
    const m = PA.modal(h('h3', {text: 'Brain dump'}), intro, box);
    setTimeout(() => area.focus(), 50);
  }

  /* ---------- edit sheet ---------- */
  const localIso = d => D.ymd(d) + 'T' + D.hm(d) + ':00';
  // next `n` free slots that fit `est` minutes: today forward, up to 7 days, 08:00-21:00, one per gap, start rounded up to 5 min
  function nextSlots(events, est, n) {
    const out = [], now = new Date();
    for (let i = 0; i < 7 && out.length < n; i++) {
      const day = D.addDays(PA.today(), i);
      for (const g of PA.freeSlots(events, day, est, {from: '08:00', to: '21:00', after: i ? undefined : now})) {
        const start = new Date(Math.ceil(g.start / 300000) * 300000), end = new Date(+start + est * 60000);
        if (end <= g.end && out.length < n) out.push({day, start, end});
      }
    }
    return out;
  }
  const EST_CHIPS = [[15, '15 min'], [30, '30 min'], [60, '1 h'], [120, '2 h']];

  function editTask(id, draft) {
    const t = PA.store.get(LIST, id);
    if (!t) return;
    const d = draft || {title: t.title, notes: t.notes || '', due: t.due || '', time: t.time || '', priority: t.priority || 'normal', repeat: t.repeat || '', tag: t.tag || '', est: t.estimate ? fmtEst(t.estimate) : ''};
    const f = (label, el) => h('label', {class: 'tk-f'}, h('span', {text: label}), el);
    const opts = (list, cur) => list.map(([v, l]) => h('option', {value: v, text: l, selected: cur === v}));
    const title = h('input', {type: 'text', value: d.title, maxLength: 200});
    const notes = h('textarea', {value: d.notes, maxLength: 2000, rows: 2});
    const due = h('input', {type: 'date', value: d.due});
    const time = h('input', {type: 'time', value: d.time});
    let priority = Object.hasOwn(PRI, d.priority) ? d.priority : 'normal';
    const priBtns = [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']].map(([v, l]) => h('button', {type: 'button', text: l, attrs: {'aria-pressed': String(v === priority)},
      onclick: () => { priority = v; priBtns.forEach(b => b.setAttribute('aria-pressed', String(b.textContent === l))); }}));
    const rep = h('select', {}, ...opts([['', 'Never'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly'], ['monthly', 'Monthly']], d.repeat));
    const tag = h('input', {type: 'text', value: d.tag, maxLength: 20, placeholder: 'home, school'});
    const est = h('input', {type: 'text', value: d.est, maxLength: 12, placeholder: 'Other, e.g. 45 min', attrs: {'aria-label': 'Estimate'}});
    const estBtns = EST_CHIPS.map(([n, l]) => h('button', {type: 'button', text: l, attrs: {'aria-pressed': 'false', 'data-min': n},
      onclick: () => { est.value = parseEst(est.value) === n ? '' : fmtEst(n); syncEst(); }}));
    const syncEst = () => { const v = parseEst(est.value); estBtns.forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.min === v))); };
    est.oninput = syncEst; syncEst();
    const raw = () => ({title: title.value, notes: notes.value, due: due.value, time: time.value, priority, repeat: rep.value, tag: tag.value, est: est.value});
    const norm = r => ({title: r.title.trim(), notes: r.notes.trim(), due: r.due || (r.repeat ? PA.today() : ''), time: r.time, priority: r.priority, repeat: r.repeat,
      tag: r.tag, estimate: parseEst(r.est) ?? (t.estimate || 0)});
    // monthly: a new due date (or newly monthly) sets the day of month it sticks to
    const withAnchor = (cur, n) => n.repeat === 'monthly' && n.due && (n.due !== cur.due || cur.repeat !== 'monthly' || !cur.anchor) ? {anchor: +n.due.slice(8)} : {};
    let m;
    const save = () => {
      if (!title.value.trim()) { PA.toast('A task needs a title.'); PA.sound?.('error'); PA.fx?.shake(title); title.focus(); return; }
      if (parseEst(est.value) === null) { PA.toast('Estimate looks like 30 min, 1 h or 1 h 30 min.'); PA.sound?.('error'); PA.fx?.shake(est); est.focus(); return; }
      const cur = PA.store.get(LIST, id); if (!cur) { m.close(); return; }
      const n = norm(raw());
      PA.store.put(LIST, {...upd(cur, n), ...withAnchor(cur, n)});
      m.close();
    };

    // Schedule it: next 3 free slots -> confirm -> create_event. The confirm replaces this sheet, so unsaved fields travel in `draft`.
    const slotBox = h('div', {class: 'tk-picks', attrs: {'aria-live': 'polite'}});
    const canSchedule = typeof PA.freeSlots === 'function' && typeof PA.calendarEvents === 'function';
    const schedBtn = h('button', {type: 'button', hidden: !canSchedule, onclick: async () => {
      const mins = parseEst(est.value) || 30;
      schedBtn.disabled = true;
      slotBox.replaceChildren(h('p', {class: 'small muted', text: 'Looking at your calendar…'}));
      try {
        const slots = nextSlots(await PA.calendarEvents(), mins, 3);
        if (!slotBox.isConnected) return;
        slotBox.replaceChildren(...(slots.length ? [h('p', {class: 'small muted', style: 'margin:0 0 6px', text: 'Free for ' + fmtEst(mins) + ':'}), h('div', {class: 'row'}, slots.map(s =>
          h('button', {type: 'button', text: PA.fmtDate(s.day) + ' ' + PA.fmtTime(s.start), onclick: () => pick(s, mins)})))]
          : [h('p', {class: 'small muted', text: 'No free ' + fmtEst(mins) + ' slot in the next 7 days between ' + fmtHM('08:00') + ' and ' + fmtHM('21:00') + '.'})]));
      } catch (e) { if (slotBox.isConnected) slotBox.replaceChildren(h('p', {class: 'err', text: PA.mcp.errText(e, 'Google Calendar')})); }
      schedBtn.disabled = false;
    }}, icon('calendar-plus', 18), h('span', {text: 'Schedule it'}));
    async function pick(s, mins) {
      const r = raw(), ttl = r.title.trim() || t.title;
      if (!await PA.confirm('Add "' + ttl + '" to Google Calendar ' + PA.fmtDate(s.day) + ' ' + PA.fmtTime(s.start) + '?', 'Add to calendar')) return editTask(id, r);
      try {
        const res = await PA.mcp.call('Google Calendar', 'create_event', {summary: ttl, startTime: localIso(s.start), endTime: localIso(s.end)});
        const cur = PA.store.get(LIST, id);
        if (cur) PA.store.put(LIST, upd(cur, {...norm({...r, title: ttl}), due: s.day, time: D.hm(s.start), estimate: parseEst(r.est) || mins, eventId: String(res?.id || res?.eventId || res?.event?.id || 'created')}));
        PA.toast('Added to Google Calendar.');
      } catch (e) { PA.toast(PA.mcp.errText(e, 'Google Calendar')); editTask(id, r); }
    }

    // Break it down (F2): Claude proposes 3-6 subtasks; the user ticks which to add. They get the parent's title as a #tag and a note.
    const stepBox = h('div', {class: 'tk-picks', attrs: {'aria-live': 'polite'}});
    const stepBtn = h('button', {type: 'button', hidden: true, onclick: async () => {
      const ttl = title.value.trim(); if (!ttl) { PA.toast('Add a title first.'); PA.sound?.('error'); PA.fx?.shake(title); title.focus(); return; }
      stepBtn.disabled = true;
      stepBox.replaceChildren(h('div', {class: 'tk-busy'}, h('span', {class: 'spin'}), h('span', {text: 'Claude is thinking…'})));
      try {
        const steps = validSteps(await PA.ai.json(stepsPrompt(ttl, notes.value)), ttl);
        if (!stepBox.isConnected) return;
        if (!steps.length) { stepBox.replaceChildren(h('p', {class: 'err', text: 'Claude gave no usable subtasks. Try again.'})); }
        else {
          const ptag = slug(ttl) || norm(raw()).tag || '';
          const boxes = steps.map(() => h('input', {type: 'checkbox', checked: true}));
          const addBtn = h('button', {type: 'button', class: 'primary', onclick: () => {
            const pickd = steps.filter((_, i) => boxes[i].checked);
            if (!pickd.length) { PA.toast('Tick at least one subtask.'); return; }
            const base = norm(raw());
            pickd.forEach(x => addTask({title: x, notes: 'Part of: ' + ttl, due: base.due, priority: 'normal', tag: ptag}));
            PA.sound?.('add');
            stepBox.replaceChildren(h('p', {class: 'small', role: 'status', text: 'Added ' + pickd.length + (pickd.length === 1 ? ' subtask' : ' subtasks') + (ptag ? ' tagged #' + ptag + '.' : '.')}));
          }});
          const count = () => { const n = boxes.filter(b => b.checked).length; addBtn.textContent = 'Add ' + n + (n === 1 ? ' subtask' : ' subtasks'); addBtn.disabled = !n; };
          boxes.forEach(b => { b.onchange = count; }); count();
          stepBox.replaceChildren(
            h('p', {class: 'small muted', style: 'margin:0', text: 'Pick the subtasks to add' + (ptag ? ' as #' + ptag : '') + '.'}),
            h('ul', {class: 'list'}, steps.map((x, i) => h('li', {style: 'padding:0;min-height:0'}, h('label', {class: 'tk-pick'}, boxes[i], h('span', {text: x}))))),
            addBtn);
          stepBox.scrollIntoView?.({block: 'center', behavior: 'smooth'});
        }
      } catch (e) { if (stepBox.isConnected) stepBox.replaceChildren(h('p', {class: 'err', text: PA.ai.errText(e)})); }
      stepBtn.disabled = false;
    }}, icon('list-checks', 18), h('span', {text: 'Break it down'}));
    PA.ai.available().then(ok => { stepBtn.hidden = !ok; }, () => {});

    m = PA.modal(
      h('h3', {text: 'Edit task'}),
      h('form', {onsubmit: e => { e.preventDefault(); save(); }},
        f('Title', title), f('Notes', notes),
        h('div', {class: 'tk-2'}, f('Due date', due), f('Time', time)),
        h('div', {class: 'tk-f', role: 'group', attrs: {'aria-labelledby': 'tk-pri-l'}}, h('span', {id: 'tk-pri-l', text: 'Priority'}), h('div', {class: 'seg tk-seg'}, priBtns)),
        h('div', {class: 'tk-2'}, f('Repeat', rep), f('Tag', tag)),
        h('div', {class: 'tk-f', role: 'group', attrs: {'aria-labelledby': 'tk-est-l'}}, h('span', {id: 'tk-est-l', text: 'Estimate'}), h('div', {class: 'tk-ests'}, estBtns, est)),
        t.eventId ? h('p', {class: 'small muted', text: 'On your Google Calendar.'}) : null,
        h('div', {class: 'tk-help'}, h('h4', {}, icon('sparkle', 16), h('span', {text: 'Plan it'})),
          h('div', {class: 'row'}, schedBtn, stepBtn), slotBox, stepBox),
        h('button', {class: 'ghost tk-del', type: 'button', style: 'color:var(--dangerx)', onclick: async () => {
          if (!await PA.confirm('Delete "' + t.title + '" from your tasks?', 'Delete')) return editTask(id, raw());
          const cur = PA.store.get(LIST, id); if (cur) remove(cur);
        }}, icon('trash', 18), h('span', {text: 'Delete'})),
        h('div', {class: 'tk-foot'}, h('button', {class: 'primary', type: 'submit', text: 'Save'}))));
  }

  /* ---------- quick add ---------- */
  // each parsed field is a removable chip; removing it keeps its words in the title and drops that field
  const CHIP_IC = {due: 'calendar', time: 'clock', repeat: 'repeat', priority: 'flag', tag: 'tag', estimate: 'clock'};
  const HINT = 'No date yet. Try "tomorrow", "fri", "at 5pm", "~30m", "!" (high priority) or "#tag".';
  function updateChip() {
    const raw = input.value, p = parseQuick(raw, new Date(), skipped), kids = [];
    if (!raw.trim()) skipped = new Set();
    const chip = (field, label, what) => h('button', {type: 'button', class: 'chip tk-pchip', attrs: {'aria-label': 'Remove ' + what + ' (' + label + ') and keep the words in the title'},
      onclick: () => { skipped.add(field); updateChip(); input.focus(); }}, icon(CHIP_IC[field], 15), h('span', {text: label}), icon('x', 13));
    if (p.due) { const l = dueLabel({due: p.due}); kids.push(chip('due', 'Due ' + (/^(Today|Tomorrow)$/.test(l) ? l.toLowerCase() : l), 'date')); }
    if (p.time) kids.push(chip('time', 'At ' + fmtHM(p.time), 'time'));
    if (p.repeat) kids.push(chip('repeat', REPEAT_TXT[p.repeat], 'repeat'));
    if (p.priority !== 'normal') kids.push(chip('priority', p.priority === 'high' ? 'High priority' : 'Low priority', 'priority'));
    if (p.tag) kids.push(chip('tag', '#' + p.tag, 'tag'));
    if (p.estimate) kids.push(chip('estimate', fmtEst(p.estimate), 'estimate'));
    if (!kids.length && raw.trim()) kids.push(h('span', {class: 'muted tk-hint', text: HINT}));
    chipEl.replaceChildren(...kids);
  }
  function quickAdd(e) {
    e.preventDefault();
    if (!input.value.trim()) { input.focus(); return; }
    const p = parseQuick(input.value, new Date(), skipped), title = p.title.slice(0, 200);
    if (!title) { // only a date or time was typed: ask for the what instead of saving "tomorrow" as a task
      chipEl.replaceChildren(h('span', {class: 'tk-hint bad', text: 'Add what to do too, e.g. "call mom ' + input.value.trim().slice(0, 40) + '".'}));
      PA.sound?.('error'); PA.fx?.shake(input); input.focus(); return;
    }
    const added = addTask({...p, title});
    PA.sound?.('add');
    requestAnimationFrame(() => { const li = added && viewEl.querySelector('[data-k="' + CSS.escape(added.id + ':li') + '"]'); if (li) PA.fx?.pop(li); });
    input.value = ''; skipped = new Set(); updateChip(); input.focus();
  }

  /* ---------- header line: "5 due · 1 h 30 min planned" (calendar read only on click) ---------- */
  function renderSub(all, n) {
    const today = PA.today(), sum = all.filter(t => !t.done && t.due === today && t.estimate > 0).reduce((a, t) => a + t.estimate, 0);
    const done = doneTodayCount(all);
    const parts = [h('span', {text: n ? n + ' due' : done ? 'All clear. ' + done + ' done today.' : 'Nothing due today.'})];
    if (sum) {
      const known = calCheck && calCheck.date === today ? calCheck : null, over = known && sum > known.free;
      parts.push(h('span', {attrs: {'aria-hidden': 'true'}, text: '·'}), h('span', {class: over ? 'tk-over' : '', text: known
        ? (over ? fmtEst(sum) + ' planned, only ' + fmtEst(known.free) + ' free' : fmtEst(sum) + ' planned, ' + fmtEst(known.free) + ' free')
        : fmtEst(sum) + ' planned'}));
      if (typeof PA.freeSlots === 'function' && typeof PA.calendarEvents === 'function') parts.push(h('button', {class: 'ghost', type: 'button',
        text: known ? 'Check again' : 'Check calendar', attrs: {'data-k': 'load:check'}, onclick: async e => {
          e.target.disabled = true; e.target.textContent = 'Checking…';
          const events = await PA.calendarEvents();
          calCheck = {date: today, free: PA.freeSlots(events, today, 5, {from: '08:00', to: '21:00', after: new Date()}).reduce((a, g) => a + Math.round((g.end - g.start) / 60000), 0)};
          render();
          subEl.querySelector('[data-k="load:check"]')?.focus();
        }}));
    }
    subEl.replaceChildren(...parts);
  }

  /* ---------- nudge: a timed task due within the hour (reads only) ---------- */
  function renderNudge(all = PA.store.all(LIST)) {
    const now = Date.now(), today = PA.today();
    const soon = all.filter(t => !t.done && t.due === today && t.time && dueMs(t) >= now - 60000 && dueMs(t) - now <= 60 * 60000).sort(cmpPri)[0];
    if (!soon) { nudgeEl.replaceChildren(); return; }
    const mins = Math.max(0, Math.round((dueMs(soon) - now) / 60000));
    nudgeEl.replaceChildren(h('div', {class: 'tk-nudge', role: 'status'}, icon('bell', 18),
      h('span', {}, h('b', {text: soon.title}), mins ? ' is due in ' + mins + ' min' : ' is due now', '.')));
  }

  /* ---------- list ---------- */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, a) => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const k in a) (k === 'fill' || k === 'stroke') ? e.style.setProperty(k, a[k]) : e.setAttribute(k, a[k]);
    return e;
  };
  // Original 96px illustrations in the Tasks colours (--c, --ct, --cx, --con set by core.js). kind: fresh | done | search.
  function art(kind) {
    const s = svgEl('svg', {viewBox: '0 0 96 96', width: 96, height: 96, 'aria-hidden': 'true', fill: 'none', class: 'tk-art'});
    const board = () => [
      svgEl('rect', {x: 22, y: 20, width: 52, height: 62, rx: 10, fill: 'var(--ct)'}),
      svgEl('rect', {x: 36, y: 13, width: 24, height: 14, rx: 5, fill: 'var(--c)'})];
    if (kind === 'search') {
      s.append(svgEl('circle', {cx: 42, cy: 42, r: 24, fill: 'var(--ct)', stroke: 'var(--c)', 'stroke-width': 5}),
        svgEl('path', {d: 'M60 60l18 18', stroke: 'var(--c)', 'stroke-width': 8, 'stroke-linecap': 'round'}),
        svgEl('path', {d: 'M30 38h22M30 48h13', stroke: 'var(--cx)', 'stroke-width': 3, 'stroke-linecap': 'round'}),
        svgEl('circle', {cx: 76, cy: 16, r: 3.5, fill: 'var(--cx)', opacity: '.6'}),
        svgEl('circle', {cx: 14, cy: 78, r: 2.5, fill: 'var(--c)', opacity: '.6'}));
      return s;
    }
    s.append(...board());
    if (kind === 'done') {
      s.append(svgEl('path', {d: 'M33 47l8 8 15-16', stroke: 'var(--c)', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'}),
        svgEl('circle', {cx: 80, cy: 24, r: 8, fill: 'var(--c)', opacity: '.9'}),
        svgEl('path', {d: 'M80 8v4M80 36v4M64 24h4M92 24h4M68 12l3 3M89 33l3 3M92 12l-3 3', stroke: 'var(--cx)', 'stroke-width': 2.5, 'stroke-linecap': 'round'}));
    } else {
      s.append(svgEl('path', {d: 'M32 44h30M32 54h20M32 64h26', stroke: 'var(--cx)', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: '.5'}),
        svgEl('path', {d: 'M80 10v12M74 16h12', stroke: 'var(--cx)', 'stroke-width': 3, 'stroke-linecap': 'round'}),
        svgEl('circle', {cx: 14, cy: 72, r: 3, fill: 'var(--c)', opacity: '.6'}));
    }
    return s;
  }
  const emptyState = (kind, title, sub) => h('div', {class: 'empty card tk-empty', onclick: kind === 'search' ? null : () => input.focus()}, art(kind), h('h3', {text: title}), h('p', {text: sub}));
  const section = (title, items, total, cls, action) => h('section', {class: 'tk-sec', attrs: {'aria-label': title}},
    h('div', {class: 'tk-lh' + (cls ? ' ' + cls : '')}, h('h3', {class: 'tk-label' + (cls ? ' ' + cls : '')}, h('span', {text: title}), h('span', {class: 'tk-n', text: String(total)})), action || null),
    h('ul', {class: 'list tk-ul'}, items.map(t => row(t, title === 'Today' || title === 'Tomorrow'))));

  function render() {
    lastRender = Date.now(); lastDay = PA.today();
    const act = document.activeElement, inList = listEl.contains(act);
    const focusKey = viewEl.contains(act) ? act.getAttribute('data-k') : null;
    const cbs = () => [...listEl.querySelectorAll('input[type=checkbox][data-k]')].filter(x => x.getClientRects().length);
    const focusIdx = inList && act.matches('input[type=checkbox]') ? cbs().indexOf(act) : -1;
    const all = PA.store.all(LIST), today = lastDay;
    const tags = [...new Set(all.map(t => t.tag).filter(Boolean))].sort();
    if (tagFilter && !tags.includes(tagFilter)) tagFilter = '';
    const mk = (val, label) => h('button', {type: 'button', class: 'tk-tagbtn' + (tagFilter === val ? ' primary' : ''), text: label, attrs: {'aria-pressed': String(tagFilter === val), 'data-k': 'tag:' + val},
      onclick: () => { tagFilter = val; limit = 50; render(); }});
    tagEl.replaceChildren(...(tags.length >= 3 || tagFilter ? [mk('', 'All'), ...tags.map(x => mk(x, '#' + x))] : []));

    const q = search.trim().toLowerCase();
    const vis = all.filter(t => (!tagFilter || t.tag === tagFilter) && (!q || (t.title + ' ' + (t.notes || '') + ' ' + (t.tag || '')).toLowerCase().includes(q)));
    const open = vis.filter(t => !t.done), tomorrow = D.addDays(today, 1), week = D.addDays(today, 7);
    const groups = [
      ['Overdue', open.filter(t => t.due && t.due < today).sort(cmpDate), 'over'],
      ['Today', open.filter(t => t.due === today).sort(cmpPri)],
      ['Tomorrow', open.filter(t => t.due === tomorrow).sort(cmpPri)],
      ['This week', open.filter(t => t.due > tomorrow && t.due <= week).sort(cmpDate)],
      ['Later', open.filter(t => t.due > week).sort(cmpDate)],
      ['No date', open.filter(t => !t.due).sort(cmpPri)],
    ].filter(g => g[1].length);
    const doneAll = all.filter(t => t.done), done = vis.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 30);
    // cap the rows we build (r6-perf #5): the first `limit` open tasks, then "Show more"
    let left = limit;
    const secs = [];
    for (const [title, items, cls] of groups) {
      if (left <= 0) break;
      const shown = items.slice(0, left); left -= shown.length;
      secs.push(section(title, shown, items.length, cls, cls === 'over' ? h('button', {type: 'button', class: 'ghost', text: 'Move to today', attrs: {'data-k': 'move-overdue'}, onclick: moveOverdue}) : null));
    }
    const hiddenN = open.length - Math.min(open.length, limit);
    if (done.length && hiddenN === 0) secs.push(h('details', {class: 'tk-done', open: doneOpen, ontoggle: e => { doneOpen = e.target.open; }},
      h('summary', {}, h('span', {class: 'tk-label'}, h('span', {text: 'Completed'}), h('span', {class: 'tk-n', text: String(done.length)})), icon('chevron-down', 18)),
      h('ul', {class: 'list tk-ul'}, done.map(t => row(t))),
      h('button', {type: 'button', class: 'danger tk-clear', text: 'Clear completed', onclick: async () => {
        if (!await PA.confirm('Delete all ' + doneAll.length + ' completed tasks?', 'Delete all')) return;
        const gone = PA.store.all(LIST).filter(t => t.done);
        gone.forEach(t => PA.store.del(LIST, t.id));
        PA.sound?.('delete');
        pushUndo('Cleared ' + gone.length + (gone.length === 1 ? ' completed task' : ' completed tasks'), () => gone.forEach(t => PA.store.put(LIST, t)));
      }})));
    const kids = [];
    const anyOpen = all.some(t => !t.done);
    if (!groups.length) kids.push(!all.length ? emptyState('fresh', 'All clear', 'Nothing on your plate. Type a task above, or tap Brain dump to empty your head.')
      : (q || tagFilter) && (anyOpen || !doneAll.length || !done.length) ? emptyState('search', 'Nothing matches', 'Try a different search or tag.')
      : emptyState('done', 'All clear', 'Everything is done. Enjoy the quiet.'));
    if (secs.length) kids.push(h('div', {class: 'card tk-list'}, secs));
    if (hiddenN > 0) kids.push(h('button', {type: 'button', class: 'tk-more', text: 'Show ' + Math.min(hiddenN, 100) + ' more (' + hiddenN + ' hidden)', attrs: {'data-k': 'more'},
      onclick: () => { limit += 100; render(); }}));
    listEl.replaceChildren(...kids);

    if (focusKey) {
      const back = viewEl.querySelector('[data-k="' + CSS.escape(focusKey) + '"]');
      if (back) back.focus();
      if (document.activeElement !== back && focusIdx >= 0) { const c = cbs(); (c[Math.min(focusIdx, c.length - 1)] || input).focus(); } // the completed row left: next row (r6 bug 11)
    }
    renderSub(all, dueNow(all).length);
    renderNudge(all);
  }

  PA.register({
    id: 'tasks', label: 'Tasks', order: 20,
    mount(el) {
      viewEl = el;
      if (!document.getElementById('tk-style')) document.head.append(h('style', {id: 'tk-style', text: TK_CSS}));
      input = h('input', {type: 'text', placeholder: 'Add a task, e.g. call mom tomorrow 5pm', maxLength: 200, autocomplete: 'off', enterKeyHint: 'done',
        attrs: {'aria-label': 'New task', 'aria-describedby': 'tasks-chip'}, oninput: updateChip});
      const mic = h('button', {type: 'button', class: 'icon tk-mic', hidden: true}, icon('mic', 20));
      if (typeof PA.dictation?.attach === 'function') {
        PA.dictation.attach(mic, {
          onPartial: text => chipEl.replaceChildren(h('span', {class: 'muted', text: String(text).slice(0, 200)})),
          onFinal: text => { input.value = (input.value + ' ' + text).trim().slice(0, 200); updateChip(); input.focus(); }});
      }
      chipEl = h('div', {id: 'tasks-chip', class: 'row small tk-chips', attrs: {'aria-live': 'polite'}});
      nudgeEl = h('div'); undoEl = h('div', {attrs: {'aria-live': 'polite'}});
      subEl = h('p', {class: 'tk-sub'});
      tagEl = h('div', {class: 'tk-tags', role: 'group', attrs: {'aria-label': 'Filter by tag'}});
      listEl = h('div');
      const runSearch = PA.debounce(() => { limit = 50; render(); }, 120);
      findInput = h('input', {type: 'search', placeholder: 'Search tasks', attrs: {'aria-label': 'Search tasks'}, oninput: e => { search = e.target.value; runSearch(); },
        onkeydown: e => { if (e.key === 'Escape' && search) { e.preventDefault(); findInput.value = search = ''; render(); } }});
      findEl = h('div', {class: 'tk-find', hidden: true}, findInput);
      findBtn = h('button', {type: 'button', class: 'icon', attrs: {'aria-label': 'Search tasks', 'aria-expanded': 'false', 'aria-controls': 'tk-find'}, onclick: () => {
        const opening = findEl.hidden;
        findEl.hidden = !opening; findBtn.setAttribute('aria-expanded', String(opening)); findBtn.setAttribute('aria-pressed', String(opening));
        if (opening) findInput.focus();
        else if (search) { findInput.value = search = ''; render(); }
      }}, icon('search', 20));
      findEl.id = 'tk-find';
      dumpBtn = h('button', {type: 'button', class: 'tk-dumpbtn', hidden: true, attrs: {'aria-label': 'Brain dump'}, onclick: () => brainDump()}, icon('sparkle', 18), h('span', {text: 'Brain dump'}));
      PA.ai.available().then(ok => { dumpBtn.hidden = !ok; }, () => {});
      el.append(h('div', {class: 'tk-wrap'},
        h('div', {class: 'head tk-head'}, h('div', {class: 'tk-ht'}, h('h2', {text: 'Tasks'}), subEl), h('div', {class: 'tk-tools'}, dumpBtn, findBtn)),
        h('form', {class: 'tk-add', onsubmit: quickAdd}, icon('plus', 22), input, mic, h('button', {class: 'primary', type: 'submit', text: 'Add'})),
        chipEl, findEl, tagEl, nudgeEl, undoEl, listEl));
      lazyRender = PA.lazy('tasks', render);
      PA.store.on(LIST, () => { lazyRender(); PA.refreshBadges(); PA.emit('tasks:changed'); }); // fires on every change incl. first cloud load
      // midnight rollover and the "due within the hour" nudge: once a minute, and when the app comes back to the front
      const tick = () => {
        if (PA.today() !== lastDay) { lazyRender(); PA.refreshBadges(); }
        else if (PA.isActive('tasks')) renderNudge();
      };
      setInterval(tick, 60000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
      render();
    },
    // the store listener keeps the list current (PA.lazy); re-render here only for a new day or minute-level labels
    show() { if (PA.today() !== lastDay || Date.now() - lastRender > 60000) render(); },
    badge() { return dueNow().length || null; },
    _test: {parseQuick, nextDue, addMonths, parseEst, fmtEst, validSteps, validDump, dumpPrompt, stepsPrompt, doneTodayCount},
  });
}
