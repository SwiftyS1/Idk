/* Personal assistant: core. Shared by every module. See assistant/CONTRACT.md.
   Owns: DOM helpers, dates, event bus, toast/modal, store (cloud + local), connectors, Claude, routing. */
window.PA = (() => {
  'use strict';
  const PA = {};
  const mods = [];
  const $ = (s, r = document) => r.querySelector(s);
  const pad = n => String(n).padStart(2, '0');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // resolves undefined if p has not settled within ms (never rejects)
  const within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => undefined), wait(ms).then(() => undefined)]);

  /* ---------- helpers ---------- */
  PA.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  // h('li', {class:'x', text:'safe', onclick:fn, attrs:{'aria-label':'..'}}, child, 'string child')
  PA.h = (tag, props, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'for') el.htmlFor = v;
      else if (k === 'attrs') { for (const [a, b] of Object.entries(v || {})) if (b != null && b !== false) el.setAttribute(a, b === true ? '' : b); }
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (/^(innerHTML|outerHTML|srcdoc|insertAdjacentHTML)$/i.test(k)) throw new TypeError('PA.h: ' + k + ' is not allowed');
      else if (/^(href|src|action|formAction)$/i.test(k)) { const u = PA.safeUrl(v) || (/^(#|mailto:)/.test(String(v)) ? String(v) : null); if (u) el.setAttribute(k, u); }
      else if (k in el) el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
    return el;
  };
  PA.safeUrl = u => (typeof u === 'string' && /^https:\/\//i.test(u.trim())) ? u.trim() : null;
  PA.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  PA.debounce = (fn, ms = 250) => {
    let t;
    const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
    d.cancel = () => clearTimeout(t);
    return d;
  };

  /* ---------- dates / money (always local time) ---------- */
  PA.dateStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  PA.today = () => PA.dateStr(new Date());
  PA.parseDate = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  PA.addDays = (s, n) => { const d = PA.parseDate(s); d.setDate(d.getDate() + n); return PA.dateStr(d); };
  PA.fmtDate = s => s ? PA.parseDate(s).toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'}) : '';
  PA.fmtTime = d => (d instanceof Date ? d : new Date(d)).toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});
  PA.money = (n, cur = 'USD') => {
    try { return new Intl.NumberFormat(undefined, {style: 'currency', currency: cur}).format(+n || 0); }
    catch { return '$' + (+n || 0).toFixed(2); }
  };

  /* ---------- event bus ---------- */
  const subs = {};
  PA.on = (ev, fn) => { (subs[ev] ||= new Set()).add(fn); return () => subs[ev].delete(fn); };
  PA.emit = (ev, data) => [...(subs[ev] || [])].forEach(fn => { try { fn(data); } catch (e) { console.error(e); } });

  /* ---------- toast ---------- */
  // PA.toast(msg, {action?: {label, onClick}}): auto-hides after 2.5 s (5 s when it has an action).
  // Hidden on every tab change (route). Non-blocking: only its own action button takes clicks.
  let toastT;
  const hideToast = () => { clearTimeout(toastT); const t = $('#toast'); if (t) t.classList.remove('on'); };
  PA.toast = (msg, opts) => {
    const t = $('#toast'); if (!t) return;
    const act = opts && opts.action;
    t.replaceChildren(String(msg));
    if (act) t.append(PA.h('button', {type: 'button', class: 'toast-act', text: String(act.label || 'OK'), onclick: () => { hideToast(); try { act.onClick?.(); } catch (e) { console.error(e); } }}));
    t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(hideToast, act ? 5000 : 2500);
  };

  /* ---------- modal: one at a time ---------- */
  let openModal = null;
  const FOCUSABLE = 'input:not([disabled]),textarea:not([disabled]),select:not([disabled]),button:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])';
  const setInert = on => { for (const id of ['top', 'views']) { const e = document.getElementById(id); if (e) e.inert = on; } };
  // PA.modal(...nodes) -> {close, body, onclose?}. Opening another modal closes the current one.
  PA.modal = (...content) => {
    if (openModal) openModal.close();
    const m = $('#modal'), body = $('#modal-body'), sheet = $('.sheet', m);
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const openerKey = opener ? (opener.getAttribute('data-k') ? ['k', opener.getAttribute('data-k')] : opener.id ? ['i', opener.id] : null) : null;
    const nodes = content.flat(Infinity).filter(c => c != null && c !== false).map(c => c instanceof Node ? c : document.createTextNode(String(c)));
    const heading = /^H[23]$/.test(nodes[0]?.nodeName) ? nodes[0] : null;
    if (heading) {
      heading.id ||= 'sheet-title-' + PA.uid();
      nodes[0] = PA.h('div', {class: 'sheet-head'}, heading,
        PA.h('button', {type: 'button', class: 'icon close', attrs: {'aria-label': 'Close'}, onclick: () => close()}, PA.icon ? PA.icon('x', 20) : PA.h('span', {text: 'Close', class: 'small'})));
      sheet.setAttribute('aria-labelledby', heading.id); sheet.removeAttribute('aria-label');
    }
    body.replaceChildren(...nodes);
    m.hidden = false; setInert(true);
    PA.sound?.('open');
    const api = {body};
    const onKey = e => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const f = [...sheet.querySelectorAll(FOCUSABLE)].filter(x => x.offsetParent !== null);
      if (!f.length) { e.preventDefault(); sheet.focus(); return; }
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    const onClick = e => { if (e.target === m) close(); };
    function close() {
      if (openModal !== api) return;
      openModal = null;
      document.removeEventListener('keydown', onKey, true);
      m.removeEventListener('click', onClick);
      m.hidden = true; body.replaceChildren(); setInert(false);
      PA.sound?.('close');
      sheet.removeAttribute('aria-labelledby'); sheet.setAttribute('aria-label', 'Dialog');
      let back = opener;
      if (back && !back.isConnected) { // the list re-rendered behind the modal: focus the replacement with the same key or id
        const k = openerKey && document.querySelector(openerKey[0] === 'k' ? `[data-k="${CSS.escape(openerKey[1])}"]` : '#' + CSS.escape(openerKey[1]));
        back = k || document.querySelector('#tabs [aria-selected=true]');
      }
      if (back) { try { back.focus(); } catch {} }
      try { api.onclose?.(); } catch (e) { console.error(e); }
    }
    api.close = close;
    openModal = api;
    document.addEventListener('keydown', onKey, true);
    m.addEventListener('click', onClick);
    queueMicrotask(() => { if (openModal === api) (body.querySelector('input,textarea,select,button:not(.sheet-head button)') || sheet).focus(); });
    return api;
  };
  // resolves true on OK, false on Cancel / Escape / outside click
  PA.confirm = (text, ok = 'OK') => new Promise(res => {
    const m = PA.modal(
      PA.h('p', {text}),
      PA.h('div', {class: 'row'},
        PA.h('button', {class: 'primary', type: 'button', text: ok, onclick: () => { res(true); m.close(); }}),
        PA.h('button', {type: 'button', text: 'Cancel', onclick: () => m.close()})));
    m.onclose = () => res(false); // no-op if already resolved true
  });

  /* ---------- capabilities (may take up to 60 s to resolve null: never block) ---------- */
  const cap = name => {
    let val = null;
    const p = Promise.resolve().then(() => window.claude?.use ? window.claude.use(name) : null).then(x => (val = x || null), () => null);
    return {now: () => val, ready: ms => within(p, ms).then(() => val)};
  };

  /* ---------- free slots (pure, local time) ---------- */
  // events: [{start: Date, end: Date, allDay}] -> gaps >= minutes between opts.from and opts.to ('HH:MM') on dayStr
  PA.freeSlots = (events, dayStr, minutes, opts = {}) => {
    const at = hm => { const [h, m] = String(hm).split(':').map(Number), d = PA.parseDate(dayStr); d.setHours(h || 0, m || 0, 0, 0); return d; };
    let lo = at(opts.from || '08:00'); const hi = at(opts.to || '21:00');
    if (opts.after instanceof Date && opts.after > lo) lo = opts.after;
    const busy = (events || []).filter(e => e && !e.allDay && e.start instanceof Date && e.end instanceof Date && e.end > lo && e.start < hi)
      .map(e => [Math.max(+e.start, +lo), Math.min(+e.end, +hi)]).sort((a, b) => a[0] - b[0]);
    const out = [], need = minutes * 60000;
    let cur = +lo;
    for (const [s, e] of [...busy, [+hi, +hi]]) {
      if (s - cur >= need) out.push({start: new Date(cur), end: new Date(s)});
      cur = Math.max(cur, e);
    }
    return out;
  };

  // latest normalized calendar events; asks the calendar module, gives up with [] after 8 s
  PA.calendarEvents = () => new Promise(res => {
    let off = () => {}; const t = setTimeout(() => { off(); res([]); }, 8000);
    off = PA.on('calendar:events', ev => { clearTimeout(t); off(); res(Array.isArray(ev) ? ev : []); });
    PA.emit('calendar:need');
  });

  /* ---------- store: private lists, cloud-synced when possible ----------
     Cloud: db at data/users/<id>/lists/<name>/<itemId>. Local mirror: localStorage 'pa:<name>'.
     Items written before the cloud's first real snapshot stay `_dirty` and are pushed after it. */
  const LS = 'pa:';
  const states = {};
  const listeners = {};
  let db = null, uid = null, mode = 'local';
  const lsGet = k => { try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const st = n => states[n] ||= {
    m: new Map(lsGet(LS + n).filter(o => o && typeof o === 'object' && o.id).map(o => [String(o.id), o])),
    tomb: new Set(lsGet(LS + n + ':del').map(String)),
    synced: false, sub: null, inflight: new Set(), chains: new Map(),
  };
  const save = n => { const s = st(n); lsSet(LS + n, [...s.m.values()]); lsSet(LS + n + ':del', [...s.tomb]); };
  // Saved data is untrusted (another device, an older version): coerce known fields to their types on read.
  const S = 's', N = 'n', B = 'b';
  const SCHEMA = {
    tasks: {title: [S, ''], notes: [S, ''], due: [S, ''], time: [S, ''], priority: [S, 'normal'], done: [B, false], doneAt: [N, 0], repeat: [S, ''], tag: [S, ''], estimate: [N, 0], eventId: [S, '']},
    money: {kind: [S, 'expense'], amount: [N, 0], date: [S, ''], category: [S, 'Other'], note: [S, ''], name: [S, ''], dayOfMonth: [N, 1], active: [B, true], vendor: [S, ''], cycle: [S, 'monthly'], source: [S, 'manual'], nextDate: [S, '']},
  };
  const fix = (n, c) => {
    const sc = SCHEMA[n]; if (!sc) return c;
    for (const [k, [t, d]] of Object.entries(sc)) {
      const v = c[k];
      if (t === S && typeof v !== 'string') c[k] = (v == null || typeof v === 'object') ? d : String(v);
      else if (t === N && (typeof v !== 'number' || !Number.isFinite(v))) c[k] = Number.isFinite(+v) && v !== '' && v != null ? +v : d;
      else if (t === B && typeof v !== 'boolean') c[k] = d;
    }
    return c;
  };
  const strip = (o, n) => { const {_dirty, ...c} = o; return fix(n, c); };
  const notify = n => [...(listeners[n] || [])].forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
  const col = n => db.collection('data/users/' + uid + '/lists/' + n);
  // one write at a time per doc
  const chain = (s, id, fn) => {
    const next = (s.chains.get(id) || Promise.resolve()).then(fn, fn);
    s.chains.set(id, next);
    const clean = () => { if (s.chains.get(id) === next) s.chains.delete(id); };
    next.then(clean, clean);
    return next;
  };
  const dbErr = (what, e) => {
    console.warn('store', what, e);
    PA.emit('store:error', {what, err: e});
    if (e?.code === 'quota_exceeded') PA.toast('Storage is full. Delete some old items.');
  };
  function push(n, o) {
    const s = st(n);
    if (!db || !s.synced || s.inflight.has(o.id)) return;
    s.inflight.add(o.id);
    const copy = strip(o);
    chain(s, o.id, () => col(n).doc(o.id).set(copy)).then(() => {
      const cur = s.m.get(o.id);
      if (cur && cur._dirty && cur.updated === o.updated) { delete cur._dirty; save(n); }
    }).catch(e => dbErr('write ' + n, e)).finally(() => {
      s.inflight.delete(o.id);
      const cur = s.m.get(o.id); // edited again while writing
      if (cur && cur._dirty && cur.updated !== o.updated) push(n, cur);
    });
  }
  function remoteDelete(n, id) {
    const s = st(n);
    chain(s, id, () => col(n).doc(id).delete()).then(() => { s.tomb.delete(id); save(n); }).catch(e => { s.tomb.add(id); save(n); dbErr('delete ' + n, e); });
  }
  function onSnap(n, snap) {
    if (snap?.metadata?.fromCache) return;
    const s = st(n), seen = new Set();
    for (const d of snap.docs) {
      const id = String(d.id); seen.add(id);
      if (s.tomb.has(id)) { remoteDelete(n, id); continue; }
      const cur = s.m.get(id), data = {...d.data(), id};
      if (cur && cur._dirty && (cur.updated || 0) >= (data.updated || 0)) continue;
      s.m.set(id, data);
    }
    for (const [id, o] of [...s.m]) if (!seen.has(id) && !o._dirty && !s.inflight.has(id)) s.m.delete(id);
    if (!s.synced) { s.synced = true; for (const id of [...s.tomb]) if (!seen.has(id)) s.tomb.delete(id); }
    for (const o of s.m.values()) if (o._dirty) push(n, o);
    save(n); notify(n);
  }
  function subscribe(n) {
    const s = st(n);
    if (!db || s.sub) return;
    try { s.sub = col(n).onSnapshot(snap => onSnap(n, snap), e => dbErr('read ' + n, e)); }
    catch (e) { dbErr('subscribe ' + n, e); }
  }
  PA.store = {
    get mode() { return mode; },
    ready: null,
    all: n => [...st(n).m.values()].map(o => strip(o, n)).sort((a, b) => (a.created || 0) - (b.created || 0)),
    get: (n, id) => { const o = st(n).m.get(String(id)); return o ? strip(o, n) : null; },
    put(n, obj) {
      const s = st(n), now = Date.now();
      const id = String((obj && obj.id) || PA.uid()), old = s.m.get(id);
      const o = JSON.parse(JSON.stringify({...obj, id, created: old?.created || obj?.created || now, updated: now}));
      o._dirty = true;
      s.m.set(id, o); s.tomb.delete(id); save(n);
      if (db) { subscribe(n); push(n, o); }
      notify(n);
      return strip(o);
    },
    del(n, id) {
      const s = st(n); id = String(id);
      if (!s.m.delete(id)) return;
      if (db && s.synced) remoteDelete(n, id); else s.tomb.add(id);
      save(n); notify(n);
    },
    clear(n) { for (const o of PA.store.all(n)) PA.store.del(n, o.id); },
    on(n, fn) {
      st(n); (listeners[n] ||= new Set()).add(fn);
      subscribe(n);
      return () => listeners[n]?.delete(fn);
    },
    pref: n => { const o = st('prefs').m.get(String(n)); return o ? strip(o) : {}; },
    setPref: (n, v) => PA.store.put('prefs', {...v, id: String(n)}),
  };
  PA.store.ready = (async () => {
    const [d, u] = await Promise.all([cap('db').ready(12000), cap('user').ready(12000)]);
    let id = null;
    try { id = d && u?.id ? await within(u.id(), 8000) : null; } catch {}
    if (d && id) {
      db = d; uid = String(id); mode = 'cloud';
      for (const n of new Set([...Object.keys(states), ...Object.keys(listeners), 'prefs'])) subscribe(n);
    }
    PA.emit('store:mode', mode);
    return mode;
  })();

  /* ---------- connectors ---------- */
  const mcpCap = cap('mcp');
  PA.mcp = {
    ready: mcpCap.ready(15000),
    // resolves the tool's JSON payload; rejects {code, message, server, retryable}
    async call(server, tool, input = {}, opts) {
      const m = mcpCap.now() || await mcpCap.ready(15000);
      if (!m) throw {code: 'not_granted', message: 'Connectors are not available in this view.', server};
      const r = await m.callTool(server, tool, input, opts);
      if (r == null) return null;
      if (r.structuredContent != null) return r.structuredContent;
      const texts = (r.content || []).filter(b => b && b.type === 'text');
      if (texts.length > 1) return texts.map(b => { try { return JSON.parse(b.text); } catch { return b.text; } });
      return r.payload;
    },
    errText(e, server) {
      server = server || e?.server || 'This connector';
      switch (e?.code) {
        case 'needs_reauth': return `${server} needs reconnecting: claude.ai Settings, Connectors.`;
        case 'server_not_connected': case 'server_not_found': return `${server} isn't connected: add it in claude.ai Settings, Connectors.`;
        case 'selection_required': return `Choose which ${server} account to use when claude.ai asks.`;
        case 'not_in_manifest': return `${server} isn't allowed for this page.`;
        case 'approval_required': case 'consent_required': return 'This needs your approval. Try again and choose Allow.';
        case 'blocked_by_policy': return `This ${server} action isn't available here.`;
        case 'server_unavailable': case 'rate_limited': return `${server} is busy. Try again in a moment.`;
        case 'tool_error': return `${server} said: ${String(e.message || 'error').slice(0, 200)}`;
        case 'not_granted': case 'capability_disabled': case 'capability_removed': case 'held_export':
          return e.message || 'Connectors are not available in this view. Open the page on claude.ai.';
        default: return `Something went wrong talking to ${server}. Try again.`;
      }
    },
  };

  /* ---------- Claude ---------- */
  const sampleCap = cap('sample');
  const getSample = async () => sampleCap.now() || sampleCap.ready(15000);
  const noClaude = () => ({code: 'not_granted', message: 'Claude is not available in this view.'});
  PA.ai = {
    available: () => getSample().then(Boolean),
    // ask(prompt|messages, {onText(text), tier:'quick'|'default'|'complex', signal}) -> text
    async ask(input, o = {}) {
      const s = await getSample(); if (!s) throw noClaude();
      const r = await s(input, {cache: false, modelTier: o.tier || o.modelTier || 'default', signal: o.signal, onText: o.onText ? ({text}) => o.onText(text) : undefined});
      return r?.text ?? '';
    },
    async json(input, o = {}) {
      const s = await getSample(); if (!s) throw noClaude();
      return s.json(input, {cache: false, modelTier: o.tier || o.modelTier || 'default', signal: o.signal});
    },
    errText(e) {
      if (e?.code === 'rate_limited') return 'Claude is busy. Wait a minute and try again.';
      if (e?.code === 'not_granted') return 'Claude is not available in this view.';
      return 'Claude could not answer. Try again.';
    },
    // untrusted text placed inside <tag>...</tag> in a prompt: angle brackets swapped so it cannot close the tag
    data: t => String(t ?? '').replace(/</g, '\u2039').replace(/>/g, '\u203a'),
  };

  /* ---------- dictation: one shared recogniser, events go to the active attachment only ---------- */
  const dictCap = cap('dictation');
  let dictActive = null, dictWired = false, dictDenied = false;
  PA.dictation = {
    available: () => dictCap.ready(15000).then(d => !!d && !dictDenied),
    attach(btn, h = {}) {
      const set = on => { btn.setAttribute('aria-pressed', String(on)); btn.setAttribute('aria-label', on ? 'Stop dictation' : 'Start dictation'); };
      const me = {h, set};
      btn.hidden = true; btn.type = 'button'; btn.setAttribute('data-dictation', ''); set(false);
      dictCap.ready(15000).then(d => {
        if (!d || dictDenied) return;
        if (!dictWired) {
          dictWired = true;
          try {
            const txt = e => String((e && typeof e === 'object' ? e.text : e) ?? '').slice(0, 2000);
            d.onPartial(e => dictActive?.h.onPartial?.(txt(e)));
            d.onFinal(e => dictActive?.h.onFinal?.(txt(e)));
            d.onState(e => { const s = e && typeof e === 'object' ? e.state : e; if (dictActive && s !== 'listening' && s !== 'starting') { dictActive.set(false); dictActive = null; } });
          } catch {}
        }
        btn.hidden = false;
      });
      btn.addEventListener('click', () => {
        const d = dictCap.now(); if (!d) return;
        if (dictActive === me) { dictActive = null; set(false); PA.sound?.('micOff'); try { d.stop?.(); } catch {} return; }
        if (dictActive) { dictActive.set(false); try { d.stop?.(); } catch {} }
        dictActive = me; set(true); PA.sound?.('micOn');
        let r; try { r = d.start(); } catch (e) { r = Promise.reject(e); }
        Promise.resolve(r).catch(e => {
          if (dictActive === me) dictActive = null;
          set(false);
          if (e?.code === 'not_granted') { dictDenied = true; document.querySelectorAll('[data-dictation]').forEach(b => { b.hidden = true; }); btn.hidden = true; }
        });
      });
    },
  };

  /* ---------- modules + routing ---------- */
  // PA.register({id, label, order, mount(el), show?(), badge?() -> number|null, todayCard?(el)})
  PA.register = m => { mods.push(m); return m; };
  PA.modules = () => mods.slice();
  let current = null, started = false;
  const hashId = () => { try { return decodeURIComponent((location.hash || '').slice(1)); } catch { return ''; } };
  PA.go = id => { if (hashId() !== id) location.hash = id; route(); };
  function route() {
    if (!mods.length) return;
    const m = mods.find(x => x.id === hashId()) || mods[0];
    for (const x of mods) {
      const on = x === m;
      x._view.hidden = !on;
      x._tab.setAttribute('aria-selected', String(on));
      x._tab.tabIndex = on ? 0 : -1;
    }
    if (current !== m) {
      current = m;
      hideToast();
      try { m._tab.scrollIntoView({block: 'nearest', inline: 'nearest'}); } catch {}
      try { m.show?.(); } catch (e) { console.error(m.id, e); }
      window.scrollTo(0, 0);
      PA.emit('route', m.id);
    }
  }
  PA.refreshBadges = () => {
    for (const m of mods) {
      if (!m._tab) continue;
      let n = null; try { n = m.badge?.(); } catch (e) { console.error(m.id, e); }
      const dot = m._tab.querySelector('.dot');
      n = Number(n) || 0;
      dot.hidden = !(n > 0);
      dot.textContent = n > 99 ? '99+' : n > 0 ? String(n) : '';
      m._tab.setAttribute('aria-label', n > 0 ? `${m.label}, ${n}` : m.label);
    }
  };
  function tick() {
    const el = $('#clock'); if (!el) return;
    const d = new Date();
    el.textContent = d.toLocaleDateString(undefined, {weekday: 'long', month: 'long', day: 'numeric'}) + ' · ' + PA.fmtTime(d);
  }
  const TAB_ICONS = {today: 'sun', tasks: 'list-checks', inbox: 'inbox', calendar: 'calendar', money: 'wallet', ask: 'sparkle'};
  const SECTION_COLOR = {today: 'sun', tasks: 'blue', inbox: 'teal', calendar: 'rose', money: 'green', ask: 'indigo'};
  // PA.ring(value 0..1, {size, label}) -> span.ring with an SVG progress ring (stroke = --c); label text sits in the middle.
  PA.ring = (value, opts = {}) => {
    const size = opts.size || 64, sw = Math.max(5, Math.round(size / 9)), r = (size - sw) / 2, C = 2 * Math.PI * r;
    const v = Math.max(0, Math.min(1, Number(value) || 0)), NS = 'http://www.w3.org/2000/svg';
    const mk = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const svg = mk('svg', {width: size, height: size, viewBox: `0 0 ${size} ${size}`, 'aria-hidden': 'true'});
    svg.append(mk('circle', {class: 'ring-track', cx: size / 2, cy: size / 2, r, fill: 'none', 'stroke-width': sw}),
      mk('circle', {class: 'ring-fill', cx: size / 2, cy: size / 2, r, fill: 'none', 'stroke-width': sw, 'stroke-linecap': 'round',
        'stroke-dasharray': C.toFixed(2), 'stroke-dashoffset': (C * (1 - v)).toFixed(2), transform: `rotate(-90 ${size / 2} ${size / 2})`}));
    const out = PA.h('span', {class: 'ring', style: `width:${size}px;height:${size}px`, attrs: {role: 'img', 'aria-label': (opts.label ? opts.label + ': ' : '') + Math.round(v * 100) + '%'}}, svg);
    if (opts.label) out.append(PA.h('span', {class: 'ring-l', text: String(opts.label), attrs: {'aria-hidden': 'true'}}));
    return out;
  };
  PA.start = () => {
    if (started) return; started = true;
    mods.sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
    const nav = $('#tabs'), views = $('#views');
    nav.setAttribute('role', 'tablist');
    for (const m of mods) {
      m._tab = PA.h('button', {role: 'tab', type: 'button', id: 'tab-' + m.id, attrs: {'aria-controls': 'view-' + m.id, 'aria-selected': 'false'}, onclick: () => { if (current !== m) PA.sound?.('tick'); PA.go(m.id); }},
        PA.h('span', {class: 'ti', attrs: {'aria-hidden': 'true'}}, (PA.icon && TAB_ICONS[m.id] && PA.icon(TAB_ICONS[m.id], 22)) || null),
        PA.h('span', {class: 'tl', text: m.label}), PA.h('span', {class: 'dot', hidden: true}));
      const sc = SECTION_COLOR[m.id] || 'blue';
      m._tab.style.setProperty('--c', 'var(--' + sc + ')'); m._tab.style.setProperty('--ct', 'var(--' + sc + '-t)');
      m._tab.style.setProperty('--cx', 'var(--' + sc + '-x)'); m._tab.style.setProperty('--con', 'var(--' + sc + '-on)');
      m._view = PA.h('section', {class: 'view', id: 'view-' + m.id, role: 'tabpanel', attrs: {'aria-labelledby': 'tab-' + m.id}, hidden: true});
      m._view.style.setProperty('--c', 'var(--' + sc + ')'); m._view.style.setProperty('--ct', 'var(--' + sc + '-t)');
      m._view.style.setProperty('--cx', 'var(--' + sc + '-x)'); m._view.style.setProperty('--con', 'var(--' + sc + '-on)');
      nav.append(m._tab); views.append(m._view);
      try { m.mount(m._view); } catch (e) { console.error(m.id, e); m._view.append(PA.h('p', {class: 'err', text: 'This section failed to load.'})); }
    }
    nav.addEventListener('keydown', e => {
      const i = mods.indexOf(current); let j = -1;
      if (e.key === 'ArrowRight') j = (i + 1) % mods.length;
      else if (e.key === 'ArrowLeft') j = (i - 1 + mods.length) % mods.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = mods.length - 1;
      if (j < 0) return;
      e.preventDefault(); PA.sound?.('tick'); PA.go(mods[j].id); mods[j]._tab.focus();
    });
    const bar = $('.bar');
    if (bar && PA.icon) {
      const sb = PA.h('button', {type: 'button', id: 'sound-btn', class: 'icon sound-btn', attrs: {'aria-label': 'Sounds', 'aria-pressed': 'false'}});
      const paint = () => {
        const on = !!(PA.sound?.enabled?.());
        sb.setAttribute('aria-pressed', String(on)); sb.classList.toggle('off', !on);
        sb.title = on ? 'Sounds on' : 'Sounds off';
        sb.replaceChildren(PA.icon('bell', 20), PA.h('span', {class: 'slash', attrs: {'aria-hidden': 'true'}}));
      };
      sb.addEventListener('click', () => {
        const on = !PA.sound?.enabled?.();
        PA.sound?.set?.(on); paint();
        if (on) PA.sound?.('toggle');
      });
      paint(); bar.append(sb);
    }
    addEventListener('hashchange', route);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); PA.refreshBadges(); } });
    route(); tick(); PA.refreshBadges();
    setInterval(tick, 30000); setInterval(PA.refreshBadges, 60000);
    PA.on('store:mode', PA.refreshBadges);
  };
  return PA;
})();
