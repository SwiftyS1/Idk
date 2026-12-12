// Personal Assistant UI. Plain JS, no build step.
// All server/model/email text is inserted with textContent (never innerHTML),
// so nothing from an email or a model reply can run as HTML.
"use strict";

const $ = (id) => document.getElementById(id);
const state = { token: sessionStorage.getItem("assistantToken") || "", showAll: false,
                conversation: "c" + Math.random().toString(36).slice(2, 10), skills: {} };
const on = (skill) => state.skills[skill] !== false;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k === "style") node.style.cssText = v; // CSSOM: allowed by the strict CSP
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

async function api(path, { method = "GET", body, form } = {}) {
  const headers = { "X-Assistant-Client": "1" };
  if (state.token) headers.Authorization = "Bearer " + state.token;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const res = await fetch(path, { method, headers, body: payload });
  if (res.status === 401) {
    const t = prompt("This assistant needs its access token (APP_ACCESS_TOKEN):");
    if (t) { state.token = t; sessionStorage.setItem("assistantToken", t); return api(path, { method, body, form }); }
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Request failed (${res.status})`);
  return data;
}

// ---------------------------------------------------------------- chat
// meta: a string or a list of nodes/strings shown under the message.
function addMessage(role, text, meta) {
  const m = el("div", { class: `msg ${role}` }, text);
  if (meta && meta.length) m.append(el("span", { class: "meta" }, ...[].concat(meta)));
  $("messages").append(m);
  $("messages").scrollTop = $("messages").scrollHeight;
  return m;
}

async function sendChat(ev) {
  ev.preventDefault();
  const input = $("chat-input");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  addMessage("user", text);
  const thinking = addMessage("bot pending", "Working…");
  $("send-btn").disabled = true;
  try {
    const r = await api("/api/chat", { method: "POST", body: { message: text, conversation_id: state.conversation } });
    thinking.remove();
    addMessage("bot", r.reply, replyMeta(r));
    if (r.usage) updateMeter(r.usage.conversation);
  } catch (e) {
    thinking.remove();
    addMessage("bot", "Error: " + e.message);
  } finally {
    $("send-btn").disabled = false;
    input.focus();
    refreshAll();
  }
}

// Who answered: a local command or the response cache cost no tokens at all.
function replyMeta(r) {
  const meta = [];
  if (r.answered_by === "local") meta.push(el("span", { class: "tag saved", text: "local · 0 tokens" }));
  else if (r.answered_by === "cache") meta.push(el("span", { class: "tag saved", text: "cached · 0 tokens" }));
  else if (r.model) meta.push(el("span", { class: "tag", text: r.model.replace(/^(claude|gpt|gemini)-/, "") }));
  if (r.tools_used.length) meta.push("Used: " + [...new Set(r.tools_used)].join(", "));
  return meta;
}

// ---------------------------------------------------------------- token meter
const fmtTokens = (n) => n >= 10000 ? (n / 1000).toFixed(1) + "k" : String(n);
function updateMeter(c) {
  if (!c) return;
  $("meter").hidden = false;
  $("meter-tokens").textContent = fmtTokens(c.total_tokens);
  const saved = c.answered_locally + c.answered_from_cache;
  // OpenAI and Gemini prices aren't built in, so their cost shows as n/a.
  const cost = c.requests && !c.cost_usd ? "cost n/a" : `$${c.cost_usd.toFixed(4)}`;
  $("meter-detail").textContent = `${cost} · ${c.requests} call${c.requests === 1 ? "" : "s"}` +
    (saved ? ` · ${saved} free` : "");
  $("meter").title = `This conversation: ${c.input_tokens} input, ${c.cache_read_input_tokens} cached, ` +
    `${c.cache_creation_input_tokens} cache-write and ${c.output_tokens} output tokens; ` +
    `${c.answered_locally} answered locally, ${c.answered_from_cache} from cache, ` +
    `${c.small_model_turns} on the small model. Cost is an estimate at list prices.`;
}

async function loadUsage() {
  if (state.mode === "offline") return;
  const u = await api(`/api/usage?conversation_id=${encodeURIComponent(state.conversation)}`);
  updateMeter(u.conversation);
}

// ---------------------------------------------------------------- skills
const switchable = { reminders: "reminders-card", memory: "notes-card" };
async function loadSkills() {
  const list = await api("/api/skills");
  const ul = $("skills");
  ul.replaceChildren();
  for (const s of list) {
    state.skills[s.name] = s.enabled;
    const sw = el("button", { type: "button", class: "switch", role: "switch", "aria-checked": String(s.enabled),
      "aria-label": `${s.title}: ${s.enabled ? "on" : "off"}` });
    sw.addEventListener("click", async () => {
      sw.disabled = true;
      try { await api(`/api/skills/${s.name}`, { method: "POST", body: { enabled: !s.enabled } }); }
      catch (e) { toast("Error", e.message); }
      await loadSkills();
      refreshAll();
    });
    let note = s.description;
    if (s.claude_only && state.mode !== "claude") note += " (needs Claude)";
    ul.append(el("li", {}, el("div", {}, el("div", { class: "skill-name", text: s.title }),
      el("div", { class: "sub", text: note })), sw));
  }
  for (const [skill, card] of Object.entries(switchable)) $(card).hidden = !on(skill);
  $("briefing-btn").hidden = !on("briefing");
  $("mic-btn").hidden = !(on("voice") && Recognition);
  if (!on("voice") && recognizer) recognizer.abort();
}

// ---------------------------------------------------------------- briefing
async function showBriefing() {
  $("briefing-btn").disabled = true;
  try { addMessage("bot", (await api("/api/briefing")).text, [el("span", { class: "tag saved", text: "local · 0 tokens" })]); }
  catch (e) { addMessage("bot", "Error: " + e.message); }
  $("briefing-btn").disabled = false;
}

// ---------------------------------------------------------------- reminders
function toast(title, text) {
  const t = el("div", { class: "toast" }, el("div", {}, el("strong", { text: title }), el("div", { text })));
  const close = el("button", { type: "button", class: "link", text: "Dismiss", "aria-label": "Dismiss" });
  close.addEventListener("click", () => t.remove());
  t.append(close);
  $("toasts").append(t);
  setTimeout(() => t.remove(), 60000);
}

const fmtDue = (iso) => {
  const day = iso.slice(0, 10);
  return (day === state.today ? "" : day === nextDay(state.today) ? "tomorrow " : day.slice(5) + " ") + iso.slice(11, 16);
};
function nextDay(iso) {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function loadReminders() {
  if (!on("reminders")) return;
  const list = await api("/api/reminders");
  const ul = $("reminders");
  ul.replaceChildren();
  if (!list.length) ul.append(el("li", { class: "empty", text: "No reminders set." }));
  for (const r of list) {
    const cancel = el("button", { type: "button", class: "secondary small-btn", text: "Cancel", "aria-label": `Cancel reminder ${r.text}` });
    cancel.addEventListener("click", async () => {
      cancel.disabled = true;
      try { await api(`/api/reminders/${r.id}/cancel`, { method: "POST" }); } catch (e) { toast("Error", e.message); }
      loadReminders();
    });
    ul.append(el("li", { class: "row" }, el("div", {}, el("span", { class: "when-tag", text: fmtDue(r.due_at) + "  " }),
      el("span", { text: r.text })), cancel));
  }
  $("notify-btn").hidden = !("Notification" in window) || Notification.permission !== "default";
}

async function addReminder(ev) {
  ev.preventDefault();
  const text = $("reminder-text").value.trim(), when = $("reminder-when").value.trim();
  if (!text || !when) return;
  try {
    await api("/api/reminders", { method: "POST", body: { text, when } });
    $("reminder-text").value = ""; $("reminder-when").value = "";
  } catch (e) { toast("Couldn't set reminder", e.message); }
  loadReminders();
}

// The server marks due reminders as fired, so each one alerts once.
async function checkDue() {
  if (!on("reminders")) return;
  let due = [];
  try { due = await api("/api/reminders/due", { method: "POST" }); } catch { return; }
  for (const r of due) {
    toast("Reminder", r.text);
    if ("Notification" in window && Notification.permission === "granted") new Notification("Reminder", { body: r.text });
  }
  if (due.length) loadReminders();
}

// ---------------------------------------------------------------- notes
async function loadNotes() {
  if (!on("memory")) return;
  const q = $("note-q").value.trim();
  const ul = $("notes");
  let list;
  try { list = await api("/api/notes" + (q ? "?q=" + encodeURIComponent(q) : "")); }
  catch (e) { ul.replaceChildren(el("li", { class: "empty", text: e.message })); return; }
  ul.replaceChildren();
  if (!list.length) ul.append(el("li", { class: "empty", text: q ? "No notes match." : "No notes yet." }));
  for (const n of list.slice(0, 12)) {
    const del = el("button", { type: "button", class: "secondary small-btn", text: "Delete", "aria-label": `Delete note ${n.id}` });
    del.addEventListener("click", async () => {
      del.disabled = true;
      try { await api(`/api/notes/${n.id}/delete`, { method: "POST" }); } catch (e) { toast("Error", e.message); }
      loadApprovals();   // deleting waits for confirmation like every other delete
    });
    ul.append(el("li", { class: "row" }, el("div", {}, el("div", { text: n.text }),
      el("div", { class: "sub", text: `#${n.id} · ${n.created_at.slice(0, 10)}` })), del));
  }
}

async function addNote(ev) {
  ev.preventDefault();
  const text = $("note-text").value.trim();
  if (!text) return;
  try { await api("/api/notes", { method: "POST", body: { text } }); $("note-text").value = ""; }
  catch (e) { toast("Couldn't save note", e.message); }
  loadNotes();
}

// ---------------------------------------------------------------- voice input
// Speech-to-text only (the browser's own recogniser). The assistant never speaks.
// The transcript goes into the box so you can check it before sending.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null;
function toggleMic() {
  if (recognizer) { recognizer.stop(); return; }
  recognizer = new Recognition();
  recognizer.lang = navigator.language || "en-US";
  recognizer.interimResults = true;
  const before = $("chat-input").value;
  recognizer.onresult = (e) => {
    const said = Array.from(e.results).map((r) => r[0].transcript).join("");
    $("chat-input").value = (before ? before + " " : "") + said;
  };
  recognizer.onerror = (e) => { if (e.error !== "aborted") toast("Microphone", e.error === "not-allowed" ? "Microphone access was blocked." : e.error); };
  recognizer.onend = () => { recognizer = null; $("mic-btn").setAttribute("aria-pressed", "false"); $("chat-input").focus(); };
  recognizer.start();
  $("mic-btn").setAttribute("aria-pressed", "true");
}

// ---------------------------------------------------------------- approvals
async function loadApprovals() {
  const list = await api("/api/actions");
  const ul = $("approvals");
  ul.replaceChildren();
  $("approvals-card").hidden = list.length === 0;
  for (const a of list) {
    const li = el("li", { class: "approval" }, el("div", { class: "summary", text: a.summary }));
    if (a.details) li.append(el("pre", { text: a.details }));
    if (a.preview) {
      li.append(el("pre", { text: `To: ${a.preview.to_addr}\nSubject: ${a.preview.subject}\n\n${a.preview.body}` }));
    }
    const confirmBtn = el("button", { type: "button", text: a.kind === "send_email" ? "Confirm & send" : "Confirm" });
    const cancelBtn = el("button", { type: "button", class: "secondary", text: "Cancel" });
    confirmBtn.addEventListener("click", () => resolveAction(a.id, "confirm", confirmBtn, cancelBtn));
    cancelBtn.addEventListener("click", () => resolveAction(a.id, "cancel", confirmBtn, cancelBtn));
    li.append(el("div", { class: "buttons" }, confirmBtn, cancelBtn));
    ul.append(li);
  }
}

async function resolveAction(id, verb, ...buttons) {
  buttons.forEach((b) => (b.disabled = true));
  try {
    const r = await api(`/api/actions/${id}/${verb}`, { method: "POST" });
    if (verb === "confirm") {
      addMessage("bot", r.status === "done" ? `Done: action #${id} completed.`
        : `Action #${id} failed: ${r.result && r.result.error}`);
    } else addMessage("bot", `Cancelled action #${id}.`);
  } catch (e) { addMessage("bot", "Error: " + e.message); }
  refreshAll();
}

// ---------------------------------------------------------------- tasks
async function loadTasks() {
  const tasks = await api(state.showAll ? "/api/tasks?status=open" : "/api/tasks/today");
  const ul = $("tasks");
  ul.replaceChildren();
  $("show-all-tasks").textContent = state.showAll ? "Show only today's focus" : "Show all open tasks";
  if (!tasks.length) ul.append(el("li", { class: "empty", text: state.showAll ? "No open tasks." : "Nothing urgent today." }));
  for (const t of tasks) {
    const box = el("input", { type: "checkbox", "aria-label": `Complete ${t.title}` });
    box.addEventListener("change", async () => {
      box.disabled = true;
      try { await api(`/api/tasks/${t.id}/complete`, { method: "POST" }); } catch (e) { alert(e.message); }
      refreshAll();
    });
    const info = el("div", {}, el("span", { text: `#${t.id} ${t.title}` }),
      el("span", { class: `prio ${t.priority}`, text: t.priority }));
    const why = t.reason || (t.due_date ? `due ${t.due_date}` : "");
    if (why) info.append(el("div", { class: "why", text: why }));
    ul.append(el("li", { class: "task" }, box, info));
  }
}

async function addTask(ev) {
  ev.preventDefault();
  const title = $("task-title").value.trim();
  if (!title) return;
  try {
    await api("/api/tasks", { method: "POST", body: { title, priority: $("task-priority").value, due_date: "today" } });
    $("task-title").value = "";
  } catch (e) { alert(e.message); }
  refreshAll();
}

// ---------------------------------------------------------------- calendar
const fmtTime = (iso) => iso.slice(11, 16);
function dayLabel(isoDate, today) {
  const d = new Date(isoDate + "T12:00:00");
  const diff = Math.round((d - new Date(today + "T12:00:00")) / 86400000);
  const name = d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return diff === 0 ? `Today · ${name}` : diff === 1 ? `Tomorrow · ${name}` : name;
}

async function loadAgenda() {
  const box = $("agenda");
  try {
    const r = await api("/api/agenda?days=7");
    $("agenda-provider").textContent = r.provider === "mock" ? "sample calendar" : "Google Calendar";
    box.replaceChildren();
    if (!r.events.length) { box.append(el("div", { class: "empty", text: "Nothing in the next 7 days." })); return; }
    let current = null, ul = null;
    for (const e of r.events) {
      const day = e.start.slice(0, 10) < state.today ? state.today : e.start.slice(0, 10);
      if (day !== current) {
        current = day;
        box.append(el("h3", { text: dayLabel(day, state.today) }));
        ul = el("ul", { class: "list" });
        box.append(ul);
      }
      const when = e.all_day ? "All day" : `${fmtTime(e.start)}–${fmtTime(e.end)}`;
      const info = el("div", { class: "ev-info" }, el("div", { class: "ev-title", text: e.title }));
      const sub = [e.location, e.attendees.length ? `${e.attendees.length} guest(s)` : ""].filter(Boolean).join(" · ");
      if (sub) info.append(el("div", { class: "mail-gist", text: sub }));
      ul.append(el("li", { class: "event", title: `Event id ${e.id}` }, el("span", { class: "ev-time", text: when }), info));
    }
  } catch (e) {
    box.replaceChildren(el("div", { class: "empty", text: e.message }));
  }
}

// ---------------------------------------------------------------- inbox
async function loadInbox() {
  const ul = $("inbox");
  try {
    const r = await api("/api/inbox?limit=8");
    $("inbox-provider").textContent = r.provider === "mock" ? "sample inbox" : "";
    ul.replaceChildren();
    if (!r.messages.length) ul.append(el("li", { class: "empty", text: "Inbox is empty." }));
    for (const m of r.messages) {
      const flags = el("div");
      for (const f of m.flags) flags.append(el("span", { class: `flag ${f === "urgent" ? "urgent" : ""}`, text: f }));
      ul.append(el("li", { class: m.is_read ? "" : "unread", title: `Email id ${m.id}` },
        el("div", { class: "mail-from", text: m.from }),
        el("div", { class: "mail-subj", text: m.subject }),
        el("div", { class: "mail-gist", text: m.gist }), flags));
    }
  } catch (e) {
    ul.replaceChildren(el("li", { class: "empty", text: e.message }));
  }
  const drafts = await api("/api/drafts");
  $("drafts-wrap").hidden = drafts.length === 0;
  const dl = $("drafts");
  dl.replaceChildren();
  for (const d of drafts) {
    const btn = el("button", { type: "button", class: "secondary", text: "Request send" });
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try { await api(`/api/drafts/${d.id}/send`, { method: "POST" }); } catch (e) { alert(e.message); }
      refreshAll();
    });
    dl.append(el("li", {}, el("div", { class: "mail-subj", text: `#${d.id} To ${d.to_addr}: ${d.subject}` }),
      el("div", { class: "mail-gist", text: d.body.slice(0, 140) }), btn));
  }
}

// ---------------------------------------------------------------- spending
async function loadSpending() {
  const s = await api("/api/spending");
  $("spend-month").textContent = s.month;
  $("spend-total").textContent = s.total;
  $("spend-count").textContent = `${s.expense_count} expense${s.expense_count === 1 ? "" : "s"} this month`;
  const alerts = $("alerts");
  alerts.replaceChildren();
  for (const a of s.alerts) alerts.append(el("li", { class: a.level, text: (a.level === "over" ? "⛔ " : "⚠️ ") + a.message }));

  const chart = $("spend-chart");
  chart.replaceChildren();
  if (!s.by_category.length) { chart.append(el("div", { class: "empty", text: "No spending logged this month." })); return; }
  // Shared scale: the largest of any spend or budget, so bars and budget ticks are comparable.
  const max = Math.max(...s.by_category.map((r) => Math.max(r.spent_cents, r.budget_cents || 0)), 1);
  for (const r of s.by_category) {
    const track = el("div", { class: "bar-track" });
    track.append(el("div", { class: "bar-fill", style: `width:${(r.spent_cents / max) * 100}%` }));
    if (r.budget_cents) track.append(el("div", { class: "bar-limit", style: `left:calc(${(r.budget_cents / max) * 100}% - 1px)` }));
    const value = el("span", { class: "bar-value", text: r.spent + (r.budget ? ` / ${r.budget}` : "") });
    const level = r.percent_of_budget >= 100 ? "over" : r.percent_of_budget >= 80 ? "warning" : null;
    if (level) value.append(el("span", { class: `bar-state ${level}`, text: level === "over" ? "⛔ over" : "⚠️ near" }));
    const tip = `${r.category}: ${r.spent} (${r.share_of_total}% of month)` +
      (r.budget ? ` · budget ${r.budget} (${r.percent_of_budget}% used)` : "");
    chart.append(el("div", { class: "bar-row", role: "row", title: tip },
      el("span", { role: "cell", text: r.category }), el("div", { role: "cell" }, track), el("span", { role: "cell" }, value)));
  }
}

async function importCsv(ev) {
  ev.preventDefault();
  const file = $("csv-file").files[0];
  if (!file) return;
  const form = new FormData();
  form.append("file", file);
  try {
    const r = await api("/api/expenses/import", { method: "POST", form });
    addMessage("bot", `Imported ${r.imported} expense(s)` + (r.skipped ? `, skipped ${r.skipped} credit(s)` : "") +
      (r.error_count ? `. ${r.error_count} row(s) had problems:\n${r.errors.join("\n")}` : "."));
  } catch (e) { addMessage("bot", "Import failed: " + e.message); }
  $("csv-file").value = "";
  refreshAll();
}

// ---------------------------------------------------------------- boot
async function refreshAll() {
  await Promise.allSettled([loadApprovals(), loadTasks(), loadAgenda(), loadInbox(), loadSpending(),
    loadReminders(), loadNotes(), loadUsage()]);
}

async function boot() {
  $("chat-form").addEventListener("submit", sendChat);
  $("chat-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("chat-form").requestSubmit(); }
  });
  $("task-form").addEventListener("submit", addTask);
  $("csv-form").addEventListener("submit", importCsv);
  $("show-all-tasks").addEventListener("click", () => { state.showAll = !state.showAll; loadTasks(); });
  $("reminder-form").addEventListener("submit", addReminder);
  $("note-form").addEventListener("submit", addNote);
  $("note-search").addEventListener("submit", (e) => { e.preventDefault(); loadNotes(); });
  let searchTimer;
  $("note-q").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadNotes, 250); });
  $("briefing-btn").addEventListener("click", showBriefing);
  $("mic-btn").addEventListener("click", toggleMic);
  $("notify-btn").addEventListener("click", async () => { await Notification.requestPermission(); loadReminders(); });
  $("reset-chat").addEventListener("click", async () => {
    await api("/api/chat/reset", { method: "POST", body: { conversation_id: state.conversation } }).catch(() => {});
    state.conversation = "c" + Math.random().toString(36).slice(2, 10);
    $("messages").replaceChildren();
    $("meter").hidden = true;
    greet();
  });
  try {
    const st = await api("/api/status");
    $("today-date").textContent = st.today;
    state.today = st.today;
    const status = $("status");
    status.replaceChildren(el("span", { text: st.mode === "offline" ? "Offline mode" : `${st.assistant_name} (${st.model})` }),
      el("span", { class: "badge", text: `email: ${st.email_provider}` }),
      el("span", { class: "badge", text: `calendar: ${st.calendar_provider}` }));
    if (st.mode !== "offline" && st.token_saver) status.append(el("span", { class: "badge", text: "token saver on" }));
    state.mode = st.mode;
  } catch (e) { $("status").textContent = "Server unreachable: " + e.message; }
  greet();
  await loadSkills().catch(() => {});
  refreshAll();
  setInterval(checkDue, 30000);
  checkDue();
}

function greet() {
  addMessage("bot", state.mode !== "offline"
    ? "Hi! I can manage your tasks, calendar, reminders and notes, summarize and draft email, and track spending. Emails, invitations and deletions only happen after you confirm."
    : "Hi! I'm in offline mode (no AI provider key set). Type \"help\" to see the commands I understand.");
}

boot();
