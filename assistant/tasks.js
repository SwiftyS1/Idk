/* Tasks: fast to-do list with natural-language quick add, repeats and reminders. Store list: `tasks`. See CONTRACT.md. */
{
  'use strict';
  const h = PA.h;
  const LIST = 'tasks';
  const PRI = {high: 0, normal: 1, low: 2};
  const pad2 = n => String(n).padStart(2, '0');
  const DAYS = {sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, weds: 3, wed: 3,
    thursday: 4, thurs: 4, thur: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6};
  const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const END = '(?=\\s|[,.;]|$)';

  /* ---------- date helpers (local dates only) ---------- */
  const isWeekend = ds => [0, 6].includes(PA.parseDate(ds).getDay());
  const validYMD = (y, m, d) => { const x = new Date(y, m - 1, d); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d; };
  const ymd = (y, m, d) => y + '-' + pad2(m) + '-' + pad2(d);
  // month + day with no year: this year if still ahead, otherwise the next year it exists (handles Feb 29)
  function monthDay(m, d, now) {
    const today = PA.dateStr(now);
    for (let y = now.getFullYear(); y < now.getFullYear() + 9; y++) {
      if (validYMD(y, m, d) && ymd(y, m, d) >= today) return ymd(y, m, d);
    }
    return '';
  }
  function addMonths(ds, n) {
    const d = PA.parseDate(ds), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); // day 31 clamps to month end
    return PA.dateStr(d);
  }
  // next occurrence of a repeating task: always after `today`, and at least one step after its current due date
  function nextDue(t, today) {
    let d = t.due || today, guard = 0;
    do {
      if (t.repeat === 'daily') d = PA.addDays(d, 1);
      else if (t.repeat === 'weekdays') { do d = PA.addDays(d, 1); while (isWeekend(d)); }
      else if (t.repeat === 'weekly') d = PA.addDays(d, 7);
      else d = addMonths(d, 1);
    } while (d <= today && ++guard < 800);
    return d;
  }

  /* ---------- natural-language quick add (local, no AI) ---------- */
  function parseQuick(text, now = new Date()) {
    let s = ' ' + String(text || '') + ' ';
    const out = {title: '', due: '', time: '', priority: 'normal', tag: '', repeat: ''};
    const today = PA.dateStr(now);
    // remove the first match of re when fn accepts it (fn returns false to reject)
    const take = (re, fn) => {
      const m = s.match(new RegExp('(^|\\s)(?:' + re + ')' + END, 'i'));
      if (!m || fn(m) === false) return false;
      s = s.replace(m[0], ' ');
      return true;
    };
    const setDue = d => d ? (out.due = d, true) : false;

    take('!(high|low|normal)?!*', m => { out.priority = (m[2] || 'high').toLowerCase(); });
    s = s.replace(/(^|\s)#([\w-]+)/g, (_, p, tag) => { out.tag ||= tag.toLowerCase().slice(0, 20); return ' '; });
    take('every\\s+(day|weekday|week|month)|(daily|weekdays|weekly|monthly)', m => {
      const w = (m[2] || m[3]).toLowerCase();
      out.repeat = /^(day|daily)/.test(w) ? 'daily' : /^weekday/.test(w) ? 'weekdays' : /^week/.test(w) ? 'weekly' : 'monthly';
    });

    // dates (first rule that matches wins)
    const dayNames = Object.keys(DAYS).join('|');
    const rules = [
      ['(\\d{4})-(\\d{2})-(\\d{2})', m => validYMD(+m[2], +m[3], +m[4]) && setDue(m[2] + '-' + m[3] + '-' + m[4])],
      ['(today|tonight)', () => setDue(today)],
      ['(?:tomorrow|tmrw|tmr)', () => setDue(PA.addDays(today, 1))],
      ['in\\s+(\\d{1,3})\\s*(d|days?|w|weeks?|months?)', m => {
        const n = +m[2], u = m[3][0].toLowerCase();
        return setDue(u === 'm' ? addMonths(today, n) : PA.addDays(today, n * (u === 'w' ? 7 : 1)));
      }],
      [MONTH_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?', m => {
        const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
        if (m[4]) return validYMD(+m[4], mo, +m[3]) && setDue(ymd(+m[4], mo, +m[3]));
        return setDue(monthDay(mo, +m[3], now));
      }],
      ['(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MONTH_RE, m => setDue(monthDay(MONTHS.indexOf(m[3].slice(0, 3).toLowerCase()) + 1, +m[2], now))],
      ['(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?', m => {
        const mo = +m[2], d = +m[3];
        if (m[4]) { const y = +m[4] < 100 ? 2000 + +m[4] : +m[4]; return validYMD(y, mo, d) && setDue(ymd(y, mo, d)); }
        return setDue(monthDay(mo, d, now));
      }],
      ['(?:(next|every)\\s+)?(' + dayNames + ')', m => {
        let diff = (DAYS[m[3].toLowerCase()] - now.getDay() + 7) % 7 || 7; // the next one, never today
        const w = (m[2] || '').toLowerCase();
        if (w === 'next') diff += 7;
        if (w === 'every') out.repeat ||= 'weekly';
        return setDue(PA.addDays(today, diff));
      }],
    ];
    for (const [re, fn] of rules) if (take(re, fn)) break;

    // times
    const setTime = (hh, mm, ap, atOnly) => {
      hh = +hh; mm = mm ? +mm : 0;
      if (ap) { if (hh < 1 || hh > 12) return false; hh = hh % 12 + (ap.toLowerCase() === 'pm' ? 12 : 0); }
      else if (atOnly && hh >= 1 && hh <= 7) hh += 12; // "at 5" means 5pm
      if (hh > 23 || mm > 59) return false;
      out.time = pad2(hh) + ':' + pad2(mm);
      return true;
    };
    take('(?:at\\s+)?(noon|midnight)', m => { out.time = m[2].toLowerCase() === 'noon' ? '12:00' : '00:00'; }) ||
    take('at\\s+(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?', m => setTime(m[2], m[3], m[4], true)) ||
    take('(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)', m => setTime(m[2], m[3], m[4], false)) ||
    take('([01]?\\d|2[0-3]):([0-5]\\d)', m => setTime(m[2], m[3], '', false));

    // defaults
    if (!out.due && out.time) { // a bare time means the next time it happens
      const nowHM = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
      out.due = out.time > nowHM ? today : PA.addDays(today, 1);
    }
    if (!out.due && out.repeat) out.due = today;
    if (out.repeat === 'weekdays' && out.due && isWeekend(out.due)) { while (isWeekend(out.due)) out.due = PA.addDays(out.due, 1); }
    out.title = s.replace(/\s+/g, ' ').replace(/^[\s,;:-]+|[\s,;:-]+$/g, '').replace(/\s+(on|at|by|for|due|until|every)$/i, '').trim();
    return out;
  }

  /* ---------- task helpers ---------- */
  const nowHM = () => { const d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  const isOverdue = t => !t.done && !!t.due && (t.due < PA.today() || (t.due === PA.today() && !!t.time && t.time < nowHM()));
  const fmtHM = hm => { const [a, b] = hm.split(':').map(Number); return PA.fmtTime(new Date(2000, 0, 1, a, b)); };
  function dueLabel(t) {
    if (!t.due) return t.time ? fmtHM(t.time) : '';
    const today = PA.today();
    const d = t.due === today ? 'Today' : t.due === PA.addDays(today, 1) ? 'Tomorrow' : PA.fmtDate(t.due);
    return d + (t.time ? ' ' + fmtHM(t.time) : '');
  }
  const cmpPri = (a, b) => (PRI[a.priority] ?? 1) - (PRI[b.priority] ?? 1) || (a.time || '99:99').localeCompare(b.time || '99:99') || (a.created || 0) - (b.created || 0);
  const cmpDate = (a, b) => (a.due || '').localeCompare(b.due || '') || cmpPri(a, b);
  const dueNow = () => { const today = PA.today(); return PA.store.all(LIST).filter(t => !t.done && t.due && t.due <= today); };
  const dueMs = t => PA.parseDate(t.due).setHours(...t.time.split(':').map(Number));

  /* ---------- state ---------- */
  let viewEl, listEl, stripEl, undoEl, tagEl, chipEl, input, subEl, moveBtn;
  let tagFilter = '', search = '', doneOpen = false, undo = null, undoTimer = 0;

  function pushUndo(label, fn) {
    undo = {label, fn};
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => { undo = null; renderUndo(); }, 6000);
    renderUndo();
    if (viewEl.hidden) PA.toast(label);
  }
  function renderUndo() {
    undoEl.replaceChildren(...(undo ? [h('div', {class: 'row small', style: 'background:var(--soft);padding:2px 2px 2px 12px;margin-bottom:12px;justify-content:space-between'},
      h('span', {text: undo.label}),
      h('button', {class: 'ghost', text: 'Undo', onclick: () => { const u = undo; undo = null; clearTimeout(undoTimer); renderUndo(); u.fn(); }}))] : []));
  }

  /* ---------- actions ---------- */
  function complete(id) {
    const before = PA.store.get(LIST, id);
    if (!before) return;
    if (before.repeat) {
      const due = nextDue(before, PA.today());
      PA.store.put(LIST, {...before, due});
      pushUndo('Next: ' + before.title + ', ' + PA.fmtDate(due), () => PA.store.put(LIST, before));
    } else {
      PA.store.put(LIST, {...before, done: true, doneAt: Date.now()});
      pushUndo('Completed: ' + before.title, () => PA.store.put(LIST, before));
    }
  }
  const reopen = id => { const t = PA.store.get(LIST, id); if (t) PA.store.put(LIST, {...t, done: false, doneAt: 0}); };
  function remove(t) {
    PA.store.del(LIST, t.id);
    pushUndo('Deleted: ' + t.title, () => PA.store.put(LIST, t));
  }
  function moveOverdue() {
    const today = PA.today(), old = PA.store.all(LIST).filter(t => !t.done && t.due && t.due < today);
    if (!old.length) return;
    old.forEach(t => PA.store.put(LIST, {...t, due: today}));
    pushUndo('Moved ' + old.length + ' overdue to today', () => old.forEach(t => PA.store.put(LIST, t)));
  }

  /* ---------- rows ---------- */
  function chips(t) {
    const out = [], lbl = dueLabel(t);
    if (lbl) out.push(h('span', {class: 'tag' + (isOverdue(t) ? ' red' : ''), text: lbl}));
    if (t.repeat) out.push(h('span', {class: 'tag muted', text: t.repeat}));
    if (t.priority === 'high') out.push(h('span', {class: 'tag red', text: 'High'}));
    else if (t.priority === 'low') out.push(h('span', {class: 'tag muted', text: 'Low'}));
    if (t.tag) out.push(h('span', {class: 'tag muted', text: '#' + t.tag}));
    return out;
  }
  const checkbox = (t, onchange, key) => h('label', {style: 'display:flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;margin:-10px 0 -10px -10px'},
    h('input', {type: 'checkbox', checked: !!t.done, onchange, attrs: {'aria-label': (t.done ? 'Reopen: ' : 'Complete: ') + t.title, 'data-k': key}}));
  function row(t) {
    return h('li', {tabIndex: 0, attrs: {'data-k': t.id + ':li'},
      onkeydown: e => {
        if (e.key !== ' ' || e.target !== e.currentTarget) return; // Space on the row itself toggles
        e.preventDefault(); t.done ? reopen(t.id) : complete(t.id);
      }},
      checkbox(t, () => t.done ? reopen(t.id) : complete(t.id), t.id + ':cb'),
      h('div', {class: 'grow'},
        h('button', {class: 'ghost', text: t.title, attrs: {'data-k': t.id + ':t'},
          style: 'padding:0;min-height:44px;text-align:left;font-weight:600;font-size:16px;overflow-wrap:anywhere' + (t.done ? ';text-decoration:line-through;color:var(--grey)' : ''),
          onclick: () => editTask(t.id)}),
        t.notes ? h('div', {class: 'small muted', text: t.notes.slice(0, 120), style: 'overflow-wrap:anywhere'}) : null,
        h('div', {class: 'row', style: 'gap:6px;margin-top:2px'}, chips(t))));
  }

  /* ---------- edit modal ---------- */
  function editTask(id) {
    const t = PA.store.get(LIST, id);
    if (!t) return;
    const f = (label, el) => h('div', {style: 'margin-bottom:10px'}, h('label', {}, label, h('div', {}, el)));
    const opts = (list, cur) => list.map(([v, l]) => h('option', {value: v, text: l, selected: cur === v}));
    const title = h('input', {type: 'text', value: t.title, style: 'width:100%', maxLength: 200});
    const notes = h('textarea', {value: t.notes || '', maxLength: 2000});
    const due = h('input', {type: 'date', value: t.due || ''});
    const time = h('input', {type: 'time', value: t.time || ''});
    const pri = h('select', {}, ...opts([['high', 'High'], ['normal', 'Normal'], ['low', 'Low']], t.priority || 'normal'));
    const rep = h('select', {}, ...opts([['', 'Does not repeat'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly'], ['monthly', 'Monthly']], t.repeat || ''));
    const tag = h('input', {type: 'text', value: t.tag || '', maxLength: 20, placeholder: 'home, school, errands'});
    let m;
    const save = () => {
      const ttl = title.value.trim();
      if (!ttl) { PA.toast('A task needs a title.'); title.focus(); return; }
      const cur = PA.store.get(LIST, id); if (!cur) { m.close(); return; }
      PA.store.put(LIST, {...cur, title: ttl, notes: notes.value.trim(), due: due.value || (rep.value ? PA.today() : ''), time: time.value, priority: pri.value,
        repeat: rep.value, tag: tag.value.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-').slice(0, 20)});
      m.close();
    };
    m = PA.modal(
      h('h3', {text: 'Edit task', style: 'margin-bottom:14px'}),
      h('form', {onsubmit: e => { e.preventDefault(); save(); }},
        f('Title', title), f('Notes', notes),
        h('div', {class: 'row', style: 'align-items:end'}, f('Due date', due), f('Time', time)),
        h('div', {class: 'row', style: 'align-items:end'}, f('Priority', pri), f('Repeat', rep)),
        f('Tag', tag),
        h('div', {class: 'row', style: 'margin-top:8px'},
          h('button', {class: 'primary', type: 'submit', text: 'Save'}),
          h('button', {type: 'button', text: 'Cancel', onclick: () => m.close()}),
          h('button', {class: 'danger', type: 'button', text: 'Delete', style: 'margin-left:auto', onclick: async () => {
            if (!await PA.confirm('Delete "' + t.title + '"?', 'Delete')) return;
            const cur = PA.store.get(LIST, id); if (cur) remove(cur);
          }}))));
  }

  /* ---------- quick add ---------- */
  function updateChip() {
    const raw = input.value, p = parseQuick(raw), kids = [];
    if (p.due || p.time) kids.push(h('span', {class: 'tag', text: 'Due ' + dueLabel(p)}));
    if (p.repeat) kids.push(h('span', {class: 'tag', text: 'Repeats ' + p.repeat}));
    if (p.priority !== 'normal') kids.push(h('span', {class: 'tag' + (p.priority === 'high' ? ' red' : ''), text: p.priority === 'high' ? 'High priority' : 'Low priority'}));
    if (p.tag) kids.push(h('span', {class: 'tag', text: '#' + p.tag}));
    if (!kids.length && raw.trim()) kids.push(h('span', {class: 'muted', text: 'No date. Try "tomorrow", "fri", "at 5pm", "!" or "#tag".'}));
    chipEl.replaceChildren(...kids);
  }
  function quickAdd(e) {
    e.preventDefault();
    const p = parseQuick(input.value), title = (p.title || input.value.trim()).slice(0, 200);
    if (!title) { input.focus(); return; }
    PA.store.put(LIST, {title, notes: '', due: p.due, time: p.time, priority: p.priority, done: false, doneAt: 0, repeat: p.repeat, tag: p.tag});
    input.value = ''; updateChip(); input.focus();
  }

  /* ---------- reminder strip (reads only, never writes) ---------- */
  function renderStrip() {
    const now = Date.now(), today = PA.today();
    const soon = PA.store.all(LIST).filter(t => {
      if (t.done || !t.due) return false;
      if (t.due < today) return true;
      return t.due === today && !!t.time && dueMs(t) - now <= 60 * 60000;
    }).sort(cmpDate).slice(0, 6);
    stripEl.replaceChildren(...(soon.length ? [h('div', {role: 'status', style: 'background:var(--red);color:#fff;padding:10px 14px;margin-bottom:14px'},
      h('strong', {text: 'Needs attention now'}),
      h('ul', {class: 'list', style: 'margin-top:4px'}, soon.map(t => {
        let when;
        if (t.due < today) when = 'overdue since ' + PA.fmtDate(t.due);
        else { const mins = Math.round((dueMs(t) - now) / 60000); when = mins <= 0 ? 'was due ' + fmtHM(t.time) : 'due in ' + mins + ' min'; }
        return h('li', {style: 'padding:4px 0;border:0;gap:8px'}, h('span', {class: 'grow', text: t.title, style: 'overflow-wrap:anywhere'}), h('span', {class: 'small', text: when}));
      })))] : []));
  }

  /* ---------- list region ---------- */
  const section = (title, items, cls) => h('section', {style: 'margin-bottom:18px'},
    h('h3', {class: cls || '', text: title + ' (' + items.length + ')', style: 'margin-bottom:2px'}),
    h('ul', {class: 'list'}, items.map(row)));

  function render() {
    const focusKey = viewEl.contains(document.activeElement) ? document.activeElement.getAttribute('data-k') : null;
    const all = PA.store.all(LIST), today = PA.today();
    const tags = [...new Set(all.map(t => t.tag).filter(Boolean))].sort();
    if (tagFilter && !tags.includes(tagFilter)) tagFilter = '';
    const mk = (val, label) => h('button', {class: tagFilter === val ? 'primary' : '', text: label, attrs: {'aria-pressed': tagFilter === val, 'data-k': 'tag:' + val},
      style: 'min-height:44px;padding:0 12px', onclick: () => { tagFilter = val; render(); }});
    tagEl.replaceChildren(...(tags.length ? [mk('', 'All'), ...tags.map(x => mk(x, '#' + x))] : []));

    const q = search.trim().toLowerCase();
    const vis = all.filter(t => (!tagFilter || t.tag === tagFilter) && (!q || (t.title + ' ' + (t.notes || '') + ' ' + (t.tag || '')).toLowerCase().includes(q)));
    const open = vis.filter(t => !t.done), tomorrow = PA.addDays(today, 1), week = PA.addDays(today, 7);
    const groups = [
      ['Overdue', open.filter(t => t.due && t.due < today).sort(cmpDate), 'accent'],
      ['Today', open.filter(t => t.due === today).sort(cmpPri)],
      ['Tomorrow', open.filter(t => t.due === tomorrow).sort(cmpPri)],
      ['This week', open.filter(t => t.due > tomorrow && t.due <= week).sort(cmpDate)],
      ['Later', open.filter(t => t.due > week).sort(cmpDate)],
      ['No date', open.filter(t => !t.due).sort(cmpPri)],
    ].filter(g => g[1].length);
    const doneAll = all.filter(t => t.done), done = vis.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 30);
    const kids = groups.map(g => section(...g));
    if (!groups.length) kids.push(h('p', {class: 'empty', text: all.length ? (open.length || !doneAll.length ? 'Nothing matches.' : 'All done.') : 'No tasks yet. Type one above and press Add.'}));
    if (done.length) kids.push(h('details', {open: doneOpen, ontoggle: e => { doneOpen = e.target.open; }},
      h('summary', {text: 'Done (' + done.length + ')', style: 'font-weight:700;cursor:pointer;min-height:44px;display:flex;align-items:center'}),
      h('ul', {class: 'list'}, done.map(row)),
      h('button', {class: 'danger', text: 'Clear done', style: 'margin-top:8px', onclick: async () => {
        if (!await PA.confirm('Delete all ' + doneAll.length + ' completed tasks?', 'Clear done')) return;
        const gone = PA.store.all(LIST).filter(t => t.done);
        gone.forEach(t => PA.store.del(LIST, t.id));
        pushUndo('Cleared ' + gone.length + ' done', () => gone.forEach(t => PA.store.put(LIST, t)));
      }})));
    listEl.replaceChildren(...kids);
    if (focusKey) viewEl.querySelector('[data-k="' + focusKey.replace(/"/g, '') + '"]')?.focus();

    const overdue = all.filter(t => !t.done && t.due && t.due < today).length, n = dueNow().length;
    moveBtn.hidden = !overdue;
    subEl.textContent = n ? n + ' due today or overdue' : 'Nothing due today.';
    renderStrip();
  }

  PA.register({
    id: 'tasks', label: 'Tasks', order: 20,
    mount(el) {
      viewEl = el;
      input = h('input', {type: 'text', placeholder: 'Add a task, e.g. call mom tomorrow at 5pm', maxLength: 200, autocomplete: 'off',
        attrs: {'aria-label': 'New task', 'aria-describedby': 'tasks-chip'}, oninput: updateChip});
      chipEl = h('div', {id: 'tasks-chip', class: 'row small', style: 'min-height:26px;gap:6px;margin:6px 0 12px', attrs: {'aria-live': 'polite'}});
      stripEl = h('div'); undoEl = h('div', {attrs: {'aria-live': 'polite'}});
      subEl = h('p');
      moveBtn = h('button', {text: 'Move overdue to today', hidden: true, onclick: moveOverdue});
      tagEl = h('div', {class: 'row', style: 'gap:6px;margin-top:8px'});
      listEl = h('div');
      el.append(
        h('div', {class: 'head'}, h('div', {}, h('h2', {text: 'Tasks'}), subEl), h('div', {class: 'row'}, moveBtn)),
        stripEl,
        h('form', {class: 'row', onsubmit: quickAdd}, input, h('button', {class: 'primary', type: 'submit', text: 'Add'})),
        chipEl, undoEl,
        h('div', {style: 'margin-bottom:16px'},
          h('input', {type: 'search', placeholder: 'Search tasks', attrs: {'aria-label': 'Search tasks'}, style: 'width:100%', oninput: e => { search = e.target.value; render(); }}),
          tagEl),
        listEl);
      PA.store.on(LIST, () => { render(); PA.refreshBadges(); PA.emit('tasks:changed'); }); // fires on every change incl. first cloud load
      setInterval(renderStrip, 60000); // reminders: re-evaluates the strip only
      render();
    },
    show() { render(); },
    badge() { return dueNow().length || null; },
    todayCard(el) {
      const list = dueNow().sort((a, b) => (isOverdue(b) - isOverdue(a)) || cmpDate(a, b) || ((b.priority === 'high') - (a.priority === 'high')));
      el.replaceChildren(...[
        h('h3', {text: 'Tasks today'}),
        h('div', {class: 'big' + (list.some(isOverdue) ? ' accent' : ''), text: String(list.length)}),
        list.length ? h('ul', {class: 'list'}, list.slice(0, 5).map(t => h('li', {},
          checkbox(t, () => complete(t.id), 'card:' + t.id),
          h('div', {class: 'grow'}, h('span', {text: t.title, style: 'overflow-wrap:anywhere'}), h('div', {class: 'row', style: 'gap:6px;margin-top:2px'}, chips(t)))))) : h('p', {class: 'muted', text: 'Nothing due. Enjoy it.'}),
        list.length > 5 ? h('p', {class: 'small muted', text: '+' + (list.length - 5) + ' more'}) : null,
        h('button', {class: 'ghost', text: 'All tasks', style: 'padding:0', onclick: () => PA.go('tasks')})].filter(Boolean));
    },
    _test: {parseQuick, nextDue, addMonths},
  });
}
