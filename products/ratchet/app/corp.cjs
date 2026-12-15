'use strict';
// 1001 Cave Corp: a calm progress view of the owner's agent company. Read-only: this module
// only reads markdown files in the corp folder and never writes anything there.
const fs=require('node:fs');
const path=require('node:path');

const DEFAULT_DIR=path.join(process.env.USERPROFILE||require('node:os').homedir(),'1001-cave-corp');
const STATUSES=['zrobione','w toku','otwarte','odrzucone'];

function readText(file){try{return fs.readFileSync(file,'utf8').replace(/^﻿/,'');}catch{return null;}}
const plain=s=>String(s||'').replace(/\*\*|`/g,'').trim();

// Markdown tables: returns [{header:[...], rows:[[...]]}] for every table in the text.
function tables(text){
  const out=[];let cur=null;
  for(const raw of String(text||'').split(/\r?\n/)){
    const line=raw.trim();
    if(!line.startsWith('|')){cur=null;continue;}
    const cells=line.replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>c.trim());
    if(!cur){cur={header:cells.map(c=>plain(c).toLowerCase()),rows:[]};out.push(cur);continue;}
    if(cells.every(c=>/^:?-{2,}:?$/.test(c)||c===''))continue;
    cur.rows.push(cells);
  }
  return out;
}
// Text of one "## title" section (up to the next "## ").
function section(text,title){
  const lines=String(text||'').split(/\r?\n/);
  const i=lines.findIndex(l=>l.trim().toLowerCase().startsWith('## '+title.toLowerCase()));
  if(i<0)return null;
  const end=lines.findIndex((l,j)=>j>i&&/^##\s/.test(l));
  return lines.slice(i+1,end<0?undefined:end).join('\n');
}
const col=(t,name)=>t.header.indexOf(name);

// "**Claudiusz** — Chief of Staff…" -> Claudiusz; "Web (strona, UI)" -> Web.
function roleName(cell){
  const bold=/\*\*([^*]+)\*\*/.exec(cell);
  return plain(bold?bold[1]:String(cell).split(/\s+[—–-]\s+|\(/)[0]);
}

function readTeam(dir){
  const text=readText(path.join(dir,'CLAUDE.md'));
  if(text==null)return {roles:[],error:'Brak pliku CLAUDE.md'};
  const sec=section(text,'Zespół');
  const t=sec&&tables(sec).find(x=>col(x,'rola')>=0&&col(x,'status')>=0);
  if(!t)return {roles:[],error:'Brak tabeli „Zespół (aktualny)” w CLAUDE.md'};
  const roles=t.rows.map(r=>{
    const cell=r[col(t,'rola')]||'',name=roleName(cell),status=plain(r[col(t,'status')]);
    const about=plain(cell.replace(/^\s*\*\*[^*]+\*\*\s*[—–-]?\s*/,'')).replace(/^[—–-]\s*/,'');
    const file=col(t,'plik')>=0?plain(r[col(t,'plik')]).replace(/^[—–-]$/,''):'';
    // Short job title under the figure (owner, 01.12): "Chief of Staff", "opiekun kontekstu" — text before the first : , ( —
    const title=(t=>t===name?'':t)(about===name?'':about.split(/[:,(—–]/)[0].trim());
    return {name,letter:(name[0]||'?').toUpperCase(),status,active:!/planowan/i.test(status),about:about===name?'':about,title,file};
  }).filter(r=>r.name);
  return {roles,error:roles.length?'':'Tabela zespołu jest pusta'};
}

function readFeeding(dir){
  const text=readText(path.join(dir,'biuro','AKTYWNOSC.md'));
  if(text==null)return {rows:[],error:'Brak pliku biuro/AKTYWNOSC.md'};
  const t=tables(text).find(x=>col(x,'rola')>=0);
  if(!t)return {rows:[],error:'Brak tabeli karmienia w biuro/AKTYWNOSC.md'};
  const get=(r,n)=>col(t,n)>=0?plain(r[col(t,n)]):'';
  return {rows:t.rows.map(r=>({date:get(r,'data'),role:get(r,'rola'),what:get(r,'czym nakarmiona'),file:get(r,'plik')})),error:''};
}

// Dates are only displayed when the source explicitly records them; a legacy "data"
 // column is a step date, not necessarily the date work started.
function dateField(text,labels){
  for(const line of String(text||'').split(/\r?\n/)){
    const clean=plain(line).replace(/^[-*]\s*/,'');
    const m=/^([^:]+):\s*(\d{4}-\d{2}-\d{2})\b/i.exec(clean);
    if(m&&labels.includes(m[1].trim().toLowerCase()))return m[2];
  }
  return '';
}
// Owner (15.12): the roadmap is only worth what we keep up to date. An open step shows how
// long ago it last moved; "w toku" untouched for over STALE_DAYS days is asleep ("uśpione").
const STALE_DAYS=7;
function freshness(status,date,now=new Date()){
  if(!['w toku','otwarte'].includes(status))return {age:null,fresh:''};
  const m=/(\d{4})-(\d{2})-(\d{2})/.exec(String(date||''));
  if(!m)return {age:null,fresh:'undated'};
  const day=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const age=Math.max(0,Math.round((today-day)/86400000));
  return {age,fresh:status==='w toku'&&age>STALE_DAYS?'stale':''};
}
function readGoals(dir,now=new Date()){
  const text=readText(path.join(dir,'cele','CELE.md'));
  if(text==null)return {goals:[],error:'Brak pliku cele/CELE.md'};
  const goals=[];
  const archive=readText(path.join(dir,'cele','ARCHIWUM.md'))||'';
  for(const [source,archived] of [[text,false],[archive,true]]){
  for(const part of source.split(/\r?\n(?=##\s)/).filter(p=>/^##\s/.test(p))){
    const title=plain(part.split(/\r?\n/)[0].replace(/^##\s+/,''));
    const t=tables(part).find(x=>col(x,'krok')>=0&&col(x,'status')>=0);
    if(!t)continue;
    const steps=t.rows.map(r=>{
      const s=plain(r[col(t,'status')]).toLowerCase();
      const get=(...names)=>{for(const n of names)if(col(t,n)>=0)return plain(r[col(t,n)]);return '';};
      const status=STATUSES.includes(s)?s:'otwarte',date=get('data');
      return {step:get('krok'),status,date,note:get('uwaga'),started:get('rozpoczęto','data rozpoczęcia','start'),finished:get('zakończono','data zakończenia','koniec'),...freshness(status,date,now)};
    }).filter(s=>s.step);
    const done=steps.filter(s=>s.status==='zrobione').length,total=steps.filter(s=>s.status!=='odrzucone').length;
    const completed=total>0&&done===total;
    const starts=steps.map(s=>s.started).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    const ends=steps.filter(s=>s.status==='zrobione').map(s=>s.finished).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    const started=dateField(part,['rozpoczęto','data rozpoczęcia','start'])||starts[0]||'';
    const finished=dateField(part,['zakończono','data zakończenia','koniec'])||(completed&&ends.length===done?ends[ends.length-1]:'')||'';
    // Archive copies never replace a currently active goal.
    const stale=steps.filter(s=>s.fresh==='stale').length,undated=steps.filter(s=>s.fresh==='undated').length;
    if(!archived||!goals.some(g=>g.title===title))goals.push({title,steps,done,total,percent:total?Math.round(done/total*100):0,archived:archived||completed,started,finished,stale,undated});
  }
  }
  return {goals,error:goals.length?'':'Brak celów z tabelą (krok | status) w cele/CELE.md'};
}

// Owner (01.12): a date alone says nothing — every session gets its title. "# Sesja 2026-12-01 — X"
// gives X; every "## heading" is one more session of that day.
function headingTitle(line){
  const h=/^#{1,2}\s+(.+)/.exec(String(line||'').trim());
  return h?plain(h[1]).replace(/^sesja\s+\d{4}-\d{2}-\d{2}\s*[—–-]?\s*/i,'').trim():'';
}
function sessionTitles(text){return String(text||'').split(/\r?\n/).map(headingTitle).filter(Boolean);}
// Owner (01.12): skills older than the firm — global (~/.claude/skills) and each workshop
// folder named by a projekty/*/STAN.md "Folder roboczy" line (e.g. BOX2BOX).
function workshops(dir){
  const out=[];let names;
  try{names=fs.readdirSync(path.join(dir,'projekty'));}catch{return out;}
  for(const name of names.sort()){
    const m=/Folder roboczy:\s*`([^`]+)`/.exec(readText(path.join(dir,'projekty',name,'STAN.md'))||'');
    const folder=m&&m[1].trim();
    if(folder&&!out.some(w=>w.folder===folder))out.push({name:path.basename(folder.replace(/[\/]+$/,''))||name,folder});
  }
  return out;
}
function librarySkills(folder){
  let names;try{names=fs.readdirSync(folder);}catch{return [];}
  return names.sort().map(name=>readSkill(folder,name)).filter(Boolean);
}
function readSessions(dir){
  const folder=path.join(dir,'raporty','sesje');
  let files;try{files=fs.readdirSync(folder);}catch{return {sessions:[],error:'Brak folderu raporty/sesje'};}
  const sessions=files.filter(f=>/^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort().reverse().slice(0,14)
    .map(f=>{const text=readText(path.join(folder,f))||'';return {date:f.slice(0,10),titles:sessionTitles(text),text};});
  return {sessions,error:sessions.length?'':'Brak raportów sesji'};
}

function frontmatterDescription(text){
  const fm=/^---\r?\n([\s\S]*?)\r?\n---/.exec(text||'');
  const m=fm&&/^description:\s*(.*)$/m.exec(fm[1]);
  return m?m[1].replace(/^["']|["']$/g,'').trim():'';
}
function readSkill(folder,name){
  // Only a directory name, never a path from an agent file.
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name))return null;
  const text=readText(path.join(folder,name,'SKILL.md'));
  if(text==null)return null;
  const simple=/\*\*Prosto:\*\*\s*(.+)/.exec(text);
  return {name,simple:simple?plain(simple[1]):'',description:frontmatterDescription(text)};
}
function readSkills(dir){
  const folder=path.join(dir,'.claude','skills');
  let names;try{names=fs.readdirSync(folder);}catch{return {skills:[],error:'Brak folderu .claude/skills'};}
  const skills=names.sort().map(name=>readSkill(folder,name)).filter(Boolean);
  return {skills,error:skills.length?'':'Brak skilli'};
}

function branchOf(dir){
  const head=readText(path.join(dir,'.git','HEAD'));
  const m=head&&/ref:\s*refs\/heads\/(.+)/.exec(head);
  return m?m[1].trim():'';
}

// Skills a role uses: named in its agent file ("skill `x`", or any skill of the book in
// backticks) or touched by one of its feedings. Skills outside the book are global (~/.claude).
// Owner (15.12): global and workshop skills count when the role lists them in its "## Skille".
function roleSkills(agentText,feedRows,book,known=[]){
  const names=new Set();
  const listed=section(agentText,'Skille')||'';
  for(const k of known)if(listed.includes('`'+k+'`'))names.add(k);
  for(const m of String(agentText||'').matchAll(/skill[a-z]*\s+`([\w.-]+)`/gi))names.add(m[1]);
  for(const k of book)if(String(agentText||'').includes('`'+k+'`'))names.add(k);
  for(const f of feedRows)for(const m of f.file.matchAll(/skills\/([\w.-]+)\//g))names.add(m[1]);
  return [...names].sort().map(name=>({name,global:!book.includes(name)}));
}
// Optional report table: zadanie | kto | co zrobił | jak.
// A narrative mention is not proof of execution.
function roleMentions(name,sessions,team=[]){
  const named=person=>new RegExp('(^|[^\\p{L}])'+person.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&')+'(?![\\p{L}])','iu');
  const out=[],re=named(name);
  for(const s of sessions){
    const structured=tables(s.text).filter(t=>col(t,'zadanie')>=0&&col(t,'kto')>=0&&col(t,'co zrobił')>=0);
    for(const t of structured)for(const r of t.rows){
      const get=n=>col(t,n)>=0?plain(r[col(t,n)]):'';
      const who=get('kto');
      if(re.test(who))out.push({date:s.date,line:get('co zrobił'),task:get('zadanie'),who,how:get('jak'),structured:true});
    }
    let heading='';
    for(const line of s.text.split(/\r?\n/)){
      if(/^\s*\|/.test(line))continue;
      const clean=plain(line.replace(/^\s*[-*#]+\s*/,''));
      if(/^#{1,6}\s/.test(line)){heading=clean;continue;}
      if(clean&&re.test(clean)){
        const who=team.filter(person=>named(person).test(clean));
        out.push({date:s.date,line:clean,task:heading,who:who.join(', '),how:'',structured:false});
      }
    }
  }
  return out;
}
// Figures (owner, 30.11): a blocky worker per role instead of a letter. The vest colour
// comes from biuro/postacie.json (Pixel Agents jacket hue), else from a fixed palette.
const VESTS=[205,25,140,280,350,50,180,95];
function readLooks(dir){
  let list;try{list=JSON.parse(readText(path.join(dir,'biuro','postacie.json'))||'[]');}catch{list=[];}
  const looks={};
  for(const p of Array.isArray(list)?list:[]){
    if(!p||typeof p.name!=='string')continue;
    const j=p.colors&&p.colors.jacket,h=Number(j&&j.h);
    looks[p.name.toLowerCase()]={hue:Number.isFinite(h)?((h%360)+360)%360:null,dark:Number(j&&j.b)<-30,
      hair:!!p.hair,beard:!!(p.beard||(p.colors&&p.colors.beard)),grey:/white|grey|gray/i.test(String(p.colors&&p.colors.beard&&p.colors.beard.palette||'')),woman:/kobieta|woman|female|ludka/i.test(String(p.body||''))};
  }
  return looks;
}
function figureFor(name,index,looks){
  const l=looks[name.toLowerCase()]||{};
  const hue=l.hue??VESTS[index%VESTS.length];
  return {vest:'hsl('+hue+','+(l.dark?'55%,38%':'65%,50%')+')',hair:l.hair??true,beard:!!l.beard,grey:!!l.grey,woman:!!l.woman};
}

// 15.12 (owner, bolączka nr 1-2): "Gdzie skończyłem" — per project one line of where work
// stopped (the "## Teraz" section of projekty/<name>/STAN.md, Olek keeps it) plus a ready
// brief for "Kontynuuj", so a new Claude session starts from STAN instead of old chats.
function oneLine(text,max=260){
  const para=String(text||'').split(/\r?\n\s*\r?\n/).map(p=>p.trim()).find(Boolean)||'';
  const flat=plain(para.replace(/^[-*]\s+/gm,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')).replace(/\s+/g,' ');
  return flat.length>max?flat.slice(0,max-1).replace(/\s+\S*$/,'')+'…':flat;
}
function readProjects(dir){
  let names;try{names=fs.readdirSync(path.join(dir,'projekty'));}catch{return [];}
  const out=[];
  for(const name of names){
    const file=path.join(dir,'projekty',name,'STAN.md'),text=readText(file);
    if(text==null)continue;
    const first=text.split(/\r?\n/).find(l=>/^#\s/.test(l))||'';
    const title=plain(first.replace(/^#\s+/,'').replace(/^STAN\s*[—–-]\s*/i,''))||name;
    const updated=(/Aktualizacja:\s*(\d{4}-\d{2}-\d{2})/.exec(text)||[])[1]||'';
    const folder=((/Folder roboczy:\s*`([^`]+)`/.exec(text)||[])[1]||'').trim();
    const now=oneLine(section(text,'Teraz'));
    let mtime=0;try{mtime=fs.statSync(file).mtimeMs;}catch{}
    const short=title.replace(/\s*\(.*\)\s*$/,'');
    const brief=['▶ Claudiusz: kontynuujemy projekt '+short+'.',
      'Brief: '+file+' (sekcja „Teraz”, nie czytaj starej historii).',
      now?'Gdzie skończyłem: '+now:'Gdzie skończyłem: brak sekcji „Teraz” w STAN — Olek ją uzupełni.',
      folder?'Folder roboczy: '+folder:''].filter(Boolean).join('\n');
    out.push({name,title,updated,folder,now,brief,mtime});
  }
  return out.sort((a,b)=>b.mtime-a.mtime).map(({mtime,...p})=>({...p,changed:new Date(mtime||0).toISOString()}));
}

function corpView(dir=DEFAULT_DIR,globalSkillsDir=path.join(process.env.USERPROFILE||require('node:os').homedir(),'.claude','skills')){
  if(!fs.existsSync(dir))return {dir,missing:true,error:'Nie ma folderu '+dir};
  const team=readTeam(dir),feeding=readFeeding(dir);
  const g=readGoals(dir),s=readSessions(dir),k=readSkills(dir);
  const book=k.skills.map(x=>x.name),looks=readLooks(dir);
  const shelves=[{where:'globalny',skills:librarySkills(globalSkillsDir)},
    ...workshops(dir).map(w=>({where:w.name,skills:librarySkills(path.join(w.folder,'.claude','skills'))}))];
  const known=[...new Set(shelves.flatMap(l=>l.skills.map(x=>x.name)))].filter(n=>!book.includes(n));
  const roles=team.roles.map((r,i)=>{
    const feeds=feeding.rows.filter(f=>{const who=f.role.toLowerCase();return who===r.name.toLowerCase()||(r.active&&who==='wszyscy');}).sort((a,b)=>b.date.localeCompare(a.date));
    const agentText=r.file&&/\.md$/.test(r.file)?readText(path.join(dir,...r.file.split('/'))):null;
    return {...r,figure:figureFor(r.name,i,looks),fed:feeds.length,feeds,agentDescription:frontmatterDescription(agentText),
      skills:roleSkills(agentText,feeds.filter(f=>f.role.toLowerCase()!=='wszyscy'),book,known),
      mentions:r.active?roleMentions(r.name,s.sessions,team.roles.map(x=>x.name)):[]};
  });
  // A repo skill is available to the project, but evidence of a role association
  // is not evidence that the skill was actually invoked.
  const skills=k.skills.map(skill=>{
    const assigned=roles.filter(r=>r.skills.some(x=>x.name===skill.name&&!x.global)).map(r=>r.name);
    const shared=feeding.rows.some(f=>f.role.toLowerCase()==='wszyscy'&&f.file.includes('skills/'+skill.name+'/'));
    return {...skill,roles:assigned,scope:shared?'project':assigned.length?'roles':'unknown'};
  });
  const externalNames=[...new Set(roles.flatMap(r=>r.skills.filter(k=>k.global).map(k=>k.name)))];
  const libraries=shelves
    .map(l=>({...l,skills:l.skills.filter(x=>!book.includes(x.name)).map(x=>({...x,where:l.where,roles:roles.filter(r=>r.skills.some(k=>k.name===x.name)).map(r=>r.name)}))}))
    .filter(l=>l.skills.length);
  const libFind=name=>{for(const l of libraries){const x=l.skills.find(k=>k.name===name);if(x)return x;}return null;};
  const externalSkills=externalNames.map(name=>readSkill(globalSkillsDir,name)||libFind(name)).filter(Boolean);
  return {dir,branch:branchOf(dir),roles,externalSkills,libraries,teamError:team.error,feedingError:feeding.error,
    projects:readProjects(dir),goals:g.goals,goalsError:g.error,sessions:s.sessions,sessionsError:s.error,skills,skillsError:k.error};
}

// The panel polls every few seconds; the files change a few times a day.
let cache={at:0,view:null};
function cachedCorpView(dir=process.env.RATCHET_CORP_DIR||DEFAULT_DIR,maxAgeMs=20000){
  if(!cache.view||Date.now()-cache.at>maxAgeMs||cache.view.dir!==dir){
    try{cache={at:Date.now(),view:corpView(dir)};}
    catch(e){cache={at:Date.now(),view:{dir,error:'Nie udało się odczytać: '+e.message}};}
  }
  return cache.view;
}

module.exports={readProjects,oneLine,freshness,readGoals,STALE_DAYS,sessionTitles,workshops,tables,section,roleName,roleSkills,roleMentions,corpView,cachedCorpView,DEFAULT_DIR};
