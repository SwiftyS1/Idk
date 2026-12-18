/* Inbox: Gmail triage. Reads mail and saves drafts only. It never sends anything. */
{
  'use strict';
  const h = PA.h;
  const VIEWS = [
    {id: 'unread', label: 'Unread', q: 'in:inbox is:unread newer_than:7d'},
    {id: 'important', label: 'Important', q: 'in:inbox is:important newer_than:14d'},
    {id: 'all', label: 'All', q: 'in:inbox newer_than:3d'},
    {id: 'followups', label: 'Follow-ups', q: 'in:sent newer_than:14d older_than:3d'},
  ];
  const BUNDLES = [
    {id: 'people', title: 'People', icon: 'mail'},
    {id: 'bills', title: 'Bills and receipts', icon: 'receipt'},
    {id: 'updates', title: 'Updates', icon: 'bundle'},
    {id: 'promos', title: 'Newsletters and promotions', icon: 'bundle'},
  ];
  const BILLS_RE = /\b(?:receipts?|invoices?|payments?|statements?|renewals?|billing|your bill|order\s*#?\d+|order confirmation)/i;
  const AUTO_TO_RE = /^(unsubscribe|no-?reply|noreply|do-?not-?reply|notifications?)@/i;   // Gmail's own unsubscribe mails and robots
  const BTN44 = 'min-height:44px;';
  const SECTIONS = [
    {id: 'needs', title: 'Needs you', icon: 'inbox', empty: 'Nothing needs you here.'},
    {id: 'updates', title: 'Updates', icon: 'bundle'},
    {id: 'promos', title: 'Promotions and social', icon: 'bundle', collapsed: true},
  ];
  // Inbox section colour (teal). The reader and nudge sheets live outside #view-inbox, so they set it themselves.
  const TEAL = '--c:var(--teal);--ct:var(--teal-t);--cx:var(--teal-x);--con:var(--teal-on)';
  const NO_MCP = 'Gmail is not connected. Open this app on claude.ai with Gmail connected, then reload.';
  const NO_AI = 'Claude is not available here. Open this app on claude.ai to use it.';

  // Avatar colours: a fixed palette, hashed from the sender name. Text on each colour is white or
  // dark ink, whichever has the higher contrast (for any colour the better of the two is at least 4.5:1).
  const PALETTE = ['#c2410c', '#237a33', '#1971c2', '#7048e8', '#c2255c', '#0c8599', '#9c6b00', '#5c5fd6'];
  const INK = '#17181c';

  let viewId = 'unread', mailId = 'unread';   // mailId: last non-follow-ups view (feeds badge, Today card)
  const cache = {};          // viewId -> {threads, token, at}
  let busy = false, err = '', noMcp = false, bundled = false;
  let root, headP, listEl, viewsEl, groupItem, groupLbl, sprintBtn, menuBtn, menuEl;
  const myTally = Object.create(null);        // address -> times seen as a recipient of inbox mail
  const sentTally = Object.create(null);      // address -> times seen as the sender of a sent-mail thread

  /* ---------- styles (scoped by the ix- class prefix; injected once) ---------- */
  const CSS = `
.ix-row{position:relative;display:flex;gap:12px;align-items:flex-start;padding:12px 16px;min-width:0}
.ix-list{list-style:none;margin:0;padding:0}
.ix-list>li+li{border-top:1px solid var(--line)}
.ix-card{background:var(--card);border-radius:var(--r3);box-shadow:var(--sh1),var(--sh1b);margin:14px 0 0}
.ix-sec{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:0;padding:14px 14px 10px 16px;list-style:none;cursor:default}
.ix-chip{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--ct);color:var(--cx);flex:none}
.ix-title{flex:1 1 150px;min-width:0;margin:0;font-size:17px;font-weight:700;overflow-wrap:anywhere}
.ix-av{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;flex:none;font-size:14px;font-weight:700;line-height:1;letter-spacing:.02em;user-select:none}
.ix-av.lg{width:48px;height:48px;font-size:16px}
.ix-av.sm{width:32px;height:32px;font-size:12px}
.ix-body{flex:1 1 0;min-width:0}
.ix-top{display:flex;align-items:center;gap:8px;min-width:0}
.ix-from{flex:1 1 0;min-width:0;font-size:15px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ix-unread .ix-from{font-weight:800}
.ix-dot{width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}
.ix-time{font-size:13px;font-weight:600;color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.ix-subj{display:block;width:100%;min-height:44px;margin:0;padding:0;border:0;border-radius:6px;background:none;box-shadow:none;color:var(--ink);font:500 15px/1.35 var(--font);text-align:left;justify-content:flex-start;cursor:pointer}
.ix-subj::after{content:"";position:absolute;inset:0}
.ix-subj:hover{background:none;box-shadow:none}

.ix-s1{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.ix-subj.ix-clamp .ix-s1{-webkit-line-clamp:3}
.ix-unread .ix-s1{font-weight:700}
.ix-s2{display:block;margin-top:2px;font-size:14px;line-height:1.35;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ix-subj:focus-visible{outline-offset:-2px}
.ix-gl{display:inline-flex;align-items:center;min-height:44px;padding:0 4px;font-size:13px;font-weight:600;color:var(--cx);text-decoration:none}
.ix-gl:hover{text-decoration:underline}
.ix-pill{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 16px;border:0;border-radius:999px;background:var(--ct);color:var(--cx);font:600 15px/1 var(--font);text-decoration:none;cursor:pointer;box-shadow:none}
.ix-pill:hover{background:var(--ct);box-shadow:inset 0 0 0 1.5px var(--cx)}
.ix-pill.pri{background:var(--c);color:var(--con)}
.ix-pill.pri:hover{background:var(--c);filter:brightness(.95);box-shadow:none}
.ix-pill.quiet{background:var(--card2);color:var(--ink)}
.ix-pill.quiet:hover{background:var(--card2);box-shadow:inset 0 0 0 1.5px var(--line)}
.ix-pill:disabled{opacity:.5;cursor:default}
.ix-pill:active{transform:scale(.97)}
.ix-ic{display:inline-grid;place-items:center;flex:none}
.ix-seg{display:flex;width:100%;max-width:100%}
.ix-seg>button{flex:1 1 auto;min-height:44px;padding:0 10px;font-size:14px;white-space:nowrap}
@media(max-width:300px){.ix-seg{overflow-x:auto;scrollbar-width:none}.ix-seg::-webkit-scrollbar{display:none}.ix-seg>button{flex:none}#view-inbox>.head{flex-direction:column;align-items:stretch}}
.ix-menuwrap{position:relative}
.ix-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:8;min-width:210px;padding:6px;background:var(--card);border-radius:var(--r2);box-shadow:var(--sh2)}
.ix-mi{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:0 12px;border:0;border-radius:var(--r1);background:none;color:var(--ink);font:600 15px/1 var(--font);text-align:left;justify-content:flex-start;box-shadow:none}
.ix-mi:hover{background:var(--card2);box-shadow:none}
.ix-ibtn{display:inline-grid;place-items:center;width:44px;height:44px;min-height:44px;padding:0;border:0;border-radius:50%;background:var(--card2);color:var(--ink);box-shadow:none;cursor:pointer}
.ix-ibtn:hover{background:var(--card2);box-shadow:inset 0 0 0 1.5px var(--line)}
.ix-upd{margin:14px 0 0;text-align:center;font-size:12px;color:var(--muted)}
.ix-pill.sm{min-height:44px;padding:0 14px;font-size:14px}
.ix-td{display:flex;gap:12px;align-items:flex-start;min-height:44px;padding:10px 0;border-top:1px solid var(--line);cursor:pointer}
.ix-td:first-of-type{border-top:0}
.ix-td input{margin-top:2px}
.ix-td-t{display:block;font-weight:600;overflow-wrap:anywhere}
.ix-td-m{display:block;margin-top:2px;font-size:13px;color:var(--muted);overflow-wrap:anywhere}
.ix-td-bar{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 0}
.ix-note{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:0;padding:14px 16px;font-size:14px;color:var(--muted)}
.ix-pad{padding:0 12px}
.ix-acts{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}
.ix-acts>.ix-pill{padding:0 13px;gap:6px;font-size:14px}
.ix-rhead{display:flex;align-items:center;gap:12px;margin:0 0 4px}
.ix-who{min-width:0}
.ix-nm{font-size:16px;font-weight:700;overflow-wrap:anywhere}
.ix-msg{border-top:1px solid var(--line);padding:14px 0}
.ix-msg-h{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.ix-zero{padding:24px 16px 20px}
.ix-zero-t{margin:6px 0 0;font-size:20px;font-weight:800;letter-spacing:-.01em;color:var(--ink)}
.ix-sk{display:flex;gap:12px;align-items:flex-start;padding:14px 16px}
.ix-sk-av{width:40px;height:40px;border-radius:50%;flex:none}
.ix-sk-l{display:grid;gap:8px;flex:1 1 0}
.ix-tr{display:flex;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}
.ix-tr:first-child{border-top:0}
.ix-more{display:flex;justify-content:center;padding:18px 0 6px}
details.ix-card>summary{cursor:pointer}
details.ix-card>summary::-webkit-details-marker{display:none}
details.ix-card>summary::marker{content:""}
.ix-chev{margin-left:auto;transition:transform .2s var(--ease)}
details[open]>summary .ix-chev{transform:rotate(180deg)}
.ix-fu-acts{position:relative;z-index:2;display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px}
.ix-sprint{display:flex;flex-direction:column;gap:14px;min-height:0}
.ix-sp-top{display:grid;gap:8px}
.ix-sp-count{margin:0;font-size:14px;font-weight:700;color:var(--muted);font-variant-numeric:tabular-nums}
.ix-bar{height:8px;border-radius:999px;background:var(--card2);overflow:hidden}
.ix-bar>i{display:block;height:100%;border-radius:999px;background:var(--c);transition:width .24s var(--ease)}
.ix-stage{display:flex;flex-direction:column;gap:12px;min-height:0;flex:1 1 auto}
.ix-enter{animation:ix-in .24s var(--ease) both}
.ix-out{opacity:0;transform:translateX(-32px);transition:transform .18s var(--ease),opacity .18s var(--ease)}
@keyframes ix-in{from{opacity:0;transform:translateX(32px)}to{opacity:1;transform:none}}
.ix-sp-subj{margin:0;font-size:20px;font-weight:800;letter-spacing:-.01em;overflow-wrap:anywhere}
.ix-scroll{flex:1 1 auto;min-height:160px;max-height:50vh;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;background:var(--card2);border-radius:var(--r1);padding:12px 14px}
.ix-sp-msg+.ix-sp-msg{border-top:1px solid var(--line);margin-top:12px;padding-top:12px}
.ix-sp-acts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.ix-sp-acts>.ix-pill{flex-direction:column;gap:6px;min-height:64px;padding:10px 6px;font-size:15px}
.ix-done{display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px;padding:12px 4px 4px}
#modal .sheet.ix-full{display:flex;flex-direction:column;height:100dvh;max-height:100dvh;border-radius:0}
#modal .sheet.ix-full>#modal-body{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}
#modal .sheet.ix-full .ix-scroll{max-height:none}
@media (min-width:760px){#modal .sheet.ix-full{height:auto;max-height:86vh;border-radius:var(--r3)}#modal .sheet.ix-full .ix-scroll{max-height:40vh}}
@media (max-width:420px){.ix-row{padding:12px 14px}.ix-sec{padding-left:14px}}
@media (prefers-reduced-motion:reduce){.ix-chev,.ix-enter,.ix-out,.ix-bar>i{transition:none;animation:none}}
`;
  if (!document.getElementById('ix-style')) document.head.append(h('style', {id: 'ix-style', text: CSS}));

  /* ---------- helpers ---------- */
  const str = (v, n = 4000) => (typeof v === 'string' ? v : '').slice(0, n);
  const emailOf = v => {
    const s = typeof v === 'string' ? v : (v && (v.emailAddress || v.email)) || '';
    const m = s.match(/<([^>]+)>/);
    return (m ? m[1] : s).trim().toLowerCase();
  };
  const nameOf = m => {
    const s = str(m.sender, 200), i = s.indexOf('<');
    const n = (i > 0 ? s.slice(0, i) : '').replace(/["']/g, '').trim();
    if (n) return PA.text.clean(n, 80);
    const addr = emailOf(m.sender);   // real Gmail: the sender is a bare address, the name is in addressDisplayNames
    const a = (Array.isArray(m.addressDisplayNames) ? m.addressDisplayNames : []).find(x => x && x.displayName && emailOf(x) === addr);
    return PA.text.clean(a ? a.displayName : addr, 80) || 'Unknown sender';
  };
  const ago = d => {
    const t = new Date(d).getTime();
    if (!t) return '';
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'now';
    if (m < 60) return m + 'm';
    if (m < 1440) return Math.round(m / 60) + 'h';
    if (m < 7 * 1440) return new Date(t).toLocaleDateString(undefined, {weekday: 'short'});
    return new Date(t).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
  };
  const firstName = () => (PA.store.pref('today').profile?.name || '').trim().split(/\s+/)[0] || '';
  const link = (url, text, extra) => {
    const u = PA.safeUrl(url);
    return u ? h('a', {href: u, target: '_blank', rel: 'noopener', text, ...extra}) : null;
  };
  const toList = m => (Array.isArray(m?.toRecipients) ? m.toRecipients : []).map(emailOf).filter(Boolean);
  const isEmail = a => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(a);
  const isAuto = t => (t.to || []).some(a => AUTO_TO_RE.test(a)) || /^unsubscribe/i.test(t.subject);
  const dismissed = () => { const a = PA.store.pref('inbox')?.followupsDismissed; return Array.isArray(a) ? a : []; };
  function bundleOf(t) {
    if (BILLS_RE.test(t.subject + ' ' + t.snippet)) return 'bills';
    return t.section === 'needs' ? 'people' : t.section;
  }
  const fmtWhen = d => { const t = new Date(d); return d && !isNaN(t) ? t.toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : ''; };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  // Mail bodies are Markdown-ish when converted from HTML: pipe tables, ### headings, huge tracking links, quoted history.
  // bodyText() keeps the words, so the reader and every prompt see the real text.
  function bodyText(raw, max = 20000) {
    let t = '\n' + String(raw ?? '').replace(/\r\n?/g, '\n').replace(/[\u034f\u200b-\u200d\u2060\ufeff\u00ad]/g, '');
    const cut = t.search(/\n[ \t]*(?:On [^]{3,200}?wrote:[ \t]*(?:\n|$)|-{2,}\s*(?:Original|Forwarded) message\s*-{2,})/i);
    if (cut >= 0) t = t.slice(0, cut);
    t = t.split('\n').filter(l => !/^\s*>/.test(l) && !(/\|/.test(l) && /^[\s|:-]+$/.test(l)))
      .map(l => (/^\s*\|/.test(l) ? l.split('|').map(c => c.trim()).filter(Boolean).join(', ') : l)).join('\n');
    t = t.replace(/!\[[^\]]*\]\((?:[^()\s]|\([^)]*\))*\)/g, '')
      .replace(/\[([^\]]*)\]\((?:[^()\s]|\([^)]*\))*\)/g, (m, x) => x.trim() || '[link]')
      .replace(/https?:\/\/[^\s)>\]]{73,}/g, '[link]')
      .replace(/^[ \t]*#{1,6}[ \t]+/gm, '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
    return t.trim().slice(0, max);
  }
  const textOfMsg = (m, max) => bodyText(m.plaintextBody, max) || PA.text.clean(m.snippet, max);
  // Newest messages first, so a long thread keeps the latest reply; returned oldest to newest.
  function convoOf(msgs, total = 3000, per = 1500) {
    const parts = [];
    let left = total;
    for (let i = msgs.length - 1; i >= 0 && left > 120; i--) {
      const part = `From: ${nameOf(msgs[i])}\n${textOfMsg(msgs[i], per)}`.slice(0, left);
      parts.unshift(part); left -= part.length + 5;
    }
    return parts.join('\n---\n');
  }
  // Reply prompt shared by the reader's "Draft reply" and the Quick review. Email text is untrusted data.
  function replyPrompt(msgs, subject, instr) {
    const name = firstName();
    return 'Write a reply to the latest message in this email conversation. Plain text only, no markdown, no subject line, short and polite' +
      (name ? `. Sign off with the name "${name}".` : ' and do not sign with a name.') +
      ' Reply with the email body only.\n' + PA.ai.DATA_NOTE + '\n' +
      (instr ? 'What the reply should say: ' + PA.ai.data(instr.slice(0, 300)) + '\n' : '') +
      '\nSubject: ' + PA.ai.data(subject.slice(0, 200)) + '\n<email>\n' + PA.ai.data(convoOf(msgs)) + '\n</email>';
  }

  // Avatar helpers: hashed colour, initials, and a decorative icon.
  const hashStr = s => { let x = 0; for (const c of s) x = (x * 31 + c.codePointAt(0)) >>> 0; return x; };
  const lum = hex => {
    const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const avatarColours = name => {
    const bg = PALETTE[hashStr(String(name || '').toLowerCase()) % PALETTE.length];
    return {bg, fg: contrast(bg, '#ffffff') >= contrast(bg, INK) ? '#ffffff' : INK};
  };
  const initials = name => {
    const words = String(name || '').replace(/[<>"@].*$/, '').split(/[\s._-]+/).filter(w => /[\p{L}\p{N}]/u.test(w));
    const s = !words.length ? '?' : words.length === 1 ? words[0].slice(0, 1) : words[0].slice(0, 1) + words[words.length - 1].slice(0, 1);
    return s.toUpperCase();
  };
  function avatar(name, size = '') {
    const c = avatarColours(name);
    return h('span', {class: 'ix-av' + (size ? ' ' + size : ''), text: initials(name), style: `background:${c.bg};color:${c.fg}`, attrs: {'aria-hidden': 'true'}});
  }
  const btnIcon = (name, size = 18) => h('span', {class: 'ix-ic', attrs: {'aria-hidden': 'true'}}, PA.icon(name, size));
  const chip = name => h('span', {class: 'ix-chip', attrs: {'aria-hidden': 'true'}}, PA.icon(name, 18));

  // Decorative "Inbox zero" illustration: an envelope with a tick, in the section colour.
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs, style) => {
    const e = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, String(v));
    if (style) e.setAttribute('style', style);
    return e;
  };
  function zeroArt() {
    const s = svgEl('svg', {viewBox: '0 0 120 96', width: 96, height: 96, 'aria-hidden': 'true', focusable: 'false'});
    s.append(
      svgEl('circle', {cx: 60, cy: 50, r: 38}, 'fill:var(--ct)'),
      svgEl('rect', {x: 32, y: 36, width: 56, height: 38, rx: 10}, 'fill:var(--card);stroke:var(--c);stroke-width:2.2'),
      svgEl('path', {d: 'M36 41 L60 58 L84 41', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'}, 'stroke:var(--c);stroke-width:2.6'),
      svgEl('circle', {cx: 88, cy: 30, r: 12}, 'fill:var(--c)'),
      svgEl('path', {d: 'M82.5 30.5 L86.5 34.5 L94 26.5', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'}, 'stroke:var(--con);stroke-width:2.8'),
      svgEl('path', {d: 'M22 16 L24.2 22.8 L31 25 L24.2 27.2 L22 34 L19.8 27.2 L13 25 L19.8 22.8 Z'}, 'fill:var(--cx);opacity:.8'),
      svgEl('circle', {cx: 104, cy: 72, r: 3.5}, 'fill:var(--c);opacity:.55'));
    return s;
  }
  const zero = (title, text) => h('div', {class: 'empty ix-zero'}, zeroArt(), h('p', {class: 'ix-zero-t', text: title}), h('p', {class: 'small', text}));

  function normThread(t, sent) {
    const msgs = Array.isArray(t?.messages) ? t.messages.filter(Boolean) : [];
    const last = msgs[msgs.length - 1] || {}, first = msgs[0] || {};
    const labels = new Set(msgs.flatMap(m => m.labelIds || []));
    if (sent) { const e = emailOf(last.sender); if (e) sentTally[e] = (sentTally[e] || 0) + 1; }
    else for (const m of msgs) for (const e of toList(m)) myTally[e] = (myTally[e] || 0) + 1;
    const cat = [...labels].filter(l => l.startsWith('CATEGORY_'));
    // The Gmail category decides the section, never IMPORTANT alone (Gmail marks promotions and receipts important too).
    let section = 'needs';
    if (cat.some(c => c === 'CATEGORY_PROMOTIONS' || c === 'CATEGORY_SOCIAL')) section = 'promos';
    else if (cat.some(c => c === 'CATEGORY_UPDATES' || c === 'CATEGORY_FORUMS')) section = 'updates';
    const base = {
      id: str(t.id, 100), viewUrl: t.viewUrl, section, unread: labels.has('UNREAD'), important: section === 'needs' && labels.has('IMPORTANT'),
      sender: nameOf(last), subject: PA.text.clean(first.subject || last.subject, 300) || '(no subject)',
      snippet: PA.text.clean(last.snippet, 300), date: last.date,
    };
    base.bundle = bundleOf(base);
    if (sent) Object.assign(base, {lastFrom: emailOf(last.sender), to: toList(last).filter(isEmail), lastId: str(last.id, 200)});
    return base;
  }
  // Addresses that are "me": top inbox recipient plus top sender seen in sent mail.
  function meSet() {
    const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0];
    return new Set([top(myTally), top(sentTally)].filter(Boolean));
  }

  /* ---------- loading ---------- */
  function recount() {
    const d = cache[mailId];
    if (!d) return;
    PA.emit('inbox:summary', {unread: d.threads.filter(t => t.unread).length, important: d.threads.filter(t => t.important).length});
    PA.refreshBadges();
  }

  let lastMore = false;      // what the last load was, so "Try again" repeats a failed Refresh as a Refresh
  const handled = new Set(); // threads already drafted or turned into a task in a quick review (this session)
  const needsUnread = () => (cache[mailId]?.threads || []).filter(t => t.unread && t.section === 'needs' && !handled.has(t.id));

  async function load(more) {
    if (busy) return;
    const vid = viewId, v = VIEWS.find(x => x.id === vid), d = cache[vid];
    lastMore = !!more;
    busy = true; err = ''; render();
    try {
      if (!(await PA.mcp.ready)) { noMcp = true; return; }
      const input = {query: v.q, pageSize: 25, view: 'THREAD_VIEW_SUMMARY'};
      if (more && d?.token) input.pageToken = d.token;
      const r = (await PA.mcp.call('Gmail', 'search_threads', input)) || {};
      const sent = vid === 'followups';
      const fresh = (Array.isArray(r.threads) ? r.threads : []).filter(Boolean).map(t => normThread(t, sent));
      let threads = fresh;
      if (more && d) {   // the fresh copy of a thread wins over the cached one
        const byId = new Map(fresh.map(t => [t.id, t])), have = new Set(d.threads.map(t => t.id));
        threads = d.threads.map(t => byId.get(t.id) || t).concat(fresh.filter(t => !have.has(t.id)));
      }
      cache[vid] = {threads, token: r.nextPageToken || '', at: new Date()};
      if (!sent && vid === mailId) recount();
    } catch (e) {
      err = PA.mcp.errText(e, 'Gmail');
    } finally {
      busy = false; render();
      if (viewId !== vid && !cache[viewId] && !err) load();   // the user switched views while this was loading
    }
  }

  /* ---------- list view ---------- */
  // The whole row opens the reader (the subject button's ::after covers it). Open in Gmail lives in the reader.
  function openBtn(t, extra) {
    return h('button', {class: 'ix-subj' + (extra ? ' ' + extra : ''), attrs: {'aria-label': `Open: ${t.subject} from ${t.sender}`}, onclick: () => openReader(t)},
      h('span', {class: 'ix-s1', text: t.subject}), t.snippet ? h('span', {class: 'ix-s2', text: t.snippet}) : null);
  }
  function row(t) {
    return h('li', {class: 'ix-row' + (t.unread ? ' ix-unread' : '')},
      avatar(t.sender),
      h('div', {class: 'ix-body'},
        h('div', {class: 'ix-top'},
          t.unread ? h('span', {class: 'ix-dot', attrs: {'aria-hidden': 'true'}}) : null,
          h('span', {class: 'ix-from', text: t.sender}),
          h('span', {class: 'ix-time', text: ago(t.date)})),
        openBtn(t)));
  }

  // Follow-ups: recipient, subject and snippet on top, actions on their own row below (above the row tap area).
  function followupRow(t) {
    return h('li', {class: 'ix-row'},
      avatar(t.to[0] || t.sender),
      h('div', {class: 'ix-body'},
        h('div', {class: 'ix-top'},
          h('span', {class: 'ix-from', text: 'To: ' + (t.to.join(', ') || 'unknown')}),
          h('span', {class: 'ix-time', text: ago(t.date)})),
        openBtn(t, 'ix-clamp'),
        h('div', {class: 'ix-fu-acts'},
          h('button', {class: 'ix-pill pri', text: 'Draft follow-up', attrs: {'aria-label': 'Draft follow-up: ' + t.subject}, onclick: () => nudge(t)}),
          h('button', {class: 'ix-pill quiet', text: 'Dismiss', attrs: {'aria-label': 'Dismiss: ' + t.subject}, onclick: () => {
            PA.store.setPref('inbox', {...PA.store.pref('inbox'), followupsDismissed: [...new Set([...dismissed(), t.id])].slice(-300)});
            PA.toast('Dismissed.'); render();
          }}))));
  }

  // One paragraph per bundle, from subjects and snippets only, streamed into the .ai box.
  async function summarizeBundle(b, items, btn, ai) {
    btn.disabled = true; ai.hidden = false; ai.textContent = 'Reading…';
    const lines = items.slice(0, 25).map(t => `- ${t.subject.slice(0, 120)} | ${t.snippet.slice(0, 150)}`).join('\n');
    try {
      await PA.ai.ask(
        `Summarize this group of emails ("${b.title}") in one short plain-text paragraph (no markdown, no bullets): what they are about and anything that needs attention.\n` +
        PA.ai.DATA_NOTE + '\n<emails>\n' + PA.ai.data(lines) + '\n</emails>',
        {tier: 'quick', onText: x => { ai.textContent = x; }});
      PA.sound?.('ready');
    } catch (e) { ai.textContent = PA.ai.errText(e); }
    btn.disabled = false;
  }

  // Card layout shared by every section: icon chip, title with count, optional extra header control, then the body.
  function card(icon, title, count, body, extra) {
    return h('section', {class: 'ix-card'},
      h('div', {class: 'ix-sec'}, chip(icon), h('h3', {class: 'ix-title', text: `${title} (${count})`}), extra || null),
      body);
  }

  // Bundle card: Summarize button in the header, Claude summary in the .ai box.
  function bundleSection(b, items, hasAI) {
    const ai = h('div', {class: 'ai', hidden: true, attrs: {'aria-live': 'polite'}});
    const btn = h('button', {class: 'ix-pill quiet', disabled: !hasAI, attrs: {'aria-label': `Summarize bundle: ${b.title}`},
      onclick: () => summarizeBundle(b, items, btn, ai)}, btnIcon('sparkle', 16), h('span', {text: 'Summarize bundle'}));
    return card(b.icon, b.title, items.length,
      h('div', {}, h('div', {class: 'ix-pad'}, ai), h('ul', {class: 'ix-list'}, items.map(row))), btn);
  }

  let aiOk = false;
  PA.ai.available().then(v => { aiOk = !!v; if (v) render(); }, () => {});

  // Placeholder rows while the first page loads.
  const skeleton = () => h('div', {class: 'ix-card', attrs: {'aria-hidden': 'true'}},
    Array.from({length: 4}, () => h('div', {class: 'ix-sk'},
      h('span', {class: 'skeleton ix-sk-av'}),
      h('div', {class: 'ix-sk-l'},
        h('div', {class: 'skeleton', style: 'width:38%;height:12px'}),
        h('div', {class: 'skeleton', style: 'width:72%;height:15px'}),
        h('div', {class: 'skeleton', style: 'width:92%;height:12px'})))));

  // ---- F3: Suggested to-dos. Claude reads ONLY subjects and cleaned snippets of the Needs-you threads and proposes tasks.
  // Nothing is saved until "Add N tasks" is clicked. threadId must be one we sent, so a made-up id is dropped.
  const TODO_MAX = 8;
  function validTodos(raw, threads) {
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.tasks) ? raw.tasks : [];
    const byId = new Map(threads.map(t => [t.id, t])), today = PA.today(), max = PA.addDays(today, 90), seen = new Set(), out = [];
    for (const x of list) {
      if (!x || typeof x !== 'object' || typeof x.title !== 'string' || typeof x.threadId !== 'string') continue;
      const th = byId.get(x.threadId), title = PA.text.clean(x.title, 80);
      if (!th || !title) continue;
      const key = th.id + '|' + title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const due = typeof x.due === 'string' && PA.date.isYmd(x.due) && x.due >= today && x.due <= max ? x.due : '';
      out.push({title, due, thread: th});
      if (out.length >= TODO_MAX) break;
    }
    return out;
  }
  async function findTodos(btn) {
    const d = cache[mailId], threads = (d ? d.threads : []).filter(t => t.section === 'needs').slice(0, 25);
    if (!threads.length) { PA.toast('Nothing in Needs you to read.'); return; }
    if (btn.disabled) return;
    btn.disabled = true;
    const out = h('div', {style: TEAL, attrs: {'aria-live': 'polite'}});
    let modal;
    const present = () => (modal = PA.modal(h('h2', {text: 'Suggested to-dos'}), out));
    present();
    const finish = () => { btn.disabled = false; };
    const fail = msg => {
      PA.sound?.('error'); finish();   // the button works again after an error, not only after the sheet closes
      out.replaceChildren(h('div', {class: 'err'}, msg, ' ', h('button', {type: 'button', text: 'Try again', onclick: () => { modal.close(); finish(); findTodos(btn); }})));
    };
    out.replaceChildren(h('p', {class: 'muted'}, h('span', {class: 'spin'}), ' Reading subjects and previews…'));
    if (!(await PA.ai.available())) { out.replaceChildren(h('p', {class: 'empty', text: NO_AI})); finish(); return; }
    const today = PA.today();
    const lines = threads.map(t => `${t.id} | ${t.subject.slice(0, 120)} | ${t.snippet.slice(0, 160)}`).join('\n');
    let items;
    try {
      const r = await PA.ai.json(
        `Today is ${today}. These emails need the user's attention. Suggest up to ${TODO_MAX} to-do tasks for things the user must actually do (reply, decide, pay, book, send, prepare). ` +
        'Skip emails that need no action. Each line below is: thread id | subject | preview. ' +
        `Reply with JSON only: {"tasks":[{"title":"short action, at most 80 characters","due":"YYYY-MM-DD or empty string","threadId":"the thread id from the list"}]}. ` +
        'Use a due date only when the email gives or clearly implies one.\n' + PA.ai.DATA_NOTE + '\n<emails>\n' + PA.ai.data(lines) + '\n</emails>', {tier: 'quick'});
      items = validTodos(r, threads);
    } catch (e) { fail(PA.ai.errText(e)); return; }
    if (!items.length) {
      out.replaceChildren(h('p', {class: 'empty', text: 'No to-dos found in these emails.'}),
        h('p', {}, h('button', {type: 'button', class: 'primary', text: 'Close', onclick: () => modal.close()})));
      finish(); return;
    }
    const boxes = items.map(it => h('input', {type: 'checkbox', checked: true}));
    const add = h('button', {type: 'button', class: 'primary'});
    const upd = () => {
      const n = boxes.filter(b => b.checked).length;
      add.textContent = n ? `Add ${plural(n, 'task', 'tasks')}` : 'Add tasks'; add.disabled = !n;
    };
    boxes.forEach(b => b.addEventListener('change', upd));
    let added = false;
    add.onclick = () => {
      if (added) return;
      added = true; add.disabled = true;   // a double tap adds once
      let n = 0;
      items.forEach((it, i) => {
        if (!boxes[i].checked) return;
        const gl = PA.safeUrl(it.thread.viewUrl);
        PA.store.put('tasks', PA.newTask({title: it.title, due: it.due, tag: 'email',
          notes: `From email: ${it.thread.subject.slice(0, 120)}` + (gl ? '\nGmail link: ' + gl : '')}));
        n++;
      });
      PA.emit('tasks:changed');
      PA.sound?.('add');
      PA.toast(`Added ${plural(n, 'task', 'tasks')}.`);
      out.replaceChildren(h('p', {class: 'ix-zero-t', text: `Added ${plural(n, 'task', 'tasks')}.`}));
      setTimeout(() => modal.close(), 450);   // a short pause, so a double tap cannot land on the tab bar beneath
    };
    out.replaceChildren(
      h('p', {class: 'small muted', text: `From ${plural(threads.length, 'email', 'emails')} in Needs you. Untick anything you do not want. Nothing is saved until you add.`}),
      h('div', {}, items.map((it, i) => h('label', {class: 'ix-td'}, boxes[i],
        h('span', {class: 'ix-td-b'},
          h('span', {class: 'ix-td-t', text: it.title}),
          h('span', {class: 'ix-td-m', text: (it.due ? 'Due ' + PA.fmtDate(it.due) + ' · ' : '') + it.thread.sender + ': ' + it.thread.subject}))))),
      h('div', {class: 'ix-td-bar'}, add, h('button', {type: 'button', text: 'Cancel', onclick: () => modal.close()})));
    upd();
    finish();
    modal.onclose = finish;
  }

  const sectionExtra = s => {
    if (s.id !== 'needs' || !aiOk) return null;
    const b = h('button', {class: 'ix-pill quiet sm', attrs: {'aria-label': 'Find to-dos in Needs you'}, onclick: () => findTodos(b)}, btnIcon('sparkle', 16), h('span', {text: 'Find to-dos'}));
    return b;
  };

  function render() {
    if (!root) return;
    const d = cache[viewId], fu = viewId === 'followups';
    const need = needsUnread().length, md = cache[mailId];
    headP.textContent = busy && !d ? 'Loading…' : !md ? 'Not loaded yet' : need ? `${need} ${need === 1 ? 'email needs' : 'emails need'} you` : 'All caught up';
    for (const b of viewsEl.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === viewId);
    groupLbl.textContent = bundled ? 'Bundles: on' : 'Bundles: off';
    groupItem.setAttribute('aria-checked', String(bundled));
    groupItem.hidden = fu;
    sprintBtn.hidden = !need;
    const kids = [];
    if (noMcp) kids.push(h('p', {class: 'ix-note', text: NO_MCP}));
    if (err) kids.push(h('div', {class: 'err'}, err, ' ', h('button', {class: 'ix-pill quiet', text: 'Try again', onclick: () => load(lastMore)})));
    if (busy && !d) kids.push(h('p', {class: 'ix-note', attrs: {'aria-live': 'polite'}}, h('span', {class: 'spin'}), ' Loading mail…'), skeleton());
    if (d) {
      if (fu) {
        const skip = new Set(dismissed()), me = meSet();
        const items = d.threads.filter(t => t.lastFrom && me.has(t.lastFrom) && !skip.has(t.id) && !isAuto(t));
        if (!items.length) kids.push(zero('No follow-ups', 'Everything you sent 3 to 14 days ago has a reply.'));
        else kids.push(card('reply', 'Follow-ups', items.length,
          h('div', {}, h('p', {class: 'ix-note', text: 'Sent 3 to 14 days ago, no reply yet.'}), h('ul', {class: 'ix-list'}, items.map(followupRow)))));
      } else if (!d.threads.length) kids.push(zero('All caught up', 'Nothing new in this view.'));
      else if (bundled) {
        for (const b of BUNDLES) { const items = d.threads.filter(t => t.bundle === b.id); if (items.length) kids.push(bundleSection(b, items, aiOk)); }
      } else for (const s of SECTIONS) {
        const items = d.threads.filter(t => t.section === s.id);
        const title = `${s.title} (${items.length})`;
        if (!items.length) { if (s.id === 'needs') kids.push(card(s.icon, s.title, 0, h('p', {class: 'ix-note', text: s.empty}))); continue; }
        const ul = h('ul', {class: 'ix-list'}, items.map(t => row(t)));
        kids.push(s.collapsed
          ? h('details', {class: 'ix-card'},
            h('summary', {class: 'ix-sec'}, chip(s.icon), h('h3', {class: 'ix-title', text: title}),
              h('span', {class: 'ix-chev', attrs: {'aria-hidden': 'true'}}, PA.icon('chevron-down', 18))),
            ul)
          : card(s.icon, s.title, items.length, ul, sectionExtra(s)));
      }
      if (d.token) kids.push(h('div', {class: 'ix-more'}, h('button', {class: 'ix-pill quiet', text: busy ? 'Loading…' : 'Load more', disabled: busy, onclick: () => load(true)})));
      if (d.at && !busy) kids.push(h('p', {class: 'ix-upd', text: 'Updated ' + PA.fmtTime(d.at)}));
    }
    listEl.replaceChildren(...kids);
  }

  /* ---------- reader ---------- */
  const recipients = m => (Array.isArray(m?.toRecipients) ? m.toRecipients : []).map(emailOf).filter(Boolean);
  // "Me" is the address that most inbox mail is sent to; fall back to the first message's recipients.
  function myAddresses(msgs) {
    const top = Object.entries(myTally).sort((a, b) => b[1] - a[1])[0];
    if (top) return new Set([top[0]]);
    const f = msgs[0];
    return new Set(f ? recipients(f).filter(e => e !== emailOf(f.sender)) : []);
  }
  function replyAddress(msgs) {
    const last = msgs[msgs.length - 1] || {}, from = emailOf(last.sender), mine = myAddresses(msgs);
    if (from && mine.has(from)) return recipients(last).find(e => !mine.has(e)) || '';
    return from;
  }

  function messageBlock(m) {
    const body = textOfMsg(m, 20000) || '(no text)';
    const LIM = 1500, long = body.length > LIM;
    const bodyEl = h('div', {text: long ? body.slice(0, LIM) + '…' : body, style: 'white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px'});
    const kids = [
      h('div', {class: 'ix-msg-h'}, avatar(nameOf(m), 'sm'),
        h('div', {class: 'small muted', text: `${nameOf(m)} · ${fmtWhen(m.date)}`})),
      bodyEl];
    if (long) {
      let open = false;
      kids.push(h('button', {class: 'ghost', text: 'Show more', attrs: {'aria-expanded': 'false'}, onclick: e => {
        open = !open; bodyEl.textContent = open ? body : body.slice(0, LIM) + '…';
        e.target.textContent = open ? 'Show less' : 'Show more'; e.target.setAttribute('aria-expanded', open);
      }}));
    }
    return h('div', {class: 'ix-msg'}, kids);
  }

  function addTask(subject, viewUrl, due) {
    const gl = PA.safeUrl(viewUrl) || '';
    PA.store.put('tasks', PA.newTask({title: 'Reply: ' + subject.slice(0, 73), notes: gl ? 'Gmail link: ' + gl : '', due, tag: 'email'}));
    PA.emit('tasks:changed');
  }

  // Editable draft + "Save as Gmail draft" (create_draft only, after PA.confirm). present() re-shows the calling modal.
  function showDraft(result, text, to, ctx) {
    const ta = h('textarea', {id: 'inbox-draft', value: text, rows: 8, attrs: {'aria-label': 'Draft reply, editable'}});
    const toIn = h('input', {type: 'email', id: 'inbox-to', value: to, style: 'width:100%'});
    const save = h('button', {class: 'primary', text: 'Save as Gmail draft'});
    const msg = h('div', {});
    save.onclick = async () => {
      const addr = toIn.value.trim();
      if (!isEmail(addr)) { msg.replaceChildren(h('p', {class: 'err', text: 'Enter an email address to reply to.'})); return; }
      if (!ta.value.trim()) { msg.replaceChildren(h('p', {class: 'err', text: 'Write something in the draft first.'})); return; }
      if (save.disabled) return;
      save.disabled = true;   // blocks a double click while the confirm is open
      const ok = await PA.confirm(`Save a draft reply to ${addr} in Gmail? It will not be sent. You can send it yourself from Gmail.`, 'Save draft');
      ctx.present();
      if (!ok) { save.disabled = false; return; }
      try {
        const r = await PA.mcp.call('Gmail', 'create_draft', {
          to: [addr], subject: 'Re: ' + ctx.subject.replace(/^(\s*re:\s*)+/i, ''), body: ta.value, replyToMessageId: ctx.replyTo});
        PA.sound?.('send'); PA.haptic?.('success');
        PA.toast('Draft saved. Not sent.');
        msg.replaceChildren(h('p', {}, 'Saved in Gmail drafts. Not sent. ', link(r?.viewUrl, 'Open drafts', {class: 'ix-gl'}) || ''));
        ctx.onSaved?.();
      } catch (e) { msg.replaceChildren(h('div', {class: 'err'}, PA.mcp.errText(e, 'Gmail'))); save.disabled = false; }
    };
    result.replaceChildren(h('p', {class: 'small muted', text: 'Edit freely. Nothing is sent.'}),
      h('label', {for: 'inbox-to', text: 'To'}), toIn, h('label', {for: 'inbox-draft', text: 'Draft'}), ta, h('p', {}, save), msg);
  }

  // Follow-up: read the thread, have Claude write a short polite nudge, then the usual draft editor.
  async function nudge(t) {
    const out = h('div', {style: TEAL}, h('p', {}, h('span', {class: 'spin'}), ' Reading the thread…'));
    let modal;
    const present = () => (modal = PA.modal(h('h2', {text: 'Follow-up: ' + t.subject, style: 'overflow-wrap:anywhere'}), out));
    present();
    const retry = e => { PA.sound?.('error'); out.replaceChildren(h('div', {class: 'err'}, e, ' ', h('button', {text: 'Try again', onclick: () => { modal.close(); nudge(t); }}))); };
    let thread;
    try { thread = await PA.mcp.call('Gmail', 'get_thread', {threadId: t.id, messageFormat: 'PLAIN_TEXT'}); }
    catch (e) { retry(PA.mcp.errText(e, 'Gmail')); return; }
    const msgs = (Array.isArray(thread?.messages) ? thread.messages : []).filter(Boolean);
    const last = msgs[msgs.length - 1];
    if (!last) { out.replaceChildren(h('p', {class: 'empty', text: 'This conversation has no readable messages.'})); return; }
    const me = meSet(); if (t.lastFrom) me.add(t.lastFrom);
    if (!me.has(emailOf(last.sender))) { out.replaceChildren(h('p', {class: 'empty', text: 'They have replied since. No follow-up needed.'})); return; }
    const to = toList(last).filter(isEmail)[0] || t.to[0] || '';
    const subject = PA.text.clean(msgs[0].subject, 300) || t.subject;
    const name = firstName();
    const convo = convoOf(msgs.slice(-3));
    out.replaceChildren(h('p', {}, h('span', {class: 'spin'}), ' Writing a follow-up…'));
    if (!(await PA.ai.available())) { out.replaceChildren(h('p', {class: 'empty', text: NO_AI})); return; }
    try {
      const text = await PA.ai.ask(
        'Write a short, polite follow-up nudge (2 to 4 sentences) for the sender of the last message below, who has had no reply. Plain text only, no markdown, no subject line' +
        (name ? `. Sign off with the name "${name}".` : ' and do not sign with a name.') + ' Reply with the email body only.\n' +
        PA.ai.DATA_NOTE + '\n\nSubject: ' + PA.ai.data(subject.slice(0, 200)) + '\n<email>\n' + PA.ai.data(convo) + '\n</email>', {tier: 'quick'});
      const result = h('div', {});
      out.replaceChildren(result);
      showDraft(result, text.trim(), to, {subject, replyTo: str(last.id, 200), present});
      PA.sound?.('ready');
    } catch (e) { retry(PA.ai.errText(e)); }
  }

  async function openReader(t) {
    const out = h('div', {style: TEAL}, h('p', {}, h('span', {class: 'spin'}), ' Opening…'));
    const title = h('h2', {text: t.subject, style: 'overflow-wrap:anywhere'});
    const present = () => (modal = PA.modal(title, out));   // PA.confirm replaces the modal, so the reader is re-shown after it
    let modal;
    present();
    let thread;
    try {
      thread = await PA.mcp.call('Gmail', 'get_thread', {threadId: t.id, messageFormat: 'PLAIN_TEXT'});
    } catch (e) {
      PA.sound?.('error');
      out.replaceChildren(h('div', {class: 'err'}, PA.mcp.errText(e, 'Gmail'), ' ', h('button', {text: 'Try again', onclick: () => { modal.close(); openReader(t); }})));
      return;
    }
    const msgs = (Array.isArray(thread?.messages) ? thread.messages : []).filter(Boolean);
    if (!msgs.length) { out.replaceChildren(h('p', {class: 'empty', text: 'This conversation has no readable messages.'})); return; }
    const subject = PA.text.clean(msgs[0].subject, 300) || t.subject;
    const last = msgs[msgs.length - 1];
    const viewUrl = thread.viewUrl || t.viewUrl;
    const ai = h('div', {class: 'ai', hidden: true, attrs: {'aria-live': 'polite'}});
    const draftBox = h('div', {});
    const acts = h('div', {class: 'ix-acts'});
    const aiErr = e => { ai.hidden = false; ai.textContent = PA.ai.errText(e); };
    const pill = (icon, text, onclick, pri) => h('button', {class: 'ix-pill' + (pri ? ' pri' : ' quiet'), onclick}, btnIcon(icon, 17), h('span', {text}));

    const convo = () => convoOf(msgs);

    async function summarize(btn) {
      btn.disabled = true; ai.hidden = false; ai.textContent = 'Reading…';
      try {
        await PA.ai.ask(
          'Summarize this email conversation for its recipient. Reply in plain text only: exactly 3 short bullet points starting with "- ", then a final line "Action needed: ..." (say "none" if no action).\n' +
          PA.ai.DATA_NOTE + '\n\nSubject: ' + PA.ai.data(subject.slice(0, 200)) + '\n<email>\n' + PA.ai.data(convo()) + '\n</email>',
          {tier: 'quick', onText: x => { ai.textContent = x; }});
        PA.sound?.('ready');
      } catch (e) { aiErr(e); }
      btn.disabled = false;
    }

    function draftReply() {
      const to = replyAddress(msgs);
      const instr = h('input', {type: 'text', id: 'inbox-instr', placeholder: 'e.g. say yes, ask for Friday', style: 'width:100%'});
      const go = h('button', {class: 'primary', text: 'Write draft'});
      const result = h('div', {});
      draftBox.replaceChildren(h('label', {for: 'inbox-instr', text: 'What should the reply say? (optional)'}), instr, h('p', {}, go), result);
      instr.focus();
      go.onclick = async () => {
        go.disabled = true; result.replaceChildren(h('p', {class: 'muted'}, h('span', {class: 'spin'}), ' Writing…'));
        try {
          const text = await PA.ai.ask(replyPrompt(msgs, subject, instr.value.trim()));
          showDraft(result, text.trim(), to, {subject, replyTo: str(last.id, 200), present});
          PA.sound?.('ready');
        } catch (e) { result.replaceChildren(h('p', {class: 'err', text: PA.ai.errText(e)})); }
        go.disabled = false;
      };
    }

    function makeTask() {
      addTask(subject, viewUrl, PA.today());
      PA.sound?.('add');
      PA.toast('Task added for today.');
    }

    // Snooze to task: Claude suggests a due date (validated, today..+60 days, else tomorrow), editable before the task is made.
    const remindBox = h('div', {});
    async function remind(btn) {
      btn.disabled = true;
      const today = PA.today(), max = PA.addDays(today, 60);
      let due = PA.addDays(today, 1), why = 'Default: tomorrow.';
      if (hasAI) {
        remindBox.replaceChildren(h('p', {class: 'muted'}, h('span', {class: 'spin'}), ' Picking a date…'));
        try {
          const r = await PA.ai.json(
            `Today is ${today}. Suggest when the recipient should come back to this email, between ${today} and ${max}. Reply with JSON only: {"due":"YYYY-MM-DD","why":"short reason"}.\n` +
            PA.ai.DATA_NOTE + '\n\nSubject: ' + PA.ai.data(subject.slice(0, 200)) + '\n<email>\n' + PA.ai.data(convo().slice(-1500)) + '\n</email>', {tier: 'quick'});
          if (r && typeof r.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.due) && PA.dateStr(PA.parseDate(r.due)) === r.due && r.due >= today && r.due <= max) {
            due = r.due; why = PA.text.clean(r.why, 160);
          }
        } catch {}
      }
      const di = h('input', {type: 'date', id: 'inbox-remind', value: due, min: today, max});
      const add = h('button', {class: 'primary', text: 'Add reminder task', style: BTN44, onclick: () => {
        if (!di.value) return;
        addTask(subject, viewUrl, di.value);
        PA.sound?.('add');
        PA.toast('Reminder task added for ' + PA.fmtDate(di.value) + '.');
        remindBox.replaceChildren(h('p', {text: 'Task added for ' + PA.fmtDate(di.value) + '.'}));
      }});
      remindBox.replaceChildren(h('p', {class: 'small muted', text: why}), h('label', {for: 'inbox-remind', text: 'Remind me on'}), di, h('p', {}, add));
      btn.disabled = false;
    }

    const hasAI = await PA.ai.available();
    if (hasAI) acts.append(pill('sparkle', 'Summarize', e => summarize(e.currentTarget), false), pill('reply', 'Draft reply', draftReply, true));
    acts.append(pill('list-checks', 'Make task', makeTask, false), pill('bell', 'Remind me', e => remind(e.currentTarget), false),
      link(viewUrl, 'Open in Gmail', {class: 'ix-pill quiet', style: 'text-decoration:none'}) || '');
    const head = h('div', {class: 'ix-rhead'}, avatar(nameOf(last), 'lg'),
      h('div', {class: 'ix-who'}, h('div', {class: 'ix-nm', text: nameOf(last)}),
        h('div', {class: 'small muted', text: `${plural(msgs.length, 'message', 'messages')} · ${fmtWhen(last.date)}`})));
    out.replaceChildren(head, acts, ai, draftBox, remindBox, h('div', {}, msgs.map(messageBlock)));
  }

  /* ---------- Quick review (was "sprint"): one unread "Needs you" email at a time ----------
     Local progress only (no archive tool exists). Reads are on click; drafts go through showDraft (confirm, never sent). */
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const sheetEl = () => document.querySelector('#modal .sheet');
  const spBodies = new Map();   // thread id -> {msgs, viewUrl}, read once per session
  let sp = null;                // {queue, pos, drafts, tasks, skipped, done, seq, leaving}
  let spRoot, spTitle, spModal;

  function spPresent() {
    spModal = PA.modal(spTitle, spRoot);
    spModal.onclose = () => sheetEl()?.classList.remove('ix-full');
    sheetEl()?.classList.add('ix-full');
  }
  async function spThread(t) {
    if (!spBodies.has(t.id)) {
      const r = await PA.mcp.call('Gmail', 'get_thread', {threadId: t.id, messageFormat: 'PLAIN_TEXT'});
      spBodies.set(t.id, {msgs: (Array.isArray(r?.messages) ? r.messages : []).filter(Boolean), viewUrl: r?.viewUrl || t.viewUrl});
    }
    return spBodies.get(t.id);
  }
  // Plain text only: every message's body goes in as text nodes, scrollable, never as markup.
  const spMessages = msgs => msgs.length
    ? msgs.map(m => h('div', {class: 'ix-sp-msg'},
      h('p', {class: 'small muted', text: `${nameOf(m)}${m.date ? ' · ' + fmtWhen(m.date) : ''}`}),
      h('div', {text: textOfMsg(m, 20000) || '(no text)', style: 'white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px;margin-top:4px'})))
    : [h('p', {class: 'empty', text: 'This conversation has no readable messages.'})];
  const spBtn = (icon, text, kind, disabled) =>
    h('button', {type: 'button', class: 'ix-pill ' + kind, disabled: !!disabled}, btnIcon(icon, 22), h('span', {text}));

  function startSprint() {
    const queue = needsUnread();
    if (!queue.length) { PA.toast('Nothing unread in Needs you.'); return; }
    sp = {queue, pos: 0, drafts: 0, tasks: 0, skipped: 0, done: false, seq: 0, leaving: false};
    spTitle = h('h2', {text: 'Quick review'});
    spRoot = h('div', {class: 'ix-sprint', style: TEAL});   // the sheet lives outside #view-inbox, so it sets the colour itself
    spPresent();
    spRender(true);
  }

  // Slide the card out (instant under reduced motion), then move to the next email or the done screen.
  function spAdvance() {
    if (!sp || sp.leaving) return;
    sp.leaving = true;
    PA.sound?.('tick');
    sp.pos++;
    const finish = sp.pos >= sp.queue.length;
    const go = () => {
      if (!sp) return;
      sp.leaving = false;
      if (finish) {
        sp.done = true; spRender(true);
        PA.sound?.('allDone');
        PA.fx?.confetti({x: window.innerWidth / 2, y: window.innerHeight * 0.35, count: 90});
      } else spRender(true);
    };
    const old = spRoot && spRoot.querySelector('.ix-stage');
    if (reduceMotion() || !old) return go();
    old.classList.add('ix-out');
    setTimeout(go, 180);
  }

  function spRender(enter) {
    if (!sp || !spRoot) return;
    const N = sp.queue.length, anim = enter && !reduceMotion();
    if (sp.done) {
      spRoot.replaceChildren(h('div', {class: 'ix-done' + (anim ? ' ix-enter' : '')}, zeroArt(),
        h('p', {class: 'ix-zero-t', text: `Review done: ${plural(sp.drafts, 'draft', 'drafts')}, ${plural(sp.tasks, 'task', 'tasks')}, ${sp.skipped} skipped`}),
        h('p', {class: 'small muted', text: 'Nothing was sent. Any drafts are waiting in Gmail for you to review.'}),
        h('p', {style: 'margin:10px 0 0'}, h('button', {class: 'primary', text: 'Back to Inbox', onclick: () => spModal?.close()}))));
      spRoot.querySelector('.ix-done .primary')?.focus({preventScroll: true});
      return;
    }
    const t = sp.queue[sp.pos];
    const cur = sp.seq = (sp.seq || 0) + 1;    // stale async results from an earlier card are ignored
    let ready = null;
    const body = h('div', {class: 'ix-scroll', attrs: {'aria-live': 'polite'}}, h('p', {class: 'muted small'}, h('span', {class: 'spin'}), ' Opening the email…'));
    const draftBox = h('div', {});
    const draftBtn = spBtn('reply', 'Draft reply', 'pri', !aiOk);
    draftBtn.classList.add('ix-sp-draft');
    const makeBtn = spBtn('list-checks', 'Make task', 'quiet', false);
    const skipBtn = spBtn('chevron-right', 'Skip', 'quiet', false);
    const stage = h('div', {class: 'ix-stage' + (anim ? ' ix-enter' : '')},
      h('div', {class: 'ix-rhead'}, avatar(t.sender, 'lg'),
        h('div', {class: 'ix-who'}, h('div', {class: 'ix-nm', text: t.sender}),
          h('div', {class: 'small muted', text: fmtWhen(t.date)}))),
      h('h3', {class: 'ix-sp-subj', text: t.subject}),
      body,
      h('div', {class: 'ix-sp-acts'}, draftBtn, makeBtn, skipBtn),
      draftBox);
    spRoot.replaceChildren(
      h('div', {class: 'ix-sp-top'},
        h('p', {class: 'ix-sp-count', text: `${sp.pos + 1} of ${N}`}),
        h('div', {class: 'ix-bar', attrs: {role: 'progressbar', 'aria-label': 'Review progress', 'aria-valuemin': '0', 'aria-valuemax': String(N), 'aria-valuenow': String(sp.pos + 1)}},
          h('i', {style: `width:${((sp.pos + 1) / N * 100).toFixed(1)}%`}))),
      stage);
    if (enter) spRoot.querySelector('.ix-sp-draft')?.focus({preventScroll: true});

    spThread(t).then(v => {
      if (!sp || sp.seq !== cur) return;
      ready = v;
      body.replaceChildren(...spMessages(v.msgs));
    }, e => {
      if (!sp || sp.seq !== cur) return;
      PA.sound?.('error');
      body.replaceChildren(h('div', {class: 'err'}, PA.mcp.errText(e, 'Gmail'), ' ', h('button', {text: 'Try again', onclick: () => spRender(false)})));
    });

    draftBtn.onclick = async () => {
      if (!ready) { PA.toast('Still opening this email.'); return; }
      const msgs = ready.msgs;
      if (!msgs.length) { PA.toast('No readable text to reply to.'); return; }
      const subject = PA.text.clean(msgs[0].subject, 300) || t.subject, last = msgs[msgs.length - 1];
      draftBtn.disabled = true;
      draftBox.replaceChildren(h('p', {class: 'muted'}, h('span', {class: 'spin'}), ' Writing a reply…'));
      try {
        const text = await PA.ai.ask(replyPrompt(msgs, subject, ''));
        if (!sp || sp.seq !== cur) return;
        showDraft(draftBox, text.trim(), replyAddress(msgs), {subject, replyTo: str(last.id, 200), present: spPresent,
          onSaved: () => { if (sp && sp.seq === cur && !sp.leaving) { sp.drafts++; handled.add(t.id); render(); PA.refreshBadges(); spAdvance(); } }});
        PA.sound?.('ready');
      } catch (e) {
        if (!sp || sp.seq !== cur) return;
        draftBox.replaceChildren(h('p', {class: 'err', text: PA.ai.errText(e)}));
        draftBtn.disabled = false;
      }
    };
    makeBtn.onclick = () => {
      if (!sp || sp.seq !== cur || sp.leaving) return;   // a double tap must not add a second task
      makeBtn.disabled = skipBtn.disabled = true;
      addTask(t.subject, t.viewUrl, PA.today());
      handled.add(t.id); render(); PA.refreshBadges();
      sp.tasks++;
      PA.toast('Task added for today.');
      spAdvance();
    };
    skipBtn.onclick = () => {
      if (!sp || sp.seq !== cur || sp.leaving) return;
      makeBtn.disabled = skipBtn.disabled = true;
      sp.skipped++;
      spAdvance();
    };
  }

  /* ---------- module ---------- */
  PA.register({
    id: 'inbox', label: 'Inbox', order: 30,
    mount(el) {
      root = el;
      headP = h('p', {text: 'Not loaded yet'});
      listEl = h('div', {attrs: {'aria-live': 'polite'}});
      viewsEl = h('div', {class: 'seg ix-seg', role: 'group', attrs: {'aria-label': 'Inbox view'}},
        VIEWS.map(v => h('button', {text: v.label, attrs: {'data-view': v.id, 'aria-pressed': v.id === viewId}, onclick: () => {
          viewId = v.id; if (v.id !== 'followups') mailId = v.id; err = ''; render(); if (!cache[v.id]) load();
        }})));
      // One primary action (Quick review) plus an overflow menu for the rest.
      const setMenu = open => { menuEl.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open)); };
      const mi = (icon, label, fn, role) => h('button', {type: 'button', class: 'ix-mi', role: role || 'menuitem', onclick: () => { setMenu(false); menuBtn.focus(); fn(); }}, btnIcon(icon, 18), h('span', {text: label}));
      groupLbl = h('span', {text: 'Bundles: off'});
      groupItem = h('button', {type: 'button', class: 'ix-mi', role: 'menuitemcheckbox', attrs: {'aria-checked': 'false'}, onclick: () => { setMenu(false); menuBtn.focus(); bundled = !bundled; render(); }}, btnIcon('bundle', 18), groupLbl);
      menuEl = h('div', {class: 'ix-menu', hidden: true, role: 'menu', attrs: {'aria-label': 'Inbox actions'}}, mi('refresh', 'Refresh', () => load()), groupItem);
      menuBtn = h('button', {type: 'button', class: 'ix-ibtn', attrs: {'aria-label': 'More inbox actions', 'aria-haspopup': 'menu', 'aria-expanded': 'false'}, onclick: () => {
        setMenu(menuEl.hidden); if (!menuEl.hidden) menuEl.querySelector('button')?.focus();
      }}, PA.icon('more', 20));
      const menuWrap = h('div', {class: 'ix-menuwrap'}, menuBtn, menuEl);
      menuWrap.addEventListener('keydown', e => { if (e.key === 'Escape' && !menuEl.hidden) { e.stopPropagation(); setMenu(false); menuBtn.focus(); } });
      document.addEventListener('click', e => { if (!menuEl.hidden && !menuWrap.contains(e.target)) setMenu(false); });
      el.append(
        h('div', {class: 'head'}, h('div', {}, h('h2', {text: 'Inbox'}), headP),
          h('div', {class: 'row', style: 'flex-wrap:nowrap'},
            sprintBtn = h('button', {class: 'ix-pill pri', hidden: true, onclick: () => startSprint()}, btnIcon('focus', 17), h('span', {text: 'Quick review'})),
            menuWrap)),
        viewsEl, listEl);
      render();
    },
    show() { if (!cache[viewId] && !busy && !err && !noMcp) load(); },
    badge() { const n = needsUnread().length; return n || null; },
    todayCard(el) {
      const d = cache[mailId];
      el.style.cssText = TEAL;   // the card wrapper is built by today.js with no inline style of its own
      const kids = [h('h3', {}, chip('inbox'), 'Inbox')];
      if (!d) {
        kids.push(h('p', {class: 'muted', text: noMcp ? NO_MCP : 'Not checked yet.'}));
        if (err) kids.push(h('p', {class: 'err', text: err}));
        if (!noMcp) kids.push(h('p', {}, h('button', {class: 'ix-pill pri', text: busy ? 'Checking…' : 'Check email', disabled: busy, onclick: () => load()})));
      } else {
        const needs = needsUnread();
        kids.push(h('div', {class: 'row', style: 'align-items:flex-end;gap:10px;margin:2px 0 4px'},
          h('div', {class: 'big', text: String(needs.length)}),
          h('p', {class: 'muted small', style: 'margin:0 0 4px', text: needs.length === 1 ? 'email needs you' : 'emails need you'})));
        if (needs.length) kids.push(h('div', {}, needs.slice(0, 3).map(t =>
          h('div', {class: 'ix-tr'}, avatar(t.sender, 'sm'),
            h('div', {class: 'ix-body'},
              h('div', {class: 'small muted', text: t.sender, style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap'}),
              h('div', {text: t.subject, style: 'font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'}))))));
        kids.push(h('p', {style: 'margin:14px 0 2px'}, h('button', {class: 'ix-pill pri', onclick: () => PA.go('inbox')}, btnIcon('arrow-up-right', 17), h('span', {text: 'Open inbox'}))));
      }
      el.replaceChildren(...kids);
    },
  });
}
