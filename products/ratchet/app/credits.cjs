'use strict';
// Kredyty: read-only view of where Claude Code usage goes, from local transcripts
// (~/.claude/projects/<project>/<session>.jsonl, plus <session>/subagents/*.jsonl).
// Assistant lines carry message.usage; one API call is split over several lines with the
// same message.id, so usage is counted once per id. Units are price-weighted so the
// percentages track what eats the limit: cache read 0.1, input 1, cache write 1.25, output 5.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');

const DEFAULT_ROOT=path.join(os.homedir(),'.claude','projects');
const WEIGHT={read:0.1,input:1,write:1.25,output:5};
const BIG_RESULT=20000; // characters in one tool result line that count as "large"

function startOfDay(now){const d=new Date(now);d.setHours(0,0,0,0);return d.getTime();}
function listFiles(root,since){
  const out=[];
  let projects=[];try{projects=fs.readdirSync(root,{withFileTypes:true}).filter(d=>d.isDirectory());}catch{return out;}
  const fresh=f=>{try{return fs.statSync(f).mtimeMs>=since;}catch{return false;}};
  for(const p of projects){
    const dir=path.join(root,p.name);let items=[];try{items=fs.readdirSync(dir,{withFileTypes:true});}catch{continue;}
    for(const it of items){
      if(it.isFile()&&it.name.endsWith('.jsonl')){const f=path.join(dir,it.name);if(fresh(f))out.push({file:f,project:p.name,session:it.name.slice(0,-6)});}
      else if(it.isDirectory()){
        const sub=path.join(dir,it.name,'subagents');let subs=[];try{subs=fs.readdirSync(sub).filter(n=>n.endsWith('.jsonl'));}catch{}
        for(const n of subs){const f=path.join(sub,n);if(fresh(f))out.push({file:f,project:p.name,session:it.name,subagent:true});}
      }
    }
  }
  return out;
}
function projectLabel(cwd,dirName){
  if(dirName.includes('claude-mem-observer'))return 'wtyczka';
  if(cwd){const parts=String(cwd).split(/[\\/]/).filter(Boolean);const wt=parts.indexOf('worktrees');return wt>1?parts[wt-2]:parts[parts.length-1];}
  return dirName.replace(/^C--Users-[^-]+-/,'');
}
function emptyWindow(){return {units:0,kinds:{read:0,write:0,output:0},sessions:new Map(),images:0,bigResults:0};}
function addSession(w,key,meta){if(!w.sessions.has(key))w.sessions.set(key,{units:0,calls:0,prompts:0,...meta});return w.sessions.get(key);}

function scanFile(entry,windows,titles){
  let text;try{text=fs.readFileSync(entry.file,'utf8');}catch{return;}
  const seen=new Set();let cwd='';
  // claude-mem writes many tiny background sessions; one row says more than twenty 1% rows.
  const mem=entry.project.includes('claude-mem-observer');
  const key=mem?'claude-mem':entry.session;if(mem)titles.set(key,'claude-mem: notatki w tle');
  for(const line of text.split('\n')){
    if(!line)continue;
    if(line.startsWith('{"type":"custom-title"')){try{const o=JSON.parse(line);if(o.customTitle)titles.set(entry.session,o.customTitle);}catch{}continue;}
    let o=null;
    if(line.includes('"type":"assistant"')&&line.includes('"usage"')){try{o=JSON.parse(line);}catch{continue;}}
    const isAsst=o?.type==='assistant',isUser=!isAsst&&line.includes('"type":"user"');
    if(!isAsst&&!isUser)continue;
    const ts=Date.parse((line.match(/"timestamp":"([^"]+)"/)||[])[1]||'');
    if(!Number.isFinite(ts))continue;
    const hits=windows.filter(w=>ts>=w.since);
    if(!hits.length)continue;
    if(isUser){
      // Not parsed: tool results can be megabytes. Count screenshots and large outputs by text.
      const images=(line.match(/"type":"image"/g)||[]).length;
      const toolResult=line.includes('"tool_result"');
      const prompt=!toolResult&&!line.includes('"isMeta":true')&&!entry.subagent;
      for(const w of hits){
        w.data.images+=images;if(toolResult&&line.length>BIG_RESULT)w.data.bigResults++;
        if(prompt)addSession(w.data,key,{project:entry.project}).prompts++;
      }
      continue;
    }
    const m=o.message||{},u=m.usage;if(!u)continue;
    if(m.id){if(seen.has(m.id))continue;seen.add(m.id);}
    if(!cwd&&o.cwd)cwd=o.cwd;
    const n=k=>Number(u[k])||0;
    const read=n('cache_read_input_tokens')*WEIGHT.read;
    const write=n('cache_creation_input_tokens')*WEIGHT.write+n('input_tokens')*WEIGHT.input;
    const output=n('output_tokens')*WEIGHT.output;
    for(const w of hits){
      const d=w.data;d.kinds.read+=read;d.kinds.write+=write;d.kinds.output+=output;d.units+=read+write+output;
      const s=addSession(d,key,{project:entry.project});s.units+=read+write+output;s.calls++;if(cwd&&!s.cwd)s.cwd=cwd;
    }
  }
}
const pct=(v,t)=>t>0?Math.round(v*100/t):0;
function summarize(d,titles){
  const kinds=[['read','Czytanie historii z cache'],['write','Nowy kontekst (wczytane pliki, wyniki narzędzi)'],['output','Odpowiedzi modelu']]
    .map(([k,label])=>({key:k,label,percent:pct(d.kinds[k],d.units)}));
  const sessions=[...d.sessions.entries()].filter(([,s])=>s.units>0).sort((a,b)=>b[1].units-a[1].units).map(([id,s])=>({
    id,title:titles.get(id)||'',project:projectLabel(s.cwd,s.project),percent:pct(s.units,d.units),prompts:s.prompts,calls:s.calls}));
  return {units:Math.round(d.units),kinds,sessions:sessions.slice(0,8),more:Math.max(0,sessions.length-8),top:sessions[0]||null,images:d.images,bigResults:d.bigResults};
}
function creditsView(root=DEFAULT_ROOT,now=Date.now()){
  const windows=[{key:'hours5',since:now-5*3600e3,data:emptyWindow()},{key:'today',since:startOfDay(now),data:emptyWindow()}];
  const titles=new Map();
  for(const f of listFiles(root,Math.min(...windows.map(w=>w.since))))scanFile(f,windows,titles);
  const out={root,at:now};for(const w of windows)out[w.key]=summarize(w.data,titles);
  return out;
}
let cache={at:0,view:null};
function cachedCreditsView(root=process.env.RATCHET_CLAUDE_PROJECTS||DEFAULT_ROOT,maxAgeMs=60000){
  if(!cache.view||Date.now()-cache.at>maxAgeMs||cache.view.root!==root){
    try{cache={at:Date.now(),view:creditsView(root)};}
    catch(e){cache={at:Date.now(),view:{root,error:'Nie udało się odczytać: '+e.message}};}
  }
  return cache.view;
}
module.exports={creditsView,cachedCreditsView,WEIGHT};
