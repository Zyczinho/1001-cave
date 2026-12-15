'use strict';
// Notatki głosowe (owner, 15.12): the iPhone shortcut "Notatka głosowa" saves a recording to
// iCloud Drive/VoiceInbox. iCloud is only a waiting room: Rachet copies each recording to a
// plain folder on this computer, turns it into text locally (ffmpeg -> whisper.cpp, nothing
// leaves the computer) and only then deletes it from iCloud. A failed note stays in iCloud.
// "do Olka" copies the text as a ready message for Olek (skill notatka-glosowa).
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFile}=require('node:child_process');

const AUDIO=/\.(m4a|mp3|wav|aac|caf|ogg|flac)$/i;
const STABLE_MS=10000;      // a file still syncing keeps changing; wait until it is quiet
const MAX_TRIES=3;

function home(){return process.env.USERPROFILE||os.homedir();}
function paths(env=process.env){
  const base=env.RATCHET_DATA_DIR||path.join(home(),'Ratchet-dane');
  const whisper=path.join(base,'whisper');
  return {
    notes:env.RATCHET_NOTES_DIR||path.join(base,'Notatki'),
    ffmpeg:env.RATCHET_FFMPEG||path.join(base,'ffmpeg','bin','ffmpeg.exe'),
    whisper:env.RATCHET_WHISPER||path.join(whisper,'bin','whisper-cli.exe'),
    model:env.RATCHET_WHISPER_MODEL||path.join(whisper,'model','ggml-small.bin')
  };
}
// iCloud for Windows puts iCloud Drive in %USERPROFILE%\iCloudDrive; a Shortcuts "Save File"
// lands either in the root, in "Shortcuts" or in the Shortcuts app container.
function inboxCandidates(env=process.env){
  if(env.RATCHET_VOICE_INBOX)return [env.RATCHET_VOICE_INBOX];
  const drive=path.join(home(),'iCloudDrive');
  return [path.join(drive,'VoiceInbox'),path.join(drive,'Shortcuts','VoiceInbox'),path.join(drive,'iCloud~is~workflow~my~workflows','VoiceInbox')];
}
function findInbox(env=process.env){return inboxCandidates(env).find(d=>{try{return fs.statSync(d).isDirectory();}catch{return false;}})||'';}

// 2026-12-15_08-15-23.m4a -> "2026-12-15 08:15"; any other name keeps the file's own time.
function noteDate(name,mtimeMs){
  const m=/(\d{4}-\d{2}-\d{2})[_ T](\d{2})[-.:](\d{2})/.exec(name);
  if(m)return m[1]+' '+m[2]+':'+m[3];
  const d=new Date(mtimeMs||Date.now()),p=n=>String(n).padStart(2,'0');
  return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes());
}
function baseName(name,mtimeMs){
  const stem=path.basename(name,path.extname(name)).replace(/[^\p{L}\p{N}_.-]+/gu,'_').slice(0,80);
  return /\d{4}-\d{2}-\d{2}/.test(stem)?stem:noteDate(name,mtimeMs).replace(' ','_').replace(':','-')+'_'+stem;
}
// Files ready to take: audio, not empty, not changed for STABLE_MS.
function readyFiles(inbox,now=Date.now()){
  let names;try{names=fs.readdirSync(inbox);}catch{return [];}
  return names.filter(n=>AUDIO.test(n)&&!n.startsWith('.')).map(n=>{
    try{const st=fs.statSync(path.join(inbox,n));return {name:n,file:path.join(inbox,n),size:st.size,mtimeMs:st.mtimeMs};}catch{return null;}
  }).filter(f=>f&&f.size>0&&now-f.mtimeMs>=STABLE_MS).sort((a,b)=>a.mtimeMs-b.mtimeMs);
}

function run(cmd,args){
  return new Promise((resolve,reject)=>execFile(cmd,args,{windowsHide:true,timeout:15*60000,maxBuffer:8*1024*1024},(err,stdout,stderr)=>{
    if(err)reject(new Error((String(stderr||'').trim().split(/\r?\n/).pop()||err.message).slice(0,200)));else resolve(stdout);
  }));
}
function missingTools(p=paths()){
  return [['ffmpeg',p.ffmpeg],['whisper.cpp',p.whisper],['model Whisper',p.model]].filter(([,f])=>!fs.existsSync(f)).map(([n])=>n);
}

// One recording: copy -> 16 kHz WAV -> text -> check both files -> delete from iCloud.
async function processFile(f,p=paths(),runner=run){
  fs.mkdirSync(p.notes,{recursive:true});
  const base=baseName(f.name,f.mtimeMs),ext=path.extname(f.name).toLowerCase();
  const audio=path.join(p.notes,base+ext),textFile=path.join(p.notes,base+'.txt'),wav=path.join(os.tmpdir(),'rachet-'+process.pid+'-'+base+'.wav');
  fs.copyFileSync(f.file,audio);
  if(fs.statSync(audio).size!==f.size)throw new Error('Kopia nagrania niepełna');
  try{
    await runner(p.ffmpeg,['-y','-hide_banner','-loglevel','error','-i',audio,'-ar','16000','-ac','1','-c:a','pcm_s16le',wav]);
    await runner(p.whisper,['-m',p.model,'-l','pl','-nt','-np','-otxt','-of',path.join(p.notes,base),'-f',wav]);
  }finally{try{fs.unlinkSync(wav);}catch{}}
  const text=fs.existsSync(textFile)?fs.readFileSync(textFile,'utf8').trim():'';
  if(!text)throw new Error('Whisper nie zwrócił tekstu');
  fs.unlinkSync(f.file); // only now: the copy and its text are safe on this computer
  return {base,audio,textFile,text};
}

// Small memory next to the notes: failures per file and which notes went to Olek.
function metaFile(p){return path.join(p.notes,'.ratchet-notatki.json');}
function readMeta(p){try{const m=JSON.parse(fs.readFileSync(metaFile(p),'utf8'));return {failed:m.failed||{},sent:m.sent||{}};}catch{return {failed:{},sent:{}};}}
function writeMeta(p,m){fs.mkdirSync(p.notes,{recursive:true});fs.writeFileSync(metaFile(p),JSON.stringify(m,null,1));}

class VoiceInbox{
  constructor({env=process.env,runner=run,onNote=()=>{}}={}){this.env=env;this.runner=runner;this.onNote=onNote;this.working=false;this.lastError='';this.lastCheck='';}
  get paths(){return paths(this.env);}
  async tick(now=Date.now()){
    if(this.working)return 0;
    const inbox=findInbox(this.env),p=this.paths;
    this.lastCheck=new Date(now).toISOString();
    if(!inbox||missingTools(p).length)return 0;
    this.working=true;let done=0;
    try{
      const meta=readMeta(p);
      for(const f of readyFiles(inbox,now)){
        const key=f.name+'|'+f.size;
        if((meta.failed[key]||0)>=MAX_TRIES)continue;
        try{const note=await processFile(f,p,this.runner);delete meta.failed[key];done++;this.lastError='';this.onNote(note);}
        catch(e){meta.failed[key]=(meta.failed[key]||0)+1;this.lastError=f.name+': '+e.message;}
        writeMeta(p,meta);
      }
    }finally{this.working=false;}
    return done;
  }
  markSent(base){const p=this.paths,m=readMeta(p);m.sent[base]=new Date().toISOString();writeMeta(p,m);}
  view(limit=20){
    const p=this.paths,inbox=findInbox(this.env),meta=readMeta(p);
    let notes=[];
    try{
      notes=fs.readdirSync(p.notes).filter(n=>n.endsWith('.txt')).map(n=>{
        const base=n.slice(0,-4),file=path.join(p.notes,n);
        const text=fs.readFileSync(file,'utf8').trim(),mtime=fs.statSync(file).mtimeMs;
        return {base,date:noteDate(base,mtime),text,sent:meta.sent[base]||'',mtime};
      }).sort((a,b)=>b.mtime-a.mtime).slice(0,limit).map(({mtime,...n})=>n);
    }catch{}
    const waiting=inbox?readyFiles(inbox,Number.MAX_SAFE_INTEGER).length:0;
    const stuck=Object.values(meta.failed).filter(n=>n>=MAX_TRIES).length;
    return {inbox,inboxCandidates:inboxCandidates(this.env),notesDir:p.notes,missing:missingTools(p),working:this.working,waiting,stuck,lastError:this.lastError,notes};
  }
}
// Ready message for Olek: the note as said, Olek splits it into facts (skill notatka-glosowa).
function olekBrief(note){return '▶ Olek: notatka głosowa z '+note.date+' (skill notatka-glosowa).\n\n'+note.text;}

module.exports={VoiceInbox,paths,inboxCandidates,findInbox,readyFiles,processFile,noteDate,baseName,olekBrief,missingTools,STABLE_MS,MAX_TRIES};
