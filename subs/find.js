/* Find screen (Find squad): a Gmail scan that finds subscriptions for the user to review. Nothing is saved until approved.
   Pipeline (team/gmail-study.md):
     Pass 1  ranked search_threads queries over 400 days (paging capped) -> clean previews -> drop noise by rule ->
             group by a stable key (Stripe acct id, Google Play order base / product, App Store app, sender domain) ->
             Claude shortlists real subscriptions and names at most one thread per group that needs its body.
     Pass 2  get_thread for those only (max 15, newest first), bodies de-duplicated and redacted; App Store receipts keep
             only their "Renews" lines -> one more Claude call extracts the records -> each validated with PA.subs.newSub.
   Privacy: email text only goes into Claude prompts, redacted (PA.text.redact) and inside <emails> with PA.ai.DATA_NOTE.
   Nothing from email is logged, stored raw, or shown except through textContent. resultCountEstimate is never used.
   Exposes PA.find = {scan(), stop(), state(), _t: pure helpers for tests}. */
{
  'use strict';
  const S = PA.subs, T = PA.text;
  const DAYS = 400, MAX_SEARCH = 20, MAX_BODIES = 15, BODY_CAP = 2500, LINES_PER_CALL = 60, GROUPS_PER_CALL = 8, MAX_SHORTLIST_CALLS = 3;
  const PER_GROUP_LINES = 8, BUCKET_BODIES = 3, MAX_EXTRACT_CALLS = 10;   // MAX_EXTRACT_CALLS: a mailbox full of senders cannot trigger endless Claude calls
  const QUERIES = [
    {q: 'from:(email.apple.com OR googleplay-noreply@google.com) subject:(subscription OR receipt OR "order receipt" OR "billing problem")', pages: 3},
    {q: 'from:stripe.com', pages: 2},
    {q: 'subject:(subscription OR membership OR renewal OR renew OR "your plan" OR "free trial" OR "trial ends" OR "trial ending") -category:promotions', pages: 2},
    {q: '("auto-renew" OR "automatically renew" OR "will renew" OR "next billing" OR "billing date" OR "trial ends" OR "free trial") -category:promotions', pages: 2},
    {q: '(cancelled OR canceled OR "has ended" OR expired OR expiring OR paused OR "payment declined" OR "billing problem" OR "update your payment") (subscription OR membership)', pages: 2},
    {q: '("price will change" OR "price is changing" OR "price increase" OR "new price") (subscription OR membership OR plan) -category:promotions', pages: 1},
    {q: 'category:promotions subject:(trial) ("trial ends" OR "trial starts" OR "your trial")', pages: 1, days: 120},
  ];
  // shared or very broad sender domains are left out of the per-vendor pass (platform mail is covered by query 1)
  const BROAD = new Set(['apple.com', 'google.com', 'amazon.com', 'microsoft.com', 'sony.com', 'disney.com', 'uber.com', 'walmart.com']);
  const BNPL = new Set(['klarna', 'afterpay', 'affirm', 'sezzle', 'zip', 'zippay', 'quadpay', 'clearpay', 'paybright', 'splitit', 'katapult', 'uplift', 'laybuy', 'atome']);

  /* ---------- pure helpers ---------- */
  const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
  const MONEY = /(?:[$€£¥]|us\$)\s?\d|\d[\d,]*\.\d{2}\s?(?:usd|eur|gbp|cad|aud)\b/i;
  const SUBWORD = /subscri|membership|renew|\btrial\b|your plan|\bplan\b|billing|premium|auto-renew/;
  const KIND = [
    ['declined', /declined|billing problem|payment (?:failed|issue|problem)|couldn'?t (?:process|charge)|could not (?:process|charge)|update your payment|fix (?:your )?payment|suspended|card (?:has )?expired|past due/],
    ['ended', /has ended|have ended|(?:membership|subscription|plan) (?:has )?ended|\bcancell?ed\b|cancellation (?:confirmed|is complete)|downgraded to (?:a )?free|expired|expiring|expires on|will expire|will not renew|won'?t renew/],
    ['paused', /\bpaused\b|pause is ending|pause ends/],
    ['trial', /free trial|total:\s*free/],
    ['intro', /[$€£]\s?\d[\d.,]*(?:\s?\/\s?[a-z]+)? (?:every [a-z]+ )?for (?:the first )?\d+ (?:months?|weeks?|years?),? then|trial [$€£]\s?\d/],
    ['trial', /trial (?:ends|ending|starts|started|has started|period|will end)|your trial/],
    ['price', /price (?:change|increase|is changing|will change|update)|new price|changing the price|increasing/],
    ['receipt', /receipt|charged|\bpaid\b|payment received|renewed|renews|invoice|order (?:id|number)|will (?:automatically )?renew/],
  ];
  const kindOf = text => { for (const [k, re] of KIND) if (re.test(text)) return k; return 'other'; };

  // one search thread -> a clean preview, or null
  function normThread(t) {
    if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !ID_RE.test(t.id)) return null;
    const msgs = (Array.isArray(t.messages) ? t.messages : []).filter(m => m && typeof m === 'object');
    if (!msgs.length) return null;
    const m = msgs.reduce((a, b) => (Date.parse(b.date) || 0) >= (Date.parse(a.date) || 0) ? b : a);
    const dn = Array.isArray(m.addressDisplayNames) ? m.addressDisplayNames.find(x => x && typeof x === 'object') : null;
    const sender = String(m.sender || dn?.emailAddress || '').toLowerCase().replace(/^.*</, '').replace(/>.*$/, '').trim().slice(0, 200);
    const d = new Date(m.date), ok = !isNaN(d);
    const subject = T.clean(m.subject, 200), hasSnippet = typeof m.snippet === 'string';
    const snippet = hasSnippet ? T.clean(m.snippet, 200) : '';
    const labels = (Array.isArray(m.labelIds) ? m.labelIds : []).filter(x => typeof x === 'string').slice(0, 20);
    const text = T.fold(subject + ' ' + snippet);
    return {id: t.id, ts: ok ? d.getTime() : 0, date: ok ? PA.dateStr(d) : '', sender, domain: (sender.split('@')[1] || '').replace(/[^a-z0-9.-]/g, ''),
      name: T.clean(dn?.displayName, 80), subject, snippet, hasSnippet, labels, text, kind: kindOf(text), money: MONEY.test(subject + ' ' + snippet)};
  }

  const platformOf = p => p.domain === 'stripe.com' ? 'stripe'
    : /(^|\.)apple\.com$/.test(p.domain) && (/email\.apple\.com$/.test(p.domain) || /receipt|subscri/.test(p.text)) ? 'apple'
    : p.domain === 'google.com' && /googleplay/.test(p.sender) ? 'play' : 'direct';

  // a reason string when the preview is obviously not a subscription, else ''
  function noise(p) {
    const plat = platformOf(p), t = p.text;
    if (BNPL.has(S.vendorKey(p.domain)) || BNPL.has(S.vendorKey(p.name)) || /payment \d+ of \d+|\b(?:1st|2nd|3rd|\dth|first|second|third|final|last) (?:payment|installment|instalment)\b|pay in \d\b|\binstal+ments?\b/.test(t)) return 'installments';
    if (p.labels.includes('CATEGORY_PROMOTIONS') && !/trial/.test(T.fold(p.subject))) return 'promotion';
    if (/\bdelivered\b|has shipped|out for delivery|your package|tracking number|\barriving\b/.test(t)) return 'delivery';
    if (/\b(?:deposit|wager|casino|sportsbook|betting)\b/.test(t)) return 'deposit';
    if (plat === 'direct' && /\border (?:#|number|total|confirmation|confirmed)|your (?:\S+ )?order\b/.test(t) && !SUBWORD.test(t)) return 'order';
    if (/newsletter|no subscription needed|unsubscribe from/.test(t) && !p.money) return 'newsletter';
    if (!p.hasSnippet && !SUBWORD.test(T.fold(p.subject))) return 'no preview';
    if (/security alert|new sign-?in|card (?:was )?added|verify your (?:email|account)|password/.test(t) && !p.money) return 'account notice';
    return '';
  }

  // stable grouping key (gmail-study §5): never the App Store / Play / Stripe sender itself
  function groupKey(p) {
    const plat = platformOf(p);
    if (plat === 'stripe') { const m = p.sender.match(/\+(acct_[a-z0-9]+)@/); return 'stripe:' + (m ? m[1] : S.vendorKey(p.name) || 'unknown'); }
    if (plat === 'play') {
      const sop = (p.subject + ' ' + p.snippet).match(/SOP\.([\d-]{6,})\.\./i);
      if (sop) return 'play:sop:' + sop[1];
      const m = p.subject.match(/subscription to (.+)$/i) || p.subject.match(/for your (.+?) subscription/i) || p.snippet.match(/\(by ([^)]+)\)/i);
      const k = m && S.vendorKey(m[1]);
      return k ? 'play:' + k : 'play:*';
    }
    if (plat === 'apple') {
      const m = p.snippet.match(/\bApp (.+?) Subscription\b/);
      const k = m && S.vendorKey(m[1]);
      return k ? 'apple:' + k : 'apple:*';
    }
    return 'v:' + (S.vendorKey(p.domain) || S.vendorKey(p.name) || 'unknown');
  }

  // the text was doubled (HTML part + alt part flattened): keep one copy
  function dedupeBody(s) {
    const t = String(s || '').trim();
    const head = t.slice(0, 120);
    if (head.length > 40) {
      let i = t.indexOf(head, 40);
      while (i > 0) { if (t.slice(0, i).trim() === t.slice(i).trim()) return t.slice(0, i).trim(); i = t.indexOf(head, i + 1); }
    }
    return t;
  }
  // App Store receipt: only "Renews" item rows count, de-duplicated by (product, price); totals and In-App Purchase rows are ignored
  function appStoreLines(body) {
    const lines = String(body || '').split('\n'), out = [], seen = new Set();
    for (let i = 0; i < lines.length; i++) {
      if (!/\bRenews\b/.test(lines[i])) continue;
      const row = lines[i].replace(/\[[^\]]*\]\([^)]*\)/g, ' ').replace(/https?:\/\/\S+/g, ' ').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
      let price = (row.match(/[$€£]\s?\d[\d,]*\.\d{2}/) || [])[0] || '';
      for (let j = i + 1; !price && j < Math.min(lines.length, i + 3); j++) {
        if (/\bRenews\b|Subtotal|TOTAL|\bTax\b/i.test(lines[j])) break;
        price = (lines[j].match(/^\s*\|?\s*([$€£]\s?\d[\d,]*\.\d{2})\s*\|?\s*$/) || [])[1] || '';
      }
      const product = row.replace(/\s*\bRenews\b.*$/, '').trim().slice(0, 120);
      const renews = (row.match(/\bRenews ([A-Z][a-z]{2,8}\.? \d{1,2}, \d{4})/) || [])[1] || '';
      const key = T.fold(product) + '|' + price;
      if (!product || seen.has(key)) continue;
      seen.add(key);
      out.push({product, price, renews});
    }
    return out;
  }
  // Google Play receipt facts: order base (same across renewals), item, price
  function playFacts(body) {
    const b = String(body || '');
    const sop = b.match(/SOP\.([\d-]{6,})\.\.(\d+)/i);
    const item = (b.match(/^(?:Item|Subscription):\s*(.+)$/im) || [])[1] || '';
    const price = b.match(/Price:\s*([$€£]\s?\d[\d,]*\.\d{2})\s*\/\s*(week|month|year)/i);
    const names = [...item.matchAll(/\(([^()]+)\)/g)].map(m => m[1].replace(/^by\s+/i, ''));
    return {base: sop ? sop[1] : '', n: sop ? +sop[2] : 0, item: item.slice(0, 120), names, price: price ? price[1] : '', per: price ? price[2] : ''};
  }
  // generic trim: drop repeated lines, cut the footer, keep it short
  function trimBody(s) {
    let t = dedupeBody(s).replace(/\r/g, '');
    const seen = new Set();
    t = t.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(l => { if (!l) return false; if (l.length > 12 && seen.has(l)) return false; seen.add(l); return true; }).join('\n');
    const foot = t.search(/\n[^\n]*(?:unsubscribe|privacy policy|all rights reserved|©|terms of (?:use|sale|service))/i);
    if (foot > 300) t = t.slice(0, foot);
    return t;
  }
  const MONEYV = /([$€£])\s?(\d[\d,]*\.\d{2})/;
  const centsOf = s => { const m = String(s || '').match(MONEYV); if (!m) return 0; const c = Math.round(parseFloat(m[2].replace(/,/g, '')) * 100); return c > 0 && c <= S.MAX_CENTS ? c : 0; };
  // a charge amount stated in a preview or body ("charged $17.99", "Amount paid $8.00", "Price: $4.99/week"), else 0
  const chargeOf = s => centsOf((String(s || '').match(/(?:amount paid|charged|total|price|paid|billed)[^$€£\d\n]{0,24}[$€£]\s?\d[\d,]*\.\d{2}/i) || [])[0]);

  // https links in a body that look like account / cancel pages (never from Claude)
  function cancelLinks(body) {
    const out = [];
    for (const m of String(body || '').matchAll(/https:\/\/[^\s<>()|\]"'`]+/g)) {
      const u = PA.safeUrl(m[0].replace(/[.,;:]+$/, ''));
      if (!u) continue;
      let url; try { url = new URL(u); } catch { continue; }
      if (url.username || url.password) continue;
      const p = (url.hostname + url.pathname).toLowerCase();
      if (/unsub|privacy|terms|legal|reportaproblem|help\.|\/help|support/.test(p)) continue;
      const score = /cancel/.test(p) ? 3 : /subscri|membership/.test(p) ? 2 : /account|manage|billing|plan/.test(p) ? 1 : 0;
      if (score) out.push({url: url.href.slice(0, 500), host: url.hostname, score});
    }
    return out.sort((a, b) => b.score - a.score);
  }

  // curated vendor for a candidate: exact key, longest key prefix (>= 5 letters), the vendor's own name, or a unique sender domain
  function matchVendor(name, domain) {
    const list = Array.isArray(PA.vendors) ? PA.vendors : [];
    const nk = S.vendorKey(name);
    if (nk) {
      let best = list.find(v => v.key === nk || S.vendorKey(v.name) === nk);
      if (!best) for (const v of list) if (v.key.length >= 5 && nk.startsWith(v.key) && (!best || v.key.length > best.key.length)) best = v;
      if (best) return best;
    }
    if (domain && !BROAD.has(regDomain(domain))) {
      const hits = list.filter(v => (v.domains || []).some(d => regDomain(d) === regDomain(domain)));
      if (hits.length === 1) return hits[0];
    }
    return null;
  }
  const regDomain = d => { const p = String(d || '').toLowerCase().split('.').filter(Boolean); return p.length > 2 && ['co', 'com', 'org', 'net', 'ac'].includes(p[p.length - 2]) ? p.slice(-3).join('.') : p.slice(-2).join('.'); };

  // price history from dated charges (+ a future price change): an entry whenever the amount differs from the one before
  function history(entries) {
    const ok = entries.filter(e => e && PA.date.isYmd(e.date) && Number.isInteger(e.amount) && e.amount > 0 && e.amount <= S.MAX_CENTS)
      .sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    const out = [];
    for (const e of ok) if (!out.length || out[out.length - 1].amount !== e.amount) out.push({date: e.date, amount: e.amount});
    return out.slice(-24);
  }

  /* ---------- state ---------- */
  let st = {phase: 'idle'};   // idle | running | review | empty | error | stopped
  let run = 0, ctrl = null, root = null, render = () => {}, progress = () => {};
  const scanPref = () => { const p = PA.store.pref('scan'); return {lastScan: typeof p.lastScan === 'string' ? p.lastScan : '', dismissed: Array.isArray(p.dismissed) ? p.dismissed.filter(x => typeof x === 'string').slice(0, 500) : []}; };
  // progress updates the running card in place (rebuilding it would swap the Stop button under the pointer)
  const setProgress = (text, frac) => { if (st.phase !== 'running') return; st.step = text; st.frac = Math.max(st.frac || 0, Math.min(1, frac)); progress(); };
  const stopped = id => id !== run;
  const isAbort = e => e && (e.code === 'cancelled' || e.name === 'AbortError');

  async function scan() {
    if (st.phase === 'running') return;   // a double click never starts two scans
    const id = ++run;
    ctrl = new AbortController();
    const signal = ctrl.signal;
    st = {phase: 'running', step: 'Starting', frac: 0.02, problems: [], started: Date.now()};
    render();
    try {
      const res = await pipeline(id, signal);
      if (stopped(id)) return;
      const today = PA.today();
      PA.store.setPref('scan', {...PA.store.pref('scan'), lastScan: today, dismissed: scanPref().dismissed});
      st = {phase: res.cands.length ? 'review' : 'empty', cands: res.cands, problems: res.problems, hidden: res.hidden};
      PA.sound?.(res.cands.length ? 'ready' : 'notify');
      render();
      fire({added: 0, found: res.cands.length});
    } catch (e) {
      if (stopped(id)) return;
      if (isAbort(e)) { st = {phase: 'stopped'}; render(); return; }
      st = {phase: 'error', msg: e && e.__claude ? PA.ai.errText(e) : PA.mcp.errText(e, 'Gmail')};
      PA.sound?.('error');
      render();
    } finally { if (id === run) ctrl = null; }
  }
  function stop() {
    if (st.phase !== 'running') return;
    run++;
    try { ctrl?.abort(); } catch {}
    ctrl = null;
    st = {phase: 'stopped'};
    render();
  }
  const fire = detail => { try { document.dispatchEvent(new CustomEvent('scan:done', {detail})); } catch {} PA.emit('scan:done', detail); };
  const claude = async (prompt, signal) => { try { return await PA.ai.json(prompt, {signal}); } catch (e) { if (!isAbort(e) && e && typeof e === 'object') e.__claude = true; throw e; } };
  const check = (id, signal) => { if (stopped(id) || signal.aborted) throw {code: 'cancelled'}; };

  async function pipeline(id, signal) {
    const problems = [];
    /* pass 1: search */
    const jobs = QUERIES.map(x => ({q: x.q + ` newer_than:${x.days || DAYS}d`, pages: x.pages}));
    const doms = [...new Set((Array.isArray(PA.vendors) ? PA.vendors : []).flatMap(v => v.domains || []).map(d => String(d).toLowerCase()).filter(d => /^[a-z0-9.-]+$/.test(d) && !BROAD.has(d)))];
    for (let i = 0; i < doms.length; i += 8)
      jobs.push({q: `from:(${doms.slice(i, i + 8).join(' OR ')}) (subscription OR membership OR renew OR renewal OR plan OR trial OR receipt OR billing) -category:promotions newer_than:${DAYS}d`, pages: 1});
    const seen = new Map();
    let calls = 0, failedSearch = 0, okSearch = 0;
    for (let j = 0; j < jobs.length && calls < MAX_SEARCH; j++) {
      let token = '';
      for (let page = 0; page < jobs[j].pages && calls < MAX_SEARCH; page++) {
        check(id, signal);
        setProgress(`Searching your email (search ${j + 1} of ${jobs.length}, ${seen.size} emails found)`, 0.03 + 0.32 * (j / jobs.length));
        calls++;
        let r;
        try {
          r = await PA.mcp.call('Gmail', 'search_threads', {query: jobs[j].q, pageSize: 50, view: 'THREAD_VIEW_SUMMARY', ...(token ? {pageToken: token} : {})}, {signal});
        } catch (e) {
          if (isAbort(e) || stopped(id)) throw {code: 'cancelled'};
          failedSearch++;
          if (!okSearch && failedSearch >= 2) throw e;   // the connector itself is failing: show the error
          if (/not_in_manifest|not_granted|server_not_connected|server_not_found|needs_reauth|capability/.test(String(e?.code))) throw e;
          break;
        }
        okSearch++;
        for (const t of (r && Array.isArray(r.threads) ? r.threads : []).slice(0, 50)) {
          const p = normThread(t);
          if (p && !seen.has(p.id)) seen.set(p.id, p);
        }
        token = r && typeof r.nextPageToken === 'string' && r.nextPageToken.length < 200 ? r.nextPageToken : '';
        if (!token) break;
      }
    }
    check(id, signal);
    if (!okSearch) throw {code: 'tool_error', message: 'search failed'};
    if (failedSearch) problems.push(`${failedSearch} of ${failedSearch + okSearch} searches failed, so some emails were not checked.`);

    /* local clean-up and grouping */
    setProgress(`Sorting ${seen.size} emails`, 0.36);
    const groups = new Map();
    let dropped = 0;
    for (const p of seen.values()) {
      if (noise(p)) { dropped++; continue; }
      const key = groupKey(p);
      if (!groups.has(key)) groups.set(key, {key, platform: key.split(':')[0] === 'v' ? 'direct' : key.split(':')[0], bucket: key.endsWith(':*'), threads: [], bodies: new Map()});
      groups.get(key).threads.push(p);
    }
    for (const g of groups.values()) g.threads.sort((a, b) => b.ts - a.ts);
    if (!groups.size) return {cands: [], problems, hidden: 0};

    /* Claude shortlist */
    const list = [...groups.values()];
    list.forEach((g, i) => { g.gid = 'g' + (i + 1); });
    const keep = g => { const k = new Set(g.threads.slice(0, 3)); g.threads.forEach(t => { if (t.kind !== 'other' && t.kind !== 'receipt') k.add(t); }); return [...k].slice(0, PER_GROUP_LINES); };
    const line = (g, p) => T.redact([g.gid, p.id, p.date, p.domain, g.platform === 'direct' || g.platform === 'stripe' ? p.name : '', p.subject, p.snippet].join(' | '), 600).replace(/\n/g, ' ');
    const chunks = [];
    let cur = [], n = 0;
    for (const g of list) {
      const ls = keep(g).map(p => line(g, p));
      if (n + ls.length > LINES_PER_CALL && cur.length) { chunks.push(cur); cur = []; n = 0; }
      cur.push(...ls); n += ls.length;
    }
    if (cur.length) chunks.push(cur);
    let short = null;
    for (let c = 0; c < Math.min(chunks.length, MAX_SHORTLIST_CALLS); c++) {
      check(id, signal);
      setProgress(`Asking Claude which of ${groups.size} senders are subscriptions`, 0.38 + 0.08 * (c / chunks.length));
      const out = await claude(shortlistPrompt(chunks[c]), signal);
      const arr = out && typeof out === 'object' && Array.isArray(out.groups) ? out.groups.slice(0, 200) : null;
      if (arr) { short ||= new Map(); for (const x of arr) if (x && typeof x === 'object' && typeof x.group === 'string') short.set(x.group, x); }
    }
    check(id, signal);
    const byGid = new Map(list.map(g => [g.gid, g]));
    let chosen;
    const need = new Set();
    if (short && short.size) {
      chosen = [];
      for (const [gid, x] of short) {
        const g = byGid.get(gid);
        if (!g || x.isSubscription !== true) continue;
        chosen.push(g);
        const tid = typeof x.needBodyThreadId === 'string' ? x.needBodyThreadId : '';
        if (tid && g.threads.some(t => t.id === tid)) need.add(tid);
      }
      // groups Claude did not get to (over the call cap) follow the local rule
      for (const g of list) if (!short.has(g.gid) && chunks.length > MAX_SHORTLIST_CALLS) { chosen.push(g); localNeed(g, need); }
    } else {
      // Claude gave no usable shortlist: keep every group with a subscription signal and fetch one body where previews lack an amount
      chosen = list.filter(g => g.platform !== 'direct' || g.threads.some(t => SUBWORD.test(t.text) || t.kind !== 'other'));
      chosen.forEach(g => localNeed(g, need));
    }
    // platform buckets (App Store / Play receipts with no product in the preview): read a few of the newest
    for (const g of chosen) if (g.bucket) g.threads.slice(0, BUCKET_BODIES).forEach(t => need.add(t.id));

    /* pass 2: bodies */
    const all = new Map([...seen.values()].map(p => [p.id, p]));
    const order = [...need].map(i => all.get(i)).filter(Boolean).sort((a, b) => b.ts - a.ts);
    const fetch = order.slice(0, MAX_BODIES);
    if (order.length > MAX_BODIES) problems.push(`Read the ${MAX_BODIES} newest emails; ${order.length - MAX_BODIES} more were skipped. Scan again later to pick them up.`);
    let failedBodies = 0;
    const bodies = new Map();
    for (let i = 0; i < fetch.length; i++) {
      check(id, signal);
      setProgress(`Reading ${i + 1} of ${fetch.length} emails`, 0.48 + 0.3 * (i / Math.max(1, fetch.length)));
      try {
        const th = await PA.mcp.call('Gmail', 'get_thread', {threadId: fetch[i].id, messageFormat: 'PLAIN_TEXT'}, {signal});
        const msgs = (th && Array.isArray(th.messages) ? th.messages : []).filter(m => m && typeof m === 'object');
        const m = msgs.reduce((a, b) => !a || (Date.parse(b.date) || 0) >= (Date.parse(a.date) || 0) ? b : a, null);
        const raw = m && typeof m.plaintextBody === 'string' ? m.plaintextBody.slice(0, 60000) : '';
        if (raw) bodies.set(fetch[i].id, raw);
      } catch (e) {
        if (isAbort(e) || stopped(id)) throw {code: 'cancelled'};
        failedBodies++;
      }
    }
    if (failedBodies) problems.push(`${failedBodies} ${failedBodies === 1 ? 'email' : 'emails'} could not be opened, so some details may be missing.`);
    check(id, signal);

    /* regroup platform receipts by what their bodies say */
    const gs = new Map(chosen.map(g => [g.key, g]));
    const facts = new Map();   // threadId -> {kind:'apple', lines} | {kind:'play', ...}
    for (const [tid, raw] of bodies) {
      const p = all.get(tid), plat = platformOf(p);
      if (plat === 'apple') facts.set(tid, {kind: 'apple', lines: appStoreLines(dedupeBody(raw))});
      if (plat === 'play') facts.set(tid, {kind: 'play', ...playFacts(raw)});
    }
    for (const g of [...gs.values()]) {
      if (!(g.bucket && g.platform === 'play')) continue;
      for (const t of g.threads.slice()) {
        const f = facts.get(t.id);
        if (!f || !f.base) continue;
        const target = platformGroup(gs, 'play', [...f.names, f.item], 'play:sop:' + f.base);
        target.threads.push(t);
        g.threads = g.threads.filter(x => x !== t);
      }
      if (!g.threads.some(t => facts.has(t.id))) gs.delete(g.key);
    }
    for (const g of gs.values()) g.threads.sort((a, b) => b.ts - a.ts);
    // groups with nothing useful left (a bucket whose bodies were not read) are skipped
    const final = [...gs.values()].filter(g => g.threads.length && !(g.bucket && !g.threads.some(t => bodies.has(t.id))));

    /* final extraction */
    const thread2group = new Map();
    for (const g of final) for (const t of g.threads) thread2group.set(t.id, g);
    const blocksAll = final.map(g => ({g, text: groupBlock(g, bodies, facts)}));
    const blocks = blocksAll.slice(0, MAX_EXTRACT_CALLS * GROUPS_PER_CALL);
    if (blocksAll.length > blocks.length) problems.push(`Read the ${blocks.length} most likely of ${blocksAll.length} senders. Scan again later to pick up the rest.`);
    const items = [];
    let failedAi = 0, okAi = 0;
    const nCalls = Math.ceil(blocks.length / GROUPS_PER_CALL);
    for (let c = 0; c < nCalls; c++) {
      check(id, signal);
      setProgress(`Asking Claude for the details (${c + 1} of ${nCalls})`, 0.8 + 0.17 * (c / nCalls));
      const part = blocks.slice(c * GROUPS_PER_CALL, (c + 1) * GROUPS_PER_CALL);
      const ids = new Set(part.flatMap(b => b.g.threads.map(t => t.id)));
      try {
        const out = await claude(extractPrompt(part), signal);
        okAi++;
        const arr = out && typeof out === 'object' && Array.isArray(out.subscriptions) ? out.subscriptions.slice(0, 60) : [];
        for (const it of arr) if (it && typeof it === 'object' && typeof it.threadId === 'string' && ids.has(it.threadId)) items.push(it);
      } catch (e) {
        if (isAbort(e) || stopped(id)) throw {code: 'cancelled'};
        failedAi++;
        if (nCalls === 1 || (!okAi && c === nCalls - 1)) throw e;
      }
    }
    if (failedAi) problems.push('Claude could not read part of your email, so the list may be incomplete. Try again to fill it in.');
    setProgress('Checking the results', 0.98);
    const built = build(items, thread2group, gs, bodies, facts, all);
    const dismissed = new Set(scanPref().dismissed);
    const cands = built.filter(c => !dismissed.has(c.vendor) && !dismissed.has(c.key));
    return {cands, problems, hidden: built.length - cands.length};
  }

  function localNeed(g, need) {
    if (g.bucket) return;
    if (g.threads.some(t => t.money) && g.threads.some(t => /\d{4}|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d/.test(t.text))) return;
    const t = g.threads.find(x => x.kind === 'receipt') || g.threads.find(x => x.kind !== 'declined') || g.threads[0];
    if (t) need.add(t.id);
  }
  // the named group of a platform that an item belongs to (prefix match on the product key), or a new one under `fallback`
  function platformGroup(gs, plat, names, fallback) {
    const keys = names.map(x => S.vendorKey(x)).filter(k => k && k.length >= 3);
    for (const g of gs.values()) {
      if (g.platform !== plat || g.bucket) continue;
      const gk = g.key.slice(plat.length + 1);
      if (g.key === fallback || keys.some(k => (gk.length >= 4 && k.startsWith(gk)) || (k.length >= 4 && gk.startsWith(k)))) return g;
    }
    const g = {key: fallback, platform: plat, bucket: false, threads: []};
    gs.set(fallback, g);
    return g;
  }

  function groupBlock(g, bodies, facts) {
    const lines = [];
    for (const p of g.threads.slice(0, PER_GROUP_LINES)) lines.push(`email ${p.id} | ${p.date} | ${p.domain} | ${g.platform === 'direct' || g.platform === 'stripe' ? p.name : ''} | ${p.subject} | ${p.snippet}`);
    let used = 0;
    for (const p of g.threads) {
      if (!bodies.has(p.id) || used >= 3) continue;
      used++;
      const f = facts.get(p.id);
      let body;
      if (f && f.kind === 'apple') body = f.lines.length ? 'App Store receipt. Subscription lines only (each "Renews"); ignore totals:\n' + f.lines.map(l => `- ${l.product} | ${l.price || 'price not shown'} | Renews ${l.renews || '?'}`).join('\n') : 'App Store receipt with one-off purchases only (no subscription lines).';
      else body = trimBody(bodies.get(p.id));
      lines.push(`text of email ${p.id}:\n${body}`);
    }
    return T.redact(lines.join('\n'), BODY_CAP * 2);
  }

  function shortlistPrompt(lines) {
    return 'You help a person find their recurring subscriptions in their billing emails. ' + PA.ai.DATA_NOTE + '\n' +
      'Each line inside <emails> is: group | threadId | date | sender domain | sender name | subject | preview. Lines with the same group come from the same company or product. Personal details were removed.\n' +
      'For each group decide if it shows a paid recurring subscription or membership (free trials that turn into a paid plan count, and so do ones that were cancelled or ended). ' +
      'Not subscriptions: one-off orders, in-app purchases, deliveries, newsletters and marketing, deposits, buy-now-pay-later installment plans, account or security notices.\n' +
      'For each subscription group: if the amount, billing cycle or next date is missing from its previews, set needBodyThreadId to the threadId of its newest receipt or renewal email (one per group at most); otherwise "".\n' +
      'Answer with JSON only: {"groups":[{"group":"g1","isSubscription":true,"name":"short product name","needBodyThreadId":""}]}\n' +
      '<emails>\n' + PA.ai.data(lines.join('\n')) + '\n</emails>';
  }
  function extractPrompt(blocks) {
    const cur = S.settings().currency;
    return 'Extract recurring subscriptions from a person\'s billing emails. ' + PA.ai.DATA_NOTE + '\n' +
      'Inside <emails>, each <group> holds the previews (and sometimes the text) of emails from one company or product. Personal details were removed.\n' +
      'Rules:\n' +
      '- One record per subscription. Leave out one-off orders, in-app purchases, newsletters and buy-now-pay-later installments.\n' +
      '- amount: the latest regular charge for one billing period in major units (9.99), before tax. Never a receipt total, an advert or a one-off price. App Store receipts: use only lines that say "Renews"; one receipt can hold several subscriptions.\n' +
      '- An intro price ("$1.99/month for 3 months, then $9.99/month") is status "active" at the intro amount with priceChange {"amount": later price, "date": when it starts}. It is not a trial.\n' +
      '- status: "trial" only for a free trial (set trialEnd). "cancelled" when an email says cancelled, ended, expired or expiring (nextDate = the date access ends). "paused" when paused. ' +
      'A declined or failed payment is NOT a cancellation: keep "active" and set paymentProblem true.\n' +
      '- A notice of a coming price change: amount stays the current price, priceChange holds the new price and its date.\n' +
      '- cycle: weekly, monthly, quarterly or yearly. Dates as YYYY-MM-DD, or "" when unknown. Today is ' + PA.today() + '.\n' +
      '- currency: an ISO code; use ' + cur + ' when only "$" appears.\n' +
      '- category: one of ' + S.CATEGORIES.join(', ') + '.\n' +
      '- confidence: "high" when a charge or renewal email shows the amount, "medium" when partly guessed, "low" otherwise.\n' +
      '- threadId: the email id the details came from.\n' +
      'Answer with JSON only: {"subscriptions":[{"threadId":"","name":"","vendor":"","amount":0,"currency":"' + cur + '","cycle":"monthly","nextDate":"","category":"Other","status":"active","trialEnd":"","paymentProblem":false,"priceChange":null,"confidence":"high"}]}\n' +
      '<emails>\n' + blocks.map(b => `<group id="${b.g.gid || b.g.key.replace(/[^a-z0-9:]/gi, '')}">\n${PA.ai.data(b.text)}\n</group>`).join('\n') + '\n</emails>';
  }

  /* ---------- Claude items -> validated candidates ---------- */
  function build(items, thread2group, gs, bodies, facts, all) {
    const out = new Map();
    const today = PA.today();
    for (const it of items) {
      const g = thread2group.get(it.threadId), p = all.get(it.threadId);
      if (!g || !p) continue;
      const name = T.clean(it.name, 60);
      if (!name) continue;
      if (BNPL.has(S.vendorKey(it.vendor)) || BNPL.has(S.vendorKey(name)) || /installment|instalment|pay in \d/i.test(name)) continue;
      const f = facts.get(p.id);
      if (f && f.kind === 'apple' && !f.lines.length) continue;   // App Store receipt with one-off items only
      const key = g.bucket ? platformGroup(gs, g.platform, [name], g.platform + ':' + (S.vendorKey(name) || 'x')).key : g.key;
      const ev = (gs.get(key) && !gs.get(key).bucket ? gs.get(key).threads : []).concat(g.bucket ? [p] : []);
      const amount = typeof it.amount === 'number' && Number.isFinite(it.amount) ? Math.round(it.amount * 100) : NaN;
      let status = String(it.status || 'active').toLowerCase();
      const conf = ['high', 'medium', 'low'].includes(it.confidence) ? it.confidence : 'low';
      const notes = [];
      // status rules (gmail-study §7): newest decisive event wins; a declined payment never means cancelled
      const decisive = ev.slice().sort((a, b) => b.ts - a.ts).find(t => ['ended', 'paused', 'trial', 'intro', 'receipt', 'price'].includes(t.kind));
      const declined = ev.some(t => t.kind === 'declined');
      const ended = ev.find(t => t.kind === 'ended');
      if (status === 'cancelled' && !ended && declined) status = 'active';
      if (decisive && decisive.kind === 'ended' && status !== 'cancelled') status = 'cancelled';
      if (decisive && decisive.kind === 'paused' && status === 'active') status = 'paused';
      const intro = ev.some(t => t.kind === 'intro');
      let pc = it.priceChange && typeof it.priceChange === 'object' && typeof it.priceChange.amount === 'number' && Number.isFinite(it.priceChange.amount) && PA.date.isYmd(it.priceChange.date)
        ? {amount: Math.round(it.priceChange.amount * 100), date: it.priceChange.date} : null;
      if (!pc) for (const t of ev) if (t.kind === 'price' && !pc) pc = priceNotice(t.subject + ' ' + t.snippet);
      if (pc && (pc.amount <= 0 || pc.amount > S.MAX_CENTS || pc.amount === amount || pc.date <= today)) pc = null;
      if (status === 'trial' && intro && amount > 0) status = 'active';
      if (intro && status === 'active') notes.push(pc ? `Intro price. It goes up to ${S.fmt(pc.amount, it.currency)} on ${PA.fmtDate(pc.date)}.` : 'Intro price: it goes up later.');
      else if (pc) notes.push(`Price changes to ${S.fmt(pc.amount, it.currency)} on ${PA.fmtDate(pc.date)}.`);
      const problem = status !== 'cancelled' && (declined || it.paymentProblem === true);
      if (problem) notes.push('Payment problem: a recent payment was declined. Check the payment method.');
      let nextDate = PA.date.isYmd(it.nextDate) ? it.nextDate : '';
      const trialEnd = PA.date.isYmd(it.trialEnd) ? it.trialEnd : (status === 'trial' ? nextDate : '');
      if (!nextDate && status === 'trial') nextDate = trialEnd;
      if (!nextDate && p.date && S.CYCLES.includes(it.cycle)) nextDate = S.nextAfter({nextDate: p.date, cycle: it.cycle}, p.date);
      // dated charges for the price history: this item, plus every receipt in the group that states one amount
      const charges = [];
      if (amount > 0 && p.date && ['receipt', 'other', 'trial', 'intro'].includes(p.kind) && !(status === 'trial')) charges.push({date: p.date, amount});
      for (const t of ev) {
        if (t.kind !== 'receipt') continue;
        const ff = facts.get(t.id);
        const c = ff && ff.kind === 'play' && ff.price ? centsOf(ff.price) : bodies.has(t.id) && !(ff && ff.kind === 'apple') ? chargeOf(bodies.get(t.id)) : chargeOf(t.subject + ' ' + t.snippet);
        if (c) charges.push({date: t.date, amount: c});
      }
      if (pc) charges.push(pc);
      const cur = matchVendor(name, g.platform === 'direct' ? p.domain : '');
      const link = cancelLinkFor(g, ev, bodies, p);
      let cancelUrl = '', cancelSource = '';
      const curated = cur && PA.safeUrl(cur.cancelUrl);
      if (g.platform !== 'direct' && link) { cancelUrl = link; cancelSource = 'email'; }
      else if (curated) { cancelUrl = curated; cancelSource = 'curated'; }
      else if (link) { cancelUrl = link; cancelSource = 'email'; }
      const vendor = cur ? cur.key : g.platform === 'direct' ? g.key.slice(2) : S.vendorKey(name);
      const fields = {name, vendor, amount, currency: typeof it.currency === 'string' && it.currency ? it.currency : S.settings().currency, cycle: String(it.cycle || '').toLowerCase(),
        nextDate, category: cur ? cur.category : it.category, status, trialEnd: status === 'trial' ? trialEnd : '',
        cancelUrl, cancelSource, notes: notes.join('\n'), sourceThreadIds: ev.concat([p]).sort((a, b) => b.ts - a.ts).map(t => t.id),
        priceHistory: history(charges), cancelledAt: status === 'cancelled' && ended && ended.date <= today ? ended.date : ''};
      const r = S.newSub(fields);
      if (!r.ok) continue;
      const evidence = (ev.length ? ev : [p]).slice().sort((a, b) => b.ts - a.ts);
      const best = evidence.find(t => t.kind === 'receipt') || evidence[0];
      const cand = {key, vendor: r.sub.vendor, sub: r.sub, confidence: conf, problem, intro, ts: p.ts,
        why: {subject: T.clean(T.redact(best.subject, 200), 90), date: best.date, count: new Set(evidence.map(t => t.id)).size, domain: g.platform === 'direct' ? p.domain : g.platform === 'apple' ? 'App Store' : g.platform === 'play' ? 'Google Play' : 'Stripe'}};
      const prev = out.get(key);
      if (!prev) { out.set(key, cand); continue; }
      // the same subscription from two emails: keep the newest charge, merge evidence and history
      const [a, b] = prev.ts >= cand.ts ? [prev, cand] : [cand, prev];
      const merged = S.newSub({...a.sub, sourceThreadIds: [...a.sub.sourceThreadIds, ...b.sub.sourceThreadIds], priceHistory: history([...a.sub.priceHistory, ...b.sub.priceHistory])});
      out.set(key, {...a, sub: merged.ok ? merged.sub : a.sub, confidence: rank(a.confidence) >= rank(b.confidence) ? a.confidence : b.confidence,
        why: {...a.why, count: a.why.count + b.why.count}});
    }
    return [...out.values()].sort((a, b) => rank(b.confidence) - rank(a.confidence) || a.sub.name.localeCompare(b.sub.name));
  }
  // "from $4.99/week to $5.99/week starting Jan 2, 2027" -> {amount, date} (a full date is required)
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function dateIn(s) {
    const m = String(s || '').match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2}),? (\d{4})\b/i);
    if (!m) return '';
    const ymd = `${m[3]}-${PA.date.pad2(MONTHS.indexOf(m[1].toLowerCase()) + 1)}-${PA.date.pad2(+m[2])}`;
    return PA.date.isYmd(ymd) ? ymd : '';
  }
  function priceNotice(s) {
    const m = String(s || '').match(/from [$€£]\s?\d[\d,]*\.\d{2}\S* to ([$€£]\s?\d[\d,]*\.\d{2})/i);
    const amount = m ? centsOf(m[1]) : 0, date = m ? dateIn(String(s).slice(m.index)) : '';
    return amount && date ? {amount, date} : null;
  }
  const rank = c => ({high: 3, medium: 2, low: 1})[c] || 0;
  function cancelLinkFor(g, ev, bodies, p) {
    const own = S.vendorKey(p.domain);
    for (const t of [p, ...ev]) {
      if (!bodies.has(t.id)) continue;
      for (const l of cancelLinks(bodies.get(t.id))) {
        const hk = S.vendorKey(l.host);
        if (g.platform === 'apple' ? /(^|\.)apple\.com$/.test(l.host) : g.platform === 'play' ? /(^|\.)google\.com$/.test(l.host) : g.platform === 'stripe' ? (/(^|\.)stripe\.com$/.test(l.host) || hk === own || hk === S.vendorKey(p.name)) : hk === own) return l.url;
      }
    }
    return '';
  }

  /* ---------- UI ---------- */
  const tracked = c => {
    const subs = PA.store.all('subs');
    const nk = S.vendorKey(c.sub.name);
    return subs.find(s => s.vendor === c.vendor || (nk && S.vendorKey(s.name) === nk)) || null;
  };
  const chip = (text, icon, tone) => {
    const tones = {green: '--ct:var(--green-t);--cx:var(--green-x)', warn: '--ct:var(--warnt);--cx:var(--warnx)', grey: '--ct:var(--card2);--cx:var(--muted)', red: '--ct:var(--dangert);--cx:var(--dangerx)'};
    return PA.h('span', {class: 'tag', style: (tones[tone] || '') + ';gap:4px;white-space:nowrap'}, icon ? PA.icon(icon, 14) : null, text);
  };
  const avatar = sub => {
    const slug = S.catSlug(sub.category);
    return PA.h('span', {attrs: {'aria-hidden': 'true'}, style: `flex:0 0 40px;width:40px;height:40px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:1.05rem;` +
      `background:light-dark(var(--cat-${slug}-x),var(--cat-${slug}-t));color:light-dark(#fff,var(--cat-${slug}-x))`, text: (sub.name.match(/[\p{L}\p{N}]/u) || ['?'])[0].toUpperCase()});
  };
  const STATUS = {active: ['Active', 'check', 'green'], trial: ['Free trial', 'clock', 'warn'], paused: ['Paused', 'pause', 'grey'], cancelled: ['Cancelled', 'x', 'grey']};
  const CONF = {high: ['High confidence', 'check', 'green'], medium: ['Medium confidence', 'info', 'warn'], low: ['Low confidence', 'alert', 'grey']};

  function mount(el) {
    root = el;
    const head = PA.h('div', {class: 'head'}, PA.h('div', null, PA.h('h2', {text: 'Find'}), PA.h('p', {text: 'Scan your Gmail for subscriptions and review what it finds.'})));
    const body = PA.h('div', {class: 'stack-v', style: 'gap:12px'});
    el.append(head, body);
    let checked = new Map();   // key -> bool (user's choice survives re-renders)
    render = () => {
      if (!root) return;
      body.replaceChildren(...view());
    };
    PA.store.on('subs', PA.lazy('find', () => { if (st.phase === 'review') render(); }));
    PA.store.on('prefs', PA.lazy('find', () => { if (st.phase === 'idle') render(); }));
    render();

    function intro(extra) {
      const last = scanPref().lastScan;
      const btn = PA.h('button', {type: 'button', class: 'primary', onclick: () => { PA.sound?.('tap'); scan(); }}, PA.icon('search', 18), st.phase === 'idle' ? 'Scan my Gmail' : 'Scan again');
      btn.disabled = st.phase === 'running';
      return PA.h('div', {class: 'card'},
        PA.h('div', {class: 'row', style: 'gap:10px;align-items:center'}, PA.h('span', {class: 'ic', attrs: {'aria-hidden': 'true'}}, PA.icon('sparkle', 20)), PA.h('h3', {text: 'Find subscriptions in your email', style: 'margin:0'})),
        PA.h('p', {text: 'We read receipt-style emails only when you tap Scan. Nothing is saved until you approve it.'}),
        extra || null,
        PA.h('div', {class: 'row', style: 'flex-wrap:wrap;gap:8px;margin:8px 0 12px'}, btn),
        last && PA.date.isYmd(last) ? PA.h('p', {class: 'muted small', text: 'Last scan: ' + PA.fmtDate(last)}) : null);
    }

    function view() {
      if (st.phase === 'idle') return [intro()];
      if (st.phase === 'running') {
        const text = PA.h('span', {text: st.step || 'Working'});
        const live = PA.h('p', {attrs: {'aria-live': 'polite', role: 'status'}, style: 'display:flex;gap:10px;align-items:center;margin:4px 0 12px'}, PA.h('span', {class: 'spin', attrs: {'aria-hidden': 'true'}}), text);
        const fill = PA.h('i', {style: 'width:0%'});
        const bar = PA.h('div', {class: 'meter', attrs: {role: 'progressbar', 'aria-label': 'Scan progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0'}}, fill);
        progress = () => {
          const pct = Math.round((st.frac || 0) * 100);
          if (text.textContent !== st.step) text.textContent = st.step || 'Working';
          fill.style.width = pct + '%'; bar.setAttribute('aria-valuenow', String(pct));
        };
        progress();
        return [PA.h('div', {class: 'card', attrs: {'aria-busy': 'true'}},
          PA.h('h3', {text: 'Scanning your Gmail'}), live, bar,
          PA.h('div', {class: 'row', style: 'margin:12px 0'}, PA.h('button', {type: 'button', class: 'ghost', onclick: () => { if (Date.now() - (st.started || 0) < 600) return; PA.sound?.('tap'); stop(); }}, PA.icon('x', 18), 'Stop scan')))];
      }
      progress = () => {};
      if (st.phase === 'stopped') return [intro(PA.h('p', {class: 'note', text: 'Scan stopped. Nothing was saved.'}))];
      if (st.phase === 'error') {
        return [intro(), PA.h('div', {class: 'err', attrs: {role: 'alert'}}, PA.icon('alert', 18),
          PA.h('div', {class: 'grow'}, PA.h('p', {text: st.msg || 'Something went wrong.', style: 'margin:0 0 8px'}),
            PA.h('button', {type: 'button', onclick: () => scan()}, PA.icon('refresh', 18), 'Try again')))];
      }
      const notes = (st.problems || []).map(t => PA.h('p', {class: 'note', text: t}));
      if (st.hidden) notes.push(PA.h('p', {class: 'muted small', text: `${st.hidden} you marked as not a subscription ${st.hidden === 1 ? 'is' : 'are'} hidden.`}));
      if (st.phase === 'empty' || !st.cands.length) {
        return [intro(), ...notes, PA.h('div', {class: 'card'}, PA.h('div', {class: 'empty'}, PA.icon('search', 40), PA.h('h3', {text: 'No subscriptions found'}),
          PA.h('p', {text: 'Try again after a receipt arrives, or add one by hand.'}),
          typeof PA.subs.openEdit === 'function' ? PA.h('button', {type: 'button', class: 'ghost', onclick: () => PA.subs.openEdit(null)}, PA.icon('plus', 18), 'Add manually') : null))];
      }
      return [intro(), ...notes, review()];
    }

    function review() {
      const cands = st.cands;
      const rows = cands.map(c => ({c, t: tracked(c)}));
      for (const {c, t} of rows) if (!checked.has(c.key)) checked.set(c.key, !t && c.confidence === 'high');
      const addable = rows.filter(r => !r.t && checked.get(r.c.key));
      const n = addable.length;
      const setAll = on => { for (const r of rows) if (!r.t) checked.set(r.c.key, on); render(); };
      const list = PA.h('ul', {class: 'list', attrs: {'aria-label': 'Subscriptions found'}}, rows.map(r => row(r.c, r.t)));
      const addBtn = PA.h('button', {type: 'button', class: 'primary', disabled: n === 0, onclick: () => add(addable.map(r => r.c))}, PA.icon('plus', 18), n === 1 ? 'Add 1 subscription' : `Add ${n} subscriptions`);
      return PA.h('div', {class: 'card'},
        PA.h('div', {class: 'row', style: 'justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:center'},
          PA.h('h3', {text: `We found ${cands.length}`, style: 'margin:0'}),
          PA.h('div', {class: 'row', style: 'gap:4px'},
            PA.h('button', {type: 'button', class: 'ghost', onclick: () => setAll(true)}, 'Select all'),
            PA.h('button', {type: 'button', class: 'ghost', onclick: () => setAll(false)}, 'Select none'))),
        PA.h('p', {class: 'muted small', text: 'Check what is right before adding. Amounts and dates are read from your email and may be off.'}),
        list,
        PA.h('div', {style: 'position:sticky;bottom:calc(var(--bar, 0px) + 8px + env(safe-area-inset-bottom));display:flex;gap:8px;flex-wrap:wrap;padding:12px 0;background:var(--card);z-index:2'}, addBtn));
    }

    function row(c, t) {
      const s = c.sub;
      const same = t && t.amount === s.amount && t.cycle === s.cycle;
      const box = PA.h('input', {type: 'checkbox', checked: !t && !!checked.get(c.key), disabled: !!t, attrs: {'aria-label': 'Add ' + s.name}, style: 'margin-top:9px;flex:0 0 auto',
        onchange: e => { checked.set(c.key, e.target.checked); PA.sound?.('toggle'); render(); }});
      const [sl, si, stn] = STATUS[s.status] || STATUS.active;
      const [cl, ci, ctn] = CONF[c.confidence] || CONF.low;
      const date = s.status === 'trial' && s.trialEnd ? 'Trial ends ' + PA.fmtDate(s.trialEnd)
        : s.status === 'cancelled' ? (s.nextDate >= PA.today() ? 'Access until ' + PA.fmtDate(s.nextDate) : 'Cancelled')
        : s.status === 'paused' ? 'Paused' : 'Renews ' + PA.fmtDate(S.nextOnOrAfter(s) || s.nextDate);
      const why = `Why we think so: ${c.why.count} ${c.why.count === 1 ? 'email' : 'emails'} from ${c.why.domain}, latest "${c.why.subject}"${c.why.date ? ' on ' + PA.fmtDate(c.why.date) : ''}.`;
      const chips = PA.h('div', {class: 'row', style: 'flex-wrap:wrap;gap:6px;margin:6px 0'},
        chip(sl, si, stn), chip(cl, ci, ctn),
        c.problem ? chip('Payment problem', 'alert', 'red') : null,
        c.intro ? chip('Intro price', 'tag', 'warn') : null,
        t ? chip(same ? 'Already tracked' : 'Already tracked, price differs', 'check', 'grey') : null);
      const actions = PA.h('div', {class: 'row', style: 'flex-wrap:wrap;gap:4px;margin:2px 0 0 -10px'});
      if (t && !same) actions.append(PA.h('button', {type: 'button', class: 'ghost', style: 'padding:0 10px;gap:6px', onclick: () => updatePrice(t, s)}, PA.icon('refresh', 16), `Update price to ${S.fmt(s.amount, s.currency)}`));
      if (!t) {
        actions.append(PA.h('button', {type: 'button', class: 'ghost', style: 'padding:0 10px;gap:6px', attrs: {'aria-label': 'Edit ' + s.name}, onclick: () => edit(c)}, PA.icon('edit', 16), 'Edit'));
        actions.append(PA.h('button', {type: 'button', class: 'ghost', style: 'padding:0 10px;gap:6px', attrs: {'aria-label': s.name + ': not a subscription'}, onclick: () => dismiss(c)}, PA.icon('x', 16), 'Not a subscription'));
      }
      return PA.h('li', {attrs: {'data-key': c.key}},
        box, avatar(s),
        PA.h('div', {class: 'grow', style: 'min-width:0'},
          PA.h('div', {class: 'row', style: 'justify-content:space-between;gap:8px;align-items:baseline'},
            PA.h('strong', {text: s.name, style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0'}),
            PA.h('span', {style: 'font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap', text: S.fmt(s.amount, s.currency) + ' ' + S.per(s.cycle)})),
          PA.h('p', {class: 'muted small', style: 'margin:2px 0', text: `${S.cycleLabel(s.cycle)} · ${date}`}),
          chips,
          PA.h('p', {class: 'muted small', style: 'margin:2px 0;overflow-wrap:anywhere', text: why}),
          s.notes ? PA.h('p', {class: 'small', style: 'margin:2px 0', text: s.notes}) : null,
          actions));
    }

    function edit(c) {
      if (typeof PA.subs.openEdit !== 'function') { PA.toast('Editing opens from the Subscriptions screen. Add it first, then edit it there.'); return; }
      const {id, created, ...fields} = c.sub;
      PA.subs.openEdit(fields);
    }
    function dismiss(c) {
      const p = scanPref();
      const keys = [...new Set([...p.dismissed, c.vendor].filter(Boolean))].slice(-500);
      PA.store.setPref('scan', {...PA.store.pref('scan'), lastScan: p.lastScan, dismissed: keys});
      const before = st.cands;
      st.cands = st.cands.filter(x => x !== c);
      st.hidden = (st.hidden || 0) + 1;
      PA.sound?.('delete');
      render();
      PA.toast(`${c.sub.name} won't be suggested again.`, {action: {label: 'Undo', onClick: () => {
        const q = scanPref();
        PA.store.setPref('scan', {...PA.store.pref('scan'), lastScan: q.lastScan, dismissed: q.dismissed.filter(k => k !== c.vendor)});
        if (st.cands === before || st.phase !== 'review') return;
        st.cands = before; st.hidden = Math.max(0, (st.hidden || 1) - 1); render();
      }}});
    }
    function updatePrice(t, s) {
      const ph = Array.isArray(t.priceHistory) && t.priceHistory.length ? t.priceHistory.slice() : [{date: t.updated ? PA.dateStr(new Date(t.updated)) : PA.today(), amount: t.amount}];
      const date = s.priceHistory.length ? s.priceHistory.filter(e => e.amount === s.amount).map(e => e.date).sort().pop() || PA.today() : PA.today();
      ph.push({date: date > PA.today() ? PA.today() : date, amount: s.amount});
      const r = S.newSub({...t, amount: s.amount, priceHistory: ph});
      if (!r.ok) { PA.toast('That price could not be saved.'); return; }
      PA.store.put('subs', r.sub);
      PA.sound?.('coin');
      PA.toast(`${t.name} now costs ${S.fmt(s.amount, s.currency)}.`);
      render();
    }
    function add(cs) {
      let added = 0;
      for (const c of cs) {
        if (tracked(c)) continue;
        const r = S.newSub(c.sub);
        if (!r.ok) continue;
        PA.store.put('subs', r.sub);
        added++;
      }
      if (!added) return;
      PA.sound?.('add');
      try { PA.fx?.confetti?.({}); } catch {}
      PA.toast(added === 1 ? 'Added 1 subscription.' : `Added ${added} subscriptions.`);
      st = {phase: 'idle'}; checked = new Map();
      render();
      fire({added});
      PA.go('list');
    }
  }

  PA.find = {scan: () => scan(), stop, state: () => st.phase, cands: () => (st.cands || []).map(c => JSON.parse(JSON.stringify(c))),
    _t: {priceNotice, dateIn, normThread, noise, groupKey, appStoreLines, playFacts, dedupeBody, trimBody, cancelLinks, matchVendor, history, chargeOf, kindOf}};
  PA.register({id: 'find', label: 'Find', order: 30, mount});
}
