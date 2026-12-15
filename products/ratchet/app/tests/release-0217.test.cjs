'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {readProjects,oneLine}=require('../corp.cjs');
// 15.12 (owner): "Gdzie skończyłem" per project + "Kontynuuj" that copies a brief from STAN.

function corp(files){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rachet-corp-'));
  for(const [rel,text] of Object.entries(files)){const f=path.join(dir,...rel.split('/'));fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text);}
  return dir;
}
test('one line = first paragraph of "## Teraz", plain text, capped',()=>{
  assert.equal(oneLine('\n**Wersja 2** z [linkiem](http://x) i `kodem`.\nDruga linia.\n\nInny akapit.'),'Wersja 2 z linkiem i kodem. Druga linia.');
  const long=oneLine('słowo '.repeat(100),60);
  assert.ok(long.length<=60&&long.endsWith('…'),long);
  assert.equal(oneLine(null),'');
});
test('projects: title, date, folder, where it stopped, brief; newest STAN first',()=>{
  const dir=corp({
    'projekty/a/STAN.md':'# STAN — Alfa (sklep)\nAktualizacja: 2026-12-10 · Folder roboczy: `C:\\Alfa`\n\n## Teraz\nCzeka na zdjęcia.\n\n## Fakty\n- stare',
    'projekty/b/STAN.md':'# STAN — Beta\nbez daty\n',
    'projekty/c/notatka.md':'nie projekt',
  });
  fs.utimesSync(path.join(dir,'projekty','a','STAN.md'),new Date(),new Date(Date.now()+5000));
  const p=readProjects(dir);
  assert.deepEqual(p.map(x=>x.name),['a','b']);
  assert.equal(p[0].title,'Alfa (sklep)');assert.equal(p[0].updated,'2026-12-10');assert.equal(p[0].folder,'C:\\Alfa');
  assert.equal(p[0].now,'Czeka na zdjęcia.');
  assert.match(p[0].brief,/^▶ Claudiusz: kontynuujemy projekt Alfa\./);
  assert.match(p[0].brief,/STAN\.md \(sekcja „Teraz”/);
  assert.match(p[0].brief,/Gdzie skończyłem: Czeka na zdjęcia\./);
  assert.match(p[0].brief,/Folder roboczy: C:\\Alfa/);
  assert.doesNotMatch(p[0].brief,/\bstare\b/,'old facts stay out of the brief');
  assert.equal(p[1].now,'');assert.match(p[1].brief,/brak sekcji „Teraz”/);
  assert.deepEqual(readProjects(path.join(dir,'nie-ma')),[]);
});
test('panel: "Gdzie skończyłem" section and "Kontynuuj" copies the brief',()=>{
  const js=fs.readFileSync(path.join(__dirname,'..','ui','panel.js'),'utf8');
  assert.match(js,/'Gdzie skończyłem · '/);
  assert.match(js,/data-action="corp-continue"/);
  assert.match(js,/act==='corp-continue'.*copyText\(p\.brief\)/);
  assert.match(js,/navigator\.clipboard\.writeText/);
});
