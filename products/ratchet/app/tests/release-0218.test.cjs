'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {VoiceInbox,readyFiles,noteDate,baseName,olekBrief,STABLE_MS}=require('../voice.cjs');
// 15.12 (owner): iPhone -> iCloud Drive/VoiceInbox -> text on this computer; iCloud is only
// a waiting room, a failed note stays there; "do Olka" copies a ready message.

function setup(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'rachet-voice-'));
  const inbox=path.join(root,'iCloudDrive','VoiceInbox'),data=path.join(root,'dane');
  fs.mkdirSync(inbox,{recursive:true});
  for(const t of ['ffmpeg.exe','whisper-cli.exe','ggml-small.bin'])fs.writeFileSync(path.join(root,t),'x');
  const env={RATCHET_VOICE_INBOX:inbox,RATCHET_DATA_DIR:data,RATCHET_FFMPEG:path.join(root,'ffmpeg.exe'),RATCHET_WHISPER:path.join(root,'whisper-cli.exe'),RATCHET_WHISPER_MODEL:path.join(root,'ggml-small.bin')};
  const old=Date.now()-STABLE_MS-1000;
  const add=(name,body='audio')=>{const f=path.join(inbox,name);fs.writeFileSync(f,body);fs.utimesSync(f,old/1000,old/1000);return f;};
  return {root,inbox,data,env,add};
}
// Fake tools: ffmpeg writes the wav, whisper writes <of>.txt (or nothing, to fail).
function fakeRunner(text){
  return async(cmd,args)=>{
    if(/ffmpeg/.test(cmd)){fs.writeFileSync(args[args.length-1],'wav');return '';}
    const of=args[args.indexOf('-of')+1];if(text!=null)fs.writeFileSync(of+'.txt',text);return '';
  };
}
test('names and dates come from the shortcut file name',()=>{
  assert.equal(noteDate('2026-12-15_08-15-23.m4a'),'2026-12-15 08:15');
  assert.equal(baseName('2026-12-15_08-15-23.m4a'),'2026-12-15_08-15-23');
  assert.match(baseName('Nagranie 1.m4a',new Date(2026,11,15,9,5).getTime()),/^2026-12-15_09-05_Nagranie_1$/);
  assert.equal(olekBrief({date:'2026-12-15 08:15',text:'Kupić taśmę.'}),'▶ Olek: notatka głosowa z 2026-12-15 08:15 (skill notatka-glosowa).\n\nKupić taśmę.');
});
test('a file still syncing (changed in the last seconds) is not taken',()=>{
  const s=setup();s.add('2026-12-15_08-15-23.m4a');fs.writeFileSync(path.join(s.inbox,'2026-12-15_08-16-00.m4a'),'nowy');
  fs.writeFileSync(path.join(s.inbox,'notatka.txt'),'nie audio');
  assert.deepEqual(readyFiles(s.inbox).map(f=>f.name),['2026-12-15_08-15-23.m4a']);
});
test('success: audio + text on this computer, then the iCloud copy is deleted',async()=>{
  const s=setup(),src=s.add('2026-12-15_08-15-23.m4a');
  const notes=[];const v=new VoiceInbox({env:s.env,runner:fakeRunner('Zadzwonić do drukarza.'),onNote:n=>notes.push(n)});
  assert.equal(await v.tick(),1);
  const dir=path.join(s.data,'Notatki');
  assert.ok(fs.existsSync(path.join(dir,'2026-12-15_08-15-23.m4a')));
  assert.equal(fs.readFileSync(path.join(dir,'2026-12-15_08-15-23.txt'),'utf8'),'Zadzwonić do drukarza.');
  assert.equal(fs.existsSync(src),false,'removed from iCloud only after both files are safe');
  assert.equal(notes[0].text,'Zadzwonić do drukarza.');
  const view=v.view();
  assert.equal(view.notes[0].date,'2026-12-15 08:15');assert.equal(view.notes[0].sent,'');
  v.markSent('2026-12-15_08-15-23');assert.ok(v.view().notes[0].sent);
});
test('failure: the recording stays in iCloud, after 3 tries it is left alone',async()=>{
  const s=setup(),src=s.add('2026-12-15_09-00-00.m4a');
  const v=new VoiceInbox({env:s.env,runner:fakeRunner(null)});
  for(let i=0;i<4;i++)assert.equal(await v.tick(),0);
  assert.ok(fs.existsSync(src),'never deleted when there is no text');
  const view=v.view();assert.equal(view.stuck,1);assert.match(view.lastError,/Whisper nie zwrócił tekstu/);
});
test('no inbox or no tools: nothing happens and the panel says what is missing',async()=>{
  const s=setup();fs.rmSync(s.inbox,{recursive:true});fs.rmSync(s.env.RATCHET_FFMPEG);
  const v=new VoiceInbox({env:s.env,runner:fakeRunner('x')});
  assert.equal(await v.tick(),0);
  const view=v.view();assert.equal(view.inbox,'');assert.deepEqual(view.missing,['ffmpeg']);
});
test('panel and package: section, "do Olka", voice.cjs shipped',()=>{
  const js=fs.readFileSync(path.join(__dirname,'..','ui','panel.js'),'utf8');
  assert.match(js,/'Notatki głosowe · '/);assert.match(js,/data-action="voice-olek"/);
  assert.match(js,/act==='voice-olek'.*copyText\(r\.brief\)/);
  assert.match(fs.readFileSync(path.join(__dirname,'..','scripts','build-candidate.cjs'),'utf8'),/'voice\.cjs'/);
  assert.match(fs.readFileSync(path.join(__dirname,'..','server.cjs'),'utf8'),/key==='voice:olek'/);
});
