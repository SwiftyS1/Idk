/* fx.js - motion effects: confetti, burst, shake, pop, countUp, stagger, press ripple. Honors prefers-reduced-motion. */
(function () {
  'use strict';
  var PA = window.PA || (window.PA = {});
  var doc = document;

  function reduced() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }

  function ensureStyle() {
    try {
      if (doc.getElementById('fx-style')) return;
      var s = doc.createElement('style');
      s.id = 'fx-style';
      s.textContent =
        '.fx-ripple-host{overflow:hidden}' +
        '.fx-rel{position:relative}' +
        '.fx-ripple{position:absolute;border-radius:50%;background:currentColor;opacity:.22;pointer-events:none;transform:scale(0);animation:fx-ripple .55s cubic-bezier(.2,.8,.2,1) forwards}' +
        '@keyframes fx-ripple{to{transform:scale(1);opacity:0}}' +
        '.fx-dot{position:fixed;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;pointer-events:none;z-index:2147483000;opacity:0;animation:fx-burst .6s cubic-bezier(.2,.8,.2,1) forwards}' +
        '@keyframes fx-burst{0%{opacity:1;transform:translate(0,0) scale(1)}100%{opacity:0;transform:translate(var(--fx-dx),var(--fx-dy)) scale(.4)}}' +
        '.fx-shake{animation:fx-shake .3s cubic-bezier(.36,.07,.19,.97) both}' +
        '@keyframes fx-shake{0%,100%{transform:translateX(0)}15%{transform:translateX(-6px)}30%{transform:translateX(5px)}45%{transform:translateX(-4px)}60%{transform:translateX(3px)}80%{transform:translateX(-1px)}}' +
        '.fx-pop{animation:fx-pop .32s cubic-bezier(.2,.8,.2,1)}' +
        '@keyframes fx-pop{0%{transform:scale(1)}45%{transform:scale(1.12)}100%{transform:scale(1)}}' +
        '.fx-in{animation:fx-in .38s cubic-bezier(.2,.8,.2,1) both}' +
        '@keyframes fx-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}';
      (doc.head || doc.documentElement).appendChild(s);
    } catch (e) {}
  }

  function rm(el, cls, ms) {
    setTimeout(function () { try { el.classList.remove(cls); } catch (e) {} }, ms);
  }

  /* ---------- confetti ---------- */
  var cv = null, ctx = null, parts = [], raf = 0, last = 0, dpr = 1;
  var DEFAULT_COLORS = ['#ff8a3d', '#3560e6', '#0f9f8f', '#ec4863', '#1e9e5a', '#5a5fe0'];

  function stopConfetti() {
    if (raf) { try { cancelAnimationFrame(raf); } catch (e) {} }
    raf = 0; parts = [];
    if (cv && cv.parentNode) cv.parentNode.removeChild(cv);
    cv = null; ctx = null;
  }

  function frame(t) {
    try {
      if (!cv || !ctx) return;
      var dt = Math.min(0.05, (t - last) / 1000 || 0.016);
      last = t;
      var w = cv.width / dpr, h = cv.height / dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var alive = 0;
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.age += dt;
        if (p.age >= p.life) continue;
        p.vy += 1500 * dt;
        p.vx *= (1 - 1.6 * dt);
        p.vy *= (1 - 0.6 * dt);
        p.x += (p.vx + Math.sin(p.age * p.wob) * 30) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y > h + 20 || p.x < -40 || p.x > w + 40) { p.age = p.life; continue; }
        alive++;
        var k = p.age / p.life;
        ctx.globalAlpha = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.circle) {
          ctx.beginPath(); ctx.arc(0, 0, p.s * 0.5, 0, 6.2832); ctx.fill();
        } else {
          var rw = p.s * 1.5, rh = p.s * 0.7 * Math.abs(Math.cos(p.age * 9 + p.wob));
          rh = Math.max(rh, 1.5);
          var r = Math.min(2, rh / 2);
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(-rw / 2, -rh / 2, rw, rh, r); else ctx.rect(-rw / 2, -rh / 2, rw, rh);
          ctx.fill();
        }
        ctx.restore();
      }
      if (alive) raf = requestAnimationFrame(frame); else stopConfetti();
    } catch (e) { stopConfetti(); }
  }

  function confetti(o) {
    try {
      if (reduced()) return;
      o = o || {};
      var W = window.innerWidth, H = window.innerHeight;
      var x = typeof o.x === 'number' ? o.x : W / 2;
      var y = typeof o.y === 'number' ? o.y : H * 0.4;
      var count = Math.max(1, Math.min(200, o.count | 0 || 100));
      var colors = (o.colors && o.colors.length) ? o.colors : DEFAULT_COLORS;
      if (!cv) {
        cv = doc.createElement('canvas');
        cv.setAttribute('aria-hidden', 'true');
        cv.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483000';
        dpr = Math.min(3, window.devicePixelRatio || 1);
        cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
        ctx = cv.getContext('2d');
        if (!ctx) { cv = null; return; }
        doc.body.appendChild(cv);
      }
      for (var i = 0; i < count; i++) {
        var a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.95;
        var sp = 380 + Math.random() * 620;
        parts.push({
          x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 8,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 16,
          s: 6 + Math.random() * 6, circle: Math.random() < 0.3,
          color: colors[(Math.random() * colors.length) | 0],
          wob: 4 + Math.random() * 6, age: 0, life: 1.2 + Math.random() * 0.45
        });
      }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    } catch (e) { try { stopConfetti(); } catch (e2) {} }
  }

  /* ---------- burst ---------- */
  function burst(el) {
    try {
      if (reduced() || !el || !el.getBoundingClientRect) return;
      ensureStyle();
      var r = el.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var cs = getComputedStyle(el);
      var col = cs.color;
      var c = cs.getPropertyValue('--c').trim();
      if (c) col = c;
      var dist = Math.max(r.width, r.height) / 2 + 16;
      for (var i = 0; i < 8; i++) {
        var a = i / 8 * Math.PI * 2;
        var d = doc.createElement('span');
        d.className = 'fx-dot';
        d.style.left = cx + 'px'; d.style.top = cy + 'px';
        d.style.background = col;
        d.style.setProperty('--fx-dx', (Math.cos(a) * dist).toFixed(1) + 'px');
        d.style.setProperty('--fx-dy', (Math.sin(a) * dist).toFixed(1) + 'px');
        doc.body.appendChild(d);
        (function (n) { setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 700); })(d);
      }
    } catch (e) {}
  }

  /* ---------- shake / pop ---------- */
  function restart(el, cls, ms) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    rm(el, cls, ms);
  }
  function shake(el) {
    try { if (reduced() || !el) return; ensureStyle(); restart(el, 'fx-shake', 320); } catch (e) {}
  }
  function pop(el) {
    try { if (reduced() || !el) return; ensureStyle(); restart(el, 'fx-pop', 340); } catch (e) {}
  }

  /* ---------- countUp ---------- */
  function countUp(el, from, to, ms, fmt) {
    try {
      if (!el) return;
      fmt = typeof fmt === 'function' ? fmt : function (n) { return String(Math.round(n)); };
      from = +from || 0; to = +to || 0; ms = +ms > 0 ? +ms : 700;
      if (el.__fxRaf) { cancelAnimationFrame(el.__fxRaf); el.__fxRaf = 0; }
      if (reduced() || from === to) { el.textContent = fmt(to); return; }
      var t0 = performance.now();
      (function step(t) {
        try {
          var k = Math.min(1, (t - t0) / ms);
          var e = 1 - Math.pow(1 - k, 3);
          el.textContent = fmt(k >= 1 ? to : from + (to - from) * e);
          el.__fxRaf = k < 1 ? requestAnimationFrame(step) : 0;
        } catch (err) { el.__fxRaf = 0; }
      })(t0);
    } catch (e) { try { el.textContent = fmt(to); } catch (e2) {} }
  }

  /* ---------- stagger ---------- */
  function stagger(container) {
    try {
      if (!container || reduced()) return;
      ensureStyle();
      var kids = container.children;
      for (var i = 0; i < kids.length && i < 12; i++) {
        var k = kids[i];
        k.classList.remove('fx-in');
        k.style.animationDelay = (i * 35) + 'ms';
        k.classList.add('fx-in');
        (function (n) { setTimeout(function () { n.classList.remove('fx-in'); n.style.animationDelay = ''; }, 380 + 12 * 35 + 80); })(k);
      }
    } catch (e) {}
  }

  /* ---------- press ripple ---------- */
  doc.addEventListener('pointerdown', function (ev) {
    try {
      if (reduced()) return;
      var t = ev.target;
      var b = t && t.closest ? t.closest('button,.btn') : null;
      if (!b || b.disabled) return;
      ensureStyle();
      if (!b.classList.contains('fx-ripple-host')) {
        if (getComputedStyle(b).position === 'static') b.classList.add('fx-rel');
        b.classList.add('fx-ripple-host');
      }
      var r = b.getBoundingClientRect();
      var size = Math.max(r.width, r.height) * 2;
      var s = doc.createElement('span');
      s.className = 'fx-ripple';
      s.setAttribute('aria-hidden', 'true');
      s.style.width = s.style.height = size + 'px';
      s.style.left = (ev.clientX - r.left - size / 2) + 'px';
      s.style.top = (ev.clientY - r.top - size / 2) + 'px';
      b.appendChild(s);
      setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 600);
    } catch (e) {}
  }, true);

  PA.fx = { confetti: confetti, burst: burst, shake: shake, pop: pop, countUp: countUp, stagger: stagger };
})();
