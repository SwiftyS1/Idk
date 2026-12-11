// Checks for Prompt Sharpener: beast prompt schema + headless smoke test.
// Usage: node prompt-sharpener/tools/check.js
const fs=require('fs'),path=require('path');
const file=path.join(__dirname,'..','index.html');
const html=fs.readFileSync(file,'utf8');
let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++};

const m=html.match(/<script type="application\/json" id="beast-data">([\s\S]*?)<\/script>/);
ok(!!m,'beast-data block exists');
let list=[];try{list=JSON.parse(m[1])}catch(e){ok(false,'beast-data parses: '+e.message)}
ok(Array.isArray(list)&&list.length===15,`15 beast prompts (found ${list.length})`);
const KEYS=['id','name','use','summary','prompt'],USES=['Coding','Writing','Research','Planning & analysis'];
const SECTIONS=['Role:','Goal:','Steps:','Constraints:','Output format:','Success criteria:'];
const ids=new Set(),names=new Set();
for(const p of list){
  const tag=p&&p.id||'(no id)';
  ok(KEYS.every(k=>typeof p[k]==='string'&&p[k].trim()),`${tag}: all fields are non-empty strings`);
  ok(Object.keys(p).length===KEYS.length,`${tag}: no extra fields`);
  ok(/^beast-[a-z0-9-]+$/.test(p.id),`${tag}: id format`);
  ok(!ids.has(p.id)&&!names.has(p.name),`${tag}: unique id and name`);ids.add(p.id);names.add(p.name);
  ok(USES.includes(p.use),`${tag}: known use case`);
  const w=p.prompt.split(/\s+/).filter(Boolean).length;
  ok(w>=120&&w<=300,`${tag}: ${w} words within 120-300`);
  ok(SECTIONS.every(sec=>p.prompt.includes(sec)),`${tag}: has role, goal, steps, constraints, output format, success criteria`);
  ok(/\{\{[^}]+\}\}/.test(p.prompt),`${tag}: has {{placeholders}}`);
  ok(!/<\/?script/i.test(p.prompt),`${tag}: no markup`);
}
ok(USES.every(u=>list.some(p=>p.use===u)),'every use case covered');
const allIds=[...html.matchAll(/\sid="([^"$]+)"/g)].map(x=>x[1]);
ok(allIds.length===new Set(allIds).size,'no duplicate element ids in the page');

(async()=>{
  const {chromium}=require('playwright');const b=await chromium.launch();const errs=[];
  for(const [w,h] of [[1280,900],[390,844]]){
    const pg=await b.newPage({viewport:{width:w,height:h}});pg.on('pageerror',e=>errs.push(e.message));
    await pg.goto('file://'+file);
    ok(await pg.locator('#lib article').count()===15,`${w}px: library shows 15 cards`);
    await pg.click('#usef button[data-u="Research"]');
    ok(await pg.locator('#lib article').count()===list.filter(p=>p.use==='Research').length,`${w}px: use-case filter works`);
    await pg.click('#lib article button[data-act="use"]');
    ok((await pg.inputValue('#raw')).startsWith('Role:'),`${w}px: "Use this" loads the prompt`);
    ok(await pg.inputValue('#mode')==='general'&&await pg.inputValue('#target')==='claude'&&await pg.isChecked('#beast'),`${w}px: research prompt sets General, Claude and Beast`);
    await pg.click('#usef button[data-u="Coding"]');await pg.click('#lib article button[data-act="use"]');
    ok(await pg.inputValue('#mode')==='agent'&&await pg.inputValue('#target')==='code',`${w}px: coding prompt sets Agent mode and coding agent target`);
    await pg.click('#usef button[data-u="Writing"]');await pg.click('#lib article button[data-act="use"]');
    ok(await pg.inputValue('#mode')==='writing'&&await pg.inputValue('#target')==='claude',`${w}px: writing prompt switches away from coding agent target`);
    await pg.fill('#raw','add login to my app');await pg.check('#beast');await pg.click('#go');await pg.waitForTimeout(300);
    const out=await pg.textContent('#result');
    ok(/process/i.test(out)&&/success.criteria/i.test(out),`${w}px: beast toggle shapes the fallback rewrite`);
    ok(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${w}px: no sideways scroll`);
    await pg.close();
  }
  ok(errs.length===0,'no page errors '+(errs.join('; ')));
  await b.close();
  console.log(fails?`\n${fails} FAILED`:'\nAll checks passed');process.exit(fails?1:0);
})().catch(e=>{console.log('FAIL smoke test:',e.message);process.exit(1)});
