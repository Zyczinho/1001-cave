'use strict';
// 1001 Corp: a calm progress view of the owner's agent company. Read-only: this module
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
    const name=roleName(r[col(t,'rola')]||''),status=plain(r[col(t,'status')]);
    return {name,letter:(name[0]||'?').toUpperCase(),status,active:!/planowan/i.test(status)};
  }).filter(r=>r.name);
  return {roles,error:roles.length?'':'Tabela zespołu jest pusta'};
}

function readFeeding(dir){
  const text=readText(path.join(dir,'biuro','AKTYWNOSC.md'));
  if(text==null)return {rows:[],error:'Brak pliku biuro/AKTYWNOSC.md'};
  const t=tables(text).find(x=>col(x,'rola')>=0);
  if(!t)return {rows:[],error:'Brak tabeli karmienia w biuro/AKTYWNOSC.md'};
  const get=(r,n)=>col(t,n)>=0?plain(r[col(t,n)]):'';
  return {rows:t.rows.map(r=>({date:get(r,'data'),role:get(r,'rola'),what:get(r,'czym nakarmiona')})),error:''};
}

function readGoals(dir){
  const text=readText(path.join(dir,'cele','CELE.md'));
  if(text==null)return {goals:[],error:'Brak pliku cele/CELE.md'};
  const goals=[];
  for(const part of text.split(/\r?\n(?=##\s)/).filter(p=>/^##\s/.test(p))){
    const title=plain(part.split(/\r?\n/)[0].replace(/^##\s+/,''));
    const t=tables(part).find(x=>col(x,'krok')>=0&&col(x,'status')>=0);
    if(!t)continue;
    const steps=t.rows.map(r=>{
      const s=plain(r[col(t,'status')]).toLowerCase();
      return {step:plain(r[col(t,'krok')]),status:STATUSES.includes(s)?s:'otwarte',date:col(t,'data')>=0?plain(r[col(t,'data')]):'',note:col(t,'uwaga')>=0?plain(r[col(t,'uwaga')]):''};
    }).filter(s=>s.step);
    const done=steps.filter(s=>s.status==='zrobione').length,total=steps.filter(s=>s.status!=='odrzucone').length;
    goals.push({title,steps,done,total,percent:total?Math.round(done/total*100):0});
  }
  return {goals,error:goals.length?'':'Brak celów z tabelą (krok | status) w cele/CELE.md'};
}

function readSessions(dir){
  const folder=path.join(dir,'raporty','sesje');
  let files;try{files=fs.readdirSync(folder);}catch{return {sessions:[],error:'Brak folderu raporty/sesje'};}
  const sessions=files.filter(f=>/^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort().reverse().slice(0,14)
    .map(f=>({date:f.slice(0,10),text:(readText(path.join(folder,f))||'').slice(0,4000)}));
  return {sessions,error:sessions.length?'':'Brak raportów sesji'};
}

function frontmatterDescription(text){
  const fm=/^---\r?\n([\s\S]*?)\r?\n---/.exec(text||'');
  const m=fm&&/^description:\s*(.*)$/m.exec(fm[1]);
  return m?m[1].replace(/^["']|["']$/g,'').trim():'';
}
function readSkills(dir){
  const folder=path.join(dir,'.claude','skills');
  let names;try{names=fs.readdirSync(folder);}catch{return {skills:[],error:'Brak folderu .claude/skills'};}
  const skills=names.sort().map(name=>{
    const text=readText(path.join(folder,name,'SKILL.md'));
    if(text==null)return null;
    const simple=/\*\*Prosto:\*\*\s*(.+)/.exec(text);
    return {name,simple:simple?plain(simple[1]):'',description:frontmatterDescription(text)};
  }).filter(Boolean);
  return {skills,error:skills.length?'':'Brak skilli'};
}

function branchOf(dir){
  const head=readText(path.join(dir,'.git','HEAD'));
  const m=head&&/ref:\s*refs\/heads\/(.+)/.exec(head);
  return m?m[1].trim():'';
}

function corpView(dir=DEFAULT_DIR){
  if(!fs.existsSync(dir))return {dir,missing:true,error:'Nie ma folderu '+dir};
  const team=readTeam(dir),feeding=readFeeding(dir);
  const roles=team.roles.map(r=>({...r,fed:feeding.rows.filter(f=>{
    const who=f.role.toLowerCase();
    return who===r.name.toLowerCase()||(r.active&&who==='wszyscy');
  }).length}));
  const g=readGoals(dir),s=readSessions(dir),k=readSkills(dir);
  return {dir,branch:branchOf(dir),roles,teamError:team.error,feedingError:feeding.error,
    goals:g.goals,goalsError:g.error,sessions:s.sessions,sessionsError:s.error,skills:k.skills,skillsError:k.error};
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

module.exports={tables,section,roleName,corpView,cachedCorpView,DEFAULT_DIR};
