/* Personal assistant: core. Shared by every module. See assistant/CONTRACT.md. */
window.PA = (() => {
  'use strict';
  const PA = {};
  const mods = [];
  const $ = (s, r = document) => r.querySelector(s);

  /* ---------- small helpers ---------- */
  PA.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // h('li', {class:'x', text:'safe text', onclick:fn, attrs:{'aria-label':'..'}}, child, 'string child')
  PA.h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'attrs') for (const [a, b] of Object.entries(v)) { if (b != null && b !== false) el.setAttribute(a, b === true ? '' : b); }
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k in el) el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
    return el;
  };
  PA.safeUrl = u => (typeof u === 'string' && /^https:\/\//i.test(u)) ? u : null;
  PA.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const pad = n => String(n).padStart(2, '0');
  PA.dateStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // local
  PA.today = () => PA.dateStr(new Date());
  PA.parseDate = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); }; // local, not UTC
  PA.addDays = (s, n) => { const d = PA.parseDate(s); d.setDate(d.getDate() + n); return PA.dateStr(d); };
  PA.fmtDate = s => { if (!s) return ''; const d = PA.parseDate(s); return d.toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'}); };
  PA.fmtTime = d => (d instanceof Date ? d : new Date(d)).toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});
  PA.money = (n, cur = 'USD') => { try { return new Intl.NumberFormat(undefined, {style: 'currency', currency: cur}).format(+n || 0); } catch { return '$' + (+n || 0).toFixed(2); } };

  /* ---------- event bus ---------- */
  const subs = {};
  PA.on = (ev, fn) => ((subs[ev] ||= new Set()).add(fn), () => subs[ev].delete(fn));
  PA.emit = (ev, data) => (subs[ev] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } });

  /* ---------- toast / modal ---------- */
  let tt;
  PA.toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800); };
  let modalKey = null;
  PA.modal = (...content) => {
    const m = $('#modal'), body = $('#modal-body');
    if (modalKey) document.removeEventListener('keydown', modalKey);
    body.replaceChildren(...content);
    m.hidden = false;
    const close = () => { m.hidden = true; body.replaceChildren(); document.removeEventListener('keydown', key); if (modalKey === key) modalKey = null; };
    const key = e => { if (e.key === 'Escape') close(); };
    modalKey = key;
    document.addEventListener('keydown', key);
    m.onclick = e => { if (e.target === m) close(); };
    setTimeout(() => body.querySelector('input,textarea,select,button')?.focus(), 0);
    return {close, body};
  };
  PA.confirm = (text, ok = 'OK') => new Promise(res => {
    let m;
    const done = v => { m.close(); res(v); };
    m = PA.modal(
      PA.h('p', {text}),
      PA.h('div', {class: 'row'},
        PA.h('button', {class: 'primary', text: ok, onclick: () => done(true)}),
        PA.h('button', {text: 'Cancel', onclick: () => done(false)}))
    );
  });

  /* ---------- capability helpers ---------- */
  const use = name => (window.claude?.use ? Promise.resolve(window.claude.use(name)).catch(() => null) : Promise.resolve(null));
  const within = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(undefined), ms))]);

  /* ---------- store: per-person private lists ----------
     Cloud: db at data/users/<id>/lists/<name>/<itemId> (private to the viewer).
     Fallback: localStorage 'pa:<name>' (this browser only). */
  const LS = 'pa:';
  const mem = {};       // name -> Map(id -> obj)
  const listeners = {}; // name -> Set(fn)
  let db = null, uid = null, mode = 'local';
  const lsRead = n => { try { return JSON.parse(localStorage.getItem(LS + n) || '[]'); } catch { return []; } };
  const lsWrite = n => { try { localStorage.setItem(LS + n, JSON.stringify([...map(n).values()])); } catch {} };
  const map = n => (mem[n] ||= new Map(lsRead(n).filter(o => o && o.id).map(o => [o.id, o])));
  const notify = n => (listeners[n] || []).forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
  const col = n => db.collection('data/users/' + uid + '/lists/' + n);
  const cloudSubs = {};
  const queue = {}; // per-doc write chain (one write at a time per doc)
  const chain = (key, fn) => (queue[key] = (queue[key] || Promise.resolve()).then(fn, fn));
  function subscribeCloud(n) {
    if (!db || cloudSubs[n]) return;
    cloudSubs[n] = col(n).onSnapshot(snap => {
      if (snap.metadata.fromCache) return;
      const m = map(n), cloudIds = new Set();
      for (const d of snap.docs) { cloudIds.add(d.id); m.set(d.id, {...d.data(), id: d.id}); }
      for (const [id, o] of [...m]) if (!cloudIds.has(id)) { if (o._dirty) pushCloud(n, o); else m.delete(id); }
      lsWrite(n); notify(n);
    }, err => { console.warn('db', n, err); PA.emit('store:error', {name: n, err}); });
  }
  function pushCloud(n, o) {
    if (!db) return Promise.resolve();
    const {_dirty, ...clean} = o;
    return chain(n + '/' + o.id, () => col(n).doc(o.id).set(clean)).then(() => {
      const cur = map(n).get(o.id); if (cur && cur._dirty && cur.updated === o.updated) { delete cur._dirty; lsWrite(n); }
    }).catch(e => { console.warn('write', e); if (e?.code === 'quota_exceeded') PA.toast('Storage is full: delete some old items.'); });
  }
  PA.store = {
    get mode() { return mode; },
    ready: null,
    all: n => [...map(n).values()].map(o => ({...o})).sort((a, b) => (a.created || 0) - (b.created || 0)),
    get: (n, id) => { const o = map(n).get(id); return o ? {...o} : null; },
    put(n, obj) {
      const now = Date.now(), old = map(n).get(obj.id);
      const o = JSON.parse(JSON.stringify({...obj, id: obj.id || PA.uid(), created: old?.created || obj.created || now, updated: now}));
      o._dirty = true; map(n).set(o.id, o); lsWrite(n); notify(n);
      pushCloud(n, o);
      const {_dirty, ...ret} = o; return ret;
    },
    del(n, id) {
      map(n).delete(id); lsWrite(n); notify(n);
      if (db) chain(n + '/' + id, () => col(n).doc(id).delete()).catch(e => console.warn('delete', e));
    },
    on(n, fn) { (listeners[n] ||= new Set()).add(fn); subscribeCloud(n); return () => listeners[n].delete(fn); },
    // one settings object per name, e.g. PA.store.pref('money') / PA.store.setPref('money', {...})
    pref: n => ({...(map('prefs').get(n) || {})}),
    setPref: (n, v) => PA.store.put('prefs', {...v, id: n}),
  };
  PA.store.ready = (async () => {
    const [d, u] = await within(Promise.all([use('db'), use('user')]), 12000) || [];
    const id = await (u?.id?.() ?? null);
    if (d && id) { db = d; uid = id; mode = 'cloud'; Object.keys(listeners).concat('prefs').forEach(subscribeCloud); }
    PA.emit('store:mode', mode);
    return mode;
  })();

  /* ---------- connectors ---------- */
  PA.mcp = {
    ready: within(use('mcp'), 15000).then(x => x || null),
    // returns the tool's JSON payload. Throws {code,message,server,retryable}
    async call(server, tool, input = {}, opts) {
      const m = await PA.mcp.ready;
      if (!m) throw {code: 'not_granted', message: 'Connectors are not available in this view.'};
      const r = await m.callTool(server, tool, input, opts);
      if (r.structuredContent != null) return r.structuredContent;
      const texts = (r.content || []).filter(b => b.type === 'text');
      if (texts.length > 1) return texts.map(b => { try { return JSON.parse(b.text); } catch { return b.text; } });
      return r.payload;
    },
    // a plain sentence for an error, by code
    errText(e, server = e?.server || 'This connector') {
      switch (e?.code) {
        case 'needs_reauth': return `${server} needs reconnecting: claude.ai Settings, Connectors.`;
        case 'server_not_connected': case 'server_not_found': return `${server} isn't connected: add it in claude.ai Settings, Connectors.`;
        case 'selection_required': return `Choose which ${server} account to use when claude.ai asks.`;
        case 'not_in_manifest': return `${server} isn't allowed for this page.`;
        case 'approval_required': case 'consent_required': return `This needs your approval. Try again and choose Allow.`;
        case 'blocked_by_policy': return `This ${server} action isn't available here.`;
        case 'server_unavailable': case 'rate_limited': return `${server} is busy. Try again in a moment.`;
        case 'tool_error': return `${server} said: ${String(e.message || 'error').slice(0, 200)}`;
        case 'not_granted': case 'capability_disabled': case 'capability_removed': case 'held_export': return e.message || 'Connectors are not available in this view. Open the page on claude.ai.';
        default: return `Something went wrong talking to ${server}. Try again.`;
      }
    },
  };

  /* ---------- Claude ---------- */
  const sampleP = within(use('sample'), 15000).then(x => x || null);
  PA.ai = {
    available: () => sampleP.then(Boolean),
    // ask(prompt or messages, {onText(text), tier:'quick'|'default'|'complex', signal}) -> text
    async ask(input, o = {}) {
      const s = await sampleP; if (!s) throw {code: 'not_granted', message: 'Claude is not available in this view.'};
      const r = await s(input, {cache: false, modelTier: o.tier || 'default', signal: o.signal, onText: o.onText ? ({text}) => o.onText(text) : undefined});
      return r.text;
    },
    async json(input, o = {}) {
      const s = await sampleP; if (!s) throw {code: 'not_granted', message: 'Claude is not available in this view.'};
      return s.json(input, {cache: false, modelTier: o.tier || 'default', signal: o.signal});
    },
    errText(e) {
      if (e?.code === 'rate_limited') return 'Claude is busy. Wait a minute and try again.';
      if (e?.code === 'not_granted') return 'Claude is not available in this view.';
      return 'Claude could not answer. Try again.';
    },
  };

  /* ---------- modules + routing ---------- */
  // PA.register({id, label, order, mount(el), show?(), badge?() -> number|null, todayCard?(el)})
  PA.register = m => mods.push(m);
  PA.modules = () => mods.slice();
  PA.go = id => { if (location.hash !== '#' + id) location.hash = id; else route(); };
  let current = null;
  function route() {
    const id = (location.hash || '').slice(1);
    const m = mods.find(x => x.id === id) || mods[0];
    for (const x of mods) {
      const on = x === m;
      x._view.hidden = !on;
      x._tab.setAttribute('aria-selected', on);
      x._tab.tabIndex = on ? 0 : -1;
    }
    if (current !== m) { current = m; try { m.show?.(); } catch (e) { console.error(e); } window.scrollTo(0, 0); }
  }
  PA.refreshBadges = () => {
    for (const m of mods) {
      let n = null; try { n = m.badge?.(); } catch {}
      const dot = m._tab.querySelector('.dot');
      if (n) { dot.textContent = n > 99 ? '99+' : n; dot.hidden = false; } else dot.hidden = true;
    }
  };
  function tick() {
    const d = new Date();
    $('#clock').textContent = d.toLocaleDateString(undefined, {weekday: 'long', month: 'long', day: 'numeric'}) + ' · ' + PA.fmtTime(d);
  }
  PA.start = () => {
    mods.sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
    const nav = $('#tabs'), views = $('#views');
    nav.setAttribute('role', 'tablist');
    for (const m of mods) {
      m._tab = PA.h('button', {role: 'tab', id: 'tab-' + m.id, attrs: {'aria-controls': 'view-' + m.id}, onclick: () => PA.go(m.id)}, m.label, PA.h('span', {class: 'dot', hidden: true}));
      m._view = PA.h('section', {class: 'view', id: 'view-' + m.id, role: 'tabpanel', attrs: {'aria-labelledby': 'tab-' + m.id}, hidden: true});
      nav.append(m._tab); views.append(m._view);
      try { m.mount(m._view); } catch (e) { console.error(m.id, e); m._view.append(PA.h('p', {class: 'err', text: 'This section failed to load.'})); }
    }
    nav.addEventListener('keydown', e => {
      if (!/Arrow(Left|Right)/.test(e.key)) return;
      const i = mods.indexOf(current), j = (i + (e.key === 'ArrowRight' ? 1 : -1) + mods.length) % mods.length;
      PA.go(mods[j].id); mods[j]._tab.focus();
    });
    addEventListener('hashchange', route);
    route(); tick(); setInterval(tick, 30000);
    PA.refreshBadges(); setInterval(PA.refreshBadges, 60000);
  };
  return PA;
})();
