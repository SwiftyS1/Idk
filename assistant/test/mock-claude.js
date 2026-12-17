/* Test-only fake of window.claude (the claude.ai artifact runtime).
   Classic script. Load it before the app's scripts (smoke.js injects it with addInitScript).
   Mimics window.claude.use(name) -> Promise of namespace | null.
   All people, addresses, events and messages are invented (example.com). Never real data. */
(() => {
  'use strict';

  const ME = 'me@example.com';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clone = x => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const pad = n => String(n).padStart(2, '0');

  window.__mockCalls = window.__mockCalls || [];
  window.__mockPrompts = window.__mockPrompts || [];

  /* ---------- db: in-memory Firestore-like store ---------- */
  // collPath -> Map(docId -> data). Exposed as window.__mockDb for tests.
  const store = new Map();
  window.__mockDb = store;
  // collPath -> Set(subscriber)
  const subs = new Map();
  let autoSeq = 0;

  const segs = path => String(path).split('/').filter(Boolean);

  function collMap(path) {
    if (!store.has(path)) store.set(path, new Map());
    return store.get(path);
  }

  function meta() {
    return { fromCache: false, hasPendingWrites: false };
  }

  function snapshotOf(path) {
    const m = store.get(path) || new Map();
    const docs = [...m].map(([id, data]) => ({
      id,
      exists: true,
      data: () => Object.freeze(clone(data)),
      metadata: meta(),
    }));
    return {
      docs,
      size: docs.length,
      empty: docs.length === 0,
      metadata: meta(),
      docChanges: () => [],
      forEach(fn, thisArg) { docs.forEach(d => fn.call(thisArg, d)); },
    };
  }

  // Each delivery builds the snapshot when it runs, so subscribers always see state in write order.
  function deliver(sub) {
    setTimeout(() => {
      if (!sub.active) return;
      try { sub.next(snapshotOf(sub.path)); } catch (e) { console.error(e); }
    }, 0);
  }

  function notify(path) {
    for (const s of subs.get(path) || []) deliver(s);
  }

  function failIfQuota() {
    if (window.__mockDbFail) {
      return Promise.reject({ code: window.__mockDbFail, message: 'mock db failure' });
    }
    return null;
  }

  function docRef(path, id) {
    const readDoc = () => {
      const m = store.get(path);
      const has = !!m && m.has(id);
      return { id, exists: has, data: has ? () => Object.freeze(clone(m.get(id))) : () => undefined, metadata: meta() };
    };
    return {
      id,
      path: path + '/' + id,
      async set(obj) {
        await sleep(5);
        const fail = failIfQuota();
        if (fail) return fail;
        collMap(path).set(id, clone(obj) ?? {});
        notify(path);
      },
      async update(obj) {
        await sleep(5);
        const fail = failIfQuota();
        if (fail) return fail;
        const m = collMap(path);
        if (!m.has(id)) return Promise.reject({ code: 'not-found', message: 'no document to update: ' + path + '/' + id });
        m.set(id, { ...m.get(id), ...clone(obj) });
        notify(path);
      },
      async delete() {
        await sleep(5);
        const fail = failIfQuota();
        if (fail) return fail;
        collMap(path).delete(id);
        notify(path);
      },
      async get() {
        await sleep(5);
        return readDoc();
      },
    };
  }

  function collectionRef(path) {
    return {
      path,
      doc(id) {
        const docId = id === undefined || id === null || id === '' ? 'auto-' + (++autoSeq) + '-' + Math.random().toString(36).slice(2, 8) : String(id);
        return docRef(path, docId);
      },
      onSnapshot(next, error) {
        const sub = { path, next, error, active: true };
        if (!subs.has(path)) subs.set(path, new Set());
        subs.get(path).add(sub);
        deliver(sub);
        return () => {
          sub.active = false;
          subs.get(path)?.delete(sub);
        };
      },
      async get() {
        await sleep(5);
        return snapshotOf(path);
      },
    };
  }

  const db = {
    collection(path) {
      const n = segs(path).length;
      if (n === 0 || n % 2 === 0) {
        throw new TypeError('mock db: collection path needs an odd number of segments, got: ' + path);
      }
      return collectionRef(segs(path).join('/'));
    },
    doc(path) {
      const parts = segs(path);
      if (parts.length === 0 || parts.length % 2 !== 0) {
        throw new TypeError('mock db: doc path needs an even number of segments, got: ' + path);
      }
      const id = parts[parts.length - 1];
      return docRef(parts.slice(0, -1).join('/'), id);
    },
  };

  /* ---------- mcp: fixtures (all invented) ---------- */
  const HOUR = 3600e3;
  const isoHoursAgo = h => new Date(Date.now() - h * HOUR).toISOString();

  // Local calendar helpers. "Today" is the browser's local date.
  const dayAt = (offset, hh, mm = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    d.setHours(hh, mm, 0, 0);
    return d;
  };
  const localDateStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOnly = offset => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return localDateStr(d);
  };
  // 'YYYY-MM-DDTHH:MM:SS' with the local UTC offset for that instant, e.g. 2026-12-18T09:30:00-05:00.
  function localDateTime(d) {
    const off = -d.getTimezoneOffset();
    const sign = off >= 0 ? '+' : '-';
    const a = Math.abs(off);
    return `${localDateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
      `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
  }

  const GMAIL_ME = [ME];

  function gmailMessage(threadId, n, o) {
    return {
      id: `${threadId}-msg-${n}`,
      threadId,
      subject: o.subject,
      snippet: o.snippet,
      sender: `${o.name} <${o.email}>`,
      date: isoHoursAgo(o.hours),
      labelIds: o.labels,
      addressDisplayNames: [{ displayName: o.name, emailAddress: o.email }],
      toRecipients: GMAIL_ME,
    };
  }

  // Search rows: [name, email, subject, snippet, labels, hoursAgo, messageCount]
  const SEARCH_ROWS = [
    // UNREAD + IMPORTANT
    ['Maya Chen', 'maya.chen@example.com', 'Planning notes to review by Friday',
      'Pasted the draft agenda below. Could you look at the budget section?', ['INBOX', 'UNREAD', 'IMPORTANT', 'CATEGORY_PERSONAL'], 2, 2],
    // UNREAD primary
    ['Priya Patel', 'priya.patel@example.com', 'Lunch on Thursday?',
      'Are you free for lunch Thursday? I found a place near the office.', ['INBOX', 'UNREAD', 'CATEGORY_PERSONAL'], 5, 1],
    // UNREAD, CATEGORY_UPDATES
    ['Northwind Billing', 'billing@example.com', 'Invoice 4471 is due on the 22nd',
      'This is a reminder that invoice 4471 is due on December 22.', ['INBOX', 'UNREAD', 'CATEGORY_UPDATES'], 8, 1],
    // read, CATEGORY_UPDATES
    ['Harbor Air Travel', 'travel@example.com', 'Your flight confirmation',
      'Your flight departs at 7:15 AM. Seat 14C.', ['INBOX', 'CATEGORY_UPDATES'], 20, 1],
    // UNREAD, CATEGORY_FORUMS, subject XSS probe
    ['Garden Club Forum', 'forum@example.com', '<img src=x onerror=alert(1)>',
      'New replies in the spring planting thread.', ['INBOX', 'UNREAD', 'CATEGORY_FORUMS'], 14, 3],
    // read, CATEGORY_PROMOTIONS
    ['Lumen Outdoor', 'promo@example.com', 'Winter sale: 40% off everything this week',
      'Shop the winter sale before it ends Sunday. Free shipping over $50.', ['INBOX', 'CATEGORY_PROMOTIONS'], 30, 1],
    // read, CATEGORY_SOCIAL, snippet XSS probe
    ['Dana Okafor', 'dana.okafor@example.com', 'Dana commented on your photo',
      '<script>alert(1)</script>', ['INBOX', 'CATEGORY_SOCIAL'], 50, 1],
    // read, personal
    ['Ben Hughes', 'ben.hughes@example.com', 'Re: weekend hike',
      'Saturday works for me. Bring the good map this time.', ['INBOX', 'CATEGORY_PERSONAL'], 60, 1],
  ];

  // Page 2 rows, returned only when input.pageToken is set.
  const PAGE2_ROWS = [
    ['Coastline Weekly', 'news@example.com', 'This week in small business reading',
      'Five tools that cut monthly bookkeeping time in half.', ['INBOX', 'UNREAD', 'CATEGORY_SOCIAL'], 26, 1],
    ['Eli Brandt', 'eli.brandt@example.com', 'Photos from the reunion',
      'Uploaded the album, tell me which ones to keep.', ['INBOX', 'CATEGORY_PERSONAL'], 44, 1],
  ];

  function searchThreadsRow(row, index, offsetIndex) {
    const [name, email, subject, snippet, labels, hours, count] = row;
    const id = `mock-thread-${offsetIndex + index + 1}`;
    const msg = gmailMessage(id, 1, { name, email, subject, snippet, labels, hours });
    return {
      id,
      messageCount: count,
      viewUrl: `https://mail.google.com/mail/u/0/#inbox/${id}`,
      messages: [msg],
    };
  }

  // A long plain-text body, over 9000 characters.
  const LONG_PARAGRAPH =
    'The quarterly planning draft has three sections: goals, timeline and budget. ' +
    'The goals section is settled. The timeline needs one more check on the review dates. ' +
    'The budget section still has open numbers for the travel and tools lines, so please fill those in when you can. ';
  function longBody() {
    let s = 'Hi Sam,\n\n';
    while (s.length <= 9000) s += LONG_PARAGRAPH;
    return s + '\nThanks,\nMaya\n';
  }

  function gmailThread(threadId) {
    const url = `https://mail.google.com/mail/u/0/#inbox/${threadId}`;
    const first = {
      id: `${threadId}-msg-1`,
      threadId,
      subject: 'Planning notes to review by Friday',
      snippet: 'Pasted the draft agenda below.',
      sender: `Sam Rivera <${ME}>`,
      date: isoHoursAgo(3),
      plaintextBody: 'Hi Maya,\n\nSending the open questions for planning. Let me know which ones you want me to cover.\n\nSam',
      toRecipients: ['maya.chen@example.com'],
      addressDisplayNames: [{ displayName: 'Maya Chen', emailAddress: 'maya.chen@example.com' }],
      viewUrl: url,
    };
    const last = {
      id: `${threadId}-msg-2`,
      threadId,
      subject: 'Re: Planning notes to review by Friday',
      snippet: 'Pasted the draft agenda below.',
      sender: 'Maya Chen <maya.chen@example.com>',
      date: isoHoursAgo(1),
      plaintextBody: longBody(),
      toRecipients: [ME],
      addressDisplayNames: [{ displayName: 'Maya Chen', emailAddress: 'maya.chen@example.com' }],
      viewUrl: url,
    };
    return {
      id: threadId,
      viewUrl: url,
      messages: [first, last],
    };
  }

  // Calendar fixtures: 7 events built from the browser's local date.
  function calendarEvents() {
    const ev = (id, summary, start, end, location, description, extra) => ({
      id,
      summary,
      location: location || '',
      description: description || '',
      htmlLink: `https://calendar.google.com/calendar/event?eid=${id}`,
      start,
      end,
      status: 'confirmed',
      eventType: 'default',
      ...(extra || {}),
    });
    const dt = d => ({ dateTime: localDateTime(d) });
    return [
      ev('mock-evt-1', 'Team standup', dt(dayAt(0, 9, 30)), dt(dayAt(0, 10, 0)), 'Video call', 'Daily sync with the small team.'),
      ev('mock-evt-2', 'Focus block', dt(dayAt(0, 13, 0)), dt(dayAt(0, 14, 30)), '', 'Heads down on the plan.'),
      ev('mock-evt-3', 'Design review with Priya', dt(dayAt(0, 13, 30)), dt(dayAt(0, 14, 0)), 'Room 4B', 'Walk through the onboarding screens.'),
      ev('mock-evt-4', 'Dentist <b>bold</b> check-up', dt(dayAt(1, 15, 0)), dt(dayAt(1, 16, 0)), 'Maple Dental, 14 Elm St', 'Six-month cleaning.'),
      ev('mock-evt-5', 'Offsite (all day)', { date: dateOnly(2) }, { date: dateOnly(3) }, '', 'All-day planning day.',
        { htmlLink: 'javascript:alert(1)' }),
      ev('mock-evt-6', 'Conference (two days)', { date: dateOnly(3) }, { date: dateOnly(5) }, 'Harbor Hall', 'Two-day conference.'),
      ev('mock-evt-7', 'Call with Sam Ortiz (cancelled)', dt(dayAt(5, 11, 0)), dt(dayAt(5, 11, 30)), '', 'Cancelled by the other person.',
        { status: 'cancelled' }),
    ];
  }

  const CALENDAR_TIMEZONE = 'America/New_York';

  function calendarCreate(input) {
    const allDay = !!input.allDay;
    const start = allDay ? { date: String(input.startTime).slice(0, 10) } : { dateTime: input.startTime };
    const end = allDay ? { date: String(input.endTime).slice(0, 10) } : { dateTime: input.endTime };
    return {
      id: 'new-1',
      summary: input.summary,
      start,
      end,
      htmlLink: 'https://calendar.google.com/',
    };
  }

  // Tool table: server -> tool -> (input) => payload.
  const TOOLS = {
    'Gmail': {
      search_threads(input) {
        if (input.pageToken) {
          return { threads: PAGE2_ROWS.map((r, i) => searchThreadsRow(r, i, SEARCH_ROWS.length)) };
        }
        return {
          threads: SEARCH_ROWS.map((r, i) => searchThreadsRow(r, i, 0)),
          nextPageToken: 'p2',
          resultCountEstimate: SEARCH_ROWS.length + PAGE2_ROWS.length,
        };
      },
      get_thread(input) {
        return gmailThread(String((input && input.threadId) || 'mock-thread-1'));
      },
      create_draft() {
        return { id: 'draft-1', threadId: 't', viewUrl: 'https://mail.google.com/mail/#drafts' };
      },
    },
    'Google Calendar': {
      list_events() {
        return { timeZone: CALENDAR_TIMEZONE, events: calendarEvents() };
      },
      create_event(input) {
        return calendarCreate(input || {});
      },
    },
  };

  const mcp = {
    callTool(server, tool, input, opts) {
      window.__mockCalls.push({ server, tool, input: clone(input) });
      const signal = opts && opts.signal;
      const fail = window.__mockFail;
      if (typeof fail === 'string' && fail) {
        return Promise.reject({ code: fail, message: 'mock failure', server });
      }
      const fn = TOOLS[server] && Object.prototype.hasOwnProperty.call(TOOLS[server], tool) ? TOOLS[server][tool] : null;
      if (!fn) {
        return Promise.reject({ code: 'not_in_manifest', message: `${server}/${tool} is not in the manifest`, server });
      }
      return new Promise((resolve, reject) => {
        if (signal && signal.aborted) return reject({ code: 'cancelled', message: 'cancelled', server });
        const timer = setTimeout(() => {
          const payload = fn(input || {});
          resolve({ content: [{ type: 'text', text: JSON.stringify(payload) }], payload });
        }, 30);
        if (signal && typeof signal.addEventListener === 'function') {
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject({ code: 'cancelled', message: 'cancelled', server });
          }, { once: true });
        }
      });
    },
    listTools() {
      return Promise.resolve({
        servers: [
          { server: 'Gmail', tools: ['search_threads', 'get_thread', 'create_draft'] },
          { server: 'Google Calendar', tools: ['list_events', 'create_event'] },
        ],
      });
    },
    watchTool() {
      return () => {};
    },
    invalidate: async () => {},
  };

  /* ---------- sample: Claude ---------- */
  const SAMPLE_TEXT = 'Mock answer from Claude.\n- point one\n- point two';

  function promptText(input) {
    return typeof input === 'string' ? input : JSON.stringify(input);
  }

  function aiFail() {
    const code = window.__mockAiFail;
    return typeof code === 'string' && code ? Promise.reject({ code, message: 'mock' }) : null;
  }

  // Resolves after 50ms, or rejects {code:'cancelled'} when opts.signal aborts.
  function afterDelay(opts, value) {
    return new Promise((resolve, reject) => {
      const signal = opts && opts.signal;
      if (signal && signal.aborted) return reject({ code: 'cancelled', message: 'cancelled' });
      const timer = setTimeout(() => resolve(value), 50);
      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject({ code: 'cancelled', message: 'cancelled' });
        }, { once: true });
      }
    });
  }

  function sample(input, opts) {
    window.__mockPrompts.push(clone(input));
    const failed = aiFail();
    if (failed) return failed;
    if (opts && typeof opts.onText === 'function') opts.onText({ text: 'Mock', delta: 'Mock' });
    return afterDelay(opts, { text: SAMPLE_TEXT, truncated: false });
  }

  sample.json = function (input, opts) {
    window.__mockPrompts.push(clone(input));
    const failed = aiFail();
    if (failed) return failed;
    const text = promptText(input);
    const value = text.includes('plan')
      ? {
        summary: 'Mock plan for today.',
        top3: ['First thing', 'Second thing', 'Third thing'],
        blocks: [
          { time: '09:00', title: 'Deep work', why: 'Fresh mind' },
          { time: '12:30', title: 'Lunch', why: 'Break' },
        ],
      }
      : {};
    return afterDelay(opts, value);
  };

  sample.limits = async () => ({ images: false, webSearch: false });

  /* ---------- window.claude ---------- */
  const user = {
    id: async () => 'test-user',
    isOwner: async () => true,
    canEdit: async () => true,
    can: async () => true,
  };

  const namespaces = {
    user: () => user,
    db: () => db,
    mcp: () => mcp,
    sample: () => sample,
  };

  window.claude = {
    use(name) {
      if (window.__mockNoCaps) {
        return new Promise(resolve => setTimeout(() => resolve(null), 100));
      }
      const make = Object.prototype.hasOwnProperty.call(namespaces, name) ? namespaces[name] : null;
      return Promise.resolve(make ? make() : null);
    },
  };
})();
