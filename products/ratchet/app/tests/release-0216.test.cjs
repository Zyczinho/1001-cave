'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),net=require('node:net'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const {pageToLink,pageGroup}=require('../page-capture.cjs');
const {limitFromStatusline,readLimit,writeLimit,limitAlert}=require('../claude-limit.cjs');
// 15.12 (owner): "Dodaj stronę" from Edge, and one warning at 75% of the Claude 5-hour limit.

test('job boards go to "Praca", everything else to "Dodane"',()=>{
  for(const u of ['https://www.pracuj.pl/praca/x,oferta,1','https://it.pracuj.pl/oferta','https://www.linkedin.com/jobs/view/123','https://rocketjobs.pl/oferta/x','https://justjoin.it/job-offer/x'])
    assert.equal(pageGroup(u),'Praca',u);
  for(const u of ['https://www.linkedin.com/feed/','https://box2box.com.pl','https://example.com/pracuj.pl'])
    assert.equal(pageGroup(u),'Dodane',u);
});
test('a page becomes one link; the same address again is not a duplicate',()=>{
  const first=pageToLink({url:'https://justjoin.it/job-offer/x#apply',title:'  Senior   PM '},[]);
  assert.equal(first.added,true);
  assert.deepEqual({...first.link,id:''},{id:'',title:'Senior PM',kind:'url',target:'https://justjoin.it/job-offer/x',group:'Praca'});
  const again=pageToLink({url:'https://justjoin.it/job-offer/x',title:'Nowy tytuł'},[first.link]);
  assert.equal(again.added,false);assert.equal(again.link.id,first.link.id);assert.equal(again.link.title,'Nowy tytuł');
  assert.equal(pageToLink({url:'https://example.com/a',title:''},[]).link.title,'example.com');
  for(const bad of ['javascript:alert(1)','file:///C:/x','edge://settings','','nie adres'])
    assert.throws(()=>pageToLink({url:bad},[]),/http\/https/,bad);
});
test('extension: icon, right-click and Alt+Shift+R send only the clicked tab',()=>{
  const dir=path.join(__dirname,'..','browser-extension');
  const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
  assert.deepEqual(m.permissions,['activeTab','contextMenus']);
  assert.deepEqual(m.host_permissions,['http://127.0.0.1:47823/*']);
  assert.equal(m.commands['add-page'].suggested_key.default,'Alt+Shift+R');
  assert.ok(m.action);
  const bg=fs.readFileSync(path.join(dir,'background.js'),'utf8');
  assert.match(bg,/RACHET \+ 'browser-page'/);
  assert.match(bg,/body: JSON\.stringify\(\{ url, title \}\)/,'address and title, nothing else');
  assert.doesNotMatch(bg,/chrome\.history|webNavigation|tabs\.onUpdated/,'no browsing tracking');
});

function freePort(){return new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});}
test('server: /api/browser-page adds to Linki behind the extension-only door',async()=>{
  const port=await freePort(),folder=fs.mkdtempSync(path.join(os.tmpdir(),'rachet-page-'));
  const proc=spawn(process.execPath,[path.resolve(__dirname,'../server.cjs')],{env:{...process.env,RATCHET_PORT:String(port),APPDATA:folder,RATCHET_DISABLE_HOOKS:'1'},stdio:'ignore'});
  const base='http://127.0.0.1:'+port+'/api/',ext='chrome-extension://abcdefghijklmnopabcdefghijklmnop';
  const post=(origin,body,headers={})=>fetch(base+'browser-page',{method:'POST',headers:{'Content-Type':'application/json','X-Ratchet-Local':'1',...(origin?{Origin:origin}:{}),...headers},body:JSON.stringify(body)});
  try{
    for(let i=0;i<60;i++){try{if((await fetch(base+'ping')).ok)break;}catch{}await new Promise(r=>setTimeout(r,75));}
    assert.equal((await post('https://evil.example',{url:'https://a.pl'})).status,403,'a web page cannot add links');
    assert.equal((await post('',{url:'https://a.pl'})).status,403,'no origin, no entry');
    assert.equal((await post(ext,{url:'https://a.pl'},{'X-Ratchet-Local':'0'})).status,403,'marker required');
    const ok=await (await post(ext,{url:'https://www.pracuj.pl/praca/pm,oferta,9',title:'PM — Pracuj'})).json();
    assert.deepEqual({ok:ok.ok,added:ok.added,group:ok.group},{ok:true,added:true,group:'Praca'});
    const again=await (await post(ext,{url:'https://www.pracuj.pl/praca/pm,oferta,9',title:'PM'})).json();
    assert.equal(again.added,false);
    assert.equal((await post(ext,{url:'file:///C:/Windows'})).status,400);
    const snap=await (await fetch(base+'snapshot')).json();
    assert.equal(snap.state.links.filter(l=>l.target==='https://www.pracuj.pl/praca/pm,oferta,9').length,1);
  } finally { proc.kill(); }
});

test('limit comes from Claude Code status line: rate_limits.five_hour',()=>{
  const at=Date.UTC(2026,11,15,18,50)/1000;
  assert.deepEqual(limitFromStatusline(JSON.stringify({rate_limits:{five_hour:{used_percentage:76.4,resets_at:at}}})),{percent:76,resetsAt:'2026-12-15T18:50:00.000Z'});
  assert.equal(limitFromStatusline('{"model":{}}'),null,'older Claude Code without rate_limits: no guess');
  assert.equal(limitFromStatusline('nie json'),null);
});
test('one warning per 5-hour window at 75%, none below, a new window warns again',()=>{
  const now=Date.UTC(2026,11,15,17,0),reset='2026-12-15T18:50:00.000Z';
  assert.equal(limitAlert({percent:74,resetsAt:reset},'',now),null);
  const a=limitAlert({percent:80,resetsAt:reset},'',now);
  assert.match(a.text,/Limit Claude 5 h: 80% · reset o \d\d:\d\d/);
  assert.equal(limitAlert({percent:92,resetsAt:reset},a.key,now),null,'same window: no repeat');
  assert.ok(limitAlert({percent:78,resetsAt:'2026-12-15T23:50:00.000Z'},a.key,now),'next window warns once more');
});
test('a window whose reset passed reads as unknown, not as the old percent',()=>{
  const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'rachet-limit-')),'claude-limit.json');
  const now=Date.UTC(2026,11,15,17,0);
  writeLimit(file,{percent:88,resetsAt:'2026-12-15T18:50:00.000Z'},now);
  assert.equal(readLimit(file,now).percent,88);
  assert.equal(readLimit(file,Date.UTC(2026,11,15,19,0)).percent,null);
  assert.equal(readLimit(file+'.brak',now),null);
});
test('status line script saves the limit and still prints the wrapped status line',()=>{
  const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'rachet-sl-')),'claude-limit.json');
  const inner=Buffer.from('node -e "process.stdout.write(\'STARY PASEK\')"').toString('base64url');
  const r=spawnSync(process.execPath,[path.resolve(__dirname,'../statusline/ratchet-statusline.cjs'),'--wrap',inner],{input:JSON.stringify({rate_limits:{five_hour:{used_percentage:51,resets_at:4102444800}}}),env:{...process.env,RATCHET_LIMIT_FILE:file},encoding:'utf8'});
  assert.equal(r.stdout,'STARY PASEK');
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).percent,51);
});
test('server: limit over 75% gives one reminder (Windows toast) and Kredyty show percent + reset',async()=>{
  const port=await freePort(),folder=fs.mkdtempSync(path.join(os.tmpdir(),'rachet-lim-'));
  const file=path.join(folder,'claude-limit.json');
  writeLimit(file,{percent:81,resetsAt:new Date(Date.now()+3600e3).toISOString()});
  const env={...process.env,RATCHET_PORT:String(port),APPDATA:folder,RATCHET_DISABLE_HOOKS:'1',RATCHET_LIMIT_FILE:file};
  const base='http://127.0.0.1:'+port+'/api/';
  const run=async()=>{
    const proc=spawn(process.execPath,[path.resolve(__dirname,'../server.cjs')],{env,stdio:'ignore'});
    try{
      for(let i=0;i<60;i++){try{if((await fetch(base+'ping')).ok)break;}catch{}await new Promise(r=>setTimeout(r,75));}
      return {status:await (await fetch(base+'status')).json(),snap:await (await fetch(base+'snapshot')).json()};
    }finally{proc.kill();await new Promise(r=>setTimeout(r,200));}
  };
  const first=await run();
  assert.equal(first.status.activity.filter(a=>a.phase==='claude-limit').length,1);
  assert.equal(first.snap.credits.limit.percent,81);
  const second=await run();
  assert.equal(second.status.activity.filter(a=>a.phase==='claude-limit').length,1,'restart in the same window: no repeat');
});
