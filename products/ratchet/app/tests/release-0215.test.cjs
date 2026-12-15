'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {corpView,freshness}=require('../corp.cjs');
// 15.12 (owner): roadmap freshness, role skills from workshops and global, payments as a list.
function corpDir(files){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'corp15-'));
  for(const [name,text] of Object.entries(files)){fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true});fs.writeFileSync(path.join(dir,name),text);}
  return dir;
}
const now=new Date(2026,11,15,12);
test('open steps show their age; "w toku" older than 7 days is asleep; no date is flagged',()=>{
  assert.deepEqual(freshness('w toku','2026-12-02',now),{age:13,fresh:'stale'});
  assert.deepEqual(freshness('w toku','2026-12-08',now),{age:7,fresh:''});
  assert.deepEqual(freshness('otwarte','2026-11-01',now),{age:44,fresh:''});
  assert.deepEqual(freshness('otwarte','',now),{age:null,fresh:'undated'});
  assert.deepEqual(freshness('zrobione','',now),{age:null,fresh:''});
  assert.deepEqual(freshness('w toku','2026-12-10 (start 01.12)',now),{age:5,fresh:''});
});
test('a role shows workshop and global skills listed in its "## Skille"',()=>{
  const home=corpDir({'.claude/skills/g1/SKILL.md':'---\nname: g1\ndescription: G\n---\n'});
  const shop=corpDir({'.claude/skills/pricing/SKILL.md':'---\nname: pricing\ndescription: P\n---\n','.claude/skills/ads/SKILL.md':'---\nname: ads\ndescription: A\n---\n'});
  const dir=corpDir({
    'CLAUDE.md':'## Zespół (aktualny)\n| rola | plik | status |\n|---|---|---|\n| **Marcin** — sklep | `.claude/agents/marcin.md` | aktywny |\n\n## Jak\n',
    '.claude/agents/marcin.md':'# Marcin\nW tekście `ads` nie jest skillem roli.\n\n## Skille\nWarsztat: `pricing`. Globalne: `g1`.\n\n## Inne\n',
    'projekty/sklep/STAN.md':'Folder roboczy: `'+shop+'`\n'});
  try{
    const v=corpView(dir,path.join(home,'.claude','skills'));
    const marcin=v.roles.find(r=>r.name==='Marcin');
    assert.deepEqual(marcin.skills.map(s=>s.name),['g1','pricing']);
  }finally{for(const d of [home,shop,dir])fs.rmSync(d,{recursive:true,force:true});}
});
test('payments: one row per bill with status on the right, no tiles mixing currencies',()=>{
  const js=fs.readFileSync(path.join(__dirname,'..','ui','panel.js'),'utf8');
  assert.doesNotMatch(js,/zapłacone i pobrane/);
  assert.match(js,/more\('bills-month'/);
  for(const s of ['Do zapłaty','Zapłacone','pobrane z karty','Potwierdź','po terminie'])assert.ok(js.includes(s),s);
});
