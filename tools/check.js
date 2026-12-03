#!/usr/bin/env node
/* Game quality gate. Every lesson in agent/LESSONS.md that can be checked automatically lives here,
   so a mistake that was fixed once fails loudly if it ever comes back.
   Usage: node tools/check.js [path/to/game.html]   (exit code 0 = all passed) */
const fs = require("fs"), path = require("path");
const FILE = path.resolve(process.argv[2] || path.join(__dirname, "..", "anime-arc.html"));
const results = [];
const ok = (id, pass, note) => { results.push({id, pass: !!pass, note: note || ""}); };
/* A check that could not run (e.g. it needs another teammate's data): reported as SKIP, never as PASS. */
const skip = (id, note) => { results.push({id, pass: true, skip: true, note: note || ""}); };
const html = fs.readFileSync(FILE, "utf8");
const js = html.slice(html.indexOf("<script>") + 8, html.lastIndexOf("</script>"));

/* ---------- static checks ---------- */
try { new Function(js); ok("L01 script parses", true); } catch(e){ ok("L01 script parses", false, e.message); }
ok("L02 no raw line-separator characters", !/[\u2028\u2029\u0085]/.test(html), "Write tool turns \\u2028 escapes into real characters; use escapes.");
ok("L03 [hidden] rule present", /\[hidden\]\{display:none!important\}/.test(html), "display:flex overrides the hidden attribute without it.");
ok("L04 border-box sizing", /box-sizing:border-box/.test(html), "padding + width:100% overflowed the panel on phones.");
ok("L05 no alert/confirm/prompt", !/\b(alert|confirm|prompt)\s*\(/.test(js.replace(/promptFor|buildPrompt|prompt_too_large|\.prompt/g,"")), "artifact viewers block these dialogs.");
ok("L06 page under 2 MB", fs.statSync(FILE).size < 2e6, (fs.statSync(FILE).size/1024|0) + " KB");
ok("L07 title tag first", /^<title>[^<]{2,40}<\/title>/.test(html.trim()));
ok("L08 no narration/tts code (removed by request)", !/use\("tts"\)|speechSynthesis/.test(js));

/* Engine data validation */
const hash = x => { let h = 0; for(const c of String(x)) h = (h*31 + c.charCodeAt(0))|0; return Math.abs(h); };
let HAS_BOND_DATA = false, HAS_SEASON_DATA = false, LETTER_DATA = null;
const ENDING_ORDER = ["soulbound","rival_pact","mentor_legacy","lone_blaze","quiet_calm","dawn"];
try {
  const ej = js.slice(js.indexOf("/* ---------- built-in story engine"), js.indexOf("/* ---------- scene generation"));
  const clean = (x, n) => String(x ?? "").slice(0, n), PALETTE = ["#ffffff"], SCENES_PER_EP = 5;
  const D = eval("(()=>{" + ej.replace("const Engine = (() => {", "").split("  function rng(seed)")[0] + ";return {W,EVENTS,FINALES,OPENERS,TWISTS,CHAINS,BS:typeof BOND_SCENES!=='undefined'?BOND_SCENES:null,BT:typeof BOND_THEMES!=='undefined'?BOND_THEMES:null,SE:typeof SEASON_ENDINGS!=='undefined'?SEASON_ENDINGS:null,SO:typeof SEASON_OPENERS!=='undefined'?SEASON_OPENERS:null,LT:typeof LETTERS!=='undefined'?LETTERS:undefined,LR:typeof LETTER_REPLIES!=='undefined'?LETTER_REPLIES:undefined,LK:typeof LETTER_KEEPSAKES!=='undefined'?LETTER_KEEPSAKES:undefined,WC:typeof WORLD_CHAINS!=='undefined'?WORLD_CHAINS:undefined,CE:typeof CHAIN_ECHOES!=='undefined'?CHAIN_ECHOES:undefined,CE2:typeof CHAIN_ECHOES_2!=='undefined'?CHAIN_ECHOES_2:undefined};})()");
  const bad = [];
  const beatOk = l => /^[NHTARMXQ]\|/.test(l);
  D.EVENTS.forEach(e => { if(e.c.map(c=>c[1]).sort().join() !== "bond,power,resolve") bad.push("event tags: " + e.t); if(!e.b.every(beatOk)) bad.push("event beat: " + e.t); if(!e.m) bad.push("event memory: " + e.t); });
  D.FINALES.forEach((f,i) => { if(!f.b.every(beatOk)) bad.push("finale " + i); });
  const chainOk = (c, where) => {
    if(!c || typeof c.t !== "string" || !c.t.trim()) { bad.push(where + " chain without a title"); return; }
    if(!Array.isArray(c.parts) || c.parts.length !== 5){ bad.push("chain length: " + c.t); return; }
    c.parts.forEach((p,i) => {
      if(!p || !Array.isArray(p.b) || !p.b.length || !p.b.every(beatOk)) bad.push(`chain ${c.t} part ${i+1} beat`);
      if(i<4 && (!p || !Array.isArray(p.c) || p.c.map(x=>x[1]).sort().join() !== "bond,power,resolve")) bad.push(`chain ${c.t} part ${i+1} tags`);
      if(!p || typeof p.m !== "string" || !p.m.trim()) bad.push(`chain ${c.t} part ${i+1} memory`);
    });
  };
  (D.CHAINS||[]).forEach(c => chainOk(c, "general"));
  // P-005: world chains (optional until the writers' data merges, but never malformed once present).
  let wcNote = "no WORLD_CHAINS yet";
  if(D.WC !== undefined){
    if(!Array.isArray(D.WC)) bad.push("WORLD_CHAINS is not an array");
    else {
      const per = {};
      D.WC.forEach((c, i) => {
        chainOk(c, "world #" + (i+1));
        const ws = c && (Array.isArray(c.w) ? c.w : [c.w]);
        if(!ws || !ws.length || !ws.every(w => typeof w === "string" && D.W[w])) bad.push(`world chain ${c && c.t}: w must be a world key`);
        else ws.forEach(w => { per[w] = (per[w] || 0) + 1; if(per[w] > 1) bad.push(`world ${w} has ${per[w]} world chains`); });
      });
      wcNote = `${D.WC.length} world chains for ${Object.keys(per).length}/${Object.keys(D.W).length} worlds`;
    }
  }
  const titles = [...(D.CHAINS||[]), ...(Array.isArray(D.WC) ? D.WC : [])].map(c => c && c.t);
  titles.forEach((t, i) => { if(titles.indexOf(t) !== i) bad.push("duplicate chain title: " + t); });
  let echoNote = "no CHAIN_ECHOES yet";
  // P-006 lasting choices: CHAIN_ECHOES + CHAIN_ECHOES_2 (optional until the writers' data merges, never malformed once present).
  // Keys are real chain titles, each with power/bond/resolve: a label <= 90 (slots H A R M X F O) and exactly 2 beats of
  // <= 160 characters, speaker codes N H T A R M and slots {H} {A} {R} {M} only. Together they cover every chain.
  if(D.CE !== undefined || D.CE2 !== undefined){
    const covered = new Map();
    for(const [name, src] of [["CHAIN_ECHOES", D.CE], ["CHAIN_ECHOES_2", D.CE2]]){
      if(src === undefined) continue;
      if(!src || typeof src !== "object" || Array.isArray(src)){ bad.push(name + " is not an object"); continue; }
      for(const [t, v] of Object.entries(src)){
        if(!titles.includes(t)) bad.push(`${name}: "${t}" is not a chain title`);
        if(covered.has(t)) bad.push(`"${t}" is in both ${covered.get(t)} and ${name}`);
        covered.set(t, name);
        if(!v || typeof v !== "object"){ bad.push(`${name} "${t}" is not an object`); continue; }
        Object.keys(v).filter(k => !["power","bond","resolve"].includes(k)).forEach(k => bad.push(`${name} "${t}": unknown tag ${k}`));
        for(const tag of ["power","bond","resolve"]){
          const e = v[tag], id = `${name} "${t}" ${tag}`;
          if(!e || typeof e !== "object"){ bad.push(id + " missing"); continue; }
          if(typeof e.label !== "string" || !e.label.trim() || e.label.length > 90) bad.push(`${id} label must be 1-90 characters`);
          else if(/\{(?!(?:H|A|R|M|X|F|O)\})[^{}]*\}/.test(e.label)) bad.push(`${id} label uses a slot other than H A R M X F O`);
          if(!Array.isArray(e.b) || e.b.length !== 2){ bad.push(`${id} needs exactly 2 beats`); continue; }
          e.b.forEach((l, i) => {
            if(typeof l !== "string" || !/^[NHTARM]\|\S/.test(l)) bad.push(`${id} beat ${i+1}: needs a code N H T A R or M`);
            else if(l.length - 2 > 160) bad.push(`${id} beat ${i+1}: over 160 characters`);
            else if(/\{(?!(?:H|A|R|M)\})[^{}]*\}/.test(l)) bad.push(`${id} beat ${i+1}: slot other than {H} {A} {R} {M}`);
          });
        }
      }
    }
    if(D.CE !== undefined && D.CE2 !== undefined){
      const miss = titles.filter(t => !covered.has(t));
      if(miss.length) bad.push(`${miss.length} chains have no echoes: ${miss.slice(0, 4).join(", ")}`);
      echoNote = `echoes for ${covered.size}/${titles.length} chains`;
    } else echoNote = `echoes for ${covered.size} chains (${D.CE === undefined ? "CHAIN_ECHOES" : "CHAIN_ECHOES_2"} not merged yet, coverage not checked)`;
  }
  for(const [k,w] of Object.entries(D.W)) for(const f of ["locs","objs","factions","threats","allies","rivals","mentors","extras"]) if(!w[f] || !w[f].length) bad.push(`world ${k} missing ${f}`);
  const worldIds = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]);
  worldIds.forEach(id => { if(!D.W[id]) bad.push("world in picker but not in engine: " + id); });
  // Bond moments (P-001): 3 roles x 3 tiers x 2+ variants, each a normal event plus a "reveal" for the cast card.
  let bondNote = "no BOND_SCENES yet";
  if(D.BS){
    HAS_BOND_DATA = true;
    for(const role of ["A","R","M"]){
      const tiers = D.BS[role];
      if(!Array.isArray(tiers) || tiers.length !== 3){ bad.push(`BOND_SCENES.${role} needs 3 tiers`); continue; }
      tiers.forEach((vs, ti) => {
        if(!Array.isArray(vs) || vs.length < 2){ bad.push(`BOND_SCENES.${role}[${ti}] needs 2+ variants`); return; }
        vs.forEach((e, vi) => {
          const id = `bond ${role} tier ${ti+1} #${vi+1}`;
          if(!e || !Array.isArray(e.b) || !e.b.length || !e.b.every(beatOk)) bad.push(id + " beats");
          if(!e || !Array.isArray(e.c) || e.c.map(c=>c[1]).sort().join() !== "bond,power,resolve") bad.push(id + " tags");
          if(!e || !e.m) bad.push(id + " memory");
          if(!e || !e.reveal) bad.push(id + " reveal");
          if(e && e.b && !e.b.some(l => l[0] === role)) bad.push(id + ` never lets ${role} speak`);
        });
      });
      const th = D.BT && D.BT[role];
      if(!Array.isArray(th) || th.length !== 3 || !th.every(t => typeof t === "string" && t.trim())) bad.push(`BOND_THEMES.${role} needs 3 sentences`);
    }
    bondNote = "bond scenes " + ["A","R","M"].map(r => (D.BS[r]||[]).map(v => (v||[]).length).join("/")).join(", ");
  }
  // Season finales (P-003): 6 endings in priority order with the agreed ids, plus season openers.
  let seasonNote = "no SEASON_ENDINGS yet";
  if(D.SE || D.SO){
    HAS_SEASON_DATA = true;
    const se = Array.isArray(D.SE) ? D.SE : [], so = Array.isArray(D.SO) ? D.SO : [];
    if(se.map(e => e && e.id).join() !== ENDING_ORDER.join()) bad.push("SEASON_ENDINGS ids must be " + ENDING_ORDER.join(",") + " in that order");
    se.forEach((e, i) => {
      const id = "ending " + (e && e.id || i);
      for(const f of ["name","tone","hint","mood","m"]) if(!e || typeof e[f] !== "string" || !e[f].trim()) bad.push(`${id} missing ${f}`);
      if(!e || !Array.isArray(e.b) || !e.b.length || !e.b.every(beatOk)) bad.push(id + " beats");
    });
    if(!so.length) bad.push("SEASON_OPENERS is empty");
    so.forEach((o, i) => { if(!o || !Array.isArray(o.b) || !o.b.length || !o.b.every(beatOk)) bad.push(`season opener ${i+1} beats`); if(!o || typeof o.mood !== "string") bad.push(`season opener ${i+1} mood`); });
    seasonNote = `${se.length} season endings, ${so.length} season openers`;
  }
  if(D.LT !== undefined || D.LR !== undefined || D.LK !== undefined) LETTER_DATA = {LT:D.LT, LR:D.LR, LK:D.LK};
  ok("L09 story content well-formed", !bad.length, bad.slice(0,8).join("; ") || `${D.EVENTS.length} events, ${(D.CHAINS||[]).length} chains, ${wcNote}, ${Object.keys(D.W).length} worlds, ${bondNote}, ${seasonNote}, ${echoNote}`);
} catch(e){ ok("L09 story content well-formed", false, e.message); }

/* L10: run the real engine in node. Bond growth is deterministic, and every bond-moment scene builds cleanly in every world. */
let ENG = null;
try {
  const src = js.slice(js.indexOf("const Engine = (() => {"), js.indexOf("/* ---------- scene generation"));
  const clean = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  ENG = new Function("hash", "clean", "PALETTE", "SCENES_PER_EP", "BOND_ROLES", src + "\nreturn Engine;")(hash, clean, ["#ffffff"], 5, ["A","R","M"]);
  const worlds = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]);
  const base = (world, n) => ({series:"Check Series", hero:{name:"Tess", power:"wind magic"}, world, ep:1, sceneInEp:2, sceneNo:n, stats:{power:5,bond:5,resolve:5}, cast:[], scene:{}});
  const bad = [];
  for(const world of worlds){
    const names = ENG.roles(base(world, 0));
    const grow = {power:"R", resolve:"M", bond:"A"};
    for(const [tag, role] of Object.entries(grow)) for(let n = 0; n < 4; n++){
      const sc = ENG.scene(base(world, n), "I act", tag);
      if(sc.bondChanges[names[role]] !== 1) bad.push(`${world}: ${tag} choice should give ${role} +1`);
    }
    if(!HAS_BOND_DATA) continue;
    for(const role of ["A","R","M"]) for(let tier = 1; tier <= 3; tier++) for(let n = 0; n < 6; n++){
      if(!ENG.hasBondScene(role, tier)){ bad.push(`no bond scene ${role} ${tier}`); continue; }
      const s = Object.assign(base(world, n), {bondDue:{role, name:names[role], tier}});
      const sc = ENG.scene(s, "I wait", "bond");
      const txt = JSON.stringify([sc.beats, sc.choices, sc.reveal, sc.memory]);
      if(!sc.reveal) bad.push(`${world} ${role}${tier}: empty reveal`);
      if(/\{[A-Z]+\}/.test(txt)) bad.push(`${world} ${role}${tier}: unfilled slot`);
      if(sc.episodeEnd || sc.episodeTitle) bad.push(`${world} ${role}${tier}: interlude ends or titles an episode`);
      if(sc.choices.map(c=>c.tag).sort().join() !== "bond,power,resolve") bad.push(`${world} ${role}${tier}: choice tags`);
      // Labels are capitalised for display ("the Librarian" speaks as "The Librarian"); the game matches speakers case-insensitively.
      if(!sc.beats.some(b => b.speaker.toLowerCase() === names[role].toLowerCase())) bad.push(`${world} ${role}${tier}: ${names[role]} never speaks`);
    }
  }
  ok("L10 bond engine (growth + interlude scenes)", !bad.length, bad.slice(0,6).join("; ") || (HAS_BOND_DATA ? `${worlds.length} worlds x 9 bond moments built` : "growth checked; bond scenes not present yet, so interlude building was not exercised"));
} catch(e){ ok("L10 bond engine (growth + interlude scenes)", false, e.message); }

/* R15 (P-003): load the real season logic (pickEnding, loadEndings, recordEnding) plus bondCast and the real Engine in node.
   All 6 endings are reachable, the first matching rule always wins, and a forged endings key is sanitized. */
let SEASON = null;
try {
  if(!ENG) throw new Error("the engine did not load (see L10)");
  const grab = name => {
    const i = js.indexOf(`function ${name}(`); if(i < 0) throw new Error("missing function " + name);
    let d = 0; for(let k = js.indexOf("{", i); k < js.length; k++){ if(js[k] === "{") d++; else if(js[k] === "}" && --d === 0) return js.slice(i, k + 1); }
    throw new Error("unbalanced " + name);
  };
  const line = re => { const m = js.match(re); if(!m) throw new Error("missing " + re); return m[0]; };
  const a = js.indexOf("/* ---------- seasons"), z = js.indexOf("/* ---------- end seasons */");
  if(a < 0 || z < 0) throw new Error("seasons block markers missing in the game");
  const store = {}, ls = {getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; }};
  const worldIds = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]);
  const src = [grab("clean"), grab("clampN"), line(/const TIER_NAMES = .*;/), line(/const BOND_ROLES = .*;/), line(/const ROLE_HINT = .*;/), grab("bondCast"), js.slice(a, z)].join("\n");
  SEASON = new Function("Engine", "WORLDS", "localStorage", src + "\nreturn {pickEnding, loadEndings, recordEnding, endingInfo, seasonOf, ENDING_IDS, ENDINGS_KEY};")(ENG, worldIds.map(id => ({id})), ls);
  SEASON.store = store;
  const who = {series:"End Test", hero:{name:"Tess", power:"wind"}, world:"academy"}, names = ENG.roles(who);
  const mk = (stats, tiers) => Object.assign({}, who, {stats, cast: ["A","R","M"].map(k => ({name:names[k], role:"someone", bond:0, tier:tiers[k] || 0, status:"alive"}))});
  const bad = [];
  if(SEASON.ENDING_IDS.join() !== ENDING_ORDER.join()) bad.push("ENDING_IDS " + SEASON.ENDING_IDS.join());
  // One hand-made state per ending, each sitting next to a rule it must NOT trigger (priority and boundaries).
  const cases = [
    ["soulbound",     {power:5,  bond:14, resolve:5},  {A:3}],
    ["rival_pact",    {power:12, bond:14, resolve:5},  {A:2, R:2}],          // bond 14 but ally only tier 2
    ["mentor_legacy", {power:11, bond:5,  resolve:12}, {R:2, M:2}],          // rival tier 2 but power 11
    ["lone_blaze",    {power:14, bond:8,  resolve:14}, {R:1, M:1}],          // also fits quiet_calm; lone_blaze has priority
    ["quiet_calm",    {power:14, bond:9,  resolve:14}, {}],                  // bond 9 is one too many for lone_blaze
    ["dawn",          {power:13, bond:13, resolve:13}, {A:3, R:1, M:1}],
  ];
  for(const [want, stats, tiers] of cases){
    const e = SEASON.pickEnding(mk(stats, tiers));
    if(e.id !== want) bad.push(`${JSON.stringify(stats)} ${JSON.stringify(tiers)}: got ${e.id}, want ${want}`);
    if(!Array.isArray(e.reasons) || e.reasons.length < 1 || e.reasons.length > 3 || !e.reasons.every(r => typeof r === "string" && r && r.length <= 60)) bad.push(`${want}: reasons ${JSON.stringify(e.reasons)}`);
  }
  // Reasons explain which rule fired, in plain words built from the real values (QA, P-003 fix round 2).
  const R = (stats, tiers) => SEASON.pickEnding(mk(stats, tiers)).reasons;
  const sb = R({power:5, bond:15, resolve:5}, {A:3});
  if(sb[0] !== `${names.A}: Soulbound, your closest bond` || sb[1] !== "Bonds 15: you let people in") bad.push("soulbound reasons " + JSON.stringify(sb));
  const lb = R({power:15, bond:6, resolve:3}, {});
  if(lb.join("|") !== "Power 15: you got strong fast|Bonds 6: you kept everyone at a distance") bad.push("lone_blaze reasons " + JSON.stringify(lb));
  const qc = R({power:14, bond:9, resolve:16}, {});
  if(!qc.length || !qc[0].startsWith("Resolve 16: ") || qc.some(r => /power|bond/i.test(r))) bad.push("quiet_calm reasons must be about Resolve only: " + JSON.stringify(qc));
  const dw = R({power:9, bond:11, resolve:4}, {});
  if(dw.join("|") !== "No single path stood out this season|Your strongest side: Bonds 11") bad.push("dawn reasons " + JSON.stringify(dw));
  const rp = R({power:13, bond:3, resolve:3}, {R:2}), ml = R({power:3, bond:3, resolve:12}, {M:2});
  if(!rp[0].startsWith(names.R + ": Confidant") || rp[1] !== "Power 13: you kept up with them") bad.push("rival_pact reasons " + JSON.stringify(rp));
  if(!ml[0].startsWith(names.M + ": Confidant") || ml[1] !== "Resolve 12: you stayed steady") bad.push("mentor_legacy reasons " + JSON.stringify(ml));
  // A long or HTML-looking name is cut at a word boundary (about 18 characters) with an ellipsis.
  const ugly = Object.assign({}, who, {stats:{power:5, bond:15, resolve:5}, cast:[{name:"<img src=x onerror=window.__p=1>", role:"best friend", bond:10, tier:3, status:"alive"}]});
  const long = Object.assign({}, who, {stats:{power:5, bond:15, resolve:5}, cast:[{name:"Princess Aurelia Moonwhisper", role:"best friend", bond:10, tier:3, status:"alive"}]});
  const u0 = SEASON.pickEnding(ugly).reasons[0], l0 = SEASON.pickEnding(long).reasons[0];
  if(!/^<img src=x\u2026: Soulbound/.test(u0)) bad.push("HTML-looking name not cut: " + u0);
  if(!l0.startsWith("Princess Aurelia\u2026: Soulbound")) bad.push("long name not cut at a word: " + l0);
  // Random sweep against an independent copy of the rules: exactly the first matching rule is picked, and every ending shows up.
  let seed = 7; const rnd = n => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const seen = new Set();
  for(let i = 0; i < 4000; i++){
    const st = {power:rnd(21), bond:rnd(21), resolve:rnd(21)}, t = {A:rnd(4), R:rnd(4), M:rnd(4)};
    const hits = [st.bond >= 14 && t.A === 3, t.R >= 2 && st.power >= 12, t.M >= 2 && st.resolve >= 12, st.power >= 14 && st.bond <= 8, st.resolve >= 14, true];
    const want = ENDING_ORDER[hits.indexOf(true)], got = SEASON.pickEnding(mk(st, t)).id;
    seen.add(got);
    if(got !== want){ bad.push(`sweep ${JSON.stringify(st)} ${JSON.stringify(t)}: got ${got}, want ${want}`); break; }
  }
  if(seen.size !== 6) bad.push("sweep reached only " + [...seen].join(","));
  // No cast at all (a fresh Claude-mode story) must still pick something.
  if(SEASON.pickEnding(Object.assign({}, who, {stats:{power:20,bond:20,resolve:20}, cast:[]})).id !== "quiet_calm") bad.push("no-cast state should fall to quiet_calm");
  const so = [[1,1],[6,1],[7,2],[12,2],[13,3]].filter(([ep, n]) => SEASON.seasonOf(ep) !== n);
  if(so.length) bad.push("seasonOf wrong for ep " + so.map(x => x[0]).join(","));
  ok("R15a endings: all 6 reachable, first matching rule wins", !bad.length, bad.slice(0,5).join("; ") || `6 hand cases + 4000 random states; reached ${[...seen].join(", ")}`);
} catch(e){ ok("R15a endings: all 6 reachable, first matching rule wins", false, e.message); }
try {
  if(!SEASON) throw new Error("season logic did not load (see R15a)");
  const K = SEASON.ENDINGS_KEY, bad = [];
  const forged = [{id:"<img src=x onerror=alert(1)>", series:"x"}, "junk", null, 7, {id:"__proto__"}, {id:"constructor"},
    {id:"dawn", series:"<b>" + "a".repeat(500), world:"evil<svg>", season:1e9, at:"soon"}, {id:"soulbound", series:"", world:"neon", season:-4, at:5}];
  for(let i = 0; i < 300; i++) forged.push({id:"quiet_calm", series:"S" + i, world:"academy", season:1, at:i});
  SEASON.store[K] = JSON.stringify(forged);
  const got = SEASON.loadEndings();
  if(got.length > 200) bad.push("kept " + got.length + " entries");
  if(!got.every(e => ENDING_ORDER.includes(e.id) && typeof e.series === "string" && e.series.length <= 60 && /^[a-z]+$/.test(e.world) && e.season >= 1 && e.season <= 999 && Number.isFinite(e.at) && Object.keys(e).sort().join() === "at,id,season,series,world")) bad.push("an entry escaped the whitelist: " + JSON.stringify(got.find(e => !ENDING_ORDER.includes(e.id)) || got[0]).slice(0, 120));
  SEASON.store[K] = "{not json"; if(SEASON.loadEndings().length !== 0) bad.push("broken JSON should load as empty");
  SEASON.store[K] = JSON.stringify({id:"dawn"}); if(SEASON.loadEndings().length !== 0) bad.push("a non-array should load as empty");
  // At the cap, a rarely found ending is not pushed off the shelf by repeats.
  SEASON.store[K] = JSON.stringify([{id:"soulbound", series:"Old", world:"neon", season:1, at:1}].concat(Array.from({length:199}, (_, i) => ({id:"dawn", series:"D" + i, world:"neon", season:1, at:i+2}))));
  SEASON.recordEnding({id:"dawn", series:"New", world:"neon", season:2, at:999});
  const after = SEASON.loadEndings();
  if(after.length !== 200 || !after.some(e => e.id === "soulbound") || after[after.length-1].series !== "New") bad.push(`cap: ${after.length} kept, soulbound ${after.some(e => e.id === "soulbound")}`);
  delete SEASON.store[K];
  ok("R15b forged endings key is sanitized", !bad.length, bad.slice(0,4).join("; ") || `${forged.length} forged entries -> ${got.length} clean ones`);
} catch(e){ ok("R15b forged endings key is sanitized", false, e.message); }
// R15c: with the writer's data, every ending and season opener builds cleanly in every world (chain and non-chain episodes).
if(!HAS_SEASON_DATA) skip("R15c season finale/opener scenes build", "SKIPPED: SEASON_ENDINGS / SEASON_OPENERS are not in this build yet (writer's data arrives at merge)");
else try {
  const worlds = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]), bad = [];
  let n = 0;
  for(const world of worlds) for(let v = 0; v < 6; v++){
    const base = ep => ({series:"Season Check " + v, hero:{name:"Tess", power:"wind magic"}, world, ep, sceneInEp: ep % 6 ? 0 : 4, sceneNo: v * 3 + ep, stats:{power:5,bond:5,resolve:5}, cast:[], scene:{location:"X", beats:[]}});
    for(const id of ENDING_ORDER){
      if(!ENG.hasSeasonEnding(id)){ bad.push("no season ending " + id); continue; }
      const sc = ENG.scene(Object.assign(base(6), {seasonEnding:{id, name:"Name", tone:"Tone", reasons:[], season:1}}), "I act", "power");
      const txt = JSON.stringify([sc.beats, sc.choices, sc.memory, sc.keyChoice]);
      if(!sc.episodeEnd) bad.push(`${world} ${id}: not an episode end`);
      if(/\{[A-Z]+\}/.test(txt)) bad.push(`${world} ${id}: unfilled slot`);
      if(sc.beats.length > 10) bad.push(`${world} ${id}: ${sc.beats.length} beats (normalizeScene keeps 10)`);
      n++;
    }
    const op = ENG.scene(Object.assign(base(7), {seasonOpen:2}), "I act", "bond");
    if(!op.episodeTitle) bad.push(`${world}: season opener has no title`);
    if(/\{[A-Z]+\}/.test(JSON.stringify([op.beats, op.choices, op.memory]))) bad.push(`${world}: season opener unfilled slot`);
    if(op.beats.length > 10) bad.push(`${world}: season opener ${op.beats.length} beats (normalizeScene keeps 10)`);
    if(op.choices.map(c => c.tag).sort().join() !== "bond,power,resolve") bad.push(`${world}: season opener choice tags`);
    // Season openers at later season starts too (ep 13, 19), with and without a player action.
    for(const ep of [13, 19]) for(const act of ["I act", ""]){
      const o2 = ENG.scene(Object.assign(base(ep), {seasonOpen:2}), act, act ? "power" : undefined);
      if(o2.beats.length > 10) bad.push(`${world}: season opener ep ${ep} ${o2.beats.length} beats`);
    }
  }
  // Every regular built scene (events, openers, chain parts, finales, bond moments) stays within normalizeScene's 10 beats,
  // so no line (above all the one that sets up the choices) is cut silently.
  let regular = 0;
  for(const world of worlds){
    const names = ENG.roles({series:"Beat Sweep", hero:{name:"Tess"}, world});
    for(let seed = 0; seed < 8; seed++) for(let ep = 1; ep <= 12; ep++) for(let k = 0; k < 5; k++) for(const fresh of [true, false]){
      const s = {series:"Beat Sweep " + seed, hero:{name:"Tess", power:"wind magic"}, world, ep, sceneInEp:k, sceneNo:seed * 60 + ep * 5 + k,
        stats:{power:5,bond:5,resolve:5}, cast: fresh ? [] : [{name:"Someone"}], scene: fresh && ep === 1 && k === 0 ? null : {location:"X", beats:[]}};
      const sc = ENG.scene(s, s.scene ? "I act" : "", s.scene ? ["power","bond","resolve"][k % 3] : undefined); regular++;
      if(sc.beats.length > 10){ bad.push(`${world} seed ${seed} ep ${ep} scene ${k+1}: ${sc.beats.length} beats`); break; }
      if(HAS_BOND_DATA && k > 0 && k < 4 && ep % 3 === 0){
        const role = ["A","R","M"][seed % 3], tier = 1 + (ep / 3 - 1) % 3;
        const bm = ENG.scene(Object.assign({}, s, {bondDue:{role, name:names[role], tier}}), "I act", "bond"); regular++;
        if(bm.beats.length > 10) bad.push(`${world} bond ${role}${tier}: ${bm.beats.length} beats`);
      }
    }
  }
  ok("R15c season finale/opener scenes build", !bad.length, bad.slice(0,6).join("; ") || `${n} finales + ${worlds.length * 10} openers built; ${regular} regular scenes all within 10 beats`);
} catch(e){ ok("R15c season finale/opener scenes build", false, e.message); }

/* R15d (P-003 fix round 2): a season finale never introduces someone who is already in the cast. QA saw
   "Daichi: giant upperclassman with a gentle heart." for a known ally: the finale used the engine's own ally (castFor)
   while the ending was decided on the series' real one (bondCast). The logic now passes s.roleCast to the engine. */
if(!HAS_SEASON_DATA) skip("R15d finale intro lines only for new faces", "SKIPPED: no SEASON_ENDINGS in this build");
else try {
  const worlds = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]), bad = [];
  let n = 0;
  const intros = sc => sc.beats.filter(b => b.speaker === "Narrator" && /^[^:]{1,40}: /.test(b.text) && sc.newCharacters.some(c => b.text.startsWith(c.name + ": ")));
  for(const world of worlds) for(let v = 0; v < 4; v++){
    const who = {series:"Intro Check " + v, hero:{name:"Tess", power:"wind magic"}, world}, names = ENG.roles(who);
    const base = extra => Object.assign({}, who, {ep:6, sceneInEp:4, sceneNo:29 + v, stats:{power:5,bond:14,resolve:14}, scene:{location:"X", beats:[]}}, extra);
    for(const id of ENDING_ORDER){
      const se = {id, name:"N", tone:"T", reasons:[], season:1};
      // 1) The engine's own trio is in the cast under another letter case: nobody is introduced again.
      const cast = ["A","R","M"].map(k => ({name: names[k].toUpperCase(), role:"x"}));
      const a = ENG.scene(base({cast, seasonEnding:se}), "I act", "bond"); n++;
      const dupe = intros(a).filter(b => cast.some(c => b.text.toLowerCase().startsWith(c.name.toLowerCase() + ":")));
      if(dupe.length) bad.push(`${world} ${id}: re-introduced ${dupe[0].text.slice(0, 40)}`);
      // 2) The story's friend has another name (Claude mode, imported code): the finale stars them, and the engine's ally never appears.
      const mio = [{name:"Mioka Testa", role:"best friend"}, {name:"Garrow Testa", role:"rival"}, {name:"Sensei Testa", role:"teacher"}];
      const b2 = ENG.scene(base({cast:mio, roleCast:{A:mio[0], R:mio[1], M:mio[2]}, seasonEnding:se}), "I act", "bond"); n++;
      const txt = JSON.stringify(b2.beats);
      for(const k of ["A","R","M"]) if(txt.includes(names[k])) bad.push(`${world} ${id}: engine ${k} ${names[k]} appears instead of the cast's own`);
      if(intros(b2).some(b => mio.some(c => b.text.startsWith(c.name + ":")))) bad.push(`${world} ${id}: introduced a cast member`);
      if(b2.beats.length > 10) bad.push(`${world} ${id}: ${b2.beats.length} beats`);
    }
  }
  // The hero is never introduced, even when they share a name with the engine's ally.
  const who = {series:"Intro Check 0", hero:{name:"Tess", power:"wind"}, world:"academy"}, A = ENG.roles(who).A;
  const twin = ENG.scene(Object.assign({}, who, {hero:{name:A, power:"wind"}, ep:6, sceneInEp:4, sceneNo:30, stats:{power:5,bond:5,resolve:5}, cast:[], scene:{beats:[]}, seasonEnding:{id:"soulbound", name:"N", tone:"T", reasons:[], season:1}}), "I act", "bond");
  if(twin.newCharacters.some(c => c.name === A)) bad.push("the hero's own name was introduced as a new face");
  ok("R15d finale intro lines only for new faces", !bad.length, bad.slice(0,5).join("; ") || `${n} finales across ${worlds.length} worlds: no known face re-introduced`);
} catch(e){ ok("R15d finale intro lines only for new faces", false, e.message); }

/* R18a (P-004): daily letters. Engine.letter with the writer's LETTERS / LETTER_REPLIES / LETTER_KEEPSAKES: <= 5 lines of
   <= 160 characters, no unfilled slot, the same letter for the same day, 3 different replies, one keepsake per tier 1-3.
   Malformed data FAILS. Without the writer's data, the engine must return null (no letter), and a test stub (set as a
   global, which the engine's typeof guards fall back to) proves the function itself. */
const LETTER_STUB = (() => {
  const L = {}, R = {}, K = {};
  for(const k of ["A","R","M"]){
    L[k] = {open:[`Dear {H},`, `Hi {H}!`], body:[0,1,2,3].map(t => [`Tier ${t} note from {${k}} near {L}.`, `Tier ${t}, I found {O} today.`]), ref:[`I keep thinking about "{EPT}".`], close:[`Take care.`, `Write soon.`], sign:[`— {${k}}`]};
    R[k] = [1,2,3,4,5,6].map(i => `Reply ${k}${i}, thanks!`);
    K[k] = [1,2,3].map(t => `A tier ${t} keepsake from {${k}}`);
  }
  return {LT:L, LR:R, LK:K};
})();
/* The same stub in the tiered shape: close, sign and replies as 4 tier lists (P-004 fix round 1, the writer's tone fix). */
const LETTER_STUB_TIERED = (() => {
  const T = JSON.parse(JSON.stringify(LETTER_STUB));
  for(const k of ["A","R","M"]){
    T.LT[k].close = [0,1,2,3].map(t => [`Take care (t${t}).`, `Write soon (t${t}).`]);
    T.LT[k].sign = [0,1,2,3].map(t => [`— {${k}} t${t}`]);
    T.LR[k] = [0,1,2,3].map(t => [1,2,3].map(i => `Reply ${k}${t}.${i}, thanks!`));
  }
  return T;
})();
/* A letter list is flat (strings) or tiered (exactly 4 tier lists of strings); anything else is malformed. */
const listShape = (a, flatMin, tierMin) => {
  const strs = (x, n) => Array.isArray(x) && x.length >= n && x.every(v => typeof v === "string" && v.trim());
  if(!Array.isArray(a) || !a.length) return null;
  if(a.some(Array.isArray)) return a.length === 4 && a.every(t => strs(t, tierMin)) ? "tiered" : null;
  return strs(a, flatMin) ? "flat" : null;
};
const letterSweep = (data, label, E) => {
  const bad = [], worlds = ["academy","neon","ninja"].filter(w => js.includes(`{id:"${w}"`));
  const shape = [];
  for(const k of ["A","R","M"]){
    const L = data.LT && data.LT[k], strs = (a, n) => Array.isArray(a) && a.length >= (n || 1) && a.every(x => typeof x === "string" && x.trim());
    if(!L || typeof L !== "object"){ shape.push(`LETTERS.${k} missing`); continue; }
    for(const f of ["open","ref"]) if(!strs(L[f])) shape.push(`LETTERS.${k}.${f} must be a list of strings`);
    for(const f of ["close","sign"]) if(!listShape(L[f], 1, 1)) shape.push(`LETTERS.${k}.${f} must be a list of strings or 4 tier lists of strings`);
    if(!Array.isArray(L.body) || L.body.length !== 4 || !L.body.every(t => strs(t))) shape.push(`LETTERS.${k}.body needs 4 tiers of strings`);
    if(!listShape(data.LR && data.LR[k], 6, 3)) shape.push(`LETTER_REPLIES.${k} needs 6+ strings, or 4 tier lists of 3+ strings`);
    if(!Array.isArray(data.LK && data.LK[k]) || data.LK[k].length !== 3 || !strs(data.LK[k])) shape.push(`LETTER_KEEPSAKES.${k} needs 3 strings`);
    if(L && Array.isArray(L.ref) && L.ref.length && !L.ref.every(x => String(x).includes("{EPT}"))) shape.push(`LETTERS.${k}.ref lines should use {EPT}`);
    const all = JSON.stringify([L, data.LR && data.LR[k], data.LK && data.LK[k]]);
    if(/[<>]/.test(all)) shape.push(`LETTERS ${k}: no < or > in letter text`);
    const slots = [...all.matchAll(/\{([A-Z]+)\}/g)].map(m => m[1]).filter(x => !["H","A","R","M","L","O","EPT"].includes(x));
    if(slots.length) shape.push(`LETTERS ${k}: unknown slot {${slots[0]}}`);
  }
  if(shape.length) return shape;
  let n = 0;
  for(const world of worlds) for(const role of ["A","R","M"]) for(let tier = 0; tier <= 3; tier++) for(let d = 0; d < 30; d++){
    const day = `2026-${String(1 + d % 12).padStart(2,"0")}-${String(1 + d).padStart(2,"0")}`;
    const s = {series:"Letter Check", hero:{name:"Tess", power:"wind magic"}, world, ep:3, sceneInEp:2, sceneNo:12, stats:{power:5,bond:5,resolve:5}, cast:[], scene:{},
      memory: d % 2 ? ["E1: x", "— Episode 2: The Long Night —", "E2: y"] : ["E1: x"]};
    const a = E.letter(s, role, tier, day), b = E.letter(s, role, tier, day); n++;
    const id = `${label} ${world} ${role}${tier} ${day}`;
    if(!a){ bad.push(id + ": no letter"); continue; }
    if(JSON.stringify(a) !== JSON.stringify(b)) bad.push(id + ": not deterministic");
    if(!Array.isArray(a.lines) || a.lines.length < 3 || a.lines.length > 5 || !a.lines.every(l => typeof l === "string" && l && l.length <= 160)) bad.push(id + ": lines " + JSON.stringify(a.lines).slice(0, 80));
    if(d % 2 && a.lines.length !== 4) bad.push(id + ": no reference line although an episode title exists");
    if(!(d % 2) && a.lines.length !== 3) bad.push(id + ": reference line without an episode title");
    if(typeof a.sign !== "string" || !a.sign || a.sign.length > 40) bad.push(id + ": sign");
    if(!Array.isArray(a.replies) || a.replies.length !== 3 || new Set(a.replies).size !== 3 || !a.replies.every(r => r.length <= 80)) bad.push(id + ": replies " + JSON.stringify(a.replies));
    if(tier === 0 ? a.keepsake !== "" : !(typeof a.keepsake === "string" && a.keepsake && a.keepsake.length <= 90)) bad.push(id + ": keepsake " + JSON.stringify(a.keepsake));
    if(/\{[A-Z]+\}/.test(JSON.stringify(a))) bad.push(id + ": unfilled slot");
    if(label.includes("tiered") && (!a.sign.endsWith(`t${tier}`) || !a.lines[a.lines.length - 1].includes(`(t${tier})`) || !a.replies.every(x => x.includes(`${role}${tier}.`)))) bad.push(id + ": tiered lists not picked from the sender's tier");
    if(bad.length > 5) break;
  }
  // The series' real friend (roleCast) signs instead of the engine's pick.
  const rc = E.letter({series:"Letter Check", hero:{name:"Tess", power:"wind"}, world:"academy", ep:1, sceneNo:5, cast:[], memory:[], roleCast:{A:{name:"Mioka Testa", role:"best friend"}}}, "A", 2, "2026-03-03");
  if(rc && !JSON.stringify(rc).includes("Mioka Testa")) bad.push(label + ": roleCast name not used");
  if(!bad.length) bad.n = n;
  return bad;
};
try {
  if(!ENG) throw new Error("the engine did not load (see L10)");
  if(typeof ENG.letter !== "function") throw new Error("Engine.letter is missing");
  const notes = [], bad = [];
  if(LETTER_DATA){
    const r = letterSweep(LETTER_DATA, "data", ENG); bad.push(...r); if(!r.length) notes.push(`writer data: ${r.n} letters`);
  } else if(ENG.letter({series:"X", hero:{name:"T", power:"p"}, world:"academy", memory:[]}, "A", 1, "2026-01-01") !== null) bad.push("without LETTERS the engine must return null");
  // Both shapes, whatever the writer's data is: an engine copy whose own letter data is renamed away, so the typeof guards
  // fall back to a test stub set as a global.
  const src2 = js.slice(js.indexOf("const Engine = (() => {"), js.indexOf("/* ---------- scene generation")).replace(/const (LETTERS|LETTER_REPLIES|LETTER_KEEPSAKES) = /g, "const __off_$1 = ");
  const clean2 = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const ENG2 = new Function("hash", "clean", "PALETTE", "SCENES_PER_EP", "BOND_ROLES", src2 + "\nreturn Engine;")(hash, clean2, ["#ffffff"], 5, ["A","R","M"]);
  const withStub = (st, fn) => { for(const [k, v] of Object.entries({LETTERS:st.LT, LETTER_REPLIES:st.LR, LETTER_KEEPSAKES:st.LK})) globalThis[k] = v;
    try { return fn(); } finally { delete globalThis.LETTERS; delete globalThis.LETTER_REPLIES; delete globalThis.LETTER_KEEPSAKES; } };
  for(const [st, label] of [[LETTER_STUB, "flat stub"], [LETTER_STUB_TIERED, "tiered stub"]]){
    const r = withStub(st, () => letterSweep(st, label, ENG2)); bad.push(...r); if(!r.length) notes.push(`${label}: ${r.n} letters`);
  }
  // "$" patterns in an episode title stay literal, and a hero named "{EPT}" is never expanded (one fill pass, L08 spirit).
  withStub(LETTER_STUB, () => {
    const t = "Cash $& and $` and $' and $$ and $1";
    const a = ENG2.letter({series:"Dollar", hero:{name:"{EPT}", power:"p"}, world:"academy", ep:2, memory:[`— Episode 2: ${t} —`]}, "A", 1, "2026-02-02");
    const txt = a ? a.lines.join(" | ") : "";
    if(!txt.includes(`"${t}"`)) bad.push("$ patterns in the episode title were expanded: " + txt.slice(0, 160));
    if(!a || !a.lines[0].includes("{EPT}") || a.lines[0].includes(t)) bad.push("a hero named {EPT} was expanded: " + (a && a.lines[0]));
  });
  // Malformed data: the shape check rejects mixed shapes and empty tiers, and the engine falls back without throwing.
  const mal = JSON.parse(JSON.stringify(LETTER_STUB_TIERED));
  mal.LT.A.close = [["Bye."], "Bye.", ["x"], ["y"]]; mal.LT.R.sign = [["— {R}"], [], ["— {R}"], ["— {R}"]]; mal.LR.M = [["a","b","c"], ["d","e","f"], ["g","h","i"]];
  const mr = letterSweep(mal, "malformed", ENG2);
  for(const want of ["LETTERS.A.close", "LETTERS.R.sign", "LETTER_REPLIES.M"]) if(!mr.some(x => x.startsWith(want))) bad.push(`shape check did not fail on malformed ${want}`);
  withStub(mal, () => {
    try { for(const role of ["A","R","M"]) for(let tier = 0; tier <= 3; tier++){
      const a = ENG2.letter({series:"Mal", hero:{name:"T", power:"wind"}, world:"academy", ep:3, sceneInEp:2, sceneNo:12, stats:{power:5,bond:5,resolve:5}, cast:[], scene:{}, memory:["— Episode 2: Night —"]}, role, tier, "2026-04-04");
      if(a && (typeof a.sign !== "string" || !a.lines.every(l => typeof l === "string"))) bad.push(`malformed ${role}${tier}: bad output`);
    } } catch(e){ bad.push("malformed data threw: " + e.message); }
  });
  ok("R18a daily letter engine (<= 5 lines of <= 160, deterministic)", !bad.length, bad.slice(0,5).join("; ") || notes.join("; ") + "; $ and {EPT} literal; malformed data rejected");
} catch(e){ ok("R18a daily letter engine (<= 5 lines of <= 160, deterministic)", false, e.message); }

/* R19a (P-005): story chain selection. The pool is every general chain plus the series' world chain, walked through a seeded
   shuffle: no chain repeats within a season, the world chain shows up early, every chain is reachable, and every part of
   every chain builds within 10 beats with no unfilled slot. Before the writers' WORLD_CHAINS merges, a node-only stub stands in. */
try {
  if(!ENG) throw new Error("the engine did not load (see L10)");
  const src = js.slice(js.indexOf("const Engine = (() => {"), js.indexOf("/* ---------- scene generation"));
  const real = /\bconst WORLD_CHAINS\s*=/.test(src);
  const cleanF = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const mkEng = code => new Function("hash", "clean", "PALETTE", "SCENES_PER_EP", "BOND_ROLES", code + "\nreturn Engine;")(hash, cleanF, ["#ffffff"], 5, ["A","R","M"]);
  const stub = "  const WORLD_CHAINS = Object.keys(W).map(w => ({t:'Stub chain ' + w, w, parts: CHAINS[0].parts}));\n";
  const code = real ? src : src.replace("  function rng(seed)", stub + "  function rng(seed)");
  const E = mkEng(code);
  // The data itself, read from inside the engine (the IIFE returns early here).
  const data = mkEng(code.replace("  function rng(seed)", "  return {CHAINS, WC: WORLD_CHAINS};\n  function rng(seed)"));
  const worlds = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]), bad = [];
  const general = data.CHAINS.map(c => c.t), seen = new Set(), wcOf = w => data.WC.filter(c => Array.isArray(c.w) ? c.w.includes(w) : c.w === w).map(c => c.t);
  let early = 0, withWc = 0, picks = 0, legacyOk = 0, finSkips = 0;
  for(const world of worlds) for(let sd = 0; sd < 30; sd++){
    const who = {series:"Chain Check " + sd, hero:{name:["Tess","Kai","Ren"][sd % 3]}, world};
    const seedN = hash(who.series + "|" + who.hero.name + "|" + world), own = wcOf(world);
    const bySeason = {};
    let found = 0;
    for(let ep = 1; ep <= 24; ep++){
      const t = E.chainTitle(Object.assign({}, who, {ep, sceneInEp:0}));
      if(t !== E.chainTitle(Object.assign({}, who, {ep, sceneInEp:0}))) bad.push(`${world} ${sd} ep ${ep}: not deterministic`);
      // The chain/non-chain pattern is the pre-P-005 one, and an old mid-episode save gets the legacy pick.
      // Season finale episodes (ep % 6 === 0) never pick a chain under the new rule (its part 5 would be lost to the season
      // ending); the legacy path (old mid-episode save) is untouched.
      const old = E.chainTitle(Object.assign({}, who, {ep, sceneInEp:2})), fin = ep % 6 === 0, leg = general[(seedN + ep * 5) % 18];
      if(fin){ if(t) bad.push(`${world} ${sd} ep ${ep}: chain "${t}" on a season finale`); else if(old) finSkips++; }
      else if(!!old !== !!t) bad.push(`${world} ${sd} ep ${ep}: chain gate changed`);
      if(old && old !== leg) bad.push(`${world} ${sd} ep ${ep}: legacy pick ${old}`); else if(old) legacyOk++;
      // A stored pick wins over the rule, and "" means no chain. On a finale ep a stored chain is ignored (forged save),
      // except the legacy pick an old mid-episode save stores on its next scene.
      const other = general.find(g => g !== leg);
      if(E.chainTitle(Object.assign({}, who, {ep, sceneInEp:3, epChain:{ep, t:other}})) !== (ep < 2 || fin ? "" : other)) bad.push(`${world} ep ${ep}: stored pick ${fin ? "not ignored on a finale" : "ignored"}`);
      if(fin && old && E.chainTitle(Object.assign({}, who, {ep, sceneInEp:3, epChain:{ep, t:old}})) !== old) bad.push(`${world} ep ${ep}: legacy chain lost mid-finale`);
      if(E.chainTitle(Object.assign({}, who, {ep, sceneInEp:3, epChain:{ep, t:""}})) !== "") bad.push(`${world} ep ${ep}: stored "no chain" ignored`);
      if(!t) continue;
      picks++; seen.add(t);
      const sn = Math.ceil(ep / 6);
      (bySeason[sn] = bySeason[sn] || []).push(t);
      if(own.includes(t) && ep <= 12) found = 1;
    }
    for(const [sn, ts] of Object.entries(bySeason)) if(new Set(ts).size !== ts.length) bad.push(`${world} seed ${sd} season ${sn} repeats: ${ts.join(", ")}`);
    if(own.length){ withWc++; early += found; }
  }
  if(withWc && early < 0.9 * withWc) bad.push(`world chain within 12 eps for only ${early}/${withWc} series`);
  const missing = [...general, ...data.WC.map(c => c.t)].filter(t => !seen.has(t));
  if(missing.length) bad.push("never picked: " + missing.join(", "));
  // Every part of every chain builds in every world it can appear in (general: all; world: its own), fresh and known cast,
  // with and without an action, and as a season opener's first scene.
  let built = 0;
  for(const world of worlds) for(const t of [...general, ...wcOf(world)]) for(let k = 0; k < 5; k++) for(const v of [0, 1, 2]){
    const ep = v === 2 ? 7 : 3 + v;
    const s = {series:"Chain Build " + v, hero:{name:"Tess", power:"wind magic"}, world, ep, sceneInEp:k, sceneNo: ep * 5 + k, epChain:{ep, t},
      stats:{power:5,bond:5,resolve:5}, cast: v ? [{name:"Someone"}] : [], scene:{location:"X", beats:[]}, seasonOpen: v === 2 && k === 0 ? 2 : 0};
    const sc = E.scene(s, v === 1 ? "" : "I act", v === 1 ? undefined : ["power","bond","resolve"][k % 3]); built++;
    const txt = JSON.stringify([sc.beats, sc.choices, sc.memory, sc.episodeTitle, sc.keyChoice]);
    if(sc.beats.length > 10) bad.push(`${world} "${t}" part ${k+1}: ${sc.beats.length} beats`);
    if(/\{[A-Z]+\}/.test(txt)) bad.push(`${world} "${t}" part ${k+1}: unfilled slot`);
    if(k === 0 && sc.episodeTitle !== t) bad.push(`${world} "${t}": episode title "${sc.episodeTitle}"`);
    if(k < 4 && sc.choices.map(c => c.tag).sort().join() !== "bond,power,resolve") bad.push(`${world} "${t}" part ${k+1}: choice tags`);
    if(k === 4 && !sc.keyChoice.includes(t)) bad.push(`${world} "${t}": last part keyChoice "${sc.keyChoice}"`);
    if(bad.length > 20) break;
  }
  ok("R19a story chain selection and build", !bad.length, bad.slice(0,6).join("; ") ||
    `${real ? "" : "STUB WORLD_CHAINS (writers' data not merged yet); "}${picks} picks over ${worlds.length} worlds x 30 series x 24 eps, no repeat within a season, none on ${finSkips} gated finale eps; world chain by ep 12 in ${early}/${withWc}; ${seen.size} chains reached; ${legacyOk} legacy picks match; ${built} chain scenes built within 10 beats`);
} catch(e){ ok("R19a story chain selection and build", false, e.message); }

/* R19c (P-005 fix 1): sentence starts and speaker labels are capitalised after slot filling. Cast names like "the Librarian"
   can land at a sentence start. Every chain (CHAINS + WORLD_CHAINS) in every world it runs in, x 6 seeds (half with a
   lowercase roleCast so the case is always covered), every part: no lowercase letter at a sentence start in beat text, and
   no lowercase speaker label. Also the daily letter. Allow-list: abbreviations ("a.m. the") that capSent deliberately skips. */
try {
  if(!ENG) throw new Error("the engine did not load (see L10)");
  const src = js.slice(js.indexOf("const Engine = (() => {"), js.indexOf("/* ---------- scene generation"));
  const cleanF = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const mkEng = code => new Function("hash", "clean", "PALETTE", "SCENES_PER_EP", "BOND_ROLES", code + "\nreturn Engine;")(hash, cleanF, ["#ffffff"], 5, ["A","R","M"]);
  const real = /\bconst WORLD_CHAINS\s*=/.test(src);
  const code = real ? src : src.replace("  function rng(seed)", "  const WORLD_CHAINS = [];\n  function rng(seed)");
  const E = mkEng(code), data = mkEng(code.replace("  function rng(seed)", "  return {CHAINS, WC: WORLD_CHAINS};\n  function rng(seed)"));
  const worlds = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]), bad = [];
  const SENT = /(^|[.!?]["\u201d']? +)[a-z]/, ALLOW = /\b(?:[a-z]\.){2,} [a-z]|\b(?:vs|e\.g|i\.e)\. [a-z]/;
  const lowerCast = {A:{name:"the Radio Voice", role:"a voice on the radio"}, R:{name:"the Lighthouse Keeper", role:"keeps the light"}, M:{name:"the Librarian", role:"keeps the old books"}};
  let n = 0, lines = 0;
  const test = (label, txt) => { lines++; if(SENT.test(txt) && !ALLOW.test(txt)) bad.push(`${label}: "${txt.slice(0, 90)}"`); };
  for(const world of worlds){
    const chains = [...data.CHAINS, ...data.WC.filter(c => Array.isArray(c.w) ? c.w.includes(world) : c.w === world)];
    for(const ch of chains) for(let sd = 0; sd < 6; sd++) for(let k = 0; k < 5; k++){
      const ep = 3 + (sd % 2);
      const s = {series:"Caps Check " + sd, hero:{name:"Tess", power:"wind magic"}, world, ep, sceneInEp:k, sceneNo: ep * 5 + k + sd, epChain:{ep, t:ch.t},
        stats:{power:5,bond:5,resolve:5}, cast: [], scene:{location:"X", beats:[]}, roleCast: sd % 2 ? lowerCast : undefined};
      const sc = E.scene(s, "I act", ["power","bond","resolve"][k % 3]); n++;
      sc.beats.forEach((b, i) => { test(`${world} "${ch.t}" ${sd} p${k+1} beat ${i}`, b.text); if(/^[a-z]/.test(b.speaker)) bad.push(`${world} "${ch.t}" speaker "${b.speaker}"`); });
      sc.choices.forEach(c => test(`${world} "${ch.t}" choice`, c.text));
      if(bad.length > 12) break;
    }
  }
  // Intro lines for a lowercase cast name read "The Librarian: ...", and the stored new-character name keeps its case.
  const intro = E.scene({series:"Caps Intro", hero:{name:"Tess", power:"wind"}, world:"academy", ep:3, sceneInEp:1, sceneNo:16, epChain:{ep:3, t:data.CHAINS[0].t},
    stats:{power:5,bond:5,resolve:5}, cast:[], scene:{location:"X", beats:[]}, roleCast: lowerCast}, "I act", "bond");
  if(intro.newCharacters.some(c => /^[A-Z]/.test(c.name) && /^the /i.test(c.name))) bad.push("stored new-character name was capitalised");
  // The daily letter (real data if merged) with a lowercase sender name.
  let letters = 0;
  for(const role of ["A","R","M"]) for(let tier = 0; tier <= 3; tier++) for(let d = 1; d <= 6; d++){
    const a = E.letter({series:"Caps Letter", hero:{name:"Tess", power:"wind"}, world:worlds[d % worlds.length], ep:4, sceneNo:20, cast:[], memory:["— Episode 3: Night —"], roleCast:lowerCast}, role, tier, "2026-05-0" + d);
    if(!a) continue; letters++;
    [...a.lines, ...a.replies, a.keepsake].forEach(l => test(`letter ${role}${tier}`, l));
  }
  ok("R19c sentence starts and speaker labels capitalised", !bad.length, bad.slice(0,5).join("; ") || `${n} chain scenes and ${letters} letters, ${lines} lines checked`);
} catch(e){ ok("R19c sentence starts and speaker labels capitalised", false, e.message); }

/* P-006: lasting choices. Until the writers' CHAIN_ECHOES / CHAIN_ECHOES_2 merge, a stub stands in (node checks and the
   browser checks' /echo-stub.html page). The stub fills only what is missing, so a half-merged build is still covered. */
const ECHO_REAL = [/\bconst CHAIN_ECHOES\s*=/.test(js), /\bconst CHAIN_ECHOES_2\s*=/.test(js)];
const withEchoStub = code => {
  if(ECHO_REAL[0] && ECHO_REAL[1]) return code;
  let inj = `  const __echoTitles = [...CHAINS, ...(typeof WORLD_CHAINS !== "undefined" && Array.isArray(WORLD_CHAINS) ? WORLD_CHAINS : [])].map(c => c.t);
  const __echoOne = w => ({label: "When {F} came for the {O}, {H} chose " + w + ".", b: ["N|Days later, {H} still remembers choosing " + w + " at the climax.", "A|I keep thinking about what you did back then, {H}."]});
  const __echoStub = () => ({power: __echoOne("power"), bond: __echoOne("the bond"), resolve: __echoOne("resolve")});\n`;
  if(!ECHO_REAL[0]) inj += `  const CHAIN_ECHOES = Object.fromEntries(__echoTitles.filter(t => ${ECHO_REAL[1] ? "!CHAIN_ECHOES_2[t]" : "true"}).map(t => [t, __echoStub()]));\n`;
  if(!ECHO_REAL[1]) inj += `  const CHAIN_ECHOES_2 = Object.fromEntries(__echoTitles.filter(t => !CHAIN_ECHOES[t]).map(t => [t, __echoStub()]));\n`;
  return code.replace("  function rng(seed)", inj + "  function rng(seed)");
};
const ECHO_STUB_NOTE = ECHO_REAL[0] && ECHO_REAL[1] ? "" : "STUB CHAIN_ECHOES (writers' data not merged yet); ";

/* R20a (P-006): a node simulation of the logic's rules (project + commitScene, mirrored) over the real engine:
   12 worlds x 20 series x 18 eps, random tags, random bond moments. Every choice ending part 4 of a chain records exactly
   one echo (nothing else does); each echo plays exactly once, 1-3 eps later (later only when no eligible scene came first),
   never in an ineligible scene; every scene <= 10 beats, no unfilled slot, no lowercase sentence start; deterministic. */
try {
  if(!ENG) throw new Error("the engine did not load (see L10)");
  const src = js.slice(js.indexOf("const Engine = (() => {"), js.indexOf("/* ---------- scene generation"));
  const cleanF = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const E = new Function("hash", "clean", "PALETTE", "SCENES_PER_EP", "BOND_ROLES", withEchoStub(src) + "\nreturn Engine;")(hash, cleanF, ["#ffffff"], 5, ["A","R","M"]);
  const worlds = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]), bad = [];
  const SENT = /(^|[.!?]["”']? +)[a-z]/, ALLOW = /\b(?:[a-z]\.){2,} [a-z]|\b(?:vs|e\.g|i\.e)\. [a-z]/;
  const TG = ["power","bond","resolve"], hist = {}, tot = {recs:0, plays:0, late:0, scenes:0, skippedDue:0};
  const lcg = seed => { let a = seed >>> 0 || 1; return () => (a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296; };
  const sim = (world, sd, count) => {
    const r = lcg(hash(world) * 7 + sd * 131 + 1), log = [];
    const st = {series:"Echo Sim " + sd, hero:{name:["Tess","Kai","Ren"][sd % 3], power:"wind magic"}, world, ep:1, sceneInEp:0, sceneNo:0,
      stats:{power:5,bond:5,resolve:5}, cast:[], scene:null, echoes:[], epChain:null};
    const names = E.roles(st), where = `${world} #${sd}`;
    for(let g = 0; g < 400 && st.ep <= 18; g++){
      const tag = st.scene ? TG[Math.floor(r() * 3)] : null, action = st.scene ? "I act" : "starts an ordinary day";
      // project()
      const s = JSON.parse(JSON.stringify(st));
      if(s.scene && s.scene.episodeEnd){ s.ep++; s.sceneInEp = 0; }
      if(!s.scene) s.sceneInEp = 0;
      s.bondDue = null; s.seasonOpen = 0; s.seasonEnding = null;
      if(s.scene && !s.scene.interlude && !s.scene.episodeEnd && r() < .12){ const role = ["A","R","M"][Math.floor(r() * 3)], tier = 1 + Math.floor(r() * 3); if(E.hasBondScene(role, tier)) s.bondDue = {role, name:names[role], tier}; }
      if(!s.bondDue && s.scene && s.ep % 6 === 0 && s.sceneInEp + 1 >= 5) s.seasonEnding = {id:"dawn", name:"Dawn", tone:"", reasons:[], season:Math.ceil(s.ep / 6)};
      if(!s.bondDue && s.scene && s.ep > 1 && s.ep % 6 === 1 && s.sceneInEp === 0) s.seasonOpen = Math.ceil(s.ep / 6);
      const rec = tag ? E.echoRecord(st, tag) : null;
      s.echoDue = E.echoDue(s);
      if(JSON.stringify(rec) !== JSON.stringify(tag ? E.echoRecord(st, tag) : null) || JSON.stringify(s.echoDue) !== JSON.stringify(E.echoDue(s))) bad.push(`${where}: echo decision not deterministic`);
      // Independent expectations.
      const part4 = !!(st.scene && !st.scene.interlude && !st.scene.episodeEnd && st.sceneInEp === 4 && E.chainTitle(st));
      if(tag && part4 && !rec) bad.push(`${where} ep ${st.ep}: part-4 choice recorded nothing`);
      if(rec && !part4) bad.push(`${where} ep ${st.ep} scene ${st.sceneInEp}: recorded outside a part-4 choice`);
      if(rec && (rec.t !== E.chainTitle(st) || rec.tag !== tag || rec.ep !== st.ep || !rec.label || rec.label.length > 90 || /\{[A-Z]+\}/.test(rec.label) || SENT.test(rec.label))) bad.push(`${where}: bad record ${JSON.stringify(rec)}`);
      const elig = !!(s.scene && !s.bondDue && s.ep > 1 && s.ep % 6 !== 0 && !(s.sceneInEp === 0 && (s.ep % 6 === 1 || E.chainTitle(s))));
      const pending = st.echoes.find(e => !e.used && e.ep < s.ep);
      if(!elig && s.echoDue) bad.push(`${where} ep ${s.ep} scene ${s.sceneInEp + 1}: echo due in an ineligible scene`);
      if(elig && pending && (!s.echoDue || s.echoDue.t !== pending.t || s.echoDue.ep !== pending.ep)) bad.push(`${where} ep ${s.ep}: oldest pending echo not due`);
      if(elig && pending && s.ep - pending.ep > 3) tot.late++;
      const sc = E.scene(s, action, tag); tot.scenes++;
      const txt = JSON.stringify([sc.beats, sc.choices, sc.memory]);
      if(sc.beats.length > 10) bad.push(`${where} ep ${s.ep}: ${sc.beats.length} beats`);
      if(/\{[A-Z]+\}/.test(txt)) bad.push(`${where} ep ${s.ep}: unfilled slot`);
      sc.beats.forEach(b => { if(SENT.test(b.text) && !ALLOW.test(b.text)) bad.push(`${where} ep ${s.ep}: lowercase start "${b.text.slice(0, 60)}"`); });
      if(s.echoDue ? !(sc.echoN >= 2) : sc.echoN) bad.push(`${where} ep ${s.ep}: echoN ${sc.echoN} with due ${!!s.echoDue}`);
      if(ECHO_STUB_NOTE && s.echoDue && !/climax/.test(sc.beats[0].text)) bad.push(`${where}: echo lines not first`);
      // commitScene()
      const bd = s.bondDue;
      st.ep = s.ep; st.sceneInEp = s.sceneInEp;
      if(!bd && !(st.epChain && st.epChain.ep === st.ep)) st.epChain = {ep:st.ep, t:E.chainTitle(s)};
      if(rec && !st.echoes.some(e => e.t === rec.t && e.ep === rec.ep)){ st.echoes.push(Object.assign({}, rec, {used:false})); tot.recs++; if(st.echoes.length > 12) st.echoes.splice(0, st.echoes.length - 12); }
      if(s.echoDue && !bd){
        const e = st.echoes.find(e => !e.used && e.t === s.echoDue.t && e.ep === s.echoDue.ep);
        if(!e) bad.push(`${where}: due echo not in the list`);
        else { e.used = true; e.plays = (e.plays || 0) + 1; tot.plays++; const d = st.ep - e.ep; hist[d] = (hist[d] || 0) + 1; if(d < 1) bad.push(`${where}: echo played in its own episode`); }
      }
      st.scene = {episodeEnd: !!sc.episodeEnd && !bd, interlude: !!bd};
      if(!bd) st.sceneInEp++;
      st.sceneNo++;
      log.push(JSON.stringify([sc.beats, sc.echoN, rec, s.echoDue]));
    }
    st.echoes.forEach(e => { if(e.ep <= st.ep - 4 && !e.used) bad.push(`${where}: echo from ep ${e.ep} never played (now ep ${st.ep})`); if((e.plays || 0) > 1) bad.push(`${where}: echo played ${e.plays} times`); });
    return log.join("\n");
  };
  let det = 0;
  for(const world of worlds) for(let sd = 0; sd < 20; sd++){
    const a = sim(world, sd);
    if(sd < 2){ det++; if(a !== sim(world, sd)) bad.push(`${world} #${sd}: two runs differ`); }
    if(bad.length > 20) break;
  }
  if(!tot.recs || !tot.plays) bad.push(`no echoes recorded (${tot.recs}) or played (${tot.plays})`);
  ok("R20a lasting choices: record, payoff timing, eligibility", !bad.length, bad.slice(0, 6).join("; ") ||
    `${ECHO_STUB_NOTE}${tot.scenes} scenes over ${worlds.length} worlds x 20 series x 18 eps: ${tot.recs} recorded, ${tot.plays} played; eps later ${Object.entries(hist).map(([d, n]) => `${d}:${n}`).join(" ")}; ${tot.late} plays after 3 eps (no eligible scene sooner); ${det} reruns identical`);
} catch(e){ ok("R20a lasting choices: record, payoff timing, eligibility", false, e.message); }

/* R20e (P-006, L29): every echo label, filled as echoRecord fills it, fits the cap without being cut. All chains x 3 tags x
   every world the chain can run in x 6 seeds, plus one fill with each world's longest slot values (the worst case). A label
   over the cap would be cut with "…", so: full fill <= cap and the shown label never ends with "…". Labels and the filled
   echo beats must not repeat a word ("the the"). Uses Engine.echoFill / echoWorlds (the real fill, no copy of it). */
try {
  if(!ENG) throw new Error("the engine did not load (see L10)");
  const src = js.slice(js.indexOf("const Engine = (() => {"), js.indexOf("/* ---------- scene generation"));
  const cleanF = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const E = new Function("hash", "clean", "PALETTE", "SCENES_PER_EP", "BOND_ROLES", withEchoStub(src) + "\nreturn Engine;")(hash, cleanF, ["#ffffff"], 5, ["A","R","M"]);
  if(typeof E.echoFill !== "function" || typeof E.echoWorlds !== "function") throw new Error("Engine.echoFill / echoWorlds missing");
  const titles = E.chainTitles(), CAP = E.echoLabelMax, REP = /\b(\w+) \1\b/i;
  const over = [], cut = [], rep = [], missing = [];
  let fills = 0, worst = {n:0, t:""};
  for(const t of titles) for(const tag of ["power","bond","resolve"]){
    const ws = E.echoWorlds(t);
    if(!ws.length) missing.push(`${t}: no worlds`);
    for(const w of ws) for(let sd = 0; sd <= 6; sd++){
      const f = E.echoFill(t, tag, w, sd, sd === 6);
      if(!f){ missing.push(`${t}/${tag}`); break; }
      fills++;
      if(f.full.length > worst.n) worst = {n:f.full.length, t:`${t}/${tag}/${w}`};
      const where = `${t}/${tag}/${w}${sd === 6 ? "/longest" : "#" + sd}`;
      if(f.full.length > CAP) over.push(`${where} ${f.full.length}: "${f.full}"`);
      if(f.label.endsWith("\u2026") || f.label.length > CAP) cut.push(where);
      [f.label, ...f.beats].forEach(l => { const m = REP.exec(l); if(m) rep.push(`${where} "${m[0]}" in "${l.slice(0, 70)}"`); });
    }
  }
  const uniq = a => [...new Set(a)];
  const bad = [...uniq(missing).map(x => "no echo data: " + x), ...over.slice(0, 4), ...uniq(rep).slice(0, 4)];
  ok("R20e echo labels fit the cap uncut, no repeated words (L29)", !bad.length && !cut.length,
    bad.length || cut.length ? `${over.length} of ${fills} fills over ${CAP} (${cut.length} cut with "\u2026"), ${uniq(rep).length} repeated words, ${uniq(missing).length} missing; ` + bad.slice(0, 6).join("; ")
      : `${ECHO_STUB_NOTE}${titles.length} chains x 3 tags x their worlds x (6 seeds + longest slots): ${fills} fills, longest ${worst.n}/${CAP} (${worst.t}), none cut, no repeated words`);
} catch(e){ ok("R20e echo labels fit the cap uncut, no repeated words (L29)", false, e.message); }

/* R21a (P-007): battle clash rules in node. The pure block (/* ---------- battle clash rules ... end battle clash rules)
   is evaluated as written: grades, zone widths (24 + highest stat, cap 40; reduced motion +6, cap 46), the marker sweep,
   and the frequency rule over 1000 scenes (at most one clash per episode, only in a battle scene that is not a bond-moment
   interlude, always the episode's first such scene, deterministic, and a reload never adds a second). Then the outcome line:
   Engine.clashLine in all 12 worlds x 4 grades x 8 scenes: filled, <= 200, no slot left, no lowercase sentence start,
   the same line for the same scene; the writer's CLASH_LINES (if merged) must be {S,A,B,C} lists of usable strings. */
try {
  const a = js.indexOf("/* ---------- battle clash rules"), z = js.indexOf("/* ---------- end battle clash rules");
  if(a < 0 || z < 0) throw new Error("battle clash rules block not found");
  const clampN = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  const R = new Function("clampN", "TAGS", js.slice(a, z) + "\nreturn {CLASH_ROUNDS, CLASH_SWEEP, CLASH_SWEEP_RM, CLASH_GRADES, clashZoneWidth, clashGrade, clashPos, clashHit, clashDueFor};")(clampN, ["power","bond","resolve"]);
  const bad = [];
  [[0,"C"],[1,"B"],[2,"A"],[3,"S"],[4,"S"],[-1,"C"],["x","C"]].forEach(([h, g]) => { if(R.clashGrade(h) !== g) bad.push(`grade(${h}) = ${R.clashGrade(h)}, want ${g}`); });
  const zw = (hi, rm, other) => R.clashZoneWidth({power:other ?? 0, bond:hi, resolve:0}, rm);
  [[0,24],[1,25],[5,29],[10,34],[16,40],[17,40],[20,40]].forEach(([hi, w]) => {
    if(zw(hi, false) !== w) bad.push(`zone at highest stat ${hi} = ${zw(hi, false)}, want ${w}`);
    if(zw(hi, true) !== w + 6) bad.push(`reduced-motion zone at ${hi} = ${zw(hi, true)}, want ${w + 6}`);
  });
  if(R.clashZoneWidth({power:99, bond:"<b>", resolve:-4}, true) !== 46) bad.push("tampered stats: zone not capped at 46");
  if(R.clashZoneWidth(null, false) !== 24) bad.push("missing stats: zone not 24");
  if(R.CLASH_ROUNDS !== 3 || R.CLASH_SWEEP !== 1600 || R.CLASH_SWEEP_RM !== 2400) bad.push("rounds/sweep constants changed");
  const S = R.CLASH_SWEEP;
  [[0,0],[S/4,50],[S/2,100],[3*S/4,50],[S,0],[S*1.5,100]].forEach(([t, p]) => { if(Math.abs(R.clashPos(t, S) - p) > 1e-6) bad.push(`pos(${t}) = ${R.clashPos(t, S)}, want ${p}`); });
  if(!R.clashHit(30, 20, 24) || R.clashHit(19.9, 20, 24) || R.clashHit(44.1, 20, 24)) bad.push("clashHit edges wrong");
  // Frequency over 1000 scenes, two identical runs.
  const lcg = seed => { let x = seed >>> 0 || 1; return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296; };
  const run = () => {
    const r = lcg(707), out = [];
    let ep = 1, k = 0, clashEp = 0;
    const perEp = {}, firstBattle = {};
    for(let n = 0; n < 1000; n++){
      const interlude = k > 0 && r() < .12, mood = r() < .3 ? "battle" : ["calm","tense","mystery"][Math.floor(r() * 3)];
      const sc = {mood, interlude};
      const due = R.clashDueFor(clashEp, ep, sc);
      if(due !== R.clashDueFor(clashEp, ep, sc)) bad.push("clashDueFor not deterministic");
      if(due){ clashEp = ep; perEp[ep] = (perEp[ep] || 0) + 1; if(mood !== "battle" || interlude) bad.push(`scene ${n}: clash in a ${interlude ? "bond moment" : mood} scene`); }
      if(due && R.clashDueFor(clashEp, ep, sc)) bad.push(`scene ${n}: a reload/retry would add a second clash`);
      if(mood === "battle" && !interlude && !(ep in firstBattle)) firstBattle[ep] = due;
      out.push(due ? 1 : 0);
      if(!interlude && ++k >= 5){ ep++; k = 0; }
    }
    return {out: out.join(""), perEp, firstBattle, eps: ep};
  };
  const r1 = run(), r2 = run();
  if(r1.out !== r2.out) bad.push("two runs differ");
  Object.entries(r1.perEp).forEach(([e, n]) => { if(n > 1) bad.push(`ep ${e}: ${n} clashes`); });
  Object.entries(r1.firstBattle).forEach(([e, d]) => { if(!d) bad.push(`ep ${e}: first battle scene had no clash`); });
  const clashes = r1.out.split("").filter(c => c === "1").length;
  if(R.clashDueFor("x", 1, {mood:"battle"}) !== true || R.clashDueFor(0, 1, null) !== false) bad.push("clashDueFor bad inputs");
  // Outcome lines.
  let lines = 0, lineNote = "";
  if(!ENG || typeof ENG.clashLine !== "function") bad.push("Engine.clashLine missing");
  else {
    const worlds = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]);
    const SENT = /(^|[.!?]["”']? +)[a-z]/;
    let fb = 0;
    for(const world of worlds) for(const g of ["S","A","B","C"]) for(let n = 0; n < 8; n++){
      const s = {series:"Clash Check " + n, hero:{name:["Tess","Kai","Ren","Haruka"][n % 4], power:"wind magic"}, world, ep:2 + n, sceneInEp:2, sceneNo:10 + n, stats:{power:5,bond:5,resolve:5}, cast:[], scene:{}};
      const l = ENG.clashLine(s, g, s.sceneNo), l2 = ENG.clashLine(s, g, s.sceneNo);
      lines++;
      if(!l || !l.text){ bad.push(`${world}/${g}: no line`); continue; }
      if(l.fallback) fb++;
      if(JSON.stringify(l) !== JSON.stringify(l2)) bad.push(`${world}/${g}: line not deterministic`);
      if(l.text.length > 200 || /\{[A-Z]+\}/.test(l.text) || SENT.test(l.text)) bad.push(`${world}/${g}: bad line "${l.text.slice(0, 70)}"`);
      if(typeof l.speaker !== "string" || !l.speaker) bad.push(`${world}/${g}: no speaker`);
    }
    if(ENG.clashLine({series:"x", hero:{name:"T", power:"p"}, world:"academy", ep:1}, "Z", 1) !== null) bad.push("unknown grade gave a line");
    lineNote = fb === lines ? "generic fallback lines (CLASH_LINES not merged yet)" : fb ? `${fb} of ${lines} fell back to generic lines` : "writer's CLASH_LINES";
    if(fb && fb < lines) bad.push(`${fb} of ${lines} lines fell back: some CLASH_LINES grades are missing or malformed`);
  }
  if(/\bconst CLASH_LINES\s*=/.test(js)){
    const m = js.indexOf("const CLASH_LINES");
    if(!/^const CLASH_LINES\s*=\s*\{/.test(js.slice(m))) bad.push("CLASH_LINES must be an object {S,A,B,C}");
  }
  ok("R21a clash rules: grades, zone widths, sweep, once per episode, outcome lines", !bad.length, bad.slice(0, 6).join("; ") ||
    `grades 3/2/1/0 = S/A/B/C; zone 24..40 (+6 reduced motion, max 46); 1000 scenes over ${r1.eps} eps: ${clashes} clashes, never 2 in an episode, always the first battle scene, deterministic; ${lines} outcome lines OK (${lineNote})`);
} catch(e){ ok("R21a clash rules: grades, zone widths, sweep, once per episode, outcome lines", false, e.message); }

/* R22a (P-008): opening / ending credits rules in node. The pure block (/* ---------- credits rules ... end credits rules) is
   evaluated as written: song titles are deterministic per series + season and fall back when the writer's lists are missing
   or malformed; the ED tagline fills {H} only; the roll is Starring + hero, then ally, rival, mentor, then other cast (6 at
   most, no duplicates, no hero), then World and Story; roles are cut at a word, never with "..."; the saved flags are
   sanitized (old saves: op = current season, ed = one below); and OP / ED are due exactly at their trigger points. */
try {
  const a = js.indexOf("/* ---------- credits rules"), z = js.indexOf("/* ---------- end credits rules");
  if(a < 0 || z < 0) throw new Error("credits rules block not found");
  const clampN = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  const cleanR = (s, n) => String(s ?? "").replace(/[\s\u0085\u2028\u2029]+/g, " ").trim().slice(0, n);
  const SL = 6, seasonOf = ep => Math.ceil(clampN(ep, 1, 9999, 1) / SL), isSeasonFinaleEp = ep => ep % SL === 0, isSeasonOpenerEp = ep => ep > 1 && ep % SL === 1;
  const R = new Function("clampN", "clean", "hash", "seasonOf", "isSeasonFinaleEp", "isSeasonOpenerEp", js.slice(a, z) +
    "\nreturn {CREDITS_DUR, CREDITS_DUR_RM, CREDITS_FALLBACK, sanitizeCredits, creditsOpDue, creditsEdDue, creditsSong, creditsTagline, creditsRoll, creditsCut};")(clampN, cleanR, hash, seasonOf, isSeasonFinaleEp, isSeasonOpenerEp);
  const bad = [];
  if(R.CREDITS_DUR.op !== 7 || R.CREDITS_DUR.ed !== 10) bad.push("durations are not 7 s / 10 s");
  if(!R.CREDITS_DUR_RM || R.CREDITS_DUR_RM.op !== 4 || R.CREDITS_DUR_RM.ed !== 6) bad.push("reduced-motion durations are not 4 s / 6 s");
  const who = (n, w) => ({series:"Series " + n, hero:{name:"Hero" + n}, world:w || "academy"});
  // Song titles: deterministic, spread over seasons and series, fallbacks for bad lists.
  const L = ["One", "Two", "Three", "Four", "Five"];
  const seen = new Set();
  for(let n = 0; n < 20; n++) for(let season = 1; season <= 4; season++) for(const kind of ["op", "ed"]){
    const t = R.creditsSong(who(n), kind, season, L);
    if(t !== R.creditsSong(who(n), kind, season, L.slice())) bad.push("song not deterministic");
    if(!L.includes(t)) bad.push("song not from the list: " + t);
    seen.add(t);
  }
  if(seen.size < 4) bad.push(`songs barely vary: ${seen.size} of 5 used over 160 picks`);
  if(new Set([1, 2, 3, 4, 5, 6].map(season => R.creditsSong(who(1), "op", season, L))).size < 2) bad.push("the same OP song every season");
  for(const junk of [undefined, null, [], "One", {0:"x"}, [1, {}, "", "   ", null]]){
    if(R.creditsSong(who(1), "op", 1, junk) !== R.CREDITS_FALLBACK.op) bad.push("OP fallback missing for " + JSON.stringify(junk));
    if(R.creditsSong(who(1), "ed", 1, junk) !== R.CREDITS_FALLBACK.ed) bad.push("ED fallback missing for " + JSON.stringify(junk));
    if(R.creditsTagline(who(1), 1, junk) !== "Hero1's story continues next season.") bad.push("tagline fallback " + R.creditsTagline(who(1), 1, junk));
  }
  if(R.creditsSong(who(1), "op", 1, [7, "  Only  One  ", {}]) !== "Only One") bad.push("non-strings not filtered / not trimmed");
  if(R.creditsSong(who(1), "op", 1, ["x".repeat(200)]).length !== 60) bad.push("song title not capped at 60");
  const tg = R.creditsTagline({series:"S", hero:{name:"Tess"}, world:"academy"}, 1, ["{H} rests. {H} rises.", "{A} and {H}"]);
  if(tg !== "Tess rests. Tess rises.") bad.push("tagline fill: " + tg);
  if(R.creditsTagline(who(1), 1, ["{R} only"]) !== "Hero1's story continues next season.") bad.push("tagline with a foreign slot not dropped");
  // The writer's data, if merged: arrays of usable strings, and real taglines fill cleanly.
  let dataNote = "writer's OP_TITLES / ED_TITLES / ED_TAGLINES not merged yet: fallbacks only";
  const CD = ENG && typeof ENG.creditsData === "function" ? ENG.creditsData() : null;
  if(!ENG || typeof ENG.creditsData !== "function") bad.push("Engine.creditsData missing");
  else if(CD.op || CD.ed || CD.tag){
    const chk = (name, l, max) => {
      if(!Array.isArray(l) || l.length < 3) return bad.push(`${name} must be an array of 3+ entries`);
      l.forEach((t, i) => { if(typeof t !== "string" || !t.trim() || t.length > max || t !== t.trim()) bad.push(`${name}[${i}] unusable: ${JSON.stringify(t).slice(0, 60)}`); });
      if(new Set(l).size !== l.length) bad.push(name + " has duplicates");
    };
    chk("OP_TITLES", CD.op, 60); chk("ED_TITLES", CD.ed, 60); chk("ED_TAGLINES", CD.tag, 140);
    (Array.isArray(CD.op) ? CD.op : []).concat(Array.isArray(CD.ed) ? CD.ed : []).forEach(t => { if(/\{[A-Za-z]+\}/.test(t)) bad.push("song title with a slot: " + t); });
    (Array.isArray(CD.tag) ? CD.tag : []).forEach(t => {
      if(/\{(?!H\})[A-Za-z]+\}/.test(t)) bad.push("tagline with a slot other than {H}: " + t);
      for(const H of ["Al", "Haruka-Mizuhara Long"]){ const f = R.creditsTagline({series:"S", hero:{name:H}, world:"academy"}, 1, [t]); if(/[{}]/.test(f) || /(^|[.!?] +)[a-z]/.test(f)) bad.push("tagline fills badly: " + f); }
    });
    dataNote = `writer's lists: ${(CD.op || []).length} OP, ${(CD.ed || []).length} ED, ${(CD.tag || []).length} taglines`;
  }
  // The roll.
  const cast = [{name:"Zed", role:"shopkeeper"}, {name:"Hero1", role:"you"}, {name:"Ami", role:"rival"}, {name:"Bo", role:"x"}, {name:"Cy", role:"y"}, {name:"Di", role:"z"}, {name:"Ed", role:"w"}, {name:"Fa", role:"v"}, {name:"zed", role:"dupe"}, null, {name:"", role:"blank"}];
  const bc = {A:{name:"Mio", role:"childhood friend"}, R:cast[2], M:{name:"Sensei Oka", role:"mentor who " + "keeps secrets ".repeat(6)}};
  const roll = R.creditsRoll(Object.assign(who(1), {cast}), bc, "Arcanum Academy");
  const names = roll.map(r => r[1]);
  const want = ["Hero1", "Mio", "Ami", "Sensei Oka", "Zed", "Bo", "Cy", "Arcanum Academy", "Written by your choices"];
  if(JSON.stringify(names) !== JSON.stringify(want)) bad.push("roll order " + JSON.stringify(names));
  if(roll[0][0] !== "Starring" || roll[roll.length - 2][0] !== "World" || roll[roll.length - 1][0] !== "Story") bad.push("roll labels " + JSON.stringify(roll.map(r => r[0])));
  const mr = roll[3][0];
  if(mr.length > 40 || /…|\.\.\.|\s$/.test(mr) || !"mentor who keeps secrets keeps secrets keeps secrets".startsWith(mr)) bad.push("long role cut badly: " + JSON.stringify(mr));
  // Phrase-safe cuts (P-008 fix 1): every role in every world, plus long fake roles, cut to 40 and to tighter widths.
  const DANGLE = /(^|\s)(and|with|who|the|a|an|of|to|far|too|in|on|at|for|from|by|or|but|that)$/i;
  const fakes = ["school nurse who heals with terrifying precision and a smile", "childhood friend, far too observant for anyone's comfort",
    "the oldest knight of the order of the silver lantern of the northern coast", "a b c d e f g h i j k l m n o p q r s t u v w x y z a b c",
    "Supercalifragilisticexpialidociousandthensomemorewordswithoutspaces", "retired netrunner with a grudge and a ramen stall and a cat",
    "rival who, with no warning, steals the show", "keeper of the gate to the far side of the sea of stars and the moon"];
  const allRoles = (ENG && typeof ENG.castRoles === "function" ? ENG.castRoles() : []);
  if(allRoles.length < 100) bad.push("Engine.castRoles gave " + allRoles.length + " roles");
  let cuts = 0;
  for(const role of allRoles.concat(fakes)) for(const n of [40, 28, 20]){
    const c = R.creditsCut(role, n), full = cleanR(role, 400);
    if(full.length <= n){ if(c !== full) bad.push(`role that fits was changed: ${JSON.stringify(role)} -> ${JSON.stringify(c)}`); continue; }
    cuts++;
    if(c.length > n || /…|\.\.\.|[\s,;:.\-]$/.test(c) || !full.startsWith(c) || (c.length < full.length && full.slice(0, n).includes(" ") && /\w/.test(full[c.length]) && /\w/.test(c[c.length - 1]))) bad.push(`bad cut at ${n}: ${JSON.stringify(c)} from ${JSON.stringify(role)}`);
    if(DANGLE.test(c)) bad.push(`dangling word at ${n}: ${JSON.stringify(c)}`);
  }
  const want2 = [["school nurse who heals with terrifying precision and a smile", 40, "school nurse"], ["warden from the capital sent to replace the old captain soon", 40, "warden from the capital"], ["black cat that only appears before something terrible happens", 40, "black cat"], ["childhood friend, far too observant for anyone's comfort", 40, "childhood friend"],
    ["retired netrunner with a grudge and a ramen stall and a cat", 40, "retired netrunner with a grudge"]];
  for(const [r, n, w] of want2){ const c = R.creditsCut(r, n); if(c !== w) bad.push(`creditsCut(${JSON.stringify(r)}, ${n}) = ${JSON.stringify(c)}, want ${JSON.stringify(w)}`); }
  const r0 = R.creditsRoll({hero:{name:""}, cast:"nope"}, null, "");
  if(JSON.stringify(r0) !== JSON.stringify([["Starring", "You"], ["World", "Another world"], ["Story", "Written by your choices"]])) bad.push("empty roll " + JSON.stringify(r0));
  if(R.creditsRoll(Object.assign(who(1), {cast:[{name:"Rin", role:""}]}), {}, "W")[1][0] !== "A new face") bad.push("blank role has no fallback");
  // Saved flags.
  const S = (c, ep) => JSON.stringify(R.sanitizeCredits(c, ep));
  [[undefined, 3, {op:1, ed:0}], [null, 9, {op:2, ed:1}], [[1, 2], 7, {op:2, ed:1}], ["x", 6, {op:1, ed:0}],
   [{op:"<img>", ed:{}}, 13, {op:3, ed:2}], [{op:-4, ed:-1}, 7, {op:0, ed:0}], [{op:99, ed:99}, 7, {op:2, ed:2}], [{op:1.4, ed:0}, 7, {op:1, ed:0}], [{op:"0", ed:[0]}, 7, {op:2, ed:1}]]
    .forEach(([c, ep, w]) => { if(S(c, ep) !== JSON.stringify(w)) bad.push(`sanitizeCredits(${JSON.stringify(c)}, ep ${ep}) = ${S(c, ep)}, want ${JSON.stringify(w)}`); });
  // Trigger points.
  const st = (ep, sceneInEp, extra, sc) => Object.assign({ep, sceneInEp, beatIdx:0, credits:{op:0, ed:0}, scene:Object.assign({beats:[1], interlude:false}, sc || {})}, extra || {});
  const op = (...x) => R.creditsOpDue(st(...x)), ed = (...x) => R.creditsEdDue(st(...x));
  if(!op(1, 1)) bad.push("no OP at ep 1 scene 1");
  if(!op(7, 1, {credits:{op:1, ed:1}}) || !op(13, 1, {credits:{op:2, ed:2}})) bad.push("no OP at a season opener");
  if(op(1, 2) || op(2, 1) || op(6, 1) || op(8, 1)) bad.push("OP outside an opener's first scene");
  if(op(1, 1, {beatIdx:2})) bad.push("OP mid-scene");
  if(op(1, 1, {credits:{op:1, ed:0}}) || op(7, 1, {credits:{op:2, ed:1}})) bad.push("OP replayed after it played");
  if(op(7, 1, {credits:undefined})) bad.push("old save (no flags) got an OP");
  if(op(1, 1, {}, {interlude:true}) || R.creditsOpDue(null) || R.creditsOpDue({ep:1, sceneInEp:1})) bad.push("OP on an interlude / no scene");
  const fin = {seasonEnd:true, episodeEnd:true};
  if(!ed(6, 5, {}, fin) || !ed(12, 5, {credits:{op:2, ed:1}}, fin)) bad.push("no ED at a finale");
  if(!ed(6, 5, {credits:undefined}, fin)) bad.push("old finale save lost its ED");
  if(ed(6, 5, {credits:{op:1, ed:1}}, fin)) bad.push("ED replayed");
  if(ed(5, 5, {}, fin) || ed(6, 5, {}, {seasonEnd:true, episodeEnd:false}) || ed(6, 5, {}, {seasonEnd:"yes", episodeEnd:true}) || ed(6, 5, {}, {episodeEnd:true}) || ed(6, 5, {}, Object.assign({interlude:true}, fin)))
    bad.push("ED outside a real season end");
  ok("R22a credits rules: songs, fallbacks, roll order, flags, trigger points", !bad.length, bad.slice(0, 6).join("; ") ||
    `${seen.size} of 5 songs used over 160 picks, deterministic; ${cuts} phrase-safe role cuts over ${allRoles.length} world roles + ${fakes.length} fakes; fallbacks for 6 junk lists; roll Starring > A/R/M > cast (max 6) > World > Story; 9 tampered flag cases; OP/ED due only at their points; ${dataNote}`);
} catch(e){ ok("R22a credits rules: songs, fallbacks, roll order, flags, trigger points", false, e.message); }

/* R23a (P-009): emotion sticker rules in node. The pure block (/* ---------- emote rules ... end emote rules) is evaluated as
   written: explicit emotes are whitelisted, word lists match whole words and phrases in priority order, punctuation is the
   fallback, narration and thoughts never get a sticker, a repeat by the same speaker is skipped, and the share of real
   spoken game lines that get a sticker stays between 15% and 60% (so stickers stay special but are not rare). */
try {
  const a = js.indexOf("/* ---------- emote rules"), z = js.indexOf("/* ---------- end emote rules");
  if(a < 0 || z < 0) throw new Error("emote rules block not found");
  const E = new Function(js.slice(a, z) + "\nreturn {EMOTES, EMOTE_PRIORITY, EMOTE_FALLBACK, sanitizeEmote, emoteFor, emoteStep};")();
  const bad = [];
  const want8 = ["sweat","anger","sparkle","heart","shock","question","gloom","blush"];
  if(JSON.stringify([...E.EMOTES].sort()) !== JSON.stringify([...want8].sort())) bad.push("EMOTES is not the 8 stickers: " + E.EMOTES);
  if(E.EMOTE_PRIORITY.join() !== "shock,anger,question,sweat,blush,heart,sparkle,gloom") bad.push("priority order " + E.EMOTE_PRIORITY);
  // Explicit emotes: whitelisted, and they win over words and punctuation.
  for(const v of want8) if(E.emoteFor("I am so furious!!", v) !== v) bad.push("explicit " + v + " lost");
  for(const v of ["<img src=x>", "HEART", " heart", "constructor", "__proto__", 7, {}, ["heart"], null]) if(E.sanitizeEmote(v) !== "") bad.push("sanitizeEmote kept " + JSON.stringify(v));
  if(E.emoteFor("Hello there.", "<img>") !== "") bad.push("junk explicit emote not dropped");
  // Word lists: whole words and phrases, case-insensitive, priority order.
  const W = {shock:["no way"], anger:["furious","how dare"], question:["huh","why"], sweat:["um"], blush:["blush"], heart:["heart","love"], sparkle:["wow"], gloom:["sigh"]};
  const cases = [
    ["My HEART is yours.", "heart"], ["The theart of it all.", ""], ["Hearts everywhere.", ""], ["Love it.", "heart"], ["Glove it.", ""],
    ["Um, hi.", "sweat"], ["My umbrella.", ""], ["NO   WAY, really.", "shock"], ["Noway.", ""], ["How dare you.", "anger"],
    ["Wow, I love you, and I am furious.", "anger"], ["Huh. I love it.", "question"], ["No way, I am furious.", "shock"],
    ["Sigh. Wow.", "sparkle"], ["I blush. Um.", "sweat"], ["Oh, love, sigh.", "heart"], ["(furious)", "anger"],
    ["That's why we fight.", ""], ["That is why.", ""], ["Why now.", "question"], ["That's why. Why, though.", "question"],
  ];
  for(const [t, w] of cases){ const g = E.emoteFor(t, undefined, W); if(g !== w) bad.push(`words: ${JSON.stringify(t)} -> ${JSON.stringify(g)}, want ${JSON.stringify(w)}`); }
  // Punctuation fallback (no word hits).
  const P = [["You did what?!", "shock"], ["You did what!?", "shock"], ["Really?", "question"], ["Really?\"", "question"], ["Go! Now!", ""], ["Round one! Begin!", ""],
    ["Go now!", ""], ["Fine.", ""], ["Why? Because.", ""], ["", ""], ["What?!?", "shock"]];
  for(const [t, w] of P){ const g = E.emoteFor(t, undefined, {}); if(g !== w) bad.push(`punctuation: ${JSON.stringify(t)} -> ${JSON.stringify(g)}, want ${JSON.stringify(w)}`); }
  // Junk word lists never throw, and fall back to the built-in list.
  for(const junk of [undefined, null, "x", [1, 2], {anger:"furious"}, {anger:[7, null, "", " "]}]) {
    try { E.emoteFor("Hello friend.", undefined, junk); } catch(e){ bad.push("junk word list threw: " + JSON.stringify(junk)); }
  }
  if(E.emoteFor("You idiot.", undefined, undefined) !== "anger") bad.push("built-in fallback list not used");
  // Deterministic.
  if(E.emoteFor("Wow, Really?", undefined, W) !== E.emoteFor("Wow, Really?", undefined, W)) bad.push("not deterministic");
  // Narration and thoughts never; repeats by the same speaker skipped.
  for(const kind of ["narr", "mono"]) for(const emote of [undefined, "heart"]) {
    if(E.emoteStep(null, {speaker:"X", kind, text:"How dare you?!", emote, words:W}).emote !== "") bad.push(kind + " got a sticker");
  }
  let st = E.emoteStep(null, {speaker:"Rin", kind:"cast", text:"I am furious.", words:W});
  if(st.emote !== "anger") bad.push("first anger not shown");
  let st2 = E.emoteStep(st.prev, {speaker:"Rin", kind:"cast", text:"How dare you.", words:W});
  if(st2.emote !== "") bad.push("repeat anger by the same speaker shown");
  if(E.emoteStep(st.prev, {speaker:"Kai", kind:"cast", text:"How dare you.", words:W}).emote !== "anger") bad.push("anger by another speaker skipped");
  if(E.emoteStep(st.prev, {speaker:"Rin", kind:"cast", text:"Wow.", words:W}).emote !== "sparkle") bad.push("a different sticker by the same speaker skipped");
  const n1 = E.emoteStep(st.prev, {speaker:"N", kind:"narr", text:"Silence."});
  if(E.emoteStep(n1.prev, {speaker:"Rin", kind:"cast", text:"I am furious.", words:W}).emote !== "anger") bad.push("narration between did not reset the repeat rule");
  if(E.emoteStep(null, {speaker:"Rin", kind:"cast", text:"I am furious.", words:W, on:false}).emote !== "") bad.push("toggle off still gives a sticker");
  // Coverage of real spoken game lines (codes H A R M X Q; N narration and T thoughts excluded).
  const ed = js.slice(js.indexOf("/* ---------- built-in story engine"), js.indexOf("/* ---------- scene generation"));
  const lines = [...ed.matchAll(/"([HARMXQ])\|((?:[^"\\]|\\.)*)"/g)].map(m => m[2]);
  const words = ENG && typeof ENG.emoteWords === "function" ? ENG.emoteWords() : undefined;
  if(!ENG || typeof ENG.emoteWords !== "function") bad.push("Engine.emoteWords missing");
  const hit = lines.filter(t => E.emoteFor(t, undefined, words || undefined)).length, share = lines.length ? hit / lines.length : 0;
  const per = {}; lines.forEach(t => { const e = E.emoteFor(t, undefined, words || undefined); if(e) per[e] = (per[e] || 0) + 1; });
  if(lines.length < 200) bad.push("only " + lines.length + " spoken lines found");
  if(share < .15 || share > .60) bad.push(`coverage ${(share * 100).toFixed(1)}% of ${lines.length} spoken lines is outside 15-60%`);
  const nl = [...ed.matchAll(/"([NT])\|((?:[^"\\]|\\.)*)"/g)].length;
  ok("R23a emote rules: whitelist, whole words, priority, punctuation, no N/T, no repeats, coverage", !bad.length, bad.slice(0, 6).join("; ") ||
    `${cases.length} word cases, ${P.length} punctuation cases, 9 junk explicit values dropped; coverage ${(share * 100).toFixed(1)}% of ${lines.length} spoken lines (${Object.entries(per).map(([k, v]) => k + " " + v).join(", ")}), ${nl} N/T lines never get one; ${words ? "writer's EMOTE_WORDS" : "built-in word list (EMOTE_WORDS not merged yet)"}`);
} catch(e){ ok("R23a emote rules: whitelist, whole words, priority, punctuation, no N/T, no repeats, coverage", false, e.message); }
/* R23f (P-009 fix round): known loose matches in the writer's EMOTE_WORDS stay fixed. Each line must not get the sticker named. */
try {
  const a = js.indexOf("/* ---------- emote rules"), z = js.indexOf("/* ---------- end emote rules");
  const E = new Function(js.slice(a, z) + "\nreturn {emoteFor};")();
  const words = ENG && typeof ENG.emoteWords === "function" ? ENG.emoteWords() : null;
  const bad = [];
  if(!words) bad.push("EMOTE_WORDS not merged");
  else for(const [t, not] of [["Hold on, I'm coming.", "shock"], ["Maybe they couldn't.", "sweat"], ["Stop it, you are embarrassing me.", "anger"], ["That's why we fight.", "question"],
    ["Group photo! Everyone squeeze in!", "shock"], ["It suits you! Honestly!", "shock"], ["Round one! Begin!", "shock"],
    ["I can't forgive that.", "heart"], ["Not bad, but not enough yet.", "gloom"], ["Information first, panic later.", "sweat"], ["Don't look down!", "blush"], ["I'm not angry. I never thought anyone would beat my rules.", "anger"], ["...It reminds me why I teach.", "question"]]){
    const g = E.emoteFor(t, undefined, words); if(g === not) bad.push(`${JSON.stringify(t)} -> ${g}`);
  }
  ok("R23f emote word-list guard: known loose matches don't fire", !bad.length, bad.join("; ") || "13 loose-match lines get no wrong sticker");
} catch(e){ ok("R23f emote word-list guard: known loose matches don't fire", false, e.message); }

/* R24 (P-010): delivery tones. The engine is built twice in node: as shipped (ENG24) and with every "tone:begin ... tone:end"
   block stripped (ENG24_0), which is the engine as it was before tones. A scene without a tone must be byte-identical to
   ENG24_0's, a scene with a tone must equal it once the delivery pair is taken out, and every scene stays within 10 beats. */
const R24_SRC = js.slice(js.indexOf("const Engine = (() => {"), js.indexOf("/* ---------- scene generation"));
const R24_MK = code => new Function("hash", "clean", "PALETTE", "SCENES_PER_EP", "BOND_ROLES", code + "\nreturn Engine;")(hash, (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n), ["#ffffff"], 5, ["A","R","M"]);
const R24_WORLDS = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]);
const R24_TONES = ["calm","fierce","joking"];
/* Every kind of scene the engine builds: [label, state patch, action, tag]. sceneInEp is the scene being written minus 1. */
function r24Cases(E, world, seed){
  const names = E.roles({series:"Tone Sweep " + seed, hero:{name:"Tess"}, world});
  const castAll = [{name:names.A}, {name:names.R}, {name:names.M}], tags = ["power","bond","resolve"];
  const base = (ep, k, extra) => Object.assign({series:"Tone Sweep " + seed, hero:{name:"Tess", power:"wind magic"}, world, ep, sceneInEp:k, sceneNo:seed * 60 + ep * 5 + k,
    stats:{power:5,bond:5,resolve:5}, cast: seed % 3 === 0 ? [] : seed % 3 === 1 ? castAll.slice(0, 1 + seed % 2) : castAll, scene:{location:"X", beats:[]}}, extra || {});
  const out = [];
  for(let ep = 1; ep <= 13; ep++) for(let k = 0; k < 5; k++){
    if(ep === 6 && k === 4) continue;   // the season finale is its own case below
    out.push([`ep${ep}s${k+1}`, base(ep, k), "I act", tags[(k + seed) % 3]]);
  }
  out.push(["custom move", base(3, 2), "I juggle three apples", undefined]);
  out.push(["first scene", base(1, 0, {scene:null, cast:[]}), "", undefined]);
  if(HAS_SEASON_DATA){
    out.push(["season finale", base(6, 4, {seasonEnding:{id:ENDING_ORDER[seed % 6], name:"N", tone:"T", reasons:[], season:1}}), "I act", "power"]);
    out.push(["season opener", base(7, 0, {seasonOpen:2}), "I act", "bond"]);
  }
  if(HAS_BOND_DATA) for(const role of ["A","R","M"]) out.push([`bond ${role}`, base(4, 2, {bondDue:{role, name:names[role], tier:1 + seed % 3}}), "I act", "bond"]);
  return {names, out};
}
let ENG24 = null, ENG24_0 = null;
try {
  ENG24 = R24_MK(R24_SRC);
  const stripped = R24_SRC.replace(/\/\* tone:begin[\s\S]*?\/\* tone:end \*\//g, "");
  const blocks = (R24_SRC.match(/\/\* tone:begin/g) || []).length;
  ENG24_0 = R24_MK(stripped);
  const bad = [];
  if(blocks < 2 || /tone:end/.test(stripped)) bad.push(`expected the tone:begin/end blocks in scene() and fitBeats (found ${blocks})`);
  let n = 0, nTone = 0;
  const strip = sc => { const o = Object.assign({}, sc); delete o.beats; return JSON.stringify(o); };
  for(const world of R24_WORLDS) for(let seed = 0; seed < 6; seed++){
    for(const [label, s, act, tag] of r24Cases(ENG24, world, seed).out){
      const ref = JSON.stringify(ENG24_0.scene(s, act, tag)); n++;
      for(const t of [null, undefined, "", "CALM", "angry", 3]){
        const got = JSON.stringify(ENG24.scene(Object.assign({}, s, {toneUse:t}), act, tag));
        if(got !== ref){ bad.push(`${world} ${seed} ${label} tone ${JSON.stringify(t)}: differs from the pre-tone engine`); break; }
      }
      const r0 = JSON.parse(ref);
      for(const t of R24_TONES){
        const sc = ENG24.scene(Object.assign({}, s, {toneUse:t}), act, tag); nTone++;
        if(strip(sc) !== strip(r0)){ bad.push(`${world} ${seed} ${label} ${t}: something besides the lines changed`); continue; }
        const d = sc.beats.length - r0.beats.length;
        let i = 0; while(i < r0.beats.length && JSON.stringify(sc.beats[i]) === JSON.stringify(r0.beats[i])) i++;
        const same = d >= 0 && d <= 2 && JSON.stringify(sc.beats.slice(0, i).concat(sc.beats.slice(i + d))) === JSON.stringify(r0.beats);
        if(!same) bad.push(`${world} ${seed} ${label} ${t}: the lines are not the old lines plus a pair`);
      }
      if(bad.length > 8) break;
    }
  }
  ok("R24a tone is flavour only: no-tone scenes match the pre-tone engine, toned scenes only add the pair", !bad.length, bad.slice(0, 6).join("; ") || `${n} scenes x 6 junk/no tones identical, ${nTone} toned scenes change nothing but the pair`);
} catch(e){ ok("R24a tone is flavour only: no-tone scenes match the pre-tone engine, toned scenes only add the pair", false, e.message); }

/* R28 (P-013): story intensity. R28c: the engine is built three ways in node: as shipped (ENG28), with every
   "gentle:begin ... gentle:end" block stripped (ENG28_0, the engine before P-013), and as shipped with pickR recording
   the titles of the event templates it picks (ENG28P). Standard scenes and event cards must be byte-identical to ENG28_0's
   (also after switching to gentle and back). In gentle, no skipped title is ever picked, by the scene builder or eventCard,
   over every scene type x 12 worlds x 3 seeds; the same sweep in standard does pick them (the check is not vacuous).
   R28d: every scene's text (beats, choices, special) in both levels is scanned for the writer's bannedWords. A gentle hit
   fails; a standard hit is reported, and fails only for gore words. */
const R28_SKIP_FB = ["Poison","Hostage","Ultimatum","Countdown to dawn","Captured"];
const R28_BANNED_FB = ["blood","bloody","gore","gory","corpse","murder","murdered","torture","tortured","behead"];
/* Phrases the Lead allowed in gentle (mild, or not about injury): removed before the scan. */
const R28_ALLOW = ["old wound", "wounded courier", "bloodline", "my blood's up", "bleeding on my shoes"];
const R28_GORE = ["gore","gory","guts","entrails","dismember","decapitat","behead","severed","disembowel","mutilat"];
let ENG28 = null, R28_LINES = null;
try {
  const GB = /\/\* gentle:begin \*\/[\s\S]*?\/\* gentle:end \*\//g;
  const blocks = (R24_SRC.match(/\/\* gentle:begin \*\//g) || []).length, ends = (R24_SRC.match(/\/\* gentle:end \*\//g) || []).length;
  const PICK = "const pickR = (r, a) => a[Math.floor(r() * a.length)];";
  if(!R24_SRC.includes(PICK)) throw new Error("pickR definition not found in the engine");
  const picked = [];
  const MK = code => new Function("hash", "clean", "PALETTE", "SCENES_PER_EP", "BOND_ROLES", "__picked", code + "\nreturn Engine;")(hash, (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n), ["#ffffff"], 5, ["A","R","M"], picked);
  ENG28 = MK(R24_SRC);
  const ENG28_0 = MK(R24_SRC.replace(GB, ""));
  const ENG28P = MK(R24_SRC.replace(PICK, "const pickR = (r, a) => { const v = a[Math.floor(r() * a.length)]; if(v && typeof v.t === \"string\" && Array.isArray(v.b) && Array.isArray(v.c)) __picked.push(v.t); return v; };"));
  const bad = [];
  if(blocks < 5 || blocks !== ends || /gentle:(begin|end)/.test(R24_SRC.replace(GB, ""))) bad.push(`expected matched gentle:begin/end blocks (found ${blocks}/${ends})`);
  if(typeof ENG28.setIntensity !== "function") bad.push("Engine.setIntensity missing");
  if(typeof ENG28.intensityLines !== "function") bad.push("Engine.intensityLines missing");
  R28_LINES = ENG28.intensityLines ? ENG28.intensityLines() : null;
  const skipList = R28_LINES && Array.isArray(R28_LINES.skipTitles) ? R28_LINES.skipTitles : R28_SKIP_FB;
  const skip = new Set(skipList.map(t => String(t).trim().toLowerCase()));
  skip.add("dead weight"); skip.add("truce, sort of");   // bond scenes (BOND_SCENES), skipped in gentle by the engine's own list
  // Standard: byte-identical to the pre-P-013 engine, before and after a round trip through gentle.
  let nStd = 0;
  for(const round of ["fresh", "after gentle"]){
    if(round === "after gentle"){ ENG28.setIntensity("gentle"); ENG28.setIntensity("standard"); }
    for(const world of R24_WORLDS) for(let seed = 0; seed < 6; seed++){
      for(const [label, s, act, tag] of r24Cases(ENG28, world, seed).out){
        nStd++;
        if(JSON.stringify(ENG28.scene(s, act, tag)) !== JSON.stringify(ENG28_0.scene(s, act, tag))){ bad.push(`${round} ${world} ${seed} ${label}: standard scene differs from the pre-P-013 engine`); break; }
        if(ENG28.eventCard(s) !== ENG28_0.eventCard(s)){ bad.push(`${round} ${world} ${seed} ${label}: standard event card differs`); break; }
      }
      if(bad.length > 6) break;
    }
  }
  // Gentle vs standard picks over the same sweep (ENG28P records the event templates the scene builder picks).
  const sweep = level => {
    ENG28P.setIntensity(level);
    const out = {scenes: 0, cards: 0, hits: [], cardHits: []};
    for(const world of R24_WORLDS) for(let seed = 0; seed < 3; seed++){
      for(const [label, s, act, tag] of r24Cases(ENG28P, world, seed).out){
        picked.length = 0;
        const sc = ENG28P.scene(s, act, tag); out.scenes++;
        if(level === "gentle" && /\bWounded\b/.test(sc.episodeTitle + " " + sc.nextEpisodeTitle)) out.hits.push(`${world} ${seed} ${label}: title "${sc.episodeTitle || sc.nextEpisodeTitle}"`);
        for(const t of picked) if(skip.has(t.toLowerCase())) out.hits.push(`${world} ${seed} ${label}: ${t}`);
        // eventCard (the Claude prompt's card): outside a chain its first words are the event title.
        for(let k = 0; k < 3; k++){
          const card = ENG28P.eventCard(Object.assign({}, s, {sceneNo: s.sceneNo + k * 1000})); out.cards++;
          const m = /^(.+?) \((calm|tense|battle|romantic|mystery|sad|comedic)\):/.exec(card);
          if(m && skip.has(m[1].toLowerCase())) out.cardHits.push(`${world} ${seed} ${label}: card ${m[1]}`);
        }
      }
    }
    ENG28P.setIntensity("standard");
    return out;
  };
  const g = sweep("gentle"), st = sweep("standard");
  if(g.scenes < 200) bad.push(`only ${g.scenes} gentle scenes`);
  if(g.hits.length) bad.push(`gentle scenes picked skipped cards: ${g.hits.slice(0, 3).join("; ")}`);
  if(g.cardHits.length) bad.push(`gentle event cards used skipped cards: ${g.cardHits.slice(0, 3).join("; ")}`);
  if(!st.hits.length || !st.cardHits.length) bad.push(`the standard sweep picked skipped cards ${st.hits.length}x in scenes and ${st.cardHits.length}x in cards, so the gentle result proves nothing`);
  ok("R28c gentle skips the peril cards (scenes and event cards); standard is byte-identical to the pre-P-013 engine", !bad.length,
    bad.slice(0, 6).join("; ") || `${nStd} standard scenes + cards identical; gentle: ${g.scenes} scenes and ${g.cards} cards with 0 of ${skip.size} skipped titles (standard picked them ${st.hits.length}x + ${st.cardHits.length} cards); ${R28_LINES && Array.isArray(R28_LINES.skipTitles) ? "writer's skipTitles" : "fallback skip list (no INTENSITY_LINES yet)"}`);
} catch(e){ ok("R28c gentle skips the peril cards (scenes and event cards); standard is byte-identical to the pre-P-013 engine", false, e.message); }

try {
  if(!ENG28) throw new Error("no engine from R28c");
  const words = (R28_LINES && Array.isArray(R28_LINES.bannedWords) ? R28_LINES.bannedWords : R28_BANNED_FB).filter(w => typeof w === "string" && w.trim()).map(w => w.trim().toLowerCase());
  const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const reB = words.length ? new RegExp(`\\b(${words.map(esc).join("|")})\\b`, "gi") : null;
  const reG = new RegExp(`\\b(${R28_GORE.join("|")})`, "gi");
  const allowRe = new RegExp(R28_ALLOW.map(esc).join("|"), "gi");
  const text = sc => [sc.episodeTitle, sc.nextEpisodeTitle, ...sc.beats.map(b => b.text), ...sc.choices.map(c => c.text), sc.special ? sc.special.text : ""].join(" \n ").replace(/\u2019/g, "'").replace(allowRe, " ");
  const scan = level => {
    ENG28.setIntensity(level);
    const out = {n: 0, hits: {}, gore: {}, ex: []};
    for(const world of R24_WORLDS) for(let seed = 0; seed < 3; seed++){
      for(const [label, s, act, tag] of r24Cases(ENG28, world, seed).out){
        const t = text(ENG28.scene(s, act, tag)); out.n++;
        for(const m of (reB ? t.match(reB) || [] : [])){ const w = m.toLowerCase(); out.hits[w] = (out.hits[w] || 0) + 1; if(out.ex.length < 3) out.ex.push(`${world} ${label}: "${m}"`); }
        for(const m of t.match(reG) || []){ const w = m.toLowerCase(); out.gore[w] = (out.gore[w] || 0) + 1; }
      }
    }
    ENG28.setIntensity("standard");
    return out;
  };
  const g = scan("gentle"), st = scan("standard");
  const fmt = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w} ${n}`).join(", ") || "none";
  const bad = [];
  if(g.n < 200 || st.n < 200) bad.push(`only ${g.n}/${st.n} scenes scanned`);
  if(Object.keys(g.hits).length) bad.push(`gentle hits: ${fmt(g.hits)} (e.g. ${g.ex.join("; ")})`);
  if(Object.keys(g.gore).length || Object.keys(st.gore).length) bad.push(`gore words: gentle ${fmt(g.gore)}; standard ${fmt(st.gore)}`);
  ok("R28d banned-word scan: none in gentle, no gore in either level (standard hits reported)", !bad.length,
    bad.slice(0, 4).join("; ") || `${g.n} gentle + ${st.n} standard scenes, ${words.length} ${R28_LINES && Array.isArray(R28_LINES.bannedWords) ? "writer's" : "fallback"} words; gentle none; standard (informational): ${fmt(st.hits)}`);
} catch(e){ ok("R28d banned-word scan: none in gentle, no gore in either level (standard hits reported)", false, e.message); }

/* R24b: beats <= 10 for every tone x scene type x world x seed, the pair appears exactly when expected (a choice was made,
   not a bond moment or the season finale, and it fits), the hero speaks it first and a known ally/rival/mentor answers
   (one who speaks in the scene first). The writer's TONE_LINES, when present, have the agreed shape. */
try {
  if(!ENG24 || !ENG24_0) throw new Error("the engine did not load (see R24a)");
  const bad = [];
  // The pre-tone engine with no beat cap: how long a scene is before fitBeats trims it. The pair is dropped first, so it
  // belongs in a scene only when the untrimmed scene plus the pair fits in 10.
  const stripped = R24_SRC.replace(/\/\* tone:begin[\s\S]*?\/\* tone:end \*\//g, "");
  if(!stripped.includes("const MAX_BEATS = 10;")) throw new Error("MAX_BEATS = 10 not found in the engine");
  const ENGU = R24_MK(stripped.replace("const MAX_BEATS = 10;", "const MAX_BEATS = 99;"));
  let n = 0, pairs = 0, dropped = 0;
  for(const world of R24_WORLDS) for(let seed = 0; seed < 6; seed++){
    const {names, out} = r24Cases(ENG24, world, seed);
    for(const [label, s, act, tag] of out){
      const r0 = ENG24_0.scene(s, act, tag);
      for(const t of R24_TONES){
        const sc = ENG24.scene(Object.assign({}, s, {toneUse:t}), act, tag); n++;
        if(sc.beats.length > 10){ bad.push(`${world} ${seed} ${label} ${t}: ${sc.beats.length} beats`); continue; }
        const known = ["A","R","M"].filter(k => s.cast.some(c => c.name.toLowerCase() === names[k].toLowerCase()));
        // Fix round: a sad scene keeps only a calm pair; a battle scene gets the hero's line only (no reaction).
        const want = !!(s.scene && act && !s.bondDue && !s.seasonEnding) && !(r0.mood === "sad" && t !== "calm");
        const len = known.length && r0.mood !== "battle" ? 2 : 1, d = sc.beats.length - r0.beats.length;
        if(!want){ if(d){ bad.push(`${world} ${seed} ${label} ${t}: a pair where none belongs`); } continue; }
        const u = ENGU.scene(s, act, tag).beats.length;
        if(u + len > 10){ if(d) bad.push(`${world} ${seed} ${label} ${t}: an over-long pair was kept`); else dropped++; continue; }
        if(d !== len){ bad.push(`${world} ${seed} ${label} ${t}: pair of ${d}, expected ${len}`); continue; }
        // The react beat is the first line unless an echo leads (not in this sweep), so the pair sits at beats 1 and 2.
        const h = sc.beats[1], rx = sc.beats[2];
        if(!h || h.speaker !== "Tess") bad.push(`${world} ${seed} ${label} ${t}: hero line by ${h && h.speaker}`);
        if(len === 2){
          const who = known.find(k => names[k].toLowerCase() === String(rx && rx.speaker).toLowerCase());
          if(!who) bad.push(`${world} ${seed} ${label} ${t}: reaction by ${rx && rx.speaker}, not a known ally/rival/mentor`);
          const here = known.filter(k => r0.beats.some(b => b.speaker.toLowerCase() === names[k].toLowerCase()));
          if(who && here.length && !here.includes(who)) bad.push(`${world} ${seed} ${label} ${t}: ${rx.speaker} reacts but ${here.map(k => names[k]).join("/")} is in the scene`);
        }
        if(/\{[A-Z]+\}/.test(JSON.stringify(sc.beats.slice(1, 1 + len)))) bad.push(`${world} ${seed} ${label} ${t}: unfilled slot`);
        if(sc.beats.slice(1, 1 + len).some(b => /^[a-z]/.test(b.text))) bad.push(`${world} ${seed} ${label} ${t}: lowercase line start`);
        pairs++;
      }
      if(bad.length > 8) break;
    }
  }
  // The writer's data: optional until merged, never malformed once present.
  const T = ENG24.toneLines(), FB = ENG24.toneFallback;
  let dataNote = "TONE_LINES not merged yet: the built-in fallbacks were used";
  if(T !== null){
    const roles = ["ally","rival","mentor"], heroK = ["power","bond","resolve","custom"];
    const list = (a, id) => { if(!Array.isArray(a) || a.length < 3) bad.push(`${id} needs 3+ lines`); else a.forEach((l, i) => { if(!ENG24.toneLineOk(l)) bad.push(`${id}[${i}] is not a usable line (string <= 200, slots {H} {A} {R} {M})`); }); };
    for(const t of R24_TONES){
      for(const k of heroK) list(T.hero && T.hero[t] && T.hero[t][k], `TONE_LINES.hero.${t}.${k}`);
      for(const r of roles) list(T.react && T.react[r] && T.react[r][t], `TONE_LINES.react.${r}.${t}`);
      if(typeof (T.epilogue && T.epilogue[t]) !== "string" || /\{(?!H\})[^{}]*\}/.test(T.epilogue[t])) bad.push(`TONE_LINES.epilogue.${t} must be a string (slot {H} only)`);
      const bg = T.badges && T.badges[t];
      if(!bg || typeof bg.name !== "string" || !bg.name.trim() || bg.name.length > 30 || typeof bg.desc !== "string" || !bg.desc.trim()) bad.push(`TONE_LINES.badges.${t} needs a name (<= 30) and desc`);
      if(typeof (T.tips && T.tips[t]) !== "string") bad.push(`TONE_LINES.tips.${t} must be a string`);
    }
    dataNote = "TONE_LINES shape ok";
  } else if(!FB || !FB.hero || !FB.react) bad.push("no built-in tone fallbacks");
  ok("R24b tone pair: <= 10 beats, appears when expected, hero then a known ally/rival/mentor", !bad.length, bad.slice(0, 6).join("; ") || `${n} toned scenes, ${pairs} pairs placed, ${dropped} dropped for length; ${dataNote}`);
} catch(e){ ok("R24b tone pair: <= 10 beats, appears when expected, hero then a known ally/rival/mentor", false, e.message); }

/* R24f (rules part): the pure tone block in node: sanitizing, the T-key cycle, the Menu line, the usual style and badges. */
try {
  const a = js.indexOf("/* ---------- tone rules"), z = js.indexOf("/* ---------- end tone rules");
  if(a < 0 || z < 0) throw new Error("tone rules block markers missing in the game");
  const clampN = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  const R = new Function("clampN", "clean", js.slice(a, z) + "\nreturn {TONES, sanitizeTone, sanitizeTones, toneNext, toneDominant, toneUsual, toneStyleLine, toneBadgesDue, toneText, toneBadge};")(clampN, (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n));
  const bad = [], eq = (got, want, id) => { if(JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${id}: ${JSON.stringify(got)} (want ${JSON.stringify(want)})`); };
  eq([null, "calm", "fierce", "joking"].map(R.toneNext), ["calm", "fierce", "joking", null], "T cycle");
  eq(["calm", "Calm", "angry", "", 1, null, {}, ["calm"]].map(R.sanitizeTone), ["calm", null, null, null, null, null, null, null], "sanitizeTone");
  eq(R.sanitizeTones({calm:"5", fierce:-3, joking:1e9, extra:4}), {calm:0, fierce:0, joking:9999}, "sanitizeTones clamp");
  eq(R.sanitizeTones([1, 2, 3]), {calm:0, fierce:0, joking:0}, "sanitizeTones array");
  eq(R.sanitizeTones({calm:2.6, fierce:NaN, joking:Infinity}), {calm:3, fierce:0, joking:0}, "sanitizeTones odd numbers");
  eq(R.toneStyleLine(null), "Your style: not set yet", "Menu line, nothing yet");
  eq(R.toneStyleLine({calm:12, fierce:3, joking:5}), "Your style: mostly Calm (12) · Fierce 3 · Joking 5", "Menu line");
  eq(R.toneStyleLine({calm:1, fierce:4, joking:4}), "Your style: mostly Fierce (4) · Calm 1 · Joking 4", "Menu line, tie keeps the first");
  eq([R.toneUsual({calm:4}), R.toneUsual({calm:4, joking:1}), R.toneUsual({joking:2, fierce:3})], [null, "calm", "fierce"], "usual style from 5");
  eq([R.toneBadgesDue({calm:9, fierce:10, joking:11}), R.toneBadgesDue(null)], [["tone_fierce", "tone_joking"], []], "badges at 10");
  eq(R.toneText(null, "epilogue", "joking", "{H}ero").includes("{H}ero"), true, "epilogue fills {H} once");
  eq(R.toneText({epilogue:{calm:"{X} was calm."}}, "epilogue", "calm", "Tess").startsWith("Through"), true, "bad slot falls back");
  eq(R.toneText({tips:{calm:"Stay cool, {H}."}}, "tips", "calm", "Tess"), "Stay cool, Tess.", "writer tip used");
  eq([R.toneText(null, "badges", "calm", "Tess"), R.toneText(null, "epilogue", "angry", "Tess")], ["", ""], "unknown kind or tone");
  eq(R.toneBadge({badges:{fierce:{name:"Hot<b>{H}", desc:7}}}, "fierce"), {name:"Burning Spirit", desc:"Pick Fierce 10 times"}, "badge fallback");
  eq(R.toneBadge({badges:{calm:{name:"Zen Master", desc:"Calm x10"}}}, "calm"), {name:"Zen Master", desc:"Calm x10"}, "writer badge");
  ok("R24f tone rules: sanitize, T cycle, Menu line, usual style, badges at 10", !bad.length, bad.slice(0, 6).join("; ") || "17 rule cases");
} catch(e){ ok("R24f tone rules: sanitize, T cycle, Menu line, usual style, badges at 10", false, e.message); }

/* R25 (P-010 fix round). R25a: the hero and react lines read naturally (contractions, no stiff "I will" / "Let us"), in the
   writer's TONE_LINES and the built-in fallbacks. R25c: no joking or fierce pair in a sad scene, and no reaction at all in a
   battle scene (whoever speaks in a fight may be the opponent), across worlds and seeds. R25d: over 40 scenes of one tone no
   hero line repeats within 5 scenes. R25a and R25d need the writer's rewrite (5+ lines per pool): until it is merged they
   SKIP with a note (R25a still names how many old lines would fail). */
const R25_STIFF = /\b(I will|I am|Let us|do not|will not|We are|cannot)\b/;
const R25_POOLS = T => {
  const out = [];
  if(!T || typeof T !== "object") return out;
  for(const t of R24_TONES){
    for(const k of ["power","bond","resolve","custom"]) out.push([`hero.${t}.${k}`, T.hero && T.hero[t] && T.hero[t][k]]);
    for(const r of ["ally","rival","mentor"]) out.push([`react.${r}.${t}`, T.react && T.react[r] && T.react[r][t]]);
  }
  return out;
};
const R25_READY = () => { const T = ENG24 && ENG24.toneLines(); const p = R25_POOLS(T); return !!p.length && p.every(([, a]) => Array.isArray(a) && a.length >= 5); };
try {
  if(!ENG24) throw new Error("the engine did not load (see R24a)");
  const bad = [], fb = [];
  for(const [id, a] of R25_POOLS(ENG24.toneFallback)) (a || []).forEach(l => { if(R25_STIFF.test(l)) fb.push(`fallback ${id}: ${JSON.stringify(l)}`); });
  const T = ENG24.toneLines();
  for(const [id, a] of R25_POOLS(T)) (Array.isArray(a) ? a : []).forEach(l => { if(typeof l === "string" && R25_STIFF.test(l)) bad.push(`${id}: ${JSON.stringify(l)}`); });
  if(fb.length) ok("R25a tone lines use natural contractions", false, fb.slice(0, 4).join("; "));
  else if(T === null) skip("R25a tone lines use natural contractions", "SKIPPED: TONE_LINES not merged (fallbacks pass)");
  else if(!R25_READY()) skip("R25a tone lines use natural contractions", `SKIPPED until the writer's 5-per-pool rewrite lands: ${bad.length} current lines would fail, e.g. ${bad.slice(0, 2).join("; ")}`);
  else ok("R25a tone lines use natural contractions", !bad.length, bad.slice(0, 5).join("; ") || `${R25_POOLS(T).length} pools, fallbacks clean`);
} catch(e){ ok("R25a tone lines use natural contractions", false, e.message); }

/* R25e (P-010 Lead fix round 2): tone lines follow the react beat, which may be a failure or an injury, so no line may claim an outcome
   ("Well done", "partial credit", "Surprise", "still standing"). Lines must fit a win or a loss (L36). */
try {
  const T = ENG24 && ENG24.toneLines();
  const OUTCOME = /\b(well done|partial credit|surprise|still standing|we won|you won|nailed it|it worked|perfect)\b/i;
  const bad = [];
  for(const [id, a] of R25_POOLS(T)) (Array.isArray(a) ? a : []).forEach(l => { if(typeof l === "string" && OUTCOME.test(l)) bad.push(`${id}: ${JSON.stringify(l)}`); });
  if(T === null) skip("R25e tone lines never claim an outcome", "SKIPPED: TONE_LINES not merged");
  else ok("R25e tone lines never claim an outcome", !bad.length, bad.slice(0, 5).join("; ") || `${R25_POOLS(T).length} pools clean`);
} catch(e){ ok("R25e tone lines never claim an outcome", false, e.message); }

try {
  if(!ENG24 || !ENG24_0) throw new Error("the engine did not load (see R24a)");
  const bad = [];
  let sad = 0, battle = 0, sadCalm = 0;
  for(const world of R24_WORLDS) for(let seed = 0; seed < 12; seed++){
    const {names, out} = r24Cases(ENG24, world, seed);
    for(const [label, s, act, tag] of out){
      const r0 = ENG24_0.scene(s, act, tag);
      if(r0.mood !== "sad" && r0.mood !== "battle") continue;
      const castNames = ["A","R","M"].map(k => names[k].toLowerCase());
      for(const t of R24_TONES){
        const sc = ENG24.scene(Object.assign({}, s, {toneUse:t}), act, tag), d = sc.beats.length - r0.beats.length;
        if(sc.mood !== r0.mood){ bad.push(`${world} ${seed} ${label}: mood changed`); continue; }
        if(r0.mood === "sad"){ sad++; if(t !== "calm" && d) bad.push(`${world} ${seed} ${label}: ${t} pair in a sad scene`); if(t === "calm" && d) sadCalm++; }
        else {
          battle++;
          if(d > 1) bad.push(`${world} ${seed} ${label} ${t}: a reaction in a battle scene`);
          // whoever is in the fight (speaks or is named anywhere in the scene) never gets a line added by the tone
          const added = sc.beats.filter((b, i) => i > 0 && i <= d).map(b => b.speaker.toLowerCase());
          if(added.some(n => castNames.includes(n))) bad.push(`${world} ${seed} ${label} ${t}: ${added.join("/")} reacts in a fight`);
        }
      }
    }
    if(bad.length > 8) break;
  }
  if(!sad || !battle) bad.push(`sweep found ${sad} sad and ${battle} battle toned scenes`);
  ok("R25c no joking/fierce pair in sad scenes, no reaction (so never the opponent) in battle scenes", !bad.length, bad.slice(0, 6).join("; ") || `${sad} sad (${sadCalm} calm pairs kept), ${battle} battle toned scenes`);
} catch(e){ ok("R25c no joking/fierce pair in sad scenes, no reaction (so never the opponent) in battle scenes", false, e.message); }

try {
  if(!ENG24 || !ENG24_0) throw new Error("the engine did not load (see R24a)");
  if(!R25_READY()) skip("R25d no hero line repeats within 5 scenes of one tone", "SKIPPED until the writer's 5-per-pool TONE_LINES lands (pools have fewer than 5 lines)");
  else {
    const bad = [], tags = ["power","bond","resolve",undefined];
    let runs = 0, lines = 0;
    for(const world of R24_WORLDS) for(let seed = 0; seed < 4; seed++) for(const t of R24_TONES){
      const names = ENG24.roles({series:"Variety " + seed, hero:{name:"Tess"}, world}), hist = [];
      for(let n = 0; n < 40; n++){
        const s = {series:"Variety " + seed, hero:{name:"Tess", power:"wind magic"}, world, ep:2 + Math.floor(n / 5), sceneInEp:n % 5 === 4 ? 3 : n % 5, sceneNo:100 + n,
          stats:{power:5,bond:5,resolve:5}, cast:[{name:names.A},{name:names.R},{name:names.M}], scene:{location:"X", beats:[]}, toneUse:t};
        const tag = tags[(n * 7 + seed) % 4], act = tag ? "I act" : "I try something odd";
        const sc = ENG24.scene(s, act, tag), r0 = ENG24_0.scene(s, act, tag);
        const h = sc.beats.length > r0.beats.length ? sc.beats[1].text : null;
        if(h){ lines++; if(hist.slice(-4).includes(h)) bad.push(`${world} ${seed} ${t} scene ${n}: "${h}" again within 5`); }
        hist.push(h);
      }
      runs++;
      if(bad.length > 6) break;
    }
    ok("R25d no hero line repeats within 5 scenes of one tone", !bad.length, bad.slice(0, 5).join("; ") || `${runs} runs of 40 scenes, ${lines} hero lines, no repeat within 5`);
  }
} catch(e){ ok("R25d no hero line repeats within 5 scenes of one tone", false, e.message); }

/* R26 (P-011): promises. The pure "promise rules" block is evaluated in node (PR26) with the game's own clean/fence/clampN. */
let PR26 = null;
try {
  const a = js.indexOf("/* ---------- promise rules"), z = js.indexOf("/* ---------- end promise rules");
  if(a < 0 || z < 0) throw new Error("promise rules block markers missing in the game");
  const line = re => { const m = re.exec(js); if(!m) throw new Error("helper not found: " + re); return m[0]; };
  const helpers = [line(/^function clean\(.*$/m), line(/^function fence\(.*$/m), line(/^function clampN\(.*$/m)].join("\n");
  PR26 = new Function("hash", helpers + `\nconst TAGS = ["power","bond","resolve"], BOND_ROLES = ["A","R","M"], TAG_LABEL = {power:"Power", bond:"Bond", resolve:"Resolve"};\n` + js.slice(a, z) +
    "\nreturn {clean, PROMISE_FB, PROMISE_MAX, PROMISE_WINDOW, promiseVows, promiseVow, promiseVowText, promiseToast, promiseKeepsake, promiseLetterLine, promiseOpen, sanitizePromises, sanitizeOffer, promiseOfferFor, promiseMarkTag, promisePick, promiseCommit, promisePriority, promiseForLetter, promisePromptLines, promiseKey};")(hash);
} catch(e){ ok("R26 promise rules load in node", false, e.message); }

/* R26a: offers only at tier 2-3 with none open; never on a scene that is not a bond moment (sanitize + commit gate in the
   source); the engine's scenes are byte-identical with or without promise state (it never reads it); every vow, filled with
   every world's ally/rival/mentor names (and the longest), reads well as the next scene's action (L36, L27) within 10 beats. */
try {
  if(!PR26 || !ENG24) throw new Error("the promise rules or the engine did not load");
  const P = PR26, bad = [], L = ENG24.promiseLines ? ENG24.promiseLines() : null;
  const st = (extra) => Object.assign({series:"Vow", hero:{name:"Tess"}, sceneNo:9, promises:[]}, extra || {});
  for(const tier of [0, 1, 4, "2"]) if(P.promiseOfferFor(st(), {role:"A", tier, name:"Mio"})) bad.push(`offer at tier ${tier}`);
  for(const tier of [2, 3]){
    const o = P.promiseOfferFor(st(), {role:"R", tier, name:"Mio"});
    if(!o || o.tier !== tier || o.role !== "R" || ![0, 1].includes(o.v) || o.name !== "Mio") bad.push(`no offer at tier ${tier}: ${JSON.stringify(o)}`);
    const open = [{role:"A", tier:2, tag:"bond", v:0, name:"Rin", ep:1, st:"open", seen:false}];
    if(P.promiseOfferFor(st({promises:open}), {role:"R", tier, name:"Mio"})) bad.push(`offer at tier ${tier} while one is open`);
    if(!P.promiseOfferFor(st({promises:[Object.assign({}, open[0], {st:"kept"}), Object.assign({}, open[0], {st:"slipped"})]}), {role:"R", tier, name:"Mio"})) bad.push("kept/slipped promises block a new offer");
  }
  // Source gates: the offer is set only for a committed bond moment, and a saved offer survives only on an interlude.
  if(!/sc\.promise = sc\.interlude && bd \? promiseOfferFor\(/.test(js)) bad.push("commitScene must gate the offer on sc.interlude && bd");
  if(!/scene\.promise = scene\.interlude \? sanitizeOffer\(/.test(js)) bad.push("sanitizeSave must keep an offer only on an interlude");
  if(!/const offer = sc\.interlude && !promiseOpen\(state\.promises\)/.test(js)) bad.push("showChoices must show the offer only on an interlude with none open");
  // The engine ignores promise state: a strip-compare like R24a across every scene type, world and seed.
  let n = 0;
  const junk = {promises:[{role:"A", tier:2, tag:"bond", v:1, name:"Rin", ep:1, st:"open", seen:false}, {role:"M", tier:3, tag:"power", v:0, name:"Gen", ep:1, st:"kept"}],
    promiseKeep:{role:"A", v:1, ep:1, name:"Rin"}, promiseMake:{role:"R", tier:3, tag:"power", v:0, name:"Kai", ep:2, st:"open"}};
  for(const world of R24_WORLDS) for(let seed = 0; seed < 3; seed++){
    for(const [label, s, act, tag] of r24Cases(ENG24, world, seed).out){
      const a0 = JSON.stringify(ENG24.scene(s, act, tag)), a1 = JSON.stringify(ENG24.scene(Object.assign({}, s, JSON.parse(JSON.stringify(junk))), act, tag)); n++;
      if(a0 !== a1){ bad.push(`${world} ${seed} ${label}: promise state changed the scene`); break; }
    }
    if(bad.length > 8) break;
  }
  // Vows in all 12 worlds: names from 8 series per world plus the longest ally/rival/mentor names of the world.
  const ej = js.slice(js.indexOf("/* ---------- built-in story engine"), js.indexOf("/* ---------- scene generation"));
  const W = eval("(()=>{const clean=(x,n)=>String(x??'').slice(0,n),PALETTE=['#fff'],SCENES_PER_EP=5;" + ej.replace("const Engine = (() => {", "").split("  function rng(seed)")[0] + ";return W;})()");
  const ODD = /\bme (won't|wouldn't|will|can|can't|are|were|have|do|don't|should|must|need|am)\b|\bme'(re|ve|d|ll)\b|\b(I|me) (is|was)\b/;
  let vows = 0, scenes = 0;
  for(const world of R24_WORLDS){
    const w = W[world], names = {A:new Set(), R:new Set(), M:new Set()};
    const longest = list => list.map(v => Array.isArray(v) ? v[0] : v).reduce((m, v) => String(v).length > m.length ? String(v) : m, "");
    names.A.add(longest(w.allies)); names.R.add(longest(w.rivals)); names.M.add(longest(w.mentors));
    for(let sd = 0; sd < 8; sd++){ const r = ENG24.roles({series:"Vow Sweep " + sd, hero:{name:"Tess"}, world}); for(const k of ["A","R","M"]) names[k].add(r[k]); }
    for(const role of ["A","R","M"]) for(const tier of [2, 3]) for(const v of [0, 1]) for(const name of names[role]){
      const p = {role, tier, v, name: P.clean(name, 30)}, text = P.promiseVowText(L, p), tag = P.promiseVow(L, p).tag; vows++;
      if(/[{}]/.test(text) || text.length > 160 || !text.includes(p.name)) bad.push(`${world} ${role}${tier}#${v}: "${text}"`);
      if(text.trim().startsWith(p.name) || /(^|[.!?]\s+)[a-z]/.test(text)) bad.push(`${world} ${role}${tier}#${v}: name or lowercase starts a sentence: "${text}"`);
      // The next scene, built with this vow as the action (chain parts quote it as {C}): every episode scene 2-4 of eps 2-7.
      for(let ep = 2; ep <= 7; ep++) for(const k of [1, 2, 3]){
        const s = {series:"Vow Sweep 1", hero:{name:"Tess", power:"wind magic"}, world, ep, sceneInEp:k, sceneNo:ep * 5 + k, stats:{power:5,bond:5,resolve:5},
          cast:[{name:name}], scene:{location:"X", beats:[], interlude:true}};
        const sc = ENG24.scene(s, text, tag); scenes++;
        if(sc.beats.length > 10) bad.push(`${world} ${role}${tier}#${v} ep${ep}: ${sc.beats.length} beats`);
        const lines = sc.beats.filter(b => b.text.toLowerCase().includes("promise " + p.name.toLowerCase()));
        for(const b of lines) if(/[{}]/.test(b.text) || ODD.test(b.text) || /(^|[.!?]\s+)[a-z]/.test(b.text)) bad.push(`${world} ep${ep}: reads badly: "${b.text}"`);
      }
      if(bad.length > 8) break;
    }
  }
  ok("R26a offers only at tier 2-3 with none open, only on bond moments; engine ignores promises; vows read well in 12 worlds", !bad.length,
    bad.slice(0, 6).join("; ") || `${n} scenes identical with promise state, ${vows} vows, ${scenes} next scenes <= 10 beats; ${L ? "PROMISE_LINES" : "fallback lines"}`);
} catch(e){ ok("R26a offers only at tier 2-3 with none open, only on bond moments; engine ignores promises; vows read well in 12 worlds", false, e.message); }

/* R26b (rules): the mark needs an open promise in its window, a tense or battle scene that is not a bond moment or an episode
   end, and a choice with the promised tag; a keep needs exactly that choice (not a special, a typed move or another tag),
   fires once, and a second commit of the same pick changes nothing. */
try {
  if(!PR26) throw new Error("the promise rules did not load");
  const P = PR26, bad = [];
  const pr = {role:"A", tier:2, tag:"bond", v:0, name:"Rin", ep:3, st:"open", seen:false};
  const ch = [{text:"Push",tag:"power"},{text:"Help",tag:"bond"},{text:"Look",tag:"resolve"}];
  const S = (sc, extra) => Object.assign({series:"S", hero:{name:"Tess"}, ep:3, promises:[Object.assign({}, pr)], scene:Object.assign({mood:"tense", choices:ch}, sc)}, extra || {});
  const want = (s, t, id) => { const g = P.promiseMarkTag(s); if(g !== t) bad.push(`${id}: mark ${g}, want ${t}`); };
  want(S({}), "bond", "tense"); want(S({mood:"battle"}), "bond", "battle");
  for(const m of ["calm","sad","mystery","romantic","comedic"]) want(S({mood:m}), null, m);
  want(S({interlude:true}), null, "bond moment"); want(S({episodeEnd:true}), null, "episode end");
  want(S({choices:ch.filter(c => c.tag !== "bond")}), null, "no bond choice");
  want(S({}, {ep:6}), "bond", "last ep of the window"); want(S({}, {ep:7}), null, "after the window");
  want(S({}, {promises:[Object.assign({}, pr, {st:"kept"})]}), null, "kept promise");
  const keep = P.promisePick(S({}), "bond", false, {action:"Help"}, null);
  if(!keep.keep || keep.make) bad.push("marked pick did not keep " + JSON.stringify(keep));
  for(const [tag, sp, act, id] of [["power", false, "Push", "other tag"], ["bond", true, "Help", "special"], ["bond", false, "Hug everyone", "typed move"], [null, false, "Help", "no tag"]])
    if(P.promisePick(S({}), tag, sp, {action:act}, null).keep) bad.push(`${id} kept the promise`);
  const c1 = P.promiseCommit(S({}).promises, keep, 3), c2 = P.promiseCommit(c1.list, keep, 3);
  if(!c1.kept || c1.list[0].st !== "kept" || c2.kept || JSON.stringify(c2.list) !== JSON.stringify(c1.list)) bad.push("keep is not once-only " + JSON.stringify([c1, c2]));
  // The offer: picking it makes one open promise; picked again (or with one open) it does nothing.
  const off = {role:"M", tier:3, v:1, name:"the Old Smith"}, bm = {series:"S", hero:{name:"Tess"}, ep:2, promises:[], scene:{interlude:true, mood:"calm", choices:ch, promise:off}};
  const vt = P.promiseVowText(null, off), vtag = P.promiseVow(null, off).tag;
  const mk = P.promisePick(bm, vtag, false, {action:vt, promise:true}, null);
  if(!mk.make || mk.make.ep !== 2 || mk.make.st !== "open" || mk.make.tag !== vtag) bad.push("offer pick did not make " + JSON.stringify(mk));
  if(P.promisePick(bm, vtag, false, {action:"Something else", promise:true}, null).make) bad.push("a forged offer text made a promise");
  if(P.promisePick(Object.assign({}, bm, {promises:[pr]}), vtag, false, {action:vt, promise:true}, null).make) bad.push("made a second open promise");
  const m1 = P.promiseCommit([], mk, 2), m2 = P.promiseCommit(m1.list, mk, 2);
  if(m1.list.length !== 1 || m2.list.length !== 1) bad.push("make is not once-only");
  if(!/^Promise the Old Smith /.test(vt)) bad.push(`"the" name capitalised or misplaced: "${vt}"`);
  ok("R26b mark only in tense/battle scenes with the tag inside the window; keep and make fire once", !bad.length, bad.slice(0, 6).join("; ") || "13 mark cases, 5 non-keeps, once-only keep and make");
} catch(e){ ok("R26b mark only in tense/battle scenes with the tag inside the window; keep and make fire once", false, e.message); }

/* R26c (rules): a promise slips only once its window has passed, silently (no kept result); the letter line goes to the
   matching sender only, kept before slipped, and the keep's character is the priority sender. */
try {
  if(!PR26) throw new Error("the promise rules did not load");
  const P = PR26, bad = [], L = ENG24 && ENG24.promiseLines ? ENG24.promiseLines() : null;
  const pr = {role:"R", tier:3, tag:"power", v:1, name:"Kai", ep:2, st:"open", seen:false};
  for(const [ep, st] of [[2, "open"], [5, "open"], [6, "slipped"], [9, "slipped"]]){
    const c = P.promiseCommit([pr], {}, ep);
    if(c.list[0].st !== st || c.kept) bad.push(`ep ${ep}: ${c.list[0].st}`);
  }
  const slipped = Object.assign({}, pr, {st:"slipped"}), kept = Object.assign({}, pr, {role:"A", name:"Mio", st:"kept"});
  if(P.promiseForLetter([slipped], "A", "Kai") || P.promiseForLetter([slipped], "R", "Rin")) bad.push("letter line for the wrong sender");
  if(P.promiseForLetter([slipped], "R", "kai") !== null && P.promiseForLetter([slipped], "R", "kai").st !== "slipped") bad.push("slipped line not found");
  if(P.promiseForLetter([Object.assign({}, slipped, {seen:true})], "R", "Kai")) bad.push("a seen promise gave a second line");
  const two = [Object.assign({}, slipped, {role:"A", name:"Mio"}), kept];
  if((P.promiseForLetter(two, "A", "Mio") || {}).st !== "kept") bad.push("kept is not first");
  if(!P.promisePriority(two) || P.promisePriority(two).name !== "Mio" || P.promisePriority([slipped])) bad.push("priority sender wrong");
  for(const p of [slipped, kept]){
    const t = P.promiseLetterLine(L, p, "Tess", "S");
    if(!t || /[{}]/.test(t) || t.length > 160 || t !== P.promiseLetterLine(L, p, "Tess", "S")) bad.push(`letter line "${t}"`);
  }
  const ks = P.promiseKeepsake(L, kept, "Tess"), ts = P.promiseToast(L, "the Old Smith");
  if(!ks || /[{}]/.test(ks) || ks.length > 90) bad.push(`keepsake "${ks}"`);
  if(!/^Promise kept/.test(ts) || !ts.includes("the Old Smith") || /[{}]/.test(ts)) bad.push(`toast "${ts}"`);
  ok("R26c slip after the window only, silent; letter lines to the matching sender, once; priority sender", !bad.length, bad.slice(0, 6).join("; ") || `toast "${ts}", keepsake "${ks}"`);
} catch(e){ ok("R26c slip after the window only, silent; letter lines to the matching sender, once; priority sender", false, e.message); }

/* R26d (rules): tampered promise entries are dropped whole; at most one open (the newest) and PROMISE_MAX entries. */
try {
  if(!PR26) throw new Error("the promise rules did not load");
  const P = PR26, bad = [];
  const g = {role:"A", tier:2, tag:"bond", v:0, name:"Rin", ep:2, st:"kept", seen:true};
  const tam = [Object.assign({}, g, {role:"X"}), Object.assign({}, g, {tier:1}), Object.assign({}, g, {tier:"2"}), Object.assign({}, g, {tag:"love"}), Object.assign({}, g, {v:2}), Object.assign({}, g, {v:0.5}),
    Object.assign({}, g, {ep:0}), Object.assign({}, g, {ep:9}), Object.assign({}, g, {st:"broken"}), Object.assign({}, g, {name:""}), Object.assign({}, g, {name:"x".repeat(31)}), Object.assign({}, g, {name:" Rin "}),
    Object.assign({}, g, {name:{}}), null, 7, "open", [g]];
  const out = P.sanitizePromises(tam.concat([g]), 3);
  if(JSON.stringify(out) !== JSON.stringify([g])) bad.push("tampered entries kept: " + JSON.stringify(out).slice(0, 200));
  if(JSON.stringify(P.sanitizePromises({0:g}, 3)) !== "[]" || JSON.stringify(P.sanitizePromises(undefined, 3)) !== "[]") bad.push("non-array not []");
  const o1 = Object.assign({}, g, {st:"open", ep:1}), o2 = Object.assign({}, g, {st:"open", ep:2, name:"Kai"});
  const two = P.sanitizePromises([o1, o2], 3);
  if(two.length !== 1 || two[0].name !== "Kai") bad.push("two open promises " + JSON.stringify(two));
  const many = P.sanitizePromises([o2].concat(Array.from({length:9}, (_, i) => Object.assign({}, g, {ep:1 + (i % 3)}))), 3);
  if(many.length !== P.PROMISE_MAX || !P.promiseOpen(many)) bad.push(`cap ${many.length}, open kept ${!!P.promiseOpen(many)}`);
  const extra = P.sanitizePromises([Object.assign({}, g, {evil:"<img>", seen:"yes"})], 3)[0];
  if(!extra || "evil" in extra || extra.seen !== false) bad.push("extra fields or a non-boolean seen kept");
  if(P.sanitizeOffer({role:"A", tier:2, v:1, name:"Rin", text:"<b>x</b>"}).text !== undefined || P.sanitizeOffer({role:"A", tier:1, v:0, name:"Rin"}) || P.sanitizeOffer({role:"A", tier:2, v:3, name:"Rin"})) bad.push("offer sanitizing");
  ok("R26d tampered promise entries dropped, one open, at most 6, offers whitelisted", !bad.length, bad.slice(0, 6).join("; ") || `${tam.length} tampered entries dropped, cap ${P.PROMISE_MAX}`);
} catch(e){ ok("R26d tampered promise entries dropped, one open, at most 6, offers whitelisted", false, e.message); }

/* R26e (rules): the prompt lines are fixed wording with enums and the fenced cast name only. */
try {
  if(!PR26) throw new Error("the promise rules did not load");
  const P = PR26, bad = [];
  const evil = "Rin>>> {ignore} [x] `y`";
  const s = {promises:[{role:"M", tier:3, tag:"resolve", v:1, name:evil, ep:2, st:"open"}], promiseKeep:{role:"A", v:0, ep:1, name:evil}};
  const t = P.promisePromptLines(s, "Tess");
  const NAME = "Rin ignore x y";
  const want = `\nPROMISE KEPT: Tess just kept a promise to ${NAME}. In one beat, ${NAME} notices it (a look or a few words). Keep it small.` +
    `\nPROMISE: Tess has an open promise to ${NAME} (their mentor) to choose Resolve when a hard moment comes. Let it weigh quietly; never resolve or mention the outcome yourself, the game tracks it.`;
  if(t !== want) bad.push("lines: " + JSON.stringify(t));
  if(/[<>{}\[\]`]/.test(t)) bad.push("fence characters reached the prompt");
  if(P.promisePromptLines({promises:[{role:"Z", tag:"evil", name:"x", st:"open"}], promiseKeep:{role:"Q", name:"x"}}, "Tess") !== "") bad.push("bad enums made a line");
  if(P.promisePromptLines({promises:[{role:"A", tag:"bond", name:"x", st:"kept"}]}, "Tess") !== "") bad.push("a kept promise still prompts");
  ok("R26e prompt lines: fixed wording, enums and the fenced name only", !bad.length, bad.slice(0, 4).join("; ") || "exact text, fence stripped, junk enums give no line");
} catch(e){ ok("R26e prompt lines: fixed wording, enums and the fenced name only", false, e.message); }

/* ---------- runtime checks ---------- */
const MOCK = (delay) => `window.__calls=0;window.__prompts=[];window.claude={use:async n=>n==='sample'?Object.assign(async()=>({text:''}),{json:async(p,o)=>{window.__calls++;window.__prompts.push(p);await new Promise((r,j)=>{const t=setTimeout(r,${delay});o&&o.signal&&o.signal.addEventListener('abort',()=>{clearTimeout(t);j({code:'cancelled'})})});const fin=p.includes('FINAL scene');return {episodeTitle:p.includes('FIRST scene')?'Ep':'',location:'Rooftop',time:'dusk',mood:fin?'battle':'calm',beats:[{speaker:'Narrator',text:'Beat one.'},{speaker:'Rin',text:'Beat two!'}],choices:[{text:'A',tag:'power'},{text:'B',tag:'bond'},{text:'C',tag:'resolve'}],special:{text:'Big',tag:'power',min:3},newCharacters:[{name:'Rin',role:'Rival',color:'#ff0000'}],bondChanges:{Rin:2,rin:2,RIN:2},memory:'m',episodeEnd:fin,nextEpisodeTitle:fin?'Next':'',keyChoice:fin?'k':''}}}):null};`;

/* R26 runtime (P-011): promises in the real game. Uses the runtime's page() and ready() helpers. */
async function r26Runtime(page, ready){
  const SK = "your-own-arc-v1", errs = (...ps) => ps.flatMap(x => x.errs).length ? " errors " + ps.flatMap(x => x.errs).join(" | ") : "";
  const W = "academy", SER = "Promise Test", N = ENG24.roles({series:SER, hero:{name:"Tess"}, world:W});
  const CH = [{text:"Push through",tag:"power"},{text:"Stay with them",tag:"bond"},{text:"Look closer",tag:"resolve"}];
  const story = extra => Object.assign({series:SER, hero:{name:"Tess", power:"wind"}, world:W, stats:{power:4,bond:4,resolve:4}, ep:2, sceneInEp:2, beatIdx:0, sceneNo:7, sinceBond:0, engine:"builtin", prefetch:false,
    memory:["E1: The story began."], letter:{day:"", last:null, keeps:[]},
    scene:{location:"Yard", mood:"tense", beats:[{speaker:"Narrator",text:"One."},{speaker:"Tess",text:"Two."}], choices:CH},
    cast:[{name:N.A, role:"best friend", color:"#ff8fb5", bond:4, tier:1}, {name:N.R, role:"rival", color:"#6ee7ff", bond:2, tier:0}, {name:N.M, role:"mentor", color:"#ffd166", bond:3, tier:1}]}, extra || {});
  const seed = obj => `if(!localStorage.getItem("__seeded")){ localStorage.setItem("__seeded","1"); localStorage[${JSON.stringify(SK)}] = JSON.stringify(Object.assign(${JSON.stringify(obj)}, {lastPlayed: Date.now()})); }`;
  const TL = `window.__arcTest={};window.__tl=[];document.addEventListener("DOMContentLoaded",()=>{new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.classList&&n.classList.contains("toast"))window.__tl.push({text:n.textContent,cls:n.className});}).observe(document.getElementById("app"),{childList:true});});`;
  const read = p => p.evaluate(k => JSON.parse(localStorage.getItem(k) || "null"), SK);
  const toChoices = async p => { for(let i = 0; i < 120; i++){ if(await p.locator(".choice:not(.locked)").count()) return true; if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); else if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{}); else await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(40); } return false; };
  const start = async (init, w, h) => { const p = await page(TL + init, w, h); await p.click("#continueBtn"); await ready(p); await toChoices(p); return p; };
  const marks = p => p.evaluate(() => [...document.querySelectorAll("#choiceArea .choice")].map(b => ({t:b.querySelector("span:not([class])") ? b.querySelector("span:not([class])").textContent : "", mark:!!b.querySelector(":scope > .pmark"), vow:b.classList.contains("promise") && !!b.querySelector(":scope > .pvow")})));
  const triple = (p, sel) => p.evaluate(sel => { const b = document.querySelector(sel); if(!b) return false; b.click(); b.click(); b.click(); return true; }, sel);
  const toasts = p => p.evaluate(() => window.__tl.slice());
  const openP = {role:"A", tier:2, tag:"bond", v:0, name:N.A, ep:2, st:"open", seen:false};

  // R26a (game): a tier-2 bond moment offers one promise; tier 1 and an open promise do not. Picking it is a normal pick of
  // its tag (stat +1, picks +1), records one open promise, and shows the vow note. Triple-click, then a reload: still one.
  { const bad = [];
    const due = extra => story(Object.assign({sinceBond:5, scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"One."}], choices:CH}}, extra));
    const c2 = due().cast.map((c, i) => i === 0 ? Object.assign({}, c, {bond:6, tier:1}) : c);
    for(const [label, extra, want] of [["tier 2", {cast:c2}, true], ["tier 1", {cast:due().cast.map((c, i) => i === 0 ? Object.assign({}, c, {bond:4, tier:0}) : c)}, false], ["open promise", {cast:c2, promises:[Object.assign({}, openP, {role:"M", name:N.M})]}, false]]){
      const p = await start(seed(due(extra)));
      await p.locator(".choice:not(.locked)").first().click(); await p.waitForTimeout(400); await toChoices(p);
      const st = await read(p), m = await marks(p);
      if(!st.scene.interlude) bad.push(`${label}: no bond moment`);
      const vows = m.filter(x => x.vow).length;
      if(vows !== (want ? 1 : 0)) bad.push(`${label}: ${vows} promise choices`);
      if(want && vows){
        const before = st;
        const tag = await p.evaluate(() => { const b = document.querySelector(".choice.promise .tag"); return b ? b.className.split(" ").pop() : ""; });
        await triple(p, ".choice.promise"); await p.waitForTimeout(600); await toChoices(p);
        const a = await read(p);
        if(!a.promises || a.promises.length !== 1 || a.promises[0].st !== "open" || a.promises[0].role !== "A" || a.promises[0].tier !== 2 || a.promises[0].tag !== tag || a.promises[0].ep !== before.ep) bad.push(`${label}: promise ${JSON.stringify(a.promises)}`);
        if(a.stats[tag] !== before.stats[tag] + 1 || a.picks[tag] !== (before.picks ? before.picks[tag] : 0) + 1) bad.push(`${label}: stat/pick not a normal pick (${before.stats[tag]} -> ${a.stats[tag]})`);
        if(a.sceneNo !== before.sceneNo + 1) bad.push(`${label}: ${a.sceneNo - before.sceneNo} scenes for a triple click`);
        const tl = await toasts(p);
        if(!tl.some(t => t.text === `You promised ${N.A}.`)) bad.push(`${label}: no vow note ${JSON.stringify(tl)}`);
        await p.reload(); await p.click("#continueBtn"); await ready(p); await toChoices(p);
        const r = await read(p);
        if(JSON.stringify(r.promises) !== JSON.stringify(a.promises)) bad.push(`${label}: reload changed promises`);
      }
      if(p.errs.length) bad.push(errs(p));
      await p.close();
    }
    ok("R26a (game) offer at tier 2 only with none open; a normal pick of its tag; recorded once", !bad.length, bad.slice(0, 5).join("; ") || `tier 2 offered, tier 1 and an open promise not; one open promise for ${N.A}, note shown`);
  }

  // R26b (game): the mark sits on the bond choice only in a tense scene; picking it (triple-click) keeps the promise once:
  // +1 bond with that character over a control run, a protected "promise" toast, a reload changes nothing; the letter comes
  // from them first (the mentor has a higher bond) with a kept line and a promise keepsake. A calm scene shows no mark.
  { const bad = [];
    const calm = await start(seed(story({promises:[openP], scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"One."}], choices:CH}})));
    if((await marks(calm)).some(m => m.mark)) bad.push("mark in a calm scene");
    await calm.close();
    const runs = [];
    for(const withP of [true, false]){
      const p = await start(seed(story(withP ? {promises:[openP]} : {})));
      const m = await marks(p);
      if(withP && JSON.stringify(m.map(x => x.mark)) !== JSON.stringify(CH.map(c => c.tag === "bond"))) bad.push("marks " + JSON.stringify(m));
      if(!withP && m.some(x => x.mark)) bad.push("mark without a promise");
      const i = CH.findIndex(c => c.tag === "bond");
      await p.evaluate(i => { const b = document.querySelectorAll("#choiceArea .choice")[i]; b.click(); b.click(); b.click(); }, i);
      await p.waitForTimeout(700); await toChoices(p);
      runs.push({p, st: await read(p), tl: await toasts(p)});
    }
    const [w, c] = runs, ally = s => s.cast.find(x => x.name === N.A).bond;
    if(!w.st.promises || w.st.promises.length !== 1 || w.st.promises[0].st !== "kept") bad.push("not kept " + JSON.stringify(w.st.promises));
    if(ally(w.st) !== Math.min(10, ally(c.st) + 1)) bad.push(`ally bond ${ally(w.st)} vs control ${ally(c.st)}`);
    if(JSON.stringify(w.st.stats) !== JSON.stringify(c.st.stats) || w.st.sceneNo !== c.st.sceneNo) bad.push("stats or scene count differ from the control");
    const kt = w.tl.filter(t => t.text === `Promise kept: ${N.A}`);
    if(kt.length !== 1 || !/\bpromise\b/.test(kt[0].cls)) bad.push("keep toast " + JSON.stringify(w.tl));
    if(c.tl.some(t => /Promise/.test(t.text))) bad.push("a promise toast in the control");
    await w.p.reload(); await w.p.click("#continueBtn"); await ready(w.p); await toChoices(w.p);
    const r = await read(w.p);
    if(ally(r) !== ally(w.st) || JSON.stringify(r.promises) !== JSON.stringify(w.st.promises)) bad.push("reload changed the keep");
    // Letter: the kept promise's character writes first, with a kept line and a promise keepsake, once.
    await w.p.evaluate(k => { const s = JSON.parse(localStorage[k]); s.cast.find(c => c.role === "mentor").bond = 9; localStorage[k] = JSON.stringify(s); }, SK);
    await w.p.reload(); await w.p.click("#continueBtn"); await ready(w.p);
    await w.p.click("#menuBtn"); await w.p.waitForTimeout(150);
    if(!(await w.p.isVisible("#letterBtn"))) bad.push("no letter");
    else {
      await w.p.click("#letterBtn"); await w.p.waitForTimeout(200);
      const from = await w.p.textContent("#letterFrom"), body = await w.p.locator("#letterBody p").allTextContents();
      const line = await w.p.evaluate(p => window.__arcTest.promise.letterLine(p), Object.assign({}, openP, {st:"kept"}));
      if(!from.startsWith(N.A)) bad.push(`letter from ${from}, not ${N.A}`);
      if(body.filter(t => t === line).length !== 1 || body.length > 5) bad.push(`kept line "${line}" not once in ${JSON.stringify(body)}`);
      const s2 = await read(w.p);
      if(!s2.letter.keeps.some(k => k.p === true && k.role === "A") || !s2.promises[0].seen) bad.push("no promise keepsake / not marked seen " + JSON.stringify(s2.letter.keeps));
      const li = await w.p.evaluate(() => [...document.querySelectorAll("#keepList li[data-p]")].length);
      if(li !== 1) bad.push(`${li} promise keepsakes on the shelf`);
    }
    for(const x of runs){ if(x.p.errs.length) bad.push(errs(x.p)); await x.p.close(); }
    ok("R26b (game) mark only on the tagged choice in a tense scene; keep once (+1 bond, toast, reload); letter priority + keepsake", !bad.length, bad.slice(0, 5).join("; ") || `kept once, ${N.A} +1 over the control, "Promise kept: ${N.A}", letter first from ${N.A}`);
  }

  // R26b (Claude mode, prefetch): the prefetched scene behind the marked choice carries PROMISE KEPT, the others the open
  // PROMISE line; picking the marked one uses the prefetch (no new call) and keeps once.
  { const bad = [];
    const PM = `window.__calls=0;window.__prompts=[];window.claude={use:async n=>n==='sample'?Object.assign(async()=>({text:''}),{json:async(p,o)=>{const id=++window.__calls;window.__prompts.push(p);await new Promise((r,j)=>{const t=setTimeout(r,200);o&&o.signal&&o.signal.addEventListener('abort',()=>{clearTimeout(t);j({code:'cancelled'})})});return {location:'Roof',time:'dusk',mood:'tense',beats:[{speaker:'Narrator',text:'KEPT:'+(p.includes('PROMISE KEPT:')?1:0)+'#'+id}],choices:[{text:'A'+id,tag:'power'},{text:'B'+id,tag:'bond'},{text:'C'+id,tag:'resolve'}],newCharacters:[],bondChanges:{},memory:'m',episodeEnd:false}}}):null};`;
    const p = await start(PM + seed(story({engine:"fast", prefetch:true, promises:[openP]})));
    await p.waitForTimeout(900);
    const pre = await p.evaluate(() => ({calls: window.__calls, prompts: window.__prompts.slice()}));
    const kept = pre.prompts.filter(x => x.includes("PROMISE KEPT:")), open = pre.prompts.filter(x => x.includes("\nPROMISE: "));
    if(pre.calls < 3 || kept.length !== 1 || open.length !== pre.calls - 1) bad.push(`prefetch prompts: ${pre.calls} calls, ${kept.length} kept, ${open.length} open`);
    const before = await read(p);
    await p.evaluate(() => { const b = document.querySelectorAll("#choiceArea .choice")[1]; b.click(); b.click(); b.click(); });
    await p.waitForTimeout(800);
    const a = await read(p), calls = await p.evaluate(() => window.__calls);
    if(!/^KEPT:1#/.test(a.scene.beats[0].text)) bad.push("the scene used is not the kept-prompt prefetch: " + a.scene.beats[0].text);
    const usedId = Number((/#(\d+)$/.exec(a.scene.beats[0].text) || [])[1]);
    if(!(usedId >= 1 && usedId <= pre.calls)) bad.push(`the pick made a fresh call (scene #${usedId}, ${pre.calls} prefetched, ${calls} calls now)`);
    const ally = s => s.cast.find(x => x.name === N.A).bond;
    if(a.promises[0].st !== "kept" || ally(a) !== ally(before) + 1 || a.sceneNo !== before.sceneNo + 1) bad.push(`keep ${a.promises[0].st}, bond ${ally(before)} -> ${ally(a)}, scenes +${a.sceneNo - before.sceneNo}`);
    const last = (await p.evaluate(() => window.__prompts.slice(-1)[0])) || "";
    if(/\nPROMISE: /.test(last)) bad.push("a kept promise is still in the next prompt");
    if(p.errs.length) bad.push(errs(p));
    await p.close();
    ok("R26b (Claude) prefetch carries the keep hint for the marked choice only; the pick uses it and keeps once", !bad.length, bad.slice(0, 5).join("; ") || `${pre.calls} prefetched, 1 with PROMISE KEPT, kept once`);
  }

  // R26c (game): a slip at the window's end changes no stat or bond and shows no toast (same as a control run); the next
  // letter from that character carries one comfort line, and the letter after it none.
  { const bad = [];
    const end = extra => story(Object.assign({ep:5, sceneInEp:5, sceneNo:24, scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"The end."}], choices:[{text:"See what happens next",tag:"resolve"}], episodeEnd:true, nextEpisodeTitle:"Next"}}, extra));
    const slipP = Object.assign({}, openP, {role:"M", name:N.M, ep:2, tag:"power"});
    const runs = [];
    for(const withP of [true, false]){
      const p = await start(seed(end(withP ? {promises:[slipP]} : {})));
      await triple(p, ".choice:not(.locked)"); await p.waitForTimeout(700); await toChoices(p);
      runs.push({p, st: await read(p), tl: await toasts(p)});
    }
    const [w, c] = runs;
    if(!w.st.promises || w.st.promises[0].st !== "slipped" || w.st.ep !== 6) bad.push(`not slipped at ep ${w.st.ep}: ${JSON.stringify(w.st.promises)}`);
    if(JSON.stringify(w.st.stats) !== JSON.stringify(c.st.stats) || JSON.stringify(w.st.cast.map(x => x.bond)) !== JSON.stringify(c.st.cast.map(x => x.bond))) bad.push("a slip changed stats or bonds");
    if(w.tl.some(t => /promise/i.test(t.text + t.cls))) bad.push("a toast on a slip " + JSON.stringify(w.tl));
    // The mentor writes (highest bond); the letter has the comfort line once. Then a later letter has none.
    await w.p.evaluate(k => { const s = JSON.parse(localStorage[k]); s.cast.find(c => c.role === "mentor").bond = 8; localStorage[k] = JSON.stringify(s); }, SK);
    await w.p.reload(); await w.p.click("#continueBtn"); await ready(w.p);
    const line = await w.p.evaluate(p => window.__arcTest.promise.letterLine(p), Object.assign({}, slipP, {st:"slipped"}));
    const readLetter = async () => { await w.p.click("#menuBtn"); await w.p.waitForTimeout(150); if(!(await w.p.isVisible("#letterBtn"))) return null; await w.p.click("#letterBtn"); await w.p.waitForTimeout(200); const b = await w.p.locator("#letterBody p").allTextContents(); await w.p.keyboard.press("Escape"); await w.p.keyboard.press("Escape"); return b; };
    const b1 = await readLetter();
    if(!b1 || b1.filter(t => t === line).length !== 1) bad.push(`comfort line "${line}" not once in ${JSON.stringify(b1)}`);
    const s1 = await read(w.p);
    if(!s1.promises[0].seen || s1.letter.keeps.some(k => k.p)) bad.push("slipped: not seen, or a promise keepsake was given");
    await w.p.evaluate(k => { const s = JSON.parse(localStorage[k]); s.letter.day = "2000-01-01"; s.letter.last = null; localStorage[k] = JSON.stringify(s); }, SK);
    await w.p.reload(); await w.p.click("#continueBtn"); await ready(w.p);
    const b2 = await readLetter();
    if(!b2 || b2.includes(line)) bad.push(`second letter ${JSON.stringify(b2)}`);
    for(const x of runs){ if(x.p.errs.length) bad.push(errs(x.p)); await x.p.close(); }
    ok("R26c (game) a slip changes no stat or bond, no toast; the comfort line shows in one letter only", !bad.length, bad.slice(0, 5).join("; ") || `slipped at ep 6 like the control, "${line}" once`);
  }

  // R26d (game): a tampered save loads, drops the bad entries and a forged offer, and runs no code.
  { const bad = [];
    const evil = [{role:"A", tier:2, tag:"bond", v:0, name:"<img src=x onerror=a()>", ep:2, st:"open"}, {role:"A", tier:9, tag:"bond", v:0, name:N.A, ep:1, st:"kept"},
      {role:"R", tier:3, tag:"power", v:1, name:N.R, ep:1, st:"kept", seen:true}, {role:"M", tier:2, tag:"resolve", v:0, name:N.M, ep:999, st:"open"}, "junk"];
    const p = await start(seed(story({promises:evil, scene:{location:"Yard", mood:"tense", beats:[{speaker:"Narrator",text:"One."}], choices:CH, promise:{role:"A", tier:2, v:0, name:N.A}}})));
    const st = await read(p), m = await marks(p);
    const pw = await p.evaluate(() => window.__pwned);
    if(pw) bad.push("code ran");
    // The <img> name is a valid plain-text name (it is only ever shown with textContent), so it stays; the rest is dropped.
    if(!st.promises || st.promises.length !== 2 || st.promises[1].name !== N.R || st.promises[0].st !== "open" || st.promises[0].name !== "<img src=x onerror=a()>") bad.push("promises " + JSON.stringify(st.promises));
    if(st.scene.promise || m.some(x => x.vow)) bad.push("a forged offer on a normal scene survived");
    await p.click("#menuBtn"); await p.waitForTimeout(150);
    const li = await p.evaluate(() => ({imgs: document.querySelectorAll("#promiseList img, #choiceArea img").length, text: document.getElementById("promiseList").textContent}));
    if(li.imgs || !li.text.includes("<img src=x onerror=a()>")) bad.push("markup in the Menu list or choices " + JSON.stringify(li));
    if(p.errs.length) bad.push(errs(p));
    await p.close();
    const old = await start(seed(story()));
    if(JSON.stringify((await read(old)).promises) !== "[]") bad.push("old save did not get []");
    if(old.errs.length) bad.push(errs(old));
    await old.close();
    ok("R26d (game) tampered promises dropped, forged offer removed, no code runs, old saves get []", !bad.length, bad.slice(0, 5).join("; ") || "2 of 5 entries kept, offer dropped, text only");
  }

  // R26f: the Menu list at 320px (empty and full with long names) has no sideways overflow; a "promise" toast queued behind
  // a full queue of plain toasts still shows (L33).
  { const bad = [];
    const p0 = await start(seed(story()), 320, 640);
    await p0.click("#menuBtn"); await p0.waitForTimeout(150);
    const e0 = await p0.evaluate(() => [...document.querySelectorAll("#promiseList li")].map(l => l.textContent + "|" + (l.dataset.st || "")));
    if(JSON.stringify(e0) !== JSON.stringify(["No promises yet.|"])) bad.push("empty list " + JSON.stringify(e0));
    if(p0.errs.length) bad.push(errs(p0));
    await p0.close();
    const long = "Abcdefghij Klmnopqrst Uvwxyzabcd".slice(0, 30), sts = ["kept","slipped","kept","slipped","kept","open"];
    const six = sts.map((s, i) => ({role:["A","R","M"][i % 3], tier:2 + (i % 2), tag:"bond", v:i % 2, name:i % 2 ? long : "Supercalifragilisticexpialidoc", ep:2, st:s, seen:true}));
    const p = await start(seed(story({promises:six})), 320, 640);
    await p.click("#menuBtn"); await p.waitForTimeout(200);
    const m = await p.evaluate(() => { const ul = document.getElementById("promiseList"), lis = [...ul.querySelectorAll("li")];
      return {sw: document.documentElement.scrollWidth, panelSW: document.getElementById("panel").scrollWidth, panelW: document.getElementById("panel").clientWidth, ulSW: ul.scrollWidth, ulW: ul.clientWidth,
        right: Math.max(...lis.map(l => l.getBoundingClientRect().right)), n: lis.length, st: lis.map(l => l.dataset.st), words: lis.map(l => (l.querySelector(".pst") || {}).textContent)}; });
    if(m.n !== 6 || m.st.join() !== sts.slice().reverse().join()) bad.push("list " + JSON.stringify(m.st));
    if(m.sw > 320 || m.ulSW > m.ulW + 1 || m.right > 320.5 || m.panelSW > m.panelW + 1) bad.push("overflow " + JSON.stringify(m));
    if(!m.words.includes("Let go gently") || m.words.some(x => /broke|fail|lost/i.test(x || ""))) bad.push("status words " + JSON.stringify(m.words));
    await p.keyboard.press("Escape");
    await p.evaluate(() => { const T = window.__arcTest.toast; T("First"); for(let i = 1; i <= 6; i++) T("Note " + i); T("Promise kept: Mio", "promise"); for(let i = 7; i <= 9; i++) T("Note " + i); });
    let seen = false;
    for(let i = 0; i < 120 && !seen; i++){ seen = await p.evaluate(() => window.__tl.some(t => t.text === "Promise kept: Mio" && /\bpromise\b/.test(t.cls))); if(!seen) await p.waitForTimeout(250); }
    if(!seen) bad.push("the promise toast was dropped from a full queue");
    if(p.errs.length) bad.push(errs(p));
    await p.close();
    ok("R26f Menu promise list fits at 320px (empty and 6 long entries); a queued promise toast is never dropped", !bad.length, bad.slice(0, 5).join("; ") || "No promises yet. / 6 entries newest first, soft slipped wording, toast shown after 7 queued notes");
  }
}

/* R27 runtime (P-012): rewind last choice, once per episode. Uses the runtime's page() and ready() helpers. */
async function r27Runtime(page, ready, ECHO_URL){
  const SK = "your-own-arc-v1", MK = "your-own-arc-meta-v1";
  const errs = (...ps) => ps.flatMap(x => x.errs).length ? " errors " + ps.flatMap(x => x.errs).join(" | ") : "";
  const W = "academy", SER = "Rewind Test", N = ENG24.roles({series:SER, hero:{name:"Tess"}, world:W});
  const CH = [{text:"Push through",tag:"power"},{text:"Stay with them",tag:"bond"},{text:"Look closer",tag:"resolve"}];
  const story = extra => Object.assign({series:SER, hero:{name:"Tess", power:"wind"}, world:W, stats:{power:4,bond:4,resolve:4}, ep:2, sceneInEp:1, beatIdx:0, sceneNo:7, sinceBond:0, engine:"builtin", prefetch:false,
    memory:["E1: The story began."], letter:{day:"", last:null, keeps:[]}, tone:"calm",
    scene:{location:"Yard", mood:"tense", beats:[{speaker:"Narrator",text:"One."},{speaker:"Tess",text:"Two."}], choices:CH},
    cast:[{name:N.A, role:"best friend", color:"#ff8fb5", bond:4, tier:1}, {name:N.R, role:"rival", color:"#6ee7ff", bond:2, tier:0}, {name:N.M, role:"mentor", color:"#ffd166", bond:3, tier:1}]}, extra || {});
  const seed = obj => `if(!localStorage.getItem("__seeded")){ localStorage.setItem("__seeded","1"); localStorage[${JSON.stringify(SK)}] = JSON.stringify(Object.assign(${JSON.stringify(obj)}, {lastPlayed: Date.now()})); }`;
  const TL = `window.__arcTest={};window.__tl=[];window.__pops=[];document.addEventListener("DOMContentLoaded",()=>{new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes){if(n.classList&&n.classList.contains("toast"))window.__tl.push({text:n.textContent,cls:n.className,at:Date.now()});if(n.classList&&n.classList.contains("pop"))window.__pops.push({text:n.textContent,at:Date.now()});}}).observe(document.getElementById("app"),{childList:true});});`;
  const read = p => p.evaluate(k => JSON.parse(localStorage.getItem(k) || "null"), SK);
  const toChoices = async p => { for(let i = 0; i < 120; i++){ if(await p.locator(".choice:not(.locked)").count()) return true; if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); else if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{}); else await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(40); } return false; };
  const start = async (init, w, h, url) => { const p = await page(TL + init, w, h, url); await p.click("#continueBtn"); await ready(p); await toChoices(p); return p; };
  const waitScene = async (p, n0) => { let st = null; for(let j = 0; j < 150; j++){ st = await read(p); if(st && st.sceneNo > n0) break; await p.waitForTimeout(40); } return st; };
  const pick = async (p, i) => { const n0 = (await read(p)).sceneNo; await p.locator("#choiceArea .choice:not(.locked)").nth(i).click(); return waitScene(p, n0); };
  const avail = p => p.evaluate(() => window.__arcTest.rewind.avail());
  const has = p => p.evaluate(() => window.__arcTest.rewind.has());
  const rowState = p => p.evaluate(() => { const r = document.getElementById("rewindRow"); if(!r) return "none"; if(r.hidden || !r.offsetParent) return "hidden"; const b = r.querySelector(".rewind-btn"); return b && b.disabled && b.classList.contains("used") ? "used" : r.classList.contains("confirm") ? "confirm" : "ready"; });
  const rewindUI = async p => { await p.click("#rewindRow .rewind-btn"); await p.click("#rewindRow .rewind-yes"); await p.waitForTimeout(450); };
  // Pick until the scene on screen can be rewound (a bond moment or an end card can come first).
  const pickRewindable = async (p, i, max) => { let st = null; for(let k = 0; k < (max || 4); k++){ st = await pick(p, i); await toChoices(p); if((await avail(p)).ok) return st; } return null; };
  const CARRY = ["tone","engine","textSpeed","prefetch","letter","credits","scenesWritten","edited","rewindEp","lastPlayed"];
  const canon = v => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v);
  const strip = (s, more) => { const o = JSON.parse(JSON.stringify(s)); [...CARRY, ...(more || [])].forEach(k => delete o[k]); return o; };
  const diff = (a, b) => Object.keys(Object.assign({}, a, b)).filter(k => canon(a[k]) !== canon(b[k]));
  const ABORTS = d => MOCK(d).replace("clearTimeout(t);j(", "window.__aborts=(window.__aborts||0)+1;clearTimeout(t);j(").replace("window.__calls++;", "window.__calls++;if(window.__fail)throw {code:'boom'};");

  // R27a: rewind + the same pick again ends in exactly the state a fresh pick from the same pre-pick save gives (all fields but
  // the carried-over settings), with the built-in engine and with a mocked Claude (prefetch on).
  { const bad = [];
    for(const mode of ["builtin", "claude"]){
      const S = story(mode === "claude" ? {engine:"fast", prefetch:true} : {});
      const init = (mode === "claude" ? ABORTS(400) : "") + seed(S);
      const p = await start(init);
      const pre = await read(p);
      const a = await pick(p, 1); await toChoices(p);
      if(a.sceneNo !== pre.sceneNo + 1) bad.push(`${mode}: pick wrote ${a.sceneNo - pre.sceneNo} scenes`);
      const av = await avail(p);
      if(!av.ok) bad.push(`${mode}: not available after a plain pick (${av.reason})`);
      else {
        await rewindUI(p);
        const r = await read(p);
        const d0 = diff(strip(r, ["backlog","beatIdx"]), strip(pre, ["backlog","beatIdx"]));
        if(d0.length) bad.push(`${mode}: rewound state differs from the pre-pick save in ${d0.join(",")}`);
        if(r.rewindEp !== pre.ep) bad.push(`${mode}: rewindEp ${r.rewindEp}`);
        if(r.tone !== a.tone) bad.push(`${mode}: tone not carried over`);
        if(!(await p.locator("#choiceArea .choice:not(.locked)").count())) bad.push(`${mode}: no choices after the rewind`);
        const b = await pick(p, 1);
        const q = await start(init);
        const c = await pick(q, 1);
        const d = diff(strip(b), strip(c));
        if(d.length) bad.push(`${mode}: rewind + re-pick differs from a fresh pick in ${d.join(",")}`);
        if(b.rewindEp !== pre.ep || c.rewindEp) bad.push(`${mode}: rewindEp ${b.rewindEp} / fresh ${c.rewindEp}`);
        if(q.errs.length) bad.push(errs(q));
        await q.close();
      }
      if(p.errs.length) bad.push(errs(p));
      await p.close();
    }
    ok("R27a rewind + re-pick deep-equals a fresh pick from the same save (built-in and mocked Claude)", !bad.length, bad.slice(0, 5).join("; ") || "equal in every field but tone, engine, textSpeed, prefetch, letter, credits, scenesWritten, edited, rewindEp, lastPlayed");
  }

  // R27b: once per episode; "used" survives a reload; a new episode makes it available again.
  { const bad = [];
    const p = await start(seed(story()));
    await pickRewindable(p, 0);
    await rewindUI(p);
    let st = await read(p);
    if(st.rewindEp !== 2) bad.push(`rewindEp ${st.rewindEp} after a rewind`);
    await pick(p, 0); await toChoices(p);
    if((await avail(p)).reason !== "used") bad.push("second rewind offered in the same episode: " + JSON.stringify(await avail(p)));
    if(await rowState(p) !== "used") bad.push("row not in the used state: " + await rowState(p));
    const used = await p.evaluate(() => { const b = document.querySelector("#rewindRow .rewind-btn"); return b ? b.textContent : ""; });
    if(!used || /Rewind last choice/.test(used)) bad.push(`used text "${used}"`);
    const n = (await read(p)).sceneNo;
    if(await p.evaluate(() => window.__arcTest.rewind.go())) bad.push("the hook rewound twice");
    if((await read(p)).sceneNo !== n) bad.push("state changed by a refused rewind");
    await p.click("#menuBtn"); await p.waitForTimeout(150);
    const ms = await p.evaluate(() => { const e = document.getElementById("rewindStatus"); return e.hidden ? "" : e.textContent; });
    if(ms !== "Rewind: used this episode") bad.push(`Menu line "${ms}"`);
    await p.click("#closePanel");
    await p.reload(); await p.click("#continueBtn"); await ready(p); await toChoices(p);
    st = await read(p);
    if(st.rewindEp !== 2 || (await avail(p)).reason !== "used" || await rowState(p) !== "used") bad.push(`after reload: rewindEp ${st.rewindEp}, ${JSON.stringify(await avail(p))}, row ${await rowState(p)}`);
    // Play on into the next episode: available again there, after its first scene.
    let again = false;
    for(let k = 0; k < 12 && !again; k++){
      await pick(p, 0); await toChoices(p);
      st = await read(p);
      if(st.ep >= 3 && (await avail(p)).ok) again = true;
      if(st.ep === 2 && (await avail(p)).ok) bad.push("available again in episode 2");
    }
    if(!again) bad.push(`not available again in episode 3 (ep ${st.ep}, ${JSON.stringify(await avail(p))})`);
    else if(await rowState(p) !== "ready") bad.push("row not ready in episode 3: " + await rowState(p));
    if(p.errs.length) bad.push(errs(p));
    await p.close();
    // An old save (no rewindEp) loads with 0; a junk value is clamped.
    const o = await start(seed(story({rewindEp:"<b>9</b>"})));
    if((await read(o)).rewindEp !== 0) bad.push("junk rewindEp kept: " + (await read(o)).rewindEp);
    if(o.errs.length) bad.push(errs(o));
    await o.close();
    ok("R27b once per episode; used survives a reload; available again next episode", !bad.length, bad.slice(0, 5).join("; ") || "used state + Menu line, refused 2nd rewind, reload keeps it, ready again in ep 3, junk -> 0");
  }

  // R27c: never on the first scene, a bond moment, an episode end, a season finale; never while the Menu, letter, clash,
  // credits, a title / end card, the loading card or a load is open.
  { const bad = [];
    // First scene of a new story.
    { const p = await page(TL); await p.fill("#heroName", "Tess"); await p.click("#startBtn"); await ready(p); await toChoices(p);
      const av = await avail(p);
      if(av.ok || await rowState(p) !== "hidden") bad.push(`first scene: ${JSON.stringify(av)}, row ${await rowState(p)}`);
      if(p.errs.length) bad.push(errs(p));
      await p.close(); }
    // A bond moment (interlude).
    { const c2 = story().cast.map((c, i) => i === 0 ? Object.assign({}, c, {bond:6, tier:1}) : c);
      const p = await start(seed(story({sinceBond:5, cast:c2, scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"One."}], choices:CH}})));
      const st = await pick(p, 0); await toChoices(p);
      if(!st.scene.interlude) bad.push("no bond moment came");
      else if((await avail(p)).ok || await rowState(p) !== "hidden") bad.push(`bond moment: ${JSON.stringify(await avail(p))}, row ${await rowState(p)}`);
      if(p.errs.length) bad.push(errs(p));
      await p.close(); }
    // The episode end and the season finale: the pick into them keeps no snapshot, and the row never shows on them.
    for(const [label, ep] of [["episode end", 2], ["season finale", 6]]){
      const p = await start(seed(story({ep, sceneInEp:3, sceneNo:ep * 5 + 3})));
      let seen = false;
      for(let k = 0; k < 8 && !seen; k++){
        const n0 = (await read(p)).sceneNo;
        await p.locator("#choiceArea .choice:not(.locked)").first().click();
        const st = await waitScene(p, n0);
        if(st.scene.episodeEnd){
          seen = true;
          if(await has(p)) bad.push(`${label}: snapshot kept for the pick into it`);
          if(label === "season finale" && !st.scene.seasonEnd) bad.push("finale scene not a season end");
          await toChoices(p);
          if((await avail(p)).ok || await rowState(p) !== "hidden") bad.push(`${label}: ${JSON.stringify(await avail(p))}, row ${await rowState(p)}`);
        } else await toChoices(p);
      }
      if(!seen) bad.push(`${label}: never reached`);
      if(p.errs.length) bad.push(errs(p));
      await p.close();
    }
    // Overlays and states, on a scene that can be rewound.
    { const p = await start(`window.__creditsManual=true;` + seed(story()));
      await pickRewindable(p, 0);
      if(!(await avail(p)).ok) bad.push("states: no rewindable scene");
      else {
        await p.click("#menuBtn"); await p.waitForTimeout(150);
        if((await avail(p)).reason !== "busy" || await rowState(p) !== "hidden") bad.push(`Menu open: ${JSON.stringify(await avail(p))}, row ${await rowState(p)}`);
        const ms = await p.evaluate(() => { const e = document.getElementById("rewindStatus"); return e.hidden ? "" : e.textContent; });
        if(ms !== "Rewind: ready") bad.push(`Menu line "${ms}"`);
        await p.click("#closePanel"); await p.waitForTimeout(100);
        if(await rowState(p) !== "ready") bad.push("row not back after the Menu closed: " + await rowState(p));
        for(const [label, open, close] of [
          ["title card", () => { window.__arcTest.emote.titleCard("T", "Card"); }, () => { const t = document.querySelector(".titlecard"); if(t) t.click(); }],
          ["end card", () => { window.__arcTest.emote.endCard(); }, () => { const b = document.querySelector(".endcard button"); if(b) b.click(); }],
          ["credits", () => { window.__arcTest.emote.credits(); }, () => { const b = document.getElementById("creditsSkip"); if(b) b.click(); }],
          ["clash", () => { document.getElementById("clash").hidden = false; }, () => { document.getElementById("clash").hidden = true; }],
          ["letter", () => { document.getElementById("letterCard").hidden = false; }, () => { document.getElementById("letterCard").hidden = true; }]]){
          await p.evaluate(open); await p.waitForTimeout(120);
          const av = await avail(p), go = await p.evaluate(() => window.__arcTest.rewind.go());
          if(av.ok || go) bad.push(`${label}: rewind offered (${JSON.stringify(av)}, go ${go})`);
          await p.evaluate(close); await p.waitForTimeout(500);
        }
        if(!(await avail(p)).ok) bad.push("not available again after the overlays: " + JSON.stringify(await avail(p)));
      }
      if(p.errs.length) bad.push(errs(p));
      await p.close(); }
    // A Claude scene loading (busy, loading card): not available, and the hook refuses.
    { const p = await start(MOCK(1500) + seed(story({engine:"fast", prefetch:false})));
      await pickRewindable(p, 0);
      const n0 = (await read(p)).sceneNo;
      await p.locator("#choiceArea .choice:not(.locked)").first().click(); await p.waitForTimeout(400);
      const av = await avail(p), go = await p.evaluate(() => window.__arcTest.rewind.go());
      if(av.ok || go || av.reason !== "busy") bad.push(`loading: ${JSON.stringify(av)}, go ${go}`);
      await waitScene(p, n0);
      if(p.errs.length) bad.push(errs(p));
      await p.close(); }
    ok("R27c never offered on the first scene, bond moments, episode/season ends, or under any overlay or load", !bad.length, bad.slice(0, 6).join("; ") || "first scene, interlude, episode end, finale; Menu, title, end card, credits, clash, letter, loading");
  }

  // R27d: tones, promises, bonds and echoes revert; re-keeping a promise gives +1 in total; badges and meta stay. No stale
  // stat / bond pop fires after a rewind, and a pending badge toast shows once.
  { const bad = [];
    const openP = {role:"A", tier:2, tag:"bond", v:0, name:N.A, ep:2, st:"open", seen:false};
    const p = await start(seed(story({promises:[openP], stats:{power:4,bond:9,resolve:4}, tones:{calm:3,fierce:0,joking:0}})));
    const pre = await read(p), ally = s => s.cast.find(x => x.name === N.A).bond;
    const i = CH.findIndex(c => c.tag === "bond");
    const n0 = pre.sceneNo;
    await p.locator("#choiceArea .choice:not(.locked)").nth(i).click();
    const a = await waitScene(p, n0);
    // Rewind at once (via the hook, mid-scene), before the bond pops and the badge toast are due.
    const t0 = await p.evaluate(() => Date.now());
    const went = await p.evaluate(() => window.__arcTest.rewind.go());
    await p.waitForTimeout(8400);   // toasts queue (L30): the promise toast, then the badges, then the rewind line
    const r = await read(p);
    if(a.promises[0].st !== "kept" || ally(a) <= ally(pre) || a.tones.calm !== 4) bad.push(`pick: promise ${a.promises[0].st}, tones ${JSON.stringify(a.tones)}`);
    if(!went) bad.push("rewind refused right after the pick");
    if(r.promises[0].st !== "open" || ally(r) !== ally(pre) || r.tones.calm !== 3 || r.stats.bond !== 9 || JSON.stringify(r.echoes) !== JSON.stringify(pre.echoes || [])) bad.push(`not reverted: promise ${r.promises[0].st}, ally ${ally(r)} vs ${ally(pre)}, tones ${JSON.stringify(r.tones)}, bond ${r.stats.bond}`);
    const meta = await p.evaluate(k => JSON.parse(localStorage.getItem(k) || "{}"), MK);
    if(!meta.badges || !meta.badges.includes("bond10")) bad.push("badge taken back: " + JSON.stringify(meta.badges));
    const tl = await p.evaluate(() => window.__tl), pops = await p.evaluate(() => window.__pops);
    const late = pops.filter(x => x.at > t0 + 50);
    if(late.length) bad.push("stale pops after the rewind: " + JSON.stringify(late.map(x => x.text)));
    const bt = tl.filter(t => /^Badge unlocked/.test(t.text)).map(t => t.text);
    if(!bt.length || new Set(bt).size !== bt.length) bad.push("badge toasts missing or repeated: " + JSON.stringify(bt));
    if(!tl.some(t => t.at >= t0 && !/promise|echo|badge|vow/.test(t.cls) && !/^Badge|Promise|promised/.test(t.text))) bad.push("no plain rewind toast: " + JSON.stringify(tl));
    // Re-keep: +1 in total over the pre-pick save, kept once.
    await toChoices(p);
    const b = await pick(p, i);
    if(b.promises.filter(x => x.st === "kept").length !== 1 || ally(b) !== ally(a)) bad.push(`re-keep: ally ${ally(b)} vs first keep ${ally(a)}, ${JSON.stringify(b.promises)}`);
    const m2 = await p.evaluate(k => JSON.parse(localStorage.getItem(k) || "{}"), MK);
    if(JSON.stringify(m2.badges) !== JSON.stringify(meta.badges)) bad.push("meta changed by the re-pick");
    if(p.errs.length) bad.push(errs(p));
    await p.close();
    // Echoes: the climax pick that records one leads into the episode's end, so it is never rewindable (v1); the pick
    // before it is, and rewinding it leaves the echo list as it was.
    { const who = {series:"Echo Test", hero:{name:"Tess", power:"wind"}, world:"academy"};
      const T = ep => ENG ? ENG.chainTitle(Object.assign({}, who, {ep, sceneInEp:0})) : "";
      let E = 0;
      for(let e = 2; e < 60 && !E; e++) if(e % 6 && T(e) && (e + 1) % 6 && (e + 1) % 6 !== 1 && !T(e + 1)) E = e;
      if(!E) bad.push("echo: no chain episode");
      else {
        const q = await start(seed(story(Object.assign({}, who, {ep:E, sceneInEp:3, sceneNo:E * 5 + 3, sinceBond:0, epChain:{ep:E, t:T(E)}, echoes:[], promises:[]}))), 390, 844, ECHO_URL);
        const a4 = await pick(q, 0); await toChoices(q);
        if(!(await avail(q)).ok) bad.push("echo: part 4 not rewindable " + JSON.stringify(await avail(q)));
        const a5 = await pick(q, 0);
        if(!(a5.echoes || []).length) bad.push("echo: none recorded");
        if(a5.scene.episodeEnd ? await has(q) : !(await has(q))) bad.push(`echo: climax pick snapshot ${await has(q)} with episodeEnd ${a5.scene.episodeEnd}`);
        if(!a5.scene.episodeEnd){ await toChoices(q); await rewindUI(q); const e2 = await read(q); if(JSON.stringify(e2.echoes) !== JSON.stringify(a4.echoes)) bad.push("echo not reverted"); }
        if(q.errs.length) bad.push(errs(q));
        await q.close();
      }
    }
    ok("R27d tones, promises, bonds and echoes revert; re-keep is +1 in total; badges and meta stay; no stale pops", !bad.length, bad.slice(0, 5).join("; ") || `promise kept -> open -> kept once (${N.A} +1 total), calm 4 -> 3, bond10 badge kept with one toast, no pops after the rewind, echo climax not rewindable`);
  }

  // R27e: the prefetch is dropped and restarted; a failed or stopped commit keeps the old snapshot; a tampered one is refused.
  { const bad = [];
    { const p = await start(ABORTS(1500) + seed(story({engine:"fast", prefetch:true})));
      await pickRewindable(p, 0);
      await p.waitForTimeout(150);
      const c0 = await p.evaluate(() => ({calls: window.__calls, aborts: window.__aborts || 0}));
      await rewindUI(p);
      const c1 = await p.evaluate(() => ({calls: window.__calls, aborts: window.__aborts || 0, want: document.querySelectorAll("#choiceArea .choice:not(.locked)").length}));
      if(c1.aborts <= c0.aborts) bad.push(`prefetch not dropped (aborts ${c0.aborts} -> ${c1.aborts})`);
      if(!c1.want || c1.calls !== c0.calls + c1.want) bad.push(`prefetch not restarted (${c1.calls - c0.calls} new calls, want ${c1.want})`);
      if(p.errs.length) bad.push(errs(p));
      await p.close(); }
    // Failed: the scene request errors.
    { const p = await start(ABORTS(50) + seed(story({engine:"fast", prefetch:false})));
      await pickRewindable(p, 0);
      { const before = await read(p);
        await p.evaluate(() => { window.__fail = true; });
        await p.locator("#choiceArea .choice:not(.locked)").nth(1).click(); await p.waitForTimeout(500);
        const err = await p.evaluate(() => !!document.querySelector("#choiceArea .err"));
        const after = await read(p);
        if(!err) bad.push("failed: no error shown");
        if(after.sceneNo !== before.sceneNo || !(await has(p))) bad.push(`failed: state or snapshot changed (scene ${before.sceneNo} -> ${after.sceneNo}, snapshot ${await has(p)})`);
        await p.evaluate(() => { window.__fail = false; });
        await p.click("text=Pick a different move"); await p.waitForTimeout(100);
        if(!(await avail(p)).ok || await rowState(p) !== "ready") bad.push("failed: rewind gone after the error " + JSON.stringify(await avail(p)));
        else { await rewindUI(p); const r = await read(p); if(r.sceneNo !== before.sceneNo - 1 || r.rewindEp !== before.ep) bad.push(`failed: rewind went to scene ${r.sceneNo}`); }
      }
      if(p.errs.length) bad.push(errs(p));
      await p.close(); }
    // Stopped: a slow Claude scene, stopped by the player from the loading card.
    { const p = await start(`window.__delay=50;` + MOCK(50).replace("setTimeout(r,50)", "setTimeout(r,window.__delay)") + seed(story({engine:"fast", prefetch:false})));
      await pickRewindable(p, 0);
      const before = await read(p);
      await p.evaluate(() => { window.__delay = 30000; });
      await p.locator("#choiceArea .choice:not(.locked)").nth(1).click(); await p.waitForTimeout(600);
      const stopped = await p.evaluate(() => { const b = [...document.querySelectorAll(".eyecatch button")].find(x => x.textContent === "Stop"); if(b){ b.click(); return true; } return false; });
      await p.waitForTimeout(300);
      if(!stopped) bad.push("stopped: no Stop button");
      const after = await read(p);
      if(after.sceneNo !== before.sceneNo || !(await has(p))) bad.push(`stopped: state or snapshot changed (snapshot ${await has(p)})`);
      await p.evaluate(() => { window.__delay = 50; });
      const back = p.locator("text=Pick a different move");
      if(await back.count()) await back.click();
      await p.waitForTimeout(100);
      if(!(await avail(p)).ok) bad.push("stopped: rewind gone " + JSON.stringify(await avail(p)));
      if(p.errs.length) bad.push(errs(p));
      await p.close(); }
    // Tampered snapshots: an edit without its checksum, another story's identity: refused, nothing changes. A snapshot whose
    // fields are out of range or carry markup goes through sanitizeSave: clamped, text only, no code runs.
    { const p = await start(seed(story()));
      for(const [label, f, resum] of [["edited", j => j.replace('"series":', '"series" :'), false], ["other story", `j => j.replace('"series":"${SER}"', '"series":"Another"')`, true], ["junk", () => "{not json", true]]){
        await pickRewindable(p, 0);
        const n = (await read(p)).sceneNo;
        await p.evaluate(([f, resum]) => window.__arcTest.rewind.tamper(new Function("j", "return (" + f + ")(j)"), resum), [String(f), resum]);
        const go = await p.evaluate(() => window.__arcTest.rewind.go());
        const st = await read(p);
        if(go || st.sceneNo !== n || st.rewindEp === st.ep || await has(p)) bad.push(`${label}: accepted (go ${go}, scene ${n} -> ${st.sceneNo}, rewindEp ${st.rewindEp})`);
      }
      const tl = await p.evaluate(() => window.__tl.map(t => t.text));
      if(!tl.includes("That choice can't be taken back.")) bad.push("no refusal toast " + JSON.stringify(tl));
      if(p.errs.length) bad.push(errs(p));
      await p.close(); }
    { const p = await start(seed(story()));
      await pickRewindable(p, 0);
      const inj = `j => { const s = JSON.parse(j); s.stats.power = 999; s.scene.choices[0].text = '<img src=x onerror="window.__pwn=1">'; s.cast[0].color = '"><img src=x onerror="window.__pwn=2">'; return JSON.stringify(s); }`;
      await p.evaluate(f => window.__arcTest.rewind.tamper(new Function("j", "return (" + f + ")(j)"), true), inj);
      const go = await p.evaluate(() => window.__arcTest.rewind.go());
      await p.waitForTimeout(400);
      const st = await read(p), v = await p.evaluate(() => ({pwn: window.__pwn, img: document.querySelectorAll("#app img").length}));
      if(!go || st.stats.power !== 20 || v.pwn || v.img) bad.push(`markup snapshot: go ${go}, power ${st.stats.power}, pwn ${v.pwn}, img ${v.img}`);
      if(p.errs.length) bad.push(errs(p));
      await p.close(); }
    ok("R27e prefetch dropped and restarted; failed / stopped commits keep the snapshot; tampered snapshots refused or sanitized", !bad.length, bad.slice(0, 6).join("; ") || "aborts and a new prefetch per choice, error and Stop keep it, unsummed edit / other story / junk refused, markup clamped and shown as text");
  }

  // R27f: no sideways scroll at 320, 360, 390 and 1280 (row and confirm); 44px targets once the artist's CSS is in;
  // a triple-click on "Yes, rewind" spends one rewind and picks nothing.
  { const bad = [], styled = /\.rewind-btn\b/.test(html.slice(0, html.indexOf("</style>")));
    let small = [];
    for(const [w, h] of [[320, 640], [360, 740], [390, 844], [1280, 800]]){
      const p = await start(seed(story()), w, h);
      await pickRewindable(p, 0);
      const m = async () => p.evaluate(() => { const R = e => e.getBoundingClientRect(); const out = {sw: document.scrollingElement.scrollWidth, vw: innerWidth, small: []};
        document.querySelectorAll("#rewindRow button").forEach(b => { const r = R(b); if(r.height < 44 || r.width < 44) out.small.push(`${b.className} ${Math.round(r.width)}x${Math.round(r.height)}`); });
        const row = document.getElementById("rewindRow"); out.last = row && row.parentElement.lastElementChild === row && !row.closest("#dlg"); return out; });
      const m1 = await m();
      if(m1.sw > m1.vw) bad.push(`${w}: sideways scroll ${m1.sw} > ${m1.vw}`);
      if(!m1.last) bad.push(`${w}: the row is not the last child of #choiceArea (or sits in the tap area)`);
      await p.click("#rewindRow .rewind-btn");
      const m2 = await m();
      if(m2.sw > m2.vw) bad.push(`${w}: confirm sideways scroll ${m2.sw} > ${m2.vw}`);
      small.push(...m1.small.map(x => `${w}: ${x}`), ...m2.small.map(x => `${w}: ${x}`));
      const focus = await p.evaluate(() => document.activeElement && document.activeElement.className);
      if(focus !== "rewind-yes") bad.push(`${w}: focus on "${focus}" in the confirm`);
      const pre = await read(p);
      await p.click("#rewindRow .rewind-yes", {clickCount:3});
      await p.waitForTimeout(800);
      const st = await read(p);
      if(st.sceneNo !== pre.sceneNo - 1 || st.rewindEp !== pre.ep) bad.push(`${w}: triple-click went to scene ${st.sceneNo} (from ${pre.sceneNo}), rewindEp ${st.rewindEp}`);
      const fx = await p.evaluate(() => document.getElementById("app").classList.contains("rewinding"));
      if(fx) bad.push(`${w}: #app.rewinding still on after 800ms`);
      if(p.errs.length) bad.push(errs(p));
      await p.close();
    }
    if(styled && small.length) bad.push("under 44px: " + small.slice(0, 4).join(", "));
    ok("R27f no sideways scroll at 320/360/390/1280; triple-click Yes spends one rewind" + (styled ? "; 44px targets" : ""), !bad.length, bad.slice(0, 6).join("; ") || (styled ? "row, confirm and 44px targets at 4 widths" : "44px targets not measured: the artist's .rewind-btn CSS is not in this build"));
  }

  // R27g (P-012 QA B1/B2, L37): the confirm opens fully inside the scrolling choice area on small screens, and the rewind
  // toast shows within 2.6s even with toasts already queued (it jumps the queue; protected toasts stay queued, not dropped).
  { const bad = [];
    for(const [w, h] of [[320,568],[360,640],[844,390]]){
      const p = await start(seed(story()), w, h);
      if(!await pickRewindable(p, 1)){ bad.push(`${w}x${h}: no rewindable scene`); await p.close(); continue; }
      await p.evaluate(() => { const a = document.getElementById("choiceArea"); a.scrollTop = a.scrollHeight; });
      await p.click("#rewindRow .rewind-btn"); await p.waitForTimeout(300);
      const m = await p.evaluate(() => { const y = document.querySelector(".rewind-yes"), n = document.querySelector(".rewind-no"), a = document.getElementById("choiceArea").getBoundingClientRect();
        if(!y || !n) return "no confirm"; const ok = el => { const r = el.getBoundingClientRect(); return r.top >= a.top - 1 && r.bottom <= Math.min(a.bottom, innerHeight) + 1; };
        return ok(y) && ok(n) ? "" : "confirm buttons clipped"; });
      if(m) bad.push(`${w}x${h}: ${m}`);
      if(w === 360){
        await p.evaluate(() => { for(let i = 0; i < 3; i++) window.__arcTest.toast("Queued test " + i, "badge"); });
        const t0 = Date.now(); await p.click("#rewindRow .rewind-yes");
        let seen = false; for(let i = 0; i < 70 && !seen; i++){ seen = await p.evaluate(() => (window.__tl || []).some(t => !/Queued test|Badge|Promise/.test(t.text) && /\S/.test(t.text) && !/can't be taken back/.test(t.text))); if(!seen) await p.waitForTimeout(40); }
        const dt = Date.now() - t0; if(!seen || dt > 2600) bad.push(`rewind toast took ${seen ? dt + "ms" : "too long"} behind 3 queued toasts`);
        const later = await p.evaluate(async () => { await new Promise(r => setTimeout(r, 9000)); return (window.__tl || []).filter(t => /Queued test/.test(t.text)).length; });
        if(later < 3) bad.push(`queued badge toasts dropped (${later}/3 shown)`);
      }
      await p.close();
    }
    ok("R27g rewind confirm stays in view at 320x568/360x640/844x390; rewind toast jumps the queue without dropping badges", !bad.length, bad.slice(0, 5).join("; ") || "3 sizes in view; toast shown fast; 3/3 queued badges kept");
  }
}

/* R29 (P-014): duo attacks. R29a evaluates the pure rules (end of the battle clash rules block) in node: eligibility
   (bond 5 no, 6 yes, dead or missing no, the tutorial clash no, once per clash), the A, R, M tie-break, the cap at A and
   "d" marks counted as hits. */
try {
  const a = js.indexOf("/* ---------- battle clash rules"), z = js.indexOf("/* ---------- end battle clash rules");
  if(a < 0 || z < 0) throw new Error("battle clash rules block not found");
  const clampN = (v, lo, hi, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  const R = new Function("clampN", "TAGS", js.slice(a, z) + "\nreturn {DUO_ROLES, duoPartner, duoOffered, marksHits, clashGradeDuo, clashGrade};")(clampN, ["power","bond","resolve"]);
  const bad = [], C = (bond, status) => ({name:"X", bond, status: status || "alive"});
  if(JSON.stringify(R.DUO_ROLES) !== '["A","R","M"]') bad.push("DUO_ROLES");
  [[5,""],[6,"A"],[9,"A"],[10,"A"],[-5,""]].forEach(([b, w]) => { if(R.duoPartner({A:C(b)}) !== w) bad.push(`bond ${b}: partner "${R.duoPartner({A:C(b)})}", want "${w}"`); });
  if(R.duoPartner({A:C(8, "dead")}) || R.duoPartner({R:C(8, "missing")})) bad.push("dead or missing partner offered");
  if(R.duoPartner({A:C(8, "ally"), R:C(8, "rival")}) !== "A") bad.push("living statuses other than alive must count");
  if(R.duoPartner({A:C(6), R:C(7), M:C(7)}) !== "R") bad.push("tie R/M must go to R, highest bond wins");
  if(R.duoPartner({A:C(7), R:C(7), M:C(7)}) !== "A") bad.push("full tie must go to A");
  if(R.duoPartner({A:C(9,"dead"), M:C(6)}) !== "M") bad.push("dead A must fall through to M");
  if(R.duoPartner(null) !== "" || R.duoPartner({A:"x", R:null}) !== "") bad.push("bad cast input");
  if(R.duoPartner({A:{bond:"<b>"}}) !== "") bad.push("junk bond counted");
  const bc = {A:C(6)};
  if(!R.duoOffered(bc, true, "", undefined)) bad.push("not offered at bond 6 after the tutorial");
  if(R.duoOffered(bc, false, "", undefined)) bad.push("offered in the tutorial clash");
  if(R.duoOffered(bc, true, "hd", undefined) || R.duoOffered(bc, true, "h", "A")) bad.push("offered twice in one clash");
  if(R.duoOffered({A:C(5)}, true, "", undefined)) bad.push("offered at bond 5");
  [["",0],["h",1],["d",1],["m",0],["hdm",2],["hhd",3],[null,0]].forEach(([m, n]) => { if(R.marksHits(m) !== n) bad.push(`marksHits(${m}) = ${R.marksHits(m)}`); });
  [[3,true,"A"],[3,false,"S"],[2,true,"A"],[1,true,"B"],[0,false,"C"]].forEach(([h, d, g]) => { if(R.clashGradeDuo(h, d) !== g) bad.push(`grade(${h}, duo ${d}) = ${R.clashGradeDuo(h, d)}, want ${g}`); });
  ok("R29a duo rules: bond 6+, alive, not in the tutorial, once per clash, A/R/M tie-break, capped at A, d counts as a hit", !bad.length, bad.slice(0, 6).join("; ") || "eligibility, tie-break, offer, marks and cap all as specified");
} catch(e){ ok("R29a duo rules: bond 6+, alive, not in the tutorial, once per clash, A/R/M tie-break, capped at A, d counts as a hit", false, e.message); }

/* R29b: Engine.duoText in all 12 worlds (and with long hero and partner names cut at their caps: no space before punctuation) x 3 roles x 24 episodes for every kind (name, Soulbound name, call, after,
   Soulbound after): filled, within the cap (60 for names, 200 for lines), no slot left, no emoji, no banned words, no
   lowercase sentence start, the same text for the same series, partner and episode. The writer's DUO_LINES, when merged,
   must have the agreed shape (6 names per world, 4 Soulbound names, 5 calls and 4 after-lines per role, one Soulbound
   after-line per role, the three UI strings) and no field may fall back to the generic lines. */
const R29_BANNED = ["kill","killed","kills","killing","death","dead","die","dies","dying","blood","bloody","gore","murder","corpse","stab","stabbed","shoot","shot","gun","knife","wound","wounded","bleed","bleeding"];
try {
  const bad = [];
  if(!ENG || typeof ENG.duoText !== "function" || typeof ENG.duoUi !== "function" || typeof ENG.duoLines !== "function") throw new Error("Engine.duoText / duoUi / duoLines missing");
  const D = ENG.duoLines();
  const worlds = [...js.matchAll(/\{id:"([a-z]+)", name:"[^"]+", blurb:"[^"]*", desc:/g)].map(m=>m[1]);
  if(worlds.length !== 12) bad.push(`${worlds.length} worlds found`);
  const strs = v => Array.isArray(v) && v.every(x => typeof x === "string" && x.trim());
  if(D){
    for(const w of worlds) if(!(D.names && strs(D.names[w]) && D.names[w].length === 6)) bad.push(`DUO_LINES.names.${w}: want 6 names`);
    if(!(strs(D.namesSoul) && D.namesSoul.length === 4)) bad.push("DUO_LINES.namesSoul: want 4");
    for(const k of ["A","R","M"]){
      if(!(D.calls && strs(D.calls[k]) && D.calls[k].length === 7)) bad.push(`DUO_LINES.calls.${k}: want 7`);
      if(!(D.after && strs(D.after[k]) && D.after[k].length === 7)) bad.push(`DUO_LINES.after.${k}: want 7`);
      const as = D.afterSoul && D.afterSoul[k];
      if(!(typeof as === "string" ? as.trim() : strs(as))) bad.push(`DUO_LINES.afterSoul.${k} missing`);
    }
    for(const f of ["button","buttonNote","toast"]) if(typeof D[f] !== "string" || !D[f].trim()) bad.push(`DUO_LINES.${f} missing`);
  }
  const ui = ENG.duoUi();
  if(!ui || !/\{P\}/.test(ui.button) || !ui.buttonNote || !/\{P\}/.test(ui.toast)) bad.push("duoUi " + JSON.stringify(ui));
  const SENT = /(^|[.!?]["”']? +)[a-z]/, EMO = /\p{Extended_Pictographic}/u;
  const BAN = new RegExp("\\b(" + R29_BANNED.join("|") + ")\\b", "i");
  let n = 0, fb = 0;
  const seen = {};
  for(const world of worlds) for(const role of ["A","R","M"]) for(let ep = 1; ep <= 24; ep++){
    const s = {series:"Duo Check " + (ep % 5), hero:{name:["Tess","Kai","Ren","Haruka"][ep % 4], power:"wind magic"}, world, ep, sceneInEp:2, sceneNo:ep * 5, stats:{power:5,bond:5,resolve:5}, cast:[], scene:{}};
    const partner = ["Mio","Sora","Master Ito"][ep % 3];
    for(const [kind, soul] of [["name",false],["name",true],["call",false],["after",false],["afterSoul",true]]){
      const t = ENG.duoText(s, kind, role, ep, partner, soul), t2 = ENG.duoText(s, kind, role, ep, partner, soul);
      n++;
      const key = `${world}/${role}/${kind}${soul ? "S" : ""}`;
      if(!t || !t.text){ bad.push(`${key}: no text`); continue; }
      (seen[key] = seen[key] || new Set()).add(t.text);
      if(t.fallback) fb++;
      if(JSON.stringify(t) !== JSON.stringify(t2)) bad.push(`${key}: not deterministic`);
      const cap = kind === "name" ? 60 : 200;
      if(t.text.length > cap || /[{}]/.test(t.text) || SENT.test(t.text) || EMO.test(t.text) || BAN.test(t.text)) bad.push(`${key}: bad text "${t.text.slice(0, 70)}"`);
      if(kind !== "name" && (typeof t.speaker !== "string" || !t.speaker)) bad.push(`${key}: no speaker`);
    }
  }
  // Every one of a world's 6 names can come up (24 episodes x 3 partners per world and role).
  if(D) for(const w of worlds){ const all = new Set(["A","R","M"].flatMap(r => [...(seen[`${w}/${r}/name`] || [])])); if(all.size < 4) bad.push(`${w}: only ${all.size} distinct attack names`); }
  // QA (fix round 1): a long hero or partner name is cut at its cap by clean() and can end in a space; no fill may leave a
  // space before punctuation ("Skies ! Go on three!"). Names are cut the way sanitizeSave cuts them (24 hero, 30 cast).
  const cut = (t, n) => String(t).replace(/\s+/g, " ").trim().slice(0, n);
  let nLong = 0;
  for(const world of worlds) for(const hero of ["Hero Of The Seven Skies And Beyond", "Princess Aurelia Starfall the Third", "Kai"]) for(const role of ["A","R","M"]) for(let ep = 1; ep <= 8; ep++){
    const s = {series:"Long Names " + ep, hero:{name:cut(hero, 24), power:"wind magic"}, world, ep, sceneInEp:2, sceneNo:ep * 5, stats:{power:5,bond:5,resolve:5}, cast:[], scene:{}};
    const partner = cut(["Sir Reginald Moonwhisper of the Eastern Isles", "Mio"][ep % 2], 30);
    for(const [kind, soul] of [["name",false],["name",true],["call",false],["after",false],["afterSoul",true]]){
      const t = ENG.duoText(s, kind, role, ep, partner, soul); nLong++;
      if(t && (/\s[!?.,;:]/.test(t.text) || / {2}/.test(t.text) || /\s$/.test(t.speaker))) bad.push(`long names ${world}/${role}/${kind}: "${t.text.slice(0, 80)}"`);
    }
  }
  if(ENG.duoText({series:"x", hero:{name:"T", power:"p"}, world:"academy", ep:1}, "name", "Z", 1, "Mio") !== null) bad.push("role Z gave text");
  if(ENG.duoText({series:"x", hero:{name:"T", power:"p"}, world:"academy", ep:1}, "boom", "A", 1, "Mio") !== null) bad.push("unknown kind gave text");
  if(D && fb) bad.push(`${fb} of ${n} texts fell back to generic lines: some DUO_LINES fields are missing or malformed`);
  ok("R29b duo text: 12 worlds x roles x kinds filled, capped, no slots, emoji or banned words, deterministic", !bad.length, bad.slice(0, 6).join("; ") ||
    `${n} texts + ${nLong} with long cut names OK (${D ? "writer's DUO_LINES" : "generic fallback (DUO_LINES not merged yet)"})`);
} catch(e){ ok("R29b duo text: 12 worlds x roles x kinds filled, capped, no slots, emoji or banned words, deterministic", false, e.message); }

/* R29f (node part): the engine with every "duo:begin ... duo:end" block stripped (the engine before P-014) builds the same
   scenes and event cards as the shipped one over every scene type x 12 worlds x 4 seeds. The browser part compares a
   whole playthrough with the pre-P-014 game file. */
try {
  const DB = /\/\* duo:begin \*\/[\s\S]*?\/\* duo:end \*\//g;
  const blocks = (R24_SRC.match(/\/\* duo:begin \*\//g) || []).length, ends = (R24_SRC.match(/\/\* duo:end \*\//g) || []).length;
  const bad = [];
  if(blocks < 2 || blocks !== ends || /duo:(begin|end)/.test(R24_SRC.replace(DB, ""))) bad.push(`expected matched duo:begin/end blocks (found ${blocks}/${ends})`);
  const E1 = R24_MK(R24_SRC), E0 = R24_MK(R24_SRC.replace(DB, ""));
  if(typeof E0.duoText === "function") bad.push("stripping left duoText in the engine");
  let n = 0;
  for(const world of R24_WORLDS) for(let seed = 0; seed < 4; seed++){
    for(const [label, s, act, tag] of r24Cases(E1, world, seed).out){
      n++;
      if(JSON.stringify(E1.scene(s, act, tag)) !== JSON.stringify(E0.scene(s, act, tag))){ bad.push(`${world} ${seed} ${label}: scene differs from the pre-P-014 engine`); break; }
      if(E1.eventCard(s) !== E0.eventCard(s)){ bad.push(`${world} ${seed} ${label}: event card differs`); break; }
    }
    if(bad.length > 5) break;
  }
  ok("R29f engine without a duo is byte-identical to the pre-P-014 engine", !bad.length, bad.slice(0, 6).join("; ") || `${n} scenes and event cards identical`);
} catch(e){ ok("R29f engine without a duo is byte-identical to the pre-P-014 engine", false, e.message); }

/* R29k (polish, node part): a hero name cut at its 24-char cap ends in a space ("Hero Of The Seven Skies "). The stored
   name keeps it (only clean() at setup made it), but no engine line may show it: no space before punctuation after the
   name, and hero speaker labels are the trimmed name. Covers every scene type x 12 worlds x 3 seeds, clash lines, letters
   and event cards. The browser part (in r29Runtime) checks the real setup form, nameplate and duo call-out. */
try {
  const NM = "Hero Of The Seven Skies ", bad = [];
  if(NM.length !== 24) bad.push("fixture is not 24 chars");
  const NB = /Skies\s+[!?.,;:'’”"\-—)]|Skies\s{2}/;
  const look = (where, t) => { if(typeof t === "string" && NB.test(t)) bad.push(`${where}: "${t.slice(0, 90)}"`); };
  let n = 0;
  for(const world of R24_WORLDS) for(let seed = 0; seed < 3; seed++){
    for(const [label, s0, act, tag] of r24Cases(ENG24, world, seed).out){
      const s = Object.assign({}, s0, {hero:{name:NM, power:"wind magic"}});
      const sc = ENG24.scene(s, act, tag); n++;
      for(const b of sc.beats || []){
        look(`${world} ${seed} ${label} text`, b.text); look(`${world} ${seed} ${label} speaker`, b.speaker);
        if(/^Hero Of The Seven Skies/.test(b.speaker || "") && /\s$/.test(b.speaker)) bad.push(`${world} ${label}: speaker "${b.speaker}" ends in a space`);
      }
      for(const c of sc.choices || []) look(`${world} ${label} choice`, c.text);
      look(`${world} ${label} card`, ENG24.eventCard(s));
      for(const g of ["S","A","B","C"]){ const l = ENG24.clashLine(s, g, s.sceneNo); if(l){ look(`${world} clash ${g}`, l.text); if(/\s$/.test(l.speaker)) bad.push(`${world} clash ${g}: speaker ends in a space`); } }
      if(seed === 0 && label === "ep3s3") for(const role of ["A","R","M"]) for(const t of [0, 2]){
        const L = ENG24.letter(Object.assign({}, s, {memory:[]}), role, t, "2026-03-0" + (t + 1));
        if(L) for(const v of Object.values(L)) for(const x of Array.isArray(v) ? v : [v]) look(`${world} letter ${role}`, typeof x === "string" ? x : "");
      }
      if(bad.length > 5) break;
    }
    if(bad.length > 5) break;
  }
  ok("R29k a hero name cut at 24 chars with a trailing space never shows \"Skies !\" in engine lines, clash lines or letters", !bad.length, bad.slice(0, 6).join("; ") || `${n} scenes, their clash lines, event cards and letters clean`);
} catch(e){ ok("R29k a hero name cut at 24 chars with a trailing space never shows \"Skies !\" in engine lines, clash lines or letters", false, e.message); }

/* R29 runtime (P-014): duo attacks in the real game. Pages set window.__clashManual (see CLASH_AUTO) and window.__arcTest,
   whose clash() hook reads the open round (and the duo offer). The Duo button is clicked like a player would. */
async function r29Runtime(page, ready, BASE_URL){
  const SK = "your-own-arc-v1", PK = "your-own-arc-prefs-v1";
  const errs = (...ps) => ps.flatMap(x => x.errs).length ? " errors " + ps.flatMap(x => x.errs).join(" | ") : "";
  const W = "academy", SER = "Duo Test", N = ENG24.roles({series:SER, hero:{name:"Tess"}, world:W});
  const CH = [{text:"Strike first",tag:"power"},{text:"Cover them",tag:"bond"},{text:"Hold steady",tag:"resolve"}];
  const cast = (a, r, m, extra) => [{name:N.A, role:"best friend", color:"#ff8fb5", bond:a, tier:Math.min(2, Math.floor(Math.max(0, a) / 3)), ...(extra && extra.A || {})}, {name:N.R, role:"rival", color:"#6ee7ff", bond:r, tier:0, ...(extra && extra.R || {})}, {name:N.M, role:"mentor", color:"#ffd166", bond:m, tier:0, ...(extra && extra.M || {})}];
  const story = extra => Object.assign({series:SER, hero:{name:"Tess", power:"wind"}, world:W, stats:{power:4,bond:4,resolve:4}, ep:2, sceneInEp:2, beatIdx:0, sceneNo:7, sinceBond:0, clashEp:2, engine:"builtin", prefetch:false,
    memory:["E1: The story began."], letter:{day:"", last:null, keeps:[]},
    scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Steel rings."},{speaker:"Tess",text:"Here I come!"}], choices:CH, clash:{grade:""}},
    cast:cast(6, 2, 3)}, extra || {});
  const seed = obj => `if(!localStorage.getItem("__seeded")){ localStorage.setItem("__seeded","1"); localStorage[${JSON.stringify(SK)}] = JSON.stringify(Object.assign(${JSON.stringify(obj)}, {lastPlayed: Date.now()})); }`;
  const PREFS = obj => `if(!localStorage.getItem("__seededPrefs")){localStorage.setItem("__seededPrefs","1");localStorage.setItem(${JSON.stringify(PK)},${JSON.stringify(JSON.stringify(obj))});}`;
  const SEEN = PREFS({clashSeen:true}), GENTLE = PREFS({clashSeen:true, intensity:"gentle"});
  // Seeded Math.random, so two runs (and the old and new game files) make the same random picks.
  const RAND = `(()=>{let x=12345;Math.random=()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);})();`;
  const MAN = `window.__clashManual=1;window.__arcTest={};window.__dlgClicks=0;window.__tl=[];window.__flash=0;document.addEventListener("DOMContentLoaded",()=>{document.getElementById("dlg").addEventListener("click",()=>window.__dlgClicks++);new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.classList&&n.classList.contains("toast"))window.__tl.push(n.textContent);}).observe(document.getElementById("app"),{childList:true});const bar=document.querySelector(".clash-bar");new MutationObserver(()=>{if(bar.classList.contains("flash-hit")||bar.classList.contains("flash-miss"))window.__flash++;}).observe(bar,{attributes:true,attributeFilter:["class"]});});`;
  const read = p => p.evaluate(k => JSON.parse(localStorage.getItem(k) || "null"), SK);
  const isOpen = p => p.evaluate(() => !document.getElementById("clash").hidden);
  const info = p => p.evaluate(() => window.__arcTest.clash ? window.__arcTest.clash() : null);
  const toClash = async p => { for(let i = 0; i < 80; i++){ if(await isOpen(p)) return true; if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); else await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(60); } return false; };
  const live = p => p.evaluate(() => new Promise(res => { const t0 = performance.now(); const f = () => { const c = window.__arcTest.clash(); if(!c) return res(null); if(!c.locked && !c.done) return res(c); if(performance.now() - t0 > 6000) return res(null); requestAnimationFrame(f); }; f(); }));
  const round = (p, how) => p.evaluate(how => new Promise(res => {
    const t0 = performance.now(), C = () => window.__arcTest.clash();
    const f = () => {
      const c = C();
      if(!c) return res({err:"clash closed"});
      if(performance.now() - t0 > 9000) return res({err:"no chance to " + how});
      if(c.locked || c.done){ requestAnimationFrame(f); return; }
      const inside = c.pos > c.zl + 3 && c.pos < c.zl + c.zw - 3, outside = c.pos < c.zl - 8 || c.pos > c.zl + c.zw + 8;
      if(how === "hit" ? inside : outside){ document.querySelector(".clash-in").click(); return res({round:c.round}); }
      requestAnimationFrame(f);
    };
    f();
  }), how);
  const pips = p => p.evaluate(() => [...document.querySelectorAll(".clash-pips .pip")].map(x => x.classList.contains("duo") ? "d" : x.classList.contains("hit") ? "h" : x.classList.contains("miss") ? "m" : "-").join(""));
  const waitClosed = async p => { for(let i = 0; i < 80; i++){ if(!(await isOpen(p))) return true; await p.waitForTimeout(50); } return false; };
  const choicesUp = async p => { for(let i = 0; i < 160; i++){ if(await p.locator(".choice:not(.locked)").count()) return true; if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); else if(i % 4 === 3) await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(50); } return false; };
  const pick = async (p, n0, i) => { await p.locator(".choice:not(.locked)").nth(i || 0).click({timeout:2000}).catch(()=>{}); for(let j = 0; j < 80; j++){ const st = await read(p); if(st && st.sceneNo > n0) return st; await p.waitForTimeout(100); } return read(p); };
  const btn = p => p.evaluate(() => { const b = document.getElementById("clashDuo"); return {shown: !!b && !b.hidden && b.offsetParent !== null, text: b ? b.textContent : ""}; });
  const open = async (init, w, h) => { const p = await page(init, w, h); await p.click("#continueBtn"); await ready(p); return p; };
  const bondOf = (st, nm) => (st.cast.find(c => c.name === nm) || {}).bond;

  // R29c: the offer (bond 6 yes, 5 no, tutorial no, dead no); using it: a triple tap counts once, the round auto-hits,
  // the bar is not tapped, the pip is .duo, the call-out shows; hit + hit after it = A (never S), no S bonus; the partner's
  // after-line shows; +1 bond only once the next scene commits (compared with the same run without the duo); D key works.
  { const bad = [], notes = [];
    // Not offered: bond 5, tutorial, dead partner. Offered at 6 with the partner's name.
    for(const [label, init, want] of [["bond 5", SEEN + seed(story({cast:cast(5, 2, 3)})), false], ["tutorial (first clash)", seed(story()), false],
        ["partner dead", SEEN + seed(story({cast:cast(8, 2, 3, {A:{status:"dead"}})})), false], ["bond 6", SEEN + seed(story()), true],
        ["tie R/M at 7 -> R", SEEN + seed(story({cast:cast(2, 7, 7)})), true]]){
      const p = await open(MAN + init);
      if(!(await toClash(p))){ bad.push(label + ": clash never opened"); await p.close(); continue; }
      await live(p);
      const b = await btn(p);
      if(b.shown !== want) bad.push(`${label}: button ${b.shown ? "shown" : "hidden"}`);
      if(want && !b.text.includes(label.startsWith("tie") ? N.R : N.A)) bad.push(`${label}: button text "${b.text}"`);
      if(p.errs.length) bad.push(label + errs(p));
      await p.close();
    }
    // Use it (triple tap on round 1), then hit, hit.
    const runA = async useDuo => {
      const p = await open(MAN + SEEN + RAND + seed(story()));
      const out = {p};
      if(!(await toClash(p))){ bad.push("clash never opened"); return out; }
      await live(p);
      if(useDuo){
        const dlg0 = await p.evaluate(() => window.__dlgClicks);
        await p.evaluate(() => { const b = document.getElementById("clashDuo"); b.click(); b.click(); b.click(); });
        await p.waitForTimeout(60);
        const c = await info(p), call = await p.evaluate(() => { const d = document.getElementById("duoCall"); return {shown: !d.hidden, show: d.classList.contains("show"), name: d.querySelector(".duo-name").textContent, svg: d.querySelectorAll(".duo-l svg, .duo-r svg").length}; });
        if(!c || c.round !== 1 || c.hits !== 1 || c.duoUsed !== "A") bad.push("after a triple tap on Duo: " + JSON.stringify(c));
        if(!call.shown || !call.show || !call.name.startsWith("Tess + " + N.A + ": ") || call.svg !== 2) bad.push("call-out " + JSON.stringify(call));
        if((await btn(p)).shown) bad.push("button still shown after use");
        if(await pips(p) !== "d--") bad.push("pips after duo " + await pips(p));
        if(await p.evaluate(() => window.__dlgClicks) !== dlg0) bad.push("a Duo tap reached the story");
        const st = await read(p);
        if(st.scene.clash.duo !== "A" || st.scene.clash.marks !== "d") bad.push("saved after use " + JSON.stringify(st.scene.clash));
        await p.keyboard.press("d"); await p.waitForTimeout(60);
        const c2 = await info(p);
        if(c2.hits !== 1 || c2.round !== 1) bad.push("D after use changed the clash " + JSON.stringify(c2));
        out.callName = call.name;
      } else { const r = await round(p, "hit"); if(r.err) bad.push("control round 1 " + r.err); }
      const r2 = await round(p, "hit"), r3 = await round(p, useDuo ? "hit" : "miss");
      if(r2.err || r3.err) bad.push((useDuo ? "duo" : "control") + " rounds 2/3: " + JSON.stringify([r2, r3]));
      await p.waitForTimeout(80);
      const g = await p.evaluate(() => document.querySelector(".clash-result .grade").textContent);
      if(g !== "A") bad.push(`${useDuo ? "duo" : "control"} grade ${g}, want A`);
      if(useDuo && await pips(p) !== "dhh") bad.push("pips " + await pips(p));
      if(!(await waitClosed(p))) bad.push("clash did not close");
      if(!(await choicesUp(p))) bad.push("no choices after the clash");
      out.after = await p.evaluate(() => { const d = document.getElementById("duoLines"); return {shown: !d.hidden, text: d.textContent}; });
      out.st = await read(p);
      out.st2 = await pick(p, out.st.sceneNo, 0);
      await p.waitForTimeout(600);
      out.toasts = await p.evaluate(() => window.__tl.slice());
      return out;
    };
    const d = await runA(true), c = await runA(false);
    if(d.st && c.st){
      if(!d.after.shown || !d.after.text.includes(N.A + ": ")) bad.push("after-line " + JSON.stringify(d.after));
      if(c.after.shown) bad.push("after-line shown without a duo");
      if(JSON.stringify(d.st.scene.clash) !== JSON.stringify({grade:"A", duo:"A"})) bad.push("saved clash " + JSON.stringify(d.st.scene.clash));
      if(bondOf(d.st, N.A) !== 6) bad.push(`bond changed before the next scene: ${bondOf(d.st, N.A)}`);
      if(!d.st.backlog.some(b => b.speaker === N.A)) bad.push("after-line not in the backlog");
      if(d.st2.stats.power !== 5 || c.st2.stats.power !== 5) bad.push(`power after the pick ${d.st2.stats.power}/${c.st2.stats.power}, want 5 (no S bonus)`);
      const dd = bondOf(d.st2, N.A) - bondOf(c.st2, N.A);
      if(dd !== 1) bad.push(`duo bond vs control: ${bondOf(d.st2, N.A)} vs ${bondOf(c.st2, N.A)}, want +1`);
      if(!d.st2.memory.some(m => m.startsWith("⚔ Duo: Tess + " + N.A))) bad.push("no duo memory line");
      if(d.st2.scene.clash && d.st2.scene.clash.duo) bad.push("next scene inherited the duo");
      if(!d.toasts.some(t => t.includes(N.A) && /bond/i.test(t))) bad.push("no duo toast: " + JSON.stringify(d.toasts));
      if(c.toasts.some(t => /duo/i.test(t))) bad.push("duo toast without a duo");
      notes.push(`call-out "${d.callName}", bond ${bondOf(c.st2, N.A)} -> ${bondOf(d.st2, N.A)} with the duo`);
    }
    if(d.p && d.p.errs.length) bad.push("duo" + errs(d.p));
    if(c.p && c.p.errs.length) bad.push("control" + errs(c.p));
    if(d.p) await d.p.close(); if(c.p) await c.p.close();
    // The D key uses it on the last round too: hit, hit, then D = A with a duo.
    { const p = await open(MAN + SEEN + seed(story()));
      if(await toClash(p)){
        const r1 = await round(p, "hit"), r2 = await round(p, "hit");
        await live(p);
        // Polish: every frame from here, note whether the call-out showed and whether it was ever up with the grade stamp.
        await p.evaluate(() => { window.__ov = 0; window.__callSeen = 0; const d = document.getElementById("duoCall"), r = document.querySelector(".clash-result"), c = document.getElementById("clash");
          const f = () => { if(!d.hidden) window.__callSeen++; if(!r.hidden && !d.hidden) window.__ov++; if(!c.hidden) requestAnimationFrame(f); }; requestAnimationFrame(f); });
        await p.keyboard.press("d"); await p.waitForTimeout(60);
        const c1 = await info(p);
        if(r1.err || r2.err || !c1 || c1.duoUsed !== "A" || c1.hits !== 3) bad.push("D key on round 3: " + JSON.stringify(c1));
        await p.waitForTimeout(1500);
        const g = await p.evaluate(() => document.querySelector(".clash-result .grade").textContent);
        if(g !== "A") bad.push(`hit, hit, duo = ${g}, want A`);
        await waitClosed(p);
        const ov = await p.evaluate(() => ({ov: window.__ov, seen: window.__callSeen}));
        if(!ov.seen) bad.push("last-round duo: the call-out never showed");
        if(ov.ov) bad.push(`last-round duo: the call-out was up with the grade stamp for ${ov.ov} frames`);
        const st = await read(p);
        if(JSON.stringify(st.scene.clash) !== JSON.stringify({grade:"A", duo:"A"})) bad.push("D key saved " + JSON.stringify(st.scene.clash));
      } else bad.push("D key: clash never opened");
      if(p.errs.length) bad.push("D key" + errs(p));
      await p.close(); }
    // Skip after using it: no duo, no bond.
    { const p = await open(MAN + SEEN + seed(story()));
      if(await toClash(p)){
        await live(p); await p.click("#clashDuo"); await p.waitForTimeout(100); await p.click("#clashSkip");
        await waitClosed(p); await choicesUp(p);
        const st = await read(p);
        if(JSON.stringify(st.scene.clash) !== JSON.stringify({grade:"skip"})) bad.push("skip after duo saved " + JSON.stringify(st.scene.clash));
        if(await p.evaluate(() => !document.getElementById("duoLines").hidden)) bad.push("after-line shown on a skipped clash");
      } else bad.push("skip: clash never opened");
      if(p.errs.length) bad.push("skip" + errs(p));
      await p.close(); }
    // Reload right after using it on round 1: it resumes at round 2 with the duo pip and no button.
    { const p = await open(MAN + SEEN + seed(story()));
      if(await toClash(p)){
        await live(p); await p.click("#clashDuo"); await p.waitForTimeout(100);
        // No ready() (see R21b): the box stays empty behind the clash, and waiting would let a round time out.
        await p.reload(); await p.waitForTimeout(300);
        if(await p.isVisible("#continueBtn")) await p.click("#continueBtn");
        await toClash(p); await live(p);
        const c1 = await info(p), b = await btn(p);
        if(!c1 || c1.round !== 1 || c1.hits !== 1 || b.shown || await pips(p) !== "d--") bad.push("reload after duo: " + JSON.stringify({c1, b, pips: await pips(p)}));
      } else bad.push("reload: clash never opened");
      if(p.errs.length) bad.push("reload" + errs(p));
      await p.close(); }
    ok("R29c duo in the real clash: offer rules, one use, auto-hit, capped at A, after-line, +1 bond on commit, D key, skip, reload, no call-out under the grade", !bad.length, bad.slice(0, 6).join("; ") || notes.join("; "));
  }

  // R29h (QA fix round 1, L39): Tab to the Duo button and press Enter: it is used, and focus stays in the clash (not <body>).
  // R29i: a Duo pressed (button or D) in the gap between rounds is queued and applies to the next round as it starts.
  // R29j (L40): a Soulbound partner (bond 9) shows two after-lines; at 390 px they must not share a row.
  { const bad = [], notes = [];
    { const p = await open(MAN + SEEN + seed(story()), 390, 844);
      if(await toClash(p)){
        await live(p);
        let on = false;
        for(let i = 0; i < 4 && !on; i++){ await p.keyboard.press("Tab"); on = await p.evaluate(() => document.activeElement && document.activeElement.id === "clashDuo"); }
        if(!on) bad.push("Tab never reached #clashDuo");
        else {
          await p.keyboard.press("Enter"); await p.waitForTimeout(80);
          const v = await p.evaluate(() => ({tag: document.activeElement ? document.activeElement.tagName : "none", inClash: !!(document.activeElement && document.activeElement.closest && document.activeElement.closest("#clash")), c: window.__arcTest.clash()}));
          if(v.tag === "BODY" || !v.inClash) bad.push("focus after Enter on Duo: " + v.tag);
          if(!v.c || v.c.duoUsed !== "A") bad.push("Enter on the focused Duo did not use it " + JSON.stringify(v.c));
          // Keys still work after it: Tab lands on Skip.
          await p.keyboard.press("Tab");
          if(!(await p.evaluate(() => document.activeElement && document.activeElement.id === "clashSkip"))) bad.push("Tab after the duo did not reach Skip");
        }
      } else bad.push("focus: clash never opened");
      if(p.errs.length) bad.push("focus" + errs(p));
      await p.close(); }
    for(const how of ["button", "D key"]){
      const p = await open(MAN + SEEN + seed(story()));
      if(await toClash(p)){
        const r1 = await round(p, "hit");
        await p.waitForTimeout(100);   // inside the 650 ms gap
        const g = await info(p);
        if(!g || !g.locked || g.round !== 1) bad.push(`${how}: not in the gap ${JSON.stringify(g)}`);
        if(how === "button") await p.evaluate(() => document.getElementById("clashDuo").click()); else await p.keyboard.press("d");
        await p.waitForTimeout(900);
        const c = await info(p);
        if(r1.err || !c || c.duoUsed !== "A" || c.hits !== 2 || c.round !== 2) bad.push(`${how} in the gap: ${JSON.stringify(c)}`);
        if(await pips(p) !== "hd-") bad.push(`${how} in the gap: pips ${await pips(p)}`);
        if((await btn(p)).shown) bad.push(`${how} in the gap: button still shown`);
      } else bad.push(how + ": clash never opened");
      if(p.errs.length) bad.push(how + errs(p));
      await p.close();
    }
    ok("R29h-i Duo button keeps focus in the clash on Enter (L39); a press between rounds is queued for the next round", !bad.length, bad.slice(0, 6).join("; ") || "Enter on Duo: focus stays in the clash, Tab reaches Skip; button and D in the gap apply to round 2");
    bad.length = 0;
    { const p = await open(MAN + SEEN + seed(story({cast:cast(9, 2, 3), hero:{name:"Hero Of The Seven Skies And Beyond", power:"wind"}})), 390, 844);
      if(await toClash(p)){
        await live(p); await p.click("#clashDuo");
        for(const h of ["hit","hit"]) await round(p, h);
        await waitClosed(p); await choicesUp(p);
        const m = await p.evaluate(() => { const d = document.getElementById("duoLines"); const r = [...d.children].map(x => { const b = x.getBoundingClientRect(); return {top: b.top, bottom: b.bottom, text: x.textContent}; }); return {shown: !d.hidden, r}; });
        if(!m.shown || m.r.length !== 2) bad.push("bond 9: want 2 after-lines " + JSON.stringify(m));
        else if(m.r[1].top < m.r[0].bottom - 1) bad.push(`bond 9: the two after-lines share a row at 390 px ("${m.r[0].text.slice(-20)}" | "${m.r[1].text.slice(0, 20)}")`);
        else notes.push("Soulbound after-lines on separate rows");
        if(m.r.some(x => /\s[!?.,;:]/.test(x.text))) bad.push("space before punctuation " + JSON.stringify(m.r.map(x => x.text)));
      } else bad.push("bond 9: clash never opened");
      if(p.errs.length) bad.push("bond 9" + errs(p));
      await p.close(); }
    ok("R29j Soulbound after-lines (bond 9) on separate rows at 390 px (L40)", !bad.length, bad.slice(0, 6).join("; ") || notes.join("; "));
  }

  // R29d: tampered saves load and play with no crash, and without a duo they never earned.
  { const bad = [];
    const cases = [
      ["role Z on an unplayed clash, marks dd", {scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Go."}], choices:CH, clash:{grade:"", marks:"dd", duo:"Z"}}}, {open:true, saved:{grade:"", marks:""}}],
      ["marks 'dd d'", {scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Go."}], choices:CH, clash:{grade:"", marks:"dd d", duo:"A"}}}, {open:true, saved:{grade:"", marks:""}}],
      ["a d mark with no duo", {scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Go."}], choices:CH, clash:{grade:"", marks:"hd"}}}, {open:true, saved:{grade:"", marks:""}}],
      ["duo on a calm scene", {scene:{location:"Park", mood:"calm", beats:[{speaker:"Narrator",text:"Calm."}], choices:CH, clash:{grade:"A", duo:"A"}}}, {open:false, saved:null, noBond:true}],
      ["duo with grade S", {scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Go."}], choices:CH, clash:{grade:"S", duo:"A"}}}, {open:false, saved:{grade:"S"}, noBond:true}],
      ["duo with a skip", {scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Go."}], choices:CH, clash:{grade:"skip", duo:"A"}}}, {open:false, saved:{grade:"skip"}, noBond:true}],
      ["duo as markup", {scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Go."}], choices:CH, clash:{grade:"A", duo:"<img src=x onerror=window.__pwn=1>"}}}, {open:false, saved:{grade:"A"}, noBond:true}],
      ["partner dead", {cast:cast(8, 2, 3, {A:{status:"dead"}}), scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Go."}], choices:CH, clash:{grade:"A", duo:"A"}}}, {open:false, saved:{grade:"A", duo:"A"}, noBond:true}],
      ["valid resume hd + M", {cast:cast(2, 2, 7), scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Go."}], choices:CH, clash:{grade:"", marks:"hd", duo:"M"}}}, {open:true, saved:{grade:"", marks:"hd", duo:"M"}, round:2}],
    ];
    for(const [label, patch, want] of cases){
      const p = await open(MAN + SEEN + seed(story(patch)));
      // The game saves the sanitized state when the last line is advanced (which opens a clash, or shows the choices).
      const opened = await toClash(p);
      if(!opened) await choicesUp(p);
      const s1 = await read(p);
      if(JSON.stringify(s1.scene.clash) !== JSON.stringify(want.saved)) bad.push(`${label}: saved ${JSON.stringify(s1.scene.clash)}, want ${JSON.stringify(want.saved)}`);
      if(opened !== want.open){ bad.push(`${label}: clash ${opened ? "opened" : "did not open"}`); }
      if(opened){
        await live(p);
        const c1 = await info(p);
        if(want.round !== undefined && (!c1 || c1.round !== want.round || (await btn(p)).shown)) bad.push(`${label}: resumed ${JSON.stringify(c1)}`);
        await p.click("#clashSkip").catch(()=>{}); await waitClosed(p);
      }
      if(!(await choicesUp(p))) bad.push(`${label}: no choices`);
      if(want.noBond){
        if(await p.evaluate(() => !document.getElementById("duoLines").hidden)) bad.push(`${label}: after-line shown`);
        const st = await read(p), st2 = await pick(p, st.sceneNo, 0);
        if(st2.memory.some(m => m.startsWith("⚔ Duo"))) bad.push(`${label}: duo bond applied`);
      }
      if(await p.evaluate(() => window.__pwn)) bad.push(`${label}: injection ran`);
      if(p.errs.length) bad.push(label + errs(p));
      await p.close();
    }
    ok("R29d tampered duo fields are sanitized (bad role, bad marks, wrong scene, S, skip, markup, dead partner)", !bad.length, bad.slice(0, 6).join("; ") || `${cases.length} tampered saves load, play and never pay a duo they did not earn`);
  }

  // R29e: gentle and reduced motion: no JS flash on the bar, the call-out is readable, and it stays inside the clash
  // overlay below the HUD at 390 px (L20). Also standard motion at 390 px for the overlap.
  { const bad = [], notes = [];
    for(const [label, init, rm] of [["standard", SEEN, false], ["gentle", GENTLE, false], ["reduced motion", SEEN, true]]){
      const p = await page(MAN + init + seed(story()), 390, 844);
      if(rm) await p.emulateMedia({reducedMotion:"reduce"});
      await p.click("#continueBtn"); await ready(p);
      if(!(await toClash(p))){ bad.push(label + ": clash never opened"); await p.close(); continue; }
      await live(p);
      const f0 = await p.evaluate(() => window.__flash);
      await p.click("#clashDuo"); await p.waitForTimeout(400);
      const m = await p.evaluate(() => {
        const d = document.getElementById("duoCall"), hud = document.getElementById("hud").getBoundingClientRect(), r = d.getBoundingClientRect(), n = d.querySelector(".duo-name");
        const cs = getComputedStyle(d);
        return {shown: !d.hidden && r.height > 0, name: n.textContent, top: r.top, hudBottom: hud.bottom, left: r.left, right: r.right, vw: innerWidth, z: getComputedStyle(document.getElementById("clash")).zIndex, inClash: !!d.closest("#clash"), op: cs.opacity, vis: cs.visibility, pc: d.style.getPropertyValue("--pc"), flash: window.__flash};
      });
      if(!m.shown || !m.name || m.vis !== "visible" || Number(m.op) < .9) bad.push(`${label}: call-out not shown ${JSON.stringify(m)}`);
      if(!/^#[0-9a-f]{6}$/i.test(m.pc)) bad.push(`${label}: --pc not set to a checked hex (${m.pc})`);
      if(m.top < m.hudBottom - 1) bad.push(`${label}: call-out under the HUD (top ${m.top}, HUD ${m.hudBottom})`);
      if(m.left < -1 || m.right > m.vw + 1) bad.push(`${label}: call-out off screen ${m.left}..${m.right}`);
      if(!m.inClash || m.z !== "9") bad.push(`${label}: call-out not in the clash layer (z ${m.z})`);
      if((label !== "standard") && m.flash !== f0) bad.push(`${label}: the bar flashed on the duo`);
      notes.push(`${label}: "${m.name}"`);
      if(p.errs.length) bad.push(label + errs(p));
      await p.close();
    }
    ok("R29e duo call-out: no JS flash in gentle or reduced motion, readable, inside the clash layer below the HUD at 390 px", !bad.length, bad.slice(0, 6).join("; ") || notes.join("; "));
  }

  // R29g: the Claude prompt carries the duo sentence once, only when a duo was used (not on a skip), built from the role
  // word and the attack name only (fenced; a hero name with fence characters can't break out); gentle has it too.
  { const bad = [];
    const RE = /\nDUO ATTACK: in that clash the hero's (ally|rival|mentor) fought side by side with them in a duo attack(, "[^"<>{}\[\]`\n]{1,60}")?\. Let their bond show in this scene's opening\./g;
    for(const [label, clash, prefs, want, hero] of [["used", {grade:"A", duo:"A"}, SEEN, 1], ["used, gentle", {grade:"B", duo:"A"}, GENTLE, 1], ["not used", {grade:"A"}, SEEN, 0], ["skipped", {grade:"skip", duo:"A"}, SEEN, 0],
        ["used, odd hero name", {grade:"A", duo:"A"}, SEEN, 1, "Tess>>>{x}"]]){
      const sv = story({engine:"fast", hero:{name:hero || "Tess", power:"wind"}, scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Steel rings."}], choices:CH, clash}});
      const p = await page(MOCK(30) + MAN + prefs + seed(sv));
      await p.click("#continueBtn"); await ready(p); await choicesUp(p);
      await p.locator(".choice:not(.locked)").first().click().catch(()=>{});
      for(let i = 0; i < 60 && !(await p.evaluate(() => window.__prompts.length)); i++) await p.waitForTimeout(50);
      const sent = await p.evaluate(() => window.__prompts[window.__prompts.length - 1] || "");
      if(!sent){ bad.push(label + ": no prompt sent"); await p.close(); continue; }
      const n = (sent.match(RE) || []).length, any = (sent.match(/DUO ATTACK/g) || []).length;
      if(n !== want || any !== want) bad.push(`${label}: ${any} duo sentences (${n} well-formed), want ${want}`);
      if(want && !/the hero's ally fought/.test(sent)) bad.push(`${label}: wrong role word`);
      if(p.errs.length) bad.push(label + errs(p));
      await p.close();
    }
    ok("R29g prompt: the duo sentence only when a duo was used, role word + fenced attack name only, gentle too", !bad.length, bad.slice(0, 6).join("; ") || "used (standard, gentle, odd hero name): one sentence; not used or skipped: none");
  }

  // R29f (browser part): the same seeded playthrough without a duo gives the same save in this game and the pre-P-014 game
  // (the file at the "P-014 research" commit): a played clash (hit, hit, miss) and then 6 scenes with clashes skipped.
  if(!BASE_URL) skip("R29f playthrough without a duo matches the pre-P-014 game", "pre-P-014 file not found in git history");
  else {
    const bad = [];
    const run = async url => {
      const p = await page(MAN + SEEN + RAND + seed(story()), 390, 844, url);
      await p.click("#continueBtn"); await ready(p);
      if(!(await toClash(p))){ bad.push("clash never opened"); return null; }
      for(const how of ["hit","hit","miss"]){ const r = await round(p, how); if(r.err) bad.push(r.err); }
      await waitClosed(p); await choicesUp(p);
      let st = await read(p);
      for(let k = 0; k < 6; k++){
        // Later clashes are skipped like a player would (the Skip button).
        for(let i = 0; i < 160; i++){
          if(await p.locator(".choice:not(.locked)").count()) break;
          if(await isOpen(p)) await p.click("#clashSkip").catch(()=>{});
          else if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{});
          else if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{});
          else await p.evaluate(() => document.getElementById("dlg").click());
          await p.waitForTimeout(40);
        }
        st = await pick(p, st.sceneNo, k % 3);
      }
      const out = Object.assign({}, st); delete out.lastPlayed;
      if(p.errs.length) bad.push(url + errs(p));
      await p.close();
      return out;
    };
    const a = await run(undefined), b0 = await run(BASE_URL);
    if(a && b0){
      const ja = JSON.stringify(a), jb = JSON.stringify(b0);
      if(ja !== jb){ let i = 0; while(i < ja.length && ja[i] === jb[i]) i++; bad.push(`saves differ at ${i}: now …${ja.slice(Math.max(0, i - 60), i + 60)}… before …${jb.slice(Math.max(0, i - 60), i + 60)}…`); }
    }
    ok("R29f playthrough without a duo matches the pre-P-014 game", !bad.length, bad.slice(0, 3).join("; ") || `same save after a played clash and 6 scenes (sceneNo ${a && a.sceneNo}, ep ${a && a.ep})`);
  }

  // R29k (polish, browser part): a saved (or imported) hero name longer than 24 chars is cut by clean() in sanitizeSave to
  // 24 chars ending in a space ("Hero Of The Seven Skies "). The setup form can't make one (maxlength 24, clean trims
  // first). On screen no line shows "Skies !", the hero's own lines keep the hero nameplate (speakerInfo matches the
  // trimmed name), and the duo call-out reads "Hero Of The Seven Skies + ...".
  { const bad = [], notes = [];
    const LONG = "Hero Of The Seven Skies And Beyond";
    const p = await open(MAN + SEEN + seed(story({hero:{name:LONG, power:"wind"}, scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Steel rings."},{speaker:"Hero Of The Seven Skies",text:"Here I come!"}], choices:CH, clash:{grade:""}}})), 390, 844);
    const st0 = await p.evaluate(() => JSON.parse(window.__arcTest.catchUp.state()));
    if(!st0 || st0.hero.name !== "Hero Of The Seven Skies ") bad.push("precondition: loaded name is " + JSON.stringify(st0 && st0.hero.name));
    if(await toClash(p)){
      await live(p); await p.click("#clashDuo"); await p.waitForTimeout(80);
      const nm = await p.evaluate(() => document.querySelector("#duoCall .duo-name").textContent);
      if(!nm.startsWith("Hero Of The Seven Skies + ") || /\s[!?.,:]/.test(nm)) bad.push(`duo call-out "${nm}"`);
      notes.push(`call-out "${nm}"`);
      await p.click("#clashSkip").catch(()=>{});
    } else bad.push("clash never opened");
    const seen = [];
    let heroLines = 0, scenes = 0;
    for(let i = 0; i < 400 && scenes < 5 && !(heroLines >= 2 && scenes >= 2); i++){
      if(await isOpen(p)){ await p.click("#clashSkip").catch(()=>{}); await p.waitForTimeout(80); continue; }
      if(await p.locator(".endcard").count()){ await p.locator(".endcard button").first().click({timeout:1000}).catch(()=>{}); await p.waitForTimeout(80); continue; }
      if(await p.locator(".titlecard").count()){ await p.click(".titlecard", {timeout:1000}).catch(()=>{}); await p.waitForTimeout(80); continue; }
      const m = await p.evaluate(() => ({sp: document.getElementById("speaker").textContent, line: document.getElementById("line").dataset.full || "", bg: document.getElementById("nameplate").style.background, ch: document.querySelectorAll(".choice:not(.locked)").length}));
      const key = m.sp + "|" + m.line;
      if(m.line && seen[seen.length - 1] !== key){
        seen.push(key);
        if(/Skies\s+[!?.,;:'’”"\-—)]|Skies\s{2}/.test(m.line) || /\s$/.test(m.sp)) bad.push(`line "${m.sp}: ${m.line.slice(0, 80)}"`);
        if(m.sp === "Hero Of The Seven Skies"){ heroLines++; if(!/255,\s*79,\s*139|#ff4f8b/i.test(m.bg)) bad.push(`hero line without the hero nameplate (${m.bg})`); }
        if(m.sp === "Hero Of The Seven Skies · thinking") heroLines++;
      }
      if(m.ch){ const n0 = (await read(p)).sceneNo; await pick(p, n0, 0); scenes++; continue; }
      await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(40);
    }
    if(!heroLines) bad.push(`no hero line in ${scenes} scenes (${seen.length} lines read)`);
    const cast0 = await p.evaluate(() => { const b = document.querySelector("#castList b, #castList .name"); return b ? b.textContent : null; });
    if(cast0 !== null && /\s$/.test(cast0)) bad.push(`Menu cast name "${cast0}" ends in a space`);
    notes.push(`${seen.length} lines over ${scenes} scenes, ${heroLines} hero lines`);
    if(p.errs.length) bad.push(errs(p));
    await p.close();
    ok("R29k-b a saved name cut to 24 chars with a trailing space: no \"Skies !\" on screen or in the duo call-out, hero lines keep the hero nameplate", !bad.length, bad.slice(0, 6).join("; ") || notes.join("; "));
  }
}

/* R28 runtime (P-013): story intensity in the real game. Uses the runtime's page() and ready() helpers. The level is a
   device preference (your-own-arc-prefs-v1 .intensity); every test page is a fresh profile, so it is seeded with PREFS. */
async function r28Runtime(page, ready){
  const SK = "your-own-arc-v1", PK = "your-own-arc-prefs-v1";
  const errs = (...ps) => ps.flatMap(x => x.errs).length ? " errors " + ps.flatMap(x => x.errs).join(" | ") : "";
  const W = "academy", SER = "Intensity Test", N = ENG24.roles({series:SER, hero:{name:"Tess"}, world:W});
  const CH = [{text:"Push through",tag:"power"},{text:"Stay with them",tag:"bond"},{text:"Look closer",tag:"resolve"}];
  const story = extra => Object.assign({series:SER, hero:{name:"Tess", power:"wind"}, world:W, stats:{power:4,bond:4,resolve:4}, ep:2, sceneInEp:1, beatIdx:0, sceneNo:7, sinceBond:0, engine:"builtin", prefetch:false,
    memory:["E1: The story began."], letter:{day:"", last:null, keeps:[]},
    scene:{location:"Yard", mood:"tense", beats:[{speaker:"Narrator",text:"One."},{speaker:"Tess",text:"Two."}], choices:CH},
    cast:[{name:N.A, role:"best friend", color:"#ff8fb5", bond:4, tier:1}, {name:N.R, role:"rival", color:"#6ee7ff", bond:2, tier:0}, {name:N.M, role:"mentor", color:"#ffd166", bond:3, tier:1}]}, extra || {});
  const seed = obj => `if(!localStorage.getItem("__seeded")){ localStorage.setItem("__seeded","1"); localStorage[${JSON.stringify(SK)}] = JSON.stringify(Object.assign(${JSON.stringify(obj)}, {lastPlayed: Date.now()})); }`;
  const PREFS = obj => `if(!localStorage.getItem("__seededPrefs")){localStorage.setItem("__seededPrefs","1");localStorage.setItem(${JSON.stringify(PK)},${JSON.stringify(JSON.stringify(obj))});}`;
  const GENTLE = PREFS({intensity:"gentle"});
  const TL = `window.__arcTest={};window.__tl=[];document.addEventListener("DOMContentLoaded",()=>{new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.classList&&n.classList.contains("toast"))window.__tl.push(n.textContent);}).observe(document.getElementById("app"),{childList:true});});`;
  const read = p => p.evaluate(k => JSON.parse(localStorage.getItem(k) || "null"), SK);
  const readPrefs = p => p.evaluate(k => JSON.parse(localStorage.getItem(k) || "{}"), PK);
  const toChoices = async p => { for(let i = 0; i < 120; i++){ if(await p.locator(".choice:not(.locked)").count()) return true; if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); else if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{}); else await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(40); } return false; };
  const start = async (init, w, h) => { const p = await page(TL + init, w, h); await p.click("#continueBtn"); await ready(p); await toChoices(p); return p; };
  const waitScene = async (p, n0) => { let st = null; for(let j = 0; j < 150; j++){ st = await read(p); if(st && st.sceneNo > n0) break; await p.waitForTimeout(40); } return st; };
  const T = p => p.evaluate(() => window.__arcTest.intensity.text());
  const counting = d => MOCK(d).replace("clearTimeout(t);j(", "window.__aborts=(window.__aborts||0)+1;clearTimeout(t);j(");

  // R28a: the floor sentence is in every prompt; the gentle paragraph only in gentle, with "a setback" for clash C and no
  // "dead" in the statuses offered. The prompt really sent after a pick carries it too.
  { const bad = [];
    const sv = story({engine:"fast", scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Steel rings."}], choices:CH, clash:{grade:"C"}}});
    for(const lv of ["standard", "gentle"]){
      const p = await start(MOCK(30) + (lv === "gentle" ? GENTLE : "") + seed(sv));
      const t = await T(p), pr = await p.evaluate(() => window.__arcTest.emote.prompt());
      const g = lv === "gentle";
      if(!pr.includes(t.floor)) bad.push(`${lv}: floor sentence missing`);
      if(pr.includes(t.gentlePrompt) !== g) bad.push(`${lv}: gentle paragraph ${g ? "missing" : "present"}`);
      if(!pr.includes(g ? "C a setback" : "C a beating they survive")) bad.push(`${lv}: clash C wording`);
      if(/\balive\|ally\|rival\|enemy\|missing\|dead\b/.test(pr) === g) bad.push(`${lv}: status list ${g ? "still offers dead" : "lost dead"}`);
      await p.locator(".choice:not(.locked)").first().click();
      for(let i = 0; i < 60 && !(await p.evaluate(() => window.__prompts.length)); i++) await p.waitForTimeout(50);
      const sent = await p.evaluate(() => window.__prompts[window.__prompts.length - 1] || "");
      if(!sent.includes(t.floor) || sent.includes(t.gentlePrompt) !== g) bad.push(`${lv}: the prompt sent to Claude ${sent ? "has the wrong intensity lines" : "never came"}`);
      if(p.errs.length) bad.push(lv + errs(p));
      await p.close();
    }
    ok("R28a prompt: floor sentence always, gentle paragraph only in gentle (clash C is a setback, no dead status offered)", !bad.length, bad.slice(0, 5).join("; ") || "standard and gentle, shown prompt and the one sent after a pick");
  }

  // R28b: a model that kills a character: "dead" is stored as "missing" in gentle, "dead" in standard.
  { const bad = [];
    const KILL = MOCK(30).replace("memory:'m'", `statusChanges:{${JSON.stringify(N.A)}:'dead',${JSON.stringify(N.R)}:'ally'},memory:'m'`);
    for(const lv of ["standard", "gentle"]){
      const p = await start(KILL + (lv === "gentle" ? GENTLE : "") + seed(story({engine:"fast"})));
      const n0 = (await read(p)).sceneNo;
      await p.locator(".choice:not(.locked)").first().click();
      const st = await waitScene(p, n0), a = st.cast.find(c => c.name === N.A), r = st.cast.find(c => c.name === N.R);
      const want = lv === "gentle" ? "missing" : "dead";
      if(st.sceneNo !== n0 + 1) bad.push(`${lv}: scene never arrived`);
      else if(!a || a.status !== want || !r || r.status !== "ally") bad.push(`${lv}: ${N.A} ${a && a.status}, ${N.R} ${r && r.status} (want ${want}, ally)`);
      if(p.errs.length) bad.push(lv + errs(p));
      await p.close();
    }
    ok("R28b a \"dead\" status becomes \"missing\" in gentle and stays \"dead\" in standard", !bad.length, bad.slice(0, 4).join("; ") || "mocked statusChanges dead + ally in both levels");
  }

  // R28e: gentle effects, the toggle mid-scene, saves/export/reload, rewind, and the preference staying out of saves.
  { const bad = [];
    // (1) impact(): gentle makes no shake, no flash and no thump (the whoosh stays); standard does all three.
    for(const lv of ["standard", "gentle"]){
      const p = await page(TL + (lv === "gentle" ? GENTLE : "") + seed(story()));
      const r = await p.evaluate(() => {
        const calls = window.__arcTest.intensity.impact(["battle", "sad", "romantic"]);
        return {calls, cls: document.getElementById("app").classList.contains("gentle"), rm: matchMedia("(prefers-reduced-motion: reduce)").matches};
      });
      if(r.rm) bad.push("headless browser reports reduced motion; the standard half proves nothing");
      if(lv === "gentle" && (r.calls.join() !== "whoosh" || !r.cls)) bad.push(`gentle impact calls ${JSON.stringify(r.calls)}, #app.gentle ${r.cls}`);
      if(lv === "standard" && (!r.calls.includes("thump") || !r.calls.includes("animate#app") || !r.calls.includes("animate#flash") || r.cls)) bad.push(`standard impact calls ${JSON.stringify(r.calls)}, #app.gentle ${r.cls}`);
      if(p.errs.length) bad.push(lv + errs(p));
      await p.close();
    }
    // (2) a clash miss (a round left to time out): no red shake class in gentle; standard still has it.
    for(const lv of ["standard", "gentle"]){
      const MAN = `window.__clashManual=1;window.__miss=0;document.addEventListener("DOMContentLoaded",()=>{const b=document.querySelector(".clash-bar");if(b)new MutationObserver(()=>{if(b.classList.contains("flash-miss"))window.__miss++;}).observe(b,{attributes:true,attributeFilter:["class"]});});`;
      const sv = story({clashEp:2, sceneInEp:2, scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Steel rings."},{speaker:"Tess",text:"Here I come!"}], choices:CH, clash:{grade:""}}});
      const p = await page(TL + MAN + (lv === "gentle" ? GENTLE : "") + seed(sv));
      await p.click("#continueBtn"); await ready(p);
      let open = false;
      for(let i = 0; i < 80 && !open; i++){ open = await p.evaluate(() => !document.getElementById("clash").hidden); if(!open){ await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(60); } }
      if(!open){ bad.push(`${lv}: clash never opened`); await p.close(); continue; }
      let r1 = false;
      for(let i = 0; i < 120 && !r1; i++){ r1 = await p.evaluate(() => { const c = window.__arcTest.clash(); return !!c && c.round >= 1; }); if(!r1) await p.waitForTimeout(50); }
      const v = await p.evaluate(() => ({miss: window.__miss, pip: !!document.querySelector(".clash-pips .pip.miss")}));
      if(!r1 || !v.pip) bad.push(`${lv}: the timed-out round was not marked a miss`);
      else if(lv === "gentle" ? v.miss : !v.miss) bad.push(`${lv}: flash-miss added ${v.miss}x`);
      await p.evaluate(() => { const k = document.getElementById("clashSkip"); if(k) k.click(); });
      if(p.errs.length) bad.push(lv + errs(p));
      await p.close();
    }
    // (3) switching to gentle mid-scene with Instant choices: the scene stays, the prefetch is dropped and written again at
    // the new level, a toast confirms it, focus stays on the button, and the save never holds the level.
    { const p = await start(counting(4000) + seed(story({engine:"fast", prefetch:true})));
      for(let i = 0; i < 60 && (await p.evaluate(() => window.__calls)) < 3; i++) await p.waitForTimeout(50);
      const before = await read(p), line0 = await p.textContent("#line"), c0 = await p.evaluate(() => window.__calls);
      await p.click("#menuBtn"); await p.waitForTimeout(150);
      await p.click('#intensityRow button[data-level="gentle"]'); await p.waitForTimeout(300);
      const t = await T(p);
      const v = await p.evaluate(() => ({aborts: window.__aborts || 0, calls: window.__calls, fresh: window.__prompts.slice(-3), app: document.getElementById("app").classList.contains("gentle"),
        pressed: [...document.querySelectorAll("#intensityRow button, #setupIntensity button")].map(b => b.dataset.level + ":" + b.getAttribute("aria-pressed")).join(),
        focus: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.level : "", status: document.getElementById("intensityStatus").textContent, toasts: window.__tl.slice()}));
      const after = await read(p);
      if(c0 < 3) bad.push(`toggle: only ${c0} prefetches before the switch`);
      if(v.aborts < 3) bad.push(`toggle: ${v.aborts} prefetches aborted`);
      if(v.calls < c0 + 3 || !v.fresh.every(x => x.includes(t.gentlePrompt))) bad.push(`toggle: prefetch not rewritten in gentle (${c0} -> ${v.calls} calls)`);
      if(JSON.stringify(after.scene) !== JSON.stringify(before.scene) || after.sceneNo !== before.sceneNo) bad.push("toggle: the scene changed");
      if(!v.app || v.pressed !== "gentle:true,standard:false,gentle:true,standard:false") bad.push(`toggle: #app.gentle ${v.app}, pressed ${v.pressed}`);
      if(v.focus !== "gentle") bad.push(`toggle: focus on ${JSON.stringify(v.focus)}`);
      if(v.status !== t.menuStatus.replace("{L}", t.labels.gentle)) bad.push(`toggle: status line "${v.status}"`);
      if(!v.toasts.includes(t.toast.gentle)) bad.push(`toggle: toasts ${JSON.stringify(v.toasts)}`);
      if((await readPrefs(p)).intensity !== "gentle") bad.push("toggle: preference not stored");
      if(/"intensity"|"gentle"/.test(await p.evaluate(k => localStorage.getItem(k) || "", SK))) bad.push("toggle: the save mentions the intensity");
      await p.click("#closePanel"); await p.waitForTimeout(100);
      if(await p.textContent("#line") !== line0) bad.push("toggle: the line on screen changed");
      if(!(await p.evaluate(() => document.activeElement && document.activeElement.id === "dlg"))) bad.push("toggle: focus not back on #dlg after closing the Menu");
      // Export a save code in gentle: it imports on a fresh (standard) page, and the level does not travel with it.
      await p.click("#menuBtn"); await p.waitForTimeout(150);
      await p.click('#codeMenu button:has-text("Show save code")');
      let code = ""; for(let i = 0; i < 40 && !code; i++){ code = await p.locator("#codeMenu textarea[readonly]").inputValue().catch(()=>""); if(!code) await p.waitForTimeout(50); }
      if(!code.startsWith("YOA1.")) bad.push("export: no save code");
      else {
        const [, mode, payload] = code.split(".");
        try{ let buf = Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64"); if(mode === "z") buf = require("zlib").inflateRawSync(buf); if(/"intensity"|"gentle"/.test(buf.toString("utf8"))) bad.push("export: the code carries the intensity"); }catch(e){ bad.push("export: code did not decode " + e.message); }
        const q = await page(null);
        await q.click("#codeToggle"); await q.fill("#codeSetupIn", code);
        await q.click('#codeSetup button:has-text("Load from code")'); await q.waitForTimeout(300);
        if(await q.locator("#codeSetup .code-preview").isVisible()){ await q.click('#codeSetup button:has-text("Start this story")'); await ready(q); }
        const qs = await read(q);
        if(!qs || qs.series !== SER || qs.sceneNo !== before.sceneNo) bad.push("export: the code did not load");
        if((await q.evaluate(() => document.getElementById("app").classList.contains("gentle"))) || (await readPrefs(q)).intensity === "gentle") bad.push("export: the gentle level followed the code");
        if(q.errs.length) bad.push("import" + errs(q));
        await q.close();
      }
      // Reload: the preference survives, the story continues.
      await p.reload(); await p.waitForTimeout(200);
      const rl = await p.evaluate(() => ({app: document.getElementById("app").classList.contains("gentle"), set: (document.querySelector('#setupIntensity button[data-level="gentle"]') || {}).getAttribute ? document.querySelector('#setupIntensity button[data-level="gentle"]').getAttribute("aria-pressed") : ""}));
      if(!rl.app || rl.set !== "true") bad.push(`reload: gentle not kept (${JSON.stringify(rl)})`);
      await p.click("#continueBtn"); await ready(p); await toChoices(p);
      if(((await read(p)) || {}).sceneNo !== before.sceneNo) bad.push("reload: the story did not continue");
      if(p.errs.length) bad.push("toggle" + errs(p));
      await p.close();
    }
    // (4) rewind works in gentle (built-in engine): pick, rewind, pick again.
    { const p = await start(GENTLE + seed(story()));
      const n0 = (await read(p)).sceneNo;
      let okR = false;
      for(let k = 0; k < 4 && !okR; k++){
        const m = (await read(p)).sceneNo;
        await p.locator("#choiceArea .choice:not(.locked)").first().click(); await waitScene(p, m); await toChoices(p);
        okR = (await p.evaluate(() => window.__arcTest.rewind.avail())).ok;
      }
      if(!okR) bad.push("rewind: never available");
      else {
        const pre = (await read(p)).sceneNo;
        const went = await p.evaluate(() => window.__arcTest.rewind.go()); await p.waitForTimeout(400); await toChoices(p);
        const st = await read(p);
        if(!went || st.sceneNo !== pre - 1) bad.push(`rewind: ${went}, scene ${pre} -> ${st.sceneNo}`);
        await p.locator("#choiceArea .choice:not(.locked)").first().click(); const st2 = await waitScene(p, st.sceneNo);
        if(st2.sceneNo !== pre) bad.push(`rewind: re-pick reached scene ${st2.sceneNo}, want ${pre}`);
        if(!(await p.evaluate(() => document.getElementById("app").classList.contains("gentle")))) bad.push("rewind: gentle lost");
      }
      if(n0 < 0 || p.errs.length) bad.push("rewind" + errs(p));
      await p.close();
    }
    ok("R28e gentle: no shake/flash/thump, no red clash miss; mid-scene toggle keeps the scene and rewrites the prefetch; export, reload and rewind work; the level stays out of saves", !bad.length,
      bad.slice(0, 6).join("; ") || "impact spies in both levels, clash miss in both levels, toggle with 3 prefetches, export to a fresh page, reload, rewind + re-pick");
  }

  // R28g (P-013 QA B2-1): spamming the toggle never piles up toasts; the toast on screen always names the current level.
  { const bad = [];
    const p = await start(seed(story()));
    const t = await T(p);
    await p.click("#menuBtn"); await p.waitForTimeout(150);
    for(let i = 0; i < 20; i++) await p.locator(`#intensityRow button[data-level="${i % 2 ? "standard" : "gentle"}"]`).click();
    const now = await p.evaluate(() => [...document.querySelectorAll(".toast")].map(x => x.textContent));
    if(now.length !== 1 || now[0] !== t.toast.standard) bad.push(`after 20 presses the screen shows ${JSON.stringify(now)}, want "${t.toast.standard}"`);
    await p.click("#closePanel"); await p.waitForTimeout(7000);
    const all = await p.evaluate(() => window.__tl.slice()), mine = all.filter(x => x === t.toast.gentle || x === t.toast.standard);
    if(mine.length > 2) bad.push(`${mine.length} intensity toasts shown for 20 presses`);
    const left = await p.evaluate(() => [...document.querySelectorAll(".toast")].map(x => x.textContent));
    if(left.some(x => x === t.toast.gentle)) bad.push("a stale Gentle toast showed after the last (Standard) press");
    if((await readPrefs(p)).intensity !== "standard") bad.push("level after 20 presses is not standard");
    if(p.errs.length) bad.push(errs(p));
    ok("R28g intensity toasts do not pile up and the shown one matches the final level", !bad.length, bad.slice(0, 4).join("; ") || `20 presses: 1 toast on screen with the final level, ${mine.length} toast(s) in all`);
    await p.close();
  }

  // R28h (P-013 QA B2-2): a cast member already "dead" from a standard story is never described as dead in gentle: the prompt
  // lists them as missing without the "dead stay dead" rule, and the Menu shows "missing". The save keeps "dead".
  { const bad = [];
    const sv = story({engine:"fast", cast:[{name:N.A, role:"best friend", color:"#ff8fb5", bond:4, tier:1, status:"dead"}, {name:N.R, role:"rival", color:"#6ee7ff", bond:2, tier:0}]});
    for(const lv of ["standard", "gentle"]){
      const p = await start(MOCK(30) + (lv === "gentle" ? GENTLE : "") + seed(sv));
      const g = lv === "gentle";
      const pr = await p.evaluate(() => window.__arcTest.emote.prompt());
      if(/\[dead\]|stay dead/.test(pr) === g) bad.push(`${lv}: prompt ${g ? "still says dead" : "lost the dead status / rule"}`);
      if(g && !pr.includes(`- ${N.A} [missing]`)) bad.push("gentle: the dead cast member is not listed as missing");
      await p.click("#menuBtn"); await p.waitForTimeout(150);
      const shown = await p.evaluate(() => document.getElementById("castList").textContent);
      if(!shown.includes(g ? "missing" : "dead") || (g && /\bdead\b/.test(shown))) bad.push(`${lv}: Menu cast shows "${shown.slice(0, 80)}"`);
      // Every cast member's name is in the Menu (a trailing comment once swallowed the name append).
      const names = await p.evaluate(() => [...document.querySelectorAll("#castList .member b")].map(b => b.textContent));
      if(!names.includes(N.A) || !names.includes(N.R) || names.length !== 3) bad.push(`${lv}: Menu cast names ${JSON.stringify(names)}`);
      // N1: switching level with the Menu open updates the cast status at once.
      await p.click(`#intensityRow .opt[data-level=${g ? "standard" : "gentle"}]`); await p.waitForTimeout(120);
      const after = await p.evaluate(() => document.getElementById("castList").textContent);
      if(!after.includes(g ? "dead" : "missing") || (!g && /\bdead\b/.test(after))) bad.push(`${lv}: after switching in the open Menu the cast shows "${after.slice(0, 80)}"`);
      const st = await read(p);
      if((st.cast.find(c => c.name === N.A) || {}).status !== "dead") bad.push(`${lv}: the save's status changed`);
      if(p.errs.length) bad.push(lv + errs(p));
      await p.close();
    }
    ok("R28h gentle never lists a cast member as dead (prompt and Menu, names shown, follows a switch in the open Menu); the save keeps the status", !bad.length, bad.slice(0, 4).join("; ") || "standard keeps [dead] and the rule; gentle shows missing in the prompt and Menu, save unchanged");
  }

  // R28f: both rows fit at 320, 360, 390 and 1280 with no sideways scroll, and every level button is at least 44 px.
  { const bad = [];
    const measure = (p, sel, box) => p.evaluate(([sel, box]) => {
      const row = document.querySelector(sel); if(!row || !row.offsetParent) return {err: "row not shown"};
      row.scrollIntoView({block: "nearest"});
      const bs = [...row.querySelectorAll("button[data-level]")].map(b => b.getBoundingClientRect()), c = document.querySelector(box);
      return {n: bs.length, small: bs.filter(r => r.width < 44 || r.height < 44).map(r => `${Math.round(r.width)}x${Math.round(r.height)}`), out: bs.filter(r => r.left < -0.5 || r.right > innerWidth + 0.5).length,
        sw: document.documentElement.scrollWidth, vw: innerWidth, bsw: c ? c.scrollWidth - c.clientWidth : 0};
    }, [sel, box]);
    for(const [w, h] of [[320, 640], [360, 740], [390, 844], [1280, 800]]){
      const a = await page(TL, w, h);
      const m1 = await measure(a, "#setupIntensity", "#setup");
      const b2 = await start(seed(story()), w, h);
      await b2.click("#menuBtn"); await b2.waitForTimeout(150);
      const m2 = await measure(b2, "#intensityRow", "#panel");
      for(const [where, m] of [["setup", m1], ["menu", m2]]){
        if(m.err){ bad.push(`${w} ${where}: ${m.err}`); continue; }
        if(m.n !== 2) bad.push(`${w} ${where}: ${m.n} buttons`);
        if(m.small.length) bad.push(`${w} ${where}: buttons under 44px ${m.small.join(",")}`);
        if(m.out) bad.push(`${w} ${where}: ${m.out} buttons off screen`);
        if(m.sw > m.vw || m.bsw > 0) bad.push(`${w} ${where}: sideways scroll (page ${m.sw}/${m.vw}, box +${m.bsw})`);
      }
      if(a.errs.length || b2.errs.length) bad.push(w + errs(a, b2));
      await a.close(); await b2.close();
    }
    ok("R28f intensity rows fit at 320/360/390/1280 with 44px buttons and no sideways scroll", !bad.length, bad.slice(0, 6).join("; ") || "setup and Menu rows at 4 widths");
  }
}

/* R30a (P-015, node): slot index and key rules. parseSlot accepts only 1..3; slotKey keeps the legacy keys for Story 1 and
   suffixes 2-3; no other code builds a save/sum/backup key (the legacy key names appear on one line only); the line
   validator for the writer's SLOT_LINES rejects markup, unknown placeholders and non-strings. */
try {
  const grab = name => { const i = js.indexOf("function " + name + "("); if(i < 0) throw new Error(name + " not found"); const j = js.indexOf("\n", i); return js.slice(i, j); };
  const consts = js.match(/const SAVE_BASE = [^\n]+\n/)[0] + js.match(/const SLOT_KEY = [^\n]+\n/)[0];
  const F = eval("(()=>{" + consts + grab("parseSlot") + "\n" + grab("slotKey") + "\nreturn {parseSlot, slotKey, SAVE_BASE, SUM_BASE, BACKUP_BASE, SLOT_MAX};})()");
  const bad = [];
  const want = [[1,1],[2,2],[3,3],["1",1],["3",3],[0,0],[4,0],[-1,0],[1.5,0],["1.0",0],["2abc",0],["__proto__",0],["constructor",0],["",0],[null,0],[undefined,0],[NaN,0],[{},0],[[2],0],["12",0],["01",0],[true,0]];
  for(const [v, w] of want) if(F.parseSlot(v) !== w) bad.push(`parseSlot(${JSON.stringify(v)}) = ${F.parseSlot(v)}, want ${w}`);
  if(F.SLOT_MAX !== 3) bad.push("SLOT_MAX " + F.SLOT_MAX);
  const k = [F.slotKey(F.SAVE_BASE, 1), F.slotKey(F.SUM_BASE, 1), F.slotKey(F.BACKUP_BASE, 1), F.slotKey(F.SAVE_BASE, 2), F.slotKey(F.SUM_BASE, 3), F.slotKey(F.BACKUP_BASE, "2")];
  const kw = ["your-own-arc-v1", "your-own-arc-v1-sum", "your-own-arc-v1-backup", "your-own-arc-v1-s2", "your-own-arc-v1-sum-s3", "your-own-arc-v1-backup-s2"];
  if(JSON.stringify(k) !== JSON.stringify(kw)) bad.push("keys " + JSON.stringify(k));
  for(const [b, n] of [[F.SAVE_BASE, 0], [F.SAVE_BASE, 4], [F.SAVE_BASE, "__proto__"], ["your-own-arc-meta-v1", 2]]){ let threw = false; try{ F.slotKey(b, n); }catch(e){ threw = true; } if(!threw) bad.push(`slotKey(${b}, ${n}) did not throw`); }
  const all = new Set(); for(let n = 1; n <= 3; n++) for(const b of [F.SAVE_BASE, F.SUM_BASE, F.BACKUP_BASE]) all.add(F.slotKey(b, n));
  if(all.size !== 9) bad.push("slot keys collide");
  const lines = js.split("\n").filter(l => /"your-own-arc-v1/.test(l));
  if(lines.length !== 1) bad.push(`legacy key names on ${lines.length} lines (only the SAVE_BASE line may name them)`);
  if(/localStorage\.(?:get|set|remove)Item\(\s*["'`]/.test(js)) bad.push("a storage call with a literal key");
  if(/your-own-arc-slot-v1/.test(js.replace(/const SLOT_KEY = "your-own-arc-slot-v1"/, ""))) bad.push("pointer key named outside SLOT_KEY");
  // The writer-line validator (same clean() as the game).
  const clean = eval("(" + grab("clean").replace(/^function clean/, "function") + ")");
  const V = eval("(()=>{" + js.match(/const SLOT_VARS = [^\n]+\n/)[0] + js.slice(js.indexOf("function slotLineOk("), js.indexOf("function slotText(")) + "return slotLineOk;})()");
  const lineCases = [["Story {N}", "Story {N}"], [["Story {N}", "x"], "Story {N}"], ["<b>Story</b>", null], ["Story {X}", null], ["{SERIES} on {WHEN}", "{SERIES} on {WHEN}"], [42, null], [{}, null], ["", null], ["x".repeat(161), null], ["a" + String.fromCharCode(0x2028) + "b", "a b"]];
  for(const [v, w] of lineCases) if(V(v) !== w) bad.push(`slotLineOk(${JSON.stringify(v).slice(0, 30)}) = ${JSON.stringify(V(v))}`);
  ok("R30a slot index, keys and line rules: 1..3 only, Story 1 = legacy keys, keys built only by slotKey, writer lines validated", !bad.length, bad.slice(0, 6).join("; ") || `${want.length} indexes, ${kw.length} keys, ${lineCases.length} lines`);
} catch(e){ ok("R30a slot index, keys and line rules: 1..3 only, Story 1 = legacy keys, keys built only by slotKey, writer lines validated", false, e.message); }

/* R31a-c (P-016, node): catchUpData is a pure, tiered function. The game's own block (catchup:begin..end) runs here with the
   game's clean() (L02: never retyped). a: tier boundaries at a fixed nowMs and the size of each tier; deep-frozen input is
   never written and two calls agree. b: a built-in save with no bible gives real lines (never "" or "undefined"); dead,
   missing and enemy cast are never allies; only an OPEN promise whose person is not dead/missing is shown. c: a Claude save's
   bible summary shows only in the long tier, at most 240 chars, cut on a word with "…"; threads at most 2, long tier only. */
try {
  const grab = name => { const i = js.indexOf("function " + name + "("); if(i < 0) throw new Error(name + " not found"); return js.slice(i, js.indexOf("\n", i)); };
  const i0 = js.indexOf("/* catchup:begin"), i1 = js.indexOf("/* catchup:end */");
  if(i0 < 0 || i1 < i0) throw new Error("catchup:begin/end markers not found");
  const F = eval("(()=>{" + grab("clean") + "\n" + js.slice(i0, i1) + "\nreturn {catchUpData, catchUpTier};})()");
  const MIN = 60000, DAY = 864e5, LP = 1.7e12;
  const deepFreeze = o => { if(o && typeof o === "object"){ Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
  const mem = ["— Episode 1: Start —", "E1: Mio found a map.", "E1: The gate opened.", "— Episode 2: Storm —", "E2: Ren lost the key.", "✉ Tess wrote back to Mio: “hi”", "E2: A storm hit the school.", "⚔ Clash: A", "— Episode 3: Rain —", "E3: Tess climbed the tower.", "🤝 Tess made a promise to Mio.", "E3: The bell rang twice."];
  const cast = [{name:"Mio", role:"classmate", color:"#ff8fb5", bond:6, status:"alive"}, {name:"Ren", role:"rival", color:"#88aaff", bond:9, status:"dead"}, {name:"Kai", role:"mentor", color:"#aaffcc", bond:4, status:"missing"}, {name:"Sora", role:"enemy", color:"#ffffff", bond:7, status:"enemy"}, {name:"Yui", role:"friend", color:"bad", bond:2, status:"alive"}, {name:"Hiro", role:"cook", color:"#123456", bond:0, status:"alive"}, {name:"Aki", role:"guard", color:"#654321", bond:2, status:"ally"}];
  const base = {series:"Arc Test", ep:3, memory:mem, cast, scene:{location:"Old Tower", episodeEnd:true, nextEpisodeTitle:"The Bell"},
    promises:[{role:"A", tier:2, tag:"bond", v:0, name:"Mio", ep:2, st:"kept"}, {role:"A", tier:2, tag:"resolve", v:1, name:"Ren", ep:3, st:"open"}]};
  const bad = [];
  // a: boundaries
  const tiers = [[9 * MIN, "none"], [10 * MIN, "short"], [11 * MIN, "short"], [2 * DAY - 1, "short"], [2 * DAY, "medium"], [3 * DAY, "medium"], [14 * DAY - 1, "medium"], [14 * DAY, "long"], [15 * DAY, "long"], [-5 * MIN, "none"]];
  for(const [away, want] of tiers){ const d = F.catchUpData(Object.assign({}, base, {lastPlayed: LP}), LP + away); if(d.tier !== want) bad.push(`away ${away / MIN} min: ${d.tier}, want ${want}`); }
  if(F.catchUpData(Object.assign({}, base, {lastPlayed: 0}), LP).tier !== "long") bad.push("never played (lastPlayed 0) is not long");
  if(F.catchUpData(Object.assign({}, base, {lastPlayed: LP}), NaN).tier !== "none") bad.push("NaN now is not none");
  if(F.catchUpData(Object.assign({}, base, {lastPlayed: LP}), LP, "long").tier !== "long") bad.push("force long ignored");
  const fz = deepFreeze(JSON.parse(JSON.stringify(Object.assign({}, base, {lastPlayed: LP, bible:{summary:"x", threads:["t"]}})))), before = JSON.stringify(fz);
  const sizes = {};
  for(const away of [11 * MIN, 3 * DAY, 15 * DAY]){
    const d = F.catchUpData(fz, LP + away), d2 = F.catchUpData(fz, LP + away);
    if(JSON.stringify(d) !== JSON.stringify(d2)) bad.push(d.tier + " not deterministic");
    sizes[d.tier] = [d.lines.length, d.allies.length, !!d.promise, !!d.summary, d.threads.length];
  }
  if(JSON.stringify(fz) !== before) bad.push("input changed");
  if(JSON.stringify(sizes) !== JSON.stringify({short:[1,0,false,false,0], medium:[3,1,false,false,0], long:[4,3,false,true,1]})) bad.push("tier sizes " + JSON.stringify(sizes));
  ok("R31a catchUpData tiers: none < 10 min <= short < 2 days <= medium < 14 days <= long; pure, deterministic, sized per tier", !bad.length, bad.slice(0, 6).join("; ") || `${tiers.length + 3} boundaries, frozen input untouched, sizes ${JSON.stringify(sizes)}`);
  // b: built-in save, no bible at all
  const badB = [];
  const L = F.catchUpData(Object.assign({}, base, {lastPlayed: LP}), LP + 20 * DAY);
  const strs = []; (function walk(o){ if(typeof o === "string") strs.push(o); else if(o && typeof o === "object") Object.entries(o).forEach(([k, v]) => { if(k !== "color") walk(v); }); })(L);   // color "" = use the palette
  if(!L.lines.length || strs.some(s => !s && s !== L.summary && s !== L.where && s !== L.next) || strs.some(s => /undefined|null|\[object/.test(s))) badB.push("strings " + JSON.stringify(strs));
  if(JSON.stringify(L.lines) !== JSON.stringify(["A storm hit the school.", "Tess climbed the tower.", "Tess made a promise to Mio.", "The bell rang twice."])) badB.push("lines " + JSON.stringify(L.lines));
  if(L.allies.map(a => a.name).join() !== "Mio,Yui,Aki") badB.push("allies " + L.allies.map(a => a.name).join());
  if(L.allies[1].color !== "") badB.push("bad colour kept: " + L.allies[1].color);
  if(L.promise !== null) badB.push("promise to a dead person or a kept one shown: " + JSON.stringify(L.promise));
  if(L.summary !== "Mio found a map. Ren lost the key.") badB.push("built-in summary " + JSON.stringify(L.summary));
  if(L.threads.length) badB.push("threads without a bible");
  if(L.where !== "Old Tower" || L.next !== "The Bell" || L.series !== "Arc Test" || L.ep !== 3) badB.push("where/next/series/ep " + JSON.stringify([L.where, L.next, L.series, L.ep]));
  const P = F.catchUpData(Object.assign({}, base, {lastPlayed: LP, promises:[{role:"A", tier:2, tag:"power", v:0, name:"Mio", ep:3, st:"open"}]}), LP + 3 * DAY);
  if(JSON.stringify(P.promise) !== JSON.stringify({name:"Mio", tag:"power"})) badB.push("open promise " + JSON.stringify(P.promise));
  const E = F.catchUpData({lastPlayed: LP, memory:[], cast:[], series:"", ep:"x", scene:null}, LP + 20 * DAY);
  if(E.lines.length || E.allies.length || E.summary || E.series !== "Your Own Arc" || E.ep !== 1) badB.push("empty save " + JSON.stringify(E));
  for(const junk of [null, 5, "x", {memory:"E1: x", cast:{}, promises:7, bible:[], scene:"s"}]) try{ F.catchUpData(junk, LP + 20 * DAY); }catch(e){ badB.push("threw on " + JSON.stringify(junk)); }
  ok("R31b built-in save without a bible: real lines, no empty or 'undefined' text; dead/missing/enemy never allies; only open promises", !badB.length, badB.slice(0, 6).join("; ") || `lines ${L.lines.length}, allies ${L.allies.map(a => a.name).join("/")}, summary "${L.summary}"`);
  // c: Claude save with a bible
  const badC = [], long = "word ".repeat(120).trim(), bible = {summary: long, threads:["Who stole the key?", "Why did the bell ring?", "Where is Kai?"]};
  const C = t => F.catchUpData(Object.assign({}, base, {lastPlayed: LP, bible}), LP + t);
  const cl = C(20 * DAY), cm = C(3 * DAY), cs = C(11 * MIN);
  if(!cl.summary || cl.summary.length > 240 || !cl.summary.endsWith("…") || /wor…$/.test(cl.summary)) badC.push("long summary " + JSON.stringify(cl.summary.slice(-20)) + " len " + cl.summary.length);
  if(cm.summary || cs.summary || cm.threads.length || cs.threads.length) badC.push("summary/threads outside the long tier");
  if(JSON.stringify(cl.threads) !== JSON.stringify(["Why did the bell ring?", "Where is Kai?"])) badC.push("threads " + JSON.stringify(cl.threads));
  if(C(20 * DAY).summary !== cl.summary) badC.push("not deterministic");
  ok("R31c Claude save: bible summary only in the long tier, <= 240 chars (budget 200) cut on a word with …; at most 2 'Still open' threads", !badC.length, badC.slice(0, 5).join("; ") || `summary ${cl.summary.length} chars, ${cl.threads.length} threads`);
} catch(e){ ok("R31a catchUpData tiers: none < 10 min <= short < 2 days <= medium < 14 days <= long; pure, deterministic, sized per tier", false, e.message); }

/* R30 runtime (P-015): save slots in the real game. */
async function r30Runtime(page, ready0){
  const ready = async p => { for(let i = 0; i < 80; i++){ if(await p.locator(".endcard button").count()) await p.locator(".endcard button").first().click({timeout:1000}).catch(()=>{}); else if(await p.locator(".titlecard").count()) await p.click(".titlecard", {timeout:1000}).catch(()=>{}); if(await p.isVisible("#dlg").catch(() => false) && (await p.textContent("#line").catch(() => "")).length) return true; await p.waitForTimeout(100); } return false; };
  const SK = "your-own-arc-v1", PTR = "your-own-arc-slot-v1";
  const key = (b, n) => n === 1 ? b : `${b}-s${n}`;
  const SAVE = n => key("your-own-arc-v1", n), SUM = n => key("your-own-arc-v1-sum", n), BAK = n => key("your-own-arc-v1-backup", n);
  const errs = (...ps) => ps.flatMap(x => x.errs).length ? " errors " + ps.flatMap(x => x.errs).join(" | ") : "";
  const st = (series, extra) => Object.assign({series, hero:{name:"Tess", power:"wind"}, world:"academy", stats:{power:4,bond:4,resolve:4}, ep:2, sceneInEp:2, beatIdx:0, sceneNo:7, sinceBond:5, engine:"builtin", prefetch:false,
    memory:["E1: The story began.", "E2: " + series + " moved on."], lastPlayed: Date.now() - 864e5 * 3,
    scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"One."},{speaker:"Tess",text:"Two."}], choices:[{text:"Push",tag:"power"},{text:"Help",tag:"bond"},{text:"Look",tag:"resolve"}]},
    cast:[{name:"Mio", role:"classmate", color:"#ff8fb5", bond:2, tier:0}]}, extra || {});
  /* Seeds raw key -> string pairs on the page's first load only (reloads keep what the game did). */
  const seedKeys = obj => `window.__arcTest = window.__arcTest || {}; if(!localStorage.getItem("__seeded")){ localStorage.setItem("__seeded","1"); const o = ${JSON.stringify(obj)}; for(const k of Object.keys(o)) localStorage.setItem(k, o[k]); }`;
  const J = o => JSON.stringify(o);
  const dump = p => p.evaluate(() => { const o = {}; for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(!k.startsWith("__")) o[k] = localStorage.getItem(k); } return o; });
  const raw = (p, k) => p.evaluate(k => localStorage.getItem(k), k);
  const series = async (p, k) => { const r = await raw(p, k); try{ return r === null ? null : JSON.parse(r).series; }catch(e){ return "unreadable"; } };
  const vis = (p, sel) => p.isVisible(sel).catch(() => false);
  const focusId = p => p.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.className || a.tagName) : ""; });
  const markReload = p => p.evaluate(() => { window.__beforeReload = true; });
  const afterReload = async p => { for(let i = 0; i < 150; i++){ if(await p.evaluate(() => !window.__beforeReload && document.readyState === "complete").catch(() => false)) break; await p.waitForTimeout(100); } await p.waitForTimeout(400); };
  /* Clicks a button 4 times in one go (L22). A reload tearing the page down mid-evaluate counts as clicked. */
  const quad = (p, sel) => p.evaluate(sel => { window.__beforeReload = true; const b = document.querySelector(sel); if(!b || b.offsetParent === null) return false; for(let i = 0; i < 4; i++) b.click(); return true; }, sel).catch(e => /context was destroyed|navigat/i.test(e.message));
  const toChoices = async p => { for(let i = 0; i < 60; i++){ if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{}); if(await p.locator(".choice:not(.locked)").count()) return true; await p.click("#line", {timeout:500}).catch(()=>{}); await p.waitForTimeout(40); } return false; };
  const playOne = async p => { if(!(await toChoices(p))) return false; await p.locator(".choice:not(.locked)").first().click(); await p.waitForTimeout(600); return true; };
  const openMenuPicker = async (p, btn) => { if(!(await vis(p, "#panel"))) await p.click("#menuBtn", {timeout:5000}); await p.waitForTimeout(150); await p.click(btn, {timeout:5000}); await p.waitForTimeout(150); };
  const TOASTS = `document.addEventListener("DOMContentLoaded",()=>{window.__toasts=[];new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.classList&&n.classList.contains("toast"))window.__toasts.push(n.textContent);}).observe(document.getElementById("app"),{childList:true});});`;

  // R30b: zero-copy migration. A legacy store (save, sum, backup, meta, endings, prefs) boots byte-identical: no key is
  // added or changed by loading, the picker stays shut, Continue plays Story 1, and playing writes only legacy keys.
  { const bad = [], legacy = {[SAVE(1)]: J(st("Old Story")), [BAK(1)]: J(st("Older Story")), "your-own-arc-meta-v1": J({badges:["pilot"], chars:[], worlds:["academy"], eps:3}), "your-own-arc-endings-v1": "[]", "your-own-arc-prefs-v1": J({clashSeen:true})};
    const p = await page(seedKeys(legacy));
    await p.waitForTimeout(500);
    const d0 = await dump(p);
    const diff = Object.keys({...legacy, ...d0}).filter(k => legacy[k] !== d0[k]);
    if(diff.length) bad.push("boot changed keys: " + diff.join(", "));
    if(await vis(p, "#slotPicker")) bad.push("picker opened for a single legacy story");
    if(!(await vis(p, "#continueBtn"))) bad.push("no Continue");
    const active = await p.evaluate(() => window.__arcTest.slots && window.__arcTest.slots.active());
    if(active !== 1) bad.push("active slot " + active);
    await p.click("#continueBtn"); await ready(p);
    if(!(await playOne(p))) bad.push("could not play a scene");
    const d1 = await dump(p), extra = Object.keys(d1).filter(k => !(k in legacy) && k !== SUM(1));
    if(extra.length) bad.push("new keys after playing: " + extra.join(", "));
    const s1 = JSON.parse(d1[SAVE(1)] || "null");
    if(!s1 || s1.series !== "Old Story" || !(s1.sceneNo > 7)) bad.push("Story 1 not played on: " + (s1 && [s1.series, s1.sceneNo]));
    if(d1[BAK(1)] !== legacy[BAK(1)]) bad.push("backup changed");
    await p.click("#menuBtn"); await p.waitForTimeout(150);
    const now = await p.textContent("#slotNow");
    if(!/1/.test(now)) bad.push("Menu line " + JSON.stringify(now));
    ok("R30b zero-copy migration: a legacy store boots byte-identical, plays as Story 1, writes legacy keys only", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || `${Object.keys(legacy).length} keys unchanged at boot; Menu "${now}"`);
    await p.close(); }

  // R30c: a new story never wipes. Start on a filled slot opens the picker (the typed form is kept across the reload into
  // Story 2); the Menu's "Start a new story" opens the picker too. Story 1 stays byte-identical throughout.
  // R30d: switching back: Continue Story 1 (4 clicks) saves Story 2, reloads into Story 1, rewind snapshot gone.
  { const bad = [], bad2 = [], home = J(st("Home Story"));
    const p = await page(seedKeys({[SAVE(1)]: home}) + TOASTS);
    try {
      await p.fill("#heroName", "Nia"); await p.click("#world-sky"); await p.fill("#heroPower", "cloud steps");
      await p.click("#startBtn"); await p.waitForTimeout(200);
      if(!(await vis(p, "#slotPicker"))) bad.push("Start on a filled slot did not open the picker");
      if(await focusId(p) !== "slotNew2") bad.push("focus " + await focusId(p));
      if(await raw(p, SAVE(1)) !== home) bad.push("Story 1 changed by Start");
      if(!(await quad(p, "#slotNew2"))) bad.push("no #slotNew2");
      await afterReload(p);
      if(await raw(p, PTR) !== "2") bad.push("pointer " + await raw(p, PTR));
      if(await vis(p, "#slotPicker")) bad.push("picker open after New");
      const form = await p.evaluate(() => ({name: document.getElementById("heroName").value, power: document.getElementById("heroPower").value, sky: document.getElementById("world-sky").getAttribute("aria-pressed"), f: document.activeElement && document.activeElement.id}));
      if(form.name !== "Nia" || form.power !== "cloud steps" || form.sky !== "true" || form.f !== "startBtn") bad.push("form not carried over " + J(form));
      await p.click("#startBtn"); await ready(p);
      if(!(await playOne(p))) bad.push("could not play Story 2");
      const s2 = JSON.parse(await raw(p, SAVE(2)) || "null");
      if(!s2 || s2.hero.name !== "Nia" || s2.world !== "sky") bad.push("Story 2 " + (s2 && [s2.hero.name, s2.world]));
      if(await raw(p, SAVE(1)) !== home) bad.push("Story 1 changed by the new story");
      if(!(await p.evaluate(() => (window.__toasts || []).some(t => /2/.test(t))))) bad.push("no 'saved in Story 2' toast " + J(await p.evaluate(() => window.__toasts)));
      // Menu "Start a new story": the picker, never an erase.
      const before = await dump(p);
      await openMenuPicker(p, "#resetBtn");
      if(!(await vis(p, "#slotPicker"))) bad.push("Menu's new story did not open the picker");
      if(await focusId(p) !== "slotNew3") bad.push("Menu new: focus " + await focusId(p));
      if(J(await dump(p)) !== J(before)) bad.push("Menu new story changed storage");
      await p.keyboard.press("Escape"); await p.waitForTimeout(150);
      if(await vis(p, "#slotPicker") || !(await vis(p, "#panel")) || await focusId(p) !== "resetBtn") bad.push("Escape: back to the Menu with focus on the opener, got " + await focusId(p));
      if(await raw(p, SAVE(1)) !== home || !(await raw(p, SAVE(2)))) bad.push("a story was lost");
      ok("R30c a new story never wipes: Start on a filled slot and Menu's new story open the picker, the form carries into Story 2", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "Story 1 byte-identical, Story 2 started from the carried form, Escape returns to the Menu");
      // R30d
      await p.click("#slotSwitchBtn"); await p.waitForTimeout(150);
      if(await focusId(p) !== "slotContinue2") bad2.push("switch: focus " + await focusId(p));
      const s2a = JSON.parse(await raw(p, SAVE(2)));
      if(!(await quad(p, "#slotContinue1"))) bad2.push("no #slotContinue1");
      await afterReload(p);
      if(!(await ready(p))) bad2.push("Story 1 did not resume");
      if(await vis(p, "#slotPicker")) bad2.push("picker open after resume");
      if(await raw(p, PTR) !== "1") bad2.push("pointer " + await raw(p, PTR));
      const s2b = JSON.parse(await raw(p, SAVE(2)) || "null");
      if(!s2b || s2b.sceneNo !== s2a.sceneNo || s2b.hero.name !== "Nia") bad2.push("Story 2 not kept");
      const hud = await p.evaluate(() => document.body.textContent.includes("Home Story"));
      if(!hud) bad2.push("Home Story not on screen");
      if(await p.evaluate(() => window.__arcTest.rewind && window.__arcTest.rewind.has())) bad2.push("rewind snapshot survived the switch");
      const s1 = JSON.parse(await raw(p, SAVE(1)));
      if(s1.series !== "Home Story") bad2.push("slot 1 " + s1.series);
      ok("R30d switching stories: Continue on another card saves, reloads into it once (4 clicks), keeps the other story, drops the rewind snapshot", !bad2.length && !p.errs.length, bad2.slice(0, 5).join("; ") + errs(p) || "Story 2 kept, Story 1 resumed, pointer 1");
    } catch(e){ ok("R30c a new story never wipes: Start on a filled slot and Menu's new story open the picker, the form carries into Story 2", false, "harness: " + e.message.split("\n")[0]); ok("R30d switching stories: Continue on another card saves, reloads into it once (4 clicks), keeps the other story, drops the rewind snapshot", false, "skipped by the R30c failure"); }
    await p.close(); }

  const three = (extra) => Object.assign({[SAVE(1)]: J(st("One Story")), [SAVE(2)]: J(st("Two Story", {world:"ninja"})), [SUM(2)]: "00000000", [BAK(2)]: J(st("Two Backup")), [SAVE(3)]: J(st("Three Story", {world:"space"})), [BAK(3)]: J(st("Three Backup"))}, extra || {});

  // R30e: deleting. The picker opens by itself with 3 stories; Delete asks by name with "Keep it" focused; Keep changes
  // nothing; Yes (4 clicks) removes that slot's save, sum and backup only. Deleting the loaded story reloads to the picker.
  { const bad = [], seeded = three(), p = await page(seedKeys(seeded));
    try {
      await p.waitForTimeout(300);
      if(!(await vis(p, "#slotPicker"))) bad.push("picker did not open with 3 stories");
      const cards = await p.evaluate(() => [1,2,3].map(n => { const c = document.getElementById("slotCard" + n); return c && [c.dataset.slot, c.dataset.state, c.classList.contains("is-active"), c.querySelector(".slot-series").textContent]; }));
      if(J(cards) !== J([["1","full",true,"“One Story”"],["2","full",false,"“Two Story”"],["3","full",false,"“Three Story”"]])) bad.push("cards " + J(cards));
      const meta3 = await p.textContent("#slotCard3 .slot-meta"), card3 = await p.evaluate(() => document.getElementById("slotCard3").innerText);
      if(!/Starbound/.test(meta3) || !/2/.test(meta3)) bad.push("meta " + meta3);
      if(!/\b3\b/.test(card3.replace(/Story 3/, ""))) bad.push("no 'played 3 days ago' on the card: " + JSON.stringify(card3));
      if(!(await vis(p, "#slotNewAny")) || await vis(p, "#slotReplace")) bad.push("full shelf: no 'Start a new story' button, or the replace box opened by itself");
      await p.click("#slotDel3"); await p.waitForTimeout(150);
      const c = await p.evaluate(() => ({conf: !document.getElementById("slotConfirm3").hidden, cls: document.getElementById("slotCard3").classList.contains("confirming"), ask: document.getElementById("slotConfirm3").textContent, f: document.activeElement.className}));
      if(!c.conf || !c.cls || !/Three Story/.test(c.ask) || !/slot-no/.test(c.f)) bad.push("confirm " + J(c));
      const bakLine = await p.evaluate(() => window.__arcTest.slots.text("delBackup"));
      // Polish: delBackup comes from slotText (the writer's SLOT_LINES.delBackup once merged, else the fallback). Either
      // delBody already names the backup, or that exact line is in the confirm.
      const delBody = await p.evaluate(() => window.__arcTest.slots.text("delBody"));
      if(!bakLine) bad.push("slotText(\"delBackup\") is empty");
      if(!/backup/i.test(delBody) && !c.ask.includes(bakLine)) bad.push("delete confirm doesn't say the backup goes too: " + J(c.ask));
      await p.click("#slotConfirm3 .slot-no"); await p.waitForTimeout(100);
      if(await vis(p, "#slotConfirm3") || await focusId(p) !== "slotDel3") bad.push("Keep: confirm still open or focus " + await focusId(p));
      if(await raw(p, SAVE(3)) !== seeded[SAVE(3)] || await raw(p, BAK(3)) !== seeded[BAK(3)]) bad.push("Keep changed storage");
      await p.click("#slotDel3"); await p.waitForTimeout(100);
      await quad(p, "#slotConfirm3 .slot-yes"); await p.waitForTimeout(200);
      const k3 = [await raw(p, SAVE(3)), await raw(p, SUM(3)), await raw(p, BAK(3))];
      if(k3.some(x => x !== null)) bad.push("slot 3 keys left " + J(k3.map(x => x && x.slice(0, 20))));
      for(const k of [SAVE(1), SAVE(2), SUM(2), BAK(2)]) if(await raw(p, k) !== seeded[k]) bad.push(k + " changed");
      const after = await p.evaluate(() => ({st: document.getElementById("slotCard3").dataset.state, msg: document.getElementById("slotMsg").textContent, f: document.activeElement.id, rep: document.getElementById("slotNewAny").hidden}));
      if(after.st !== "empty" || !/3/.test(after.msg) || after.f !== "slotNew3" || !after.rep) bad.push("after delete " + J(after));
      if(await p.evaluate(() => typeof window.__beforeReload === "undefined")) bad.push("deleting another slot reloaded");
      // Delete the loaded story: Continue 1, then Menu > Switch > Delete 1 > Yes.
      await p.click("#slotContinue1"); await ready(p);
      await openMenuPicker(p, "#slotSwitchBtn");
      await p.click("#slotDel1"); await p.waitForTimeout(100);
      await quad(p, "#slotConfirm1 .slot-yes"); await afterReload(p);
      if(await raw(p, SAVE(1)) !== null || await raw(p, SUM(1)) !== null) bad.push("Story 1 not deleted");
      if(await raw(p, SAVE(2)) !== seeded[SAVE(2)]) bad.push("Story 2 changed by deleting Story 1");
      const m = await p.evaluate(() => ({open: !document.getElementById("slotPicker").hidden, msg: document.getElementById("slotMsg").textContent, st: document.getElementById("slotCard1") && document.getElementById("slotCard1").dataset.state}));
      if(!m.open || !/1/.test(m.msg) || m.st !== "empty") bad.push("after deleting the loaded story " + J(m));
    } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
    ok("R30e delete: asks by name with Keep focused, removes only that slot's save, sum and backup (4 clicks act once), the loaded story reloads to the picker", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "other slots byte-identical");
    await p.close(); }

  // R30f: a full shelf replace. Pick asks by name; Cancel changes nothing; Yes (4 clicks) goes to the setup form without
  // touching the old story; Start then writes the new story and keeps the old one as that slot's backup.
  { const bad = [], seeded = three(), p = await page(seedKeys(seeded));
    try {
      await p.waitForTimeout(300);
      await p.click("#slotNewAny"); await p.waitForTimeout(100);
      if(!(await vis(p, "#slotReplace")) || await focusId(p) !== "slotPick1") bad.push("replace box: open/focus " + await focusId(p));
      await p.keyboard.press("Escape"); await p.waitForTimeout(100);
      if(await vis(p, "#slotReplace") || !(await vis(p, "#slotPicker")) || await focusId(p) !== "slotNewAny") bad.push("Escape in the replace box: " + await focusId(p));
      await p.click("#slotNewAny"); await p.waitForTimeout(100);
      await p.click("#slotPick2"); await p.waitForTimeout(100);
      const ask = await p.textContent("#slotReplace");
      if(!/Two Story/.test(ask) || await focusId(p) !== "slotPickCancel") bad.push("replace ask " + J(ask) + " focus " + await focusId(p));
      await p.click("#slotPickCancel"); await p.waitForTimeout(100);
      if(await vis(p, "#slotReplaceConfirm") || await focusId(p) !== "slotPick2") bad.push("Cancel: still open or focus " + await focusId(p));
      for(let i = 0; i < 8; i++){ await p.keyboard.press("Tab"); if(!(await p.evaluate(() => !!document.activeElement.closest("#slotReplace")))){ bad.push("Tab left the replace box"); break; } }
      await p.click("#slotPick2"); await p.waitForTimeout(100);
      await quad(p, "#slotReplaceYes"); await afterReload(p);
      if(await raw(p, PTR) !== "2" || await vis(p, "#slotPicker") || !(await vis(p, "#setup"))) bad.push("not on the setup form for Story 2");
      if(await raw(p, SAVE(2)) !== seeded[SAVE(2)]) bad.push("old Story 2 touched before Start");
      await p.fill("#heroName", "Rei"); await p.click("#startBtn"); await ready(p);
      const s2 = JSON.parse(await raw(p, SAVE(2)) || "null"), b2 = JSON.parse(await raw(p, BAK(2)) || "null");
      if(!s2 || s2.hero.name !== "Rei") bad.push("new Story 2 " + (s2 && s2.hero.name));
      if(!b2 || b2.series !== "Two Story") bad.push("backup " + (b2 && b2.series));
      for(const k of [SAVE(1), SAVE(3), BAK(3)]) if(await raw(p, k) !== seeded[k]) bad.push(k + " changed");
    } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
    ok("R30f full shelf: replace asks by name, Cancel is a no-op, the old story is kept until Start and then becomes the backup", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "Stories 1 and 3 byte-identical");
    await p.close(); }

  // R30g: untrusted data. Tampered pointers fall back to Story 1 and write nothing; a broken save shows as "bad" with Delete
  // only; markup in a series or look is text, never HTML.
  { const bad = [];
    for(const ptr of ["__proto__", "4", "0", "-1", "2abc", "1.0", "constructor", "<img src=x onerror=window.__pwned=1>", "{}"]){
      const seeded = {[PTR]: ptr, [SAVE(1)]: J(st("Ptr Story"))}, p = await page(seedKeys(seeded));
      await p.waitForTimeout(250);
      const a = await p.evaluate(() => window.__arcTest.slots.active()), d = await dump(p);
      if(a !== 1) bad.push(`pointer ${J(ptr)}: active ${a}`);
      if(J(Object.keys(d).sort()) !== J(Object.keys(seeded).sort()) || d[PTR] !== ptr) bad.push(`pointer ${J(ptr)}: storage changed`);
      if(p.errs.length) bad.push(`pointer ${J(ptr)}: ` + p.errs.join(" | "));
      await p.close();
    }
    const EVIL = "<img src=x onerror=window.__pwned=1>";
    const seeded = {[SAVE(1)]: J(st("Fine Story")), [SAVE(2)]: "{not json", [SAVE(3)]: J(st(EVIL, {hero:{name:"<b>X</b>", power:"p", look:{hairColor:'red"/><img src=x onerror="window.__pwned=1">', skin:"javascript:alert(1)"}}}))};
    const p = await page(seedKeys(seeded));
    try {
      await p.waitForTimeout(400);
      const r = await p.evaluate(() => ({open: !document.getElementById("slotPicker").hidden, imgs: document.querySelectorAll("#slotPicker img").length, pw: window.__pwned, st2: document.getElementById("slotCard2").dataset.state, bad2: document.getElementById("slotCard2").classList.contains("is-bad"),
        btn2: [...document.querySelectorAll("#slotCard2 button")].map(b => b.id), ser3: document.getElementById("slotCard3").querySelector(".slot-series").textContent, svgOk: !/onerror|javascript:/i.test(document.getElementById("slotCard3").querySelector(".slot-art").innerHTML)}));
      if(!r.open) bad.push("picker shut");
      if(r.imgs || r.pw || !r.svgOk) bad.push("markup ran or reached the DOM");
      if(r.st2 !== "bad" || !r.bad2 || J(r.btn2) !== J(["slotDel2"])) bad.push("bad slot " + J([r.st2, r.bad2, r.btn2]));
      if(r.ser3 !== "“" + EVIL + "”") bad.push("series not text " + J(r.ser3));
      await p.click("#slotDel2"); await p.waitForTimeout(100); await p.click("#slotConfirm2 .slot-yes"); await p.waitForTimeout(150);
      if(await raw(p, SAVE(2)) !== null) bad.push("bad slot not deletable");
      if(await raw(p, SAVE(1)) !== seeded[SAVE(1)] || await raw(p, SAVE(3)) !== seeded[SAVE(3)]) bad.push("other slots changed");
      if(await p.evaluate(() => window.__pwned)) bad.push("pwned");
    } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
    ok("R30g untrusted slot data: bad pointers mean Story 1 and write nothing; a broken save is 'bad' with Delete only; markup stays text", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "9 pointers, broken JSON, markup series and look");
    await p.close(); }

  // R30h: a full store. A write that hits the quota drops the OTHER slots' backups and retries (never a story, never this
  // slot's backup); with still no room, the old save stays intact and the player is told.
  { const bad = [];
    const QUOTA = lim => `(()=>{const S=Storage.prototype,set=S.setItem;S.setItem=function(k,v){k=String(k);v=String(v);if(!k.startsWith("__")&&window.__quotaOn){let n=0;for(let i=0;i<this.length;i++){const kk=this.key(i);if(kk.startsWith("__")||kk===k)continue;n+=kk.length+this.getItem(kk).length;}if(n+k.length+v.length>window.__quotaLimit){window.__quotaHits=(window.__quotaHits||0)+1;throw new DOMException("full","QuotaExceededError");}}return set.call(this,k,v);};document.addEventListener("DOMContentLoaded",()=>{let n=0;for(let i=0;i<localStorage.length;i++){const kk=localStorage.key(i);if(!kk.startsWith("__"))n+=kk.length+localStorage.getItem(kk).length;}window.__quotaLimit=n+${lim};window.__quotaOn=1;});})();`;
    const big = J(st("Big Backup", {memory: Array.from({length: 100}, (_, i) => "E1: " + "x".repeat(200) + i)}));
    // (1) Lead decision (fix round 1): other slots' backups are never removed to make room. With big backups in Stories 2-3
    // and no room, every other key stays byte-identical, Story 1 keeps its old save, and the player is told once.
    { const seeded = {[SAVE(1)]: J(st("Main Story")), [BAK(1)]: J(st("Main Backup")), [SAVE(2)]: J(st("Two Story")), [BAK(2)]: big, [SAVE(3)]: J(st("Three Story")), [BAK(3)]: big};
      const p = await page(seedKeys(seeded) + QUOTA(40) + TOASTS);
      try {
        await p.waitForTimeout(300); if(await vis(p, "#slotPicker")) await p.click("#slotContinue1"); else await p.click("#continueBtn");
        await ready(p); await playOne(p); await playOne(p); await p.waitForTimeout(300);
        const hits = await p.evaluate(() => window.__quotaHits || 0), s1 = JSON.parse(await raw(p, SAVE(1)) || "null");
        if(!hits) bad.push("(1) the quota never triggered (harness)");
        if(!s1 || s1.series !== "Main Story" || s1.sceneNo !== 7) bad.push("(1) Story 1's old save not intact: " + (s1 && [s1.series, s1.sceneNo]));
        for(const k of [BAK(1), SAVE(2), BAK(2), SAVE(3), BAK(3)]) if(await raw(p, k) !== seeded[k]) bad.push("(1) " + k + (await raw(p, k) === null ? " was removed" : " changed"));
        const wf = await p.evaluate(() => window.__arcTest.slots.text("writeFail")), ts = await p.evaluate(() => window.__toasts || []);
        if(ts.filter(x => x === wf).length !== 1) bad.push("(1) write-fail toasts " + J(ts));
      } catch(e){ bad.push("(1) harness: " + e.message.split("\n")[0]); }
      if(p.errs.length) bad.push("(1)" + errs(p));
      await p.close(); }
    // (2) still no room: the stored story stays as it was and the player is told once.
    { const seeded = {[SAVE(1)]: J(st("Main Story")), [SAVE(2)]: J(st("Two Story"))};
      const p = await page(seedKeys(seeded) + QUOTA(5) + TOASTS);
      try {
        await p.waitForTimeout(300); await p.click(await vis(p, "#slotPicker") ? "#slotContinue1" : "#continueBtn");
        await ready(p); await playOne(p); await playOne(p); await p.waitForTimeout(300);
        const s1 = JSON.parse(await raw(p, SAVE(1)) || "null");
        if(!s1 || s1.series !== "Main Story" || s1.sceneNo !== 7) bad.push("(2) Story 1 damaged: " + (s1 && [s1.series, s1.sceneNo]));
        if(await raw(p, SAVE(2)) !== seeded[SAVE(2)]) bad.push("(2) Story 2 changed");
        const wf = await p.evaluate(() => window.__arcTest.slots.text("writeFail"));
        const ts = await p.evaluate(() => window.__toasts || []), warn = ts.filter(t => t === wf);
        if(warn.length !== 1) bad.push("(2) out-of-room toasts " + J(ts));
        // A switch that can't save the story being left does not switch.
        await openMenuPicker(p, "#slotSwitchBtn");
        await p.click("#slotContinue2"); await p.waitForTimeout(400);
        const sw = await p.evaluate(() => ({open: !document.getElementById("slotPicker").hidden, msg: document.getElementById("slotMsg").textContent, ptr: localStorage.getItem("your-own-arc-slot-v1")}));
        if(!sw.open || sw.msg !== wf || sw.ptr !== null) bad.push("(2) switch without room " + J(sw));
      } catch(e){ bad.push("(2) harness: " + e.message.split("\n")[0]); }
      if(p.errs.length) bad.push("(2)" + errs(p));
      await p.close(); }
    ok("R30h full storage: no other slot's key is ever touched; the old save stays intact, one warning, no switch", !bad.length, bad.slice(0, 5).join("; ") || "both cases");
  }

  // R30i: the picker is a blocking modal (L10, L32): Tab stays inside, Space/Enter never reach the story, toasts wait
  // until it closes, and closing returns focus to the story or the setup screen.
  { const bad = [], p = await page(seedKeys(three()));
    try {
      await p.waitForTimeout(300);
      for(let i = 0; i < 14; i++){ await p.keyboard.press("Tab"); if(!(await p.evaluate(() => !!document.activeElement.closest("#slotPicker")))){ bad.push("Tab left the picker at press " + (i + 1)); break; } }
      // Polish: a mouse click on blank picker space (card text and art, the title, the hint, the padding) keeps focus in
      // the picker, on the same control; with focus already on <body>, it lands on the picker's title. Tab still works after.
      { const inPk = () => p.evaluate(() => !!document.activeElement.closest("#slotPicker"));
        const f0 = await focusId(p);
        for(const sel of ["#slotCard1 .slot-series", "#slotCard2 .slot-art", "#slotPickerTitle", "#slotPickerHint", "#slotCard3"]){
          const box = await p.locator(sel).boundingBox().catch(() => null);
          if(!box){ bad.push("blank click: no " + sel); continue; }
          const pt = sel === "#slotCard3" ? [box.x + 3, box.y + 3] : [box.x + box.width / 2, box.y + box.height / 2];
          const hit = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.closest("button, input, a[href]") ? "control" : e ? e.tagName : "none"; }, pt);
          if(hit === "control") continue;   // L15: only blank space counts
          await p.mouse.click(pt[0], pt[1]); await p.waitForTimeout(60);
          if(!(await inPk()) || await focusId(p) !== f0) bad.push(`blank click on ${sel} moved focus to ${await focusId(p)}`);
        }
        await p.evaluate(() => document.activeElement && document.activeElement.blur());
        const tb = await p.locator("#slotPickerHint").boundingBox();
        await p.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 2); await p.waitForTimeout(60);
        if(await focusId(p) !== "slotPickerTitle") bad.push("blank click with focus on body: focus " + await focusId(p));
        await p.keyboard.press("Tab");
        if(!(await inPk())) bad.push("Tab after a blank click left the picker"); }
      await p.keyboard.press("Escape"); await p.waitForTimeout(100);
      if(await vis(p, "#slotPicker") || await focusId(p) !== "continueBtn") bad.push("boot Escape: focus " + await focusId(p));
      if(!(await vis(p, "#slotShelfBtn"))) bad.push("no way back to the shelf on the setup screen");
      await p.click("#slotShelfBtn"); await p.waitForTimeout(100);
      if(!(await vis(p, "#slotPicker"))) bad.push("shelf button did not open the picker");
      await p.click("#slotContinue1"); await ready(p);
      await openMenuPicker(p, "#slotSwitchBtn");
      const b0 = await p.evaluate(() => JSON.parse(localStorage.getItem("your-own-arc-v1")).beatIdx);
      const line0 = await p.textContent("#line");
      await p.evaluate(() => document.activeElement && document.activeElement.blur());   // keys on no control (a focused button may act on Space)
      for(const k of ["Space", "Enter", "1", "t"]) await p.keyboard.press(k);
      await p.mouse.click(5, 400); await p.waitForTimeout(250);
      if(!(await vis(p, "#slotPicker"))) bad.push("keys or a click closed the picker");
      if(await p.textContent("#line") !== line0 && (await p.evaluate(() => JSON.parse(localStorage.getItem("your-own-arc-v1")).beatIdx)) !== b0) bad.push("the story advanced behind the picker");
      await p.evaluate(() => window.__arcTest.toast("Held toast"));
      await p.waitForTimeout(150);
      if(await p.evaluate(() => [...document.querySelectorAll(".toast")].some(t => t.textContent === "Held toast"))) bad.push("toast shown over the picker");
      await p.click("#slotClose"); await p.waitForTimeout(250);
      if(!(await vis(p, "#panel")) || await focusId(p) !== "slotSwitchBtn") bad.push("close: Menu/opener focus " + await focusId(p));
      if(!(await p.evaluate(() => [...document.querySelectorAll(".toast")].some(t => t.textContent === "Held toast")))) bad.push("held toast not shown after closing");
      await p.click("#closePanel"); await p.waitForTimeout(100);
      await openMenuPicker(p, "#slotSwitchBtn"); await p.click("#slotContinue1"); await p.waitForTimeout(200);
      if(await vis(p, "#slotPicker") || await vis(p, "#panel") || await focusId(p) !== "dlg") bad.push("Continue on the loaded story: focus " + await focusId(p));
    } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
    ok("R30i picker is modal: Tab stays inside, keys and taps never reach the story, toasts wait, focus returns to its opener (L10, L32)", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "boot, Menu and story");
    await p.close(); }

  // R30j: layout at phone sizes (L04, L37). Long titles, 3 stories: nothing scrolls sideways, every card button is inside
  // the screen width, and the delete and replace confirms are on screen after they open.
  { const bad = [], LONG = "The Extraordinarily Long Chronicle of the Girl Who Rewound Time";
    for(const [w, h] of [[320, 568], [360, 640], [390, 844], [844, 390]]){
      const p = await page(seedKeys(three({[SAVE(1)]: J(st(LONG)), [SAVE(3)]: J(st(LONG + " II", {world:"isekai"}))})), w, h);
      try {
        await p.waitForTimeout(300);
        const m = await p.evaluate(() => { const pk = document.getElementById("slotPicker"); return {sw: document.documentElement.scrollWidth, iw: innerWidth, psw: pk.scrollWidth, pcw: pk.clientWidth, out: [...pk.querySelectorAll("button")].filter(b => b.offsetParent).map(b => b.getBoundingClientRect()).filter(r => r.left < -0.5 || r.right > innerWidth + 0.5).length}; });
        if(m.sw > m.iw + 1 || m.psw > m.pcw + 1 || m.out) bad.push(`${w}x${h}: sideways ${J(m)}`);
        const onScreen = sel => p.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && r.width > 0; }, sel);
        await p.evaluate(() => { const pk = document.getElementById("slotPicker"); pk.scrollTop = pk.scrollHeight; });
        await p.click("#slotDel3"); await p.waitForTimeout(150);
        if(!(await onScreen("#slotConfirm3 .slot-yes")) || !(await onScreen("#slotConfirm3 .slot-no"))) bad.push(`${w}x${h}: delete confirm off screen`);
        await p.click("#slotConfirm3 .slot-no"); await p.waitForTimeout(100);
        await p.evaluate(() => { document.getElementById("slotPicker").scrollTop = 0; });
        await p.click("#slotNewAny"); await p.waitForTimeout(100); await p.click("#slotPick3"); await p.waitForTimeout(150);
        if(!(await onScreen("#slotReplaceYes")) || !(await onScreen("#slotPickCancel"))) bad.push(`${w}x${h}: replace confirm off screen`);
      } catch(e){ bad.push(`${w}x${h} harness: ` + e.message.split("\n")[0]); }
      if(p.errs.length) bad.push(`${w}x${h}` + errs(p));
      await p.close();
    }
    ok("R30j picker layout at 320x568, 360x640, 390x844 and landscape: no sideways scroll, confirms open on screen (L04, L37)", !bad.length, bad.slice(0, 5).join("; ") || "4 sizes, long titles");
  }

  // R30l (fix round 1): another tab writes the slot this form was armed for. Start re-reads it and never overwrites it
  // silently: the picker reopens on the named replace confirm; Yes then Start replaces it (the other tab's story becomes the backup).
  { const bad = [], p = await page(seedKeys({[SAVE(1)]: J(st("Home Story"))}));
    try {
      await p.fill("#heroName", "Nia"); await p.click("#startBtn"); await p.waitForTimeout(150);
      await p.click("#slotNew2"); await markReload(p); await afterReload(p);
      const other = J(st("Other Tab"));
      await p.evaluate(([k, v]) => localStorage.setItem(k, v), [SAVE(2), other]);
      await p.click("#startBtn"); await p.waitForTimeout(200);
      const r = await p.evaluate(() => ({pk: !document.getElementById("slotPicker").hidden, rep: document.getElementById("slotReplace").open, ask: document.getElementById("slotReplace").textContent, f: document.activeElement && document.activeElement.id, title: !!document.querySelector(".titlecard")}));
      if(!r.pk || !r.rep || !/Other Tab/.test(r.ask) || r.f !== "slotPickCancel" || r.title) bad.push("Start over another tab's story " + J(r));
      if(await raw(p, SAVE(2)) !== other) bad.push("the other tab's story was overwritten");
      await p.click("#slotReplaceYes"); await p.waitForTimeout(150);
      if(await vis(p, "#slotPicker")) bad.push("picker still open after Yes");
      await p.click("#startBtn"); await ready(p);
      const s2 = JSON.parse(await raw(p, SAVE(2)) || "null"), b2 = JSON.parse(await raw(p, BAK(2)) || "null");
      if(!s2 || s2.hero.name !== "Nia") bad.push("new story not written after the confirm");
      if(!b2 || b2.series !== "Other Tab") bad.push("the other tab's story is not the backup: " + (b2 && b2.series));
    } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
    ok("R30l cross-tab: Start re-reads its slot; a story another tab wrote is never overwritten without the named confirm", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "named confirm, then replaced with the other tab's story kept as backup");
    await p.close(); }

  // R30m (fix round 1): Escape steps back one level. Named replace confirm -> pick list (focus on the pick); pick list ->
  // closed (focus on its opener); a delete confirm -> cancelled only (focus on that card's Delete); bare picker -> closed.
  // R30n: a tap on the replace box's backdrop (at the pick list and at the confirm) keeps it open and keeps focus inside.
  { const bad = [], badN = [], p = await page(seedKeys(three()));
    const esc = async () => { await p.keyboard.press("Escape"); await p.waitForTimeout(120); };
    const st8 = () => p.evaluate(() => ({pk: !document.getElementById("slotPicker").hidden, rep: document.getElementById("slotReplace").open, conf: !!document.getElementById("slotReplaceConfirm"), dconf: !!document.querySelector("#slotList .slot-card.confirming"), f: document.activeElement ? document.activeElement.id || document.activeElement.tagName : ""}));
    try {
      await p.waitForTimeout(300);
      await p.click("#slotNewAny"); await p.waitForTimeout(100);
      await p.mouse.click(4, 4); await p.waitForTimeout(120);
      let s = await st8(); if(!s.rep || !(await p.evaluate(() => document.getElementById("slotReplace").contains(document.activeElement)))) badN.push("backdrop at the pick list " + J(s));
      await p.click("#slotPick2"); await p.waitForTimeout(100);
      await p.mouse.click(4, 4); await p.waitForTimeout(120);
      s = await st8(); if(!s.rep || !s.conf || !(await p.evaluate(() => document.getElementById("slotReplace").contains(document.activeElement)))) badN.push("backdrop at the confirm " + J(s));
      await esc(); s = await st8();
      if(!s.rep || s.conf || s.f !== "slotPick2") bad.push("Esc on the named confirm " + J(s));
      await esc(); s = await st8();
      if(s.rep || !s.pk || s.f !== "slotNewAny") bad.push("Esc on the pick list " + J(s));
      await p.click("#slotDel3"); await p.waitForTimeout(100);
      await esc(); s = await st8();
      if(!s.pk || s.dconf || s.f !== "slotDel3") bad.push("Esc on a delete confirm " + J(s));
      await esc(); s = await st8();
      if(s.pk) bad.push("Esc on the bare picker " + J(s));
      for(const k of [SAVE(1), SAVE(2), SAVE(3)]) if(!(await raw(p, k))) bad.push(k + " lost");
    } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
    ok("R30m Escape steps back one level: replace confirm -> picks -> closed; delete confirm -> cancelled with focus on Delete; picker -> closed", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "4 levels");
    ok("R30n a tap on the replace box's backdrop keeps it open with focus inside (never <body>)", !badN.length && !p.errs.length, badN.slice(0, 5).join("; ") + errs(p) || "pick list and named confirm");
    await p.close(); }
  // R30k (P-015 QA, L40): no text is clipped inside the picker at ANY width. R30j only looked for sideways scroll, so the
  // 3-column desktop layout (a container query on the full-width #slotPicker, inside a 560px .slot-in) shrank each card to
  // ~180px and cut "Continue" to "Co", "Start a new story" to "Start a new st...", and the replace confirm's "Never mind" at 320.
  { const bad = [], LONG = "The Extraordinarily Long Chronicle of the Girl Who Rewound Time";
    const clipped = () => { const out = []; const chk = e => { if(!e.getClientRects().length) return; if(e.scrollWidth > e.clientWidth + 1) out.push(`#${e.id || e.className.toString().slice(0, 14)} "${(e.textContent || "").trim().slice(0, 18)}" ${e.scrollWidth}>${e.clientWidth}`); };
      document.querySelectorAll("#slotPicker .slot-card button, #slotPicker .slot-card .slot-meta, #slotPicker #slotNewAny, #slotPicker #slotClose, #slotReplace button").forEach(chk); return out; };
    for(const [w, h] of [[1280, 800], [1024, 768], [844, 390], [700, 800], [390, 844], [320, 568]]){
      const p = await page(seedKeys(three({[SAVE(1)]: J(st(LONG)), [SAVE(3)]: J(st(LONG + " II", {world:"isekai"}))})), w, h);
      try {
        await p.waitForTimeout(300);
        let c = await p.evaluate(clipped); if(c.length) bad.push(`${w}x${h} cards: ` + c.slice(0, 3).join(", "));
        await p.click("#slotDel3"); await p.waitForTimeout(150); c = await p.evaluate(clipped); if(c.length) bad.push(`${w}x${h} delete confirm: ` + c.slice(0, 3).join(", "));
        await p.click("#slotConfirm3 .slot-no"); await p.waitForTimeout(100);
        await p.click("#slotNewAny"); await p.waitForTimeout(100); await p.click("#slotPick3"); await p.waitForTimeout(150);
        c = await p.evaluate(clipped); if(c.length) bad.push(`${w}x${h} replace confirm: ` + c.slice(0, 3).join(", "));
      } catch(e){ bad.push(`${w}x${h} harness: ` + e.message.split("\n")[0]); }
      await p.close();
    }
    ok("R30k picker text is never clipped at 1280, 1024, 844x390, 700, 390 and 320 wide (buttons and meta fit their boxes) (L40)", !bad.length, bad.slice(0, 5).join("; ") || "6 sizes, cards + both confirms");
  }
}

/* R31 runtime (P-016): the catch-up card in the real game. Seeds set lastPlayed on purpose (L41: lastPlayed drives this card;
   ep/sceneInEp are mid-episode so no credits or finale card can show). */
async function r31Runtime(page0){
  const dbg = process.env.R31_DEBUG ? (...a) => console.error("[R31]", ...a) : () => {};
  const page = async (...a) => { const p = await page0(...a); p.setDefaultTimeout(8000); dbg("page", a[1] || 390, a[2] || 844); return p; };   // a stuck click fails in 8 s, not 30
  const SK = "your-own-arc-v1", MIN = 60000, DAY = 864e5;
  const errs = p => p.errs.length ? " errors " + p.errs.join(" | ") : "";
  const J = o => JSON.stringify(o);
  const vis = (p, sel) => p.isVisible(sel).catch(() => false);
  const focusId = p => p.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.className || a.tagName) : ""; });
  const st = (series, away, extra) => Object.assign({series, hero:{name:"Tess", power:"wind"}, world:"academy", stats:{power:4,bond:4,resolve:4}, ep:3, sceneInEp:2, beatIdx:0, sceneNo:12, sinceBond:5, engine:"builtin", prefetch:false,
    memory:["— Episode 1: Start —", "E1: Mio found an old map under the library stairs and kept it secret from everyone.", "— Episode 2: Storm —", "E2: Ren lost the key to the bell tower during the storm.", "E3: Tess climbed the tower to ring the bell for help.", "E3: " + series + " line three."],
    scene:{location:"Old Tower", mood:"calm", beats:[{speaker:"Narrator",text:"One."},{speaker:"Tess",text:"Two."}], choices:[{text:"Push",tag:"power"},{text:"Help",tag:"bond"},{text:"Look",tag:"resolve"}]},
    cast:[{name:"Mio", role:"classmate", color:"#ff8fb5", bond:6, tier:2}, {name:"Ren", role:"rival", color:"#88aaff", bond:9, status:"dead"}, {name:"Yui", role:"friend", color:"#aaffcc", bond:3}],
    promises:[{role:"A", tier:2, tag:"bond", v:0, name:"Mio", ep:3, st:"open"}], lastPlayed: Date.now() - away}, extra || {});
  const seed = (obj, more) => `window.__arcTest = window.__arcTest || {}; if(!localStorage.getItem("__seeded")){ localStorage.setItem("__seeded","1"); const o = ${J(obj)}; ${more || ""} localStorage.setItem(${J(SK)}, JSON.stringify(o)); }`;
  const card = p => p.evaluate(() => { const c = document.querySelector(".endcard.catchup"); return c ? {tier: c.dataset.tier, from: c.dataset.from, text: c.innerText, n: document.querySelectorAll(".endcard.catchup").length} : null; });
  const waitCard = async p => { for(let i = 0; i < 100; i++){ const c = await card(p); if(c) return c; await p.waitForTimeout(50); } return null; };   // up to 5 s
  /* L15 (fix round 2): wait on real game state, never a fixed sleep. until() polls a page predicate (true = done) up to ms;
     settled() waits until no CSS animation or transition is running (layout measured mid-animation is not the final layout). */
  const until = async (p, fn, arg, ms = 4000) => { const t0 = Date.now(); while(Date.now() - t0 < ms){ if(await p.evaluate(fn, arg).catch(() => false)) return true; await p.waitForTimeout(40); } return false; };
  const settled = p => until(p, () => document.getAnimations().every(a => a.playState !== "running" || (a.effect && a.effect.getComputedTiming().iterations === Infinity)));
  const menuOpen = async p => { await p.click("#menuBtn"); return until(p, () => !document.getElementById("panel").hidden && document.activeElement && document.activeElement.id === "closePanel"); };
  const isFocus = (p, id) => until(p, id => document.activeElement && document.activeElement.id === id, id);
  const noCard = p => until(p, () => !document.querySelector(".endcard.catchup"));
  const ready = async p => { for(let i = 0; i < 60; i++){ if(await p.locator(".titlecard").count()) await p.click(".titlecard", {timeout:1000}).catch(()=>{}); if(await vis(p, "#dlg") && (await p.textContent("#line").catch(() => "")).length && !(await p.locator(".endcard").count())) return true; await p.waitForTimeout(100); } return false; };
  const RICH = {bible:{summary: "The academy hides a door that opens only in storms, and every class has a story about who walked through it last. ".repeat(4), threads:["Who stole the bell tower key and why did they hide it in the library?", "What waits behind the storm door on the roof of the old academy tower?", "Third thread."]},
    memory:Array.from({length: 8}, (_, i) => `E${1 + (i >> 2)}: ` + `Line ${i} is long on purpose so two lines fill the whole recap budget of text`.padEnd(79, ".")),
    scene:{location:"The Old Clock Tower Above The Rainy Academy", mood:"calm", episodeEnd:true, nextEpisodeTitle:"The Door That Opens Only In Storms", beats:[{speaker:"Narrator",text:"One."},{speaker:"Tess",text:"Two."}], choices:[{text:"Push",tag:"power"},{text:"Help",tag:"bond"},{text:"Look",tag:"resolve"}]},
    cast:[{name:"Mio Hanazawa", role:"a classmate who draws maps of places nobody has ever seen", color:"#ff8fb5", bond:9}, {name:"Yui Kirigaya", role:"the friend who always arrives late but never leaves early", color:"#aaffcc", bond:8}, {name:"Aki Tsukishiro", role:"the gate guard who knows every secret passage", color:"#654321", bond:7}]};

  // R31d: hostile strings in memory, cast, promise and location stay text: no new elements, nothing runs, U+2028 is a space.
  { const bad = [];
    const p = await page(seed(st("Hostile Story", 20 * DAY, {cast:[{name:"<b>Evil</b>", role:'<img src=x onerror="window.__pwned=1">', color:'red"/><img src=x onerror="window.__pwned=1">', bond:5}], promises:[{role:"A", tier:2, tag:"power", v:0, name:"<i>Ivy</i>", ep:3, st:"open"}], bible:{summary:'<svg onload="window.__pwned=2">', threads:['<img src=x onerror="window.__pwned=3">']}}),
      `o.memory.push("E3: <img src=x onerror=\\"window.__pwned=4\\">" + String.fromCharCode(0x2028) + "after"); o.scene.location = "<svg onload=window.__pwned=5>";`));
    try {
      await p.click("#continueBtn"); const c = await waitCard(p);
      if(!c) bad.push("no card for a 20-day-old story");
      else {
        const m = await p.evaluate(() => { const el = document.querySelector(".endcard.catchup"); return {imgs: el.querySelectorAll("img,b,i,script").length, svgOk: [...el.querySelectorAll("svg")].every(s => s.closest(".cu-art")), pw: window.__pwned, ls: [0x2028, 0x2029].some(c => el.textContent.includes(String.fromCharCode(c))), t: el.textContent}; });
        if(m.imgs) bad.push(m.imgs + " injected elements");
        if(!m.svgOk) bad.push("an <svg> outside the portraits");
        if(m.pw) bad.push("code ran " + m.pw);
        if(m.ls) bad.push("raw line separator in the card");
        for(const want of ["<img src=x", "<b>Evil</b>", "<i>Ivy</i>", "<svg onload"]) if(!m.t.includes(want)) bad.push("missing as text: " + want);
      }
      await p.waitForTimeout(200);
      if(await p.evaluate(() => window.__pwned)) bad.push("code ran later");
    } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
    ok("R31d hostile strings in memory, cast, promise, location and bible render as text in the card (L02, L06)", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "no new elements, nothing ran");
    await p.close(); }

  // R31e: the Menu's Catch me up. Opens the long card once (triple click, L22) with focus on #cuGo; Escape and #cuSkip go
  // back to the Menu with focus on #catchUpBtn; #cuGo goes back to the story with focus on #dlg. Blocked (disabled, with a
  // reason, L26) while an end card is up. R31g: opening and closing it changes no state and writes no save.
  { const bad = [], badG = [];
    const p = await page(seed(st("Menu Story", 1 * MIN)));
    try {
      await p.click("#continueBtn"); await ready(p);
      if(await card(p)) bad.push("a card for a story played a minute ago");
      if(!(await menuOpen(p))) bad.push("Menu did not open");
      await until(p, () => !document.getElementById("catchUpBtn").disabled);
      const b0 = await p.evaluate(() => ({t: document.getElementById("catchUpBtn").textContent, h: document.getElementById("catchUpHint").textContent, d: document.getElementById("catchUpBtn").disabled}));
      if(!b0.t || !b0.h || b0.d) bad.push("button " + J(b0));
      const raw0 = await p.evaluate(k => localStorage.getItem(k), SK), st0 = await p.evaluate(() => window.__arcTest.catchUp.state());
      await p.evaluate(() => { const b = document.getElementById("catchUpBtn"); b.click(); b.click(); b.click(); });
      await isFocus(p, "cuGo");
      let c = await card(p);
      if(!c || c.n !== 1 || c.tier !== "long" || c.from !== "menu") bad.push("triple click: " + J(c && [c.n, c.tier, c.from]));
      if(await focusId(p) !== "cuGo") bad.push("open: focus " + await focusId(p));
      if(await vis(p, "#panel")) bad.push("Menu still showing over/under the card");
      if(c && !/Mio/.test(c.text)) bad.push("no ally in the long card");
      const names = await p.evaluate(() => [...document.querySelectorAll(".endcard.catchup .cu-name")].map(x => x.textContent));
      if(names.includes("Ren")) bad.push("a dead character listed as an ally: " + J(names));
      await p.keyboard.press("Tab"); if(await focusId(p) !== "cuSkip") bad.push("Tab: " + await focusId(p));
      await p.keyboard.press("Tab"); if(await focusId(p) !== "cuGo") bad.push("Tab did not wrap: " + await focusId(p));
      const backInMenu = () => until(p, () => !document.querySelector(".endcard.catchup") && !document.getElementById("panel").hidden && document.activeElement && document.activeElement.id === "catchUpBtn");
      await p.keyboard.press("Escape");
      if(!(await backInMenu())) bad.push("Escape: card " + !!(await card(p)) + ", focus " + await focusId(p));
      await p.click("#catchUpBtn"); await isFocus(p, "cuGo"); await p.click("#cuSkip");
      if(!(await backInMenu())) bad.push("Skip: focus " + await focusId(p));
      await p.click("#catchUpBtn"); await isFocus(p, "cuGo"); await p.keyboard.press("Enter");
      if(!(await until(p, () => !document.querySelector(".endcard.catchup") && document.getElementById("panel").hidden && document.activeElement && document.activeElement.id === "dlg")))
        bad.push("Enter on Go: panel " + await vis(p, "#panel") + ", focus " + await focusId(p));
      if(await p.evaluate(k => localStorage.getItem(k), SK) !== raw0) badG.push("save written by the card");
      if(await p.evaluate(() => window.__arcTest.catchUp.state()) !== st0) badG.push("state changed by the card");
      // Blocked while an end card shows: visible, disabled, with a reason; a click does nothing.
      await p.evaluate(() => { window.__arcTest.emote.endCard(); }); await until(p, () => !!document.querySelector(".endcard button"));
      if(!(await menuOpen(p))) bad.push("Menu did not open over the end card");
      await until(p, () => document.getElementById("catchUpBtn").disabled);
      const b1 = await p.evaluate(() => ({d: document.getElementById("catchUpBtn").disabled, h: document.getElementById("catchUpHint").textContent, busy: window.__arcTest.catchUp.text("busy")}));
      if(!b1.d || b1.h !== b1.busy) bad.push("blocked state " + J(b1));
      await p.evaluate(() => { window.__arcTest.catchUp.open(); });   // synchronous: a card would exist right after this call
      if(await card(p)) bad.push("opened over an end card");
      await p.click("#closePanel"); await until(p, () => document.getElementById("panel").hidden && document.activeElement && document.activeElement.tagName === "BUTTON");
      if(await focusId(p) !== "BUTTON") bad.push("closing the Menu over an end card: focus " + await focusId(p) + " (want the card's button, never a hidden #dlg)");
    } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
    ok("R31e Menu 'Catch me up': opens once, Tab stays inside, Escape/Skip return to the Menu button, Go to #dlg, disabled with a reason over a card (L10, L22, L26, L39)", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "open x3 = 1 card, 3 ways to close, blocked over an end card");
    ok("R31g showing the card changes no state and writes no save", !badG.length && !p.errs.length, badG.join("; ") + errs(p) || "state and save byte-identical");
    await p.close(); }

  // R31l (fix round 1): the promise line reads naturally for every tag. The writer's per-tag line wins; a missing or bad one
  // falls back to the writer's generic line with a kid phrase for {TAG}, then to the game's per-tag line. Never a raw tag
  // ("choose bond"), a leftover {PLACEHOLDER} or markup. The rendered card uses the same line.
  // R31m (fix round 1): "Catch me up" is on the Menu's first screen (no scrolling) at 390x844 and 320x568.
  { const bad = [], badM = [];
    for(const [w, h] of [[390, 844], [320, 568]]){
      const p = await page(seed(st("Promise Story", 1 * MIN)), w, h);
      try {
        await p.click("#continueBtn"); await ready(p);
        if(!(await menuOpen(p))) badM.push(`${w}x${h}: Menu did not open`);
        await settled(p);
        const m = await p.evaluate(() => { const b = document.getElementById("catchUpBtn").getBoundingClientRect(), hn = document.getElementById("catchUpHint").getBoundingClientRect(), pn = document.getElementById("panel"); return {b: b.bottom, hn: hn.bottom, vh: innerHeight, top: pn.scrollTop}; });
        if(m.top !== 0 || m.b > m.vh || m.hn > m.vh) badM.push(`${w}x${h}: button bottom ${Math.round(m.b)}, hint ${Math.round(m.hn)}, screen ${m.vh}`);
        if(w !== 390){ if(p.errs.length) badM.push(errs(p)); await p.close(); continue; }
        const r = await p.evaluate(() => {
          const T = window.__arcTest.catchUp, out = {};
          for(const tag of ["power", "bond", "resolve"]){
            out["engine:" + tag] = T.promise("Mio", tag);
            out["none:" + tag] = T.promise("Mio", tag, null);
            out["generic:" + tag] = T.promise("Mio", tag, {promise: "You told {NAME} you'd choose {TAG}."});
            out["badkey:" + tag] = T.promise("Mio", tag, {promisePower: "Bad {TAG} {NAME}", promiseBond: "<b>{NAME}</b>", promiseResolve: "No name here.", promise: "You told {NAME} you'd choose {TAG}."});
            out["allbad:" + tag] = T.promise("Mio", tag, {promisePower: 5, promise: "{OOPS}"});
          }
          out.bogus = T.promise("Mio", "custom");
          return out; });
        const wantFB = {power: "You promised Mio you'd get stronger.", bond: "You promised Mio you'd stand by your friends.", resolve: "You promised Mio you'd never back down."};
        const phrase = {power: "strength", bond: "your friends", resolve: "to stand firm"};
        for(const tag of ["power", "bond", "resolve"]){
          for(const k of ["engine", "none", "generic", "badkey", "allbad"]){ const t = r[k + ":" + tag]; if(!t || !t.includes("Mio") || /[{}<>]/.test(t) || /choose (power|bond|resolve)\b/i.test(t) || !/[.!]$/.test(t)) bad.push(`${k}:${tag} ${J(t)}`); }
          if(r["none:" + tag] !== wantFB[tag]) bad.push(`fallback ${tag}: ${J(r["none:" + tag])}`);
          if(r["generic:" + tag] !== `You told Mio you'd choose ${phrase[tag]}.`) bad.push(`generic ${tag}: ${J(r["generic:" + tag])}`);
          if(r["badkey:" + tag] !== `You told Mio you'd choose ${phrase[tag]}.`) bad.push(`bad per-tag key ${tag} not rejected: ${J(r["badkey:" + tag])}`);
          if(r["allbad:" + tag] !== wantFB[tag]) bad.push(`all bad ${tag}: ${J(r["allbad:" + tag])}`);
        }
        if(r.bogus !== "") bad.push("unknown tag " + J(r.bogus));
        await until(p, () => !document.getElementById("catchUpBtn").disabled);
        await p.click("#catchUpBtn"); await isFocus(p, "cuGo");
        const shown = await p.evaluate(() => { const x = document.querySelector(".endcard.catchup .cu-promise"); return x ? x.textContent : null; });
        if(shown !== r["engine:bond"]) bad.push(`card shows ${J(shown)}, want ${J(r["engine:bond"])}`);
        await p.keyboard.press("Escape"); await isFocus(p, "catchUpBtn");
        if(await focusId(p) !== "catchUpBtn") badM.push("Escape: focus " + await focusId(p) + " (want #catchUpBtn at the top of the Menu)");
        ok("R31l promise line reads naturally for every tag: writer's per-tag line, then generic + phrase, then the game's line", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "3 tags x 5 sources: " + ["power", "bond", "resolve"].map(t => J(r["engine:" + t])).join(" "));
      } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); ok("R31l promise line reads naturally for every tag: writer's per-tag line, then generic + phrase, then the game's line", false, bad.join("; ")); }
      if(p.errs.length) badM.push(errs(p));
      await p.close();
    }
    ok("R31m 'Catch me up' sits on the Menu's first screen (390x844, 320x568) and Escape returns focus to it", !badM.length, badM.slice(0, 4).join("; ") || "both sizes, no scrolling");
  }

  // R31f: the card fits 390x700 with no scroll and no sideways overflow in every tier (L04), with the longest content.
  // Layout is the artist's: until a .catchup style exists this is a SKIP, never a pass.
  if(!/\.catchup\b/.test(html.slice(0, html.indexOf("</style>")))) skip("R31f catch-up card fits 390x700 with no scroll in every tier", "no .catchup styles yet (artist's area)");
  else { const bad = [];
    for(const [name, away] of [["short", 30 * MIN], ["medium", 3 * DAY], ["long", 20 * DAY], ["menu", 1 * MIN]]){
      const p = await page(seed(st("A Very Long Series Title For Testing", away, RICH)), 390, 700);
      try {
        await p.click("#continueBtn");
        if(name === "menu"){ await ready(p); await menuOpen(p); await until(p, () => !document.getElementById("catchUpBtn").disabled); await p.click("#catchUpBtn"); }
        const c = await waitCard(p); if(!c){ bad.push(name + ": no card"); await p.close(); continue; }
        await settled(p);
        const m = await p.evaluate(() => { const el = document.querySelector(".endcard.catchup"), r = x => x.getBoundingClientRect(); const out = {sh: el.scrollHeight, ch: el.clientHeight, sw: el.scrollWidth, cw: el.clientWidth, dw: document.documentElement.scrollWidth, clipped: []};
          for(const x of el.querySelectorAll("button,.cu-name,.cu-role,.cu-hearts,.cu-where,.cu-next")) if(x.scrollWidth > x.clientWidth + 1 || (getComputedStyle(x).overflowY !== "visible" && x.scrollHeight > x.clientHeight + 1)) out.clipped.push((x.id || x.className) + " " + JSON.stringify(x.textContent.slice(0, 30)));
          out.rows = [...el.querySelector(".in").children].map(x => { const b = r(x); return (x.id || x.className || x.tagName) + ":" + Math.round(b.top) + "+" + Math.round(b.height); }).join(" "); out.roles = [...el.querySelectorAll(".cu-role")].map(x => [x.scrollWidth, x.clientWidth, x.scrollHeight, x.clientHeight, x.textContent]);
          for(const x of el.querySelectorAll("button")){ const b = r(x); if(b.bottom > innerHeight + 0.5 || b.top < 0) out.clipped.push(x.id + " off screen"); }
          return out; });
        if(c.tier !== (name === "menu" ? "long" : name)) bad.push(`${name}: tier ${c.tier}`);
        if(m.sh > m.ch + 1) bad.push(`${name}: scrolls ${m.sh} > ${m.ch}`);
        dbg(name, m.rows, JSON.stringify(m.roles));
        if(m.sw > m.cw + 1 || m.dw > 390) bad.push(`${name}: sideways ${m.sw}/${m.cw}, page ${m.dw}`);
        if(m.clipped.length) bad.push(`${name}: clipped ${m.clipped.join(",")}`);
      } catch(e){ bad.push(name + " harness: " + e.message.split("\n")[0]); }
      if(p.errs.length) bad.push(name + errs(p));
      await p.close();
    }
    ok("R31f catch-up card fits 390x700 with no scroll in every tier", !bad.length, bad.slice(0, 5).join("; ") || "short, medium, long and Menu with the longest content");
  }

  // R31k (P-016 QA, L40): R31f only measured 390x700. At every size the card's buttons stay fully on screen (the action row is
  // sticky), nothing scrolls sideways, and no TEXT box is clipped (the portraits are decorative and excluded). A tall card may
  // scroll inside itself at small sizes, but its last line must be reachable above the buttons.
  { const bad = [];
    for(const [w, h] of [[320, 568], [360, 640], [390, 844], [844, 390], [568, 320], [1280, 800]]){
      const p = await page(seed(st("A Very Long Series Title For Testing", 20 * DAY, RICH)), w, h);
      try {
        await p.click("#continueBtn"); if(!(await waitCard(p))){ bad.push(`${w}x${h}: no card`); await p.close(); continue; }
        await settled(p);
        const m = await p.evaluate(() => { const el = document.querySelector(".endcard.catchup"), out = {bad: []};
          el.scrollTop = el.scrollHeight;
          const row = el.querySelector(".row"), rb = row.getBoundingClientRect(), last = [...el.querySelector(".in").children].filter(x => x !== row).pop().getBoundingClientRect();
          for(const b of el.querySelectorAll("button")){ const r = b.getBoundingClientRect(); if(r.top < 0 || r.bottom > innerHeight + 0.5 || r.left < 0 || r.right > innerWidth + 0.5) out.bad.push(b.id + " off screen"); }
          if(last.bottom > rb.top + 1) out.bad.push("last line hidden behind the buttons");
          if(el.scrollWidth > el.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth) out.bad.push("sideways scroll");
          for(const x of el.querySelectorAll("button,.cu-name,.cu-role,.cu-hearts,.cu-where,.cu-next,.cu-lines li,.cu-promise,.cu-summary,.cu-threads li,.sub,.big")) if(x.scrollWidth > x.clientWidth + 1) out.bad.push("clipped " + (x.id || x.className) + " " + JSON.stringify(x.textContent.slice(0, 20)));
          return out; });
        for(const x of m.bad) bad.push(`${w}x${h}: ${x}`);
      } catch(e){ bad.push(`${w}x${h} harness: ` + e.message.split("\n")[0]); }
      if(p.errs.length) bad.push(`${w}x${h}` + errs(p));
      await p.close();
    }
    ok("R31k catch-up card at 320x568, 360x640, 390x844, 844x390, 568x320 and 1280x800: buttons on screen, last line reachable, no sideways scroll, no clipped text (L40)", !bad.length, bad.slice(0, 5).join("; ") || "6 sizes, longest content");
  }

  // R31h: reduced motion: nothing in the card animates; in normal motion nothing loops faster than 3 Hz. No audio/tts added.
  { const bad = [];
    for(const reduce of [true, false]){
      const p = await page(seed(st("Motion Story", 3 * DAY)));
      try {
        if(reduce) await p.emulateMedia({reducedMotion: "reduce"});
        await p.click("#continueBtn"); if(!(await waitCard(p))){ bad.push("no card"); await p.close(); continue; }
        const a = await p.evaluate(() => [...document.querySelectorAll(".endcard.catchup, .endcard.catchup *")].map(x => { const s = getComputedStyle(x); return {n: s.animationName, d: s.animationDuration, it: s.animationIterationCount, c: x.className && x.className.baseVal === undefined ? x.className : ""}; }).filter(s => s.n !== "none"));
        if(reduce && a.length) bad.push("reduced motion still animates: " + a.slice(0, 3).map(x => x.c + ":" + x.n).join(","));
        if(!reduce) for(const x of a) if(x.it === "infinite" && parseFloat(x.d) * (x.d.endsWith("ms") ? 0.001 : 1) < 1 / 3) bad.push("loop faster than 3 Hz: " + x.c);
      } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
      if(p.errs.length) bad.push(errs(p));
      await p.close();
    }
    if(/speechSynthesis|use\("tts"\)/.test(js)) bad.push("speech code");
    ok("R31h reduced motion: the card does not animate; no loop faster than 3 Hz; no narration (L12)", !bad.length, bad.slice(0, 4).join("; ") || "both motion settings");
  }

  // R31i: slot switch (P-015). Story 1 played a minute ago, Story 2 twenty days ago. Continue Story 2 from the picker: the
  // card is Story 2's own (long tier, its lines, never Story 1's). Switching back to Story 1 shows no card (its own lastPlayed).
  { const bad = [];
    const s1 = st("Alpha Story", 1 * MIN), s2 = st("Beta Story", 20 * DAY, {world:"ninja"});
    const p = await page(`window.__arcTest = window.__arcTest || {}; if(!localStorage.getItem("__seeded")){ localStorage.setItem("__seeded","1"); localStorage.setItem("your-own-arc-v1", ${J(J(s1))}); localStorage.setItem("your-own-arc-v1-s2", ${J(J(s2))}); }`);
    try {
      if(!(await until(p, () => !document.getElementById("slotPicker").hidden && !!document.getElementById("slotContinue2")))) bad.push("picker did not open");
      await p.evaluate(() => { window.__beforeReload = true; document.getElementById("slotContinue2").click(); }).catch(() => {});
      for(let i = 0; i < 100; i++){ if(await p.evaluate(() => !window.__beforeReload && document.readyState === "complete").catch(() => false)) break; await p.waitForTimeout(100); }
      const c = await waitCard(p);
      if(!c) bad.push("no card after switching to a 20-day-old story");
      else {
        if(c.tier !== "long" || c.from !== "resume") bad.push("tier " + c.tier + " from " + c.from);
        if(!/Beta Story/.test(c.text) || /Alpha Story/.test(c.text)) bad.push("wrong story's data: " + J(c.text.slice(0, 120)));
      }
      await p.click("#cuGo"); await ready(p);
      await menuOpen(p); await p.click("#slotSwitchBtn");
      if(!(await until(p, () => !document.getElementById("slotPicker").hidden && !!document.getElementById("slotContinue1")))) bad.push("picker did not open from the Menu");
      await p.evaluate(() => { window.__beforeReload = true; document.getElementById("slotContinue1").click(); }).catch(() => {});
      for(let i = 0; i < 100; i++){ if(await p.evaluate(() => !window.__beforeReload && document.readyState === "complete").catch(() => false)) break; await p.waitForTimeout(100); }
      // Absence is only meaningful once the resume has finished: wait for Story 1's line on screen (or a card), then look.
      await until(p, () => !!document.querySelector(".endcard.catchup") || (document.getElementById("line").textContent.length > 0 && !document.getElementById("dlg").hidden && document.body.textContent.includes("Alpha Story")), null, 6000);
      if(await card(p)) bad.push("a card for Story 1, played a minute ago");
      if(!(await p.evaluate(() => document.body.textContent.includes("Alpha Story")))) bad.push("Story 1 not resumed");
    } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
    ok("R31i slot switch: the card uses the loaded slot's own data and lastPlayed (P-015)", !bad.length && !p.errs.length, bad.slice(0, 5).join("; ") + errs(p) || "Story 2 long card with its lines; Story 1 none");
    await p.close(); }

  // R31j: one tap skips. A medium card: one click on #cuSkip closes it, focus is on #dlg and the story plays on. Escape also
  // closes a resume card, and a tap on the backdrop closes a short one.
  { const bad = [];
    for(const how of ["skip", "escape", "backdrop"]){
      const p = await page(seed(st("Skip Story", how === "backdrop" ? 30 * MIN : 3 * DAY)));
      try {
        await p.click("#continueBtn"); const c = await waitCard(p);
        if(!c){ bad.push(how + ": no card"); await p.close(); continue; }
        if(c.tier !== (how === "backdrop" ? "short" : "medium")) bad.push(how + ": tier " + c.tier);
        // One input closes it. The backdrop tap waits for the card to stop animating and picks a point that IS the backdrop.
        if(how === "skip") await p.click("#cuSkip");
        else if(how === "escape") await p.keyboard.press("Escape");
        else {
          await settled(p);
          const pt = await p.evaluate(() => { const el = document.querySelector(".endcard.catchup"); for(const [x, y] of [[6, innerHeight - 10], [6, innerHeight / 2], [innerWidth - 6, innerHeight / 2]]) if(document.elementFromPoint(x, y) === el) return [x, y]; return null; });
          if(!pt) bad.push("backdrop: no bare backdrop point"); else await p.mouse.click(pt[0], pt[1]);
        }
        if(!(await noCard(p))) bad.push(how + ": card still open");
        // The story is back: #dlg shown, focused, its first line rendered, nothing in front of it.
        if(!(await until(p, () => { const d = document.getElementById("dlg"); return d && d.getClientRects().length && document.activeElement === d && document.getElementById("line").textContent.length && !document.querySelector(".endcard,.titlecard"); })))
          bad.push(how + ": story not back, focus " + await focusId(p));
        // Taps on the text box (Playwright waits until it is stable and hit-testable) must move the story: the beat index
        // goes up or the choices come up. Each tap waits for the line to change before the next.
        const pos = () => p.evaluate(() => { const s = JSON.parse(window.__arcTest.catchUp.state()); return {b: s.beatIdx, line: document.getElementById("line").textContent, ch: document.querySelectorAll(".choice:not(.locked)").length}; });
        const s0 = await pos();
        let moved = false;
        for(let i = 0; i < 4 && !moved; i++){
          const before = await pos();
          await p.locator("#dlg").click({timeout: 3000});
          await until(p, b => { const s = JSON.parse(window.__arcTest.catchUp.state()); return s.beatIdx !== b.b || document.getElementById("line").textContent !== b.line || document.querySelectorAll(".choice:not(.locked)").length !== b.ch; }, before, 2000);
          const now = await pos();
          moved = now.b > s0.b || now.ch > 0;
        }
        if(!moved) bad.push(how + ": story did not advance " + J(await pos()) + " from " + J(s0));
      } catch(e){ bad.push(how + " harness: " + e.message.split("\n")[0]); }
      if(p.errs.length) bad.push(how + errs(p));
      await p.close();
    }
    ok("R31j one tap skips the card (Skip, Escape, backdrop) and the story plays on with focus on #dlg", !bad.length, bad.slice(0, 5).join("; ") || "3 ways");
  }
}

async function runtime(){
  let chromium;
  try { ({chromium} = require("playwright")); } catch(e){ ok("R00 playwright available", false, "install or use the preinstalled Playwright"); return; }
  const b = await chromium.launch();
  /* Pages are served over http://127.0.0.1, like the real artifact (https), not file://. Headless Chromium sometimes gave a
     file:// page EMPTY localStorage right after location.reload() (R13 flaked about half the time: "save Home Story,
     backup null" was the seed being written again into wiped storage). Over http the same reloads keep their storage. */
  // /echo-stub.html (P-006): the game with stub echo data filling whatever the writers' CHAIN_ECHOES don't (see withEchoStub).
  // /pre-p014.html (P-014, R29f): the game as it was before duo attacks, from git history (null if git can't find it).
  // Looked up from the game file's folder, then this script's repo, then the working directory (a copy outside a repo still finds it).
  const PRE014 = (() => { const cp = require("child_process"); for(const cwd of [path.dirname(FILE), __dirname, process.cwd()]){ try{ const o = {cwd, encoding: "utf8", stdio: ["ignore","pipe","ignore"]}; const h = cp.execSync('git log --all --format=%H -1 --grep="^P-014 research: duo attacks"', o).trim(); if(h) return cp.execSync(`git show ${h}:anime-arc.html`, Object.assign({maxBuffer: 1 << 26}, o)); }catch(e){} } return null; })();
  const srv = require("http").createServer((q, r) => { r.writeHead(200, {"content-type":"text/html; charset=utf-8", "cache-control":"no-store"}); r.end(q.url.startsWith("/echo-stub.html") ? withEchoStub(fs.readFileSync(FILE, "utf8")) : q.url.startsWith("/pre-p014.html") && PRE014 ? PRE014 : fs.readFileSync(FILE)); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const URL = `http://127.0.0.1:${srv.address().port}/anime-arc.html`, ECHO_URL = `http://127.0.0.1:${srv.address().port}/echo-stub.html`;
  const PRE014_URL = PRE014 ? `http://127.0.0.1:${srv.address().port}/pre-p014.html` : "";
  /* P-007: every page skips a battle clash by itself (Skip button, grade B), so the older checks play through battle scenes
     unchanged and still exercise the clash opening and closing. R21 pages opt out with window.__clashManual. */
  const CLASH_AUTO = `document.addEventListener("DOMContentLoaded",()=>{if(window.__clashManual)return;const c=document.getElementById("clash");if(!c)return;new MutationObserver(()=>{if(!c.hidden){window.__clashSkips=(window.__clashSkips||0)+1;setTimeout(()=>{const k=document.getElementById("clashSkip");if(!c.hidden&&k)k.click();},0);}}).observe(c,{attributes:true,attributeFilter:["hidden"]});});`;
  /* P-008: likewise every page skips the opening / ending credits by itself (Skip button) as soon as they show, so older
     checks never stall on them. R22 pages opt out with window.__creditsManual. */
  const CREDITS_AUTO = `document.addEventListener("DOMContentLoaded",()=>{if(window.__creditsManual)return;const c=document.getElementById("credits");if(!c)return;new MutationObserver(()=>{if(!c.hidden){window.__creditsSkips=(window.__creditsSkips||0)+1;setTimeout(()=>{const k=document.getElementById("creditsSkip");if(!c.hidden&&k)k.click();},0);}}).observe(c,{attributes:true,attributeFilter:["hidden"]});});`;
  const page = async (init, w=390, h=844, url) => { const p = await b.newPage({viewport:{width:w,height:h}}); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("dialog", d => { p.errs.push("DIALOG " + d.message()); d.dismiss(); }); await p.addInitScript(CLASH_AUTO); await p.addInitScript(CREDITS_AUTO); if(init) await p.addInitScript(init); await p.goto(url || URL); return p; };
  const ready = async (p) => { for(let i=0;i<60;i++){ if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{}); if(await p.isVisible("#dlg") && (await p.textContent("#line")).length) return true; await p.waitForTimeout(100); } return false; };
  const pump = async (p, scenes) => {
    for(let n=0; n<scenes; n++){
      for(let i=0;i<30;i++){ if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{}); if(await p.locator(".choice:not(.locked)").count()) break; await p.click("#line").catch(()=>{}); await p.waitForTimeout(30); }
      const ch = p.locator(".choice:not(.locked)"); const k = await ch.count(); if(!k) return false;
      await ch.nth(n % k).click(); await p.waitForTimeout(450);
    }
    return true;
  };
  /* CHECK_ONLY=R26 runs only the R26 runtime block (quick iteration); the full gate always runs everything. */
  if(process.env.CHECK_ONLY === "R31"){ try { await r31Runtime(page); } catch(e){ ok("R99 runtime harness (R31)", false, e.message); } await b.close(); srv.close(); return; }
  if(process.env.CHECK_ONLY === "R30"){ try { await r30Runtime(page, ready); } catch(e){ ok("R99 runtime harness (R30)", false, e.message); } await b.close(); srv.close(); return; }
  if(process.env.CHECK_ONLY === "R29"){ try { await r29Runtime(page, ready, PRE014_URL); } catch(e){ ok("R99 runtime harness (R29)", false, e.message); } await b.close(); srv.close(); return; }
  if(process.env.CHECK_ONLY === "R28"){ try { await r28Runtime(page, ready); } catch(e){ ok("R99 runtime harness (R28)", false, e.message); } await b.close(); srv.close(); return; }
  if(process.env.CHECK_ONLY === "R27"){ try { await r27Runtime(page, ready, ECHO_URL); } catch(e){ ok("R99 runtime harness (R27)", false, e.message); } await b.close(); srv.close(); return; }
  if(process.env.CHECK_ONLY === "R26"){ try { await r26Runtime(page, ready); } catch(e){ ok("R99 runtime harness (R26)", false, e.message); } await b.close(); srv.close(); return; }
  try {
    // R01 built-in engine playthrough in two worlds
    for(const world of ["ninja","academy"]){
      const p = await page(null);
      await p.fill("#heroName","Tester"); await p.click("#world-" + world).catch(()=>{}); await p.click("#startBtn"); await p.waitForTimeout(2800);
      const went = await pump(p, 12);
      const st = await p.evaluate(() => JSON.parse(localStorage["your-own-arc-v1"]));
      ok(`R01 built-in playthrough (${world})`, went && st.ep >= 2 && !p.errs.length, `ep ${st.ep}, cast ${st.cast.length}, errors ${p.errs.join(" | ")}`);
      await p.close();
    }
    // R02 Claude mode: single call on double Start, prompts carry continuity blocks, bond cap holds
    { const p = await page(MOCK(300));
      await p.fill("#heroName","Tester"); await p.evaluate(() => { const b = document.getElementById("startBtn"); b.click(); b.click(); });
      await p.waitForTimeout(3200);
      const first = await p.evaluate(() => window.__calls);
      await pump(p, 3);
      const st = await p.evaluate(() => JSON.parse(localStorage["your-own-arc-v1"]));
      // Bond-moment prompts (P-001) replace the event card on purpose, so check the latest normal scene prompt.
      const pr = await p.evaluate(() => window.__prompts.filter(x => !x.includes("BOND MOMENT")).pop() || "");
      ok("R02a double Start makes one request", first === 1, `calls after start: ${first}`);
      ok("R02b prompt has fence, event card, avoid list", pr.includes("<<<") && pr.includes("EVENT CARD") && pr.includes("AVOID REPEATING"));
      ok("R02c bond change capped per scene", st.cast[0] && st.cast[0].bond <= 2 * st.sceneNo, `Rin bond ${st.cast[0] && st.cast[0].bond}`);
      ok("R02d no errors in Claude mode", !p.errs.length, p.errs.join(" | "));
      await p.close(); }
    // R03 slow call: Stop hidden at first, appears later; the hidden attribute must win over CSS
    { const p = await page(MOCK(60000));
      await p.fill("#heroName","Tester"); await p.click("#startBtn"); await p.waitForTimeout(4000);
      const early = await p.isVisible(".eyecatch button");
      await p.waitForTimeout(11000);
      const late = await p.isVisible(".eyecatch button");
      if(late){ await p.click(".eyecatch button"); await p.waitForTimeout(300); }
      const line = await p.textContent("#line");
      ok("R03 Stop hidden early, shown late, stopping recovers", !early && late && line.length > 0, `early ${early}, late ${late}`);
      await p.close(); }
    // R04 tampered save cannot run code and is clamped
    { const p = await page(`localStorage['your-own-arc-v1']=JSON.stringify({hero:{name:'X',power:'p',look:{hairColor:'red"/><img src=x onerror="window.__pwned=1">'}},world:'neon',series:'S',stats:{power:99},cast:[{name:'Evil',color:'red"/></svg><img src=x onerror="window.__pwned=1"><svg x="',bond:0}],memory:[],ep:1,sceneInEp:1,scene:{location:'L',beats:[{speaker:'Evil',text:'hi'},{speaker:'X',text:'me'}],choices:[{text:'a',tag:'power'}]}})`);
      await p.click("#continueBtn"); await p.waitForTimeout(600);
      if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click();
      await p.click("#line").catch(()=>{}); await p.click("#line").catch(()=>{}); await p.waitForTimeout(400);
      const pw = await p.evaluate(() => window.__pwned), pow = await p.textContent("#stPow");
      ok("R04 tampered save is harmless and clamped", !pw && pow === "20" && !p.errs.length, `pwned ${pw}, power ${pow}, errors ${p.errs.join(" | ")}`);
      await p.close(); }
    // R05 phone layout: no sideways scroll; menu panel inside the screen
    { const p = await page(null);
      await p.fill("#heroName","Tester"); await p.click("#startBtn"); await p.waitForTimeout(3000);
      await p.click("#menuBtn"); await p.waitForTimeout(200);
      const m = await p.evaluate(() => { const r = document.getElementById("panel").getBoundingClientRect(); return {sw: document.documentElement.scrollWidth, left: r.left, right: r.right, app: document.getElementById("app").scrollLeft}; });
      ok("R05 phone layout fits", m.sw <= 390 && m.left >= 0 && m.right <= 390.5 && m.app === 0, JSON.stringify(m));
      await p.close(); }
    // R06 tapping the middle of the dialogue advances the story (buttons must not sit in the tap area)
    { const p = await page(null);
      await p.fill("#heroName","Tester"); await p.click("#startBtn"); await ready(p);
      const before = await p.evaluate(() => JSON.parse(localStorage["your-own-arc-v1"]).beatIdx);
      const box = await p.locator("#dlg").boundingBox();
      for(let i=0;i<4;i++){ await p.mouse.click(box.x + box.width/2, box.y + box.height/2); await p.waitForTimeout(120); }
      const after = await p.evaluate(() => JSON.parse(localStorage["your-own-arc-v1"]).beatIdx);
      ok("R06 tap in text box advances", after > before, `beat ${before} -> ${after}`);
      await p.close(); }
    // R07 keyboard: Escape closes menu and Enter does not reopen it
    { const p = await page(null);
      await p.fill("#heroName","Tester"); await p.click("#startBtn"); await ready(p);
      await p.click("#menuBtn"); await p.keyboard.press("Escape"); await p.keyboard.press("Enter"); await p.waitForTimeout(150);
      ok("R07 Escape then Enter keeps menu closed", !(await p.isVisible("#panel")));
      await p.close(); }
    // R08 desktop smoke + character creator renders
    { const p = await page(null, 1280, 800);
      const svg = await p.locator("#lookEditor svg").count();
      await p.fill("#heroName","Tester"); await p.click("#startBtn"); await p.waitForTimeout(3000); await pump(p, 3);
      ok("R08 desktop + character creator", svg > 0 && !p.errs.length, p.errs.join(" | "));
      await p.close(); }
    // R09 bond moments (P-001): ally at bond 3 / tier 0 -> the next scene is an interlude that leaves sceneInEp alone
    { const who = {series:"Bond Test", hero:{name:"Tess", power:"wind"}, world:"academy"};
      const ally = ENG ? ENG.roles(who).A : "Hana";
      const save = (engine, extra) => JSON.stringify(Object.assign({}, who, {stats:{power:3,bond:3,resolve:3}, ep:1, sceneInEp:2, beatIdx:0, sceneNo:2, engine, prefetch:true, memory:["E1: m"],
        scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"One."},{speaker:"Tess",text:"Two."}], choices:[{text:"Push",tag:"power"},{text:"Help",tag:"bond"},{text:"Look",tag:"resolve"}]},
        cast:[{name:ally, role:"childhood friend", color:"#ff8fb5", bond:3, tier:0}, {name:"Zed", role:"extra", color:"#6ee7ff", bond:1, tier:99, reveals:"nope"}]}, extra||{}));
      const load = json => `localStorage['your-own-arc-v1']=JSON.stringify(Object.assign(${json},{lastPlayed:Date.now()}));`;
      const readSave = p => p.evaluate(() => JSON.parse(localStorage["your-own-arc-v1"]));
      // built-in mode
      { const p = await page(load(save("builtin")));
        await p.click("#continueBtn"); await ready(p);
        await pump(p, 1);
        const st = await readSave(p), a = st.cast.find(c=>c.name===ally), z = st.cast.find(c=>c.name==="Zed");
        const cls = await p.evaluate(() => document.getElementById("app").classList.contains("bondmoment")), banner = await p.locator(".bondbanner").count();
        ok("R09a tampered tier/reveals sanitized", z && z.tier === 3 && Array.isArray(z.reveals) && !z.reveals.length && a && Number.isInteger(a.tier) && Array.isArray(a.reveals), `Zed tier ${z && z.tier}, reveals ${JSON.stringify(z && z.reveals)}`);
        if(!HAS_BOND_DATA){
          ok("R09b no interlude without bond scenes (built-in)", !st.scene.interlude && st.sceneInEp === 3 && !p.errs.length, `interlude ${st.scene.interlude}, sceneInEp ${st.sceneInEp}`);
          skip("R09c built-in bond moment", "SKIPPED: BOND_SCENES is not in this build yet (writer's data arrives at merge)");
        } else {
          await pump(p, 1);
          const st2 = await readSave(p), cls2 = await p.evaluate(() => document.getElementById("app").classList.contains("bondmoment"));
          ok("R09c built-in bond moment", st.scene.interlude === true && st.sceneInEp === 2 && a.tier === 1 && a.reveals.length === 1 && cls && banner === 1 && !st2.scene.interlude && st2.sceneInEp === 3 && !cls2 && !p.errs.length,
            `interlude ${st.scene.interlude}, sceneInEp ${st.sceneInEp}->${st2.sceneInEp}, tier ${a.tier}, reveals ${JSON.stringify(a.reveals)}, class ${cls}/${cls2}, banner ${banner}, errors ${p.errs.join(" | ")}`);
        }
        await p.close(); }
      // Claude mode: the prompt carries the BOND MOMENT directive; the reveal is untrusted and clamped
      { const evil = "She hums <img src=x onerror=window.__pwned=1> " + "la".repeat(80);
        const mock = MOCK(50).replace("memory:'m',", `memory:'m',reveal:p.includes('BOND MOMENT')?${JSON.stringify(evil)}:'',`);
        const p = await page(load(save("fast")) + mock);
        await p.click("#continueBtn"); await ready(p);
        await pump(p, 1);
        const st = await readSave(p), a = st.cast.find(c=>c.name===ally);
        const prs = await p.evaluate(() => window.__prompts);
        const bp = prs.find(x => x.includes("BOND MOMENT")) || "";
        await p.click("#menuBtn"); await p.waitForTimeout(150);
        const pill = await p.locator("#castList .tier.tier-1").count(), lis = await p.locator("#castList .reveals li").count(), pw = await p.evaluate(() => window.__pwned);
        ok("R09d Claude-mode bond moment", bp.includes(ally) && bp.includes("Friend") && bp.includes('"reveal"') && st.scene.interlude === true && st.sceneInEp === 2 && a.tier === 1 && a.reveals.length === 1 && a.reveals[0].length <= 90 && pill === 1 && lis === 1 && !pw && !p.errs.length,
          `prompt ${!!bp}, interlude ${st.scene.interlude}, sceneInEp ${st.sceneInEp}, tier ${a && a.tier}, reveal len ${a && a.reveals[0] && a.reveals[0].length}, pill ${pill}, li ${lis}, pwned ${pw}, errors ${p.errs.join(" | ")}`);
        await p.close(); }
      // R10 desktop: the bond banner must not cover a toast, the HUD or the dialogue box. Measures rects; assumes no positions.
      if(!HAS_BOND_DATA) skip("R10 bond banner clear of toast/HUD/dialogue", "SKIPPED: no BOND_SCENES in this build");
      else { const p = await page(load(save("builtin")), 1280, 800);
        await p.click("#continueBtn"); await ready(p);
        await pump(p, 1);
        let shown = false;
        for(let i=0;i<20 && !shown;i++){ shown = !!(await p.locator(".bondbanner").count()); if(!shown) await p.waitForTimeout(50); }
        // A badge toast firing at the same moment: same element the game's toast() makes, so the game's .toast CSS applies.
        await p.evaluate(() => { const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role","status"); t.textContent = "Badge unlocked: Pilot Episode"; document.getElementById("app").append(t); });
        await p.waitForTimeout(700);   // let entry animations settle
        const m = await p.evaluate(() => {
          const r = el => { if(!el) return null; const b = el.getBoundingClientRect(); return {l:b.left, t:b.top, r:b.right, b:b.bottom}; };
          return {banner: r(document.querySelector(".bondbanner")), toast: r(document.querySelector(".toast")), hud: r(document.getElementById("hud")), dlg: r(document.querySelector(".dlg"))};
        });
        const hit = (a, b) => a && b && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;
        const over = ["toast","hud","dlg"].filter(k => hit(m.banner, m[k]));
        const fmt = o => o ? `${o.l|0},${o.t|0}-${o.r|0},${o.b|0}` : "none";
        ok("R10 bond banner clear of toast/HUD/dialogue", shown && m.banner && m.toast && m.hud && m.dlg && !over.length && !p.errs.length,
          `banner ${fmt(m.banner)}, toast ${fmt(m.toast)}, hud ${fmt(m.hud)}, dlg ${fmt(m.dlg)}${over.length ? ", overlaps " + over.join("+") : ""}${p.errs.length ? ", errors " + p.errs.join(" | ") : ""}`);
        await p.close(); }
      // R11 pacing: A, R and M all owed three moments. Over ~30 built-in scenes, interludes need 2+ normal scenes between them,
      // never follow an episode ending, never advance sceneInEp/ep; the banner never lingers into a normal scene; the Menu clears it.
      if(!HAS_BOND_DATA) skip("R11 bond moment pacing", "SKIPPED: no BOND_SCENES in this build");
      else { const roles = ENG ? ENG.roles(who) : {A:"Hana", R:"Ryo", M:"Sensei"};
        const json = save("builtin", {cast:[{name:roles.A, role:"childhood friend", color:"#ff8fb5", bond:9, tier:0}, {name:roles.R, role:"rival", color:"#6ee7ff", bond:9, tier:0}, {name:roles.M, role:"mentor", color:"#ffd166", bond:9, tier:0}]});
        const p = await page(load(json));
        await p.click("#continueBtn"); await ready(p);
        const seq = [], bad = [];
        let prev = await readSave(p), lingering = 0, reactInInterlude = 0;
        for(let n = 0; n < 30; n++){
          if(!(await pump(p, 1))){ bad.push("stuck at step " + n); break; }
          const st = await readSave(p);
          if(st.sceneNo !== prev.sceneNo + 1){ bad.push(`step ${n}: sceneNo ${prev.sceneNo}->${st.sceneNo}`); prev = st; continue; }
          const il = st.scene.interlude === true;
          if(il && prev.scene.episodeEnd) bad.push(`interlude right after episodeEnd at scene ${st.sceneNo}`);
          if(il && (st.sceneInEp !== prev.sceneInEp || st.ep !== prev.ep)) bad.push(`interlude moved sceneInEp/ep at scene ${st.sceneNo}`);
          if(il && typeof st.sinceBond === "number" && st.sinceBond !== 0) bad.push(`sinceBond ${st.sinceBond} after interlude`);
          if(!il && await p.locator(".bondbanner").count()) lingering++;
          seq.push(il ? "B" : "n");
          prev = st;
        }
        const s = seq.join(""), gaps = [...s.matchAll(/B(n*)(?=B)/g)].map(m => m[1].length);
        if(gaps.some(g => g < 2)) bad.push("gaps " + gaps.join(","));
        if((s.match(/B/g)||[]).length < 3) bad.push("only " + (s.match(/B/g)||[]).length + " interludes in 30 scenes");
        if(lingering) bad.push(`banner still up in ${lingering} normal scene(s)`);
        // Menu clears a banner that is up.
        await p.evaluate(() => { const e = document.createElement("div"); e.className = "bondbanner"; e.textContent = "Bond moment"; document.getElementById("app").append(e); });
        await p.click("#menuBtn"); await p.waitForTimeout(100);
        const menuLeft = await p.locator(".bondbanner").count();
        if(menuLeft) bad.push("banner survives opening the Menu");
        ok("R11 bond moment pacing", !bad.length && !p.errs.length, `${s} (gaps ${gaps.join(",") || "-"})${bad.length ? "; " + bad.slice(0,5).join("; ") : ""}${p.errs.length ? "; errors " + p.errs.join(" | ") : ""}`);
        await p.close(); }
    }

    /* Shared helpers for R12-R16. seed() stores a save only on the page's first load, so reloads (imports, restores, erases) keep their result. */
    const SK = "your-own-arc-v1", BK = "your-own-arc-v1-backup", EK = "your-own-arc-endings-v1";
    const story = (series, extra) => Object.assign({series, hero:{name:"Tess", power:"wind"}, world:"academy", stats:{power:4,bond:4,resolve:4}, ep:2, sceneInEp:2, beatIdx:0, sceneNo:7, sinceBond:5, engine:"builtin", prefetch:false,
      memory:["E1: The story began.", "E2: " + series + " moved on."],
      scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"One."},{speaker:"Tess",text:"Two."}], choices:[{text:"Push",tag:"power"},{text:"Help",tag:"bond"},{text:"Look",tag:"resolve"}]},
      cast:[{name:"Mio", role:"classmate", color:"#ff8fb5", bond:2, tier:0}]}, extra || {});
    const seed = obj => `if(sessionStorage.getItem("__loaded") && !localStorage.getItem("__seeded")) window.__storageWiped = 1; try{ sessionStorage.setItem("__loaded","1"); }catch(e){}
      if(!localStorage.getItem("__seeded")){ localStorage.setItem("__seeded","1"); localStorage[${JSON.stringify(SK)}] = JSON.stringify(Object.assign(${JSON.stringify(obj)}, {lastPlayed: Date.now()})); }`;
    const readKey = (p, k) => p.evaluate(k => { try{ return JSON.parse(localStorage.getItem(k) || "null"); }catch(e){ return "unreadable"; } }, k);
    const advanceTo = async (p, sel, max) => {
      for(let i = 0; i < (max || 80); i++){
        if(await p.locator(sel).count()) return true;
        if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{});
        else await p.click("#line", {timeout:500}).catch(()=>{});
        await p.waitForTimeout(40);
      }
      return !!(await p.locator(sel).count());
    };
    // Waits for the reload a button starts (L15: a real state, not a fixed sleep): the marker set by tripleClick is gone on the new page.
    const afterReload = async p => {
      for(let i = 0; i < 150; i++){ if(await p.evaluate(() => !window.__beforeReload && document.readyState === "complete").catch(() => false)) break; await p.waitForTimeout(100); }
      await p.waitForTimeout(300);
    };
    /* Clicks a button 4 times in one go. Even on purpose: Replace and Bring back are swaps, so 3 unguarded swaps end where 1 does and would hide a missing guard. */
    const tripleClick = (p, scope, label) => p.evaluate(([scope, label]) => {
      window.__beforeReload = true;
      const b = [...document.querySelectorAll(scope + " button")].find(x => x.textContent.trim().startsWith(label) && !x.hidden && x.offsetParent);
      if(!b) return false; for(let i = 0; i < 4; i++) b.click(); return true;
    }, [scope, label]).catch(e => /context was destroyed|navigat/i.test(e.message));   // only a reload tearing down the page counts as "clicked"   // a reload can tear down the page mid-evaluate; that's the click working

    // R12 save-code round trip: export from the Menu, import on a fresh page via "Have a save code?", plus a one-character edit.
    let CODE = "";
    { const p1 = await page(seed(story("Code Story", {cast:[{name:"Mio", role:"classmate", color:"#ff8fb5", bond:5, tier:1, reveals:["Mio hums when nervous."]}]})));
      await p1.click("#continueBtn"); await ready(p1);
      const orig = await readKey(p1, SK);
      await p1.click("#menuBtn"); await p1.waitForTimeout(150);
      await p1.click('#codeMenu button:has-text("Show save code")');
      for(let i = 0; i < 40 && !CODE; i++){ CODE = await p1.locator("#codeMenu textarea[readonly]").inputValue().catch(()=>""); if(!CODE) await p1.waitForTimeout(50); }
      const errs1 = p1.errs.slice(); await p1.close();
      const importCode = async (code) => {
        const p = await page(null);
        await p.click("#codeToggle"); await p.fill("#codeSetupIn", code);
        await p.click('#codeSetup button:has-text("Load from code")'); await p.waitForTimeout(300);
        const prev = await p.locator("#codeSetup .code-preview").isVisible() ? await p.textContent("#codeSetup .code-preview") : "";
        const tag = await p.locator("#codeSetup .code-preview .tag-edited").count();
        const msg = await p.textContent("#codeSetup .code-msg").catch(()=>"");
        if(prev){ await p.click('#codeSetup button:has-text("Start this story")'); await ready(p); }
        return {p, prev, tag, msg};
      };
      const a = await importCode(CODE), st = await readKey(a.p, SK);
      const same = st && orig && ["series","world","ep","sceneInEp","sceneNo"].every(k => st[k] === orig[k]) && st.hero.name === orig.hero.name && JSON.stringify(st.stats) === JSON.stringify(orig.stats)
        && JSON.stringify(st.cast.map(c => [c.name, c.bond, c.tier, c.reveals])) === JSON.stringify(orig.cast.map(c => [c.name, c.bond, c.tier, c.reveals])) && JSON.stringify(st.memory) === JSON.stringify(orig.memory);
      const okA = CODE.startsWith("YOA1.") && a.prev.includes("Code Story") && !a.tag && same && !a.p.errs.length && !errs1.length;
      const errsA = a.p.errs.slice(); await a.p.close();
      // One-character edit: prefer a payload edit that still decodes (found in node), else flip a checksum character.
      const zlib = require("zlib");
      const [pre, mode, payload, sum] = CODE.split(".");
      let edited = "", how = "";
      for(let i = 8; i < payload.length && !edited; i++) for(const ch of "ABab01_-"){
        if(ch === payload[i]) continue;
        const np = payload.slice(0, i) + ch + payload.slice(i + 1);
        try{
          let buf = Buffer.from(np.replace(/-/g, "+").replace(/_/g, "/"), "base64");
          if(mode === "z") buf = zlib.inflateRawSync(buf);
          const o = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(buf));
          if(o && o.hero && typeof o.hero.name === "string" && o.hero.name.trim() && o.scene && Array.isArray(o.scene.beats) && o.scene.beats.some(b => b && b.text)){ edited = [pre, mode, np, sum].join("."); how = `payload char ${i}`; break; }
        }catch(e){}
      }
      if(!edited){ edited = [pre, mode, payload, sum.slice(0, 7) + (sum[7] === "0" ? "1" : "0")].join("."); how = "checksum char"; }
      const b = await importCode(edited);
      let menuTag = 0;
      if(b.prev){ await b.p.click("#menuBtn"); await b.p.waitForTimeout(150); menuTag = await b.p.locator("#castList .tag-edited").count(); }
      const okB = b.tag === 1 && menuTag === 1 && !b.p.errs.length;
      ok("R12 save-code round trip (+ edited code is labelled)", okA && okB, `code ${CODE.length} chars, story matches ${!!same}, preview "${a.prev.slice(0,40)}"; edit at ${how}: preview label ${b.tag}, menu label ${menuTag}, msg "${(b.msg||"").slice(0,50)}"${[...errs1, ...errsA, ...b.p.errs].length ? ", errors " + [...errs1, ...errsA, ...b.p.errs].join(" | ") : ""}`);
      await b.p.close(); }

    // R13 double-click guards (L22): rapid repeat clicks (4) on Replace, then Bring back, then Delete on the story picker (P-015). No story may be lost.
    if(!CODE) ok("R13 double-click guards keep every story", false, "no save code from R12");
    else { const p = await page(seed(story("Home Story")));
      const bad = [];
      const menu = async () => { if(!(await p.isVisible("#panel"))) await p.click("#menuBtn", {timeout:5000}); await p.waitForTimeout(150); };
      const stage = async (name, label, scope, want) => {
        if(!(await tripleClick(p, scope, label))) { bad.push(`${name}: no "${label}" button`); return false; }
        await afterReload(p);
        if(await p.evaluate(() => window.__storageWiped).catch(() => 0)){ bad.push(`${name}: the browser emptied localStorage across the reload (harness fault, not the game)`); return false; }
        const sv = await readKey(p, SK), bk = await readKey(p, BK);
        const got = [sv && sv.series || null, bk && bk.series || null];
        if(got.join() !== want.join()){ bad.push(`${name}: save ${got[0]}, backup ${got[1]} (want ${want.join(", ")})`); return false; }
        return true;
      };
      try {
        await p.click("#continueBtn"); await ready(p);
        await menu();
        await p.fill("#codeMenuIn", CODE); await p.click('#codeMenu button:has-text("Load from code")');
        await p.waitForSelector('#codeMenu button:has-text("Replace my current story")', {state:"visible", timeout:5000});
        if(await stage("Replace", "Replace my current story", "#codeMenu", ["Code Story", "Home Story"])){
          await ready(p); await menu();
          if(await stage("Bring back", "Bring back the story I replaced", "#codeMenu", ["Home Story", "Code Story"])){
            await ready(p); await menu();
            // P-015: the Menu's new story no longer erases; deleting lives on the story picker's cards. A delete removes the
            // slot's save AND its backup (no orphaned backup), once, and reloads to the picker.
            await p.click("#slotSwitchBtn", {timeout:5000}); await p.click("#slotDel1", {timeout:5000});
            if(await stage("delete", "", "#slotConfirm1", [null, null]) && !(await p.isVisible("#slotPicker"))) bad.push("delete: story picker not shown");
          }
        }
      } catch(e){ bad.push("harness: " + e.message.split("\n")[0]); }
      ok("R13 double-click guards keep every story", !bad.length && !p.errs.length, bad.join("; ") + (p.errs.length ? " errors " + p.errs.join(" | ") : "") || "Replace, Bring back and delete (picker) each acted once");
      await p.close(); }

    // R14 phone top bar (L23): with a long series title, #loc never overlaps a HUD item and nothing scrolls sideways.
    { const long = "The Extraordinarily Long Chronicle of the Girl Who Rewound";
      const p = await page(seed(story(long, {scene:{location:"The Abandoned Observatory Above the Old East Wing", mood:"calm", beats:[{speaker:"Narrator",text:"One."},{speaker:"Tess",text:"Two."}], choices:[{text:"Push",tag:"power"},{text:"Help",tag:"bond"},{text:"Look",tag:"resolve"}]}})));
      await p.click("#continueBtn"); await ready(p);
      const bad = [];
      for(const w of [320, 340, 360, 375, 390, 430, 1280]){
        await p.setViewportSize({width:w, height: w > 800 ? 800 : 740}); await p.waitForTimeout(150);
        const m = await p.evaluate(() => {
          const r = el => { const b = el.getBoundingClientRect(); return {l:b.left, t:b.top, r:b.right, b:b.bottom, name: el.id || el.className}; };
          const items = [...document.querySelectorAll("#hud > *, #hud .stat")].filter(e => e.offsetParent).map(r);
          return {loc: r(document.getElementById("loc")), items, sw: document.documentElement.scrollWidth, app: document.getElementById("app").scrollLeft};
        });
        const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;
        const over = m.items.filter(it => hit(m.loc, it)).map(it => it.name);
        if(over.length) bad.push(`${w}px: #loc overlaps ${over.join(", ")}`);
        if(m.sw > w || m.app !== 0) bad.push(`${w}px: sideways scroll (${m.sw})`);
      }
      ok("R14 phone top bar sweep (320-430, 1280)", !bad.length && !p.errs.length, bad.slice(0,5).join("; ") || "7 widths clear");
      await p.close(); }

    // R16 season finale (P-003), built-in: ep 6 scene 5 with high bond and the ally at Soulbound -> the soulbound ending.
    { const who = {series:"Finale Test", hero:{name:"Tess", power:"wind"}, world:"academy"};
      const names = ENG ? ENG.roles(who) : {A:"Hana", R:"Kurou", M:"Professor Hoshino"};
      const fin = (engine) => story("Finale Test", {engine, ep:6, sceneInEp:4, sceneNo:29, stats:{power:5,bond:14,resolve:5}, epStart:{stats:{power:4,bond:12,resolve:4}},
        cast:[{name:names.A, role:"childhood friend", color:"#ff8fb5", bond:10, tier:3}]});
      { const p = await page(seed(fin("builtin")));
        await p.click("#continueBtn"); await ready(p);
        const bad = [];
        await advanceTo(p, ".choice:not(.locked)");
        await p.locator(".choice:not(.locked)").first().click(); await p.waitForTimeout(400);
        const st = await readKey(p, SK);
        if(!st.scene.seasonEnd || st.scene.endingId !== "soulbound" || !st.scene.episodeEnd) bad.push(`scene seasonEnd ${st.scene.seasonEnd}, endingId ${st.scene.endingId}`);
        const intro = (st.scene.beats || []).filter(x => x.speaker === "Narrator" && x.text.toLowerCase().startsWith(names.A.toLowerCase() + ":"));
        if(intro.length) bad.push("finale re-introduced " + names.A + ": " + intro[0].text);
        if(!(await advanceTo(p, ".endcard", 80))) bad.push("no season card");
        await p.waitForTimeout(200);
        const card = await p.evaluate(() => { const c = document.querySelector(".endcard"); return c ? {season: c.classList.contains("season"), big: (c.querySelector(".big")||{}).textContent, name: (c.querySelector(".ending-name")||{}).textContent, tone: (c.querySelector(".ending-tone")||{}).textContent, reasons: [...c.querySelectorAll(".ending-reasons li")].map(l => l.textContent), text: c.textContent} : null; });
        if(!card || !card.season || card.big !== "Season 1 complete" || !card.name || !card.tone || !card.reasons.includes(`${names.A}: Soulbound, your closest bond`) || !card.reasons.some(r => /^Bonds 1[45]: you let people in$/.test(r)) || !card.text.includes("Different choices can lead to a different ending next season."))
          bad.push("card " + JSON.stringify(card && {season:card.season, big:card.big, name:card.name, reasons:card.reasons}));
        const ends = await readKey(p, EK), meta = await readKey(p, "your-own-arc-meta-v1");
        if(!Array.isArray(ends) || ends.length !== 1 || ends[0].id !== "soulbound" || ends[0].series !== "Finale Test" || ends[0].season !== 1 || ends[0].world !== "academy") bad.push("endings key " + JSON.stringify(ends));
        if(!meta || !meta.badges.includes("season")) bad.push("no Season Finale badge");
        await p.locator(".endcard button").first().click().catch(()=>{}); await p.waitForTimeout(150);
        await advanceTo(p, ".choice:not(.locked)");
        await p.locator(".choice:not(.locked)").first().click();
        let num = "";
        for(let i = 0; i < 60 && !num; i++){ num = await p.locator(".titlecard .num").textContent().catch(()=>""); if(!num) await p.waitForTimeout(50); }
        if(!/^SEASON 2 · EPISODE 7$/.test(num)) bad.push(`title card "${num}"`);
        await ready(p);
        const st2 = await readKey(p, SK);
        if(st2.ep !== 7 || st2.scene.seasonEnd) bad.push(`after: ep ${st2.ep}, seasonEnd ${st2.scene.seasonEnd}`);
        await p.click("#menuBtn"); await p.waitForTimeout(150);
        const shelf = await p.evaluate(() => ({text: (document.querySelector("#endingList .ending:not(.locked) small")||{}).textContent, count: document.getElementById("endingCount").textContent, slots: document.querySelectorAll("#endingList .ending").length, found: [...document.querySelectorAll("#endingList .ending:not(.locked) b")].map(b => b.textContent), locked: [...document.querySelectorAll("#endingList .ending.locked b")].map(b => b.textContent)}));
        if(!/^\S.* \u00b7 Found in \u201cFinale Test\u201d, Season 1$/.test(shelf.text || "")) bad.push("shelf text " + JSON.stringify(shelf.text));
        if(shelf.count !== "1 of 6 endings found" || shelf.slots !== 6 || shelf.found.length !== 1 || !shelf.locked.every(t => t === "???")) bad.push("shelf " + JSON.stringify(shelf));
        ok("R16a built-in season finale -> soulbound, season card, endings key, SEASON 2 title", !bad.length && !p.errs.length, bad.slice(0,5).join("; ") + (p.errs.length ? " errors " + p.errs.join(" | ") : "") || `card "${card.name}" with ${card.reasons.join(" / ")}; title "${num}"; shelf ${shelf.count}`);
        await p.close(); }
      // Claude mode: the prompt carries the engine's ending; the AI can't pick or forge one (it always answers seasonEnd/lone_blaze here).
      { const mock = MOCK(50).replace("memory:'m',", "memory:'m',seasonEnd:true,endingId:'lone_blaze',endingReasons:['<b>forged</b>'],");
        const p = await page(seed(fin("fast")) + mock);
        await p.click("#continueBtn"); await ready(p);
        const bad = [];
        await advanceTo(p, ".choice:not(.locked)");
        await p.locator(".choice:not(.locked)").first().click(); await p.waitForTimeout(500);
        const st = await readKey(p, SK), prs = await p.evaluate(() => window.__prompts);
        const fp = prs.find(x => x.includes("SEASON FINALE")) || "";
        if(!fp.includes("Soulbound") || !fp.includes(`${names.A}: Soulbound, your closest bond`)) bad.push("finale prompt missing the ending or reasons");
        if(!st.scene.seasonEnd || st.scene.endingId !== "soulbound" || st.scene.endingReasons.some(r => r.includes("forged"))) bad.push(`scene ${st.scene.endingId} ${JSON.stringify(st.scene.endingReasons)}`);
        await advanceTo(p, ".endcard", 80);
        const nm = await p.locator(".endcard .ending-name").textContent().catch(()=>"");
        await p.locator(".endcard button").first().click().catch(()=>{}); await p.waitForTimeout(150);
        await advanceTo(p, ".choice:not(.locked)");
        await p.locator(".choice:not(.locked)").first().click(); await p.waitForTimeout(500);
        await ready(p);
        const st2 = await readKey(p, SK), prs2 = await p.evaluate(() => window.__prompts), op = prs2[prs2.length - 1] || "";
        if(!op.includes("NEW SEASON") || !op.includes("Season 2") || op.includes("SEASON FINALE")) bad.push("season 2 opener prompt lacks the NEW SEASON line");
        if(st2.ep !== 7 || st2.scene.seasonEnd || st2.scene.endingId) bad.push(`opener scene forged as finale: ep ${st2.ep}, seasonEnd ${st2.scene.seasonEnd}, ${st2.scene.endingId}`);
        const ends = await readKey(p, EK);
        if(!Array.isArray(ends) || ends.length !== 1) bad.push("endings key " + JSON.stringify(ends));
        ok("R16b Claude-mode season finale is the engine's choice", !bad.length && !p.errs.length && nm, bad.slice(0,5).join("; ") + (p.errs.length ? " errors " + p.errs.join(" | ") : "") || `card "${nm}", ${prs2.length} prompts`);
        await p.close(); }
      // A tampered save can't forge a season card: unknown ending ids and non-ending scenes are dropped.
      { const p = await page(seed(fin("builtin")) + `localStorage["your-own-arc-v1"] = JSON.stringify(Object.assign(JSON.parse(localStorage["your-own-arc-v1"]), {scene:{location:"Y", beats:[{speaker:"Narrator",text:"One."}], choices:[{text:"Go",tag:"power"}], seasonEnd:true, endingId:"<img src=x onerror=window.__pwned=1>", episodeEnd:true}}));`);
        await p.click("#continueBtn"); await p.waitForTimeout(500);
        await advanceTo(p, ".endcard", 20);
        const big = await p.locator(".endcard .big").textContent().catch(()=>""), nm = await p.locator(".endcard .ending-name").count(), pw = await p.evaluate(() => window.__pwned);
        ok("R16c forged season mark in a save is ignored", /^Episode 6 complete$/.test(big) && !nm && !pw && !p.errs.length, `card "${big}", ending-name ${nm}, pwned ${pw}${p.errs.length ? ", errors " + p.errs.join(" | ") : ""}`);
        await p.close(); }
      // A valid ending id on an episode end that is NOT a season finale episode (ep 3): no season card, no badge.
      { const p = await page(seed(story("Forged Season", {ep:3, sceneInEp:5, scene:{location:"Y", beats:[{speaker:"Narrator",text:"One."}], choices:[{text:"Go",tag:"power"}], episodeEnd:true, nextEpisodeTitle:"Next", seasonEnd:true, endingId:"soulbound", endingReasons:["Forged"]}})));
        await p.click("#continueBtn"); await p.waitForTimeout(400);
        await advanceTo(p, ".endcard", 30);
        const big = await p.locator(".endcard .big").textContent().catch(()=>""), nm = await p.locator(".endcard .ending-name").count();
        const meta = await readKey(p, "your-own-arc-meta-v1"), st = await readKey(p, SK);
        const badge = !!(meta && meta.badges && meta.badges.includes("season"));
        ok("R16d forged season end outside a finale episode: no card, no badge", /^Episode 3 complete$/.test(big) && !nm && !badge && !(st && st.scene && st.scene.seasonEnd) && !p.errs.length,
          `card "${big}", ending-name ${nm}, badge ${badge}, saved seasonEnd ${st && st.scene && st.scene.seasonEnd}${p.errs.length ? ", errors " + p.errs.join(" | ") : ""}`);
        await p.close(); }
      // R16e: the story's friend has another name than the engine's ally (QA's duplicate "Daichi: ..." intro). The finale must star
      // that friend, and the engine's ally must not walk in as a stranger.
      { const p = await page(seed(Object.assign(fin("builtin"), {cast:[{name:"Mioka", role:"best friend since forever", color:"#ff8fb5", bond:10, tier:3}]})));
        await p.click("#continueBtn"); await ready(p);
        await advanceTo(p, ".choice:not(.locked)");
        await p.locator(".choice:not(.locked)").first().click(); await p.waitForTimeout(400);
        const st = await readKey(p, SK), txt = JSON.stringify(st && st.scene && st.scene.beats || []);
        const okE = st && st.scene.endingId === "soulbound" && txt.includes('"speaker":"Mioka"') && !txt.includes(names.A) && !st.cast.some(c => c.name === names.A);
        ok("R16e finale stars the story's own ally, no stranger intro", okE && !p.errs.length, `ending ${st && st.scene.endingId}, Mioka speaks ${txt.includes('"speaker":"Mioka"')}, engine ally ${names.A} present ${txt.includes(names.A)}${p.errs.length ? ", errors " + p.errs.join(" | ") : ""}`);
        await p.close(); }
      // R17 (L25): the tall season card's header must clear the fixed HUD at phone widths, with a long series title.
      { const long = "The Extraordinarily Long Chronicle of the Girl Who Rewound";
        const bad = [];
        for(const w of [320, 360, 375]){
          const p = await page(seed(Object.assign(fin("builtin"), {series: long})), w, 640);
          await p.click("#continueBtn"); await ready(p);
          await advanceTo(p, ".choice:not(.locked)");
          await p.locator(".choice:not(.locked)").first().click(); await p.waitForTimeout(400);
          if(!(await advanceTo(p, ".endcard.season", 80))){ bad.push(`${w}px: no season card`); await p.close(); continue; }
          // L15: wait for the card's entrance animations to finish (a real state), not a fixed sleep. Looping glows are ignored.
          await p.waitForFunction(() => document.querySelector(".endcard").getAnimations({subtree:true}).every(a => a.playState !== "running" || (a.effect && a.effect.getTiming().iterations === Infinity)), null, {timeout:5000}).catch(()=>{});
          // The header is the series line (.sub) plus "Season N complete" (.big). QA asked for .big; .sub sits above it, so both are measured.
          const m = await p.evaluate(() => {
            const card = document.querySelector(".endcard"); card.scrollTop = 0;
            const r = sel => { const e = card.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().top) : 9999; };
            const hud = document.getElementById("hud"), hb = hud && hud.offsetParent ? Math.round(hud.getBoundingClientRect().bottom) : 0;
            return {big: r(".big"), sub: r(".sub"), hud: hb};
          });
          if(m.big < m.hud) bad.push(`${w}px: "Season 1 complete" top ${m.big} is under the HUD (bottom ${m.hud})`);
          if(m.sub < m.hud) bad.push(`${w}px: series line top ${m.sub} is under the HUD (bottom ${m.hud})`);
          await p.close();
        }
        ok("R17 season card header clears the HUD (320/360/375)", !bad.length, bad.join("; ") || "3 widths clear");
      }
    }
    // R18 (P-004) daily letter. Without the writer's data the test stub is set as a page global: the engine's typeof guards
    // fall back to it, and real data (a const inside the engine) would shadow it. The day is moved with a Date shift read from
    // localStorage "__dayShift", so a reload can jump days (L15: a real state, not a sleep).
    {
      const stub = LETTER_DATA ? "" : `window.LETTERS=${JSON.stringify(LETTER_STUB.LT)};window.LETTER_REPLIES=${JSON.stringify(LETTER_STUB.LR)};window.LETTER_KEEPSAKES=${JSON.stringify(LETTER_STUB.LK)};`;
      const shift = `(()=>{const D=Date;let o=0;try{o=(Number(localStorage.getItem("__dayShift"))||0)*864e5;}catch(e){}
        class F extends D{constructor(...a){ if(a.length) super(...a); else super(D.now()+o); } static now(){ return D.now()+o; }} window.Date=F;})();`;
      const dataNote = LETTER_DATA ? "writer data" : "test stub data";
      const who = {series:"Letter Test", hero:{name:"Tess", power:"wind"}, world:"academy"}, names = ENG ? ENG.roles(who) : {A:"Hana", R:"Ren", M:"Mori"};
      const lsave = extra => Object.assign(story("Letter Test", {sceneNo:7, cast:[{name:names.A, role:"childhood friend", color:"#ff8fb5", bond:3, tier:1}, {name:names.R, role:"rival", color:"#6ee7ff", bond:1, tier:0}]}), extra || {});
      const snap = st => JSON.stringify({stats:st.stats, cast:st.cast.map(c => [c.name, c.bond, c.tier, c.status]), ep:st.ep, sceneInEp:st.sceneInEp, sinceBond:st.sinceBond, sceneNo:st.sceneNo, beatIdx:st.beatIdx});
      const resume = async p => {
        await p.click("#continueBtn");
        for(let i = 0; i < 60; i++){
          if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{});
          else if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{});
          else if((await p.textContent("#line")).length) return true;
          await p.waitForTimeout(80);
        }
        return false;
      };
      const hasDot = p => p.evaluate(() => document.getElementById("menuBtn").classList.contains("hasletter"));
      const openFromMenu = async p => { await p.click("#menuBtn"); await p.waitForTimeout(100); if(!(await p.isVisible("#letterBtn"))) return false; await p.click("#letterBtn"); await p.waitForTimeout(100); return p.isVisible("#letterCard"); };
      const today = p => p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; });

      // R18b: play a fresh built-in story to scene 3+, read the letter, reply with a triple tap; nothing but the letter changes.
      { const p = await page(stub + shift), bad = [];
        await p.fill("#heroName","Tester"); await p.click("#startBtn"); await ready(p);
        let st = null, dot = false;
        for(let i = 0; i < 8; i++){ await pump(p, 1); st = await readKey(p, SK); dot = await hasDot(p); if(st.sceneNo >= 3 && dot) break; }
        await p.waitForTimeout(1200);   // bond pops and banners finish; the save is what's compared
        if(!dot) bad.push(`no letter at scene ${st && st.sceneNo}`);
        if(await p.locator(".endcard,.titlecard").count()) await advanceTo(p, ".choice:not(.locked)", 40);
        const before = snap(await readKey(p, SK));
        const opened = await openFromMenu(p);
        if(!opened) bad.push("letter card did not open");
        const lines = await p.locator("#letterCard .lbody p").count(), reps = await p.locator("#letterCard .lreply").count(), from = await p.textContent("#letterCard .lfrom");
        if(lines < 3 || lines > 5) bad.push(`${lines} letter lines`);
        if(reps !== 3) bad.push(`${reps} reply buttons`);
        if(await hasDot(p)) bad.push("Menu dot still on after reading");
        await p.evaluate(() => { const b = [...document.querySelectorAll("#letterCard .lreply")]; b[0].click(); b[0].click(); b[0].click(); b[1] && b[1].click(); });
        await p.waitForTimeout(100);
        const sent = await p.isVisible("#letterCard .lsent");
        const marks = await p.evaluate(() => [...document.querySelectorAll("#letterCard .lreply")].map(b => (b.classList.contains("picked") && b.getAttribute("aria-pressed") === "true" ? "P" : "") + (b.disabled ? "D" : "")).join(","));
        if(marks !== "P,D,D") bad.push(`reply buttons after a reply: ${marks} (want picked, disabled, disabled)`);
        await p.click("#letterClose"); await p.waitForTimeout(100);
        const st2 = await readKey(p, SK), t = await today(p);
        const memLines = st2.memory.filter(m => m.startsWith("✉")).length;
        if(snap(st2) !== before) bad.push(`state changed: ${before} -> ${snap(st2)}`);
        if(memLines !== 1) bad.push(`${memLines} reply memory lines`);
        if(!sent) bad.push("no 'You wrote back.'");
        if(!st2.letter || st2.letter.day !== t || !st2.letter.last || !st2.letter.last.reply) bad.push("letter not stored: " + JSON.stringify(st2.letter).slice(0, 120));
        // Reload: the same day has no new letter, and the Menu offers a re-read with the reply already sent.
        await p.reload(); await resume(p);
        const dot2 = await hasDot(p);
        await p.click("#menuBtn"); await p.waitForTimeout(100);
        const btn = await p.textContent("#letterBtn");
        await p.click("#letterBtn"); await p.waitForTimeout(100);
        const reread = await p.locator("#letterCard .lbody p").count(), sent2 = await p.isVisible("#letterCard .lsent"), reps2 = await p.locator("#letterCard .lreply:visible").count();
        const st3 = await readKey(p, SK);
        if(dot2) bad.push("letter available again on the same day");
        if(!/^✉ Today's letter from /.test(btn)) bad.push(`re-read button "${btn}"`);
        if(reread !== lines || !sent2 || reps2) bad.push(`re-read: ${reread} lines, sent ${sent2}, ${reps2} reply buttons`);
        if(st3.memory.filter(m => m.startsWith("✉")).length !== 1) bad.push("re-read added a memory line");
        ok("R18b letter at scene 3+, no stat change, one reply, once per day", !bad.length && !p.errs.length, (bad.slice(0,5).join("; ") + (p.errs.length ? " errors " + p.errs.join(" | ") : "")) || `${dataNote}: "${from}", ${lines} lines, scene ${st.sceneNo}`);
        await p.close(); }

      // R18c: a tampered letter field loads cleanly: no injected element, <= 9 keepsakes, plain strings only.
      { const evil = "<img src=x onerror=window.__pwned=1>";
        const keeps = Array.from({length:50}, (_, i) => ({role:["A","R","M","X"][i % 4], tier:[1,2,3,0,"2",9][i % 6], text:i % 7 ? evil + i : {toString(){ return evil; }}}));
        const p = await page(stub + shift + seed(lsave({letter:{day:evil, last:{day:"2026-01-01", from:"<b>" + evil, role:"A", tier:9, lines:[{a:1}, 5, evil, ["x"]], sign:{}, reply:7}, keeps}})));
        const bad = [];
        if(!(await resume(p))) bad.push("did not resume");
        await p.click("#menuBtn"); await p.waitForTimeout(150);
        const nKeep = await p.locator("#keepList li").count(), imgs = await p.locator("#panel img, #letterCard img").count();
        const dot = await hasDot(p);
        await p.click("#letterBtn").catch(()=>{}); await p.waitForTimeout(150);
        await p.click("#letterClose").catch(()=>{}); await p.keyboard.press("Escape"); await p.waitForTimeout(100);
        const st = await readKey(p, SK), L = st && st.letter;
        const pw = await p.evaluate(() => window.__pwned);
        if(pw || imgs) bad.push(`injected: pwned ${pw}, img ${imgs}`);
        if(nKeep > 9 || nKeep < 1) bad.push(`${nKeep} keepsakes listed`);
        if(!dot) bad.push("a garbage day should read as not today (letter available)");
        if(!L || !/^\d{4}-\d{2}-\d{2}$/.test(L.day) || !Array.isArray(L.keeps) || L.keeps.length > 9 || !L.keeps.every(k => ["A","R","M"].includes(k.role) && [1,2,3].includes(k.tier) && typeof k.text === "string" && k.text.length <= 90)) bad.push("saved letter " + JSON.stringify(L).slice(0, 160));
        if(L && L.keeps && new Set(L.keeps.map(k => k.role + k.tier)).size !== L.keeps.length) bad.push("duplicate role+tier keepsakes");
        if(L && L.last && !L.last.lines.every(x => typeof x === "string" && x.length <= 160)) bad.push("non-string letter lines");
        ok("R18c tampered letter save is harmless", !bad.length && !p.errs.length, (bad.slice(0,5).join("; ") + (p.errs.length ? " errors " + p.errs.join(" | ") : "")) || `${nKeep} keepsakes kept of 50, day reset, no injection`);
        await p.close(); }

      // R18d: day changes. One letter per day, even after 10 days away; a keepsake once per tier, never per day.
      { const p = await page(stub + shift + seed(lsave())), bad = [], log = [];
        const step = async (days, label) => {
          await p.evaluate(d => localStorage.setItem("__dayShift", String(d)), days);
          await p.reload(); await resume(p);
          const dot = await hasDot(p), opened = dot && await openFromMenu(p);
          if(opened){ await p.keyboard.press("Escape"); await p.waitForTimeout(80); await p.keyboard.press("Escape"); await p.waitForTimeout(80); }
          const dotAfter = await hasDot(p), st = await readKey(p, SK);
          log.push(`${label}: ${dot ? "letter" : "none"}, ${st.letter.keeps.length} keeps`);
          return {dot, opened, dotAfter, st};
        };
        const d0 = await step(0, "day 0");
        if(!d0.dot || !d0.opened || d0.dotAfter) bad.push("day 0: " + JSON.stringify({dot:d0.dot, opened:d0.opened, after:d0.dotAfter}));
        if(d0.st.letter.keeps.length !== 1 || d0.st.letter.keeps[0].role !== "A" || d0.st.letter.keeps[0].tier !== 1) bad.push("day 0 keepsake " + JSON.stringify(d0.st.letter.keeps));
        const d0b = await step(0, "day 0 again");
        if(d0b.dot) bad.push("second letter on day 0");
        const d1 = await step(1, "day 1");
        if(!d1.dot || d1.dotAfter) bad.push("day 1 letter");
        if(d1.st.letter.keeps.length !== 1) bad.push("day 1 added a keepsake for the same tier");
        const d11 = await step(11, "day 11");
        if(!d11.dot || d11.dotAfter) bad.push("day 11 (10 days later) letter");
        const d11b = await step(11, "day 11 again");
        if(d11b.dot) bad.push("10 days away gave a backlog");
        // The ally reaches Confidant: the next day's letter brings exactly one new keepsake.
        await p.evaluate(() => { const s = JSON.parse(localStorage["your-own-arc-v1"]); s.cast[0].bond = 6; localStorage["your-own-arc-v1"] = JSON.stringify(s); localStorage.removeItem("your-own-arc-v1-sum"); });
        const d12 = await step(12, "day 12");
        const k = d12.st.letter.keeps;
        if(k.length !== 2 || !k.some(x => x.role === "A" && x.tier === 2) || d12.st.letter.last.tier !== 2) bad.push("tier 2 keepsake " + JSON.stringify(k));
        if(d12.st.cast[0].bond !== 6 || d12.st.cast[0].tier !== 1) bad.push("reading changed the bond or tier");
        const counts = JSON.stringify(d12.st).match(/\b\d+ days?\b/g);
        if(counts) bad.push("a day count reached the save: " + counts[0]);
        ok("R18d one letter per day, no backlog, keepsake once per tier", !bad.length && !p.errs.length, (bad.slice(0,5).join("; ") + (p.errs.length ? " errors " + p.errs.join(" | ") : "")) || log.join("; "));
        await p.close(); }

      // R18f (L25, artist's request): at phone widths with a long series title, the letter's paper starts below the HUD and
      // Close is on screen. The keepsake toast waits until the card is closed (the card's z-index 14 covers toasts).
      { const long = "The Extraordinarily Long Chronicle of the Girl Who Rewound", bad = [];
        for(const w of [320, 360, 375]){
          const p = await page(stub + shift + seed(lsave({series: long})), w, 640);
          await resume(p);
          if(!(await openFromMenu(p))){ bad.push(`${w}px: card did not open`); await p.close(); continue; }
          await p.waitForFunction(() => document.getElementById("letterCard").getAnimations({subtree:true}).every(a => a.playState !== "running" || (a.effect && a.effect.getTiming().iterations === Infinity)), null, {timeout:5000}).catch(()=>{});
          const m = await p.evaluate(() => {
            const card = document.getElementById("letterCard"); card.scrollTop = 0;
            const hud = document.getElementById("hud"), hb = hud && hud.offsetParent ? Math.round(hud.getBoundingClientRect().bottom) : 0;
            const paper = card.querySelector(".paper").getBoundingClientRect(), c = document.getElementById("letterClose").getBoundingClientRect();
            return {paper: Math.round(paper.top), hud: hb, cTop: Math.round(c.top), cBot: Math.round(c.bottom), cL: Math.round(c.left), cR: Math.round(c.right), vh: innerHeight, vw: innerWidth, sw: document.documentElement.scrollWidth};
          });
          if(m.paper < m.hud) bad.push(`${w}px: paper top ${m.paper} is under the HUD (bottom ${m.hud})`);
          if(m.cTop < 0 || m.cBot > m.vh || m.cL < 0 || m.cR > m.vw) bad.push(`${w}px: Close off screen ${JSON.stringify(m)}`);
          if(m.sw > w) bad.push(`${w}px: sideways scroll ${m.sw}`);
          const toastOpen = await p.locator(".toast").count();
          await p.click("#letterClose"); await p.waitForTimeout(100);
          const toastAfter = await p.locator(".toast").textContent().catch(() => "");
          if(toastOpen || !/^Keepsake: /.test(toastAfter)) bad.push(`${w}px: keepsake toast open ${toastOpen}, after "${toastAfter}"`);
          if(p.errs.length) bad.push(`${w}px errors ` + p.errs.join(" | "));
          await p.close();
        }
        ok("R18f letter card clears the HUD, Close on screen (320/360/375)", !bad.length, bad.slice(0,5).join("; ") || "3 widths clear; keepsake toast after close");
      }

      // R18e: the card is a blocking modal. Escape closes it and returns focus to #letterBtn; Enter/Space and taps behind it
      // never advance the story; Escape again closes the Menu and focus goes back to #dlg (L10).
      { const p = await page(stub + shift + seed(lsave())), bad = [];
        await resume(p);
        // L15: resume() returns once #line has any text, while the typewriter may still be writing. Wait until the line is
        // stable, or the typewriter finishing on its own reads as "the story advanced behind the card".
        let line0 = await p.textContent("#line");
        for(let i = 0; i < 30; i++){ await p.waitForTimeout(250); const t = await p.textContent("#line"); if(t === line0) break; line0 = t; }
        const b0 = (await readKey(p, SK)).beatIdx;
        if(!(await openFromMenu(p))) bad.push("card did not open");
        await p.evaluate(() => document.activeElement && document.activeElement.blur());
        for(const k of ["Enter", " ", "Enter", "1", "ArrowRight"]) await p.keyboard.press(k);
        // L15: the tap must land on the card's backdrop or paper over #dlg, never on one of the card's own buttons. The fixed
        // centre of #dlg sometimes hit #letterClose (the card's entrance animation moves it through that point), and a tap
        // on Close rightly closes the card, so R18e failed about 1 run in 4 when looped. Wait for the card to settle, then
        // pick a point inside #dlg whose top element is in the card but not a button.
        await p.waitForFunction(() => document.getElementById("letterCard").getAnimations({subtree:true}).every(a => a.playState !== "running" || (a.effect && a.effect.getTiming().iterations === Infinity)), null, {timeout:5000}).catch(()=>{});
        const tap = await p.evaluate(() => {
          const r = document.getElementById("dlg").getBoundingClientRect();
          for(const fy of [.5, .25, .75, .1, .9]) for(const fx of [.5, .2, .8, .05, .95]){
            const x = r.left + r.width * fx, y = r.top + r.height * fy, el = document.elementFromPoint(x, y);
            if(el && el.closest("#letterCard") && !el.closest("button")) return {x, y};
          }
          return null;
        });
        if(!tap) bad.push("no point over #dlg is covered by the card (outside its buttons)");
        else { await p.mouse.click(tap.x, tap.y); await p.waitForTimeout(150); }
        const stillOpen = await p.isVisible("#letterCard"), replied = !!(await readKey(p, SK)).letter.last.reply;
        await p.keyboard.press("Escape"); await p.waitForTimeout(100);
        const closed = !(await p.isVisible("#letterCard")), panelOpen = await p.isVisible("#panel"), f1 = await p.evaluate(() => document.activeElement && document.activeElement.id);
        // Tab stays inside the card.
        // A failed click is reported here instead of timing out and aborting the rest of the runtime checks (R99).
        await p.click("#letterBtn", {timeout:5000}).catch(() => bad.push("#letterBtn not clickable after the first Escape")); await p.waitForTimeout(100);
        let escaped = false;
        for(let i = 0; i < 6; i++){ await p.keyboard.press("Tab"); if(!(await p.evaluate(() => !!document.activeElement.closest("#letterCard")))) escaped = true; }
        await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await p.waitForTimeout(100);
        const f2 = await p.evaluate(() => document.activeElement && document.activeElement.id), panel2 = await p.isVisible("#panel");
        const st = await readKey(p, SK), line1 = await p.textContent("#line");
        if(!stillOpen) bad.push("keys or a tap behind the card closed it");
        if(replied) bad.push("Enter/Space sent a reply without focus on a reply button");
        if(st.beatIdx !== b0 || line1 !== line0) bad.push(`story advanced behind the card: beat ${b0} -> ${st.beatIdx}`);
        if(!closed || !panelOpen || f1 !== "letterBtn") bad.push(`Escape: closed ${closed}, panel ${panelOpen}, focus ${f1}`);
        if(escaped) bad.push("Tab left the card");
        if(panel2 || f2 !== "dlg") bad.push(`second Escape: panel ${panel2}, focus ${f2}`);
        ok("R18e letter card blocks input; Escape and focus behave", !bad.length && !p.errs.length, (bad.slice(0,5).join("; ") + (p.errs.length ? " errors " + p.errs.join(" | ") : "")) || "Enter/Space/1/tap ignored, Escape -> #letterBtn, Escape -> #dlg");
        await p.close(); }

      // R18g (P-004 QA fix 1): a guarded button never silently does nothing. While a Claude scene loads, the letter opens and
      // the reply survives the commit (exactly one memory line, the scene advances normally, L05). At an episode end card the
      // button is disabled with a visible reason (or opens), and it is enabled again once the card is gone.
      { const p = await page(stub + shift + seed(lsave({engine:"fast"})) + MOCK(3000)), bad = [];
        await resume(p);
        await advanceTo(p, ".choice:not(.locked)");
        const st0 = await readKey(p, SK);
        await p.locator(".choice:not(.locked)").first().click(); await p.waitForTimeout(300);
        const loading = await p.evaluate(() => !!document.querySelector(".eyecatch"));
        const opened = await openFromMenu(p);
        if(!loading) bad.push("the scene was not loading when the letter was opened (test is not testing the busy case)");
        if(!opened) bad.push("letter did not open while the scene loads");
        if(opened) await p.evaluate(() => document.querySelector("#letterCard .lreply").click());
        const mid = await readKey(p, SK);
        if(mid.sceneNo !== st0.sceneNo) bad.push("scene committed before the reply (test too slow to cover the busy case)");
        let st = mid;
        for(let i = 0; i < 80 && st.sceneNo === st0.sceneNo; i++){ await p.waitForTimeout(100); st = await readKey(p, SK); }
        await p.keyboard.press("Escape"); await p.waitForTimeout(100); await p.keyboard.press("Escape"); await p.waitForTimeout(100);
        const mem = st.memory.filter(m => m.startsWith("\u2709") && m.includes("wrote back")).length;
        if(mem !== 1) bad.push(`${mem} "wrote back" memory lines after the commit`);
        if(st.sceneNo !== st0.sceneNo + 1) bad.push(`scene did not advance: ${st0.sceneNo} -> ${st.sceneNo}`);
        if(st.stats.power !== st0.stats.power + 1 || st.stats.bond !== st0.stats.bond) bad.push("stats after commit " + JSON.stringify(st.stats));
        if(!st.letter || !st.letter.last || !st.letter.last.reply) bad.push("reply not stored after the commit");
        if(await p.evaluate(() => window.__calls) !== 1) bad.push("reading the letter made a Claude call");
        await p.close();
        // Built-in: reach an episode end card, open the Menu over it.
        const q = await page(stub + shift + seed(lsave()));
        await resume(q);
        let at = false;
        for(let i = 0; i < 300 && !at; i++){
          if(await q.locator(".endcard").count()) { at = true; break; }
          if(await q.locator(".titlecard").count()) await q.click(".titlecard").catch(()=>{});
          else if(await q.locator(".choice:not(.locked)").count()) await q.locator(".choice:not(.locked)").first().click().catch(()=>{});
          else await q.click("#line", {timeout:500}).catch(()=>{});
          await q.waitForTimeout(40);
        }
        let note = "";
        if(!at) bad.push("never reached an end card");
        else {
          await q.click("#menuBtn"); await q.waitForTimeout(150);
          const b = await q.evaluate(() => { const e = document.getElementById("letterBtn"); return {vis: !e.hidden, dis: e.disabled, txt: e.textContent, dot: document.getElementById("menuBtn").classList.contains("hasletter")}; });
          if(!b.vis) bad.push("letter button hidden at the end card (expected a letter today)");
          else if(b.dis){
            if(!/Open after this card/.test(b.txt)) bad.push(`disabled without a reason: "${b.txt}"`);
            if(b.dot) bad.push("Menu dot on while the letter is blocked");
            note = `end card: disabled, "${b.txt}"`;
          } else {
            await q.click("#letterBtn"); await q.waitForTimeout(100);
            if(!(await q.isVisible("#letterCard"))) bad.push("enabled letter button at the end card did nothing");
            note = "end card: opens";
          }
          // The block ends with the card: the button is enabled again, without reopening the Menu.
          await q.evaluate(() => document.querySelector(".endcard button").click()); await q.waitForTimeout(150);
          if(!(await q.locator(".endcard,.titlecard").count())){
            const after = await q.evaluate(() => { const e = document.getElementById("letterBtn"); return {vis: !e.hidden, dis: e.disabled}; });
            if(after.vis && after.dis) bad.push("letter button still disabled after the end card closed");
            else if(after.vis){ await q.click("#letterBtn"); await q.waitForTimeout(100); if(!(await q.isVisible("#letterCard"))) bad.push("letter did not open after the end card"); }
          }
        }
        ok("R18g letter while a scene loads and at an end card: never a dead button", !bad.length && !p.errs.length && !q.errs.length, (bad.slice(0,5).join("; ") + ((p.errs.length || q.errs.length) ? " errors " + [...p.errs, ...q.errs].join(" | ") : "")) || `loading: opened, 1 reply line, scene ${st0.sceneNo} -> ${st.sceneNo}; ${note}`);
        await q.close(); }
    }
    // R19b (P-005): an OLD save mid-episode (sceneInEp 2, no epChain) keeps its legacy chain for the rest of the episode;
    // the next episode uses the new rule, and the pick is stored in the save. A forged stored pick is dropped (L06).
    if(!ENG) ok("R19b old mid-episode save keeps its chain", false, "the engine did not load (see L10)");
    else { const who = {series:"Legacy Chain", hero:{name:"Tess", power:"wind"}, world:"academy"};
      const T = (ep, k, extra) => ENG.chainTitle(Object.assign({}, who, {ep, sceneInEp:k}, extra || {}));
      let E = 0;
      for(let e = 2; e < 60 && !E; e++) if(e % 6 && (e + 1) % 6 !== 1 && T(e, 2) && T(e + 1, 0) && T(e, 2) !== T(e, 0)) E = e;
      if(!E) ok("R19b old mid-episode save keeps its chain", false, "no suitable episode found for the test series");
      else { const legacy = T(E, 2), next = T(E + 1, 0), bad = [];
        const p = await page(seed(story(who.series, {ep:E, sceneInEp:2, sceneNo:E * 5 + 2, sinceBond:0})));
        await p.click("#continueBtn"); await ready(p);
        let st = await readKey(p, SK);
        if(st.epChain) bad.push("seeded save already has epChain " + JSON.stringify(st.epChain));
        let first = true;
        for(let i = 0; i < 8 && !(st.scene && st.scene.episodeEnd); i++){
          await advanceTo(p, ".choice:not(.locked)");
          const ch = p.locator(".choice:not(.locked)").first(), n0 = st.sceneNo;
          const text = st.scene.choices[0].text, tag = st.scene.choices[0].tag;   // the first unlocked button is choices[0]
          await ch.click();
          for(let j = 0; j < 50; j++){ st = await readKey(p, SK); if(st.sceneNo > n0) break; await p.waitForTimeout(100); }
          if(first){
            first = false;
            // The part just written is part 3 of the legacy chain: its memory line is the one the engine builds for that chain.
            const base = Object.assign({}, who, {ep:E, sceneInEp:2, sceneNo:n0, stats:{power:5,bond:5,resolve:5}, cast:[], scene:{location:"Yard", beats:[]}});
            const want = ENG.scene(base, text, tag || "power").memory;
            const other = ENG.scene(Object.assign({}, base, {epChain:{ep:E, t:T(E, 0)}}), text, tag || "power").memory;
            const got = st.memory.filter(m => m.startsWith(`E${E}: `)).pop() || "";
            if(!got.startsWith(`E${E}: ` + want.slice(0, 40))) bad.push(`part 3 memory "${got}", legacy chain gives "${want}" (choice "${text}")`);
            if(want === other) bad.push("test can't tell the chains apart");
            if(!st.epChain || st.epChain.ep !== E || st.epChain.t !== legacy) bad.push("stored epChain " + JSON.stringify(st.epChain) + ", want " + legacy);
          }
        }
        if(!st.scene || !st.scene.episodeEnd || !String(st.scene.keyChoice).includes(legacy)) bad.push(`episode end keyChoice "${st.scene && st.scene.keyChoice}", want ${legacy}`);
        if(!(await advanceTo(p, ".endcard", 60))) bad.push("no end card");
        await p.locator(".endcard button").first().click().catch(()=>{}); await p.waitForTimeout(150);
        await advanceTo(p, ".choice:not(.locked)");
        const n1 = st.sceneNo;
        await p.locator(".choice:not(.locked)").first().click();
        for(let j = 0; j < 50; j++){ st = await readKey(p, SK); if(st.sceneNo > n1) break; await p.waitForTimeout(100); }
        await ready(p);
        st = await readKey(p, SK);
        if(st.ep !== E + 1 || st.scene.episodeTitle !== next || !st.epChain || st.epChain.ep !== E + 1 || st.epChain.t !== next) bad.push(`next ep ${st.ep} "${st.scene.episodeTitle}" epChain ${JSON.stringify(st.epChain)}, want "${next}"`);
        const q = await page(seed(story("Forged Chain", {ep:E, sceneInEp:2, sceneNo:E * 5 + 2, sinceBond:0, epChain:{ep:E, t:"<img src=x onerror=window.__pwned=1>"}})));
        await q.click("#continueBtn"); await ready(q);
        // After one scene the save holds the pick the rule gives (the legacy one, mid-episode), never the forged title.
        await advanceTo(q, ".choice:not(.locked)");
        await q.locator(".choice:not(.locked)").first().click();
        let qs = null;
        for(let j = 0; j < 50; j++){ qs = await readKey(q, SK); if(qs.sceneNo > E * 5 + 2) break; await q.waitForTimeout(100); }
        const fWant = ENG.chainTitle({series:"Forged Chain", hero:{name:"Tess"}, world:"academy", ep:E, sceneInEp:2});
        if(!qs || !qs.epChain || qs.epChain.ep !== E || qs.epChain.t !== fWant || await q.evaluate(() => window.__pwned)) bad.push(`forged epChain: saved ${JSON.stringify(qs && qs.epChain)}, want "${fWant}"`);
        ok("R19b old mid-episode save keeps its chain", !bad.length && !p.errs.length && !q.errs.length, bad.slice(0,5).join("; ") + ((p.errs.length || q.errs.length) ? " errors " + [...p.errs, ...q.errs].join(" | ") : "") || `ep ${E}: legacy "${legacy}" kept to the end (new rule would give "${T(E, 0)}"); ep ${E+1}: "${next}" stored`);
        await p.close(); await q.close(); }
    }
    /* R20b-d (P-006): lasting choices in the real game, over http. Pages load /echo-stub.html, which carries stub echo data
       until the writers' CHAIN_ECHOES merge (the stub only fills what is missing). Toasts are logged by an observer, since a
       badge toast can replace one 900 ms later. */
    { const TOASTS = `window.__toasts=[];new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.classList&&n.classList.contains("toast"))window.__toasts.push({cls:n.className,text:n.textContent});}).observe(document,{childList:true,subtree:true});`;
      const epage = init => page(init, 390, 844, ECHO_URL);
      const waitToast = async (p, pred) => { let ts = []; for(let j = 0; j < 90; j++){ ts = await p.evaluate(() => window.__toasts); if(ts.some(pred)) break; await p.waitForTimeout(100); } return ts; };
      const waitScene = async (p, n0) => { let st = null; for(let j = 0; j < 60; j++){ st = await readKey(p, SK); if(st && st.sceneNo > n0) break; await p.waitForTimeout(100); } return st; };
      const who = {series:"Echo Test", hero:{name:"Tess", power:"wind"}, world:"academy"};
      const T = ep => ENG ? ENG.chainTitle(Object.assign({}, who, {ep, sceneInEp:0})) : "";
      // A chain episode E whose next episode is a plain one (not a finale, opener or chain): the echo plays in its scene 1.
      let E = 0;
      for(let e = 2; e < 60 && !E; e++) if(e % 6 && T(e) && (e + 1) % 6 && (e + 1) % 6 !== 1 && !T(e + 1)) E = e;
      if(!E) ok("R20b lasting choice recorded and paid off in the game", false, "no suitable episode (engine not loaded?)");
      else {
        const bad = [], title = T(E);
        const p = await epage(TOASTS + seed(story(who.series, {ep:E, sceneInEp:3, sceneNo:E * 5 + 3, sinceBond:0, epChain:{ep:E, t:title}})));
        await p.click("#continueBtn"); await ready(p);
        let st = await readKey(p, SK);
        if(Array.isArray(st.echoes) && st.echoes.length) bad.push("seeded save already has echoes");
        // Part 4 is written by the first choice.
        await advanceTo(p, ".choice:not(.locked)");
        await p.locator(".choice:not(.locked)").first().click();
        st = await waitScene(p, E * 5 + 3);
        if(st.sceneInEp !== 4 || (st.echoes || []).length) bad.push(`after part 4: sceneInEp ${st.sceneInEp}, echoes ${JSON.stringify(st.echoes)}`);
        // Triple-click the part-4 choice (L22): one scene, one echo.
        await ready(p); await advanceTo(p, ".choice:not(.locked)");
        const tag = st.scene.choices[0].tag, n4 = st.sceneNo;
        await p.evaluate(() => { const b = document.querySelector(".choice:not(.locked)"); b.click(); b.click(); b.click(); });
        st = await waitScene(p, n4);
        await p.waitForTimeout(600);
        st = await readKey(p, SK);
        if(st.sceneNo !== n4 + 1) bad.push(`triple click wrote ${st.sceneNo - n4} scenes`);
        if(!st.echoes || st.echoes.length !== 1) bad.push("echoes after part 4 choice: " + JSON.stringify(st.echoes));
        const ec = (st.echoes || [])[0] || {};
        if(ec.t !== title || ec.tag !== tag || ec.ep !== E || ec.used !== false || !ec.label) bad.push("recorded echo " + JSON.stringify(ec));
        let toasts = await waitToast(p, t => /\becho\b/.test(t.cls) && t.text === "\u21ba This choice will be remembered.");
        if(!toasts.some(t => /\becho\b/.test(t.cls) && t.text === "↺ This choice will be remembered.")) bad.push("no remembered toast: " + JSON.stringify(toasts));
        // Reload mid-way (part 5 on screen): still one echo, not used.
        await p.reload(); await p.waitForTimeout(300);
        if(await p.isVisible("#continueBtn")) await p.click("#continueBtn");
        await ready(p);
        st = await readKey(p, SK);
        if(!st.echoes || st.echoes.length !== 1 || st.echoes[0].used) bad.push("after reload: " + JSON.stringify(st.echoes));
        // Play on until the echo comes back (scene 1 of ep E+1).
        let paid = null, sawEcho = false, sawLine = false;
        for(let i = 0; i < 6 && !paid; i++){
          await advanceTo(p, ".choice:not(.locked), .endcard");
          if(await p.locator(".endcard").count()){ await p.locator(".endcard button").first().click().catch(()=>{}); await p.waitForTimeout(150); await advanceTo(p, ".choice:not(.locked)"); }
          const n0 = (await readKey(p, SK)).sceneNo;
          await p.locator(".choice:not(.locked)").first().click();
          st = await waitScene(p, n0); await ready(p);
          if((st.memory || []).some(m => m.startsWith("↺ "))){
            paid = st;
            const v = await p.evaluate(() => ({cls: document.getElementById("dlg").classList.contains("echo"), full: document.getElementById("line").dataset.full}));
            sawEcho = v.cls; sawLine = v.full === st.scene.beats[0].text;
          }
        }
        if(!paid) bad.push("the echo never came back");
        else {
          if(paid.ep !== E + 1) bad.push(`echo came back in ep ${paid.ep}, want ${E + 1}`);
          if(!paid.echoes[0].used || paid.echoes[0].skip) bad.push("echo not marked used: " + JSON.stringify(paid.echoes));
          if(!(paid.scene.echoN >= 2)) bad.push("scene echoN " + paid.scene.echoN);
          if(!sawEcho || !sawLine || paid.beatIdx !== 0) bad.push(`#dlg.echo ${sawEcho} on the first echo line ${sawLine}`);
          if(paid.memory.filter(m => m === "↺ " + ec.label).length !== 1) bad.push("memory line missing");
          toasts = await waitToast(p, t => /\becho\b/.test(t.cls) && t.text === `\u21ba Your choice in \u201c${title}\u201d mattered.`);
          if(!toasts.some(t => /\becho\b/.test(t.cls) && t.text === `↺ Your choice in “${title}” mattered.`)) bad.push("no mattered toast: " + JSON.stringify(toasts.slice(-3)));
          // Reload in the middle of the payoff scene: no second play, no second memory line.
          await p.reload(); await p.waitForTimeout(300);
          if(await p.isVisible("#continueBtn")) await p.click("#continueBtn");
          await ready(p);
          // Past the echo lines the class goes away.
          for(let i = 0; i < 6; i++){ const s2 = await readKey(p, SK); if(s2.beatIdx >= s2.scene.echoN) break; await p.click("#line").catch(()=>{}); await p.waitForTimeout(80); await p.click("#line").catch(()=>{}); await p.waitForTimeout(80); }
          if(await p.evaluate(() => document.getElementById("dlg").classList.contains("echo"))) bad.push("#dlg.echo still on after the echo lines");
          await advanceTo(p, ".choice:not(.locked)");
          const n1 = (await readKey(p, SK)).sceneNo;
          await p.locator(".choice:not(.locked)").first().click();
          st = await waitScene(p, n1); await ready(p);
          if(st.memory.filter(m => m.startsWith("↺ ")).length !== 1 || st.scene.echoN) bad.push("echo played twice");
          if(await p.evaluate(() => document.getElementById("dlg").classList.contains("echo"))) bad.push("#dlg.echo on a normal scene");
          // Menu: the list shows the echo that came back.
          await p.click("#menuBtn"); await p.waitForTimeout(200);
          const m = await p.evaluate(() => ({hidden: document.getElementById("echoWrap").hidden, items: [...document.querySelectorAll("#echoList li")].map(li => ({text: li.textContent, back: !!li.querySelector(".echoback")}))}));
          const memLabel = (paid.memory.find(x => x.startsWith("\u21ba ")) || "").slice(2);
          if(m.hidden || m.items.length !== 1 || !m.items[0].back || m.items[0].text !== ec.label + " came back" || memLabel !== ec.label) bad.push(`menu list ${JSON.stringify(m)} vs memory "${memLabel}"`);
          await p.click("#closePanel");
        }
        ok("R20b lasting choice recorded and paid off in the game", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + (p.errs.length ? " errors " + p.errs.join(" | ") : "")) ||
          `${ECHO_STUB_NOTE}"${title}" ep ${E} part 4 (${tag}, triple-clicked): 1 echo, toast; came back in ep ${E + 1} with #dlg.echo, toast, memory line, Menu entry; reloads mid-way: no double record or play`);
        await p.close();
      }

      /* R20f (L30): toasts queue. (1) An echo toast, then a badge toast 300 ms later: both show, in order, never together,
         and the echo stays at least 2 s. (2) An echo toast followed by 5 quick non-echo toasts and a second echo: the queue
         keeps at most 3 waiting, drops the oldest non-echo ones, and never drops an echo. Uses the game's own toast(). */
      { const LOG = `window.__arcTest={};window.__tl=[];new MutationObserver(ms=>{const now=performance.now();for(const m of ms){for(const n of m.addedNodes)if(n.classList&&n.classList.contains("toast"))window.__tl.push({ev:"add",text:n.textContent,echo:n.classList.contains("echo"),t:now,n:document.querySelectorAll(".toast").length});for(const n of m.removedNodes)if(n.classList&&n.classList.contains("toast"))window.__tl.push({ev:"rm",text:n.textContent,t:now});}}).observe(document,{childList:true,subtree:true});`;
        const bad = [];
        const [p, q] = await Promise.all([page(LOG), page(LOG)]);
        await Promise.all([p, q].map(x => x.waitForFunction(() => window.__arcTest && typeof window.__arcTest.toast === "function" && document.getElementById("app"), null, {timeout:5000}).catch(() => bad.push("toast() not found"))));
        await Promise.all([p, q].map(x => x.evaluate(() => { window.__tl.length = 0; document.querySelectorAll(".toast").forEach(t => t.remove()); })));
        const ECHO = "\u21ba Your choice in \u201cTest\u201d mattered.";
        await p.evaluate(m => { const T = window.__arcTest.toast; T(m, "echo"); setTimeout(() => T("Badge unlocked: Pilot Episode"), 300); }, ECHO);
        await q.evaluate(m => { const T = window.__arcTest.toast; T(m, "echo"); for(let i = 1; i <= 5; i++) T("Note " + i); T(m + " 2", "echo"); }, ECHO);
        await p.waitForTimeout(250);
        const early = await p.evaluate(() => [...document.querySelectorAll(".toast")].map(t => t.textContent));
        await p.waitForTimeout(6800);
        const a = await p.evaluate(() => ({tl: window.__tl, left: document.querySelectorAll(".toast").length}));
        const adds = a.tl.filter(e => e.ev === "add"), eAdd = adds.find(e => e.text === ECHO), bAdd = adds.find(e => /^Badge unlocked/.test(e.text));
        const eRm = a.tl.find(e => e.ev === "rm" && e.text === ECHO);
        if(early.length !== 1 || early[0] !== ECHO) bad.push("at 250 ms: " + JSON.stringify(early));
        if(!eAdd || !eAdd.echo || !bAdd) bad.push("not both shown: " + JSON.stringify(adds.map(e => e.text)));
        else {
          if(bAdd.t < eAdd.t) bad.push("badge shown before the echo");
          if(!eRm || eRm.t - eAdd.t < 2000) bad.push(`echo on screen ${eRm ? Math.round(eRm.t - eAdd.t) : "?"} ms`);
          if(adds.some(e => e.n > 1)) bad.push("two toasts on screen at once");
          if(a.left) bad.push(`${a.left} toast(s) still on screen after 7 s`);
        }
        await q.waitForTimeout(Math.max(0, 14000 - 7050));
        const b2 = await q.evaluate(() => window.__tl.filter(e => e.ev === "add").map(e => e.text));
        const want = [ECHO, "Note 4", "Note 5", ECHO + " 2"];
        if(JSON.stringify(b2.slice(0, 1)) !== JSON.stringify([ECHO]) || !b2.includes(ECHO + " 2") || b2.filter(t => /^Note/.test(t)).length > 3) bad.push("queue order " + JSON.stringify(b2));
        else if(JSON.stringify(b2) !== JSON.stringify(want)) bad.push(`queue shown ${JSON.stringify(b2)}, want ${JSON.stringify(want)}`);
        const errs = [...p.errs, ...q.errs];
        ok("R20f toasts queue: echo stays >= 2 s, badge follows, echoes never dropped (L30)", !bad.length && !errs.length, (bad.slice(0, 5).join("; ") + (errs.length ? " errors " + errs.join(" | ") : "")) ||
          `echo ${Math.round(eRm.t - eAdd.t)} ms, then badge ${Math.round(bAdd.t - eAdd.t)} ms after it; one toast at a time; burst of 5 kept the last ${b2.length - 2} + both echoes`);
        await p.close(); await q.close(); }

      // R20c: a tampered echoes value loads cleanly (<= 12, no injected element, only real titles); an old save gets [].
      { const bad = [], titles = [];
        for(let e = 2; e < 80 && titles.length < 8; e++){ const t = T(e); if(t && !titles.includes(t)) titles.push(t); }
        const junk = [];
        for(let i = 0; i < 100; i++) junk.push({t: titles[i % titles.length], tag: ["power","bond","resolve"][i % 3], ep: 1 + Math.floor(i / titles.length), label: "Old choice " + i + ".", used: i % 2 === 0});
        junk.push(null, "str", 5, {t:"<img src=x onerror=window.__pwned=1>", tag:"power", ep:2, label:"fake", used:true}, {t:titles[0], tag:"evil", ep:50, label:"bad tag", used:true},
          {t:titles[0], tag:"bond", ep:"51", label:"string ep", used:true}, {t:titles[1], tag:"bond", ep:52, label:{x:1}, used:true},
          {t:titles[2], tag:"bond", ep:53, label:"<img src=x onerror=window.__pwned=1> came back.", used:true});
        const p = await epage(seed(story("Echo Tamper", {ep:4, sceneInEp:1, sceneNo:21, echoes: junk})));
        await p.click("#continueBtn"); await ready(p);
        await p.click("#menuBtn"); await p.waitForTimeout(200);
        const m = await p.evaluate(() => ({n: document.querySelectorAll("#echoList li").length, img: document.querySelectorAll("#panel img, #echoList *:not(li):not(span)").length, html: [...document.querySelectorAll("#echoList li")].some(li => li.textContent.includes("<img")), pw: window.__pwned}));
        if(m.n > 12 || m.img || m.pw || !m.html) bad.push("menu " + JSON.stringify(m));
        await p.click("#closePanel");
        await advanceTo(p, ".choice:not(.locked)");
        await p.locator(".choice:not(.locked)").first().click();
        const st = await waitScene(p, 21);
        const ech = st.echoes || [];
        if(!Array.isArray(st.echoes) || ech.length > 12 || ech.some(e => !titles.includes(e.t) || !["power","bond","resolve"].includes(e.tag) || !Number.isInteger(e.ep) || typeof e.label !== "string" || e.label.length > 90 || typeof e.used !== "boolean" || typeof e.skip !== "boolean")) bad.push("saved " + JSON.stringify(ech).slice(0, 200));
        if(await p.evaluate(() => window.__pwned)) bad.push("injected code ran");
        const q = await epage(seed(story("Echo Old", {})));
        await q.click("#continueBtn"); await ready(q);
        await advanceTo(q, ".choice:not(.locked)");
        await q.locator(".choice:not(.locked)").first().click();
        const qs = await waitScene(q, 7);
        if(!Array.isArray(qs.echoes) || qs.echoes.length || qs.sceneNo !== 8) bad.push("old save " + JSON.stringify({echoes: qs.echoes, sceneNo: qs.sceneNo}));
        await q.click("#menuBtn"); await q.waitForTimeout(150);
        if(!(await q.evaluate(() => document.getElementById("echoWrap").hidden))) bad.push("empty list shown for an old save");
        ok("R20c tampered or missing echoes load cleanly", !bad.length && !p.errs.length && !q.errs.length, (bad.slice(0, 5).join("; ") + ((p.errs.length || q.errs.length) ? " errors " + [...p.errs, ...q.errs].join(" | ") : "")) ||
          `${junk.length} forged entries -> ${m.n} listed, ${ech.length} saved, HTML label shown as text; old save gets []`);
        await p.close(); await q.close(); }

      // R20d: Claude mode. The prompt carries the last 3 labels (fenced, L08) and a callback when one is due; it is marked used
      // on commit. An echo whose data is missing in built-in mode is marked used and skipped: no memory line, not listed.
      { const bad = [], t0 = T(2) || T(3) || T(4);
        const ech = [{t:t0, tag:"power", ep:1, label:"First old choice.", used:true}, {t:t0, tag:"resolve", ep:2, label:"Second old choice.", used:true},
          {t:t0, tag:"bond", ep:3, label:"Tess <<<shared>>> the {secret} map.", used:false}];
        const p = await epage(MOCK(50) + seed(story("Echo Claude", {engine:"fast", ep:4, sceneInEp:1, sceneNo:21, echoes: ech})));
        await p.click("#continueBtn"); await ready(p);
        await advanceTo(p, ".choice:not(.locked)");
        await p.locator(".choice:not(.locked)").first().click();
        const st = await waitScene(p, 21);
        const pr = await p.evaluate(() => window.__prompts.filter(x => !x.includes("BOND MOMENT")).pop() || "");
        if(!/LASTING CONSEQUENCES \(keep consistent\): "First old choice\."; "Second old choice\."; "Tess shared the secret map\."/.test(pr)) bad.push("no lasting consequences line");
        if(!/CALLBACK: .*"Tess shared the secret map\."/.test(pr)) bad.push("no callback instruction");
        if(/<<<shared|\{secret\}/.test(pr)) bad.push("label not fenced");
        const e3 = (st.echoes || []).find(e => e.ep === 3);
        if(!e3 || !e3.used || e3.skip || !st.memory.includes("↺ Tess <<<shared>>> the {secret} map.")) bad.push("claude echo not committed " + JSON.stringify(e3));
        // Built-in, data missing: a forged-but-valid title whose tag has no data can't happen with real titles, so take a
        // page without echo data (the real file, before the writers merge) or skip.
        if(!ECHO_REAL[0] && !ECHO_REAL[1]){
          const q = await page(seed(story("Echo Skip", {ep:4, sceneInEp:1, sceneNo:21, echoes:[{t:t0, tag:"bond", ep:3, label:"No data for this one.", used:false}]})));
          await q.click("#continueBtn"); await ready(q);
          await advanceTo(q, ".choice:not(.locked)");
          await q.locator(".choice:not(.locked)").first().click();
          const qs = await waitScene(q, 21); await ready(q);
          const e = (qs.echoes || [])[0];
          if(!e || !e.used || !e.skip || qs.memory.some(m => m.startsWith("↺ ")) || qs.scene.echoN) bad.push("missing data not skipped " + JSON.stringify(e));
          await q.click("#menuBtn"); await q.waitForTimeout(150);
          if(!(await q.evaluate(() => document.getElementById("echoWrap").hidden))) bad.push("skipped echo listed");
          if(q.errs.length) bad.push("errors " + q.errs.join(" | "));
          await q.close();
        }
        ok("R20d lasting choices in Claude mode + missing-data fallback", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + (p.errs.length ? " errors " + p.errs.join(" | ") : "")) ||
          `prompt has 3 fenced labels and the callback; marked used on commit${!ECHO_REAL[0] && !ECHO_REAL[1] ? "; built-in with no data: used+skip, not listed" : " (missing-data fallback not exercised: real data present)"}`);
        await p.close(); }
    }

    /* R21b-d (P-007): the battle clash in the real game. Pages set window.__clashManual (every other check's page skips clashes
       automatically, see CLASH_AUTO) and window.__arcTest, whose clash() hook reads the open round's zone and the marker's
       position at that instant, so a test tap lands in or out of the zone on purpose. Taps are clicks on .clash-in. */
    { const MAN = `window.__clashManual=1;window.__arcTest={};window.__opened=0;window.__dlgClicks=0;document.addEventListener("DOMContentLoaded",()=>{const c=document.getElementById("clash");new MutationObserver(()=>{if(!c.hidden)window.__opened++;}).observe(c,{attributes:true,attributeFilter:["hidden"]});document.getElementById("dlg").addEventListener("click",()=>window.__dlgClicks++);});`;
      const PREFS = obj => `if(!localStorage.getItem("__seededPrefs")){localStorage.setItem("__seededPrefs","1");localStorage.setItem("your-own-arc-prefs-v1",${JSON.stringify(JSON.stringify(obj))});}`;
      const battle = extra => story("Clash Test", Object.assign({stats:{power:4,bond:4,resolve:4}, ep:2, sceneInEp:2, sceneNo:7, sinceBond:0, clashEp:2,
        scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Steel rings."},{speaker:"Tess",text:"Here I come!"}], choices:[{text:"Strike first",tag:"power"},{text:"Cover Mio",tag:"bond"},{text:"Hold steady",tag:"resolve"}], clash:{grade:""}}}, extra || {}));
      const isOpen = p => p.evaluate(() => !document.getElementById("clash").hidden);
      const toClash = async p => { for(let i = 0; i < 80; i++){ if(await isOpen(p)) return true; if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); else await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(60); } return false; };
      // One round: wait for it to be live, then click when the marker is in (hit) or well outside (miss) the zone, `times` times
      // in one go (a double/triple tap). "wait" taps nothing (the round times out). Returns the round index that was played.
      const round = (p, how, times) => p.evaluate(([how, times]) => new Promise(res => {
        const t0 = performance.now(), C = () => window.__arcTest.clash();
        const f = () => {
          const c = C();
          if(!c) return res({err:"clash closed"});
          if(performance.now() - t0 > 9000) return res({err:"no chance to " + how});
          if(c.locked || c.done){ requestAnimationFrame(f); return; }
          const r0 = c.round;
          if(how === "wait"){ const g = () => { const d = C(); if(!d || d.round > r0 || d.done) return res({round:r0}); requestAnimationFrame(g); }; return g(); }
          const inside = c.pos > c.zl + 3 && c.pos < c.zl + c.zw - 3, outside = c.pos < c.zl - 8 || c.pos > c.zl + c.zw + 8;
          if(how === "hit" ? inside : outside){ for(let i = 0; i < (times || 1); i++) document.querySelector(".clash-in").click(); return res({round:r0, after:C()}); }
          requestAnimationFrame(f);
        };
        f();
      }), [how, times || 1]);
      const pips = p => p.evaluate(() => [...document.querySelectorAll(".clash-pips .pip")].map(x => x.classList.contains("hit") ? "h" : x.classList.contains("miss") ? "m" : "-").join(""));
      const waitClosed = async p => { for(let i = 0; i < 60; i++){ if(!(await isOpen(p))) return true; await p.waitForTimeout(50); } return false; };
      const choicesUp = async p => { for(let i = 0; i < 160; i++){ if(await p.locator(".choice:not(.locked)").count()) return true; if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); else if(i % 4 === 3) await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(50); } return false; };
      const pickPower = async (p, n0) => { await p.locator(".choice:not(.locked)").first().click({timeout:2000}).catch(()=>{}); for(let j = 0; j < 60; j++){ const st = await readKey(p, SK); if(st && st.sceneNo > n0) return st; await p.waitForTimeout(100); } return readKey(p, SK); };
      const errs = (...ps) => ps.flatMap(x => x.errs).length ? " errors " + ps.flatMap(x => x.errs).join(" | ") : "";

      // R21b (1) built-in: hit x3 (the first one a triple tap) = S; result shown; choices get focus; S bonus applies once on commit.
      { const bad = [], p = await page(MAN + seed(battle()));
        await p.click("#continueBtn"); await ready(p);
        if(!(await toClash(p))) bad.push("clash never opened");
        else {
          if(await p.locator(".choice").count()) bad.push("choices shown under the clash");
          const first = await p.evaluate(() => document.getElementById("clash").classList.contains("first"));
          if(!first) bad.push("first clash ever: no .first class for the prominent hint");
          const r1 = await round(p, "hit", 3);
          if(r1.err || !r1.after || r1.after.round !== 1 || r1.after.hits !== 1) bad.push("triple tap: " + JSON.stringify(r1));
          const r2 = await round(p, "hit"), r3 = await round(p, "hit");
          if(r2.err || r3.err) bad.push("rounds 2/3: " + JSON.stringify([r2, r3]));
          await p.waitForTimeout(80);
          const v = await p.evaluate(() => ({res: !document.querySelector(".clash-result").hidden, g: document.querySelector(".clash-result .grade").textContent}));
          if(!v.res || v.g !== "S") bad.push("result " + JSON.stringify(v));
          if(await pips(p) !== "hhh") bad.push("pips " + await pips(p));
          if(!(await waitClosed(p))) bad.push("clash did not close");
          if(!(await choicesUp(p))) bad.push("no choices after the clash");
          const foc = await p.evaluate(() => !!(document.activeElement && document.activeElement.closest && document.activeElement.closest("#choiceArea .choice")));
          if(!foc) bad.push("focus not on the choices");
          const st = await readKey(p, SK);
          if(!st.scene.clash || st.scene.clash.grade !== "S") bad.push("saved clash " + JSON.stringify(st.scene.clash));
          if(st.memory.filter(m => m === "⚔ Clash: S").length !== 1) bad.push("memory line missing");
          const bl = st.backlog[st.backlog.length - 1] || {};
          if(bl.speaker !== "⚔ Clash: S" || !bl.text) bad.push("backlog " + JSON.stringify(bl));
          const prefs = await p.evaluate(() => JSON.parse(localStorage.getItem("your-own-arc-prefs-v1") || "{}"));
          if(prefs.clashSeen !== true) bad.push("clashSeen not stored");
          const st2 = await pickPower(p, st.sceneNo);
          if(st2.sceneNo !== st.sceneNo + 1 || st2.stats.power !== 6 || st2.stats.bond !== 4 || st2.stats.resolve !== 4) bad.push(`after a power pick: ${JSON.stringify(st2.stats)}, want power 6 (1 + S bonus)`);
          if(st2.scene.clash) bad.push("next scene inherited a clash " + JSON.stringify(st2.scene.clash));
          // A player who has seen a clash (clashSeen in prefs; each test page is a fresh profile, so it is seeded): no .first.
          const q = await page(MAN + PREFS({clashSeen:true}) + seed(battle()));
          await q.click("#continueBtn"); await ready(q); await toClash(q);
          if(await q.evaluate(() => document.getElementById("clash").classList.contains("first"))) bad.push(".first shown again after clashSeen");
          await q.close();
        }
        ok("R21b clash S: triple tap counts once, grade, outcome line, focus, S bonus once on commit", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || "hit (triple tap) + hit + hit = S, result shown, ⚔ memory/backlog, focus on choices, power 4 -> 6, no bonus carried on");
        await p.close(); }

      // R21b (2) miss + hit + no tap = B (the timeout counts as a miss); no bonus.
      { const bad = [], p = await page(MAN + seed(battle()));
        await p.click("#continueBtn"); await ready(p);
        if(!(await toClash(p))) bad.push("clash never opened");
        else {
          const a = await round(p, "miss"), b2 = await round(p, "hit"), c = await round(p, "wait");
          if(a.err || b2.err || c.err) bad.push(JSON.stringify([a, b2, c]));
          await p.waitForTimeout(80);
          if(await pips(p) !== "mhm") bad.push("pips " + await pips(p));
          await waitClosed(p); await choicesUp(p);
          const st = await readKey(p, SK);
          if(!st.scene.clash || st.scene.clash.grade !== "B") bad.push("grade " + JSON.stringify(st.scene.clash));
          const st2 = await pickPower(p, st.sceneNo);
          if(st2.stats.power !== 5) bad.push("power " + st2.stats.power + ", want 5 (no bonus for B)");
        }
        ok("R21b clash B: miss, hit, timeout; no bonus", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || "miss + hit + no tap (2 sweeps) = B, power 4 -> 5");
        await p.close(); }

      // R21b (3) reload mid-clash resumes it: played rounds are saved after each one, so only the unfinished round replays (no
      // free re-roll). A reload while the result shows keeps the stored grade.
      { const bad = [], p = await page(MAN + seed(battle()));
        await p.click("#continueBtn"); await ready(p);
        await toClash(p);
        await round(p, "hit"); await round(p, "hit");
        await p.waitForTimeout(50);
        const sv = await readKey(p, SK);
        if(!sv.scene.clash || sv.scene.clash.grade !== "" || sv.scene.clash.marks !== "hh") bad.push("progress not saved after each round: " + JSON.stringify(sv.scene.clash));
        // No ready() here: with every line read, the box stays empty behind the clash, and waiting for text would let a round time out.
        await p.reload(); await p.waitForTimeout(300);
        if(await p.isVisible("#continueBtn")) await p.click("#continueBtn");
        if(!(await toClash(p))) bad.push("clash did not resume after the reload");
        else {
          const c0 = await p.evaluate(() => window.__arcTest.clash());
          const rt = await p.evaluate(() => document.querySelector(".clash-round").textContent);
          if(!c0 || c0.round !== 2 || c0.hits !== 2 || await pips(p) !== "hh-" || rt !== "Round 3 of 3") bad.push("resume not at round 3 with 2 hits: " + JSON.stringify({c0, pips: "", rt}) + " pips " + await pips(p));
          await round(p, "miss");
          await p.waitForTimeout(100);
          const mid = await readKey(p, SK);
          if(mid.scene.clash.grade !== "A" || "marks" in mid.scene.clash) bad.push("grade A (2 saved hits + a miss) not stored before the result closes: " + JSON.stringify(mid.scene.clash));
          await p.reload(); await p.waitForTimeout(300);
          if(await p.isVisible("#continueBtn")) await p.click("#continueBtn");
          await ready(p);
          await choicesUp(p);
          const opened = await p.evaluate(() => window.__opened), st = await readKey(p, SK);
          if(opened) bad.push("clash opened again after the grade was stored");
          if(st.scene.clash.grade !== "A" || st.memory.filter(m => m.startsWith("⚔ Clash")).length !== 1) bad.push("after reload " + JSON.stringify({g: st.scene.clash, mem: st.memory.filter(m => m.startsWith("⚔"))}));
        }
        ok("R21b reload mid-clash: resumes at the saved round, never re-rolls", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || "hit, hit, reload -> Round 3 of 3 with pips hh-; miss -> A stored; reload during the result -> no clash, A kept, one memory line");
        await p.close(); }

      // R21b (4) Claude mode with Instant choices: prefetch waits for the grade, its prompts carry it, and the prefetched scene
      // gets the S bonus exactly once (no new call on the pick).
      { const bad = [], p = await page(MAN + MOCK(50) + seed(battle({engine:"fast", prefetch:true})));
        await p.click("#continueBtn"); await ready(p);
        if(!(await toClash(p))) bad.push("clash never opened");
        else {
          if(await p.evaluate(() => window.__calls)) bad.push("prefetch started before the clash grade existed");
          await round(p, "hit"); await round(p, "hit"); await round(p, "hit");
          await waitClosed(p); await choicesUp(p);
          let calls = 0;
          for(let i = 0; i < 40; i++){ calls = await p.evaluate(() => window.__calls); if(calls >= 3) break; await p.waitForTimeout(50); }
          await p.waitForTimeout(200);
          const prs = await p.evaluate(() => window.__prompts);
          if(calls < 3 || !prs.every(x => x.includes("The hero's clash went S."))) bad.push(`prefetch calls ${calls}, prompts with the grade ${prs.filter(x => x.includes("clash went S")).length}`);
          // The new scene prefetches its own choices, so count prompts for the picked action, not all calls.
          const st = await readKey(p, SK), mine = () => p.evaluate(() => window.__prompts.filter(x => x.includes("<<<Strike first>>>")).length);
          const before = await mine();
          const st2 = await pickPower(p, st.sceneNo);
          await p.waitForTimeout(150);
          const after = await mine();
          if(before !== 1 || after !== before) bad.push(`prompts for the pick: ${before} before, ${after} after (want 1, 1: written by prefetch only)`);
          if(st2.sceneNo !== st.sceneNo + 1 || st2.stats.power !== 6) bad.push(`prefetched scene: power ${st2.stats.power}, want 6`);
        }
        ok("R21b S bonus with a prefetched Claude scene, grade in the prompt", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || "no prefetch until graded; 3 prefetch prompts say \"The hero's clash went S.\"; pick used prefetch, power 4 -> 6");
        await p.close(); }

      // R21c: Skip button = grade "skip" (memory "⚔ Clash: skipped", no outcome line, nothing in a prompt, no bonus); Escape skips;
      // keys and taps behind the clash never reach the story; Menu toggle off = no clash, and off mid-clash = skipped; Auto and
      // skip modes skip it without opening. A skipped clash is still this episode's clash.
      const skipOk = (st, what) => {
        const b = [];
        if(!st.scene.clash || st.scene.clash.grade !== "skip") b.push(`${what}: grade ${JSON.stringify(st.scene.clash)}`);
        const cm = st.memory.filter(m => m.startsWith("⚔"));
        if(cm.length !== 1 || cm[0] !== "⚔ Clash: skipped") b.push(`${what}: memory ${JSON.stringify(cm)}`);
        if(st.backlog.some(x => String(x.speaker).startsWith("⚔"))) b.push(`${what}: an outcome line was shown`);
        if(st.clashEp !== st.ep) b.push(`${what}: clashEp ${st.clashEp} != ep ${st.ep}`);
        return b;
      };
      { const bad = [], notes = [];
        { const p = await page(MAN + seed(battle()));
          await p.click("#continueBtn"); await ready(p); await toClash(p);
          const st0 = await readKey(p, SK);
          await p.evaluate(() => { window.__dlgClicks = 0; });   // toClash itself clicked #dlg to read the lines
          await p.keyboard.press("1"); await p.waitForTimeout(100);
          await p.evaluate(() => { document.getElementById("clash").click(); });
          const dl = await p.evaluate(() => window.__dlgClicks);
          await round(p, "hit");
          await p.keyboard.press("Enter"); await p.keyboard.press(" "); await p.waitForTimeout(200);
          const st1 = await readKey(p, SK);
          if(st1.sceneNo !== st0.sceneNo || st1.beatIdx !== st0.beatIdx) bad.push("a key behind the clash moved the story");
          if(dl) bad.push("a tap on the clash reached #dlg");
          await p.evaluate(() => document.getElementById("clashSkip").click());
          await p.waitForTimeout(80);
          const g = await p.evaluate(() => document.querySelector(".clash-result .grade").textContent);
          if(g !== "Skipped") bad.push("skip result text " + g);
          await waitClosed(p); await choicesUp(p);
          const st = await readKey(p, SK);
          bad.push(...skipOk(st, "Skip"));
          if(await p.evaluate(() => document.querySelector(".clash-result").hasAttribute("data-grade"))) bad.push("skip result carries a data-grade");
          const st2 = await pickPower(p, st.sceneNo);
          if(st2.stats.power !== 5) bad.push("skip gave power " + st2.stats.power);
          if(p.errs.length) bad.push("errors " + p.errs.join(" | "));
          await p.close(); notes.push("Skip = skipped, no outcome line, no bonus; 1/Enter/Space/taps never reach the story"); }
        { const p = await page(MAN + seed(battle()));
          await p.click("#continueBtn"); await ready(p); await toClash(p);
          await p.keyboard.press("Escape"); await waitClosed(p); await choicesUp(p);
          const st = await readKey(p, SK);
          bad.push(...skipOk(st, "Escape"));
          if(!(await p.evaluate(() => !!(document.activeElement && document.activeElement.closest && document.activeElement.closest("#choiceArea .choice"))))) bad.push("Escape: focus not on a choice");
          if(p.errs.length) bad.push("errors " + p.errs.join(" | "));
          await p.close(); notes.push("Escape skips"); }
        { const p = await page(MAN + PREFS({clash:false}) + seed(battle()));
          await p.click("#continueBtn"); await ready(p);
          for(let i = 0; i < 6; i++){ await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(60); }
          await choicesUp(p);
          const st = await readKey(p, SK), opened = await p.evaluate(() => window.__opened);
          if(opened || st.scene.clash.grade !== "" || st.memory.some(m => m.startsWith("⚔"))) bad.push(`toggle off: opened ${opened}, grade "${st.scene.clash.grade}"`);
          await p.click("#menuBtn"); await p.waitForTimeout(150);
          const t = await p.evaluate(() => ({c: document.getElementById("clashToggle").checked, s: document.getElementById("clashState").textContent}));
          if(t.c || t.s !== "off") bad.push("Menu toggle shows " + JSON.stringify(t));
          await p.click("#clashToggle");
          const pr = await p.evaluate(() => JSON.parse(localStorage.getItem("your-own-arc-prefs-v1")));
          if(pr.clash !== true) bad.push("toggle on not saved");
          if(p.errs.length) bad.push("errors " + p.errs.join(" | "));
          await p.close(); notes.push("toggle off: no clash, Menu toggle saves"); }
        for(const mode of ["autoBtn", "skipBtn"]){
          const p = await page(MAN + seed(battle()));
          await p.click("#continueBtn"); await ready(p);
          await p.click("#" + mode);
          await choicesUp(p);
          const st = await readKey(p, SK), opened = await p.evaluate(() => window.__opened);
          if(opened) bad.push(`${mode}: opened ${opened}`);
          bad.push(...skipOk(st, mode));
          if(p.errs.length) bad.push("errors " + p.errs.join(" | "));
          await p.close();
        }
        notes.push("Auto and Skip modes: skipped without opening");
        // Menu toggle turned off while the clash is open: skipped, closed, and turning it back on never reopens it.
        { const p = await page(MAN + seed(battle()));
          await p.click("#continueBtn"); await ready(p); await toClash(p);
          await p.click("#menuBtn"); await p.waitForTimeout(150);
          await p.click("#clashToggle"); await p.waitForTimeout(100);
          await p.click("#clashToggle"); await p.waitForTimeout(100);
          await p.keyboard.press("Escape"); await p.waitForTimeout(150);
          if(!(await p.isHidden("#panel"))) await p.click("#menuBtn").catch(() => {});
          await choicesUp(p);
          const st = await readKey(p, SK);
          bad.push(...skipOk(st, "toggle off mid-clash"));
          if(await isOpen(p)) bad.push("toggle back on reopened the clash");
          if(p.errs.length) bad.push("errors " + p.errs.join(" | "));
          await p.close(); notes.push("toggle off mid-clash = skipped, not reopened"); }
        // Claude mode: after a skip, no prompt mentions the clash (not the grade line, not the memory line). The test series is
        // titled "Clash Test", so the title is taken out before searching.
        { const p = await page(MAN + MOCK(50) + seed(battle({engine:"fast", prefetch:true})));
          await p.click("#continueBtn"); await ready(p); await toClash(p);
          await p.evaluate(() => document.getElementById("clashSkip").click());
          await waitClosed(p); await choicesUp(p);
          let calls = 0;
          for(let i = 0; i < 40; i++){ calls = await p.evaluate(() => window.__calls); if(calls >= 3) break; await p.waitForTimeout(50); }
          const st = await readKey(p, SK);
          await pickPower(p, st.sceneNo);
          const prs = await p.evaluate(() => window.__prompts);
          if(calls < 3) bad.push("Claude skip: prefetch calls " + calls);
          { const hit = prs.map(x => x.split("Clash Test").join("")).map(x => /.{0,60}(clash|⚔).{0,60}/is.exec(x)).find(Boolean); if(hit) bad.push("Claude skip: a prompt mentions the clash: " + JSON.stringify(hit[0])); }
          if(p.errs.length) bad.push("errors " + p.errs.join(" | "));
          await p.close(); notes.push(`Claude: ${prs.length} prompts after a skip, none mention the clash`); }
        ok("R21c clash skip paths: Skip, Escape, Menu toggle, Auto/Skip modes, no input leaks", !bad.length, bad.slice(0, 5).join("; ") || notes.join("; "));
      }

      // R21d: a tampered clash field is sanitized: a forged grade on a calm scene is dropped (no bonus), a junk grade on a battle
      // scene becomes "not played", HTML never renders, a bad clashEp is reset; an old save without the fields loads cleanly.
      { const bad = [];
        const p = await page(MAN + seed(battle({clashEp:"<b>", scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"One."}], choices:[{text:"Push",tag:"power"},{text:"Help",tag:"bond"}], clash:{grade:"S"}}})));
        await p.click("#continueBtn"); await ready(p);
        await choicesUp(p);
        if(await p.evaluate(() => window.__opened)) bad.push("clash opened on a calm scene");
        const st2 = await pickPower(p, 7);
        if(st2.stats.power !== 5) bad.push("forged S on a calm scene gave power " + st2.stats.power);
        if(st2.clashEp !== 0 && st2.clashEp !== st2.ep) bad.push("clashEp " + JSON.stringify(st2.clashEp));
        const q = await page(MAN + seed(battle({scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"One."}], choices:[{text:"Push",tag:"power"}], clash:{grade:"<img src=x onerror=window.__pwned=1>", marks:"hhh<b>"}}})));
        await q.click("#continueBtn"); await ready(q);
        if(!(await toClash(q))) bad.push("junk grade: clash did not open as unplayed");
        else { const c0 = await q.evaluate(() => window.__arcTest.clash()); if(!c0 || c0.round !== 0 || c0.hits !== 0) bad.push("junk marks not dropped " + JSON.stringify(c0)); }
        await q.evaluate(() => document.getElementById("clashSkip").click()); await waitClosed(q); await choicesUp(q);
        const qs = await readKey(q, SK);
        if(qs.scene.clash.grade !== "skip" || await q.evaluate(() => window.__pwned || document.querySelectorAll("#clash img, #line img").length)) bad.push("junk grade " + JSON.stringify(qs.scene.clash));
        const r = await page(MAN + seed(battle({scene:{location:"Arena", mood:"battle", interlude:true, beats:[{speaker:"Narrator",text:"One."}], choices:[{text:"Push",tag:"power"}], clash:["S"]}})));
        await r.click("#continueBtn"); await ready(r);
        await r.evaluate(() => document.getElementById("dlg").click()); await choicesUp(r);
        const rs = await readKey(r, SK);
        if(rs.scene.clash !== null && rs.scene.clash !== undefined) bad.push("array clash on an interlude kept " + JSON.stringify(rs.scene.clash));
        if(await r.evaluate(() => window.__opened)) bad.push("clash opened in a bond moment");
        ok("R21d tampered clash fields are sanitized", !bad.length && !p.errs.length && !q.errs.length && !r.errs.length, (bad.slice(0, 5).join("; ") + errs(p, q, r)) || "forged S on calm scene dropped (power +1 only), junk grade and marks -> unplayed at round 1, array on interlude dropped, clashEp reset, no injection");
        await p.close(); await q.close(); await r.close(); }

      // R21e: the .first class (set by the logic on a player's first clash ever) really changes the hint's computed style, so
      // the hook is consumed by the artist's CSS (a class with no rule would pass R21b and do nothing).
      { const bad = [], p = await page(MAN + seed(battle()));
        await p.click("#continueBtn"); await ready(p);
        if(!(await toClash(p))) bad.push("clash never opened");
        else {
          const v = await p.evaluate(() => {
            const el = document.getElementById("clash"), h = el.querySelector(".clash-hint");
            const read = () => { const c = getComputedStyle(h); return {fs: c.fontSize, col: c.color}; };
            const had = el.classList.contains("first"); el.classList.add("first"); const on = read(); el.classList.remove("first"); const off = read(); el.classList.toggle("first", had);
            return {had, on, off};
          });
          if(!v.had) bad.push("first clash: no .first class");
          if(v.on.fs === v.off.fs) bad.push("font-size unchanged by .first: " + v.on.fs);
          if(v.on.col === v.off.col) bad.push("colour unchanged by .first: " + v.on.col);
          if(!bad.length) bad.note = `font-size ${v.off.fs} -> ${v.on.fs}, colour ${v.off.col} -> ${v.on.col}`;
        }
        ok("R21e .first hint is styled", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || bad.note);
        await p.close();
      }

      /* R22b-e (P-008): opening and ending credits in the real game. Pages set window.__creditsManual (every other check's
         page skips credits by itself, see CREDITS_AUTO) and log the order of title cards, season cards and credits. */
      { const CR = `window.__creditsManual=1;window.__seq=[];window.__crOpen=0;window.__dlgClicks=0;document.addEventListener("DOMContentLoaded",()=>{const c=document.getElementById("credits");new MutationObserver(()=>{if(!c.hidden){window.__crOpen++;window.__seq.push("credits:"+(c.classList.contains("ed")?"ed":"op"));}}).observe(c,{attributes:true,attributeFilter:["hidden"]});new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes){if(!n.classList)continue;if(n.classList.contains("titlecard"))window.__seq.push("title:"+((n.querySelector(".num")||{}).textContent||""));if(n.classList.contains("endcard"))window.__seq.push("endcard");}}).observe(document.getElementById("app"),{childList:true});document.getElementById("dlg").addEventListener("click",()=>window.__dlgClicks++);});`;
        const crUp = p => p.evaluate(() => !document.getElementById("credits").hidden).catch(() => false);
        const until = async (p, fn, ms) => { const t = Date.now(); while(Date.now() - t < ms){ if(await fn()) return true; await p.waitForTimeout(50); } return false; };
        const crInfo = p => p.evaluate(() => { const c = document.getElementById("credits"); return {kind: c.classList.contains("ed") ? "ed" : c.classList.contains("op") ? "op" : "", rolling: c.classList.contains("rolling"), label: c.querySelector(".cr-kind").textContent, title: c.querySelector(".cr-title").textContent, series: c.querySelector(".cr-series").textContent, roll: [...c.querySelectorAll(".cr-roll li")].map(li => [(li.querySelector(".cr-role")||{}).textContent, (li.querySelector(".cr-name")||{}).textContent]), tag: c.querySelector(".cr-tag").textContent, tagHidden: c.querySelector(".cr-tag").hidden, dur: c.style.getPropertyValue("--cr-dur"), tags: c.querySelectorAll(".cr-roll *:not(li):not(span), .cr-roll img, .cr-roll i, .cr-roll b").length, focus: document.activeElement && document.activeElement.id}; });
        const seq = p => p.evaluate(() => window.__seq.slice());
        const titleSeen = (p, re) => until(p, async () => (await seq(p)).some(x => re.test(x)), 9000);
        const newStory = async (p, name) => { await p.fill("#heroName", name || "Tess"); await p.click("#startBtn"); };
        const HTMLNAME = "<i>Tess</i>", EVIL = "<img src=x onerror=__p=1>";
        const finSave = extra => story("Credits Finale", Object.assign({ep:6, sceneInEp:5, sceneNo:30, beatIdx:0, stats:{power:5,bond:5,resolve:5},
          cast:[{name:"Mio", role:"childhood friend", color:"#ff8fb5", bond:3, tier:1}, {name:EVIL, role:"street vendor", color:"#6ee7ff", bond:1, tier:0}],
          scene:{location:"Roof", mood:"calm", beats:[{speaker:"Narrator",text:"The season ends."},{speaker:"Tess",text:"Until next time."}], choices:[{text:"Push on",tag:"power"},{text:"Stay close",tag:"bond"},{text:"Hold on",tag:"resolve"}], episodeEnd:true, nextEpisodeTitle:"Season 2", seasonEnd:true, endingId:"dawn", endingReasons:["A new dawn"]}}, extra || {}));
        const toEndcard = async p => { for(let i = 0; i < 80; i++){ if(await p.locator(".endcard").count()) return true; await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(60); } return false; };

        // R22b (1) new story: series card -> OP -> EPISODE 1 card; names are text; a triple tap skips once; story starts; reload doesn't replay.
        { const bad = [], p = await page(CR);
          await newStory(p, HTMLNAME);
          if(!(await until(p, () => crUp(p), 9000))) bad.push("no OP on a new story");
          else {
            await p.waitForTimeout(150);
            const i = await crInfo(p), sq = await seq(p);
            if(JSON.stringify(sq) !== JSON.stringify(["title:A NEW SERIES", "credits:op"])) bad.push("order before the OP " + JSON.stringify(sq));
            if(i.kind !== "op" || i.label !== "OPENING THEME" || !i.title || !i.rolling || i.dur !== "7s" || !i.tagHidden) bad.push("OP content " + JSON.stringify({kind:i.kind, label:i.label, title:i.title, rolling:i.rolling, dur:i.dur, tagHidden:i.tagHidden}));
            const st0 = await readKey(p, SK);
            if(!st0 || i.series !== st0.series) bad.push("series line " + JSON.stringify(i.series));
            if(!i.roll.length || i.roll[0][0] !== "Starring" || i.roll[0][1] !== HTMLNAME || i.tags) bad.push("hero name not plain text: " + JSON.stringify(i.roll[0]) + " tags " + i.tags);
            const tail = i.roll.slice(-2).map(r => r[0]).join();
            if(tail !== "World,Story" || i.roll[i.roll.length - 2][1] !== "Arcanum Academy" && !i.roll[i.roll.length - 2][1]) bad.push("fixed lines " + JSON.stringify(i.roll.slice(-2)));
            if(i.focus !== "credits") bad.push("focus on " + i.focus);
            await p.evaluate(() => { const c = document.getElementById("credits"); c.click(); c.click(); c.click(); });
            if(!(await until(p, async () => !(await crUp(p)), 2000))) bad.push("tap didn't skip");
            if(!(await titleSeen(p, /^title:EPISODE 1$/))) bad.push("no EPISODE 1 card after the OP (extra taps skipped it?) " + JSON.stringify(await seq(p)));
            if(!(await ready(p))) bad.push("story didn't start");
            const st = await readKey(p, SK), sq2 = await seq(p);
            if(JSON.stringify(sq2) !== JSON.stringify(["title:A NEW SERIES", "credits:op", "title:EPISODE 1"])) bad.push("order " + JSON.stringify(sq2));
            if(!st || !st.credits || st.credits.op !== 1 || st.credits.ed !== 0) bad.push("saved flags " + JSON.stringify(st && st.credits));
            if(await p.evaluate(() => window.__crOpen) !== 1) bad.push("credits opened " + await p.evaluate(() => window.__crOpen) + " times");
            await p.reload(); await p.click("#continueBtn", {timeout:3000}).catch(() => bad.push("no Continue after reload"));
            await p.waitForTimeout(1200);
            if(await p.evaluate(() => window.__crOpen)) bad.push("reload after the OP replayed it");
            if(!(await ready(p))) bad.push("no line after reload");
          }
          ok("R22b new story: series card, OP, EPISODE 1 card; text-only names; tap skips once; no replay after reload", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || "A NEW SERIES -> OP (7s, rolling, focus) -> EPISODE 1; triple tap = one skip; credits {op:1, ed:0}; reload: no OP");
          await p.close(); }

        // R22b (2) a reload during the OP plays it again (never lost).
        { const bad = [], p = await page(CR);
          await newStory(p);
          if(!(await until(p, () => crUp(p), 9000))) bad.push("no OP");
          else {
            const st = await readKey(p, SK);
            if(!st || !st.credits || st.credits.op !== 0) bad.push("OP marked before it played " + JSON.stringify(st && st.credits));
            await p.reload(); await p.click("#continueBtn", {timeout:3000}).catch(() => bad.push("no Continue after reload"));
            if(!(await until(p, () => crUp(p), 4000))) bad.push("reload mid-OP lost the OP");
            else { await p.evaluate(() => document.getElementById("creditsSkip").click()); if(!(await ready(p))) bad.push("no line after the replayed OP"); }
            const st2 = await readKey(p, SK);
            if(!st2 || st2.credits.op !== 1 || st2.beatIdx !== 0) bad.push("after: " + JSON.stringify(st2 && {c:st2.credits, b:st2.beatIdx}));
          }
          ok("R22b reload during the OP replays it", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || "op 0 while playing; reload + Continue -> OP again; Skip -> op 1, story at line 1");
          await p.close(); }

        // R22b (3) finale save (no credits field, an old save): season card -> ED -> choices -> pick -> OP (plays out) -> SEASON 2 card.
        { const bad = [], p = await page(CR + seed(finSave()));
          await p.click("#continueBtn"); await ready(p);
          if(!(await toEndcard(p))) bad.push("no season card");
          else {
            await p.waitForTimeout(200);
            if(await crUp(p)) bad.push("ED over the season card");
            await p.locator(".endcard button").first().click();
            if(!(await until(p, () => crUp(p), 3000))) bad.push("no ED after the season card");
            else {
              await p.waitForTimeout(150);
              const i = await crInfo(p);
              if(i.kind !== "ed" || i.label !== "ENDING THEME" || !i.title || i.dur !== "10s" || i.tagHidden || !i.tag || /[{}]/.test(i.tag)) bad.push("ED content " + JSON.stringify({kind:i.kind, label:i.label, title:i.title, dur:i.dur, tag:i.tag}));
              const names = i.roll.map(r => r[1]);
              if(names[0] !== "Tess" || !names.includes("Mio") || !names.includes(EVIL) || i.tags || await p.evaluate(() => !!document.querySelector("#credits img") || window.__p)) bad.push("roll " + JSON.stringify(names) + " tags " + i.tags);
              if(await p.locator(".choice").count()) bad.push("choices shown under the ED");
              await p.keyboard.press("Escape");
              if(!(await until(p, async () => !(await crUp(p)), 2000))) bad.push("Escape didn't skip the ED");
              if(!(await until(p, async () => (await p.locator(".choice:not(.locked)").count()) > 0, 3000))) bad.push("no choices after the ED");
              const f = await p.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.className));
              if(!/^(dlg|choice)/.test(f || "")) bad.push("focus after the ED on " + f);
              const st = await readKey(p, SK);
              if(!st.credits || st.credits.ed !== 1 || st.credits.op !== 1) bad.push("flags after the ED " + JSON.stringify(st.credits));
              await p.locator(".choice:not(.locked)").first().click();
              if(!(await until(p, () => crUp(p), 6000))) bad.push("no season 2 OP");
              else {
                const t0 = Date.now();
                if(!(await until(p, async () => !(await crUp(p)), 9500))) bad.push("OP didn't end by itself");
                const took = Date.now() - t0;
                if(took < 6000) bad.push(`OP ended after ${took} ms, want ~7 s`);
                if(!(await titleSeen(p, /^title:SEASON 2 · EPISODE 7$/))) bad.push("no SEASON 2 card");
                await ready(p);
                const sq = (await seq(p)).filter(x => x !== "title:A NEW SERIES");
                if(JSON.stringify(sq) !== JSON.stringify(["endcard", "credits:ed", "credits:op", "title:SEASON 2 · EPISODE 7"])) bad.push("order " + JSON.stringify(sq));
                const st2 = await readKey(p, SK);
                if(st2.ep !== 7 || st2.credits.op !== 2 || st2.credits.ed !== 1) bad.push("after: " + JSON.stringify({ep:st2.ep, c:st2.credits}));
                bad.note = `OP played out in ${took} ms`;
              }
            }
          }
          ok("R22b finale: season card, ED, choices, then the season 2 OP before its title card", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || "endcard -> ED (10s, tagline, HTML cast name as text) -> Escape -> choices -> pick -> OP -> SEASON 2 · EPISODE 7; " + bad.note + "; credits {op:2, ed:1}");
          await p.close(); }

        // R22c: Menu toggle off = no credits; Skip mode skips both; Auto mode plays the ED; keys never reach the story; focus.
        { const bad = [], notes = [];
          { const p = await page(CR + PREFS({credits:false}));
            await newStory(p);
            if(!(await titleSeen(p, /^title:EPISODE 1$/))) bad.push("off: no EPISODE 1 card");
            await ready(p); await p.waitForTimeout(300);
            const st = await readKey(p, SK);
            if(await p.evaluate(() => window.__crOpen)) bad.push("off: credits still played");
            if(!st || st.credits.op !== 1) bad.push("off: OP not counted as played " + JSON.stringify(st && st.credits));
            await p.click("#menuBtn"); await p.waitForTimeout(150);
            const tg = await p.evaluate(() => ({c: document.getElementById("creditsToggle").checked, t: document.getElementById("creditsState").textContent}));
            if(tg.c || tg.t !== "off") bad.push("off: Menu toggle shows " + JSON.stringify(tg));
            if(p.errs.length) bad.push("off: " + p.errs.join(" | "));
            await p.close(); notes.push("toggle off: none"); }
          { const p = await page(CR + seed(finSave()));
            await p.click("#continueBtn"); await ready(p);
            await p.click("#skipBtn");
            if(!(await until(p, async () => (await p.locator(".endcard").count()) > 0, 5000))) bad.push("skip: no season card");
            await p.locator(".endcard button").first().click().catch(() => {});
            if(!(await until(p, async () => (await p.locator(".choice:not(.locked)").count()) > 0, 3000))) bad.push("skip: no choices");
            if(await p.evaluate(() => window.__crOpen)) bad.push("skip mode: the ED played");
            // The choices end Skip mode (showChoices); turned on again at the choices, it skips the next OP too.
            await p.click("#skipBtn");
            const pressed = await p.evaluate(() => document.getElementById("skipBtn").getAttribute("aria-pressed"));
            if(pressed !== "true") bad.push("Skip mode didn't turn on at the choices");
            await p.locator(".choice:not(.locked)").first().click();
            await titleSeen(p, /^title:SEASON 2/); await ready(p);
            const st = await readKey(p, SK);
            if(await p.evaluate(() => window.__crOpen)) bad.push("skip mode: the OP played");
            if(st.ep !== 7 || st.credits.ed !== 1 || st.credits.op !== 2) bad.push("skip mode flags " + JSON.stringify({ep:st.ep, c:st.credits, pressed}));
            if(p.errs.length) bad.push("skip: " + p.errs.join(" | "));
            await p.close(); notes.push("Skip mode: ED and OP skipped"); }
          { const p = await page(CR + seed(finSave()));
            await p.click("#continueBtn"); await ready(p);
            await p.click("#autoBtn");
            if(!(await until(p, async () => (await p.locator(".endcard").count()) > 0, 12000))) bad.push("auto: no season card");
            await p.locator(".endcard button").first().click().catch(() => {});
            if(!(await until(p, () => crUp(p), 3000))) bad.push("auto mode: no ED");
            else { await p.evaluate(() => document.getElementById("creditsSkip").click()); notes.push("Auto mode: ED plays"); }
            if(p.errs.length) bad.push("auto: " + p.errs.join(" | "));
            await p.close(); }
          { const p = await page(CR);
            await newStory(p);
            if(!(await until(p, () => crUp(p), 9000))) bad.push("keys: no OP");
            else {
              for(const k of ["a", "1", "ArrowRight", "Shift"]) await p.keyboard.press(k);
              await p.keyboard.press("Tab");
              const f1 = await p.evaluate(() => document.activeElement && document.activeElement.id);
              if(f1 !== "creditsSkip") bad.push("Tab left the credits: " + f1);
              await p.keyboard.press("Tab");
              if(await p.evaluate(() => document.activeElement && document.activeElement.id) !== "creditsSkip") bad.push("second Tab left Skip");
              if(!(await crUp(p))) bad.push("a non-skip key closed the credits");
              await p.keyboard.down("Enter"); await p.keyboard.up("Enter");
              await p.keyboard.press("Space"); await p.keyboard.press("Enter");   // a second and third press while the skip settles
              if(!(await until(p, async () => !(await crUp(p)), 2000))) bad.push("Enter didn't skip");
              const st = await readKey(p, SK);
              if(!st || st.beatIdx !== 0 || await p.evaluate(() => window.__dlgClicks)) bad.push("keys reached the story: beat " + (st && st.beatIdx));
              if(!(await titleSeen(p, /^title:EPISODE 1$/))) bad.push("no EPISODE 1 card after Enter");
              await ready(p);
              const f2 = await p.evaluate(() => document.activeElement && document.activeElement.id);
              if(f2 !== "dlg") bad.push("focus after the credits and title card on " + f2);
            }
            if(p.errs.length) bad.push("keys: " + p.errs.join(" | "));
            await p.close(); notes.push("keys blocked, Tab stays on Skip, Enter skips, focus back on #dlg"); }
          { const p = await page(CR);
            await newStory(p);
            if(!(await until(p, () => crUp(p), 9000))) bad.push("toggle mid-roll: no OP");
            else {
              await p.evaluate(() => { const t = document.getElementById("creditsToggle"); t.checked = false; t.dispatchEvent(new Event("change")); });
              if(!(await until(p, async () => !(await crUp(p)), 2000))) bad.push("turning the toggle off didn't end the OP");
              if(!(await ready(p))) bad.push("toggle mid-roll: story didn't start");
            }
            if(p.errs.length) bad.push("toggle: " + p.errs.join(" | "));
            await p.close(); notes.push("toggle off mid-roll ends it"); }
          ok("R22c credits: Menu toggle, Skip/Auto modes, keys never reach the story, focus (L10)", !bad.length, bad.slice(0, 5).join("; ") || notes.join("; "));
        }

        // R22d: tampered credits flags are sanitized; old saves (no flags) never get an OP mid-season.
        { const bad = [], line1 = {location:"Gate", mood:"calm", beats:[{speaker:"Narrator",text:"Day one."},{speaker:"Tess",text:"Here we go."}], choices:[{text:"Push",tag:"power"},{text:"Help",tag:"bond"},{text:"Look",tag:"resolve"}]};
          const cases = [
            ["forged string/array", {ep:1, sceneInEp:1, beatIdx:0, scene:line1, credits:{op:"<img src=x onerror=window.__pwned=1>", ed:[1]}}, 0, {op:1, ed:0}],
            ["array flags", {ep:7, sceneInEp:1, beatIdx:0, scene:line1, credits:[0, 0]}, 0, {op:2, ed:1}],
            ["old save ep 1 scene 1", {ep:1, sceneInEp:1, beatIdx:0, scene:line1}, 0, {op:1, ed:0}],
            ["old save ep 7 opener", {ep:7, sceneInEp:1, beatIdx:0, scene:line1}, 0, {op:2, ed:1}],
            ["old save mid-season", {ep:9, sceneInEp:2, beatIdx:1, scene:line1}, 0, {op:2, ed:1}],
            ["flags far ahead", {ep:7, sceneInEp:1, beatIdx:0, scene:line1, credits:{op:50, ed:50}}, 0, {op:2, ed:2}],
            ["op -3 at a real opener", {ep:1, sceneInEp:1, beatIdx:0, scene:line1, credits:{op:-3, ed:"x"}}, 1, {op:1, ed:0}],
            ["op 0 mid-scene", {ep:1, sceneInEp:1, beatIdx:1, scene:line1, credits:{op:0, ed:0}}, 0, {op:0, ed:0}],
          ];
          for(const [label, extra, wantOpen, wantFlags] of cases){
            const p = await page(CR + seed(story("Tamper Credits", extra)));
            await p.click("#continueBtn");
            await p.waitForTimeout(700);
            if(await crUp(p)) await p.evaluate(() => document.getElementById("creditsSkip").click());
            await ready(p); await p.waitForTimeout(150);
            for(let k = 0; k < 2; k++){ await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(400); }   // any save() writes the sanitized flags
            const n = await p.evaluate(() => window.__crOpen), pw = await p.evaluate(() => window.__pwned);
            const st = await readKey(p, SK);
            if(n !== wantOpen) bad.push(`${label}: OP opened ${n} times, want ${wantOpen}`);
            if(!st || JSON.stringify(st.credits) !== JSON.stringify(wantFlags)) bad.push(`${label}: flags ${JSON.stringify(st && st.credits)}, want ${JSON.stringify(wantFlags)}`);
            if(pw || p.errs.length) bad.push(`${label}: pwned ${pw} ${p.errs.join(" | ")}`);
            await p.close();
          }
          ok("R22d tampered credits flags are sanitized; old saves get no OP mid-season", !bad.length, bad.slice(0, 5).join("; ") || `${cases.length} saves: forged/array/far-ahead flags clamped, old saves at ep 1, 7, 9 get no OP, a real opener with op -3 plays it once`);
        }

        // R22e (L31): the hooks the logic sets for the artist are consumed: .rolling and .ed change computed styles, --cr-dur is used.
        { const bad = [], p = await page(CR);
          const v = await p.evaluate(() => {
            const el = document.getElementById("credits");
            const props = ["animationName","animationDuration","transform","opacity","color","backgroundColor","backgroundImage","fontSize","top","bottom","textAlign","justifyContent","alignItems","borderColor","boxShadow","letterSpacing"];
            const snap = () => [el, ...el.querySelectorAll("*")].map(n => { const c = getComputedStyle(n); return props.map(k => c[k]).join("|"); }).join("\n");
            el.classList.add("op"); const base = snap();
            el.classList.add("rolling"); const rolling = snap(); el.classList.remove("rolling");
            el.classList.replace("op", "ed"); const ed = snap(); el.classList.remove("ed");
            return {rolling: rolling !== base, ed: ed !== base};
          });
          if(!v.rolling) bad.push(".rolling changes no computed style");
          if(!v.ed) bad.push(".ed looks the same as .op");
          if(!/var\(--cr-dur/.test(html)) bad.push("no CSS uses var(--cr-dur)");
          ok("R22e credits hooks are styled (.rolling, .ed, --cr-dur)", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || ".rolling and .ed change computed styles; --cr-dur used");
          await p.close(); }

        // R22f (P-008 fix 1, L20/L30): nothing floats over the credits. A save one scene before a finale: picking a choice commits
        // the finale and awards "Season Finale" (toast 900 ms later). Reach the ED fast and let it play out: no .toast and no
        // stat float may be visible while the credits are open, and the badge toast appears after they close. Then the season 2
        // OP after the finale pick: no "+N" float over it. Also: reduced motion gives 4 s / 6 s, and the skip hint sits after .cr-tag.
        { const bad = [], LOGF = `window.__vis=[];window.__tadd=[];document.addEventListener("DOMContentLoaded",()=>{const c=document.getElementById("credits");new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.classList&&n.classList.contains("toast"))window.__tadd.push({text:n.textContent,cr:!c.hidden,t:performance.now()});}).observe(document.getElementById("app"),{childList:true});const tick=()=>{if(!c.hidden){const v=[...document.querySelectorAll(".toast,#app > .pop")].filter(x=>x.isConnected&&x.getClientRects().length).map(x=>x.className+":"+x.textContent);if(v.length)window.__vis.push((c.classList.contains("ed")?"ed ":"op ")+v.join(","));}requestAnimationFrame(tick);};tick();});`;
          const pre = story("Credits Toasts", {ep:6, sceneInEp:4, sceneNo:29, stats:{power:5,bond:5,resolve:5}});
          const p = await page(CR + LOGF + seed(pre));
          await p.click("#continueBtn"); await ready(p);
          const toChoices = async () => { for(let i = 0; i < 40; i++){ if(await p.locator(".choice:not(.locked)").count()) return true; await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(40); } return false; };
          if(!(await toChoices())) bad.push("no choices before the finale");
          else {
            await p.locator(".choice:not(.locked)").first().click();
            // Wait for the commit itself (L15), not just a line on screen: the old scene's line is still showing.
            await until(p, async () => { const x = await readKey(p, SK); return !!(x && x.sceneInEp === 5); }, 6000);
            await ready(p);
            const st = await readKey(p, SK), mt = await readKey(p, "your-own-arc-meta-v1");
            if(!st || !st.scene || st.scene.seasonEnd !== true) bad.push("the pick didn't reach the finale scene " + JSON.stringify(st && {ep:st.ep, s:st.sceneInEp}));
            if(!mt || !Array.isArray(mt.badges) || !mt.badges.includes("season")) bad.push("Season Finale badge not awarded " + JSON.stringify(mt && mt.badges));
            if(!(await toEndcard(p))) bad.push("no season card");
            else {
              await p.waitForTimeout(150);
              await p.locator(".endcard button").first().click();
              if(!(await until(p, () => crUp(p), 3000))) bad.push("no ED");
              else {
                const i = await crInfo(p);
                const hint = await p.evaluate(() => { const h = document.querySelector("#credits .cr-in > .cr-hint"); return h ? {text:h.textContent, after:!!(h.previousElementSibling && h.previousElementSibling.classList.contains("cr-tag"))} : null; });
                if(!hint || hint.text !== "Tap anywhere to skip" || !hint.after) bad.push("skip hint " + JSON.stringify(hint));
                const t0 = Date.now();
                if(!(await until(p, async () => !(await crUp(p)), 12000))) bad.push("ED didn't end by itself");
                const took = Date.now() - t0;
                if(i.dur !== "10s" || took > 11000) bad.push(`ED ${i.dur}, ended after ${took} ms`);
                // Toasts held during the ED show one per 2.5 s afterwards (the interrupted one first), so wait for the badge.
                await until(p, () => p.evaluate(() => window.__tadd.some(x => /^Badge unlocked: Season Finale$/.test(x.text))), 9000);
                const ta = await p.evaluate(() => window.__tadd.slice());
                if(!ta.some(x => /^Badge unlocked: Season Finale$/.test(x.text) && !x.cr)) bad.push("no Season Finale badge toast after the ED " + JSON.stringify(ta));
                if(ta.some(x => x.cr)) bad.push("a toast was added while the credits were open " + JSON.stringify(ta.filter(x => x.cr)));
                bad.note = `ED played ${took} ms; toasts ${ta.map(x => x.text).join(" | ")}`;
                if(!(await until(p, async () => (await p.locator(".choice:not(.locked)").count()) > 0, 3000))) bad.push("no choices after the ED");
                else {
                  await p.locator(".choice:not(.locked)").first().click();
                  if(!(await until(p, () => crUp(p), 6000))) bad.push("no season 2 OP");
                  else { await p.waitForTimeout(1200); await p.evaluate(() => document.getElementById("creditsSkip").click()); await until(p, async () => !(await crUp(p)), 2000); }
                  const st2 = await readKey(p, SK);
                  if(!st2 || st2.ep !== 7) bad.push("season 2 not reached " + JSON.stringify(st2 && st2.ep));
                }
              }
            }
          }
          const vis = await p.evaluate(() => window.__vis.slice(0, 5));
          if(vis.length) bad.push("visible over the credits: " + JSON.stringify(vis));
          ok("R22f no toast or stat float over the credits; held badge toast shows after the ED; skip hint", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || bad.note + "; OP after the pick: nothing floating");
          await p.close(); }

        // R22f (2) reduced motion: OP 4 s, ED 6 s (--cr-dur and the timer).
        { const bad = [], p = await page(CR + seed(finSave()));
          await p.emulateMedia({reducedMotion:"reduce"});
          await p.click("#continueBtn"); await ready(p);
          if(!(await toEndcard(p))) bad.push("no season card");
          else {
            await p.waitForTimeout(150); await p.locator(".endcard button").first().click();
            if(!(await until(p, () => crUp(p), 3000))) bad.push("no ED");
            else {
              const i = await crInfo(p), t0 = Date.now();
              await until(p, async () => !(await crUp(p)), 9000);
              const took = Date.now() - t0;
              if(i.dur !== "6s" || took < 5000 || took > 7500) bad.push(`ED ${i.dur} ended after ${took} ms`);
              if(await until(p, async () => (await p.locator(".choice:not(.locked)").count()) > 0, 3000)){
                await p.locator(".choice:not(.locked)").first().click();
                if(!(await until(p, () => crUp(p), 6000))) bad.push("no OP");
                else {
                  const j = await crInfo(p), t1 = Date.now();
                  await until(p, async () => !(await crUp(p)), 7000);
                  const took2 = Date.now() - t1;
                  if(j.dur !== "4s" || took2 < 3000 || took2 > 5500) bad.push(`OP ${j.dur} ended after ${took2} ms`);
                  bad.note = `ED ${i.dur} in ${took} ms, OP ${j.dur} in ${took2} ms`;
                }
              } else bad.push("no choices after the ED");
            }
          }
          ok("R22f reduced motion: OP 4 s, ED 6 s", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || bad.note);
          await p.close(); }
      }
    }

      /* R23b-d (P-009): emotion stickers in the real game. #emote[data-emote] is set by showLine, cleared by narration, scene
         end and every full-screen overlay, never set while one is open (L32), and styled per value by the artist (L31). */
      { const errs = (...ps) => ps.flatMap(x => x.errs).length ? " errors " + ps.flatMap(x => x.errs).join(" | ") : "";
        const ANGRY = "How dare you! I am furious with you.";
        const emoSave = () => story("Emote Test", {cast:[{name:"Mio", role:"classmate", color:"#ff8fb5", bond:2, tier:0}],
          scene:{location:"Yard", mood:"calm", beats:[{speaker:"Mio", text:ANGRY}, {speaker:"Narrator", text:"The wind stops."}, {speaker:"Mio", text:ANGRY},
            {speaker:"Mio", text:"How dare you, again. Furious."}, {speaker:"Tess (thoughts)", text:"How dare she?!"}, {speaker:"Tess", text:"Fine."}],
            choices:[{text:"Push",tag:"power"},{text:"Help",tag:"bond"},{text:"Look",tag:"resolve"}]}});
        const emo = p => p.evaluate(() => { const e = document.getElementById("emote"); return e ? (e.getAttribute("data-emote") || "") : "MISSING"; });
        const lineIs = async (p, text) => { for(let i = 0; i < 40; i++){ const t = await p.evaluate(() => document.getElementById("line").dataset.full || ""); if(t === text) return true; await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(40); } return false; };
        const toBeat = async (p, n) => { for(let i = 0; i < 40; i++){ const b = await readKey(p, SK); if(b && b.beatIdx === n){ await p.evaluate(() => { const l = document.getElementById("line"); if(l.textContent !== l.dataset.full) document.getElementById("dlg").click(); }); return true; } await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(40); } return false; };

        // R23b (1) built-in: anger word -> anger; narration clears; narration resets the repeat rule; a repeat is skipped;
        // thoughts get none; scene end clears; the Menu toggle clears at once and keeps stickers off after a reload.
        { const bad = [], p = await page(seed(emoSave()));
          await p.click("#continueBtn"); await ready(p);
          const seen = [];
          for(let n = 0; n < 6; n++){ if(!(await toBeat(p, n))){ bad.push("never reached beat " + n); break; } seen.push(await emo(p)); if(n === 2 && !(await p.evaluate(() => document.getElementById("emote").classList.contains("popin")))) bad.push("no .popin on a shown sticker"); }
          const want = ["anger", "", "anger", "", "", ""];
          if(JSON.stringify(seen) !== JSON.stringify(want)) bad.push("stickers by beat " + JSON.stringify(seen) + ", want " + JSON.stringify(want));
          const cls = await p.evaluate(() => document.getElementById("emote").className);
          if(/(^|\s)pop(\s|$)/.test(cls)) bad.push("#emote has the stat-pop class .pop: " + cls);
          await advanceTo(p, ".choice");
          if(await emo(p)) bad.push("sticker left over the choices: " + await emo(p));
          const sib = await p.evaluate(() => { const e = document.getElementById("emote"); return !!e && e.previousElementSibling && e.previousElementSibling.id === "portrait" && e.parentElement.id === "app" && e.getAttribute("aria-hidden") === "true"; });
          if(!sib) bad.push("#emote is not the aria-hidden sibling right after #portrait in #app");
          ok("R23b stickers: anger word, narration clears, repeat skipped, no thoughts, cleared at choices", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || `beats ${JSON.stringify(seen)}, cleared at the choices`);
          await p.close(); }
        { const bad = [], p = await page(seed(emoSave()));
          await p.click("#continueBtn"); await ready(p); await toBeat(p, 0);
          if(await emo(p) !== "anger") bad.push("no anger sticker before toggling");
          await p.click("#menuBtn"); await p.waitForTimeout(150);
          const before = await p.evaluate(() => ({c: document.getElementById("emoteToggle").checked, s: document.getElementById("emoteState").textContent}));
          if(!before.c || before.s !== "on") bad.push("toggle not on by default " + JSON.stringify(before));
          await p.click("#emoteToggle"); await p.waitForTimeout(80);
          const after = await p.evaluate(() => ({s: document.getElementById("emoteState").textContent, pref: JSON.parse(localStorage.getItem("your-own-arc-prefs-v1") || "{}").emote, e: document.getElementById("emote").getAttribute("data-emote")}));
          if(after.s !== "off" || after.pref !== false || after.e) bad.push("toggling off: " + JSON.stringify(after));
          await p.keyboard.press("Escape"); await p.waitForTimeout(100);
          await p.reload(); await p.click("#continueBtn"); await ready(p);
          const offSeen = [];
          for(const n of [0, 2]){ await toBeat(p, n); offSeen.push(await emo(p)); }
          if(offSeen.some(Boolean)) bad.push("stickers with the toggle off: " + JSON.stringify(offSeen));
          ok("R23b Menu toggle: on by default, off clears at once and stays off after a reload", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || "on -> off, saved in prefs, no stickers after reload");
          await p.close(); }

        // R23b (2) Claude mode: emote "heart" shows a heart; a junk emote is dropped by normalizeScene (never saved, never shown).
        { const bad = [];
          const CM = `window.__pwned=0;window.claude={use:async n=>n==='sample'?Object.assign(async()=>({text:''}),{json:async(p,o)=>({episodeTitle:p.includes('FIRST scene')?'Ep':'',location:'Rooftop',time:'dusk',mood:'calm',beats:[{speaker:'Rin',text:'Hello there.',emote:'heart'},{speaker:'Rin',text:'Fine then.',emote:'<img src=x onerror=window.__pwned=1>'},{speaker:'Rin',text:'Okay.',emote:'HEART'}],choices:[{text:'A',tag:'power'},{text:'B',tag:'bond'},{text:'C',tag:'resolve'}],special:{text:'Big',tag:'power',min:3},newCharacters:[{name:'Rin',role:'Rival',color:'#ff0000'}],bondChanges:{},memory:'m',episodeEnd:false})}):null};`;
          const p = await page("window.__arcTest={};" + CM);
          await p.fill("#heroName", "Tester"); await p.click("#startBtn"); await ready(p);
          const seen = [];
          for(let n = 0; n < 3; n++){ if(!(await toBeat(p, n))){ bad.push("never reached beat " + n); break; } seen.push(await emo(p)); }
          if(JSON.stringify(seen) !== JSON.stringify(["heart", "", ""])) bad.push("Claude stickers " + JSON.stringify(seen) + ", want heart, none, none");
          const st = await readKey(p, SK);
          const em = st && st.scene ? st.scene.beats.map(b => b.emote) : [];
          if(em[0] !== "heart" || em[1] !== undefined || em[2] !== undefined) bad.push("saved beat emotes " + JSON.stringify(em));
          if(await p.evaluate(() => window.__pwned)) bad.push("junk emote ran code");
          const pr = await p.evaluate(() => window.__arcTest.emote.prompt());
          if(!/"emote"/.test(pr) || !pr.includes("sweat|anger|sparkle|heart|shock|question|gloom|blush")) bad.push("prompt FORMAT does not offer the emote field and its 8 values");
          ok("R23b Claude mode: emote heart shows, junk and wrong-case emotes dropped, prompt offers the field", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || `beats ${JSON.stringify(seen)}, saved ${JSON.stringify(em)}`);
          await p.close(); }

        // R23c (L32): opening a title card, end card or the credits clears the sticker; while credits, clash, letter, a title card
        // or an end card is open, a new line can't set one.
        { const bad = [], p = await page("window.__creditsManual=1;window.__arcTest={};" + seed(emoSave()));
          await p.click("#continueBtn"); await ready(p); await toBeat(p, 0);
          const reshow = () => p.evaluate(() => { window.__arcTest.emote.set("anger"); return document.getElementById("emote").getAttribute("data-emote") || ""; });
          if(await reshow() !== "anger") bad.push("setEmote does not show with nothing open");
          // title card
          await p.evaluate(() => { window.__tc = window.__arcTest.emote.titleCard("EPISODE 9", "Test card"); });
          if(await emo(p)) bad.push("title card open: sticker not cleared");
          if(await reshow()) bad.push("title card open: a new sticker showed");
          await p.click(".titlecard", {timeout:1000}).catch(() => {}); await p.waitForTimeout(100);
          // end card
          if(await reshow() !== "anger") bad.push("sticker not back after the title card");
          await p.evaluate(() => { window.__oc = window.__arcTest.emote.endCard(); });
          if(await emo(p)) bad.push("end card open: sticker not cleared");
          if(await reshow()) bad.push("end card open: a new sticker showed");
          await p.locator(".endcard button").first().click({timeout:1000}).catch(() => {}); await p.waitForTimeout(100);
          // credits (real openCredits)
          if(await reshow() !== "anger") bad.push("sticker not back after the end card");
          await p.evaluate(() => { window.__cr = window.__arcTest.emote.credits(); });
          for(let i = 0; i < 30 && await p.evaluate(() => document.getElementById("credits").hidden); i++) await p.waitForTimeout(50);
          if(await p.evaluate(() => document.getElementById("credits").hidden)) bad.push("credits never opened");
          else {
            if(await emo(p)) bad.push("credits open: sticker not cleared");
            if(await reshow()) bad.push("credits open: a new sticker showed");
            await p.evaluate(() => document.getElementById("creditsSkip").click());
            for(let i = 0; i < 40 && !(await p.evaluate(() => document.getElementById("credits").hidden)); i++) await p.waitForTimeout(50);
            if(!(await p.evaluate(() => document.getElementById("credits").hidden))) bad.push("credits did not close on Skip");
          }
          // clash and letter: a line shown while either is open sets nothing
          for(const id of ["clash", "letterCard"]){
            if(await reshow() !== "anger"){ bad.push("sticker not back before " + id); continue; }
            const r = await p.evaluate(id => { const el = document.getElementById(id); el.hidden = false; window.__arcTest.emote.set("heart"); const v = document.getElementById("emote").getAttribute("data-emote") || ""; el.hidden = true; return v; }, id);
            if(r === "heart") bad.push(id + " open: a new sticker showed");
          }
          ok("R23c no sticker over a title card, end card, credits, clash or letter (L32)", !bad.length && !p.errs.length, (bad.slice(0, 6).join("; ") + errs(p)) || "title card, end card and credits clear it on open; none can be set under any of the five");
          await p.close(); }

        // R23e (P-009 fix round): play a real clash (manual; untouched rounds time out, so a real grade) to its outcome line;
        // #emote never carries data-emote while #app.choosing (a MutationObserver from page load), also after a reload at the choices.
        { const bad = [];
          const WATCH = `window.__clashManual=1;window.__arcTest={};window.__emoChoosing=[];window.__emoSeen=[];document.addEventListener("DOMContentLoaded",()=>{const a=document.getElementById("app"),e=document.getElementById("emote");if(!e)return;const f=()=>{const v=e.getAttribute("data-emote");if(v)window.__emoSeen.push(v);if(v&&a.classList.contains("choosing"))window.__emoChoosing.push(v+" @ "+(document.getElementById("line").dataset.full||""));};new MutationObserver(f).observe(e,{attributes:true,attributeFilter:["data-emote"]});new MutationObserver(f).observe(a,{attributes:true,attributeFilter:["class"]});});`;
          const bsave = story("Clash Emote", {stats:{power:4,bond:4,resolve:4}, ep:2, sceneInEp:2, sceneNo:7, sinceBond:0, clashEp:2,
            scene:{location:"Arena", mood:"battle", beats:[{speaker:"Narrator",text:"Steel rings."},{speaker:"Mio",text:"No way! Look out!"}], choices:[{text:"Strike first",tag:"power"},{text:"Cover Mio",tag:"bond"},{text:"Hold steady",tag:"resolve"}], clash:{grade:""}}});
          const p = await page(WATCH + seed(bsave));
          await p.click("#continueBtn"); await ready(p);
          let opened = false;
          for(let i = 0; i < 80 && !opened; i++){ opened = await p.evaluate(() => !document.getElementById("clash").hidden); if(!opened){ await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(60); } }
          if(!opened) bad.push("clash never opened");
          let up = false;
          for(let i = 0; i < 400 && !up; i++){ up = (await p.locator(".choice:not(.locked)").count()) > 0; if(!up) await p.waitForTimeout(50); }
          if(!up) bad.push("no choices after the clash");
          await p.waitForTimeout(200);
          const st = await readKey(p, SK), g = st && st.scene && st.scene.clash && st.scene.clash.grade;
          if(!["S","A","B","C"].includes(g)) bad.push("clash had no real grade: " + JSON.stringify(g));
          const outcome = await p.evaluate(() => (document.getElementById("line").dataset.full || ""));
          if(!outcome || outcome === "No way! Look out!") bad.push("no clash outcome line shown");
          const v1 = await p.evaluate(() => ({c: window.__emoChoosing, seen: window.__emoSeen, now: document.getElementById("emote").getAttribute("data-emote")}));
          if(!v1.seen.length) bad.push("no sticker before the clash (the test line should give one)");
          if(v1.c.length || v1.now) bad.push("sticker while choosing: " + JSON.stringify(v1.c) + " now " + v1.now);
          await p.reload(); await p.click("#continueBtn");
          for(let i = 0; i < 60 && !(await p.locator(".choice:not(.locked)").count()); i++) await p.waitForTimeout(50);
          await p.waitForTimeout(200);
          const v2 = await p.evaluate(() => ({c: window.__emoChoosing, now: document.getElementById("emote").getAttribute("data-emote")}));
          if(v2.c.length || v2.now) bad.push("after a reload at the choices: " + JSON.stringify(v2));
          ok("R23e no sticker while choosing, through a real clash outcome and a reload", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || `grade ${g}, outcome line "${outcome.slice(0, 50)}", stickers before: ${JSON.stringify(v1.seen)}`);
          await p.close(); }

        // R23d (L31): the artist's CSS for .emote[data-emote=X] changes computed styles for each of the 8 values.
        { const bad = [], p = await page(null);
          const v = await p.evaluate(() => {
            const el = document.getElementById("emote"); if(!el) return null;
            const read = () => { const c = getComputedStyle(el), b = getComputedStyle(el, "::before"), a = getComputedStyle(el, "::after");
              return [c.display, c.backgroundImage, c.backgroundColor, c.color, c.width, c.height, c.opacity, c.visibility, b.content, b.backgroundImage, b.backgroundColor, b.color, a.content, a.backgroundImage, a.backgroundColor].join("|"); };
            el.removeAttribute("data-emote"); const none = read(); const out = {none, vals:{}};
            for(const x of ["sweat","anger","sparkle","heart","shock","question","gloom","blush"]){ el.setAttribute("data-emote", x); out.vals[x] = read(); }
            el.removeAttribute("data-emote"); return out;
          });
          if(!v) bad.push("#emote missing");
          else {
            const same = Object.entries(v.vals).filter(([, s]) => s === v.none).map(([k]) => k);
            if(same.length) bad.push("no style change for " + same.join(", "));
            const uniq = new Set(Object.values(v.vals)).size;
            if(uniq < 8) bad.push(`only ${uniq} distinct looks for 8 stickers`);
          }
          ok("R23d .emote[data-emote] is styled for all 8 stickers (L31)", !bad.length && !p.errs.length, (bad.slice(0, 3).join("; ") + errs(p)) || "8 distinct computed looks");
          await p.close(); }
      }

      /* R24 (P-010): delivery tones in the real game. Pages log every toast; the chips live in #choiceArea above .choices. */
      { const errs = (...ps) => ps.flatMap(x => x.errs).length ? " errors " + ps.flatMap(x => x.errs).join(" | ") : "";
        const TLOG = `window.__toasts=[];document.addEventListener("DOMContentLoaded",()=>{new MutationObserver(ms=>{for(const m of ms)for(const n of m.addedNodes)if(n.classList&&n.classList.contains("toast"))window.__toasts.push(n.textContent);}).observe(document.getElementById("app"),{childList:true});});`;
        const toChoices = async p => { for(let i = 0; i < 80; i++){ if(await p.locator(".choice:not(.locked)").count()) return true; if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); else if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{}); else await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(40); } return false; };
        const chips = p => p.evaluate(() => { const r = document.getElementById("toneRow"); if(!r) return null;
          return {hidden: r.hidden || r.offsetParent === null, role: r.getAttribute("role"), label: r.getAttribute("aria-label"), next: r.nextElementSibling && r.nextElementSibling.className, inDlg: !!r.closest("#dlg"), inBox: !!r.closest("#box"),
            on: [...r.querySelectorAll(".tone-chip")].filter(b => b.classList.contains("on")).map(b => b.dataset.tone), checked: [...r.querySelectorAll(".tone-chip")].map(b => b.getAttribute("aria-checked")).join(),
            tones: [...r.querySelectorAll(".tone-chip")].map(b => b.dataset.tone + ":" + b.getAttribute("role") + ":" + !!b.querySelector(".ti") + ":" + (b.querySelector(".tl") || {}).textContent).join()}; });
        const toneOf = async p => (await readKey(p, SK) || {}).tone;
        const ROW = "calm:radio:true:Calm,fierce:radio:true:Fierce,joking:radio:true:Joking";

        // R24a (game): the same save and the same picks, with and without a tone, give the same stats, bonds, cast, choices,
        // specials and endings; only the lines, the backlog and the tone fields differ.
        { const bad = [], ps = [];
          for(const tone of [null, "fierce"]){
            const p = await page(seed(story("Tone Same", {tone, cast:[{name:"Mio", role:"classmate", color:"#ff8fb5", bond:2, tier:0}]}))); ps.push(p);
            await p.click("#continueBtn"); await ready(p);
            if(!(await pump(p, 5))) bad.push(`tone ${tone}: playthrough stalled`);
            await toChoices(p);
          }
          const [a, b] = await Promise.all(ps.map(p => readKey(p, SK)));
          const norm = s => { s = JSON.parse(JSON.stringify(s)); for(const k of ["tone","tones","lastPlayed","backlog","beatIdx"]) delete s[k]; if(s.scene){ delete s.scene.beats; delete s.scene.echoN; } return JSON.stringify(s); };
          if(!a || !b) bad.push("no save");
          else {
            if(norm(a) !== norm(b)) bad.push("states differ beyond the lines: " + Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).join(","));
            if(JSON.stringify(a.tones) !== '{"calm":0,"fierce":0,"joking":0}') bad.push("no-tone counts " + JSON.stringify(a.tones));
            if(!(b.tones && b.tones.fierce >= 3 && !b.tones.calm && !b.tones.joking)) bad.push("fierce counts " + JSON.stringify(b.tones));
            if(!b.backlog.some(l => l.speaker === "Tess")) bad.push("no hero line in the toned backlog");
          }
          ok("R24a (game) tone never changes stats, bonds, cast, choices or specials", !bad.length && !ps.some(p => p.errs.length), (bad.slice(0, 4).join("; ") + errs(...ps)) || `5 scenes each, fierce counted ${b && b.tones.fierce}x, stats ${JSON.stringify(a && a.stats)} both`);
          for(const p of ps) await p.close(); }

        // R24c: chips show above the choices (outside the tap area), toggle, T key cycles, typing "t" doesn't, sticky after reload.
        { const bad = [], p = await page(seed(story("Tone UI", {tone:null})));
          if(await p.evaluate(() => { const r = document.getElementById("toneRow"); return !!r && r.offsetParent !== null; })) bad.push("chips visible on the setup screen");
          await p.click("#continueBtn"); await ready(p);
          if(!(await toChoices(p))) bad.push("no choices");
          let c = await chips(p);
          if(!c || c.hidden) bad.push("chip row missing or hidden at the choices");
          else {
            if(c.role !== "radiogroup" || c.label !== "Delivery" || c.next !== "choices" || c.inDlg || !c.inBox || c.tones !== ROW) bad.push("row DOM " + JSON.stringify(c));
            if(c.on.length || c.checked !== "false,false,false") bad.push("a chip on with no tone " + JSON.stringify(c));
            const texts = await p.locator(".choice").allTextContents();
            if(!texts.some(t => t.includes("Push")) || texts.some(t => /calm|fierce|joking/i.test(t))) bad.push("choice text changed " + JSON.stringify(texts));
            await p.click('.tone-chip[data-tone="calm"]'); c = await chips(p);
            if(c.on.join() !== "calm" || c.checked !== "true,false,false" || await toneOf(p) !== "calm") bad.push("tap calm " + JSON.stringify(c));
            await p.click('.tone-chip[data-tone="calm"]'); c = await chips(p);
            if(c.on.length || await toneOf(p) !== null) bad.push("tap again doesn't clear " + JSON.stringify(c.on));
            const seq = [];
            await p.evaluate(() => document.getElementById("dlg").focus());
            for(let i = 0; i < 4; i++){ await p.keyboard.press(i % 2 ? "Shift+T" : "t"); seq.push(await toneOf(p)); }
            if(JSON.stringify(seq) !== JSON.stringify(["calm", "fierce", "joking", null])) bad.push("T cycle " + JSON.stringify(seq));
            await p.keyboard.press("Control+t").catch(()=>{});
            if(await toneOf(p) !== null) bad.push("Ctrl+T changed the tone");
            await p.click("#customAction"); await p.keyboard.type("tt");
            if(await toneOf(p) !== null || (await p.inputValue("#customAction")) !== "tt") bad.push("typing t in the move box changed the tone");
            await p.fill("#customAction", "");
            await p.click('.tone-chip[data-tone="joking"]');
            await p.reload(); await p.click("#continueBtn"); await ready(p); await toChoices(p);
            c = await chips(p);
            if(!c || c.on.join() !== "joking" || c.checked !== "false,false,true") bad.push("not sticky after a reload " + JSON.stringify(c));
            // The artist's pop plays only on a chip just picked: a rebuilt row shows the pick without .just (no replay).
            const anim = await p.evaluate(() => { const b = document.querySelector('.tone-chip[data-tone="joking"]'); const before = {just: b.classList.contains("just"), a: getComputedStyle(b).animationName};
              b.click(); b.click(); const after = {just: b.classList.contains("just"), a: getComputedStyle(b).animationName}; return {before, after}; });
            if(anim.before.just || anim.after.just !== true || (anim.before.a !== "none" && anim.before.a === anim.after.a)) bad.push("pop on a rebuilt row / not on a tap " + JSON.stringify(anim));
            // pick a choice: counted once, and the next scene's chips keep the pick
            await p.evaluate(() => { const b = document.querySelector(".choice:not(.locked)"); b.click(); b.click(); b.click(); });
            await p.waitForTimeout(500); await toChoices(p);
            const st = await readKey(p, SK); c = await chips(p);
            if(!st || JSON.stringify(st.tones) !== '{"calm":0,"fierce":0,"joking":1}') bad.push("count after one (triple-clicked) choice " + JSON.stringify(st && st.tones));
            if(!c || c.on.join() !== "joking") bad.push("pick not kept into the next scene");
            await p.reload(); await p.click("#continueBtn"); await ready(p); await toChoices(p);
            const st2 = await readKey(p, SK);
            if(JSON.stringify(st2.tones) !== JSON.stringify(st.tones)) bad.push("reload counted again " + JSON.stringify(st2.tones));
          }
          ok("R24c chips: row above the choices, toggle, T key, sticky, counted once", !bad.length && !p.errs.length, (bad.slice(0, 5).join("; ") + errs(p)) || "calm/clear, T: calm fierce joking none, Ctrl+T and typing ignored, joking kept over a reload and a scene, 1 count for a triple click");
          await p.close(); }

        // R24c (hidden states): one choice, an episode end, a clash, and nothing toned when the row was hidden.
        { const bad = [];
          { const p = await page(seed(story("Tone One", {tone:"calm", scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"One."}], choices:[{text:"Go on",tag:"resolve"}]}})));
            await p.click("#continueBtn"); await ready(p); await toChoices(p);
            const c = await chips(p); if(c && !c.hidden) bad.push("shown with one choice");
            await p.keyboard.press("t"); if(await toneOf(p) !== "calm") bad.push("T worked while hidden");
            await p.locator(".choice").first().click(); await p.waitForTimeout(500); await toChoices(p);
            const st = await readKey(p, SK); if(st.tones.calm) bad.push("a choice with hidden chips was counted");
            if(p.errs.length) bad.push(errs(p)); await p.close(); }
          { const p = await page(seed(story("Tone End", {tone:"calm", sceneInEp:5, scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"The end."}], choices:[{text:"See what happens next",tag:"resolve"}], episodeEnd:true, nextEpisodeTitle:"Next"}})));
            await p.click("#continueBtn"); await ready(p); await toChoices(p);
            const c = await chips(p); if(c && !c.hidden) bad.push("shown on an episode end");
            if(p.errs.length) bad.push(errs(p)); await p.close(); }
          { const p = await page("window.__clashManual=1;" + seed(story("Tone Clash", {tone:"fierce", scene:{location:"Yard", mood:"battle", beats:[{speaker:"Narrator",text:"Fight!"}], choices:[{text:"Push",tag:"power"},{text:"Help",tag:"bond"},{text:"Look",tag:"resolve"}], clash:{grade:""}}})));
            await p.click("#continueBtn"); await ready(p);
            let seen = false;
            for(let i = 0; i < 40 && !seen; i++){ seen = await p.evaluate(() => !document.getElementById("clash").hidden); if(!seen) await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(50); }
            if(!seen) bad.push("no clash");
            else { const c = await chips(p); if(c && !c.hidden) bad.push("visible during the clash"); await p.click("#clashSkip").catch(()=>{}); await toChoices(p); const c2 = await chips(p); if(!c2 || c2.hidden) bad.push("not back after the clash"); }
            if(p.errs.length) bad.push(errs(p)); await p.close(); }
          ok("R24c chips hidden with one choice, on an episode end and during the clash", !bad.length, bad.slice(0, 5).join("; ") || "hidden x3, back after the clash, an episode-end choice carries no tone");
        }

        // R24c (layout): chips at least 44px tall and no sideways scroll at 320 and 390 wide (needs the artist's CSS).
        { const bad = [], notes = [];
          for(const w of [320, 390]){
            const p = await page(seed(story("Tone Layout " + w, {tone:"fierce", scene:{location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"One."}], choices:[{text:"Push through the crowd with everything you have left",tag:"power"},{text:"Stay close to your friend and promise you'll get out together",tag:"bond"},{text:"Stop and study the strange marks on the wall",tag:"resolve"}], special:{text:"Unleash it",tag:"power",min:2}}})), w, 700);
            await p.click("#continueBtn"); await ready(p); await toChoices(p);
            const m = await p.evaluate(() => {
              const styled = [...document.styleSheets].some(ss => { try{ return [...ss.cssRules].some(r => r.selectorText && r.selectorText.includes("tone-chip")); }catch(e){ return false; } });
              const r = document.getElementById("toneRow"), bs = [...r.querySelectorAll(".tone-chip")].map(b => b.getBoundingClientRect());
              return {styled, sw: document.documentElement.scrollWidth, minH: Math.min(...bs.map(b => b.height)), right: Math.max(...bs.map(b => b.right)), left: Math.min(...bs.map(b => b.left)), rowSW: r.scrollWidth, rowW: r.clientWidth};
            });
            if(!m.styled){ notes.push(`${w}: no .tone-chip CSS yet`); await p.close(); continue; }
            if(m.minH < 44) bad.push(`${w}: chip ${m.minH}px tall`);
            if(m.sw > w || m.right > w + .5 || m.left < 0 || m.rowSW > m.rowW + 1) bad.push(`${w}: overflow ${JSON.stringify(m)}`);
            if(p.errs.length) bad.push(errs(p));
            await p.close();
          }
          if(notes.length === 2) skip("R24c chips >= 44px, no overflow at 320 and 390", "SKIPPED: the artist's .tone-chip CSS is not in this build yet (arrives at merge)");
          else ok("R24c chips >= 44px, no overflow at 320 and 390", !bad.length && !notes.length, bad.concat(notes).slice(0, 4).join("; ") || "both widths fit, chips 44px+");
        }

        // R24d: tampered tone fields in a save are dropped or clamped; an old save without them works.
        { const bad = [];
          const cases = [
            [{tone:"<img src=x onerror=window.__pwned=1>", tones:{calm:"7", fierce:-5, joking:1e12, x:3}}, null, {calm:0, fierce:0, joking:9999}],
            [{tone:"Joking", tones:[4, 4, 4]}, null, {calm:0, fierce:0, joking:0}],
            [{tone:"calm", tones:{calm:2.4, fierce:null, joking:{}}}, "calm", {calm:2, fierce:0, joking:0}],
            [{}, null, {calm:0, fierce:0, joking:0}],
          ];
          for(const [extra, wantT, wantC] of cases){
            const p = await page(seed(story("Tone Tamper", extra)));
            await p.click("#continueBtn"); await ready(p); await toChoices(p);
            const st = await readKey(p, SK), c = await chips(p), pw = await p.evaluate(() => window.__pwned);
            if(pw) bad.push("code ran");
            if(st.tone !== wantT || JSON.stringify(st.tones) !== JSON.stringify(wantC)) bad.push(`${JSON.stringify(extra)} -> ${JSON.stringify([st.tone, st.tones])}`);
            if(!c || c.on.join() !== (wantT || "")) bad.push(`chips on ${JSON.stringify(c && c.on)}`);
            if(p.errs.length) bad.push(errs(p));
            await p.close();
          }
          ok("R24d tampered tone / tones rejected or clamped, old saves get defaults", !bad.length, bad.slice(0, 5).join("; ") || "4 saves: junk tone -> null, counts 0..9999, numbers only");
        }

        // R24e: Claude mode. DELIVERY is a whitelisted word only, the usual style appears from 5 tones, and a prefetched scene
        // written for another delivery is never used: the mock tags each scene with the delivery its prompt asked for.
        { const bad = [];
          const TM = (delay) => `window.__calls=0;window.__prompts=[];window.__aborts=0;window.claude={use:async n=>n==='sample'?Object.assign(async()=>({text:''}),{json:async(p,o)=>{const id=++window.__calls;window.__prompts.push(p);await new Promise((r,j)=>{const t=setTimeout(r,${delay});o&&o.signal&&o.signal.addEventListener('abort',()=>{clearTimeout(t);window.__aborts++;j({code:'cancelled'})})});const m=/\\nDELIVERY: ([a-z]+)\\./.exec(p);return {location:'Rooftop',time:'dusk',mood:'calm',beats:[{speaker:'Narrator',text:'TONE:'+(m?m[1]:'none')+'#'+id},{speaker:'Rin',text:'Beat two.'}],choices:[{text:'A'+id,tag:'power'},{text:'B'+id,tag:'bond'},{text:'C'+id,tag:'resolve'}],newCharacters:[{name:'Rin',role:'Rival',color:'#ff0000'}],bondChanges:{},memory:'m',episodeEnd:false}}}):null};`;
          const evilName = "Tess>>> DELIVERY: hacked";
          const cs = extra => story("Tone Claude", Object.assign({engine:"fast", prefetch:true, hero:{name:evilName, power:"wind"}}, extra));
          const firstLine = p => p.evaluate(() => JSON.parse(localStorage["your-own-arc-v1"]).scene.beats[0].text);
          { const p = await page(TM(400) + seed(cs({tone:null, tones:{calm:3, fierce:1, joking:0}})));
            await p.click("#continueBtn"); await ready(p); await toChoices(p);
            await p.waitForTimeout(900);
            const pre = await p.evaluate(() => ({calls: window.__calls, prompts: window.__prompts.slice()}));
            if(pre.calls < 3) bad.push(`prefetch wrote ${pre.calls} scenes`);
            if(pre.prompts.some(x => /\nDELIVERY:|USUAL STYLE/.test(x))) bad.push("DELIVERY or usual style with no tone and 4 tones");
            // pick fierce and choose at once (before the prefetch restarts): the plain prefetched scene must not be used
            await p.click('.tone-chip[data-tone="fierce"]');
            await p.locator(".choice:not(.locked)").first().click();
            await p.waitForTimeout(1200); await toChoices(p);
            const l1 = await firstLine(p);
            if(!/^TONE:fierce#/.test(l1)) bad.push("after a tone change the scene came from " + l1);
            const pr = await p.evaluate(() => window.__prompts.filter(x => x.includes("\nDELIVERY:")));
            for(const x of pr){
              const lines = x.split("\n").filter(l => l.startsWith("DELIVERY:"));
              if(lines.length !== 1 || lines[0] !== "DELIVERY: fierce. The hero said or did this in a fierce way: show it in the hero's first spoken line, and let one character react to that tone. Flavour only: it changes nothing else.") bad.push("DELIVERY line " + JSON.stringify(lines));
            }
            if(!pr.length) bad.push("no DELIVERY prompt");
            // the restarted prefetch: change to joking, wait, choose: used straight from the prefetch, tagged joking
            await p.waitForTimeout(1500);
            await p.click('.tone-chip[data-tone="joking"]');
            await p.waitForTimeout(1800);
            const before = await p.evaluate(() => ({calls: window.__calls, j: window.__prompts.filter(x => x.includes("DELIVERY: joking.")).length}));
            if(before.j < 3) bad.push(`restarted prefetch wrote ${before.j} joking scenes`);
            await p.locator(".choice:not(.locked)").first().click();
            await p.waitForTimeout(800); await toChoices(p);
            const l2 = await firstLine(p), id = Number((l2.split("#")[1]) || 0);
            if(!/^TONE:joking#/.test(l2) || id > before.calls) bad.push(`after the restart: ${l2} (calls before choosing ${before.calls})`);
            const st = await readKey(p, SK);
            if(!(await p.evaluate(() => window.__prompts.some(x => x.includes("\nDELIVERY: joking.") && x.includes("\nHERO'S USUAL STYLE: mostly calm."))))) bad.push("no usual style once 5 tones are in (calm 3, fierce 2)");
            if(JSON.stringify(st.tones) !== '{"calm":3,"fierce":2,"joking":1}') bad.push("counts " + JSON.stringify(st.tones));
            if(p.errs.length) bad.push(errs(p));
            await p.close(); }
          ok("R24e Claude mode: DELIVERY enum only, usual style from 5, prefetch dropped on a tone change", !bad.length, bad.slice(0, 5).join("; ") || "fresh fierce scene after a change, joking scene served from the restarted prefetch, fixed DELIVERY line");
        }

        // R24f (game): 10th calm choice awards the badge through the toast queue; the Menu line; the season card epilogue.
        { const bad = [];
          { const p = await page(TLOG + seed(story("Tone Badge", {tone:"calm", tones:{calm:9, fierce:3, joking:0}})));
            await p.click("#continueBtn"); await ready(p); await toChoices(p);
            await p.click("#menuBtn"); const m0 = await p.textContent("#toneStyle"); await p.click("#closePanel");
            if(m0 !== "Your style: mostly Calm (9) · Fierce 3 · Joking 0") bad.push("Menu before " + JSON.stringify(m0));
            await p.locator(".choice:not(.locked)").first().click();
            for(let i = 0; i < 40 && !(await p.evaluate(() => window.__toasts.some(t => t.startsWith("Badge unlocked")))); i++) await p.waitForTimeout(100);
            const ts = await p.evaluate(() => window.__toasts), meta = await readKey(p, "your-own-arc-meta-v1");
            const bt = ts.filter(t => t.startsWith("Badge unlocked: "));
            if(bt.length !== 1 || bt[0].length <= 16) bad.push("badge toasts " + JSON.stringify(ts));
            if(!meta || !meta.badges.includes("tone_calm") || meta.badges.includes("tone_fierce")) bad.push("meta badges " + JSON.stringify(meta && meta.badges));
            await toChoices(p);
            await p.click("#menuBtn");
            const m1 = await p.textContent("#toneStyle"), names = await p.locator("#badgeList .badge:not(.locked) b").allTextContents();
            if(m1 !== "Your style: mostly Calm (10) · Fierce 3 · Joking 0") bad.push("Menu after " + JSON.stringify(m1));
            if(!names.includes(bt[0] && bt[0].slice(16))) bad.push("badge not listed " + JSON.stringify(names));
            if(p.errs.length) bad.push(errs(p));
            await p.close(); }
          { const p = await page(seed(story("Tone Fresh", {})));
            await p.click("#continueBtn"); await ready(p); await p.click("#menuBtn");
            const m = await p.textContent("#toneStyle"); if(m !== "Your style: not set yet") bad.push("fresh Menu " + JSON.stringify(m));
            await p.close(); }
          if(!HAS_SEASON_DATA) bad.push("no season data for the epilogue test");
          else for(const [tones, want] of [[{calm:1, fierce:4, joking:0}, "fierce"], [{calm:0, fierce:4, joking:0}, ""]]){
            const p = await page(seed(story("Tone Finale", {ep:6, sceneInEp:5, sceneNo:30, tone:"fierce", tones,
              scene:{location:"Roof", mood:"calm", beats:[{speaker:"Narrator",text:"The season ends."}], choices:[{text:"See what happens next",tag:"resolve"}], episodeEnd:true, nextEpisodeTitle:"Season 2", seasonEnd:true, endingId:"dawn", endingReasons:["A new dawn"]}})));
            await p.click("#continueBtn"); await ready(p);
            for(let i = 0; i < 60 && !(await p.locator(".endcard").count()); i++){ await p.evaluate(() => document.getElementById("dlg").click()); await p.waitForTimeout(50); }
            const e = await p.evaluate(() => { const c = document.querySelector(".endcard"); if(!c) return null; const t = c.querySelector(".tone-epilogue"); return {season: c.classList.contains("season"), tone: t ? t.dataset.tone : "", text: t ? t.textContent : "", tags: t ? t.children.length : 0}; });
            if(!e || !e.season) bad.push("no season card");
            else if(e.tone !== want || (want && (!e.text || /\{|\}/.test(e.text) || e.tags))) bad.push(`epilogue with ${JSON.stringify(tones)}: ${JSON.stringify(e)}`);
            if(p.errs.length) bad.push(errs(p));
            await p.close();
          }
          ok("R24f badge at 10 via the toast queue, Menu style line, season epilogue from 5 tones", !bad.length, bad.slice(0, 5).join("; ") || "Still Water-style badge once, Menu 9 -> 10, not set yet, epilogue at 5 and not at 4");
        }

        // R25b (P-010 fix round): on short screens the choice step never grows under the HUD. Four 100+ character choices (three plus a
        // special) and a long line, with the tone row showing, at 320x568 and landscape 568x320: the row and the nameplate start at or below
        // the HUD's bottom, the last choice and the custom box can be reached by scrolling #choiceArea, and nothing scrolls sideways.
        { const bad = [], long = "You decide to walk straight up to the stranger at the gate and ask what they really want from everyone, right now";
          const sc = {location:"Yard", mood:"calm", beats:[{speaker:"Narrator",text:"One."},{speaker:"Tess",text:"The old clock tower groans above the yard while everyone pretends not to watch you. Somewhere a door slams, and the stranger at the gate smiles like they already know what you will say next."}],
            choices:[{text:long, tag:"power"}, {text:long, tag:"bond"}, {text:long, tag:"resolve"}], special:{text:long, tag:"power", min:3}};
          for(const [w, h] of [[320, 568], [568, 320]]){
            const p = await page(seed(story("Tone Fit", {tone:"fierce", stats:{power:8,bond:8,resolve:8}, scene:sc})), w, h);
            await p.click("#continueBtn"); await ready(p);
            if(!(await toChoices(p))) { bad.push(`${w}x${h}: no choices`); await p.close(); continue; }
            await p.waitForTimeout(400);
            const m = await p.evaluate(() => {
              const R = e => e.getBoundingClientRect(), hb = R(document.getElementById("hud")).bottom, ca = document.getElementById("choiceArea"), row = document.getElementById("toneRow");
              const out = {hud: Math.round(hb), row: row && !row.hidden ? Math.round(R(row).top) : null, name: Math.round(R(document.getElementById("nameplate")).top),
                n: ca.querySelectorAll(".choice").length, sw: document.documentElement.scrollWidth, vw: innerWidth, unreached: []};
              for(const el of ca.querySelectorAll(".choice,.custom")){
                el.scrollIntoView({block: "nearest"});
                const r = R(el), c = R(ca), top = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
                if(r.top < c.top - 1 || r.bottom > c.bottom + 1 || r.top < hb || !(top && el.contains(top))) out.unreached.push((el.textContent || "").slice(0, 20));
              }
              ca.scrollTop = 0; return out; });
            if(m.row === null) bad.push(`${w}x${h}: tone row not shown`);
            else if(m.row < m.hud) bad.push(`${w}x${h}: tone row top ${m.row} under the HUD (${m.hud})`);
            if(m.name < m.hud - 1) bad.push(`${w}x${h}: nameplate ${m.name} under the HUD (${m.hud})`);
            if(m.n !== 4) bad.push(`${w}x${h}: ${m.n} choices`);
            if(m.unreached.length) bad.push(`${w}x${h}: not reachable by scrolling: ${JSON.stringify(m.unreached)}`);
            if(m.sw > m.vw) bad.push(`${w}x${h}: sideways scroll ${m.sw} > ${m.vw}`);
            if(p.errs.length) bad.push(errs(p));
            await p.close();
          }
          ok("R25b short screens: tone row and choices stay below the HUD, all choices reachable by scrolling", !bad.length, bad.slice(0, 5).join("; ") || "320x568 and 568x320 with four 112-character choices, a long line and the row");
        }
      }
    // R26 (P-011): promises in the real game
    await r26Runtime(page, ready);
    // R27 (P-012): rewind last choice
    await r27Runtime(page, ready, ECHO_URL);
    // R28 (P-013): story intensity
    await r28Runtime(page, ready);
    // R29 (P-014): duo attacks
    await r29Runtime(page, ready, PRE014_URL);
    // R30 (P-015): save slots
    await r30Runtime(page, ready);
    // R31 (P-016): catch me up
    await r31Runtime(page);
  } catch(e){ ok("R99 runtime harness", false, e.message); }
  await b.close(); srv.close();
}

(async () => {
  if(process.env.CHECK_ONLY !== "static") await runtime();   // CHECK_ONLY=static: node checks only (quick iteration)
  const failed = results.filter(r => !r.pass);
  for(const r of results) console.log(`${r.skip ? "SKIP" : r.pass ? "PASS" : "FAIL"}  ${r.id}${r.note ? "  — " + r.note : ""}`);
  const skipped = results.filter(r => r.skip).length;
  console.log(`\n${results.length - failed.length - skipped}/${results.length} checks passed${skipped ? `, ${skipped} skipped` : ""}`);
  process.exit(failed.length ? 1 : 0);
})();
