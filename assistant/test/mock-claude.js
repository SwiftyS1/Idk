/* Test-only fake of window.claude (the claude.ai artifact runtime).
   Classic script. Inject before the app's scripts (smoke.js does this with addInitScript).
   All names, addresses and events are invented. Never real data. */
(() => {
  'use strict';

  const clone = x => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const META = () => ({ fromCache: false, hasPendingWrites: false });
  const pad = n => String(n).padStart(2, '0');

  window.__mockCalls = window.__mockCalls || [];
  window.__mockFail = window.__mockFail || null;

  /* ---------- db: in-memory Firestore-like store ---------- */
  // collPath -> Map(docId -> data)
  const colls = new Map();
  // collPath -> Set(subscriber)
  const subs = new Map();

  const docsOf = path => {
    if (!colls.has(path)) colls.set(path, new Map());
    return colls.get(path);
  };

  // Real Firestore rejects even-segment collection paths; mirror that so bad paths show up in the harness.
  const checkCollPath = path => {
    const n = String(path).split('/').filter(Boolean).length;
    if (n % 2 === 0) throw new Error('mock db: collection path must have an odd number of segments: ' + path);
  };

  function snapshotOf(path) {
    const m = docsOf(path);
    const docs = [...m].map(([id, data]) => ({
      id,
      exists: true,
      data: () => clone(data),
      metadata: META(),
    }));
    return { docs, empty: docs.length === 0, size: docs.length, metadata: META() };
  }

  function deliver(sub) {
    if (!sub.active) return;
    setTimeout(() => {
      if (!sub.active) return;
      try { sub.next(snapshotOf(sub.path)); } catch (e) { console.error(e); }
    }, 0);
  }

  function notify(path) {
    for (const s of subs.get(path) || []) deliver(s);
  }

  function docRef(path, id) {
    return {
      id,
      path: path + '/' + id,
      set(data) {
        docsOf(path).set(id, clone(data) ?? {});
        notify(path);
        return Promise.resolve();
      },
      delete() {
        docsOf(path).delete(id);
        notify(path);
        return Promise.resolve();
      },
      get() {
        const m = docsOf(path);
        const has = m.has(id);
        const val = has ? clone(m.get(id)) : undefined;
        return Promise.resolve({
          id,
          exists: has,
          data: () => clone(val),
          metadata: META(),
        });
      },
    };
  }

  const db = {
    collection(path) {
      checkCollPath(path);
      return {
        path,
        doc: id => docRef(path, String(id)),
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
      };
    },
  };

  /* ---------- mcp: fixtures ---------- */
  const agoIso = hours => new Date(Date.now() - hours * 3600e3).toISOString();

  // Local ISO-8601 with offset, e.g. 2026-12-18T09:30:00-05:00, built from local time.
  function localIso(d) {
    const off = -d.getTimezoneOffset();
    const sign = off >= 0 ? '+' : '-';
    const a = Math.abs(off);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
      `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
      `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
  }
  function localDateStr(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  // Day `offset` from today (local), at hh:mm local.
  const at = (offset, hh, mm = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    d.setHours(hh, mm, 0, 0);
    return d;
  };
  const dayPlus = (offset) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d;
  };

  const ADDR = (name, email) => [{ displayName: name, emailAddress: email }];
  const ME = 'sam.rivera@example.com';

  function gmailThreads() {
    const rows = [
      { id: 'mock-thread-1', h: 1, from: ['Maya Chen', 'maya.chen@example.com'], subject: 'Q1 planning notes: can you review by Friday?',
        snippet: 'Pasted the draft agenda below. The budget section still needs your numbers.', labels: ['INBOX', 'UNREAD', 'IMPORTANT', 'CATEGORY_PERSONAL'], count: 2 },
      { id: 'mock-thread-2', h: 5, from: ['Jordan Lee (Northwind Billing)', 'billing@example.com'], subject: 'Invoice 4471 is due on the 22nd',
        snippet: 'This is a reminder that invoice 4471 for $380.00 is due on December 22.', labels: ['INBOX', 'UNREAD', 'IMPORTANT', 'CATEGORY_UPDATES'], count: 1 },
      { id: 'mock-thread-3', h: 9, from: ['Lumen Outdoor', 'promo@example.com'], subject: 'Winter sale: 40% off everything this week',
        snippet: 'Shop the winter sale before it ends Sunday. Free shipping over $50.', labels: ['INBOX', 'UNREAD', 'CATEGORY_PROMOTIONS'], count: 1 },
      { id: 'mock-thread-4', h: 20, from: ['Harbor Air Travel', 'travel@example.com'], subject: 'Your flight confirmation (ref HX7Q2N)',
        snippet: 'Your flight to Denver departs at 7:15 AM on December 19. Seat 14C.', labels: ['INBOX', 'CATEGORY_UPDATES'], count: 1 },
      { id: 'mock-thread-5', h: 30, from: ['Priya Patel', 'priya.patel@example.com'], subject: 'Lunch Thursday?',
        snippet: 'Are you free for lunch Thursday? I found a place near the office.', labels: ['INBOX', 'UNREAD', 'CATEGORY_PERSONAL'], count: 1 },
      { id: 'mock-thread-6', h: 40, from: ['Coastline Weekly', 'news@example.com'], subject: 'This week in small business',
        snippet: 'Five tools that cut your monthly bookkeeping time in half.', labels: ['INBOX', 'CATEGORY_PROMOTIONS'], count: 1 },
    ];
    return rows.map(r => {
      const msg = {
        id: r.id + '-m1',
        threadId: r.id,
        subject: r.subject,
        snippet: r.snippet,
        sender: `${r.from[0]} <${r.from[1]}>`,
        date: agoIso(r.h),
        labelIds: r.labels,
        addressDisplayNames: ADDR(r.from[0], r.from[1]),
        toRecipients: [ME],
      };
      return {
        id: r.id,
        messageCount: r.count,
        viewUrl: `https://mail.google.com/mail/u/0/#inbox/${r.id}`,
        messages: [msg],
      };
    });
  }

  function gmailThread(threadId) {
    return {
      id: threadId,
      viewUrl: `https://mail.google.com/mail/u/0/#inbox/${threadId}`,
      messages: [
        {
          id: threadId + '-m1',
          subject: 'Q1 planning notes: can you review by Friday?',
          sender: 'Maya Chen <maya.chen@example.com>',
          date: agoIso(1),
          plaintextBody: 'Hi Sam,\n\nPasted the draft agenda for Q1 planning below. The budget section still needs your numbers,\nespecially the side-project income line.\n\nCould you review by Friday? Happy to walk through it on a call.\n\nThanks,\nMaya',
          snippet: 'Pasted the draft agenda below.',
          toRecipients: [ME],
          addressDisplayNames: ADDR('Maya Chen', 'maya.chen@example.com'),
          viewUrl: `https://mail.google.com/mail/u/0/#inbox/${threadId}`,
        },
        {
          id: threadId + '-m2',
          subject: 'Re: Q1 planning notes: can you review by Friday?',
          sender: 'Sam Rivera <sam.rivera@example.com>',
          date: agoIso(0.5),
          plaintextBody: 'Thanks Maya, I will look tonight.\n\nSam',
          snippet: 'Thanks Maya, I will look tonight.',
          toRecipients: ['maya.chen@example.com'],
          addressDisplayNames: ADDR('Sam Rivera', ME),
          viewUrl: `https://mail.google.com/mail/u/0/#inbox/${threadId}`,
        },
      ],
    };
  }

  function calendarEvents() {
    const d = (o, hh, mm) => at(o, hh, mm);
    const ev = (id, summary, start, end, location, description) => ({
      id,
      summary,
      location: location || '',
      description: description || '',
      htmlLink: `https://calendar.google.com/calendar/event?eid=${id}`,
      start,
      end,
      status: 'confirmed',
      eventType: 'default',
    });
    const dt = x => ({ dateTime: localIso(x) });
    const allDayStart = dayPlus(2);
    const allDayEnd = dayPlus(3);
    return [
      ev('mock-evt-1', 'Team standup', dt(d(0, 9, 30)), dt(d(0, 10, 0)), 'Video call', 'Daily sync with the small team.'),
      ev('mock-evt-2', 'Design review with Priya', dt(d(1, 14, 0)), dt(d(1, 15, 0)), 'Room 4B', 'Walk through the onboarding screens.'),
      ev('mock-evt-3', 'Offsite (all day)', { date: localDateStr(allDayStart) }, { date: localDateStr(allDayEnd) }, '', 'All-day planning day.'),
      ev('mock-evt-4', 'Dinner with Jordan', dt(d(3, 19, 0)), dt(d(3, 20, 30)), 'Bistro 22, 14 Elm St', 'Reservation under Rivera.'),
      ev('mock-evt-5', 'Call with Sam Ortiz re: invoice', dt(d(5, 11, 0)), dt(d(5, 11, 30)), '', 'Confirm payment schedule.'),
    ];
  }

  const CALLABLE = {
    'Gmail': new Set(['search_threads', 'get_thread', 'create_draft']),
    'Google Calendar': new Set(['list_events', 'create_event']),
  };

  let eventSeq = 100;

  function handle(server, tool, input) {
    input = input || {};
    if (server === 'Gmail' && tool === 'search_threads') return { threads: gmailThreads(), resultCountEstimate: 6 };
    if (server === 'Gmail' && tool === 'get_thread') return gmailThread(input.threadId || 'mock-thread-1');
    if (server === 'Gmail' && tool === 'create_draft') {
      return { id: 'd1', threadId: input.threadId || 'mock-thread-1', viewUrl: 'https://mail.google.com/mail/#drafts' };
    }
    if (server === 'Google Calendar' && tool === 'list_events') {
      return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, events: calendarEvents() };
    }
    if (server === 'Google Calendar' && tool === 'create_event') {
      eventSeq += 1;
      const id = 'mock-evt-' + eventSeq;
      const allDay = !!input.allDay;
      const start = allDay ? { date: String(input.startTime).slice(0, 10) } : { dateTime: input.startTime };
      const end = allDay ? { date: String(input.endTime).slice(0, 10) } : { dateTime: input.endTime };
      return {
        id,
        summary: input.summary,
        location: input.location || '',
        description: input.description || '',
        htmlLink: `https://calendar.google.com/calendar/event?eid=${id}`,
        start,
        end,
        status: 'confirmed',
        eventType: 'default',
      };
    }
    return undefined;
  }

  const mcp = {
    callTool(server, tool, input) {
      window.__mockCalls.push({ server, tool, input: clone(input) });
      if (window.__mockFail) {
        return Promise.reject({ code: window.__mockFail, message: 'mock failure', server });
      }
      const allowed = CALLABLE[server];
      if (!allowed || !allowed.has(tool)) {
        return Promise.reject({ code: 'not_in_manifest', message: 'not allowed' });
      }
      const payload = handle(server, tool, input);
      return Promise.resolve({
        content: [{ type: 'text', text: JSON.stringify(payload) }],
        payload,
      });
    },
    listTools() {
      return Promise.resolve({
        servers: [
          { server: 'Gmail', authStatus: 'connected', tools: [] },
          { server: 'Google Calendar', authStatus: 'connected', tools: [] },
        ],
      });
    },
  };

  /* ---------- sample: Claude ---------- */
  async function sample(input, opts) {
    if (opts && typeof opts.onText === 'function') opts.onText({ text: 'Mock answer', delta: '' });
    return { text: 'Mock answer from Claude.' };
  }
  sample.json = async input => {
    const text = typeof input === 'string' ? input : JSON.stringify(input);
    if (/\bplan\b/i.test(text)) {
      return {
        summary: 'Mock plan',
        blocks: [{ time: '09:00', title: 'Mock block', why: 'mock' }],
        top3: ['a', 'b', 'c'],
      };
    }
    return {};
  };
  sample.limits = async () => ({ images: false, webSearch: false });

  /* ---------- window.claude ---------- */
  const user = {
    id: async () => 'test-user',
    isOwner: async () => true,
  };

  const registry = {
    user: () => user,
    db: () => db,
    mcp: () => mcp,
    sample: () => sample,
  };

  window.claude = {
    use(name) {
      const make = registry[name];
      return Promise.resolve(make ? make() : null);
    },
  };
})();
