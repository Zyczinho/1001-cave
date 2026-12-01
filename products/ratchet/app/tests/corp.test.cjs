'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {corpView,roleName}=require('../corp.cjs');
// 30.11: the owner lost track of who works and how far the agent company is. Firma reads
// the 1001-cave-corp markdown files read-only; a missing file or table is an empty state.
function corpDir(files){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'corp-'));
  for(const [name,text] of Object.entries(files)){
    fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true});
    fs.writeFileSync(path.join(dir,name),text);
  }
  return dir;
}
const team='## Zespół (aktualny)\n| rola | plik | status |\n|---|---|---|\n| **Claudiusz** — Chief of Staff, szef | x | aktywny |\n| **Franek** — wykonawca | y | aktywny (pilot) |\n| Web (strona, UI) | — | planowany |\n\n## Jak pracujemy\n';
const feeding='| data | rola | czym nakarmiona | plik |\n|---|---|---|---|\n| 2026-11-30 | Claudiusz | a | f |\n| 2026-11-30 | Claudiusz | b | f |\n| 2026-11-30 | wszyscy | c | f |\n';
const goals='# Cele\n\n## Struktura\n| krok | status | data | uwaga |\n|---|---|---|---|\n| A | zrobione | | |\n| B | odrzucone | | zmiana planu |\n| C | w toku | | |\n| D | otwarte | | |\n';
const skill='---\nname: s\ndescription: Pełny opis skilla.\n---\n\n**Prosto:** Jedno zdanie.\n';

test('roles, feeding counts, progress without rejected steps, sessions newest first, skills',()=>{
  const dir=corpDir({'CLAUDE.md':team,'biuro/AKTYWNOSC.md':feeding,'cele/CELE.md':goals,
    'raporty/sesje/2026-11-29.md':'# stara','raporty/sesje/2026-11-30.md':'**Najważniejsze**\n- x','.claude/skills/s/SKILL.md':skill});
  try{
    const v=corpView(dir,{claudeHome:null});
    assert.deepEqual(v.roles.map(r=>[r.letter,r.name,r.fed]),[['C','Claudiusz',3],['F','Franek',1],['W','Web',0]]);
    assert.deepEqual(v.roles.map(r=>r.title),['Chief of Staff','wykonawca','']);
    assert.deepEqual([v.goals[0].done,v.goals[0].total,v.goals[0].percent],[1,3,33]);
    assert.equal(v.goals[0].steps[1].status,'odrzucone');
    assert.deepEqual(v.sessions.map(s=>s.date),['2026-11-30','2026-11-29']);
    assert.deepEqual(v.skills,[{name:'s',simple:'Jedno zdanie.',description:'Pełny opis skilla.',where:'firma',roles:[],scope:'unknown'}]);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('missing folder or files give messages, never a crash',()=>{
  assert.equal(corpView(path.join(os.tmpdir(),'nie-ma-takiego-folderu-corp')).missing,true);
  const dir=corpDir({'CLAUDE.md':'# bez tabeli','cele/CELE.md':'## Cel\nbez tabeli'});
  try{
    const v=corpView(dir,{claudeHome:null});
    assert.deepEqual([v.roles,v.goals,v.sessions,v.skills],[[],[],[],[]]);
    for(const e of [v.teamError,v.feedingError,v.goalsError,v.sessionsError,v.skillsError])assert.ok(e);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('role names come from bold text or the part before a dash or bracket',()=>{
  assert.equal(roleName('**Claudiusz** — Chief of Staff'),'Claudiusz');
  assert.equal(roleName('Research produktów i nisz'),'Research produktów i nisz');
  assert.equal(roleName('Web (strona, UI)'),'Web');
});

test('a role card lists its skills, feedings and what it did in sessions',()=>{
  const dir=corpDir({'CLAUDE.md':team.replace('| x |','| `.claude/agents/c.md` |'),
    '.claude/agents/c.md':'---\nname: c\ndescription: Szef firmy.\n---\nUżywa skilla `wdrozenie` i skill `sprint-pracy`.\n',
    'biuro/AKTYWNOSC.md':feeding.replace('| a | f |','| a | `.claude/skills/s/SKILL.md` |'),
    'raporty/sesje/2026-11-30.md':'- Claudiusz zrobił porządek\n- Franek nic\n- Claudiuszowa to nie on',
    '.claude/skills/s/SKILL.md':skill,'.claude/skills/wdrozenie/SKILL.md':skill});
  try{
    const c=corpView(dir,{claudeHome:null}).roles[0];
    assert.equal(c.agentDescription,'Szef firmy.');
    assert.deepEqual(c.skills,[{name:'s',global:false},{name:'sprint-pracy',global:true},{name:'wdrozenie',global:false}]);
    assert.equal(c.feeds.length,3);
    assert.deepEqual(c.mentions.map(m=>m.line),['Claudiusz zrobił porządek']);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('completed and archived goals, dates, additional steps, role scope and full report lines',()=>{
  const long='Claudiusz '+ 'x'.repeat(5000);
  const live=goals.replace('| D | otwarte | | |','| D | otwarte | | |\n| E | otwarte | | |')+
    '\n## Gotowe\nRozpoczęto: 2026-11-28\nZakończono: 2026-11-30\n| krok | status |\n|---|---|\n| A | zrobione |\n';
  const dir=corpDir({'CLAUDE.md':team.replace('| x |','| .claude/agents/c.md |'),
    '.claude/agents/c.md':'skill `s`','biuro/AKTYWNOSC.md':feeding,
    'cele/CELE.md':live,'cele/ARCHIWUM.md':'## Stary\n| krok | status |\n|---|---|\n| A | zrobione |\n',
    'raporty/sesje/2026-11-30.md':long,'.claude/skills/s/SKILL.md':skill});
  try{
    const v=corpView(dir,{claudeHome:null});
    assert.equal(v.goals[0].total,4);
    assert.equal(v.goals[0].archived,false);
    assert.deepEqual(v.goals.slice(1).map(g=>[g.title,g.archived,g.started,g.finished]),[
      ['Gotowe',true,'2026-11-28','2026-11-30'],['Stary',true,'','']]);
    assert.deepEqual(v.skills[0].roles,['Claudiusz']);
    assert.equal(v.skills[0].scope,'roles');
    assert.equal(v.roles[0].mentions[0].line,long);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

// 01.12: the owner could not find a session by date alone, saw "Ostatnio" lines without the
// task they belonged to, and skills older than the firm (global, BOX2BOX) were invisible.
test('session titles, task of each mention, global and workshop skills with their users',()=>{
  const shop=fs.mkdtempSync(path.join(os.tmpdir(),'warsztat-'));
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'home-'));
  fs.mkdirSync(path.join(shop,'.claude','skills','wrap-up'),{recursive:true});
  fs.writeFileSync(path.join(shop,'.claude','skills','wrap-up','SKILL.md'),skill);
  fs.mkdirSync(path.join(home,'skills','wydanie'),{recursive:true});
  fs.writeFileSync(path.join(home,'skills','wydanie','SKILL.md'),skill);
  const dir=corpDir({'CLAUDE.md':team.replace('| x |','| .claude/agents/c.md |'),
    '.claude/agents/c.md':'## Skille\n`wydanie`, `wrap-up`',
    'projekty/sklep/STAN.md':'# Sklep\nKontekst: Olek · Folder roboczy: `'+shop+'`\n',
    'raporty/sesje/2026-12-01.md':'# Sesja 2026-12-01 — Porządek w zespole\n- Claudiusz ustalił zasady\n\n## AMP Media: telefony\n- Claudiusz sprawdził raport\n',
    '.claude/skills/s/SKILL.md':skill});
  try{
    const v=corpView(dir,{claudeHome:home});
    assert.deepEqual(v.sessions[0].titles,['Porządek w zespole','AMP Media: telefony']);
    assert.deepEqual(v.roles[0].mentions.map(m=>m.task),['Porządek w zespole','AMP Media: telefony']);
    assert.deepEqual(v.skills.map(k=>[k.name,k.where,k.roles]),[['s','firma',[]],['wydanie','globalny',['Claudiusz']],['wrap-up',path.basename(shop),['Claudiusz']]]);
    assert.deepEqual(v.roles[0].skills,[{name:'wrap-up',global:true},{name:'wydanie',global:true}]);
  }finally{for(const d of [dir,shop,home])fs.rmSync(d,{recursive:true,force:true})}
});
