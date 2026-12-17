/* Tasks: a fast to-do list with reminders. Store list: `tasks`. See CONTRACT.md. */
{
  'use strict';
  const h = PA.h;
  const LIST = 'tasks';
  const DAYS = {sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
    thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6};
  const PRI = {high: 0, normal: 1, low: 2};
  const pad2 = n => String(n).padStart(2, '0');

  /* ---------- natural-language quick add (local, no AI) ---------- */
  function parseQuick(text, now = new Date()) {
    let s = ' ' + String(text || '') + ' ';
    const out = {title: '', due: '', time: '', priority: 'normal', tag: '', repeat: ''};
    const today = PA.dateStr(now);
    const take = (re, fn) => {
      const m = s.match(re);
      if (!m) return false;
      if (fn(m) === false) return false;
      s = s.replace(re, ' ');
      return true;
    };
    take(/(^|\s)(!high|!+)(?=\s|$)/i, () => { out.priority = 'high'; });
    take(/(^|\s)#([\w-]+)/, m => { out.tag = m[2].toLowerCase().slice(0, 20); });
    s = s.replace(/(^|\s)#[\w-]+/g, ' '); // extra tags are dropped
    take(/(^|\s)(every\s+(day|week|month)|daily|weekly|monthly)(?=\s|$)/i, m => {
      const w = m[2].toLowerCase();
      out.repeat = /day|daily/.test(w) ? 'daily' : /week/.test(w) ? 'weekly' : 'monthly';
    });
    // time: "at 5pm", "at 17:30", "at 5", or bare "5pm" / "5:30pm"
    const setTime = (hh, mm, ap, atOnly) => {
      hh = +hh; mm = mm ? +mm : 0;
      if (ap) { if (hh < 1 || hh > 12) return false; hh = hh % 12 + (ap.toLowerCase() === 'pm' ? 12 : 0); }
      else if (atOnly && hh >= 1 && hh <= 7) hh += 12; // "at 5" means 5pm
      if (hh > 23 || mm > 59) return false;
      out.time = pad2(hh) + ':' + pad2(mm);
    };
    if (!take(/(^|\s)at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?=\s|$)/i, m => setTime(m[2], m[3], m[4], true))) {
      take(/(^|\s)(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=\s|$)/i, m => setTime(m[2], m[3], m[4], false));
    }
    // dates
    if (!take(/(^|\s)(\d{4}-\d{2}-\d{2})(?=\s|$)/, m => { if (isNaN(PA.parseDate(m[2]))) return false; out.due = m[2]; })) {
      if (!take(/(^|\s)(today|tonight)(?=\s|$)/i, () => { out.due = today; })) {
        if (!take(/(^|\s)(tomorrow|tmrw|tmr)(?=\s|$)/i, () => { out.due = PA.addDays(today, 1); })) {
          take(new RegExp('(^|\\s)(' + Object.keys(DAYS).join('|') + ')(?=\\s|$)', 'i'), m => {
            const target = DAYS[m[2].toLowerCase()];
            let diff = (target - now.getDay() + 7) % 7;
            if (diff === 0) diff = 7; // next occurrence, not today
            out.due = PA.addDays(today, diff);
          });
        }
      }
    }
    if (!out.due && (out.time || out.repeat)) out.due = today;
    out.title = s.replace(/\s+/g, ' ').trim();
    return out;
  }

  function addMonth(dateStr) {
    const d = PA.parseDate(dateStr), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + 1);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return PA.dateStr(d);
  }
  function nextDue(t, today) {
    let d = t.due || today, guard = 0;
    do {
      d = t.repeat === 'daily' ? PA.addDays(d, 1) : t.repeat === 'weekly' ? PA.addDays(d, 7) : addMonth(d);
    } while (d < today && ++guard < 800);
    return d;
  }

  /* ---------- helpers ---------- */
  const nowHM = () => { const d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  const isOpen = t => !t.done;
  const isOverdue = t => !!t.due && (t.due < PA.today() || (t.due === PA.today() && !!t.time && t.time < nowHM()));
  const fmtHM = hm => { const [a, b] = hm.split(':').map(Number); return PA.fmtTime(new Date(2000, 0, 1, a, b)); };
  function dueLabel(t) {
    if (!t.due) return t.time ? fmtHM(t.time) : '';
    const today = PA.today();
    const d = t.due === today ? 'Today' : t.due === PA.addDays(today, 1) ? 'Tomorrow' : PA.fmtDate(t.due);
    return d + (t.time ? ' ' + fmtHM(t.time) : '');
  }
  const byDue = (a, b) =>
    (a.due || '9999').localeCompare(b.due || '9999') ||
    (a.time || '99:99').localeCompare(b.time || '99:99') ||
    (PRI[a.priority] ?? 1) - (PRI[b.priority] ?? 1) || (a.created || 0) - (b.created || 0);
  // order for the Today card: overdue first, then high priority, then by time
  const byUrgency = (a, b) =>
    (isOverdue(b) - isOverdue(a)) || ((b.priority === 'high') - (a.priority === 'high')) ||
    (a.time || '99:99').localeCompare(b.time || '99:99') || (a.due || '').localeCompare(b.due || '');
  const openDueNow = () => { const today = PA.today(); return PA.store.all(LIST).filter(t => isOpen(t) && t.due && t.due <= today); };

  /* ---------- state ---------- */
  let viewEl = null, listEl, stripEl, undoEl, tagEl, chipEl, input;
  let tagFilter = '', search = '', doneOpen = false;
  const undoStack = [];

  /* ---------- undo ---------- */
  function pushUndo(label, fn) {
    undoStack.push({label, fn, exp: Date.now() + 6000});
    if (undoStack.length > 5) undoStack.shift();
    renderUndo();
    setTimeout(renderUndo, 6100);
    if (viewEl && viewEl.hidden) PA.toast(label);
  }
  function renderUndo() {
    if (!undoEl) return;
    while (undoStack.length && undoStack[0].exp < Date.now()) undoStack.shift();
    const e = undoStack[undoStack.length - 1];
    if (!e) { undoEl.replaceChildren(); return; }
    undoEl.replaceChildren(h('div', {class: 'row small', style: 'background:var(--soft);padding:4px 4px 4px 12px;margin-bottom:12px;justify-content:space-between'},
      h('span', {text: e.label}),
      h('button', {class: 'ghost', text: 'Undo', onclick: () => { undoStack.pop(); try { e.fn(); } catch (x) { console.error(x); } renderUndo(); }})));
  }

  /* ---------- actions ---------- */
  function complete(t) {
    const before = {...PA.store.get(LIST, t.id) || t};
    if (before.repeat) {
      const due = nextDue(before, PA.today());
      PA.store.put(LIST, {...before, due});
      pushUndo('Next: ' + before.title + ' on ' + PA.fmtDate(due), () => PA.store.put(LIST, before));
    } else {
      PA.store.put(LIST, {...before, done: true, doneAt: Date.now()});
      pushUndo('Completed: ' + before.title, () => PA.store.put(LIST, before));
    }
  }
  function reopen(t) { PA.store.put(LIST, {...t, done: false, doneAt: 0}); }
  function remove(t) {
    const before = {...t};
    PA.store.del(LIST, t.id);
    pushUndo('Deleted: ' + before.title, () => PA.store.put(LIST, before));
  }

  /* ---------- rows ---------- */
  function chips(t) {
    const out = [];
    const lbl = dueLabel(t);
    if (lbl) out.push(h('span', {class: 'tag' + (isOverdue(t) && isOpen(t) ? ' red' : ''), text: lbl}));
    if (t.repeat) out.push(h('span', {class: 'tag muted', text: t.repeat}));
    if (t.priority === 'high') out.push(h('span', {class: 'tag red', text: 'High'}));
    else if (t.priority === 'low') out.push(h('span', {class: 'tag muted', text: 'Low'}));
    if (t.tag) out.push(h('span', {class: 'tag muted', text: '#' + t.tag}));
    return out;
  }
  function row(t) {
    const checked = !isOpen(t);
    return h('li', {},
      h('input', {type: 'checkbox', checked, attrs: {'aria-label': (checked ? 'Reopen: ' : 'Complete: ') + t.title, 'data-k': t.id + ':cb'},
        onchange: () => checked ? reopen(t) : complete(t)}),
      h('div', {class: 'grow'},
        h('button', {class: 'ghost', text: t.title, attrs: {'data-k': t.id + ':t'},
          style: 'padding:0;min-height:28px;text-align:left;font-weight:600;font-size:16px;overflow-wrap:anywhere' + (checked ? ';text-decoration:line-through;color:var(--grey)' : ''),
          onclick: () => editTask(t.id)}),
        t.notes ? h('div', {class: 'small muted', text: t.notes.slice(0, 120), style: 'overflow-wrap:anywhere'}) : null,
        h('div', {class: 'row', style: 'gap:6px;margin-top:4px'}, chips(t))));
  }

  /* ---------- edit modal ---------- */
  function editTask(id) {
    const t = PA.store.get(LIST, id);
    if (!t) return;
    const f = (label, el) => h('div', {class: 'stack-v', style: 'margin-bottom:10px'}, h('label', {}, label, h('div', {}, el)));
    const title = h('input', {type: 'text', value: t.title, style: 'width:100%', maxLength: 200});
    const notes = h('textarea', {value: t.notes || '', maxLength: 2000});
    const due = h('input', {type: 'date', value: t.due || ''});
    const time = h('input', {type: 'time', value: t.time || ''});
    const pri = h('select', {}, ...['high', 'normal', 'low'].map(v => h('option', {value: v, text: v[0].toUpperCase() + v.slice(1), selected: t.priority === v})));
    const rep = h('select', {}, ...[['', 'Does not repeat'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']].map(([v, l]) => h('option', {value: v, text: l, selected: (t.repeat || '') === v})));
    const tag = h('input', {type: 'text', value: t.tag || '', maxLength: 20, placeholder: 'hustle, home, school'});
    let m;
    const save = () => {
      const ttl = title.value.trim();
      if (!ttl) { PA.toast('A task needs a title.'); title.focus(); return; }
      PA.store.put(LIST, {...PA.store.get(LIST, id), title: ttl, notes: notes.value.trim(), due: due.value, time: time.value, priority: pri.value,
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
            if (await PA.confirm('Delete "' + t.title + '"?', 'Delete')) { m.close(); const cur = PA.store.get(LIST, id); if (cur) remove(cur); }
          }}))));
  }

  /* ---------- quick add ---------- */
  function chipText(p) {
    const bits = [];
    if (p.due || p.time) bits.push('Due ' + dueLabel({due: p.due, time: p.time}));
    if (p.repeat) bits.push('repeats ' + p.repeat);
    if (p.priority === 'high') bits.push('high priority');
    if (p.tag) bits.push('#' + p.tag);
    return bits.join(' · ');
  }
  function updateChip() {
    const txt = chipText(parseQuick(input.value));
    chipEl.textContent = txt || (input.value.trim() ? 'No date. Try "tomorrow", "fri", "at 5pm", "!" or "#tag".' : '');
  }
  function quickAdd(e) {
    e.preventDefault();
    const p = parseQuick(input.value);
    const title = p.title || input.value.trim();
    if (!title) { input.focus(); return; }
    PA.store.put(LIST, {title: title.slice(0, 200), notes: '', due: p.due, time: p.time, priority: p.priority, done: false, doneAt: 0, repeat: p.repeat, tag: p.tag});
    input.value = ''; updateChip(); input.focus();
  }

  /* ---------- reminder strip (no writes) ---------- */
  function renderStrip() {
    if (!stripEl) return;
    const now = Date.now(), today = PA.today();
    const soon = PA.store.all(LIST).filter(t => {
      if (!isOpen(t) || !t.due) return false;
      if (t.due < today) return true;
      if (t.due > today || !t.time) return false;
      return PA.parseDate(t.due).setHours(...t.time.split(':').map(Number)) - now <= 60 * 60000;
    }).sort(byDue).slice(0, 6);
    if (!soon.length) { stripEl.replaceChildren(); return; }
    stripEl.replaceChildren(h('div', {role: 'status', style: 'background:var(--red);color:#fff;padding:10px 14px;margin-bottom:14px'},
      h('strong', {text: 'Needs attention now'}),
      h('ul', {class: 'list', style: 'margin-top:4px'}, soon.map(t => {
        let when;
        if (t.due < today) when = 'overdue since ' + PA.fmtDate(t.due);
        else {
          const mins = Math.round((PA.parseDate(t.due).setHours(...t.time.split(':').map(Number)) - now) / 60000);
          when = mins <= 0 ? 'was due ' + fmtHM(t.time) : 'due in ' + mins + ' min';
        }
        return h('li', {style: 'padding:4px 0;border:0;gap:8px'}, h('span', {class: 'grow', text: t.title, style: 'overflow-wrap:anywhere'}), h('span', {class: 'small', text: when}));
      }))));
  }

  /* ---------- main render (list container only) ---------- */
  function section(title, items, cls) {
    return h('section', {style: 'margin-bottom:18px'},
      h('h3', {class: cls || '', text: title + ' (' + items.length + ')', style: 'margin-bottom:2px'}),
      h('ul', {class: 'list'}, items.map(row)));
  }
  function render() {
    if (!listEl) return;
    const focusKey = viewEl.contains(document.activeElement) ? document.activeElement.getAttribute('data-k') : null;
    const all = PA.store.all(LIST);
    // tag chips
    const tags = [...new Set(all.map(t => t.tag).filter(Boolean))].sort();
    if (tagFilter && !tags.includes(tagFilter)) tagFilter = '';
    const mk = (val, label) => h('button', {class: tagFilter === val ? 'primary' : '', text: label, attrs: {'aria-pressed': tagFilter === val, 'data-k': 'tag:' + val},
      style: 'min-height:36px;padding:0 12px', onclick: () => { tagFilter = val; render(); }});
    tagEl.replaceChildren(...(tags.length ? [mk('', 'All'), ...tags.map(x => mk(x, '#' + x))] : []));

    const q = search.trim().toLowerCase();
    const vis = all.filter(t => (!tagFilter || t.tag === tagFilter) && (!q || (t.title + ' ' + (t.notes || '') + ' ' + (t.tag || '')).toLowerCase().includes(q)));
    const open = vis.filter(isOpen).sort(byDue);
    const today = PA.today(), week = PA.addDays(today, 7);
    const groups = [
      ['Overdue', open.filter(t => t.due && t.due < today), 'accent'],
      ['Today', open.filter(t => t.due === today)],
      ['Upcoming', open.filter(t => t.due > today && t.due <= week)],
      ['Later', open.filter(t => t.due > week)],
      ['No date', open.filter(t => !t.due)],
    ].filter(g => g[1].length);
    const done = vis.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 20);
    const kids = groups.map(g => section(g[0], g[1], g[2]));
    if (!groups.length) kids.push(h('p', {class: 'empty', text: all.length ? 'Nothing matches.' : 'No tasks yet. Type one above and press Add.'}));
    if (done.length) {
      const d = h('details', {open: doneOpen, ontoggle: e => { doneOpen = e.target.open; }},
        h('summary', {text: 'Done (' + done.length + ')', style: 'font-weight:700;cursor:pointer;min-height:44px;display:flex;align-items:center'}),
        h('ul', {class: 'list'}, done.map(row)),
        h('button', {class: 'danger', text: 'Clear done', style: 'margin-top:8px', onclick: async () => {
          if (!await PA.confirm('Delete all ' + all.filter(t => t.done).length + ' completed tasks?', 'Clear done')) return;
          const gone = all.filter(t => t.done);
          gone.forEach(t => PA.store.del(LIST, t.id));
          pushUndo('Cleared ' + gone.length + ' done', () => gone.forEach(t => PA.store.put(LIST, t)));
        }}));
      kids.push(d);
    }
    listEl.replaceChildren(...kids);
    if (focusKey) viewEl.querySelector('[data-k="' + focusKey.replace(/"/g, '') + '"]')?.focus();
    const n = openDueNow().length;
    const sub = viewEl.querySelector('#tasks-sub');
    if (sub) sub.textContent = n ? n + ' due today or overdue' : 'Nothing due today.';
    renderStrip();
  }

  PA.register({
    id: 'tasks', label: 'Tasks', order: 20,
    mount(el) {
      viewEl = el;
      input = h('input', {type: 'text', id: 'tasks-add', placeholder: 'Add a task, e.g. call mom tomorrow at 5pm', maxLength: 200, autocomplete: 'off',
        attrs: {'aria-label': 'New task', 'aria-describedby': 'tasks-chip'}, oninput: updateChip});
      chipEl = h('div', {id: 'tasks-chip', class: 'small muted', style: 'min-height:22px;margin:4px 0 12px', attrs: {'aria-live': 'polite'}});
      stripEl = h('div'); undoEl = h('div', {attrs: {'aria-live': 'polite'}});
      tagEl = h('div', {class: 'row', style: 'gap:6px;margin-top:8px'});
      listEl = h('div');
      el.append(
        h('div', {class: 'head'}, h('div', {}, h('h2', {text: 'Tasks'}), h('p', {id: 'tasks-sub', text: ''}))),
        stripEl,
        h('form', {class: 'row', onsubmit: quickAdd}, input, h('button', {class: 'primary', type: 'submit', text: 'Add'})),
        chipEl, undoEl,
        h('div', {style: 'margin-bottom:16px'},
          h('input', {type: 'search', placeholder: 'Search tasks', attrs: {'aria-label': 'Search tasks'}, style: 'width:100%', oninput: e => { search = e.target.value; render(); }}),
          tagEl),
        listEl);
      // one subscription; fires on every change including the first cloud load
      PA.store.on(LIST, () => { render(); PA.refreshBadges(); PA.emit('tasks:changed'); });
      setInterval(renderStrip, 60000); // reminders: re-evaluates only the strip, never writes
      render();
    },
    show() { render(); },
    badge() { const n = openDueNow().length; return n || null; },
    todayCard(el) {
      const list = openDueNow().sort(byUrgency);
      el.replaceChildren(...[
        h('h3', {text: 'Tasks today'}),
        h('div', {class: 'big' + (list.some(isOverdue) ? ' accent' : ''), text: String(list.length)}),
        list.length ? h('ul', {class: 'list'}, list.slice(0, 5).map(t => h('li', {},
          h('input', {type: 'checkbox', attrs: {'aria-label': 'Complete: ' + t.title}, onchange: () => complete(t)}),
          h('div', {class: 'grow'}, h('span', {text: t.title, style: 'overflow-wrap:anywhere'}),
            h('div', {class: 'row', style: 'gap:6px;margin-top:2px'}, chips(t)))))) : h('p', {class: 'muted', text: 'Nothing due. Enjoy it.'}),
        list.length > 5 ? h('p', {class: 'small muted', text: '+' + (list.length - 5) + ' more'}) : null,
        h('button', {class: 'ghost', text: 'All tasks', style: 'padding:0', onclick: () => PA.go('tasks')})].filter(Boolean));
    },
  });
}
