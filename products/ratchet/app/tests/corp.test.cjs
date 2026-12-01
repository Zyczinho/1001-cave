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
    const v=corpView(dir);
    assert.deepEqual(v.roles.map(r=>[r.letter,r.name,r.fed]),[['C','Claudiusz',3],['F','Franek',1],['W','Web',0]]);
    assert.deepEqual(v.roles.map(r=>r.title),['Chief of Staff','wykonawca','']);
    assert.deepEqual([v.goals[0].done,v.goals[0].total,v.goals[0].percent],[1,3,33]);
    assert.equal(v.goals[0].steps[1].status,'odrzucone');
    assert.deepEqual(v.sessions.map(s=>s.date),['2026-11-30','2026-11-29']);
    assert.deepEqual(v.skills,[{name:'s',simple:'Jedno zdanie.',description:'Pełny opis skilla.',roles:[],scope:'unknown'}]);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('missing folder or files give messages, never a crash',()=>{
  assert.equal(corpView(path.join(os.tmpdir(),'nie-ma-takiego-folderu-corp')).missing,true);
  const dir=corpDir({'CLAUDE.md':'# bez tabeli','cele/CELE.md':'## Cel\nbez tabeli'});
  try{
    const v=corpView(dir);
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
    const c=corpView(dir).roles[0];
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
    const v=corpView(dir);
    assert.equal(v.goals[0].total,4);
    assert.equal(v.goals[0].archived,false);
    assert.deepEqual(v.goals.slice(1).map(g=>[g.title,g.archived,g.started,g.finished]),[
      ['Gotowe',true,'2026-11-28','2026-11-30'],['Stary',true,'','']]);
    assert.deepEqual(v.skills[0].roles,['Claudiusz']);
    assert.equal(v.skills[0].scope,'roles');
    assert.equal(v.roles[0].mentions[0].line,long);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('role instructions outside the project show their real plain descriptions when available',()=>{
  const dir=corpDir({'CLAUDE.md':team.replace('| x |','| .claude/agents/c.md |'),
    '.claude/agents/c.md':'skill `sprint-pracy` and skill `nieznany`',
    'global/sprint-pracy/SKILL.md':skill});
  try{
    const v=corpView(dir,path.join(dir,'global'));
    assert.deepEqual(v.externalSkills,[{name:'sprint-pracy',simple:'Jedno zdanie.',description:'Pełny opis skilla.'}]);
    assert.deepEqual(v.roles[0].skills.map(s=>s.name),['nieznany','sprint-pracy']);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('structured report distinguishes participants, task, action and method; old report is only a mention',()=>{
  const {roleMentions}=require('../corp.cjs');
  const reports=[{date:'2026-11-30',text:'## Sklep\n| zadanie | kto | co zrobił | jak |\n|---|---|---|---|\n| Audyt | Claudiusz, Franek | Sprawdzili ceny | fakt-check |\n| Inne | Franek | Kod | testy |\n- Claudiusz wspomniał o Franku'}];
  const r=roleMentions('Claudiusz',reports,['Claudiusz','Franek']);
  assert.deepEqual(r[0],{date:'2026-11-30',line:'Sprawdzili ceny',task:'Audyt',who:'Claudiusz, Franek',how:'fakt-check',structured:true});
  assert.equal(r.length,2);
  assert.equal(r[1].structured,false);
  assert.equal(r[1].task,'Sklep');
  assert.equal(r[1].who,'Claudiusz');
});
test('date groups never classify same-day entries as older, and preserve every entry',()=>{
  const js=fs.readFileSync(path.join(__dirname,'..','ui','panel.js'),'utf8');
  const start=js.indexOf('function roleHistoryGroups('),end=js.indexOf('function corpRoleCard(',start);
  const group=new Function(js.slice(start,end)+';return roleHistoryGroups;')();
  const items=[...Array.from({length:5},(_,i)=>({date:'2026-11-30',i})),{date:'2026-11-29',i:5},{date:'',i:6}];
  assert.deepEqual(group(items).map(([d,rows])=>[d,rows.length]),[['2026-11-30',5],['2026-11-29',1],['',1]]);
});

test('worker card shows assigned skills and participation, but not knowledge history',()=>{
  const js=fs.readFileSync(path.join(__dirname,'..','ui','panel.js'),'utf8');
  const start=js.indexOf('function skillPlain('),end=js.indexOf('function renderCorp(',start);
  const draw=new Function('esc','more','dateKey',js.slice(start,end)+';return corpRoleCard;')(
    v=>String(v??''),(key,summary,body)=>summary+' '+body,()=> '2026-11-30');
  const html=draw({name:'Franek',agentDescription:'Wykonawca',skills:[{name:'sprint-pracy'}],
    feeds:[{date:'2026-11-30',what:'ukryta wiedza'}],mentions:[{date:'2026-11-30',line:'Wykonał audyt',structured:true,task:'Audyt',who:'Franek',how:'testy'},{date:'2026-11-30',line:'Franek wspomniany',structured:false}]},
    {skills:[{name:'sprint-pracy',simple:'Plan pracy.'}]});
  assert.ok(html.includes('Pełny opis roli'));
  assert.ok(html.includes('Umiejętności'));
  assert.ok(html.includes('sprint pracy'));
  assert.ok(html.includes('Plan pracy.'));
  assert.ok(html.includes('Udział w zadaniach'));
  assert.ok(html.includes('Audyt'));
  assert.ok(html.includes('Wzmianka: Franek wspomniany'));
  assert.ok(!html.includes('Nowa wiedza'));
  assert.ok(!html.includes('ukryta wiedza'));
});
