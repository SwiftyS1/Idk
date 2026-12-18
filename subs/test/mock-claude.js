/* Test-only fake of window.claude (the claude.ai artifact runtime) for the subscription tracker.
   Classic script. Load it before the app's scripts (smoke.js / flows.js inject it with addInitScript).
   Mimics window.claude.use(name) -> Promise of namespace | null. Namespaces: user, db, mcp (Gmail, Google Calendar), sample.
   All mail, people and amounts are invented; shapes follow the real API and team/gmail-study.md. Never real data.
   Hooks: __mockCalls [{server, tool, input, t}], __mockPrompts, __mockDb, __mockFail (code for every connector call),
   __mockFailPlan [{server?, tool, code, after, times}], __mockAiFail (code), __mockJsonNext / __mockTextNext (one-shot
   Claude output), __mockDbFail (code for every db write), __mockNoCaps (every capability resolves null), __mockThreads (ids). */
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

  /* ---------- mcp: fixtures (all invented; shapes follow team/gmail-study.md and the real API) ---------- */
  const DAY = 86400e3;
  const isoDaysAgo = (d, hh = 14) => { const x = new Date(Date.now() - d * DAY); x.setHours(hh, 12, 36, 0); return x.toISOString(); };
  const localDateStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOnly = offset => { const d = new Date(); d.setDate(d.getDate() + offset); return localDateStr(d); };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const at = offset => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + offset); return d; };
  const short = o => { const d = at(o); return `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };          // "Jan 12, 2027"
  const long = o => { const d = at(o); return `${MONTH[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };          // "January 12, 2027"
  const wlong = o => `${WEEKDAY[at(o).getDay()]}, ${long(o)}`;                                                          // "Monday, January 12, 2027"
  const monthOnly = o => MONTH[at(o).getMonth()];
  const range = (a, b) => { const x = at(a), y = at(b); return `${MON[x.getMonth()]} ${x.getDate()}\u2013${MON[y.getMonth()]} ${y.getDate()}, ${y.getFullYear()}`; };

  // Invisible preheader padding exactly as real snippets carry it (U+034F, U+FEFF, U+200C, U+00A0 runs).
  const PADDING = Array.from({ length: 24 }, () => String.fromCharCode(0x34f, 0x20, 0xfeff, 0x20, 0x200c, 0xa0)).join('');
  const ZW = String.fromCharCode(0x200b);
  const CARD_AD = 'Get 3% Daily Cash back with Example Card. Apply and use in minutes. Terms apply.';
  // fake person used ONLY inside bodies, so redaction can be tested
  const FAKE_PERSON = { name: 'Jordan Example', email: 'jordan.example@example.com', street: '123 Example Street Apt 4', city: 'Springfield, IL 62704', phone: '(555) 010-4477' };

  const APPLE = { name: 'Apple', email: 'no_reply@email.apple.com' };
  const PLAY = { name: 'Google Play', email: 'googleplay-noreply@google.com' };
  const U = ['INBOX', 'CATEGORY_UPDATES'], UU = ['INBOX', 'UNREAD', 'CATEGORY_UPDATES'], PR = ['INBOX', 'CATEGORY_PROMOTIONS'];

  const appStoreReceipt = (order, days) => {
    const table = [
      '| | Apple |',
      '| | Receipt |',
      `| APPLE ACCOUNT ${FAKE_PERSON.email} | | BILLED TO Visa \u2022\u2022\u2022\u2022 4242 ${FAKE_PERSON.name} ${FAKE_PERSON.street} ${FAKE_PERSON.city} USA |`,
      `| DATE ${short(-days)} | ORDER ID ${order} | DOCUMENT NO. 1${order.slice(-9)} |`,
      '| | App Store |',
      `| | iCloud+ iCloud+ with 200 GB (Monthly) Renews ${short(-days + 30)} iPhone [Report a Problem](https://reportaproblem.apple.com/?s=6&p=${order}) | |`,
      '| $2.99 |',
      `| | Apple Music Individual (Monthly) Renews ${short(-days + 30)} iPhone [Report a Problem](https://reportaproblem.apple.com/?s=6&p=${order}) | |`,
      '| $10.99 |',
      '| | Gem Quest 500 Gems In-App Purchase iPhone [Report a Problem](https://reportaproblem.apple.com/?s=6) | |',
      '| $4.99 |',
      '| Subtotal | $18.97 |',
      '| Tax | $1.52 |',
      '| TOTAL | $20.49 |',
      '| | Manage subscriptions: https://apps.apple.com/account/subscriptions |',
      `| | ${CARD_AD} | Privacy Policy | Terms of Sale |`,
    ].join('\n');
    return table + '\n\n' + table + '\n'; // the whole receipt appears twice (HTML part + alt part flattened)
  };

  // [id, from, subject, snippet (undefined = field missing), labels, daysAgo, body]
  const T = [
    // Vendor-direct
    ['mock-sub-netflix-1', { name: 'Netflix', email: 'info@account.netflix.com' }, 'Your Netflix receipt',
      `Your monthly membership was charged $17.99 on ${short(-6)}. Next billing date: ${short(24)}.`, U, 6,
      `Hi there,\n\nThanks for being a member. Standard plan (monthly): $17.99\nBilled on ${short(-6)}. Your next billing date is ${short(24)}.\n\nManage your membership: https://www.netflix.com/account\nCancel any time: https://www.netflix.com/cancelplan\n\nQuestions? Visit https://help.netflix.com\n`],
    ['mock-sub-spotify-1', { name: 'Spotify', email: 'no-reply@spotify.com' }, 'Your Spotify Premium receipt',
      `Premium Individual $11.99 &#8211; paid ${short(-15)}. Thanks for listening! ${PADDING}`, U, 15,
      `Spotify\n\nPremium Individual\nDate: ${short(-15)}\nTotal: $11.99 (monthly)\nPayment method: MasterCard ending in 5555\n\nManage your plan: https://www.spotify.com/account/subscription/\n\nSpotify USA Inc., 4 World Trade Center, 150 Greenwich Street, New York, NY 10007`],
    ['mock-sub-spotify-2', { name: 'Spotify', email: 'no-reply@spotify.com' }, 'An update to your Premium price',
      `We&#39;re changing the price of Premium Individual from $11.99/month to $12.99/month. Your new price starts with your billing date in ${monthOnly(16)}.`, UU, 3,
      `Hi,\n\nWe're writing to let you know the price of your Premium Individual plan will change from $11.99/month to $12.99/month. The new price starts on your billing date in ${monthOnly(16)}.\n\nIf you'd like to cancel, you can do so at any time: https://www.spotify.com/account/subscription/change/\n`],
    ['mock-sub-adobe-1', { name: 'Adobe', email: 'mail@mail.adobe.com' }, 'Your Adobe plan renews soon',
      `Your Photography plan (annual, paid yearly) renews on ${long(21)} for US$239.88.`, U, 2,
      `Your Creative Cloud Photography plan (20GB) is set to automatically renew on ${wlong(21)}.\nAmount: US$239.88 per year.\n\nManage plan: https://account.adobe.com/plans\nJavaScript link probe: javascript:alert(1)\n`],
    ['mock-sub-trial-1', { name: 'Headspace', email: 'hello@headspace.com' }, 'Your trial ends in 3 days',
      `Your free trial ends on ${wlong(3)}. After that you&#39;ll be charged $69.99/year unless you cancel.`, PR, 4,
      `Your 14-day free trial ends on ${wlong(3)}.\n\nAfter your trial, Headspace Annual is $69.99/year. Cancel any time before then and you won't be charged.\n\nManage subscription: https://www.headspace.com/subscriptions\n`],
    ['mock-sub-trial-2', { name: 'Duolingo', email: 'hello@duolingo.com' }, 'Your Super free trial has started',
      `Total: Free. Your 7-day free trial of Super ends on ${short(5)}; then $12.99/month.`, U, 2,
      `Welcome to Super!\nTotal: Free\nYour free trial ends ${short(5)}. Then Super Monthly is $12.99/month.\n`],
    ['mock-sub-hulu-1', { name: 'Hulu', email: 'hulu@hulumail.com' }, 'Your Hulu subscription has been canceled',
      `We&#39;re sorry to see you go. Your subscription was successfully cancelled. You can keep watching until ${short(17)}.`, U, 9,
      `Your Hulu (With Ads) subscription has been successfully cancelled. You can keep watching until ${short(17)}.\nChanged your mind? https://secure.hulu.com/account\n`],
    // Not subscriptions
    ['mock-not-news-1', { name: 'The Morning Ledger', email: 'newsletter@morningledger.example.com' }, 'This week: 5 ways to cut subscription costs',
      `Reader tip &amp; tricks: audit your subscriptions <img src=x onerror=alert(1)> ${ZW}${ZW} Free newsletter, no subscription needed.`, U, 1,
      'Five ways to cut subscription costs. This newsletter is free. Unsubscribe: https://morningledger.example.com/unsub\n'],
    ['mock-not-amazon-1', { name: 'Amazon.com', email: 'auto-confirm@amazon.com' }, 'Your Amazon.com order #112-3344556-7788990',
      `Order total: $34.18. Arriving ${WEEKDAY[at(2).getDay()]}. Thanks for shopping with us.`, U, 1,
      `Order #112-3344556-7788990\nUSB-C cable 2-pack $12.99\nDesk lamp $19.99\nOrder total: $34.18\nShip to: ${FAKE_PERSON.name}, ${FAKE_PERSON.street}, ${FAKE_PERSON.city}\n`],
    ['mock-not-club-1', { name: 'Warehouse Club', email: 'receipts@warehouseclub.example.com' }, 'Your purchase receipt', undefined, U, 12,
      'Warehouse purchase receipt. Paper towels $19.99. Member since 2019.\n'],
    ['mock-not-bnpl-1', { name: 'Klarna', email: 'noreply@klarna.com' }, 'Your next payment is coming up',
      `Payment 2 of 4 for your order at Lumen Outdoor: $37.50 will be charged on ${short(14)}.`, U, 5,
      `Your next payment of $37.50 will be charged on ${short(14)}. This is payment 2 of 4. 1st payment received on ${short(-14)}.\n`],
    // (a) App Store receipt bundling subscriptions and a one-off purchase, plus PII to redact
    ['mock-apple-receipt-1', APPLE, 'Your receipt from Apple.',
      `Order ID: MX7Q2K9P4L ${CARD_AD}`, U, 8, appStoreReceipt('MX7Q2K9P4L', 8)],
    ['mock-apple-confirm-1', APPLE, 'Subscription Confirmation',
      `App StoryNest Subscription StoryNest Premium (1 month) Content Provider StoryNest Labs ${CARD_AD}`, U, 40,
      `| | Subscription Confirmed |\n| | App StoryNest |\n| | Subscription StoryNest Premium (1 month) |\n| | Trial $1.99 every month for 3 months, then $7.99/month |\n| | Renews ${short(-10)} |\n| | Manage: https://apps.apple.com/account/subscriptions |\n`],
    // (b) Google Play: SOP order ids that increment per renewal (weekly plan), then a price-change notice
    ['mock-play-1', PLAY, `Your Google Play Order Receipt from ${short(-20)}`,
      'Thank you. You&#39;ve made a purchase from Google Play.', U, 20,
      `Order number: SOP.3312-4455-6677-88990..4\nOrder date: ${short(-20)}\nItem: Pro Weekly (FitLoop: Workout Coach) (by FitLoop Labs)\nPrice: $4.99/week\nPayment method: Visa-4242\n`],
    ['mock-play-2', PLAY, `Your Google Play Order Receipt from ${short(-13)}`,
      'Thank you. You&#39;ve made a purchase from Google Play.', U, 13,
      `Order number: SOP.3312-4455-6677-88990..5\nOrder date: ${short(-13)}\nItem: Pro Weekly (FitLoop: Workout Coach) (by FitLoop Labs)\nPrice: $4.99/week\nPayment method: Visa-4242\n`],
    ['mock-play-3', PLAY, `Your Google Play Order Receipt from ${short(-6)}`,
      'Thank you. You&#39;ve made a purchase from Google Play.', U, 6,
      `Order number: SOP.3312-4455-6677-88990..6\nOrder date: ${short(-6)}\nItem: Pro Weekly (FitLoop: Workout Coach) (by FitLoop Labs)\nPrice: $4.99/week\nPayment method: Visa-4242\nManage: https://play.google.com/store/account/subscriptions\n`],
    ['mock-play-price-1', PLAY, 'Price change for your FitLoop subscription',
      `The price of Pro Weekly is increasing from $4.99/week to $5.99/week starting ${short(15)}.`, UU, 1,
      `FitLoop Labs is changing the price of Pro Weekly from $4.99/week to $5.99/week. The new price starts ${short(15)}.\nManage: https://play.google.com/store/account/subscriptions\n`],
    // (f) intro price "$A for N months, then $B"
    ['mock-play-intro-1', PLAY, 'Your subscription to Brainwave Premium',
      `You&#39;ll be charged $1.99/month for 3 months, then $9.99/month starting ${short(70)}.`, U, 21,
      `Subscription: Brainwave Premium (by Brainwave Apps)\nYou'll be charged $1.99/month for 3 months, then $9.99/month starting ${short(70)}.\nOrder number: SOP.7788-1122-3344-55667..0\n`],
    // (c) Stripe receipts: +acct_ sender, amount only in the body (snippet = subject + padding)
    ['mock-stripe-1', { name: 'Inkwell Notes', email: 'invoice+statements+acct_1FakeInkwell42@stripe.com' }, 'Your receipt from Inkwell Notes #2041-7781',
      `Your receipt from Inkwell Notes #2041-7781 ${PADDING}`, U, 10,
      `Inkwell Notes\nReceipt #2041-7781\nInkwell Pro (monthly)  ${range(-10, 20)}\nAmount paid $8.00\nDate paid ${short(-10)}\nQuestions? Contact support@inkwellnotes.example.com or call +1 415-555-0134.\n`],
    ['mock-stripe-2', { name: 'Inkwell Notes', email: 'upcoming-invoice+acct_1FakeInkwell42@stripe.com' }, 'Your Inkwell Notes subscription will renew soon',
      `Your subscription to Inkwell Pro (monthly) will automatically renew on ${long(20)}.`, U, 0.5,
      `Your subscription to Inkwell Pro (monthly) will automatically renew on ${long(20)}. Amount due: $8.00\n`],
    // (d) payment declined (not a cancellation) and an ended notice
    ['mock-stripe-fail-1', { name: 'BrightBox Storage', email: 'failed-payments+acct_1FakeBright77@stripe.com' }, 'Payment declined for your BrightBox subscription',
      'We couldn&#39;t process your payment of $5.00. Update your payment method to keep your storage.', UU, 2,
      'Your payment of $5.00 for BrightBox 100 GB (monthly) was declined. Update your payment method: https://billing.brightbox.example.com/update\n'],
    ['mock-stripe-fail-2', { name: 'BrightBox Storage', email: 'failed-payments+acct_1FakeBright77@stripe.com' }, 'Payment declined for your BrightBox subscription',
      'We couldn&#39;t process your payment of $5.00. Update your payment method to keep your storage.', U, 4,
      'Your payment of $5.00 for BrightBox 100 GB (monthly) was declined.\n'],
    ['mock-peak-ended-1', { name: 'Peakform Gym', email: 'members@peakform.example.com' }, 'Your Peakform membership has ended',
      'Your membership has ended. We hope to see you again. Rejoin any time.', U, 7,
      'Your Peakform monthly membership ($39.00/month) has ended as of ' + short(-7) + '.\n'],
  ];

  function message(row) {
    const [id, from, subject, snippet, labels, days, body] = row;
    const m = {
      id: id + '-msg-1', threadId: id, subject, sender: from.email, date: isoDaysAgo(days), labelIds: labels,
      addressDisplayNames: [{ displayName: from.name, emailAddress: from.email }], toRecipients: [ME],
    };
    if (snippet !== undefined) m.snippet = snippet;   // (g) a missing snippet field, as real Gmail sometimes returns
    return { m, body };
  }
  const viewUrl = id => `https://mail.google.com/mail/u/0/#inbox/${id}`;
  const summaryThread = row => ({ id: row[0], messageCount: 1, viewUrl: viewUrl(row[0]), messages: [message(row).m] });
  const fullThread = row => { const { m, body } = message(row); return { id: row[0], viewUrl: viewUrl(row[0]), messages: [{ ...m, plaintextBody: body, viewUrl: viewUrl(row[0]) }] }; };

  // Rough Gmail query matching: from:, subject:, category:, -category:, -word, "phrases", (a OR b) groups. newer_than etc are ignored.
  function parseQuery(q) {
    const out = { from: [], subject: [], cat: [], notCat: [], words: [], not: [], sent: false };
    let s = String(q || '').toLowerCase();
    const grab = (key, list) => {
      s = s.replace(new RegExp('(-?)' + key + ':(\\([^)]*\\)|"[^"]*"|\\S+)', 'g'), (_, neg, v) => {
        const terms = v.replace(/^\(|\)$/g, '').split(/\s+or\s+|\s+/).map(t => t.replace(/"/g, '').trim()).filter(t => t && t !== 'or');
        if (key === 'category') (neg ? out.notCat : out.cat).push(...terms);
        else list.push(...terms.map(t => t.replace(/"/g, '')));
        return ' ';
      });
    };
    // multi-word quoted terms inside groups are kept whole
    s = s.replace(/(from|subject):\(([^)]*)\)/g, (m, k, inner) => k + ':(' + inner.replace(/"([^"]*)"/g, (x, p) => '"' + p.replace(/\s+/g, '\u0001') + '"') + ')');
    grab('from', out.from); grab('subject', out.subject); grab('category', null);
    out.from = out.from.map(t => t.replace(/\u0001/g, ' ')); out.subject = out.subject.map(t => t.replace(/\u0001/g, ' '));
    if (/\bin:sent\b/.test(s)) out.sent = true;
    s = s.replace(/\b(in|newer_than|older_than|after|before|is|label|has):\S+/g, ' ');
    // free text: space = AND, OR joins alternatives, (a OR b) is one unit; out.words = [[alternatives], ...]
    const units = [];
    let joinNext = false;
    s.replace(/(-?)\(([^)]*)\)|(-?)"([^"]+)"|(-?)([^\s()"]+)/g, (m, ng, group, n1, phrase, n2, word) => {
      if (word === 'or') { joinNext = true; return m; }
      if (word === 'and') return m;
      let alts;
      if (group != null) alts = (group.match(/"[^"]+"|[^\s"]+/g) || []).map(t => t.replace(/"/g, '')).filter(t => t !== 'or' && t !== 'and');
      else alts = [phrase || word];
      if (ng || n1 || n2) { out.not.push(...alts); joinNext = false; return m; }
      if (joinNext && units.length) units[units.length - 1].push(...alts); else units.push(alts);
      joinNext = false;
      return m;
    });
    out.words = units.filter(u => u.length);
    return out;
  }
  function matches(row, q) {
    const [, from, subject, snippet, labels, , body] = row;
    const sender = from.email.toLowerCase(), subj = subject.toLowerCase(), all = (subj + ' ' + (snippet || '') + ' ' + body + ' ' + from.name).toLowerCase();
    if (q.from.length && !q.from.some(t => sender.includes(t))) return false;
    if (q.subject.length && !q.subject.some(t => subj.includes(t))) return false;
    if (q.cat.length && !q.cat.some(c => labels.includes('CATEGORY_' + c.toUpperCase()))) return false;
    if (q.notCat.some(c => labels.includes('CATEGORY_' + c.toUpperCase()))) return false;
    if (q.not.some(t => all.includes(t))) return false;
    if (!q.words.every(alts => alts.some(t => all.includes(t)))) return false;
    return true;
  }

  const CALENDAR_TIMEZONE = 'America/New_York';
  function localDateTime(d) {
    const off = -d.getTimezoneOffset(), sign = off >= 0 ? '+' : '-', a = Math.abs(off);
    return `${localDateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
  }
  function calendarEvents() {
    const dt = (o, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() + o); d.setHours(h, m, 0, 0); return { dateTime: localDateTime(d), timeZone: CALENDAR_TIMEZONE }; };
    const ev = (id, summary, start, end, extra) => ({ id, summary, location: '', description: '', htmlLink: `https://calendar.google.com/calendar/event?eid=${id}`, start, end, status: 'confirmed', eventType: 'default', ...(extra || {}) });
    return [
      ev('mock-evt-1', 'Team standup', dt(0, 9, 30), dt(0, 10)),
      ev('mock-evt-2', 'Renew car insurance', { date: dateOnly(4) }, { date: dateOnly(5) }),
      ev('mock-evt-3', 'Dentist <b>bold</b> check-up', dt(2, 15), dt(2, 16), { htmlLink: 'javascript:alert(1)' }),
    ];
  }

  const TOOLS = {
    'Gmail': {
      search_threads(input) {
        const q = parseQuery(input && input.query);
        if (q.sent) return {};
        const hits = T.filter(r => matches(r, q)).sort((a, b) => a[5] - b[5]);
        if (!hits.length) return {};    // real Gmail: no results is {}
        const size = Math.max(1, Math.min(50, +(input && input.pageSize) || 20));
        const start = Math.max(0, parseInt((input && input.pageToken) || '0', 10) || 0);
        const page = hits.slice(start, start + size);
        const view = String((input && input.view) || '');
        const out = { threads: page.map(r => view === 'THREAD_VIEW_MINIMAL' ? { id: r[0], messageCount: 1 } : summaryThread(r)) };
        if (start + size < hits.length) out.nextPageToken = String(start + size);   // opaque numeric string
        // (h) the estimate is unreliable: a capped 201 on page 1, a different number on later pages
        out.resultCountEstimate = String(start === 0 ? (hits.length > size ? 201 : hits.length) : hits.length - start + 63);
        return out;
      },
      get_thread(input) {
        const row = T.find(r => r[0] === String((input && input.threadId) || ''));
        if (!row) return Promise.reject({ code: 'tool_error', message: 'Requested entity was not found.', server: 'Gmail' });
        return fullThread(row);
      },
      create_draft(input) {
        return { id: 'draft-1', threadId: 'draft-thread-1', viewUrl: 'https://mail.google.com/mail/#drafts' };
      },
    },
    'Google Calendar': {
      list_events(input) {
        const t0 = input && input.startTime ? new Date(input.startTime) : null;
        const t1 = input && input.endTime ? new Date(input.endTime) : null;
        const atOf = x => x.dateTime ? new Date(x.dateTime) : (() => { const [y, m, d] = x.date.split('-').map(Number); return new Date(y, m - 1, d); })();
        const events = calendarEvents().filter(e => (!t1 || isNaN(t1) || atOf(e.start) < t1) && (!t0 || isNaN(t0) || atOf(e.end) > t0));
        if (!events.length) return {};
        return { timeZone: CALENDAR_TIMEZONE, events };
      },
      create_event(input) {
        const i = input || {}, allDay = !!i.allDay;
        return {
          id: 'new-evt-1', summary: i.summary, description: i.description || '',
          start: allDay ? { date: String(i.startTime).slice(0, 10) } : { dateTime: i.startTime, timeZone: CALENDAR_TIMEZONE },
          end: allDay ? { date: String(i.endTime).slice(0, 10) } : { dateTime: i.endTime, timeZone: CALENDAR_TIMEZONE },
          htmlLink: 'https://calendar.google.com/calendar/event?eid=new-evt-1', status: 'confirmed',
        };
      },
    },
  };

  const mcp = {
    callTool(server, tool, input, opts) {
      window.__mockCalls.push({ server, tool, input: clone(input), t: performance.now() });
      const signal = opts && opts.signal;
      const fail = window.__mockFail;
      if (typeof fail === 'string' && fail) return Promise.reject({ code: fail, message: 'mock failure', server });
      // window.__mockFailPlan = [{server?, tool, code, after = 0, times = Infinity}]: fail matching calls after `after` successes
      for (const p of (Array.isArray(window.__mockFailPlan) ? window.__mockFailPlan : [])) {
        if (!p || p.tool !== tool || (p.server && p.server !== server)) continue;
        p.seen = (p.seen || 0) + 1;
        if (p.seen > (p.after || 0) && (p.failed || 0) < (p.times === undefined ? Infinity : p.times)) {
          p.failed = (p.failed || 0) + 1;
          return Promise.reject({ code: p.code || 'tool_error', message: p.message || 'mock planned failure', server });
        }
      }
      const fn = TOOLS[server] && Object.prototype.hasOwnProperty.call(TOOLS[server], tool) ? TOOLS[server][tool] : null;
      if (!fn) return Promise.reject({ code: 'not_in_manifest', message: `${server}/${tool} is not in the manifest`, server });
      return new Promise((resolve, reject) => {
        if (signal && signal.aborted) return reject({ code: 'cancelled', message: 'cancelled', server });
        const timer = setTimeout(() => {
          Promise.resolve().then(() => fn(input || {})).then(payload => {
            resolve({ content: [{ type: 'text', text: JSON.stringify(payload) }], payload });
          }, reject);
        }, 30);
        if (signal && typeof signal.addEventListener === 'function') {
          signal.addEventListener('abort', () => { clearTimeout(timer); reject({ code: 'cancelled', message: 'cancelled', server }); }, { once: true });
        }
      });
    },
    listTools() {
      return Promise.resolve({ servers: [
        { server: 'Gmail', tools: ['search_threads', 'get_thread', 'create_draft'] },
        { server: 'Google Calendar', tools: ['list_events', 'create_event'] },
      ] });
    },
    watchTool() { return () => {}; },
    invalidate: async () => {},
  };
  window.__mockThreads = T.map(r => r[0]);   // every fake thread id, for tests

  /* ---------- sample: Claude ---------- */
  const SAMPLE_TEXT = 'Mock answer from Claude.\n- point one\n- point two';
  const promptText = input => typeof input === 'string' ? input : JSON.stringify(input);
  const aiFail = () => { const code = window.__mockAiFail; return typeof code === 'string' && code ? Promise.reject({ code, message: 'mock' }) : null; };
  function afterDelay(opts, value) {
    return new Promise((resolve, reject) => {
      const signal = opts && opts.signal;
      if (signal && signal.aborted) return reject({ code: 'cancelled', message: 'cancelled' });
      const timer = setTimeout(() => resolve(value), 50);
      if (signal && typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', () => { clearTimeout(timer); reject({ code: 'cancelled', message: 'cancelled' }); }, { once: true });
      }
    });
  }
  function sample(input, opts) {
    window.__mockPrompts.push(clone(input));
    const failed = aiFail(); if (failed) return failed;
    const next = window.__mockTextNext;   // one-shot override of the answer text
    if (typeof next === 'string') window.__mockTextNext = undefined;
    const text = typeof next === 'string' ? next : SAMPLE_TEXT;
    if (opts && typeof opts.onText === 'function') opts.onText(typeof next === 'string' ? { text, delta: text } : { text: 'Mock', delta: 'Mock' });
    return afterDelay(opts, { text, truncated: false });
  }
  // Default extraction for prompts that ask for "subscriptions": amounts in major units (dollars), dates local YYYY-MM-DD.
  // One item is deliberately invalid (negative amount, unknown cycle, bad date) to exercise validation.
  const EXTRACTION = () => ({
    subscriptions: [
      { threadId: 'mock-sub-netflix-1', name: 'Netflix', vendor: 'netflix.com', amount: 17.99, currency: 'USD', cycle: 'monthly', nextDate: dateOnly(24), category: 'Streaming', status: 'active', trialEnd: '', confidence: 'high' },
      { threadId: 'mock-sub-spotify-1', name: 'Spotify Premium', vendor: 'spotify.com', amount: 11.99, currency: 'USD', cycle: 'monthly', nextDate: dateOnly(16), category: 'Music', status: 'active', trialEnd: '', confidence: 'high', priceChange: { amount: 12.99, date: dateOnly(16) } },
      { threadId: 'mock-sub-adobe-1', name: 'Adobe Photography plan', vendor: 'adobe.com', amount: 239.88, currency: 'USD', cycle: 'yearly', nextDate: dateOnly(21), category: 'Software', status: 'active', trialEnd: '', confidence: 'high' },
      { threadId: 'mock-sub-trial-1', name: 'Headspace', vendor: 'headspace.com', amount: 69.99, currency: 'USD', cycle: 'yearly', nextDate: dateOnly(3), category: 'Fitness', status: 'trial', trialEnd: dateOnly(3), confidence: 'high' },
      { threadId: 'mock-apple-receipt-1', name: 'iCloud+ 200 GB', vendor: 'iCloud', amount: 2.99, currency: 'USD', cycle: 'monthly', nextDate: dateOnly(22), category: 'Cloud storage', status: 'active', trialEnd: '', confidence: 'medium' },
      { threadId: 'mock-apple-receipt-1', name: 'Apple Music', vendor: 'Apple Music', amount: 10.99, currency: 'USD', cycle: 'monthly', nextDate: dateOnly(22), category: 'Music', status: 'active', trialEnd: '', confidence: 'medium' },
      { threadId: 'mock-play-3', name: 'FitLoop Pro Weekly', vendor: 'FitLoop', amount: 4.99, currency: 'USD', cycle: 'weekly', nextDate: dateOnly(1), category: 'Fitness', status: 'active', trialEnd: '', confidence: 'high' },
      { threadId: 'mock-sub-hulu-1', name: 'Hulu', vendor: 'hulu.com', amount: 9.99, currency: 'USD', cycle: 'monthly', nextDate: dateOnly(17), category: 'Streaming', status: 'cancelled', trialEnd: '', confidence: 'medium' },
      { threadId: 'mock-not-news-1', name: 'Bad item <img src=x onerror=alert(1)>', vendor: '', amount: -5, currency: 'usd!', cycle: 'daily', nextDate: 'soon', category: 'Nonsense', status: 'maybe', trialEnd: 'x', confidence: 'low' },
    ],
  });
  sample.json = function (input, opts) {
    window.__mockPrompts.push(clone(input));
    const failed = aiFail(); if (failed) return failed;
    if (window.__mockJsonNext !== undefined) {   // one-shot override of the parsed JSON value (any shape)
      const v = window.__mockJsonNext; window.__mockJsonNext = undefined;
      return afterDelay(opts, clone(v));
    }
    const text = promptText(input);
    return afterDelay(opts, text.includes('"subscriptions"') ? EXTRACTION() : {});
  };
  sample.limits = async () => ({ images: false, webSearch: false });

  /* ---------- window.claude ---------- */
  const user = { id: async () => 'test-user', isOwner: async () => true, canEdit: async () => true, can: async () => true };
  const namespaces = { user: () => user, db: () => db, mcp: () => mcp, sample: () => sample };
  window.claude = {
    use(name) {
      if (window.__mockNoCaps) return new Promise(resolve => setTimeout(() => resolve(null), 100));
      const make = Object.prototype.hasOwnProperty.call(namespaces, name) ? namespaces[name] : null;
      return Promise.resolve(make ? make() : null);
    },
  };
})();
