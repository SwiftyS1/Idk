/* Ask: one question, answered from Drive, Gmail, tasks and money. Read-only: nothing is sent or changed.
   Money and task questions also get an exact source computed here ("Your Money tab (exact)"), so Claude quotes the numbers instead of adding them up. */
{
  'use strict';
  const h = PA.h;
  const GROUPS = [{id: 'exact', label: 'Exact figures'}, {id: 'drive', label: 'Drive', server: 'Google Drive', name: 'Drive'},
    {id: 'mail', label: 'Email', server: 'Gmail', name: 'Gmail'}, {id: 'tasks', label: 'Tasks'}, {id: 'money', label: 'Money'}];
  // Source type -> icon, section colour (tint + text colour from app.css tokens) and the tab to open.
  const TYPE_LOOK = {
    Drive: {icon: 'file', tt: 'var(--blue-t)', tx: 'var(--blue-x)', open: 'Open file'},
    Email: {icon: 'mail', tt: 'var(--teal-t)', tx: 'var(--teal-x)', open: 'Open email'},
    Task: {icon: 'list-checks', tt: 'var(--sun-t)', tx: 'var(--sun-x)', tab: 'tasks', open: 'Open task'},
    Money: {icon: 'wallet', tt: 'var(--green-t)', tx: 'var(--green-x)', tab: 'money', open: 'Open money'},
  };
  const CSS = `
.ask-hero{display:flex;flex-direction:column;align-items:center;text-align:center;padding:6px 8px 18px}
.ask-hero-ic{display:grid;place-items:center;width:84px;height:84px;margin-bottom:10px}
.ask-hero-ic svg{width:84px;height:84px;animation:askfloat 5s ease-in-out infinite}
@keyframes askfloat{50%{transform:translateY(-4px)}}
@media (prefers-reduced-motion:reduce){.ask-hero-ic svg{animation:none}}
.ask-hero h2{font-size:clamp(22px,5.6vw,26px);font-weight:800;letter-spacing:-.02em;line-height:1.2;margin:0 0 6px;color:var(--ink);max-width:22ch;text-wrap:balance}
.ask-hero[hidden]{display:none}
.ask-hero p{margin:0;color:var(--muted);font-size:14px;max-width:46ch}
.ask-bar{display:flex;align-items:center;gap:6px;min-height:60px;padding:6px 8px 6px 18px;margin:0 0 18px;border-radius:30px;background:var(--card);box-shadow:var(--sh1),var(--sh1b);transition:box-shadow .16s var(--ease)}
.ask-bar:focus-within{box-shadow:0 0 0 2px var(--indigo),0 0 0 6px var(--indigo-t)}
.ask-bar>svg{flex:none;color:var(--muted)}
.ask-bar input{flex:1 1 0;min-width:0;min-height:48px;padding:0 4px;border:0;border-radius:0;background:transparent;color:var(--ink);font-size:17px;box-shadow:none;outline:none}
.ask-bar input::placeholder{color:var(--muted)}
button.ask-mic,button.ask-go{flex:none;width:48px;min-width:48px;height:48px;min-height:48px;padding:0;border-radius:50%;display:inline-grid;place-items:center}
button.ask-mic{background:transparent;color:var(--indigo-x);box-shadow:none}
button.ask-mic:hover{background:var(--indigo-t);box-shadow:none}
button.ask-mic[aria-pressed=true]{background:var(--indigo);color:var(--indigo-on)}
button.ask-go{font-weight:700}
.ask-h{font-size:15px;font-weight:700;color:var(--ink);margin:0 0 10px;display:flex;align-items:center;gap:8px}
.ask-h .note{font-weight:500}
.ask-sec{margin-top:22px}
.ask-sec:empty{display:none}
.ask-chips{display:flex;flex-wrap:wrap;gap:8px}
.ask-chips .chip{padding:0 14px 0 12px}
.ask-prompt-l{margin:0 0 10px;color:var(--muted);font-size:13px;font-weight:600}
.ask-sug{display:grid;grid-template-columns:1fr 1fr;gap:10px}
button.ask-sug-c{display:flex;flex-direction:column;align-items:flex-start;justify-content:space-between;gap:10px;min-height:92px;padding:12px 14px;border-radius:var(--r2);background:var(--card);color:var(--ink);text-align:left;font-size:14px;font-weight:600;line-height:1.3;box-shadow:var(--sh1),var(--sh1b)}
button.ask-sug-c:hover{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--indigo-x),var(--sh1)}
button.ask-sug-c .ask-tic{width:32px;height:32px}
@media (max-width:359px){.ask-sug{grid-template-columns:1fr}}
.ask-ans{background:var(--indigo-t);border-radius:var(--r3);padding:18px 18px 16px;box-shadow:var(--sh1),var(--sh1b)}
.ask-ans-l{display:flex;align-items:center;gap:8px;color:var(--indigo-x);font-weight:700;font-size:14px;margin-bottom:8px}
.ask-ans-l svg{flex:none}
.ask-ans .ai{background:none;padding:0;border-radius:0;color:var(--ink);font-size:17px;line-height:1.6}
.ask-ans .ai::before{content:none}
.ask-note{display:flex;gap:8px;align-items:flex-start;margin:0 0 10px;padding:8px 10px;border-radius:var(--r1,12px);background:var(--card);color:var(--muted);font-size:13px;line-height:1.4}
.ask-note svg{flex:none;margin-top:1px}
.ask-cites{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.ask-cites:empty{display:none}
button.ask-cite{min-width:44px;min-height:44px;padding:0 12px;border-radius:999px;background:var(--card);color:var(--indigo-x);font-size:14px;font-weight:700;box-shadow:var(--sh1)}
button.ask-cite:hover{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--indigo-x)}
ul.list.ask-cards{display:grid;gap:10px}
ul.list.ask-cards>li{display:flex;align-items:center;gap:12px;min-height:0;padding:12px 8px 12px 12px;border:0;border-radius:var(--r2);background:var(--card);box-shadow:var(--sh1),var(--sh1b)}
ul.list.ask-cards>li.ask-exact{align-items:flex-start}
.ask-tic{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:50%;background:var(--tt);color:var(--tx)}
.ask-src-n{flex:none;min-width:18px;font-size:12px;font-weight:700;color:var(--muted);text-align:center}
.ask-src-body{flex:1 1 0;min-width:0}
.ask-src-t{display:block;font-size:15px;font-weight:600;color:var(--ink);overflow-wrap:anywhere;line-height:1.3}
.ask-src-m{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-top:3px;font-size:13px;color:var(--muted);overflow-wrap:anywhere}
.ask-big{display:block;margin-top:4px;font-size:28px;font-weight:800;letter-spacing:-.02em;line-height:1.1;color:var(--ink);font-variant-numeric:tabular-nums}
.ask-sub{display:block;margin-top:2px;font-size:13px;color:var(--muted)}
dl.ask-rows{display:grid;grid-template-columns:1fr auto;gap:6px 14px;margin:10px 0 0;font-size:13px}
dl.ask-rows dt{color:var(--muted);min-width:0;overflow-wrap:anywhere}
dl.ask-rows dd{margin:0;color:var(--ink);font-weight:600;text-align:right;font-variant-numeric:tabular-nums}
a.ask-open,button.ask-open{flex:none;width:44px;height:44px;min-height:44px;padding:0;border-radius:50%;background:var(--card2);color:var(--ink);display:inline-grid;place-items:center;box-shadow:none}
button.ask-open:hover{background:var(--card2)}
.ask-skel{display:grid;gap:10px}
.ask-skel-row{display:flex;align-items:center;gap:12px;padding:12px;border-radius:var(--r2);background:var(--card);box-shadow:var(--sh1),var(--sh1b)}
.ask-skel-row .skeleton{border-radius:999px}
.ask-skel-c{width:40px;height:40px;flex:none;border-radius:50%!important}
.ask-skel-l{flex:1 1 0;display:grid;gap:8px}
.ask-skel-l span{height:12px}
.ask-skel-l span:last-child{width:55%;height:10px}
.ask-empty{padding:18px 8px}
@media (min-width:900px){.ask-hero{padding-top:28px}.ask-hero h2{font-size:30px;max-width:none}}
`;

  function ic(name, size) { return PA.icon ? PA.icon(name, size) : null; }
  function ensureCss() {
    if (document.getElementById('ask-style')) return;
    document.head.append(h('style', {id: 'ask-style', text: CSS}));
  }
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const STOP = new Set(('a an the and or but if of to in on at by for with about from into over after before is are was were be been am do does did ' +
    'have has had i me my mine we our you your he she it its they them their this that these those what whats when where which who whom whose why how ' +
    'much many can could would should will shall may might must not no yes any some all find show tell give get got look please there here than then ' +
    'so as up out just also very say said says spend spent this last next month months week weeks year years today yesterday tomorrow ago ' +
    'tasks task total ' + MONTHS.filter(m => m !== 'may').join(' ')).split(/\s+/));
  // Words that say "this is about money" but do not name a category, so they are not used to pick entries.
  const MONEY_GENERIC = new Set(('budget budgets budgeted bill bills income earn earned earnings salary paid pay saved save savings spending expense expenses ' +
    'cost costs money afford left owe balance due upcoming total much').split(/\s+/));
  const MAX_PROMPT = 12000, MAX_FILE = 6000;

  let input, srcEl, ansEl, chipsEl, recentEl, heroEl, said = '', asked = false;
  // Original 84px illustration: a speech bubble with a sparkle, in the Ask colours (--c, --ct, --cx set by core.js).
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, a) => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const k in a) (k === 'fill' || k === 'stroke') ? e.style.setProperty(k, a[k]) : e.setAttribute(k, a[k]);
    return e;
  };
  function askArt() {
    const s = svgEl('svg', {viewBox: '0 0 96 96', width: 84, height: 84, 'aria-hidden': 'true', fill: 'none'});
    s.append(svgEl('path', {d: 'M34 62l-6 14 18-14z', fill: 'var(--ct)'}),
      svgEl('rect', {x: 16, y: 20, width: 62, height: 46, rx: 18, fill: 'var(--ct)'}),
      svgEl('path', {d: 'M30 38h26M30 50h16', stroke: 'var(--cx)', 'stroke-width': 3.5, 'stroke-linecap': 'round', opacity: '.55'}),
      svgEl('path', {d: 'M72 6l3 8 8 3-8 3-3 8-3-8-8-3 8-3z', fill: 'var(--c)'}),
      svgEl('circle', {cx: 14, cy: 78, r: 3, fill: 'var(--c)', opacity: '.6'}));
    return s;
  }
  let run = 0, ctl = null;

  // Untrusted text from connectors: decoded, invisible padding dropped, one line, capped.
  const str = (v, n = 300) => PA.text.clean(typeof v === 'string' ? v : '', n);
  const recent = () => { const r = PA.store.pref('ask')?.recent; return Array.isArray(r) ? r.filter(x => typeof x === 'string') : []; };
  const link = (url, label, name) => { const u = PA.safeUrl(url); return u ? h('a', {href: u, target: '_blank', rel: 'noopener', class: 'ask-open', attrs: {'aria-label': name + ': ' + label}}, ic('arrow-up-right', 18)) : null; };
  const dateOf = v => { const d = new Date(v); return isNaN(d) ? '' : PA.fmtDate(PA.dateStr(d)); };
  // The text box and the dictation text are one thing: set both together so a chip tap cannot leave stale dictation behind.
  const setSaid = v => { said = v; if (input) input.value = v; };
  const dollars = c => PA.money(c / 100);
  // Markdown from Drive snippets -> plain words.
  const unmd = (s, n) => str(String(s || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/```[a-z]*/gi, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '').replace(/\\([\\`*_{}[\]()<>#+\-.!|~])/g, '$1').replace(/[*_`|]+/g, ' '), n);

  /* ---------- key words (local) ---------- */
  function keywords(q) {
    const seen = new Set(), words = [];
    for (const w of q.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)) {
      if (w.length < 2 || STOP.has(w) || seen.has(w)) continue;
      seen.add(w); words.push(w);
    }
    return words.sort((a, b) => b.length - a.length).slice(0, 4);
  }
  const esc = w => w.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  /* ---------- exact figures from the Money and Tasks stores ---------- */
  const MONEY_STRONG = /\b(spen[dt]|spending|budget(?:s|ed)?|bills?|income|earn(?:ed|ings)?|salary|saved?|savings|expenses?|afford|owe|paychecks?)\b/i;
  const MONEY_WEAK = /\b(how much|money|cost|costs|paid|left|balance)\b/i;
  const TASK_WORD = /\b(tasks?|to-?dos?|overdue)\b/i;
  const TASK_COUNT = /\b(how many|number|count|left|remaining|open|overdue|due|done|finished|completed|pending|outstanding)\b/i;
  const ym = s => String(s).slice(0, 7);
  const shiftYm = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return d.getFullYear() + '-' + PA.date.pad2(d.getMonth() + 1); };
  const monthRange = m => ({from: m + '-01', to: m + '-' + PA.date.pad2(PA.date.dim(m))});
  const monthName = m => { const [y, mo] = m.split('-').map(Number); return new Intl.DateTimeFormat(undefined, {month: 'long'}).format(new Date(y, mo - 1, 1)) + (y === +PA.today().slice(0, 4) ? '' : ' ' + y); };
  const mondayOf = s => { const d = PA.date.parseYmd(s); return PA.addDays(s, -((d.getDay() + 6) % 7)); };
  // "this month" (default), "last month", "this week", "last week", "today", "yesterday", "this year" or a named month ("in November", "March 2026").
  function parsePeriod(q, today) {
    const t = q.toLowerCase(), cur = ym(today);
    const m = /\b(?:(in|for|during|of|from|since)\s+)?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b(?:\s+(20\d\d))?/.exec(t);
    if (m && (m[1] || (m[2].length > 3 && m[2] !== 'may'))) {
      const mi = MONTHS.findIndex(x => x.startsWith(m[2].slice(0, 3)));
      let y = m[3] ? +m[3] : +today.slice(0, 4);
      if (!m[3] && mi + 1 > +cur.slice(5)) y--;
      const mm = y + '-' + PA.date.pad2(mi + 1);
      return {...monthRange(mm), label: monthName(mm), ym: mm};
    }
    if (/\blast month\b/.test(t)) { const mm = shiftYm(cur, -1); return {...monthRange(mm), label: 'last month', ym: mm}; }
    if (/\blast week\b/.test(t)) { const f = PA.addDays(mondayOf(today), -7); return {from: f, to: PA.addDays(f, 6), label: 'last week'}; }
    if (/\bthis week\b/.test(t)) { const f = mondayOf(today); return {from: f, to: PA.addDays(f, 6), label: 'this week'}; }
    if (/\byesterday\b/.test(t)) { const y = PA.addDays(today, -1); return {from: y, to: y, label: 'yesterday'}; }
    if (/\btoday\b/.test(t)) return {from: today, to: today, label: 'today'};
    if (/\b(this year|year to date|so far this year)\b/.test(t)) return {from: today.slice(0, 4) + '-01-01', to: today.slice(0, 4) + '-12-31', label: 'this year'};
    return {...monthRange(cur), label: 'this month', ym: cur, dflt: true};
  }
  const stem = w => w.replace(/(ies|es|s)$/, m => m === 'ies' ? 'y' : '');
  const likes = (words, e) => {
    const hay = (String(e.category || '') + ' ' + String(e.note || '') + ' ' + String(e.name || '')).toLowerCase();
    return words.some(w => hay.includes(w) || (stem(w).length >= 3 && hay.includes(stem(w))));
  };
  const isEntry = e => e && (e.kind === 'income' || e.kind === 'expense') && typeof e.date === 'string' && PA.date.isYmd(e.date);
  const sumC = list => list.reduce((s, e) => s + (PA.money.cents(e.amount) || 0), 0);
  const shortDate = s => PA.fmtDate(s);

  // Everyday words -> the Money tab's category names (money.js EXP / INC), so "dining" finds "Eating out".
  const CAT_SYN = [
    [/\b(dining|dine|dined|restaurants?|takeout|take-out|takeaway|take-away|food out|eating out|eat out|ate out|lunch(?:es)?|dinners?|brunch|coffees?|cafes?|fast food|delivery)\b/g, 'Eating out'],
    [/\b(groceries|grocery|supermarkets?|food shopping)\b/g, 'Groceries'],
    [/\b(rent|mortgage|housing|landlord)\b/g, 'Housing'],
    [/\b(uber|lyft|taxis?|cabs?|bus|buses|train|trains|gas|gasoline|petrol|fuel|transit|transport|transportation|commute|parking|tolls?|fares?)\b/g, 'Transport'],
    [/\b(netflix|spotify|subscriptions?|streaming|memberships?)\b/g, 'Subscriptions'],
    [/\b(utilities|utility|electric|electricity|internet|wifi|phone bill|water bill|bills? & utilities)\b/g, 'Bills & utilities'],
    [/\b(clothes|clothing|shopping|amazon|shoes|electronics)\b/g, 'Shopping'],
    [/\b(health|doctors?|pharmacy|medical|medicine|dentist|dental|prescriptions?|gym)\b/g, 'Health'],
    [/\b(fun|entertainment|movies?|cinema|games?|gaming|hobbies|hobby|concerts?)\b/g, 'Fun'],
    [/\b(paychecks?|wages?|salary)\b/g, 'Paycheck'],
    [/\b(gifts?)\b/g, 'Gift'],
    [/\b(refunds?)\b/g, 'Refund'],
  ];
  // -> {cats: ['Eating out', ...], used: Set of the words that were synonyms}
  function catSynonyms(q) {
    const t = String(q).toLowerCase(), cats = [], used = new Set();
    for (const [re, cat] of CAT_SYN) {
      re.lastIndex = 0; let m, hit = false;
      while ((m = re.exec(t))) { hit = true; m[0].split(/[\s-]+/).forEach(w => used.add(w)); }
      if (hit && !cats.includes(cat)) cats.push(cat);
    }
    return {cats, used};
  }

  // Returns an item {type:'Money', exact:true, title, hero:{value,sub}, rows:[[label, value]], text} or null when the question is not about money.
  function moneyBlock(q, words, today) {
    const strong = MONEY_STRONG.test(q), weak = MONEY_WEAK.test(q);
    if (!strong && !weak) return null;
    const all = PA.store.all('money'), entries = all.filter(isEntry), bills = all.filter(x => x && x.kind === 'bill');
    const P = parsePeriod(q, today);
    const syn = catSynonyms(q);
    const fw = words.filter(w => !MONEY_GENERIC.has(w) && !syn.used.has(w) && !(w.length >= 3 && MONTHS.some(x => x.startsWith(w)))).concat(syn.cats.map(c => c.toLowerCase()));
    const inP = entries.filter(e => e.date >= P.from && e.date <= P.to);
    const sel = fw.length ? inP.filter(e => likes(fw, e)) : inP;
    // a weak "how much" about something that is not in the Money tab at all (a lease, a flight) is not a budget question
    if (!strong && fw.length && !entries.some(e => likes(fw, e))) return null;
    const exp = sel.filter(e => e.kind === 'expense').sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
    const inc = sel.filter(e => e.kind === 'income').sort((a, b) => b.date.localeCompare(a.date));
    const spentC = sumC(exp), incC = sumC(inc);
    const wantsInc = /\b(income|earn(?:ed|ings)?|salary|paychecks?)\b/i.test(q) && !/\b(spen[dt]|spending|expenses?|bills?)\b/i.test(q);
    const lines = [], rows = [];
    const what = fw.length ? fw.join(' / ') : '';
    const per = P.label + (P.dflt ? '' : '') ;
    let heroLabel, heroC;
    if (wantsInc) { heroLabel = 'Income' + (what ? ' (' + what + ')' : '') + ', ' + per; heroC = incC; }
    else { heroLabel = (what ? 'Spent on ' + what : 'Spent') + ', ' + per; heroC = spentC; }
    lines.push(`Period: ${per} (${P.from} to ${P.to}). Today is ${today}. All amounts are exact sums of the user's entries.`);
    if (fw.length) lines.push(`Entries matching "${what}" (category or note): ${exp.length} expense${exp.length === 1 ? '' : 's'}, total ${dollars(spentC)}${inc.length ? `; ${inc.length} income, total ${dollars(incC)}` : ''}.`);
    else lines.push(`Spent ${dollars(spentC)} across ${exp.length} expense${exp.length === 1 ? '' : 's'}; income ${dollars(incC)} across ${inc.length}; net ${incC - spentC < 0 ? '-' : ''}${dollars(Math.abs(incC - spentC))}.`);
    const hero = {label: heroLabel, value: dollars(heroC), sub: wantsInc ? `${inc.length} entr${inc.length === 1 ? 'y' : 'ies'}` : `${exp.length} expense${exp.length === 1 ? '' : 's'}`};
    // comparison with the month before (same words), for month periods
    if (P.ym) {
      const pm = shiftYm(P.ym, -1), pr = monthRange(pm);
      let prev = entries.filter(e => e.kind === (wantsInc ? 'income' : 'expense') && e.date >= pr.from && e.date <= pr.to);
      if (fw.length) prev = prev.filter(e => likes(fw, e));
      const pc = sumC(prev);
      rows.push([P.label === 'last month' ? monthName(pm) : 'The month before (' + monthName(pm) + ')', dollars(pc)]);
      lines.push(`The month before (${monthName(pm)}): ${dollars(pc)}.`);
    }
    if (!fw.length) {
      rows.unshift(['Income', dollars(incC)], ['Net', (incC - spentC < 0 ? '-' : '') + dollars(Math.abs(incC - spentC))]);
      const byCat = Object.create(null);
      for (const e of exp) byCat[e.category || 'Other'] = (byCat[e.category || 'Other'] || 0) + (PA.money.cents(e.amount) || 0);
      const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
      const budgets = PA.store.pref('money').budgets || {};
      if (cats.length) lines.push('Spent by category: ' + cats.map(([c, v]) => {
        const b = P.ym ? PA.money.cents(budgets[c]) : null;
        return `${str(c, 40)} ${dollars(v)}${b > 0 ? ` of ${dollars(b)} budget` : ''}`;
      }).join('; ') + '.');
      for (const [c, v] of cats.slice(0, 6)) rows.push([str(c, 40), dollars(v)]);
    }
    if (exp.length) {
      lines.push('Expenses, newest first: ' + exp.slice(0, 20).map(e => `${e.date} ${str(e.category, 40)}${e.note ? ' "' + str(e.note, 60) + '"' : ''} ${dollars(PA.money.cents(e.amount) || 0)}`).join('; ') +
        (exp.length > 20 ? `; and ${exp.length - 20} older ones` : '') + '.');
    } else if (fw.length) lines.push(`No expenses match "${what}" in ${per}.`);
    if (wantsInc && inc.length) lines.push('Income, newest first: ' + inc.slice(0, 10).map(e => `${e.date} ${str(e.category, 40)} ${dollars(PA.money.cents(e.amount) || 0)}`).join('; ') + '.');
    if (/\bbills?\b|\bdue\b|\bupcoming\b/i.test(q) || (!fw.length && strong)) {
      let due = [];
      try { due = PA.bills.dueSoon(bills, entries, 31, today, {overdue: true}); } catch { /* skip */ }
      const open = due.filter(d => !d.paid);
      if (open.length) {
        const tot = open.reduce((s, d) => s + (PA.money.cents(d.bill.amount) || 0), 0);
        lines.push(`Bills not yet paid, due within 31 days or overdue: ${open.length}, total ${dollars(tot)}: ` +
          open.slice(0, 12).map(d => `${str(d.bill.name, 40)} ${dollars(PA.money.cents(d.bill.amount) || 0)} due ${d.date}${d.state === 'overdue' ? ' (overdue)' : ''}`).join('; ') + '.');
        rows.push(['Bills still to pay', `${open.length} · ${dollars(tot)}`]);
      } else if (bills.length) lines.push('No unpaid bills are due in the next 31 days.');
      else if (/\bbills?\b/i.test(q)) lines.push('The user has no bills saved in the Money tab.');
    }
    return {type: 'Money', exact: true, title: 'Your Money tab (exact)', date: '', hero, rows: rows.slice(0, 8), text: lines.join('\n')};
  }

  function tasksBlock(q, today) {
    if (!TASK_WORD.test(q) || !TASK_COUNT.test(q)) return null;
    const all = PA.store.all('tasks').filter(t => t && typeof t.title === 'string');
    const open = all.filter(t => !t.done), dueOk = t => PA.date.isYmd(t.due);
    const overdue = open.filter(t => dueOk(t) && t.due < today), dueToday = open.filter(t => t.due === today);
    const week = open.filter(t => dueOk(t) && t.due > today && t.due <= PA.addDays(today, 7)), none = open.filter(t => !dueOk(t));
    const wk0 = PA.date.parseYmd(mondayOf(today)).getTime();
    const doneWeek = all.filter(t => t.done && +t.doneAt >= wk0).length;
    const rows = [['Overdue', String(overdue.length)], ['Due today', String(dueToday.length)], ['Due in the next 7 days', String(week.length)],
      ['No date', String(none.length)], ['Done this week', String(doneWeek)]];
    const text = `Today is ${today}. Open tasks: ${open.length}. Overdue: ${overdue.length}. Due today: ${dueToday.length}. Due in the next 7 days: ${week.length}. ` +
      `Open with no date: ${none.length}. Done this week: ${doneWeek}. Done in total: ${all.length - open.length}.` +
      (overdue.length ? ' Overdue tasks: ' + overdue.slice(0, 10).map(t => `"${str(t.title, 60)}" (due ${t.due})`).join('; ') + '.' : '');
    return {type: 'Task', exact: true, title: 'Your Tasks tab (exact)', date: '', hero: {label: 'Open tasks', value: String(open.length), sub: overdue.length ? `${overdue.length} overdue` : 'None overdue'}, rows, text};
  }

  /* ---------- searches: each returns [{type, title, date, url, text}] ---------- */
  const SKIP_MIME = /^(video|audio|image)\/|zip|octet-stream|executable/i;
  async function searchDrive(words) {
    const q = '(' + words.map(w => `fullText contains '${esc(w)}'`).join(' or ') + ') and trashed = false';
    const r = (await PA.mcp.call('Google Drive', 'search_files', {query: q, pageSize: 10, snippetVerbosity: 'BRIEF'})) || {};
    const files = (Array.isArray(r.files) ? r.files : []).filter(f => f && typeof f === 'object' && !SKIP_MIME.test(String(f.mimeType || '')));
    const score = f => {
      const t = String(f.title || '').toLowerCase(), s = String(f.contentSnippet || '').toLowerCase();
      return words.reduce((n, w) => n + (t.includes(w) ? 3 : 0) + (s.includes(w) ? 1 : 0), 0);
    };
    return files.map((f, i) => ({f, i, sc: score(f)})).sort((a, b) => b.sc - a.sc || a.i - b.i).slice(0, 5).map(({f}) => ({
      type: 'Drive', id: str(f.id, 200), title: str(f.title, 200) || '(untitled)', date: dateOf(f.modifiedTime), url: f.viewUrl, text: unmd(f.contentSnippet, 400)}));
  }
  function senderName(m) {
    const raw = typeof m.sender === 'string' ? m.sender : '', mm = /<([^>]+)>/.exec(raw);
    const addr = (mm ? mm[1] : raw).trim().toLowerCase();
    const names = Array.isArray(m.addressDisplayNames) ? m.addressDisplayNames : [];
    const hit = names.find(x => x && String(x.emailAddress || '').toLowerCase() === addr && x.displayName);
    const name = str(hit ? hit.displayName : mm ? raw.replace(/<.*>/, '') : '', 100).replace(/["']/g, '').trim();
    return name || str(addr, 100);
  }
  async function searchMail(words) {
    const call = query => PA.mcp.call('Gmail', 'search_threads', {query, pageSize: 5, view: 'THREAD_VIEW_SUMMARY'}).then(r => (r && Array.isArray(r.threads) ? r.threads : []));
    // all words first (most specific); when that finds nothing, any of the words, like Drive
    let threads = await call(words.join(' '));
    if (!threads.length && words.length > 1) threads = await call('{' + words.join(' ') + '}');
    return threads.slice(0, 5).map(t => {
      const ms = Array.isArray(t?.messages) ? t.messages.filter(Boolean) : [], m = ms[ms.length - 1] || {};
      const from = senderName(m);
      return {type: 'Email', title: str(ms[0]?.subject || m.subject, 200) || '(no subject)', date: dateOf(m.date), url: t.viewUrl,
        text: (from ? 'From ' + from + '. ' : '') + str(m.snippet, 300)};
    });
  }
  const match = (words, ...fields) => { const s = fields.join(' ').toLowerCase(); return words.some(w => s.includes(w)); };
  const searchTasks = async words => PA.store.all('tasks').filter(t => t && match(words, t.title, t.notes)).slice(0, 5).map(t => ({
    type: 'Task', title: str(t.title, 200), date: t.due ? PA.fmtDate(t.due) : '', text: (t.done ? 'Done. ' : 'Open. ') + str(t.notes, 200)}));
  // newest first, so the five shown are the latest ones
  const searchMoney = async words => PA.store.all('money').filter(e => e && match(words, e.note, e.category, e.name))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 5).map(e => ({
      type: 'Money', title: str(e.name || e.note || e.category, 200) || 'Entry', date: e.date ? PA.fmtDate(e.date) : '',
      text: `${e.kind || 'entry'} ${PA.money(+e.amount || 0)}${e.category ? ', ' + str(e.category, 40) : ''}${e.note ? ', ' + str(e.note, 150) : ''}`}));

  /* ---------- render ---------- */
  function exactCard(s, look) {
    return h('li', {id: 'ask-src-' + s.n, class: 'ask-exact', style: `--tt:${look.tt};--tx:${look.tx}`},
      h('span', {class: 'ask-tic', attrs: {'aria-hidden': 'true'}}, ic(look.icon, 20)),
      h('div', {class: 'ask-src-body'},
        h('b', {class: 'ask-src-t', text: s.title}),
        h('span', {class: 'ask-sub', text: s.hero.label}),
        h('span', {class: 'ask-big', text: s.hero.value}),
        s.hero.sub ? h('span', {class: 'ask-sub', text: s.hero.sub}) : null,
        s.rows.length ? h('dl', {class: 'ask-rows'}, s.rows.flatMap(([k, v]) => [h('dt', {text: k}), h('dd', {text: v})])) : null),
      look.tab ? h('button', {type: 'button', class: 'ask-open', attrs: {'aria-label': look.open}, onclick: () => PA.go(look.tab)}, ic('arrow-up-right', 18)) : null);
  }
  function sourceBlock(g, st) {
    const head = h('h3', {class: 'ask-h', text: g.label});
    if (st.pending) return h('section', {class: 'ask-sec'}, head, h('div', {class: 'ask-skel', attrs: {'aria-hidden': 'true'}},
      [0, 1].map(() => h('div', {class: 'ask-skel-row'}, h('span', {class: 'skeleton ask-skel-c'}),
        h('div', {class: 'ask-skel-l'}, h('span', {class: 'skeleton'}), h('span', {class: 'skeleton'}))))));
    if (st.err) return h('section', {class: 'ask-sec'}, head, h('div', {class: 'err', text: st.err}));
    if (!st.items.length) return g.id === 'exact' ? null : h('section', {class: 'ask-sec'}, head, h('p', {class: 'muted small', text: 'Nothing found.'}));
    return h('section', {class: 'ask-sec'}, head, h('ul', {class: 'list ask-cards'}, st.items.map(s => {
      const look = TYPE_LOOK[s.type] || TYPE_LOOK.Task;
      if (s.exact) return exactCard(s, look);
      const a = link(s.url, s.title, look.open) || (look.tab ? h('button', {type: 'button', class: 'ask-open', attrs: {'aria-label': look.open},
        onclick: () => PA.go(look.tab)}, ic('arrow-up-right', 18)) : null);
      return h('li', {id: 'ask-src-' + s.n, style: `--tt:${look.tt};--tx:${look.tx}`},
        h('span', {class: 'ask-tic', attrs: {'aria-hidden': 'true'}}, ic(look.icon, 20)),
        h('div', {class: 'ask-src-body'},
          h('b', {class: 'ask-src-t', text: s.title}),
          h('div', {class: 'ask-src-m', text: [s.type, s.date, s.text].filter(Boolean).join(' · ')})),
        a);
    })));
  }
  function renderSources(state, groups) {
    let n = 0;
    for (const g of groups) for (const s of state[g.id].items || []) s.n = ++n;
    const busy = groups.some(g => state[g.id].pending);
    srcEl.setAttribute('aria-busy', busy ? 'true' : 'false');
    srcEl.replaceChildren(h('h3', {class: 'ask-h', text: 'Sources'}), ...groups.map(g => sourceBlock(g, state[g.id])));
  }

  // Suggestions from the user's own data first, then fixed examples.
  function suggestions() {
    const out = [], today = PA.today();
    let ents = []; try { ents = PA.store.all('money').filter(isEntry); } catch { /* none */ }
    const m = ym(today), mine = ents.filter(e => e.kind === 'expense' && ym(e.date) === m);
    if (ents.length) out.push({q: 'How much did I spend this month?', icon: 'wallet'});
    const byCat = Object.create(null);
    for (const e of mine) byCat[e.category] = (byCat[e.category] || 0) + (PA.money.cents(e.amount) || 0);
    const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    if (top && top[0] && /^[\w &'-]{2,24}$/.test(top[0])) out.push({q: `How much did I spend on ${top[0].toLowerCase()} this month?`, icon: 'pie'});
    try { if (PA.store.all('money').some(x => x && x.kind === 'bill')) out.push({q: 'Which bills are due this month?', icon: 'receipt'}); } catch { /* none */ }
    try { if (PA.store.all('tasks').some(t => t && !t.done)) out.push({q: 'How many tasks are overdue?', icon: 'list-checks'}); } catch { /* none */ }
    out.push({q: 'Find my lease', icon: 'file'}, {q: 'Any emails about my schedule this week?', icon: 'mail'}, {q: 'Find my insurance card', icon: 'file'});
    return out.slice(0, 6);
  }
  function renderChips() {
    const r = recent();
    if (heroEl) heroEl.hidden = asked;
    chipsEl.replaceChildren(...(asked ? [] : [h('p', {class: 'ask-prompt-l', text: 'Try asking'}),
      h('div', {class: 'ask-sug'}, suggestions().map(x => h('button', {type: 'button', class: 'ask-sug-c', onclick: () => ask(x.q)},
        h('span', {class: 'ask-tic', style: '--tt:var(--indigo-t);--tx:var(--indigo-x)', attrs: {'aria-hidden': 'true'}}, ic(x.icon, 16)), h('span', {text: x.q}))))]));
    recentEl.replaceChildren(...(r.length ? [h('h3', {class: 'ask-h', text: 'Recent questions'}),
      h('div', {class: 'ask-chips'}, r.map(q => h('button', {type: 'button', class: 'chip', onclick: () => ask(q)},
        ic('clock', 16), h('span', {text: q}))),
        h('button', {type: 'button', class: 'ghost', text: 'Clear', onclick: () => PA.store.setPref('ask', {recent: []})}))] : []));
  }

  // Numbered citation chips under the answer: only numbers that match a listed source; tap scrolls to that source.
  function renderCites(cites, text, items) {
    const nums = [...new Set([...String(text || '').matchAll(/\[(\d{1,2})\]/g)].map(m => +m[1]))]
      .filter(n => items.some(s => s.n === n));
    cites.replaceChildren(...nums.map(n => {
      const s = items.find(x => x.n === n);
      return h('button', {type: 'button', class: 'ask-cite', text: String(n), attrs: {'aria-label': `Source ${n}: ${s.title}`},
        onclick: () => { const el = document.getElementById('ask-src-' + n); if (el) el.scrollIntoView({block: 'center', behavior: PA.reducedMotion?.() ? 'auto' : 'smooth'}); }});
    }));
  }

  /* ---------- ask ---------- */
  function buildPrompt(q, items, fileText, failed) {
    const exact = items.some(s => s.exact);
    const head = 'Answer the question using ONLY the numbered sources below. Cite sources like [2]. If the sources do not contain the answer, say "I couldn\'t find that". ' +
      (exact ? 'A source marked (exact) was computed by the app from the user\'s own Money or Tasks data: quote its numbers exactly, never add up, round or estimate figures yourself, and cite it. ' : '') +
      (failed.length ? 'These could not be searched, so do not say anything about them: ' + failed.join(', ') + '. ' : '') +
      PA.ai.DATA_NOTE + ' Be brief and plain, no markdown.\n\nQuestion: <request>' + PA.ai.data(q) + '</request>\n\n<sources>\n';
    let p = head;
    const add = t => { if (p.length + t.length <= MAX_PROMPT) p += t; else if (p.length < MAX_PROMPT - 100) p += t.slice(0, MAX_PROMPT - p.length); };
    for (const s of items) add(PA.ai.data(`[${s.n}] ${s.type}: ${s.title}${s.date ? ' (' + s.date + ')' : ''}. ${s.text}\n`));
    if (fileText) add(PA.ai.data(`\nFull text of source [${fileText.n}] (first part):\n${fileText.text}\n`));
    return p + '</sources>';
  }

  async function ask(question) {
    question = PA.text.clean(question, 300);
    if (!question) return;
    PA.dictation?.stop?.();
    setSaid(question);
    asked = true;
    const words = keywords(question), today = PA.today();
    const mine = ++run;
    if (ctl) ctl.abort();
    ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const signal = ctl && ctl.signal;
    PA.store.setPref('ask', {recent: [question, ...recent().filter(x => x !== question)].slice(0, 10)});
    ansEl.replaceChildren();
    // exact figures (computed here, no connectors needed)
    const exactItems = [];
    for (const f of [() => moneyBlock(question, words, today), () => tasksBlock(question, today)]) {
      try { const b = f(); if (b) exactItems.push(b); } catch (e) { console.error('ask exact', e); }
    }
    if (!words.length && !exactItems.length) {
      srcEl.replaceChildren();
      ansEl.replaceChildren(h('p', {class: 'empty ask-empty', text: 'Add a few more words about what you are looking for.'}));
      renderChips();
      return;
    }
    const moneyQ = exactItems.some(s => s.type === 'Money');
    // The Money group (entries matching the words) is replaced by the exact figures on money questions.
    const groups = GROUPS.filter(g => g.id === 'exact' ? exactItems.length : g.id === 'money' ? !moneyQ : true);
    const state = {};
    for (const g of groups) state[g.id] = {pending: true, items: []};
    if (state.exact) state.exact = {items: exactItems};
    renderSources(state, groups);
    renderChips();
    const done = (g, p) => p.then(items => { state[g.id] = {items}; }, e => { state[g.id] = {items: [], err: PA.mcp.errText(e, g.server)}; })
      .then(() => { if (mine === run) renderSources(state, groups); });
    const none = Promise.resolve([]);
    const job = {drive: () => words.length ? searchDrive(words) : none, mail: () => words.length ? searchMail(words) : none,
      tasks: () => searchTasks(words), money: () => searchMoney(words)};
    // each source is isolated: one failing never stops the others
    await Promise.all(groups.filter(g => g.id !== 'exact').map(g => done(g, (async () => job[g.id]())())));
    if (mine !== run) return;
    srcEl.querySelectorAll('ul').forEach(u => PA.fx?.stagger(u));
    const items = groups.flatMap(g => state[g.id].items);
    const failed = groups.filter(g => state[g.id].err);
    const failedNames = failed.map(g => g.name || g.label);
    if (!items.length) {
      ansEl.replaceChildren(h('p', {class: 'empty ask-empty', text: failed.length ? `I couldn't reach ${failedNames.join(' or ')}, and found nothing in the rest.` : "I couldn't find that in your Drive, email, tasks or money."}));
      return;
    }
    if (!(await PA.ai.available().catch(() => false)) || mine !== run) return;
    const box = h('div', {class: 'ai', attrs: {'aria-live': 'polite'}, text: 'Thinking…'});
    const cites = h('div', {class: 'ask-cites'});
    ansEl.replaceChildren(h('div', {class: 'ask-ans'},
      h('div', {class: 'ask-ans-l'}, ic('sparkle', 18), h('span', {text: 'Claude'})),
      failed.length ? h('p', {class: 'ask-note', role: 'status'}, ic('info', 16), h('span', {text: `Couldn't reach ${failedNames.join(' or ')}, so this answer leaves ${failed.length > 1 ? 'them' : failedNames[0] === 'Gmail' ? 'your email' : 'it'} out.`})) : null,
      box, cites));
    try {
      let fileText = null;
      // the best-matching readable Drive file (results are already ranked and exclude video, audio and images)
      const top = (state.drive?.items || []).find(s => s.id);
      if (top) {
        try {
          const r = await PA.mcp.call('Google Drive', 'read_file_content', {fileId: top.id}, signal ? {signal} : undefined);
          const t = typeof r === 'string' ? r : (typeof r?.fileContent === 'string' ? r.fileContent : typeof r?.content === 'string' ? r.content : typeof r?.text === 'string' ? r.text : '');
          const c = PA.text.clean(t, MAX_FILE);
          if (c) fileText = {n: top.n, text: c};
        } catch { /* the snippet still counts */ }
      }
      if (mine !== run) return;
      const text = await PA.ai.ask(buildPrompt(question, items, fileText, failedNames), {signal, onText: t => { if (mine === run) box.textContent = t; }});
      if (mine === run) { box.textContent = text || "I couldn't find that."; renderCites(cites, text, items); PA.sound?.('ready'); PA.fx?.stagger(cites); }
    } catch (e) {
      if (mine === run && e?.code !== 'cancelled' && e?.name !== 'AbortError') box.replaceChildren(h('span', {class: 'accent', text: PA.ai.errText(e)}));
    }
  }

  PA.register({
    id: 'ask', label: 'Ask', order: 60,
    mount(el) {
      ensureCss();
      input = h('input', {type: 'text', maxLength: 300, placeholder: 'Type a question', attrs: {'aria-label': 'Your question', autocomplete: 'off', enterkeyhint: 'search'}});
      const mic = h('button', {type: 'button', class: 'icon ask-mic', hidden: true, attrs: {'aria-label': 'Dictate your question'}}, ic('mic', 22));
      const form = h('form', {class: 'ask-bar', onsubmit: e => { e.preventDefault(); ask(input.value); }},
        ic('search', 22), input, mic,
        h('button', {type: 'submit', class: 'primary ask-go', attrs: {'aria-label': 'Ask'}}, ic('send', 20)));
      chipsEl = h('div'); recentEl = h('div', {class: 'ask-sec'});
      srcEl = h('div', {class: 'ask-sec'}); ansEl = h('div', {class: 'ask-sec', attrs: {'aria-live': 'polite'}});
      el.append(heroEl = h('div', {class: 'ask-hero'},
          h('span', {class: 'ask-hero-ic', attrs: {'aria-hidden': 'true'}}, askArt()),
          h('h2', {text: 'Ask about your files, email, tasks or money.'}),
          h('p', {text: 'Answers cite their sources. Nothing is sent or changed.'})),
        form, chipsEl, ansEl, srcEl, recentEl);
      if (typeof PA.dictation?.attach === 'function') {
        PA.dictation.attach(mic, {onPartial: t => { input.value = (said + ' ' + t).trim(); }, onFinal: t => { said = (said + ' ' + t).trim(); input.value = said; input.focus(); }});
        input.addEventListener('input', () => { said = input.value; });
      }
      const rerender = PA.lazy ? PA.lazy('ask', renderChips) : renderChips;
      PA.store.on('prefs', rerender);
      PA.store.on('money', rerender);
      PA.store.on('tasks', rerender);
      renderChips();
    },
    show() { if (input) { input.focus(); renderChips(); } },
  });
}
