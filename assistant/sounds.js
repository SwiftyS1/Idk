/* sounds.js: tiny Web Audio UI synth. No files, no network. PA.sound(name), PA.haptic(kind). */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {};
  var MASTER = 0.5, MIN_GAP = 40;

  // note: [startSec, freq, durSec, gain, type, opts]  opts: to (end freq), det (cents spread), lp (lowpass Hz)
  // noise: [startSec, durSec, gain, bandHzFrom, bandHzTo, Q]
  var S = {
    tap:      { n: [[0, 520, .07, .5, 'sine', { to: 420 }]] },
    tick:     { n: [[0, 1400, .025, .12, 'triangle']] },
    toggle:   { n: [[0, 440, .06, .4, 'sine'], [.05, 660, .09, .4, 'sine']] },
    add:      { n: [[0, 587, .1, .45, 'sine', { det: 5 }], [.06, 880, .16, .4, 'sine', { det: 5 }]] },
    complete: { n: [[0, 784, .16, .5, 'sine', { det: 6 }], [.09, 1175, .3, .5, 'triangle', { det: 6, lp: 4000 }]] },
    allDone:  { n: [[0, 523, .16, .45, 'sine', { det: 5 }], [.08, 659, .16, .45, 'sine', { det: 5 }],
                    [.16, 784, .18, .45, 'sine', { det: 5 }], [.24, 1047, .34, .5, 'triangle', { det: 6, lp: 5000 }],
                    [.26, 2093, .16, .12, 'sine'], [.32, 2637, .14, .09, 'sine'], [.38, 3136, .1, .06, 'sine']] },
    undo:     { n: [[0, 660, .08, .4, 'sine'], [.06, 494, .14, .4, 'sine']] },
    'delete': { n: [[0, 300, .16, .5, 'sine', { to: 170 }]], z: [[0, .1, .18, 1800, 500, 1]] },
    open:     { z: [[0, .22, .55, 500, 2200, 1.2]], n: [[0, 400, .2, .15, 'sine', { to: 640 }]] },
    close:    { z: [[0, .2, .5, 2200, 500, 1.2]], n: [[0, 560, .18, .15, 'sine', { to: 360 }]] },
    error:    { n: [[0, 165, .14, .7, 'sine', { lp: 600 }], [.13, 147, .22, .7, 'sine', { lp: 600 }]] },
    notify:   { n: [[0, 880, .12, .45, 'sine', { det: 5 }], [.11, 1319, .3, .4, 'sine', { det: 5 }]] },
    send:     { z: [[0, .28, .6, 400, 3500, .9]] },
    coin:     { n: [[0, 1319, .08, .4, 'triangle', { lp: 5000 }], [.07, 1760, .26, .4, 'triangle', { lp: 5000 }]] },
    spend:    { n: [[0, 740, .09, .45, 'sine'], [.07, 494, .2, .45, 'sine', { to: 440 }]] },
    event:    { n: [[0, 659, .12, .45, 'sine', { det: 5 }], [.1, 988, .12, .4, 'sine', { det: 5 }], [.2, 1319, .26, .4, 'triangle', { det: 5 }]] },
    ready:    { n: [[0, 1047, .45, .5, 'sine', { det: 4 }], [0, 2093, .3, .1, 'sine'], [0, 2794, .2, .05, 'sine']] },
    micOn:    { n: [[0, 523, .08, .45, 'sine'], [.07, 784, .14, .45, 'sine']] },
    micOff:   { n: [[0, 784, .08, .45, 'sine'], [.07, 523, .14, .45, 'sine']] }
  };

  // per-sound trim so every peak lands near -16..-18 dBFS
  var V = { complete: .8, allDone: .8, error: .5, notify: .85, spend: .85, micOn: .85, micOff: .85, tap: 1.4, tick: 2.2, delete: 1.3, open: 1.3, close: 1.3 };

  function noiseBuf(ctx) {
    if (ctx._pn) return ctx._pn;
    var n = Math.floor(ctx.sampleRate * 0.6), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return (ctx._pn = b);
  }

  function env(ctx, g, t, dur, peak, atk) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  function tone(ctx, dest, t0, a) {
    var o = a[5] || {}, dur = a[2], t = t0 + a[0], peak = a[3] * 0.5;
    var g = ctx.createGain(), tail = g;
    env(ctx, g, t, dur, peak, 0.006);
    if (o.lp) { var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.connect(g); tail = f; }
    var dets = o.det ? [-o.det, o.det] : [0];
    dets.forEach(function (c) {
      var osc = ctx.createOscillator();
      osc.type = a[4]; osc.detune.value = c;
      osc.frequency.setValueAtTime(a[1], t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
      var sub = ctx.createGain(); sub.gain.value = 1 / dets.length;
      osc.connect(sub); sub.connect(tail); osc.start(t); osc.stop(t + dur + 0.03);
    });
    g.connect(dest);
  }

  function whoosh(ctx, dest, t0, a) {
    var t = t0 + a[0], dur = a[1];
    var src = ctx.createBufferSource(); src.buffer = noiseBuf(ctx);
    var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = a[5];
    bp.frequency.setValueAtTime(a[3], t); bp.frequency.exponentialRampToValueAtTime(a[4], t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(a[2] * 0.5, t + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp); bp.connect(g); g.connect(dest); src.start(t); src.stop(t + dur + 0.03);
  }

  function chain(ctx) {
    var m = ctx.createGain(); m.gain.value = MASTER;
    var c = ctx.createDynamicsCompressor();
    c.threshold.value = -24; c.knee.value = 20; c.ratio.value = 4; c.attack.value = 0.003; c.release.value = 0.1;
    m.connect(c); c.connect(ctx.destination);
    return m;
  }

  function schedule(ctx, dest, name, t0) {
    var s = S[name] || S.tap;
    if (V[name]) { var vg = ctx.createGain(); vg.gain.value = V[name]; vg.connect(dest); dest = vg; }
    (s.n || []).forEach(function (a) { tone(ctx, dest, t0, a); });
    (s.z || []).forEach(function (a) { whoosh(ctx, dest, t0, a); });
  }

  var ctx = null, master = null, armed = false, last = {};

  function prefOn() {
    try { var p = PA.store && PA.store.pref && PA.store.pref('settings'); return !(p && p.sound === false); }
    catch (e) { return true; }
  }

  function ensure() {
    try {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC(); master = chain(ctx);
      }
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(function () {});
      return true;
    } catch (e) { return false; }
  }

  function arm() {
    if (armed) return; armed = true;
    var go = function () {
      try { document.removeEventListener('pointerdown', go, true); document.removeEventListener('keydown', go, true); } catch (e) {}
      ensure();
    };
    try {
      document.addEventListener('pointerdown', go, true);
      document.addEventListener('keydown', go, true);
    } catch (e) {}
  }

  function sound(name) {
    try {
      if (!ctx || !prefOn()) return;
      var now = Date.now();
      if (last[name] && now - last[name] < MIN_GAP) return;
      last[name] = now;
      ensure();
      if (ctx.state !== 'running' && ctx.state !== 'suspended') return;
      schedule(ctx, master, name, ctx.currentTime + 0.005);
    } catch (e) {}
  }

  sound.enabled = function () { return prefOn(); };
  sound.set = function (on) {
    try {
      var p = (PA.store && PA.store.pref && PA.store.pref('settings')) || {};
      PA.store.setPref('settings', Object.assign({}, p, { sound: !!on }));
    } catch (e) {}
  };
  sound.names = Object.keys(S);
  sound._render = function (name) {
    return new Promise(function (res, rej) {
      try {
        var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        var oc = new OAC(1, 44100, 44100), m = chain(oc);
        schedule(oc, m, name, 0.005);
        var p = oc.startRendering();
        if (p && p.then) p.then(res, rej); else oc.oncomplete = function (e) { res(e.renderedBuffer); };
      } catch (e) { rej(e); }
    });
  };

  PA.sound = sound;

  PA.haptic = function (kind) {
    try {
      if (!navigator.vibrate || !prefOn()) return;
      var p = { light: 8, success: [10, 40, 16], warning: [30, 50, 30] }[kind] || 8;
      navigator.vibrate(p);
    } catch (e) {}
  };

  arm();
})();
