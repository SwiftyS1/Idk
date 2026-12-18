'use strict';
/* Settings sheet (settings squad). PA.settings.open() is called by the header gear (core.js looks for it before PA.start()).
   Covers: currency, remind days, monthly budget (saved to pref 'settings'), sounds, export (CSV/JSON copied to the
   clipboard), import (JSON, validated through PA.subs.newSub), and clear all data with Undo. See CONTRACT.md and team/API.md. */
(function () {
  const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'JPY'];
  const MAX_IMPORT_ITEMS = 500;
  const MAX_IMPORT_BYTES = 500 * 1024;
  const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  const RESERVED_IDS = ['__proto__', 'constructor', 'prototype'];
  const CSV_HEAD = ['name', 'amount', 'currency', 'cycle', 'next date', 'status', 'category'];
  // fields that are exported as JSON (the contract's data model, plus id so a re-import can match)
  const JSON_FIELDS = ['id', 'name', 'vendor', 'amount', 'currency', 'cycle', 'nextDate', 'startDate', 'category', 'status', 'trialEnd',
    'cancelUrl', 'cancelSource', 'notes', 'sourceThreadIds', 'priceHistory', 'usage', 'calendarEventId', 'cancelledAt'];

  const $ = (sel, root = document) => root.querySelector(sel);
  const money = cents => (cents / 100).toFixed(2);

  /* ---------- CSV: RFC 4180 quoting, plus formula-injection guard ---------- */
  // A cell that starts with = + - @ (or a tab / CR) is read as a formula by spreadsheets, so it gets a leading '.
  function csvCell(v) {
    let s = v == null ? '' : String(v);
    if (/^[\s\u200b-\u200d\u2060\ufeff\u00ad]*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(subs) {
    const rows = subs.map(s => [s.name, money(s.amount), s.currency, s.cycle, s.nextDate, s.status, s.category]);
    return [CSV_HEAD, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
  }
  function toJson(subs) {
    const items = subs.map(s => {
      const o = {};
      for (const k of JSON_FIELDS) if (s[k] !== undefined) o[k] = s[k];
      return o;
    });
    return JSON.stringify({app: 'subscriptions', version: 1, exported: PA.today(), subs: items}, null, 2);
  }

  // Clipboard: the async API first, then a hidden textarea with execCommand for browsers that refuse it.
  async function copyText(text) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch {}
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.append(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  }

  /* ---------- confirm with a danger button (PA.confirm has only the primary style) ---------- */
  function dangerConfirm(title, text, okLabel) {
    return new Promise(res => {
      const m = PA.modal(
        PA.h('h3', {text: title}),
        PA.h('p', {text}),
        PA.h('div', {class: 'row'},
          PA.h('button', {type: 'button', class: 'danger', text: okLabel, onclick: () => { res(true); m.close(); }}),
          PA.h('button', {type: 'button', text: 'Cancel', onclick: () => m.close()})));
      m.onclose = () => res(false); // no-op once resolved true
    });
  }

  /* ---------- import ---------- */
  // Returns {added, skipped, replaced} or {error}. Never writes an id that already exists without PA.confirm.
  async function importJson(text) {
    if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) return {error: 'That file is over 500 KB. Split it into smaller files.'};
    if (!text.trim()) return {error: 'Paste an export or a JSON list of subscriptions first.'};
    let data;
    try { data = JSON.parse(text); } catch { return {error: 'That is not valid JSON. Check the text and try again.'}; }
    const list = Array.isArray(data) ? data : (data && typeof data === 'object' && Array.isArray(data.subs) ? data.subs : null);
    if (!list) return {error: 'Expected a list of subscriptions, or an export from this app.'};
    if (list.length > MAX_IMPORT_ITEMS) return {error: `Import at most ${MAX_IMPORT_ITEMS} subscriptions at a time. This file has ${list.length}.`};

    let skipped = 0;
    const fresh = [], clash = [], seen = new Set();
    for (const item of list) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) { skipped++; continue; }
      // Copy only the fields newSub reads. Own keys such as "__proto__" stay plain data and are dropped by newSub.
      const src = {...item};
      const wantId = typeof src.id === 'string' && ID_RE.test(src.id) && !RESERVED_IDS.includes(src.id) ? src.id : null;
      delete src.id; delete src.created; delete src.updated;
      const r = PA.subs.newSub(wantId ? {...src, id: wantId} : src);
      if (!r.ok) { skipped++; continue; }
      if (wantId) {
        if (seen.has(wantId)) { skipped++; continue; }
        seen.add(wantId);
        if (PA.store.get('subs', wantId)) { clash.push(r.sub); continue; }
      }
      fresh.push(r.sub);
    }
    let replaced = 0;
    if (clash.length) {
      const ok = await PA.confirm(`${clash.length} of these already exist with the same id. Replace your copies with the ones in the file? Choose Cancel to skip them.`, 'Replace');
      if (ok) { fresh.push(...clash); replaced = clash.length; } else skipped += clash.length;
    }
    for (const sub of fresh) PA.store.put('subs', sub);
    return {added: fresh.length, skipped, replaced};
  }

  /* ---------- the sheet ---------- */
  function open() {
    const cur = PA.subs.settings();
    const soundOn = !!(PA.sound && PA.sound.enabled && PA.sound.enabled());

    const currency = PA.h('select', {id: 'settings-currency', attrs: {'aria-describedby': 'settings-err-currency'}},
      CURRENCIES.map(c => PA.h('option', {value: c, text: c, selected: c === cur.currency})));
    const remind = PA.h('input', {id: 'settings-remind', type: 'number', min: '1', max: '14', step: '1',
      value: String(cur.remindDays || 3), attrs: {inputmode: 'numeric', 'aria-describedby': 'settings-err-remind'}});
    const budget = PA.h('input', {id: 'settings-budget', type: 'text', placeholder: 'No budget',
      value: cur.monthlyBudget ? money(cur.monthlyBudget) : '', attrs: {inputmode: 'decimal', 'aria-describedby': 'settings-err-budget'}});
    const errs = {
      currency: PA.h('p', {class: 'err', id: 'settings-err-currency', hidden: true}),
      remind: PA.h('p', {class: 'err', id: 'settings-err-remind', hidden: true}),
      budget: PA.h('p', {class: 'err', id: 'settings-err-budget', hidden: true}),
    };
    const fields = {currency, remind, budget};
    const showErrs = map => {
      for (const k of Object.keys(errs)) {
        const msg = map[k] || '';
        errs[k].textContent = msg; errs[k].hidden = !msg;
        fields[k].setAttribute('aria-invalid', msg ? 'true' : 'false');
      }
    };

    const save = PA.h('button', {type: 'submit', class: 'primary', text: 'Save settings'});
    const form = PA.h('form', {id: 'settings-form', attrs: {novalidate: ''}, onsubmit: e => {
      e.preventDefault();
      const out = validate(fields);
      showErrs(out.errors);
      const bad = Object.keys(out.errors)[0];
      if (bad) { fields[bad].focus(); return; }
      PA.store.setPref('settings', {...PA.store.pref('settings'), ...out.value});
      PA.toast('Settings saved.');
      m.close();
    }},
      PA.h('div', {class: 'stack-v'},
        PA.h('label', {for: 'settings-currency', text: 'Currency'}), currency, errs.currency,
        PA.h('label', {for: 'settings-remind', text: 'Remind me how many days before a renewal'}), remind, PA.h('p', {class: 'note', text: 'From 1 to 14 days.'}), errs.remind,
        PA.h('label', {for: 'settings-budget', text: 'Monthly budget (optional)'}), budget, PA.h('p', {class: 'note', text: 'Leave empty for no budget.'}), errs.budget),
      PA.h('div', {class: 'row'}, save));

    const sound = PA.h('input', {id: 'settings-sound', type: 'checkbox', checked: soundOn, onchange: e => {
      const on = e.target.checked;
      if (PA.sound && PA.sound.set) PA.sound.set(on);
      if (on) PA.sound?.('toggle');
      PA.paintSound?.();
    }});
    const soundRow = PA.h('div', {class: 'row'}, sound, PA.h('label', {for: 'settings-sound', text: 'Sounds'}));

    const copyCsv = PA.h('button', {type: 'button', id: 'settings-copy-csv', text: 'Copy CSV', onclick: async () => {
      const subs = PA.store.all('subs');
      const ok = await copyText(toCsv(subs));
      ok ? PA.toast(`Copied ${subs.length} subscription${subs.length === 1 ? '' : 's'} as CSV.`) : PA.toast('Could not copy. Your browser blocked the clipboard.');
      PA.sound?.(ok ? 'complete' : 'error');
    }});
    const copyJson = PA.h('button', {type: 'button', id: 'settings-copy-json', text: 'Copy JSON', onclick: async () => {
      const subs = PA.store.all('subs');
      const ok = await copyText(toJson(subs));
      ok ? PA.toast(`Copied ${subs.length} subscription${subs.length === 1 ? '' : 's'} as JSON.`) : PA.toast('Could not copy. Your browser blocked the clipboard.');
      PA.sound?.(ok ? 'complete' : 'error');
    }});

    const importText = PA.h('textarea', {id: 'settings-import-text', rows: '5', spellcheck: 'false', attrs: {'aria-label': 'Subscriptions JSON to import', autocomplete: 'off'}, placeholder: '{"subs": [ ... ]}'});
    const importStatus = PA.h('p', {id: 'settings-import-status', class: 'note', attrs: {role: 'status'}});
    const importBtn = PA.h('button', {type: 'button', id: 'settings-import-btn', text: 'Import JSON', onclick: async () => {
      importBtn.disabled = true;
      importStatus.textContent = 'Importing...';
      let res;
      try { res = await importJson(importText.value); }
      finally { importBtn.disabled = false; }
      if (res.error) { importStatus.textContent = res.error; PA.sound?.('error'); return; }
      const msg = `${res.added} added, ${res.skipped} skipped` + (res.replaced ? ` (${res.replaced} replaced)` : '');
      importStatus.textContent = msg;
      PA.toast(msg);
      PA.sound?.(res.added ? 'complete' : 'tick');
    }});

    const clear = PA.h('button', {type: 'button', id: 'settings-clear', class: 'danger', text: 'Clear all data', onclick: clearAll});

    const m = PA.modal(
      PA.h('h2', {text: 'Settings'}),
      form,
      PA.h('h3', {text: 'Sounds'}), soundRow,
      PA.h('h3', {text: 'Export'}),
      PA.h('p', {class: 'note', text: 'Copies your subscriptions to the clipboard. Only you see them.'}),
      PA.h('div', {class: 'row'}, copyCsv, copyJson),
      PA.h('h3', {text: 'Import'}),
      PA.h('p', {class: 'note', text: 'Paste JSON from an export. Up to 500 subscriptions and 500 KB. Existing items are only replaced after you confirm.'}),
      importText, importBtn, importStatus,
      PA.h('h3', {text: 'Clear all data'}),
      PA.h('p', {class: 'note', text: 'Deletes every subscription and your scan history. Settings and sounds stay. You can undo for a few seconds.'}),
      PA.h('div', {class: 'row'}, clear));
    return m;
  }

  // Returns {errors, value}. errors maps a field key to a message.
  function validate(fields) {
    const errors = {}, value = {};
    const cur = fields.currency.value;
    if (CURRENCIES.includes(cur)) value.currency = cur; else errors.currency = 'Choose a currency from the list.';
    const d = fields.remind.value.trim();
    const n = /^\d{1,2}$/.test(d) ? Number(d) : NaN;
    if (n >= 1 && n <= 14) value.remindDays = n; else errors.remind = 'Enter a whole number of days from 1 to 14.';
    const b = fields.budget.value.trim();
    if (b === '') value.monthlyBudget = 0;
    else {
      const p = PA.subs.parseAmount(b);
      if (p.err) errors.budget = p.err; else value.monthlyBudget = p.c;
    }
    return {errors, value};
  }

  async function clearAll() {
    const ok = await dangerConfirm('Delete everything?', 'This removes every subscription and your scan history from this device and your account. You can undo for a few seconds after.', 'Delete everything');
    if (!ok) return;
    const subs = PA.store.all('subs');
    const scan = PA.store.get('prefs', 'scan');
    PA.store.clear('subs');
    if (scan) PA.store.del('prefs', 'scan');
    PA.sound?.('delete');
    const undo = () => {
      for (const s of subs) PA.store.put('subs', s);
      if (scan) PA.store.put('prefs', scan);
      PA.toast('Your data was restored.');
    };
    PA.toast('All data was cleared.', {action: {label: 'Undo', onClick: undo}});
  }

  PA.settings = {open};
})();
