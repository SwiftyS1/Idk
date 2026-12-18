/* Calendar: week agenda (7-column grid on desktop), day timeline, add event, focus time, "Prep me" meeting prep. */
{
  'use strict';
  const h = PA.h;
  const SERVER = 'Google Calendar';
  const NO_MCP = 'Google Calendar is not connected. Open this app on claude.ai with Google Calendar connected, then reload.';
  const FRESH_MS = 2 * 60 * 1000;
  const T0 = 7, T1 = 23, HOUR_PX = 48, MIN_BLOCK = 44;   // day timeline: 7:00 AM to 11:00 PM
  const WIDE = '(min-width:1024px)';

  let events = null, loadedAt = null, busy = false, err = '', noMcp = false, calTz = '';
  let winStart = '', winEnd = '';           // the days the last good load covered
  let mode = 'week', dayStr = PA.today();
  let root, headP, bodyEl, aiBox, stripEl, nextEl, rangeEl, wideMQ;

  /* ---------- helpers ---------- */
  const hm = d => PA.fmtTime(d);
  const fmtHM = s => PA.date.fmtHM(s);
  const pad = n => PA.date.pad2(n);
  const localIso = d => `${PA.dateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  const deviceTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };
  const link = (url, text) => { const u = PA.safeUrl(url); return u ? h('a', {href: u, target: '_blank', rel: 'noopener', text}) : null; };
  const wd = s => PA.parseDate(s).toLocaleDateString(undefined, {weekday: 'short'});
  const dayName = s => {
    const t = PA.today();
    if (s === t) return 'Today';
    if (s === PA.addDays(t, 1)) return 'Tomorrow';
    return PA.parseDate(s).toLocaleDateString(undefined, {weekday: 'long'});
  };
  const dayShort = s => s === PA.today() ? 'Today' : s === PA.addDays(PA.today(), 1) ? 'Tomorrow' : PA.fmtDate(s);
  const lastDay = e => PA.dateStr(new Date(+e.end - 1));       // the local day an event's end falls on
  const firstDay = e => PA.dateStr(e.start);
  // "9:00 AM to 10:00 AM"; other days get a weekday: "Thu 10:00 PM to Fri 6:00 AM"
  function whenText(e) {
    if (e.allDay) return e.total > 1 ? `All day · day ${e.n} of ${e.total}` : 'All day';
    const sd = firstDay(e), ed = lastDay(e);
    return `${sd === e.day ? '' : wd(sd) + ' '}${hm(e.start)} to ${ed === e.day ? '' : wd(ed) + ' '}${hm(e.end)}`;
  }
  // the whole event, for the details sheet
  function fullWhen(e) {
    if (e.allDay) return e.total > 1 ? `${PA.fmtDate(e.first)} to ${PA.fmtDate(e.lastDay)}, all day` : `${PA.fmtDate(e.day)}, all day`;
    const sd = firstDay(e), ed = lastDay(e);
    return sd === ed ? `${PA.fmtDate(sd)}, ${hm(e.start)} to ${hm(e.end)}` : `${PA.fmtDate(sd)}, ${hm(e.start)} to ${PA.fmtDate(ed)}, ${hm(e.end)}`;
  }
  // the short left-hand time: the start, or "Until 6:00 AM" for a day that an event runs into
  function timeCol(e) {
    if (e.allDay) return 'All day';
    const sd = firstDay(e), ed = lastDay(e);
    if (sd < e.day) return ed > e.day ? 'All day' : `Until ${hm(e.end)}`;
    return hm(e.start);
  }
  const forDay = s => (events || []).filter(e => e.day === s);
  const inMins = d => Math.round((d - Date.now()) / 60000);
  const untilText = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`;
  const nextEvent = () => (events || []).filter(e => !e.allDay && !e.free && e.start > Date.now()).sort((a, b) => a.start - b.start)[0];
  const covered = s => !!winStart && s >= winStart && s <= winEnd;
  const weekDays = () => Array.from({length: 7}, (_, i) => PA.addDays(PA.today(), i));
  const colorOf = e => 'cal-c' + (e.cal || 0);
  const busyEvents = () => (events || []).filter(e => !e.free);

  /* ---------- styles (scoped with cal-) ---------- */
  const CSS = `
#view-calendar{--c:var(--rose);--ct:var(--rose-t);--cx:var(--rose-x);--con:var(--rose-on)}
.cal-c0{--ev:#3d6bff;--evt:light-dark(#eaf0ff,#1a2340);--evx:light-dark(#2f56e0,#9bb0ff)}
.cal-c1{--ev:#0f9f8f;--evt:light-dark(#e2f6f3,#12302c);--evx:light-dark(#0b7468,#3fd1bf)}
.cal-c2{--ev:#e0742a;--evt:light-dark(#fff0e5,#3a2416);--evx:light-dark(#b24a08,#ff9d5c)}
.cal-c3{--ev:#8a5ae0;--evt:light-dark(#f0eaff,#2a2046);--evx:light-dark(#6a3fc4,#c2a6ff)}
.cal-c4{--ev:#1e9e5a;--evt:light-dark(#e3f5ea,#15301f);--evx:light-dark(#146f3f,#4fd08a)}
#view-calendar>.head{margin-bottom:12px;flex-wrap:nowrap;align-items:flex-start}
#view-calendar>.head>div:first-child{min-width:0;flex:1}
.cal-acts{display:flex;align-items:center;gap:8px}
.cal-stale{min-height:44px;padding:0 8px;font-size:15px}
#view-calendar>.head>div:first-child>p{overflow-wrap:normal}
@media(max-width:260px){#view-calendar>.head{flex-wrap:wrap}#view-calendar>.head>div:first-child{flex:1 1 100%}}
.cal-prepbox .cal-showall{min-height:44px;margin:4px 0 0}
.cal-acts .primary{gap:8px}
.cal-menuwrap{position:relative}
.cal-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:30;min-width:210px;padding:6px;border-radius:var(--r2);background:var(--card);box-shadow:var(--sh2),0 0 0 1px var(--line);display:grid;gap:2px}
.cal-menu[hidden]{display:none}
.cal-menu button{display:flex;align-items:center;gap:10px;justify-content:flex-start;width:100%;min-height:44px;padding:0 12px;border-radius:12px;background:none;box-shadow:none;color:var(--ink);font-weight:600;text-align:left}
.cal-menu button:hover,.cal-menu button:focus-visible{background:var(--ct);color:var(--cx)}
.cal-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 14px}
@media(max-width:260px){.cal-top{flex-wrap:wrap}.cal-top .seg{width:100%}.cal-top .seg>button{flex:1 1 0}}
.cal-range{color:var(--muted);font-size:14px;font-weight:600}
.cal-strip{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin:0 0 18px}
.cal-pill{flex-direction:column;gap:3px;height:auto;min-height:64px;padding:8px 0;border-radius:18px;background:var(--card);box-shadow:var(--sh1),var(--sh1b);color:var(--ink);position:relative}
.cal-pill:hover{background:var(--card);box-shadow:var(--sh1),inset 0 0 0 1.5px var(--cx)}
.cal-pill .wd{font-size:12px;font-weight:600;color:var(--muted)}
.cal-pill .dn{font-size:19px;font-weight:800;line-height:1}
.cal-pill .dt{width:6px;height:6px;border-radius:50%;background:transparent}
.cal-pill.has .dt{background:var(--cx)}
.cal-pill.today .dn{color:var(--cx)}
.cal-pill.today:not(.sel){box-shadow:inset 0 0 0 2px var(--c)}
.cal-pill.sel,.cal-pill.sel:hover,button.cal-pill.sel[aria-pressed=true]{background:var(--c);color:var(--con);box-shadow:var(--sh2)}
.cal-pill.sel .wd,.cal-pill.sel .dn{color:var(--con)}
.cal-pill.sel.has .dt{background:var(--con)}
.cal-day{margin:0 0 20px;scroll-margin-top:12px;border-radius:var(--r3);transition:box-shadow .3s var(--ease)}
.cal-day.flash,.cal-col.flash{box-shadow:0 0 0 3px var(--ct)}
.cal-day>h3{display:flex;align-items:baseline;gap:8px;margin:0 2px 8px;font-size:17px;font-weight:800}
.cal-day>h3 .muted{font-size:14px;font-weight:600}
.cal-day.is-today>h3{color:var(--cx)}
.cal-rows{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.cal-row{display:grid;grid-template-columns:88px 1fr;gap:10px;align-items:start;animation:calin .28s var(--ease) both;animation-delay:calc(var(--i,0)*30ms)}
@keyframes calin{from{opacity:0;transform:translateY(8px)}}
.cal-time{padding-top:13px;text-align:right;font-size:13px;font-weight:600;color:var(--muted);white-space:nowrap;line-height:1.3;font-variant-numeric:tabular-nums}
.cal-ev{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:3px;width:100%;height:auto;min-height:56px;padding:10px 14px 10px 16px;border-radius:14px;text-align:left;white-space:normal;overflow-wrap:anywhere;
  background:var(--evt);color:var(--ink);box-shadow:inset 4px 0 0 var(--ev);font-weight:500}
.cal-ev:hover{background:var(--evt);box-shadow:inset 4px 0 0 var(--ev),inset 0 0 0 1.5px var(--ev)}
.cal-ev strong{font-size:16px;font-weight:700;line-height:1.25}
.cal-row.is-free .cal-ev,.cal-card.is-free{background:transparent;box-shadow:inset 0 0 0 1.5px var(--line),inset 4px 0 0 var(--ev);border-style:dashed}
.cal-meta{display:inline-flex;align-items:center;flex-wrap:wrap;gap:4px 8px;font-size:13px;color:var(--muted);line-height:1.3}
.cal-meta span{display:inline-flex;align-items:center;gap:4px}
.cal-meta svg{flex:none}
.cal-now{display:flex;align-items:center;gap:8px;color:var(--dangerx);font-size:12px;font-weight:700;margin:2px 0}
.cal-now::before{content:"";width:10px;height:10px;border-radius:50%;background:var(--danger);flex:none}
.cal-now::after{content:"";flex:1;height:2px;background:var(--danger);border-radius:2px}
.cal-free{display:flex;align-items:center;gap:10px;margin:0;padding:12px 16px;min-height:44px;border-radius:14px;border:1.5px dashed var(--line);color:var(--muted);font-weight:600;font-size:14px}
.cal-gap{margin:0 0 20px}
.cal-empty{margin:0 0 14px;padding:26px 20px 24px;gap:10px;border-radius:var(--r3);box-shadow:var(--sh1),var(--sh1b)}
.cal-empty h3{display:block;font-size:20px;margin-top:4px;color:var(--ink)}
.cal-empty p{margin:0;max-width:30ch}
.cal-empty .err{width:100%;margin:6px 0 0;text-align:left;align-items:center}
.cal-empty .err svg{width:18px;height:18px;flex:none}
.cal-empty .err button{white-space:nowrap;flex:none}
.cal-art{margin-bottom:2px;animation:calfloat 5s ease-in-out infinite}
@keyframes calfloat{50%{transform:translateY(-4px)}}
@media (prefers-reduced-motion:reduce){.cal-art{animation:none}.cal-row{animation:none}}
.cal-nav{display:flex;align-items:center;justify-content:center;gap:8px;margin:0 0 14px}
.cal-nav strong{min-width:150px;text-align:center;font-size:17px}
.cal-tl{background:var(--card);border-radius:var(--r3);padding:14px 12px 14px 0;box-shadow:var(--sh1),var(--sh1b);overflow:hidden}
.cal-hl{position:absolute;left:0;right:0;border-top:1px solid var(--line)}
.cal-hlab{position:absolute;left:-52px;width:44px;text-align:right;font-size:12px;color:var(--muted);font-weight:600}
.cal-blk{position:absolute;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:1px;padding:6px 10px 6px 12px;border-radius:12px;overflow:hidden;
  background:var(--evt);color:var(--ink);box-shadow:inset 4px 0 0 var(--ev),0 0 0 2px var(--card);font-size:13px;line-height:1.25;text-align:left;font-weight:500;height:auto}
.cal-blk:hover{background:var(--evt);box-shadow:inset 4px 0 0 var(--ev),0 0 0 2px var(--card),inset 0 0 0 1.5px var(--ev)}
.cal-blk.is-free{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--ev)}
.cal-blk strong{font-size:14px;font-weight:700;max-width:100%}
.cal-nowline{position:absolute;left:-5px;right:0;height:0;border-top:2px solid var(--danger);pointer-events:none;z-index:2}
.cal-nowline::before{content:"";position:absolute;left:-3px;top:-6px;width:10px;height:10px;border-radius:50%;background:var(--danger)}
.cal-sk{display:grid;gap:10px}
.cal-sk .skeleton{height:56px;border-radius:16px}
.cal-sk .skeleton.s{height:64px;border-radius:18px}
.cal-info{display:grid;grid-template-columns:36px 1fr;gap:12px;align-items:center;min-height:44px}
.cal-info .ic{width:36px;height:36px}
.cal-info p{margin:0;overflow-wrap:anywhere}
.cal-det{border-radius:var(--r2);padding:14px 16px;background:var(--evt);box-shadow:inset 4px 0 0 var(--ev);margin-bottom:12px;display:grid;gap:4px}
.cal-today-ev{display:grid;grid-template-columns:auto 1fr;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line);min-height:48px}
.cal-today-ev:last-of-type{border-bottom:0}
.cal-chip{display:inline-flex;align-items:center;justify-content:center;min-width:72px;padding:4px 10px;border-radius:999px;background:var(--evt);color:var(--evx);font-size:13px;font-weight:700;white-space:nowrap}
.cal-next{display:grid;gap:4px;margin:6px 0 10px;padding:14px 16px;border-radius:var(--r2);background:var(--evt);box-shadow:inset 4px 0 0 var(--ev)}
.cal-next .cal-nl{font-size:12px;font-weight:700;color:var(--evx)}
.cal-next strong{font-size:17px}
.cal-nextcard{display:grid;gap:6px;margin:0 0 16px;padding:14px 16px 14px 18px;border-radius:var(--r3);background:var(--evt);box-shadow:inset 4px 0 0 var(--ev)}
.cal-nextcard:empty{display:none}
@media (min-width:1024px){.cal-nextcard{max-width:760px}}
.cal-nextcard .cal-nl{font-size:12px;font-weight:700;letter-spacing:.02em;color:var(--evx);text-transform:uppercase}
.cal-nextcard strong{font-size:18px;line-height:1.25;overflow-wrap:anywhere}
.cal-nextcard .row{margin-top:6px;gap:8px}
.cal-nextcard button:not(.primary){background:var(--card)}
.cal-prepbox:empty{display:none}
.cal-prepbox{margin-top:10px;text-align:left}
.cal-prepbox h3{font-size:14px;margin:12px 0 4px}
.cal-prepbox .list a{overflow-wrap:anywhere}
.cal-prepbox .ai{margin:0 0 6px}
.cal-prepbox .list li{min-height:0;padding-top:6px;padding-bottom:6px}
.cal-prepbox .small.muted{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cal-lk{display:inline-flex;align-items:center;min-height:44px}
.cal-end-hint{margin:6px 0 0;font-size:13px;color:var(--cx);font-weight:600}
.cal-end-hint:empty{display:none}
.cal-wk{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:10px;align-items:start}
.cal-col{background:var(--card);border-radius:var(--r3);padding:12px 10px 12px;box-shadow:var(--sh1),var(--sh1b);min-height:220px;display:grid;gap:8px;align-content:start;scroll-margin-top:12px;transition:box-shadow .3s var(--ease)}
.cal-colh{display:flex;align-items:baseline;gap:8px;padding:0 4px 6px;border-bottom:1px solid var(--line)}
.cal-colh .wd{font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.cal-colh .dn{font-size:22px;font-weight:800;line-height:1.1;min-width:34px;height:34px;display:inline-flex;align-items:center;justify-content:center;border-radius:999px}
.cal-col.is-today .cal-colh .dn{background:var(--c);color:var(--con)}
.cal-col.is-today .cal-colh .wd{color:var(--cx)}
.cal-card{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;height:auto;min-height:44px;padding:8px 10px 8px 12px;border-radius:12px;text-align:left;white-space:normal;overflow-wrap:anywhere;
  background:var(--evt);color:var(--ink);box-shadow:inset 3px 0 0 var(--ev);font-weight:500}
.cal-card:hover{background:var(--evt);box-shadow:inset 3px 0 0 var(--ev),inset 0 0 0 1.5px var(--ev)}
.cal-card strong{font-size:13px;font-weight:700;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cal-card .t{font-size:12px;color:var(--muted);font-weight:600}
.cal-col .cal-now{margin:0}
.cal-colfree{margin:0;padding:6px 4px;color:var(--muted);font-size:13px;font-weight:600}
@media (min-width:1024px){
  .cal-wrap{max-width:1180px}
  .cal-dayview{max-width:760px;margin:0 auto}
}
@media (min-width:600px) and (max-width:1023px){.cal-wrap{max-width:720px}}
@media (max-width:420px){.cal-row{grid-template-columns:82px 1fr;gap:8px}.cal-pill .dn{font-size:17px}.cal-strip{gap:4px}.cal-time{font-size:12px}}
`;
  const NS = 'http://www.w3.org/2000/svg';
  const pinIcon = size => {   // map pin (not in icons.js)
    const svg = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false'})) svg.setAttribute(k, v);
    const path = document.createElementNS(NS, 'path'), c = document.createElementNS(NS, 'circle');
    path.setAttribute('d', 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z');
    c.setAttribute('cx', 12); c.setAttribute('cy', 9.5); c.setAttribute('r', 2.5);
    svg.append(path, c); return svg;
  };
  const ic = (n, s = 18) => n === 'pin' ? pinIcon(s) : PA.icon ? PA.icon(n, s) : '';
  // Original 96px illustrations in the Calendar colours (--c, --ct, --cx, --con set by core.js). kind: connect | free | week | error.
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, a) => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const k in a) (k === 'fill' || k === 'stroke') ? e.style.setProperty(k, a[k]) : e.setAttribute(k, a[k]);
    return e;
  };
  function calArt(kind) {
    const s = svgEl('svg', {viewBox: '0 0 96 96', width: 96, height: 96, 'aria-hidden': 'true', fill: 'none', class: 'cal-art'});
    s.append(svgEl('rect', {x: 18, y: 24, width: 60, height: 54, rx: 12, fill: 'var(--ct)'}),
      svgEl('path', {d: 'M18 38V36a12 12 0 0 1 12-12h36a12 12 0 0 1 12 12v2z', fill: 'var(--c)'}),
      svgEl('rect', {x: 30, y: 16, width: 5, height: 14, rx: 2.5, fill: 'var(--cx)'}),
      svgEl('rect', {x: 61, y: 16, width: 5, height: 14, rx: 2.5, fill: 'var(--cx)'}));
    if (kind === 'free') {
      s.append(svgEl('path', {d: 'M38 50h22v11a9 9 0 0 1-9 9h-4a9 9 0 0 1-9-9z', fill: 'var(--c)'}),
        svgEl('path', {d: 'M60 54h3a4.5 4.5 0 0 1 0 9h-3', stroke: 'var(--c)', 'stroke-width': 3}),
        svgEl('path', {d: 'M43 46c0-3 3-3 3-6M50 46c0-3 3-3 3-6', stroke: 'var(--cx)', 'stroke-width': 2, 'stroke-linecap': 'round'}),
        svgEl('path', {d: 'M33 73h34', stroke: 'var(--cx)', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: '.5'}));
    } else if (kind === 'week') {
      for (let i = 0; i < 7; i++) s.append(svgEl('circle', {cx: 28 + i * 7, cy: 56, r: 2.5, fill: 'var(--cx)', opacity: '.5'}));
      s.append(svgEl('circle', {cx: 84, cy: 14, r: 6, fill: 'var(--c)', opacity: '.9'}));
    } else if (kind === 'connect') {
      s.append(svgEl('rect', {x: 30, y: 44, width: 36, height: 26, rx: 8, stroke: 'var(--c)', 'stroke-width': 2.5, 'stroke-dasharray': '4 4'}),
        svgEl('path', {d: 'M48 50v14M41 57h14', stroke: 'var(--c)', 'stroke-width': 3.5, 'stroke-linecap': 'round'}));
    } else {
      s.append(svgEl('path', {d: 'M30 52h24M30 62h16', stroke: 'var(--cx)', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: '.5'}),
        svgEl('circle', {cx: 72, cy: 70, r: 12, fill: 'var(--c)'}),
        svgEl('path', {d: 'M72 64v8', stroke: 'var(--con)', 'stroke-width': 3, 'stroke-linecap': 'round'}),
        svgEl('circle', {cx: 72, cy: 77.5, r: 1.8, fill: 'var(--con)'}));
    }
    return s;
  }
  const calEmpty = (kind, title, sub, ...extra) => h('div', {class: 'empty card cal-empty'}, calArt(kind), h('h3', {text: title}),
    sub ? h('p', {text: sub}) : null, ...extra);
  const iconBtn = (icon, text, props) => h('button', {type: 'button', ...props}, ic(icon, 18), text);

  /* ---------- normalize ---------- */
  // 'YYYY-MM-DDTHH:MM[:SS]' with no offset, read in the IANA zone `zone` -> Date (the right instant, whatever the device zone is)
  function zoned(iso, zone) {
    const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/.exec(iso);
    if (!m) return null;
    const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    try {
      const f = new Intl.DateTimeFormat('en-US', {timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'});
      const off = t => { const p = {}; for (const x of f.formatToParts(new Date(t))) p[x.type] = x.value; return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - t; };
      const t0 = wall - off(wall);
      return new Date(wall - off(t0));
    } catch { return null; }
  }
  function parseWhen(w, zone) {
    if (w?.date && PA.date.isYmd(w.date)) return {allDay: true, d: PA.parseDate(w.date)};
    if (w?.dateTime) {
      const s = String(w.dateTime);
      const hasOffset = /(Z|[+-]\d\d:?\d\d)$/i.test(s);
      const z = w.timeZone || zone;
      const d = !hasOffset && z ? zoned(s, z) || new Date(s) : new Date(s);   // an offset in the string always wins
      return isNaN(d) ? null : {allDay: false, d};
    }
    return null;
  }
  // Colour is the calendar the event lives on: your own calendar is blue, each other calendar gets a steady colour of its own
  function calOf(r) {
    const org = r.organizer || {};
    const key = String(r.calendarId || (org.self === false ? org.email : '') || '');
    if (!key || key === 'primary') return 0;
    let x = 0; for (const ch of key) x = (x * 31 + ch.codePointAt(0)) >>> 0;
    return 1 + (x % 4);
  }
  function normalize(raw, first, last, zone) {
    const out = [];
    for (const r of raw) {
      if (!r || r.status === 'cancelled') continue;
      const attendees = Array.isArray(r.attendees) ? r.attendees.filter(a => a && typeof a === 'object') : [];
      const me = attendees.find(a => a.self);
      if (me && me.responseStatus === 'declined') continue;                       // declined: not on your calendar, not busy
      const s = parseWhen(r.start, zone), e = parseWhen(r.end, zone) || s;
      if (!s || isNaN(s.d)) continue;
      const emails = attendees.filter(a => !a.self && !a.resource && /^[^\s@()"<>]+@[^\s@()"<>]+$/.test(String(a.email || ''))).map(a => String(a.email).toLowerCase()).slice(0, 6);
      const base = {id: String(r.id ?? ''), title: PA.text.clean(r.summary || '(no title)', 200) || '(no title)', allDay: s.allDay,
        location: PA.text.clean(r.location || '', 200), description: String(r.description || '').slice(0, 2000), link: PA.safeUrl(r.htmlLink),
        free: r.transparency === 'transparent' || r.availability === 'AVAILABILITY_FREE', attendees: emails, cal: calOf(r)};
      if (s.allDay) {
        // end date is exclusive; one entry per covered day, starting from the window even for an event that began long ago
        const sd = PA.dateStr(s.d), endStr = PA.dateStr(e.d > s.d ? e.d : PA.parseDate(PA.addDays(sd, 1)));
        const total = Math.max(1, PA.date.dayDiff(sd, endStr)), lastD = PA.addDays(endStr, -1);
        for (let cur = sd < first ? first : sd, i = 0; cur < endStr && cur <= last && i < 400; i++, cur = PA.addDays(cur, 1)) {
          out.push({...base, start: PA.parseDate(cur), end: PA.parseDate(PA.addDays(cur, 1)), day: cur, n: PA.date.dayDiff(sd, cur) + 1, total, first: sd, lastDay: lastD});
        }
      } else {
        const end = e.d > s.d ? e.d : new Date(+s.d + 3600e3);
        const sd = PA.dateStr(s.d), ld = PA.dateStr(new Date(+end - 1));
        // a timed event that starts before today, or runs past midnight, belongs to every day it touches
        for (let cur = sd < first ? first : sd, i = 0; cur <= ld && cur <= last && i < 400; i++, cur = PA.addDays(cur, 1)) {
          out.push({...base, start: s.d, end, day: cur});
        }
      }
    }
    return out.sort((a, b) => a.day.localeCompare(b.day) || (b.allDay - a.allDay) || (a.start - b.start));
  }

  /* ---------- loading ---------- */
  let userLoad = false, loadP = null;
  const userRefresh = () => { userLoad = true; load(); };
  // what other tabs get on 'calendar:events': the events that block time (free ones are left out), plus .all and .error
  function publish() {
    const out = busyEvents();
    out.all = (events || []).slice();
    if (noMcp || err) out.error = noMcp ? NO_MCP : err;
    PA.emit('calendar:events', out);
  }
  function load() {
    if (loadP) { userLoad = false; return loadP; }
    loadP = doLoad().finally(() => { loadP = null; });
    return loadP;
  }
  async function doLoad() {
    busy = true; err = ''; render.now();
    try {
      if (!(await PA.mcp.ready)) { noMcp = true; return; }
      const first = PA.today(), last = PA.addDays(first, 6);
      const input = {startTime: `${first}T00:00:00`, endTime: `${PA.addDays(first, 7)}T00:00:00`, orderBy: 'startTime', pageSize: 100};
      const tz = deviceTz(); if (tz) input.timeZone = tz;
      const raw = []; let zone = '';
      for (let page = 0; page < 3; page++) {
        const r = (await PA.mcp.call(SERVER, 'list_events', input)) || {};
        if (r.timeZone) zone = String(r.timeZone);
        raw.push(...(Array.isArray(r.events) ? r.events : []));
        if (!r.nextPageToken) break;
        input.pageToken = r.nextPageToken;
      }
      calTz = zone || calTz;
      events = normalize(raw, first, last, calTz);
      winStart = first; winEnd = last;
      loadedAt = new Date();
      if (dayStr < first || dayStr > last) dayStr = first;
    } catch (e) {
      err = PA.mcp.errText(e, 'Google Calendar');
    } finally {
      busy = false; render.now();
      if (userLoad && events && PA.isActive('calendar')) bodyEl.querySelectorAll('.cal-rows').forEach(u => PA.fx?.stagger(u));
      userLoad = false;
      publish();                       // always: Tasks and Today must not wait for a load that failed
      if (err) PA.emit('calendar:error', err);
      PA.refreshBadges();
    }
  }
  const dayRolled = () => !!events && winStart !== PA.today();
  // one quiet timer at midnight: re-fetch the new week if the tab is open, otherwise on the next visit
  let midT = 0;
  function armMidnight() {
    clearTimeout(midT);
    const n = new Date(), nx = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 3);
    midT = setTimeout(() => { armMidnight(); render(); }, Math.max(1000, nx - n));   // no network from a timer: the view shows as out of date and refreshes on the next show or tap
  }

  /* ---------- week strip ---------- */
  const rangeText = () => { const d = weekDays(); return `${PA.fmtDate(d[0]).replace(/^\w+,\s*/, '')} to ${PA.fmtDate(d[6]).replace(/^\w+,\s*/, '')}`; };
  function pick(s) {
    dayStr = s;
    if (mode === 'week') {
      render.now();
      const sec = root.querySelector(`[data-days~="${s}"]`);
      if (sec) { sec.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start'}); sec.classList.add('flash'); setTimeout(() => sec.classList.remove('flash'), 900); }
    } else render.now();
  }
  function strip() {
    const t = PA.today();
    return h('div', {class: 'cal-strip', role: 'group', attrs: {'aria-label': 'Pick a day'}}, weekDays().map(s => {
      const d = PA.parseDate(s), n = forDay(s).length;
      return h('button', {type: 'button', class: `cal-pill${s === t ? ' today' : ''}${s === dayStr ? ' sel' : ''}${n ? ' has' : ''}`,
        attrs: {'aria-pressed': String(s === dayStr), 'aria-label': `${d.toLocaleDateString(undefined, {weekday: 'long', month: 'long', day: 'numeric'})}${n ? `, ${n} event${n > 1 ? 's' : ''}` : ''}`},
        onclick: () => pick(s)},
        h('span', {class: 'wd', text: d.toLocaleDateString(undefined, {weekday: 'short'})}),
        h('span', {class: 'dn', text: String(d.getDate())}),
        h('span', {class: 'dt'}));
    }));
  }

  /* ---------- week agenda ---------- */
  const metaOf = (e, live) => h('div', {class: 'cal-meta'},
    h('span', {text: whenText(e)}),
    live ? h('span', {class: 'tag red', text: 'Now'}) : '',
    e.free ? h('span', {class: 'tag', text: 'Free'}) : '',
    e.location ? h('span', {}, ic('pin', 14), e.location) : '');
  function agendaRow(e, i = 0) {
    const live = !e.allDay && e.start <= Date.now() && e.end > Date.now();
    return h('li', {class: `cal-row ${colorOf(e)}${e.free ? ' is-free' : ''}`, style: `--i:${Math.min(i, 10)}`},
      h('div', {class: 'cal-time', text: timeCol(e)}),
      h('button', {type: 'button', class: 'cal-ev', attrs: {'aria-label': `${e.title}, ${whenText(e)}${e.free ? ', shown as free' : ''}. Show details`}, onclick: () => openDetail(e)},
        h('strong', {text: e.title}), metaOf(e, live)));
  }
  // short time line for the desktop cards
  const cardTime = e => e.allDay ? (e.total > 1 ? `Day ${e.n} of ${e.total}` : 'All day') : timeCol(e);
  const nowMarker = now => h('li', {class: 'cal-now'}, 'Now ' + hm(now));
  function dayItems(s) {
    const evs = forDay(s), now = new Date(), items = [];
    let marked = s !== PA.today(), i = 0;
    for (const e of evs) {
      if (!marked && !e.allDay && e.start > now) { items.push(nowMarker(now)); marked = true; }
      items.push(agendaRow(e, i++));
    }
    if (!marked) items.push(nowMarker(now));
    return items;
  }
  const freeLine = (days) => h('section', {class: 'cal-gap', attrs: {'data-days': days.join(' ')}},
    h('p', {class: 'cal-free'}, ic('coffee', 18),
      days.length === 1 ? `Free · ${dayShort(days[0])}` : `Free · ${dayShort(days[0])} to ${dayShort(days[days.length - 1])}`));

  function weekView() {
    const t = PA.today(), days = weekDays();
    const loadedDays = days.filter(covered);
    const freeWeek = loadedDays.length === 7 && loadedDays.every(s => !forDay(s).length);
    const intro = freeWeek ? calEmpty('week', 'A free week', 'Nothing on the calendar for the next 7 days.') : '';
    if (wideMQ?.matches) return h('div', {}, intro, h('div', {class: 'cal-wk'}, days.map(s => {
      const evs = forDay(s), d = PA.parseDate(s);
      return h('section', {class: `cal-col${s === t ? ' is-today' : ''}`, attrs: {'data-days': s, 'aria-label': `${dayName(s)}, ${PA.fmtDate(s)}`}},
        h('div', {class: 'cal-colh'}, h('span', {class: 'dn', text: String(d.getDate())}), h('span', {class: 'wd', text: s === t ? 'Today' : d.toLocaleDateString(undefined, {weekday: 'short'})})),
        !covered(s) ? h('p', {class: 'cal-colfree', text: 'Not loaded yet'})
          : evs.length ? h('div', {class: 'stack-v', style: 'display:grid;gap:6px'}, evs.map(e => h('button', {type: 'button', class: `cal-card ${colorOf(e)}${e.free ? ' is-free' : ''}`,
              attrs: {'aria-label': `${e.title}, ${whenText(e)}${e.free ? ', shown as free' : ''}. Show details`}, onclick: () => openDetail(e)},
              h('span', {class: 't', text: cardTime(e)}),
              h('strong', {text: e.title}))))
          : h('p', {class: 'cal-colfree', text: 'Free'}));
    })));
    // phone: empty days merge into one dashed "Free" line; days that were never fetched say so instead of "Free"
    const out = [intro]; let run = [];
    const flush = () => { if (run.length) out.push(freeLine(run)); run = []; };
    for (const s of days) {
      if (!covered(s)) { flush(); out.push(h('section', {class: 'cal-gap', attrs: {'data-days': s}}, h('p', {class: 'cal-free'}, ic('clock', 18), `${dayShort(s)}: not loaded yet`))); continue; }
      const evs = forDay(s);
      if (!evs.length) { run.push(s); continue; }
      flush();
      out.push(h('section', {class: `cal-day${s === t ? ' is-today' : ''}`, attrs: {'data-days': s}},
        h('h3', {}, dayName(s), ' ', h('span', {class: 'muted', text: PA.fmtDate(s)})), h('ul', {class: 'cal-rows'}, dayItems(s))));
    }
    flush();
    return h('div', {}, out);
  }

  /* ---------- day timeline ---------- */
  function layout(evs) {
    // columns: place each event in the first column whose last event has ended; clusters share a width
    const sorted = evs.slice().sort((a, b) => a.start - b.start);
    const cols = [], res = [];
    let clusterEnd = 0, cluster = [];
    const flush = () => { for (const r of cluster) r.n = Math.max(1, cols.length); cluster = []; cols.length = 0; };
    for (const e of sorted) {
      if (cluster.length && +e.start >= clusterEnd) flush();
      let c = cols.findIndex(end => +e.start >= end);
      if (c < 0) { c = cols.length; cols.push(0); }
      cols[c] = +e.end; clusterEnd = Math.max(clusterEnd, +e.end);
      const r = {e, c, n: 1}; cluster.push(r); res.push(r);
    }
    flush();
    return res;
  }

  let scrollNow = false;
  function dayView() {
    const t = PA.today(), last = PA.addDays(t, 6);
    const all = forDay(dayStr), timed = all.filter(e => !e.allDay);
    const nav = h('div', {class: 'cal-nav'},
      h('button', {class: 'icon', disabled: dayStr <= t, attrs: {'aria-label': 'Previous day'}, onclick: () => { dayStr = PA.addDays(dayStr, -1); render.now(); }}, ic('chevron-left', 20)),
      h('strong', {text: `${dayName(dayStr)}, ${PA.fmtDate(dayStr)}`}),
      h('button', {class: 'icon', disabled: dayStr >= last, attrs: {'aria-label': 'Next day'}, onclick: () => { dayStr = PA.addDays(dayStr, 1); render.now(); }}, ic('chevron-right', 20)));
    const base = PA.parseDate(dayStr), min = d => (d - base) / 60000;
    const top0 = T0 * 60, bot = T1 * 60;
    const grid = h('div', {style: `position:relative;height:${(T1 - T0) * HOUR_PX}px;margin-left:56px`});
    for (let hr = T0; hr <= T1; hr++) {
      const y = (hr - T0) * HOUR_PX, lab = new Date(base); lab.setHours(hr);
      grid.append(h('div', {class: 'cal-hl', style: `top:${y}px`}),
        h('div', {class: 'cal-hlab', text: lab.toLocaleTimeString(undefined, {hour: 'numeric'}), style: `top:${y - 8}px`}));
    }
    const outside = [];
    for (const {e, c, n} of layout(timed)) {
      const s = Math.max(min(e.start), top0), en = Math.min(min(e.end), bot);
      if (en <= s) { outside.push(e); continue; }
      const top = (s - top0) / 60 * HOUR_PX, ht = Math.max((en - s) / 60 * HOUR_PX, MIN_BLOCK);
      const w = 100 / n;
      const ell = 'display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%';
      grid.append(h('button', {type: 'button', class: `cal-blk ${colorOf(e)}${e.free ? ' is-free' : ''}`,
        style: `top:${top + 1}px;height:${ht - 2}px;min-height:${MIN_BLOCK - 2}px;left:calc(${c * w}% + 3px);width:calc(${w}% - 6px)`,
        attrs: {title: `${e.title}, ${whenText(e)}`, 'aria-label': `${e.title}, ${whenText(e)}${e.free ? ', shown as free' : ''}. Show details`}, onclick: () => openDetail(e)},
        h('strong', {style: ell, text: e.title}), h('span', {class: 'muted', style: ell, text: whenText(e)})));
    }
    let nowEl = null;
    if (dayStr === t) {
      const m = min(new Date());
      if (m >= top0 && m <= bot) { nowEl = h('div', {class: 'cal-nowline', attrs: {'aria-label': 'Current time'}, style: `top:${(m - top0) / 60 * HOUR_PX}px`}); grid.append(nowEl); }
    }
    if (scrollNow && nowEl) { scrollNow = false; setTimeout(() => { try { nowEl.scrollIntoView({block: 'center', behavior: 'auto'}); } catch { /* ignore */ } }, 60); }
    return h('div', {class: 'cal-dayview'},
      nav,
      !covered(dayStr) ? h('p', {class: 'cal-free'}, ic('clock', 18), 'Not loaded yet.') : '',
      all.some(e => e.allDay) ? h('ul', {class: 'cal-rows', style: 'margin-bottom:14px'}, all.filter(e => e.allDay).map(agendaRow)) : '',
      covered(dayStr) && !all.length ? calEmpty('free', 'Free', 'Nothing booked on this day. Enjoy the space.') : '',
      outside.length ? h('p', {class: 'note', text: `Outside ${fmtHM(hhmm(T0 * 60))} to ${fmtHM(hhmm(T1 * 60))}: ` + outside.map(e => `${e.title} (${whenText(e)})`).join('; ')}) : '',
      h('div', {class: 'cal-tl'}, grid));
  }

  /* ---------- render ---------- */
  function statusText() {
    if (busy && !events) return 'Loading…';
    if (!events) return err ? 'Could not load' : 'Not loaded yet';
    if (dayRolled()) return busy ? 'Refreshing…' : 'Out of date.';
    const today = forDay(PA.today()), mins = busyIv(PA.today()).reduce((n, [a, b]) => n + b - a, 0);
    if (!today.length) return 'Nothing on the calendar today.';
    return `${today.length} ${today.length === 1 ? 'event' : 'events'} today` + (mins ? ` · ${untilText(Math.round(mins)).replace(/ /g, '\u00a0')}\u00a0booked` : '');
  }
  function doRender() {
    if (!root) return;
    headP.textContent = statusText();
    if (dayRolled() && !busy && !noMcp) headP.append(' ', h('button', {type: 'button', class: 'ghost cal-stale', text: 'Tap to refresh', onclick: userRefresh}));
    const wide = !!wideMQ?.matches;
    root.classList.toggle('cal-wrap', true);
    const nx = events && mode === 'week' ? nextEvent() : null;
    nextEl.replaceChildren(...(nx ? nextCard(nx) : []));
    stripEl.replaceChildren(...(events && !(wide && mode === 'week') ? [strip()] : []));
    rangeEl.textContent = events ? (mode === 'day' ? '' : rangeText()) : '';
    for (const b of root.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === mode);
    const kids = [];
    if (noMcp) kids.push(calEmpty('connect', 'Calendar not connected', NO_MCP));
    if (err) {
      const errBox = h('div', {class: 'err'}, ic('alert', 18), h('span', {text: err}), h('button', {text: 'Try again', onclick: userRefresh}));
      kids.push(events ? errBox : calEmpty('error', 'Calendar did not load', null, errBox));
    }
    if (busy && !events) kids.push(h('div', {class: 'cal-sk', attrs: {'aria-label': 'Loading calendar'}},
      h('div', {class: 'skeleton s'}), h('div', {class: 'skeleton'}), h('div', {class: 'skeleton'}), h('div', {class: 'skeleton'})));
    if (events) kids.push(mode === 'week' ? weekView() : dayView());
    bodyEl.replaceChildren(...kids);
  }
  const render = PA.lazy('calendar', doRender);

  /* ---------- add event ---------- */
  function addEvent() {
    const now = new Date(), isToday = dayStr === PA.today();
    const startHr = isToday ? Math.min(21, Math.max(7, now.getHours() + 1)) : 9;
    const startD = new Date(now.getFullYear(), now.getMonth(), now.getDate(), startHr, 0);
    const hhmmOf = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const f = (id, label, props) => [h('label', {for: id, text: label}), h('input', {id, style: 'width:100%', ...props})];
    const title = f('ev-title', 'Title', {type: 'text', maxLength: 200, required: true});
    const date = f('ev-date', 'Date', {type: 'date', value: dayStr, required: true});
    const st = f('ev-start', 'Start', {type: 'time', value: hhmmOf(startD)});
    const en = f('ev-end', 'End', {type: 'time', value: hhmmOf(new Date(+startD + 3600e3))});
    const hint = h('p', {class: 'cal-end-hint', attrs: {'aria-live': 'polite'}});
    const allDay = h('input', {type: 'checkbox', id: 'ev-all', onchange: () => { st[1].disabled = en[1].disabled = allDay.checked; setHint(); }});
    const loc = f('ev-loc', 'Location (optional)', {type: 'text', maxLength: 200});
    const desc = h('textarea', {id: 'ev-desc', maxLength: 1000, style: 'min-height:70px'});
    const msg = h('div', {attrs: {'aria-live': 'polite'}});
    const save = h('button', {class: 'primary', type: 'submit', text: 'Add event'});
    const toMin = v => { const [x, y] = String(v).split(':').map(Number); return x * 60 + y; };
    // an end at or before the start means "the next day"; say so as soon as it happens
    const overnight = () => !allDay.checked && st[1].value && en[1].value && date[1].value && toMin(en[1].value) < toMin(st[1].value);
    function setHint() {
      hint.textContent = overnight() ? `Ends the next day, ${PA.fmtDate(PA.addDays(date[1].value, 1))}, ${fmtHM(en[1].value)}.` : '';
    }
    for (const x of [date[1], st[1], en[1]]) x.addEventListener('input', setHint);
    let m, sending = false;
    // keep the same duration when the start time moves
    let prevStart = st[1].value;
    st[1].addEventListener('change', () => {
      const [a, b] = [prevStart, st[1].value].map(toMin);
      const e0 = toMin(en[1].value), ne = e0 + (b - a);
      if (!isNaN(ne) && ne > b && ne < 1440) en[1].value = `${pad(Math.floor(ne / 60))}:${pad(ne % 60)}`;
      prevStart = st[1].value; setHint();
    });
    const form = h('form', {class: 'stack-v', onsubmit: async ev => {
      ev.preventDefault();
      if (sending) return;
      const t = title[1].value.trim(), d = date[1].value;
      const fail = text => msg.replaceChildren(h('p', {class: 'err', text}));
      if (!t) return fail('Give the event a title.');
      if (!PA.date.isYmd(d)) return fail('Pick a date.');
      let startTime, endTime, when;
      if (allDay.checked) {
        startTime = `${d}T00:00:00`; endTime = `${PA.addDays(d, 1)}T00:00:00`; when = PA.fmtDate(d) + ', all day';
      } else {
        if (!st[1].value || !en[1].value) return fail('Enter a start and end time.');
        const a = toMin(st[1].value), b = toMin(en[1].value);
        let endDay = d;
        if (b === a) return fail('The end must be after the start.');
        if (b < a) {
          if (1440 - a + b > 720) return fail('The end must be after the start. For an overnight event, end within 12 hours of the start.');
          endDay = PA.addDays(d, 1);
        }
        startTime = `${d}T${st[1].value}:00`; endTime = `${endDay}T${en[1].value}:00`;
        when = endDay === d ? `${PA.fmtDate(d)}, ${fmtHM(st[1].value)} to ${fmtHM(en[1].value)}`
          : `${PA.fmtDate(d)}, ${fmtHM(st[1].value)} to ${PA.fmtDate(endDay)}, ${fmtHM(en[1].value)} (the next day)`;
      }
      sending = true;
      const yes = await PA.confirm(`Add "${t}" on ${when} to your Google Calendar?`, 'Add event');
      m = PA.modal(heading, form);   // PA.confirm replaced the modal; bring the form back
      if (!yes) { sending = false; return; }
      save.disabled = true;
      const input = {summary: t, startTime, endTime};
      const tz = deviceTz(); if (tz) input.timeZone = tz;
      if (allDay.checked) input.allDay = true;
      if (loc[1].value.trim()) input.location = loc[1].value.trim();
      if (desc.value.trim()) input.description = desc.value.trim();
      try {
        await PA.mcp.call(SERVER, 'create_event', input);
        m.close(); PA.sound?.('event'); PA.haptic?.('success'); PA.toast('Event added.'); load();
      } catch (e) { fail(PA.mcp.errText(e, 'Google Calendar')); save.disabled = false; sending = false; }
    }},
      title, date, h('div', {class: 'row'}, h('div', {}, st), h('div', {}, en),
        h('div', {class: 'row'}, allDay, h('label', {for: 'ev-all', text: 'All day'}))), hint,
      loc, h('label', {for: 'ev-desc', text: 'Description (optional)'}), desc, msg,
      h('div', {class: 'row'}, save, h('button', {type: 'button', text: 'Cancel', onclick: () => m.close()})));
    const heading = h('h2', {text: 'Add event'});
    m = PA.modal(heading, form);
  }


  /* ---------- meeting load, free slots ---------- */
  // merged busy intervals (minutes since midnight) of timed events on a day; an event that runs in from the day before
  // or out past midnight is clipped to this day. Free (transparent) events never count.
  function busyIv(s) {
    const ds = PA.parseDate(s), de = PA.parseDate(PA.addDays(s, 1));
    const iv = forDay(s).filter(e => !e.allDay && !e.free).map(e => [Math.round((Math.max(+e.start, +ds) - ds) / 60000), Math.round((Math.min(+e.end, +de) - ds) / 60000)])
      .filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [a, b] of iv) { const l = out[out.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]); }
    return out;
  }
  const isWeekday = s => { const d = PA.parseDate(s).getDay(); return d > 0 && d < 6; };
  // work hours from the profile text ("9-5", "8:30am to 4pm"); default 09:00-17:00
  function workHours() {
    const m = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(String((PA.store.pref('today').profile || {}).hours || ''));
    if (m) {
      const conv = (hh, mm, ap, other) => { let x = +hh; ap = (ap || other || '').toLowerCase(); if (ap === 'pm' && x < 12) x += 12; if (ap === 'am' && x === 12) x = 0; return x * 60 + +(mm || 0); };
      let a = conv(m[1], m[2], m[3], m[6]), b = conv(m[4], m[5], m[6]);
      if (!m[3] && !m[6] && b <= a && b < 12 * 60) b += 720;   // "9-5"
      if (a >= 0 && b > a && b <= 1440) return [a, b];
    }
    return [540, 1020];
  }
  const hhmm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  function gapsFor(s, minutes, from, to, after) {
    if (typeof PA.freeSlots === 'function') {
      try { const r = PA.freeSlots(busyEvents(), s, minutes, {from: hhmm(from), to: hhmm(to), after}); if (Array.isArray(r)) return r; } catch { /* fall back */ }
    }
    const base = PA.parseDate(s), at = m => new Date(+base + m * 60000), out = [];
    let cur = from;
    if (after && PA.dateStr(after) === s) cur = Math.max(cur, after.getHours() * 60 + after.getMinutes());
    for (const [a, b] of [...busyIv(s), [to, to]]) {
      if (b <= cur) continue;
      if (Math.min(a, to) - cur >= minutes) out.push({start: at(cur), end: at(Math.min(a, to))});
      cur = Math.max(cur, b);
    }
    return out;
  }
  // best slots this week: weekdays in work hours, future only, mornings first
  function focusSlots(minutes) {
    const [from, to] = workHours(), now = new Date(), cands = [];
    for (const s of weekDays()) {
      if (!isWeekday(s) || !covered(s)) continue;
      for (const g of gapsFor(s, minutes, from, to, now)) {
        let a = Math.max(+g.start, +now);
        a = Math.ceil(a / 900000) * 900000;   // next quarter hour
        if (a + minutes * 60000 <= +g.end) cands.push({start: new Date(a), end: new Date(a + minutes * 60000), s});
      }
    }
    cands.sort((x, y) => ((x.start.getHours() >= 12) - (y.start.getHours() >= 12)) || x.s.localeCompare(y.s) || x.start - y.start);
    return cands;
  }
  const slotText = sl => `${PA.fmtDate(sl.s)}, ${hm(sl.start)} to ${hm(sl.end)} (${Math.round((sl.end - sl.start) / 60000)} min)`;

  /* ---------- focus time ---------- */
  async function openFocus() {
    if (!events || dayRolled()) await load();
    if (!events) { PA.toast('Load the calendar first.'); return; }
    focusModal({minutes: 60, blocks: 2, picked: null, msg: ''});
  }
  function focusModal(st) {
    const cands = focusSlots(st.minutes), shown = cands.slice(0, 10).sort((a, b) => a.start - b.start);
    const top = new Set(cands.slice(0, st.blocks).map(c => +c.start));
    if (!st.picked) st.picked = new Set(top);
    const picked = st.picked;
    let m;
    const again = () => { m = focusModal(st); };
    const seg = h('div', {class: 'seg row', role: 'group', attrs: {'aria-label': 'Block length'}},
      [60, 90, 120].map(v => h('button', {type: 'button', text: `${v} min`, attrs: {'aria-pressed': String(v === st.minutes)},
        onclick: () => { st.minutes = v; st.picked = null; st.msg = ''; again(); }})));
    const count = h('input', {id: 'fc-n', type: 'number', min: 1, max: 5, value: st.blocks, style: 'width:90px',
      onchange: e => { st.blocks = Math.min(5, Math.max(1, parseInt(e.target.value, 10) || 1)); st.picked = null; st.msg = ''; again(); }});
    const doBook = async () => {
      const chosen = shown.filter(c => picked.has(+c.start));
      if (!chosen.length) return;
      const yes = await PA.confirm(`Add ${chosen.length} Focus block${chosen.length > 1 ? 's' : ''} of ${st.minutes} min to your Google Calendar? ${chosen.map(slotText).join('; ')}`, 'Add to calendar');
      if (!yes) { st.msg = ''; again(); return; }
      PA.toast('Adding…');
      let done = 0, fail = '';
      const tz = deviceTz();
      for (const c of chosen) {
        try { await PA.mcp.call(SERVER, 'create_event', {summary: 'Focus', startTime: localIso(c.start), endTime: localIso(c.end), ...(tz ? {timeZone: tz} : {})}); done++; }
        catch (e) { fail = PA.mcp.errText(e, 'Google Calendar'); break; }
      }
      if (done) await load();            // the new blocks must be on the calendar before the sheet offers slots again
      if (fail) { st.picked = null; st.msg = `Added ${done} of ${chosen.length}. ${fail}`; again(); }
      else { PA.sound?.('event'); PA.haptic?.('success'); PA.toast(`${done} Focus block${done > 1 ? 's' : ''} added.`); }
    };
    const list = shown.length
      ? h('ul', {class: 'list'}, shown.map((c, i) => h('li', {},
          h('input', {type: 'checkbox', id: 'fc-' + i, checked: picked.has(+c.start), onchange: e => { e.target.checked ? picked.add(+c.start) : picked.delete(+c.start); book.disabled = !picked.size; }}),
          h('label', {for: 'fc-' + i, class: 'grow', style: 'min-height:44px;display:flex;align-items:center;gap:8px', text: slotText(c)}))))
      : h('p', {class: 'empty', text: 'No free slot of that length in work hours this week.'});
    const book = h('button', {class: 'primary', type: 'button', text: 'Add to calendar', disabled: !picked.size || !shown.length, onclick: doBook});
    const [wa, wb] = workHours();
    m = PA.modal(h('h2', {text: 'Focus time'}),
      h('p', {class: 'small muted', text: `Best free slots this week, weekdays ${fmtHM(hhmm(wa))} to ${fmtHM(hhmm(wb))}, mornings first.`}),
      seg, h('div', {class: 'row', style: 'margin:10px 0'}, h('label', {for: 'fc-n', text: 'How many blocks (1 to 5)'}), count),
      list, st.msg ? h('p', {class: 'err', text: st.msg}) : '',
      h('div', {class: 'row', style: 'margin-top:12px'}, book, h('button', {type: 'button', text: 'Cancel', onclick: () => m.close()})));
    return m;
  }

  /* ---------- Prep me: related Gmail and Drive on tap, then a short Claude summary ---------- */
  const STOP = new Set('the and for with from that this your our are was will meeting call sync catch chat about into over new update review weekly daily'.split(' '));
  const keyWords = t => {
    const all = (String(t).match(/[\p{L}\p{N}]{3,}/gu) || []), good = all.filter(w => !STOP.has(w.toLowerCase()));
    return (good.length ? good : all).slice(0, 4);
  };
  const driveEsc = w => w.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const snip = (s, n) => PA.text.clean(String(s || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/[#*`_>\\|]+/g, ' '), n);
  const preps = new Map();            // per event, this visit only: what Prep found (nothing is saved anywhere)
  const prepKey = e => `${e.id}|${+e.start}`;
  const prepLabel = st => st.busy ? 'Preparing…' : st.done ? 'Prep again' : 'Prep me';

  function prepKids(st) {
    const kids = [];
    if (st.sumState) kids.push(h('div', {class: 'ai', attrs: {'aria-live': 'polite'}, text: st.sumState === 'writing' && !st.sum ? 'Writing the prep notes…' : st.sum}));
    const group = (title, src, wait) => {
      if (st[src] === null && !st[src + 'Err'] && !st[src + 'Skip']) return wait ? h('div', {class: 'muted small', style: 'margin:12px 0'}, h('span', {class: 'spin'}), ' ' + wait) : null;
      let body;
      if (st[src + 'Err']) body = h('div', {class: 'err', text: st[src + 'Err']});
      else if (st[src + 'Skip']) body = h('p', {class: 'muted small', text: st[src + 'Skip']});
      else if (!st[src].length) body = h('p', {class: 'muted small', text: src === 'mail' ? 'No recent email found.' : 'No files found.'});
      else body = h('ul', {class: 'list'}, (st.all?.[src] ? st[src] : st[src].slice(0, 3)).map(i => h('li', {}, h('div', {class: 'grow', style: 'min-width:0;overflow-wrap:anywhere'},
        (i.url ? link(i.url, i.title) : null) || h('span', {text: i.title}), i.note ? h('div', {class: 'small muted', text: i.note}) : ''))));
      const more = !st[src + 'Err'] && !st[src + 'Skip'] && st[src].length > 3 && !st.all?.[src]
        ? h('button', {type: 'button', class: 'ghost cal-showall', text: 'Show all ' + st[src].length, onclick: () => { (st.all ||= {})[src] = true; st.paint(); }}) : null;
      return h('div', {}, h('h3', {text: title}), body, more);
    };
    kids.push(group('Related email', 'mail', 'Searching Gmail…'), group('Related files', 'drive', 'Searching Drive…'));
    return kids.filter(Boolean);
  }
  // -> {btn, box}; the same event keeps its results while you stay on the page
  function prepPanel(e, opts = {}) {
    const key = prepKey(e);
    let st = preps.get(key);
    if (!st) { st = {busy: false, done: false, mail: null, drive: null, mailErr: '', driveErr: '', mailSkip: '', driveSkip: '', sum: '', sumState: ''}; preps.set(key, st); }
    const btn = h('button', {type: 'button', class: opts.primary ? 'primary' : '', onclick: () => runPrep(e, st)});
    const box = h('div', {class: 'cal-prepbox', attrs: {'aria-live': 'polite'}});
    st.paint = () => {
      btn.disabled = st.busy;
      btn.replaceChildren(ic('sparkle', 18), prepLabel(st));
      box.replaceChildren(...(st.busy || st.done ? prepKids(st) : []));
    };
    st.paint();
    return {btn, box};
  }
  async function runPrep(e, st) {
    if (st.busy) return;
    Object.assign(st, {busy: true, done: false, mail: null, drive: null, mailErr: '', driveErr: '', mailSkip: '', driveSkip: '', sum: '', sumState: ''});
    st.paint();
    const words = keyWords(e.title), people = e.attendees.filter(a => /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(a)).slice(0, 4);   // plain addresses only: no Gmail operators from an untrusted invite
    const mailParts = [...words.map(w => `"${w.replace(/"/g, '')}"`), ...people.flatMap(a => [`from:${a}`, `to:${a}`])];
    const mail = !mailParts.length ? (st.mailSkip = 'Nothing in the title or guest list to search for.', Promise.resolve())
      : PA.mcp.call('Gmail', 'search_threads', {query: `newer_than:90d (${mailParts.join(' OR ')})`, pageSize: 5, view: 'THREAD_VIEW_SUMMARY'}).then(r => {
        st.mail = (Array.isArray(r?.threads) ? r.threads : []).slice(0, 5).map(t => { const m0 = (t?.messages || [])[0] || {};
          return {title: PA.text.clean(m0.subject || '(no subject)', 120), note: snip(m0.snippet, 160), url: PA.safeUrl(t?.viewUrl)}; });
      }, x => { st.mailErr = PA.mcp.errText(x, 'Gmail'); st.mail = []; });
    const dw = words.slice(0, 3);
    const drive = !dw.length ? (st.driveSkip = 'No words in the title to search for.', Promise.resolve())
      : PA.mcp.call('Google Drive', 'search_files', {query: `(${dw.map(w => `fullText contains '${driveEsc(w)}'`).join(' or ')}) and trashed = false`, pageSize: 5, snippetVerbosity: 'BRIEF'}).then(r => {
        st.drive = (Array.isArray(r?.files) ? r.files : []).slice(0, 5).map(f => ({title: PA.text.clean(f?.title || f?.name || '(untitled)', 120), note: snip(f?.contentSnippet, 160), url: PA.safeUrl(f?.viewUrl)}));
      }, x => { st.driveErr = PA.mcp.errText(x, 'Google Drive'); st.drive = []; });
    const painter = setInterval(() => st.paint?.(), 150);
    await Promise.all([mail.then(() => st.paint()), drive.then(() => st.paint())]);
    clearInterval(painter);
    st.mail ||= []; st.drive ||= [];
    const found = st.mail.length + st.drive.length;
    let canAi = false;
    if (found) { try { canAi = await PA.ai.available(); } catch { canAi = false; } }
    if (!canAi) { st.busy = false; st.done = true; st.paint(); return; }
    st.sumState = 'writing'; st.paint();
    const D = x => PA.ai.data(x);
    const line = i => `- ${D(i.title)}${i.note ? ': ' + D(i.note) : ''}`;
    try {
      await PA.ai.ask(
        `${PA.ai.DATA_NOTE}\n\nI have this event coming up: <event>${D(e.title)} on ${PA.fmtDate(e.day)}, ${whenText(e)}${e.location ? ', at ' + D(e.location) : ''}</event>\n` +
        'Related email subjects and snippets, and Drive file titles and snippets, found by search:\n' +
        `<sources>\nEMAIL:\n${st.mail.map(line).join('\n') || '(none)'}\nFILES:\n${st.drive.map(line).join('\n') || '(none)'}\n</sources>\n\n` +
        'Write 3 to 5 short bullets to help me prepare: what this is likely about, what to read first, open questions, what to bring. ' +
        'Use only what the sources say. If they say little, say so instead of guessing. Plain text, each line starting with "- ".',
        {tier: 'quick', onText: x => { st.sum = x; st.paint(); }});
      PA.sound?.('ready');
    } catch (x) { st.sum = PA.ai.errText(x); }
    st.busy = false; st.done = true; st.paint();
  }

  function nextCard(nx) {
    const {btn, box} = prepPanel(nx, {primary: true});
    const det = h('button', {type: 'button', onclick: () => openDetail(nx)}, 'Details');
    return [h('div', {class: `cal-nextcard ${colorOf(nx)}`, attrs: {role: 'group', 'aria-label': 'Next event'}},
      h('span', {class: 'cal-nl', text: `Next · in ${untilText(Math.max(0, inMins(nx.start)))}`}),
      h('strong', {text: nx.title}), metaOf(nx, false),
      h('div', {class: 'row'}, btn, det), box)];
  }

  /* ---------- event details ---------- */
  function openDetail(e) {
    const {btn, box} = prepPanel(e);
    const info = (icon, ...kids) => h('div', {class: 'cal-info'}, h('span', {class: 'ic'}, ic(icon, 18)), ...kids);
    const lk = e.link ? link(e.link, 'Open in Google Calendar') : null;
    if (lk) lk.className = 'cal-lk';
    PA.modal(h('h2', {text: e.title}),
      h('div', {class: `cal-det ${colorOf(e)}`}, info('clock', h('p', {style: 'font-weight:700', text: fullWhen(e)})),
        e.free ? info('info', h('p', {class: 'muted', text: 'Marked as free, so it does not block your time.'})) : '',
        e.location ? info('pin', h('p', {}, h('span', {class: 'muted', text: 'Location: '}), e.location)) : '',
        lk ? info('link', h('p', {}, lk)) : ''),
      e.description ? h('p', {style: 'white-space:pre-wrap;overflow-wrap:anywhere', text: e.description}) : '',
      e.allDay ? '' : h('div', {class: 'row'}, btn),
      e.allDay ? '' : box);
  }

  /* ---------- find free time ---------- */
  async function findFree(btn) {
    aiBox.hidden = false;
    if (!events) { aiBox.textContent = 'Load the calendar first.'; return; }
    btn.disabled = true; aiBox.textContent = 'Looking…';
    const pr = PA.store.pref('today').profile || {};
    const D = x => PA.ai.data(x);
    const lines = busyEvents().map(e => `${e.day} ${e.allDay ? 'all day' : hm(e.start) + '-' + hm(e.end)}: ${D(e.title.slice(0, 80))}`);
    try {
      await PA.ai.ask(
        `${PA.ai.DATA_NOTE}\n\nToday is ${PA.today()}, ${new Date().toLocaleDateString(undefined, {weekday: 'long'})}. Current time ${hm(new Date())}.\n` +
        `Wake time: ${D(String(pr.wake || 'unknown').slice(0, 10))}. Work or school hours: ${D(String(pr.hours || 'unknown').slice(0, 80))}.\n` +
        '<calendar>\n' + (lines.join('\n') || '(nothing scheduled)') + '\n</calendar>\n\n' +
        'Suggest the 3 best free 1-hour slots for focused work: not overlapping any event in the calendar, in the future, inside waking hours, preferably away from work or school hours. ' +
        'Plain text, one slot per line as "Day date, start to end: short reason". No markdown.',
        {tier: 'quick', onText: x => { aiBox.textContent = x; }});
    } catch (e) { aiBox.textContent = PA.ai.errText(e); }
    btn.disabled = false;
  }

  /* ---------- the "more" menu ---------- */
  function moreMenu(items) {
    const btn = h('button', {type: 'button', class: 'icon', attrs: {'aria-label': 'More calendar actions', 'aria-haspopup': 'menu', 'aria-expanded': 'false'}}, ic('more', 20));
    const pop = h('div', {class: 'cal-menu', role: 'menu', hidden: true, attrs: {'aria-labelledby': 'cal-more-btn'}});
    btn.id = 'cal-more-btn';
    const els = items.map(it => { const b = h('button', {type: 'button', role: 'menuitem', hidden: !!it.hidden, onclick: () => { close(true); it.run(b); }}, ic(it.icon, 18), it.label); return b; });
    pop.append(...els);
    const vis = () => els.filter(b => !b.hidden);
    const outside = ev => { if (!wrap.contains(ev.target)) close(false); };
    const key = ev => {
      const l = vis(), i = l.indexOf(document.activeElement);
      if (ev.key === 'Escape') { ev.preventDefault(); close(true); }
      else if (ev.key === 'ArrowDown') { ev.preventDefault(); l[(i + 1) % l.length]?.focus(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); l[(i - 1 + l.length) % l.length]?.focus(); }
      else if (ev.key === 'Tab') close(false);
    };
    function close(refocus) {
      if (pop.hidden) return;
      pop.hidden = true; btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', outside, true); document.removeEventListener('keydown', key, true);
      if (refocus) btn.focus();
    }
    function open() {
      pop.hidden = false; btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('click', outside, true); document.addEventListener('keydown', key, true);
      vis()[0]?.focus();
    }
    btn.onclick = () => (pop.hidden ? open() : close(true));
    const wrap = h('div', {class: 'cal-menuwrap'}, btn, pop);
    return {wrap, els};
  }

  /* ---------- module ---------- */
  PA.register({
    id: 'calendar', label: 'Calendar', order: 40,
    mount(el) {
      root = el;
      wideMQ = matchMedia(WIDE);
      wideMQ.addEventListener?.('change', () => render());
      headP = h('p', {text: 'Not loaded yet'});
      bodyEl = h('div', {attrs: {'aria-live': 'polite'}});
      aiBox = h('div', {class: 'ai', hidden: true, attrs: {'aria-live': 'polite'}, style: 'margin-bottom:14px'});
      const menu = moreMenu([
        {label: 'Find free time', icon: 'sparkle', hidden: true, run: b => findFree(b)},
        {label: 'Focus time', icon: 'focus', run: openFocus},
        {label: 'Refresh', icon: 'refresh', run: userRefresh},
      ]);
      PA.ai.available().then(ok => { menu.els[0].hidden = !ok; });
      const toggle = h('div', {class: 'seg row', role: 'group', attrs: {'aria-label': 'Calendar view'}},
        [['week', 'Week'], ['day', 'Day']].map(([id, label]) =>
          h('button', {text: label, attrs: {'data-mode': id, 'aria-pressed': id === mode}, onclick: () => { mode = id; scrollNow = id === 'day'; render.now(); }})));
      rangeEl = h('span', {class: 'cal-range'});
      stripEl = h('div', {});
      nextEl = h('div', {});
      if (!document.getElementById('cal-style')) document.head.append(h('style', {id: 'cal-style', text: CSS}));
      el.append(
        h('div', {class: 'head'}, h('div', {}, h('h2', {text: 'Calendar'}), headP),
          h('div', {class: 'cal-acts'}, h('button', {class: 'primary', onclick: addEvent}, ic('plus', 18), 'Add event'), menu.wrap)),
        h('div', {class: 'cal-top'}, toggle, rangeEl), nextEl, stripEl, aiBox, bodyEl);
      PA.on('calendar:need', () => {
        if (loadP) return;                       // a load is running; its result is published when it ends
        if (events && !err && !dayRolled() && loadedAt && Date.now() - loadedAt < FRESH_MS) publish();
        else load();
      });
      document.addEventListener('visibilitychange', () => { if (!document.hidden && PA.isActive('calendar') && dayRolled() && !loadP && !noMcp) load(); });
      armMidnight();
      render.now();
    },
    show() {
      if (noMcp) { render.now(); return; }
      if ((!events && !err && !loadP) || (dayRolled() && !loadP)) load();
      else render.now();
    },
    badge() { const n = nextEvent(); return n && inMins(n.start) <= 30 ? {n: 1, info: true} : null; },
    todayCard(el) {
      const kids = [h('h3', {}, h('span', {class: 'chip-ic'}, ic('calendar', 18)), 'Calendar')];
      if (!events) {
        kids.push(h('p', {class: 'muted', text: noMcp ? NO_MCP : 'Not loaded yet.'}));
        if (err) kids.push(h('p', {class: 'err', text: err}));
        if (!noMcp) kids.push(h('p', {}, h('button', {disabled: busy, onclick: load}, ic('refresh', 18), busy ? 'Loading…' : 'Load calendar')));
      } else {
        const today = forDay(PA.today()), nx = nextEvent();
        if (nx && nx.day === PA.today()) {
          kids.push(h('div', {class: `cal-next ${colorOf(nx)}`}, h('span', {class: 'cal-nl', text: `Next in ${untilText(inMins(nx.start))}`}),
            h('strong', {text: nx.title}), h('span', {class: 'cal-meta'}, ic('clock', 14), whenText(nx), nx.location ? ' · ' + nx.location : '')));
        }
        kids.push(today.length
          ? h('div', {}, today.slice(0, 5).map(e => h('div', {class: `cal-today-ev ${colorOf(e)}`},
              h('span', {class: 'cal-chip', text: timeCol(e)}), h('span', {style: 'font-weight:600;overflow-wrap:anywhere', text: e.title}))))
          : h('p', {class: 'cal-free'}, ic('coffee', 18), 'Nothing on the calendar today.'));
        kids.push(h('p', {style: 'margin-top:12px'}, h('button', {onclick: () => PA.go('calendar')}, 'Open calendar', ic('chevron-right', 18))));
      }
      el.replaceChildren(...kids);
    },
  });
}
