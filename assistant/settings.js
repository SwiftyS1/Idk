/* Settings: look (accent), greeting, sounds, things Claude should know, your day, first-run welcome.
   Pref 'settings' = {sound, accent, greeting, name, hours:{start,end}, focus, memory:[strings], welcomed}.
   Name and hours are mirrored into Today's 'About me' profile (pref 'today'.profile) so there is one truth. */
(() => {
  const h = PA.h;
  const ACCENTS = [['sun', 'Orange'], ['blue', 'Blue'], ['teal', 'Teal'], ['rose', 'Rose'], ['green', 'Green'], ['indigo', 'Indigo']];
  const HEX = {sun: '#c2410c', blue: '#3560e6', teal: '#0b7f73', rose: '#d6304f', green: '#15803d', indigo: '#5a5fe0'};  // literal: the vars get remapped by the accent
  const GREET = [['friendly', 'Friendly'], ['minimal', 'Minimal'], ['motivating', 'Motivating']];
  const MAX_FACTS = 10, MAX_LEN = 140, CAP = 600;
  const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const get = () => PA.store.pref('settings') || {};
  const clean = s => String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const facts = () => (Array.isArray(get().memory) ? get().memory : []).map(f => clean(f).slice(0, MAX_LEN)).filter(Boolean).slice(0, MAX_FACTS);
  const save = patch => PA.store.setPref('settings', {...get(), ...patch});

  /* ---------- accent: other section colours point at the chosen one (injected CSS, no cycles) ---------- */
  const SFX = ['', '-t', '-x', '-on'];
  const style = document.createElement('style');
  style.textContent = ACCENTS.map(([a]) => ':root[data-accent=' + a + ']{' +
    ACCENTS.filter(([b]) => b !== a).map(([b]) => SFX.map(s => `--${b}${s}:var(--${a}${s})`).join(';')).join(';') + '}').join('\n') + `
.st-sec{margin:0 0 22px}.st-sec>h3{font-size:15px;font-weight:700;margin:0 0 4px}.st-sec>p{margin:0 0 10px;color:var(--muted);font-size:13px}
.st-sw{display:flex;flex-wrap:wrap;gap:6px}
@media(max-width:419px){.st-sw{display:grid;grid-template-columns:repeat(4,44px);gap:10px 14px;justify-content:start}.st-sw .st-cap{grid-column:1/-1}}
.st-cap{flex:1 1 100%;margin:4px 0 0;color:var(--muted);font-size:13px;font-weight:600}
.st-sw button{width:44px;height:44px;min-height:44px;padding:0;border-radius:50%;border:0;display:grid;place-items:center;color:#fff;transition:transform .2s cubic-bezier(.2,.8,.2,1)}
.st-sw button[aria-pressed=true]{background:var(--sw);box-shadow:0 0 0 3px var(--card),0 0 0 5px var(--sw);color:#fff;transform:scale(1.06)}
.st-sw button svg{opacity:0}.st-sw button[aria-pressed=true] svg{opacity:1}
.st-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.st-row label{display:flex;align-items:center;gap:10px;min-height:44px;font-weight:600}
.st-facts{list-style:none;margin:0 0 10px;padding:0;display:grid;gap:6px}
.st-facts li{display:flex;align-items:center;gap:8px;background:var(--card2);border-radius:var(--r1);padding:4px 4px 4px 14px;min-height:44px;animation:st-in .22s cubic-bezier(.2,.8,.2,1)}
.st-facts li span{flex:1;overflow-wrap:anywhere;font-size:14px}
.st-links{display:flex;gap:8px;flex-wrap:wrap}
.st-banner{display:flex;align-items:center;gap:12px;background:var(--ct);color:var(--cx);border-radius:var(--r3);padding:12px 16px;margin:0 0 20px;font-weight:600}
.st-banner span{flex:1 1 120px}
.st-banner{flex-wrap:wrap}
.st-dots{display:flex;gap:8px;justify-content:center;margin:4px 0 18px}
.st-dots i{width:8px;height:8px;border-radius:50%;background:var(--line);box-shadow:inset 0 0 0 4px var(--line);transition:all .25s}
.st-dots i.on{width:24px;border-radius:4px;background:var(--cx);box-shadow:none}
.st-step{animation:st-in .28s cubic-bezier(.2,.8,.2,1)}.st-step h3{font-size:22px;font-weight:800;margin:0 0 6px}.st-step p{color:var(--muted);margin:0 0 14px}
.st-nav{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:18px}
@keyframes st-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.st-facts li,.st-step{animation:none}.st-sw button,.st-dots i{transition:none}}`;
  document.head.append(style);

  const applyAccent = () => {
    const a = get().accent, root = document.documentElement;
    if (ACCENTS.some(([k]) => k === a)) root.dataset.accent = a; else delete root.dataset.accent;
  };
  applyAccent();
  PA.store?.ready?.then(applyAccent);
  PA.store?.on?.('prefs', applyAccent);

  /* ---------- memory ---------- */
  PA.memory = {
    list: facts,
    text() {
      const t = facts().map(f => '- ' + f).join('\n');
      return t.length > CAP ? t.slice(0, CAP) : t;
    },
  };

  /* ---------- name / hours shared with Today's About me ---------- */
  const todayProfile = () => (PA.store.pref('today') || {}).profile || {};
  const getName = () => get().name ?? todayProfile().name ?? '';
  const getHours = () => {
    const s = get().hours;
    if (s && (s.start || s.end)) return {start: s.start || '', end: s.end || ''};
    const m = /(\d{1,2}):(\d{2})\D+(\d{1,2}):(\d{2})/.exec(todayProfile().hours || '');
    const p = n => String(n).padStart(2, '0');
    return m ? {start: p(m[1]) + ':' + m[2], end: p(m[3]) + ':' + m[4]} : {start: '', end: ''};
  };
  const saveDay = (name, hours) => {
    const n = clean(name).slice(0, 40), hh = {start: hours.start || '', end: hours.end || ''};
    save({name: n, hours: hh});
    const t = PA.store.pref('today') || {}, pr = t.profile || {};
    const txt = hh.start && hh.end ? hh.start + ' to ' + hh.end : pr.hours;
    PA.store.setPref('today', {...t, profile: {...pr, name: n, hours: txt || ''}});
  };
  const syncSoundBtn = () => {
    const b = document.getElementById('sound-btn'); if (!b) return;
    const on = !!PA.sound?.enabled?.();
    b.setAttribute('aria-pressed', String(on)); b.classList.toggle('off', !on); b.title = on ? 'Sounds on' : 'Sounds off';
    PA.paintSound?.();
  };

  /* ---------- shared widgets ---------- */
  const swatches = (cur, onPick) => {
    const wrap = h('div', {class: 'st-sw', attrs: {role: 'group', 'aria-label': 'Accent colour'}});
    const cap = h('p', {class: 'st-cap', attrs: {'aria-live': 'polite'}});
    const paint = v => { [...wrap.children].forEach(b => { if (b === cap) return; const on = b.dataset.v === v; b.setAttribute('aria-pressed', String(on)); if (on) cap.textContent = b.getAttribute('aria-label'); }); };
    const mk = (v, label, bg) => {
      const b = h('button', {type: 'button', attrs: {'aria-label': label, 'aria-pressed': 'false', 'data-v': v, title: label},
        onclick: () => { paint(v); PA.sound?.('tap'); onPick(v); }}, PA.icon ? PA.icon('check', 20) : '');
      b.style.setProperty('--sw', bg); b.style.background = bg; wrap.append(b);
    };
    mk('', 'Each tab keeps its own colour', `conic-gradient(${HEX.sun},${HEX.rose},${HEX.indigo},${HEX.blue},${HEX.teal},${HEX.green},${HEX.sun})`);
    for (const [k, l] of ACCENTS) mk(k, l, HEX[k]);
    wrap.append(cap);
    paint(cur || '');
    return wrap;
  };
  const setAccent = v => { save({accent: v}); applyAccent(); };
  const field = (label, input) => h('label', {style: 'display:grid;gap:4px;font-weight:600;font-size:14px;flex:1;min-width:130px'}, label, input);

  const factsEditor = (onChange) => {
    const list = h('ul', {class: 'st-facts'});
    const input = h('input', {type: 'text', maxLength: MAX_LEN, placeholder: 'e.g. I work nights on Thursdays', attrs: {'aria-label': 'Add a fact for Claude'}, style: 'flex:1;min-width:0'});
    const add = h('button', {type: 'button', class: 'primary', text: 'Add'});
    const note = h('p', {class: 'small', style: 'margin:6px 0 0;color:var(--muted);font-size:13px'});
    const render = () => {
      const f = facts();
      list.replaceChildren(...f.map((t, i) => h('li', {}, h('span', {text: t}),
        h('button', {type: 'button', class: 'icon', attrs: {'aria-label': 'Remove: ' + t}, onclick: () => { save({memory: f.filter((_, j) => j !== i)}); PA.sound?.('delete'); render(); onChange?.(); }}, PA.icon ? PA.icon('x', 18) : 'x'))));
      list.hidden = !f.length;
      note.textContent = f.length >= MAX_FACTS ? 'That is the maximum (10). Remove one to add another.' : 'Sent with your Claude requests. ' + f.length + ' of ' + MAX_FACTS + '.';
      input.disabled = add.disabled = f.length >= MAX_FACTS;
    };
    const doAdd = () => {
      const t = clean(input.value).slice(0, MAX_LEN), f = facts();
      if (!t || f.length >= MAX_FACTS) return;
      if (f.includes(t)) { input.value = ''; return; }
      save({memory: [...f, t]}); input.value = ''; PA.sound?.('add'); render(); onChange?.(); input.focus();
    };
    add.addEventListener('click', doAdd);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });
    render();
    return h('div', {}, list, h('div', {class: 'st-row'}, input, add), note);
  };

  /* ---------- the sheet ---------- */
  function open() {
    const sec = (title, sub, ...kids) => h('div', {class: 'st-sec'}, h('h3', {text: title}), sub ? h('p', {text: sub}) : null, ...kids);
    const g = get();
    const greet = h('div', {class: 'seg', attrs: {role: 'group', 'aria-label': 'Greeting style'}},
      GREET.map(([k, l]) => h('button', {type: 'button', text: l, attrs: {'aria-pressed': String((g.greeting || 'friendly') === k)},
        onclick: e => { save({greeting: k}); PA.sound?.('tap'); [...e.currentTarget.parentNode.children].forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); }})));
    const snd = h('input', {type: 'checkbox', checked: !!PA.sound?.enabled?.(), onchange: e => { PA.sound?.set?.(e.target.checked); syncSoundBtn(); if (e.target.checked) PA.sound?.('toggle'); }});
    const nameIn = h('input', {type: 'text', maxLength: 40, value: getName(), autocomplete: 'given-name'});
    const hrs = getHours();
    const startIn = h('input', {type: 'time', value: hrs.start}), endIn = h('input', {type: 'time', value: hrs.end});
    const commit = () => saveDay(nameIn.value, {start: startIn.value, end: endIn.value});
    for (const i of [nameIn, startIn, endIn]) i.addEventListener('change', commit);
    const banner = PA.settings.needsWelcome() ? h('div', {class: 'st-banner'}, PA.icon ? PA.icon('sparkle', 20) : null, h('span', {text: 'New here? Setup takes about 30 seconds.'}),
      h('button', {type: 'button', class: 'primary', text: 'Set up', onclick: () => welcome()})) : null;
    const m = PA.modal(h('h2', {text: 'Settings'}), banner,
      sec('Look', 'Pick one colour for the whole app, or let each tab keep its own.', swatches(g.accent, setAccent)),
      sec('Greeting style', null, greet),
      sec('Sounds', null, h('div', {class: 'st-row'}, h('label', {}, snd, 'Sound effects'))),
      sec('Things Claude should know', 'Short facts that help Claude help you. You decide what is here.', factsEditor()),
      sec('Your day', 'Used to plan around your name and hours.', h('div', {class: 'st-row'}, field('Name', nameIn), field('Work starts', startIn), field('Work ends', endIn))),
      sec('More', null, h('div', {class: 'st-links'},
        h('button', {type: 'button', text: 'Activity and data', onclick: () => { m.close(); PA.activity?.open?.(); }}),
        h('button', {type: 'button', text: 'Replay setup', onclick: () => welcome()}))));
    m.onclose = () => commit();
    return m;
  }

  /* ---------- first-run welcome (3 steps) ---------- */
  function welcome() {
    const g = get(), hrs = getHours();
    const st = {name: getName(), start: hrs.start || '09:00', end: hrs.end || '17:00', accent: g.accent || '', fact: ''};
    let step = 0, m;
    const finish = (skip) => {
      if (!skip) {
        saveDay(st.name, {start: st.start, end: st.end});
        const f = clean(st.fact).slice(0, MAX_LEN);
        const patch = {accent: st.accent, welcomed: true};
        if (f && facts().length < MAX_FACTS && !facts().includes(f)) patch.memory = [...facts(), f];
        save(patch); applyAccent(); PA.sound?.('allDone');
      } else save({welcomed: true});
      m.close();
      if (!skip) PA.toast?.('All set' + (clean(st.name) ? ', ' + clean(st.name) : '') + '.');
    };
    const render = () => {
      const dots = h('div', {class: 'st-dots', attrs: {role: 'img', 'aria-label': 'Step ' + (step + 1) + ' of 3'}}, [0, 1, 2].map(i => h('i', {class: i === step ? 'on' : ''})));
      let body;
      if (step === 0) {
        const i = h('input', {type: 'text', maxLength: 40, value: st.name, autocomplete: 'given-name', attrs: {'aria-label': 'Your name'}, oninput: e => { st.name = e.target.value; }});
        body = h('div', {class: 'st-step'}, h('h3', {text: 'Hi, I\'m your assistant.'}), h('p', {text: 'What should I call you?'}), i);
      } else if (step === 1) {
        body = h('div', {class: 'st-step'}, h('h3', {text: 'When do you work?'}), h('p', {text: 'I\'ll plan your day around these hours.'}),
          h('div', {class: 'st-row'}, field('Work starts', h('input', {type: 'time', value: st.start, onchange: e => { st.start = e.target.value; }})), field('Work ends', h('input', {type: 'time', value: st.end, onchange: e => { st.end = e.target.value; }}))));
      } else {
        body = h('div', {class: 'st-step'}, h('h3', {text: 'Make it yours'}), h('p', {text: 'Pick a colour, and tell Claude one thing about you if you like.'}),
          swatches(st.accent, v => { st.accent = v; if (v) document.documentElement.dataset.accent = v; else delete document.documentElement.dataset.accent; }),
          h('input', {type: 'text', maxLength: MAX_LEN, placeholder: 'Optional: something Claude should know', attrs: {'aria-label': 'Something Claude should know'}, style: 'width:100%;margin-top:14px', value: st.fact, oninput: e => { st.fact = e.target.value; }}),
          h('p', {class: 'small', style: 'font-size:13px;margin:6px 0 0', text: 'Sent with your Claude requests.'}));
      }
      const nav = h('div', {class: 'st-nav'},
        h('button', {type: 'button', class: 'ghost', text: 'Skip', onclick: () => finish(true)}),
        h('div', {class: 'st-row'},
          step > 0 ? h('button', {type: 'button', text: 'Back', onclick: () => { step--; render(); }}) : null,
          step < 2 ? h('button', {type: 'button', class: 'primary', text: 'Next', onclick: () => { step++; PA.sound?.('tap'); render(); }})
                   : h('button', {type: 'button', class: 'primary', text: 'Done', onclick: () => finish(false)})));
      const kids = [h('h2', {text: 'Setup'}), dots, body, nav];
      if (m) { [...m.body.children].slice(1).forEach(n => n.remove()); m.body.append(...kids.slice(1)); m.body.querySelector('.st-step input,.st-step button')?.focus(); }
      else { m = PA.modal(...kids); m.onclose = () => applyAccent(); } // Escape, the X or the backdrop drop an unsaved colour preview
    };
    render();
    return m;
  }

  PA.settings = {open, welcome, needsWelcome: () => !get().welcomed};
})();
