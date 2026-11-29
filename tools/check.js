#!/usr/bin/env node
/* Game quality gate. Every lesson in agent/LESSONS.md that can be checked automatically lives here,
   so a mistake that was fixed once fails loudly if it ever comes back.
   Usage: node tools/check.js [path/to/game.html]   (exit code 0 = all passed) */
const fs = require("fs"), path = require("path");
const FILE = path.resolve(process.argv[2] || path.join(__dirname, "..", "anime-arc.html"));
const URL = "file://" + FILE;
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
let HAS_BOND_DATA = false;
try {
  const ej = js.slice(js.indexOf("/* ---------- built-in story engine"), js.indexOf("/* ---------- scene generation"));
  const clean = (x, n) => String(x ?? "").slice(0, n), PALETTE = ["#ffffff"], SCENES_PER_EP = 5;
  const D = eval("(()=>{" + ej.replace("const Engine = (() => {", "").split("  function rng(seed)")[0] + ";return {W,EVENTS,FINALES,OPENERS,TWISTS,CHAINS,BS:typeof BOND_SCENES!=='undefined'?BOND_SCENES:null,BT:typeof BOND_THEMES!=='undefined'?BOND_THEMES:null};})()");
  const bad = [];
  const beatOk = l => /^[NHTARMXQ]\|/.test(l);
  D.EVENTS.forEach(e => { if(e.c.map(c=>c[1]).sort().join() !== "bond,power,resolve") bad.push("event tags: " + e.t); if(!e.b.every(beatOk)) bad.push("event beat: " + e.t); if(!e.m) bad.push("event memory: " + e.t); });
  D.FINALES.forEach((f,i) => { if(!f.b.every(beatOk)) bad.push("finale " + i); });
  (D.CHAINS||[]).forEach(c => { if(c.parts.length !== 5) bad.push("chain length: " + c.t); c.parts.forEach((p,i) => { if(i<4 && p.c.map(x=>x[1]).sort().join() !== "bond,power,resolve") bad.push(`chain ${c.t} part ${i+1} tags`); if(!p.b.every(beatOk)) bad.push(`chain ${c.t} part ${i+1} beat`); }); });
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
  ok("L09 story content well-formed", !bad.length, bad.slice(0,8).join("; ") || `${D.EVENTS.length} events, ${(D.CHAINS||[]).length} chains, ${Object.keys(D.W).length} worlds, ${bondNote}`);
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
      if(!sc.beats.some(b => b.speaker === names[role])) bad.push(`${world} ${role}${tier}: ${names[role]} never speaks`);
    }
  }
  ok("L10 bond engine (growth + interlude scenes)", !bad.length, bad.slice(0,6).join("; ") || (HAS_BOND_DATA ? `${worlds.length} worlds x 9 bond moments built` : "growth checked; bond scenes not present yet, so interlude building was not exercised"));
} catch(e){ ok("L10 bond engine (growth + interlude scenes)", false, e.message); }

/* ---------- runtime checks ---------- */
const MOCK = (delay) => `window.__calls=0;window.__prompts=[];window.claude={use:async n=>n==='sample'?Object.assign(async()=>({text:''}),{json:async(p,o)=>{window.__calls++;window.__prompts.push(p);await new Promise((r,j)=>{const t=setTimeout(r,${delay});o&&o.signal&&o.signal.addEventListener('abort',()=>{clearTimeout(t);j({code:'cancelled'})})});const fin=p.includes('FINAL scene');return {episodeTitle:p.includes('FIRST scene')?'Ep':'',location:'Rooftop',time:'dusk',mood:fin?'battle':'calm',beats:[{speaker:'Narrator',text:'Beat one.'},{speaker:'Rin',text:'Beat two!'}],choices:[{text:'A',tag:'power'},{text:'B',tag:'bond'},{text:'C',tag:'resolve'}],special:{text:'Big',tag:'power',min:3},newCharacters:[{name:'Rin',role:'Rival',color:'#ff0000'}],bondChanges:{Rin:2,rin:2,RIN:2},memory:'m',episodeEnd:fin,nextEpisodeTitle:fin?'Next':'',keyChoice:fin?'k':''}}}):null};`;

async function runtime(){
  let chromium;
  try { ({chromium} = require("playwright")); } catch(e){ ok("R00 playwright available", false, "install or use the preinstalled Playwright"); return; }
  const b = await chromium.launch();
  const page = async (init, w=390, h=844) => { const p = await b.newPage({viewport:{width:w,height:h}}); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("dialog", d => { p.errs.push("DIALOG " + d.message()); d.dismiss(); }); if(init) await p.addInitScript(init); await p.goto(URL); return p; };
  const ready = async (p) => { for(let i=0;i<60;i++){ if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{}); if(await p.isVisible("#dlg") && (await p.textContent("#line")).length) return true; await p.waitForTimeout(100); } return false; };
  const pump = async (p, scenes) => {
    for(let n=0; n<scenes; n++){
      for(let i=0;i<30;i++){ if(await p.locator(".endcard").count()) await p.locator(".endcard button").first().click().catch(()=>{}); if(await p.locator(".titlecard").count()) await p.click(".titlecard").catch(()=>{}); if(await p.locator(".choice:not(.locked)").count()) break; await p.click("#line").catch(()=>{}); await p.waitForTimeout(30); }
      const ch = p.locator(".choice:not(.locked)"); const k = await ch.count(); if(!k) return false;
      await ch.nth(n % k).click(); await p.waitForTimeout(450);
    }
    return true;
  };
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
  } catch(e){ ok("R99 runtime harness", false, e.message); }
  await b.close();
}

(async () => {
  await runtime();
  const failed = results.filter(r => !r.pass);
  for(const r of results) console.log(`${r.skip ? "SKIP" : r.pass ? "PASS" : "FAIL"}  ${r.id}${r.note ? "  — " + r.note : ""}`);
  const skipped = results.filter(r => r.skip).length;
  console.log(`\n${results.length - failed.length - skipped}/${results.length} checks passed${skipped ? `, ${skipped} skipped` : ""}`);
  process.exit(failed.length ? 1 : 0);
})();
