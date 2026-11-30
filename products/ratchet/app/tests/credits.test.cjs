'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {creditsView}=require('../credits.cjs');
// 30.11: the owner burned most of a 5-hour limit in a few prompts and could not see why.
// Kredyty reads local Claude Code transcripts read-only; bad lines and missing dirs are ignored.
const now=Date.parse('2026-11-30T15:00:00Z');
const at=min=>new Date(now-min*60000).toISOString();
const asst=(id,min,u,cwd='C:/x/proj')=>JSON.stringify({type:'assistant',timestamp:at(min),cwd,message:{id,usage:u}});
const user=(min,content)=>JSON.stringify({type:'user',timestamp:at(min),message:{role:'user',content}});

test('dedupes split API calls, weights kinds, ranks sessions, counts screenshots and big results',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'credits-'));
  try{
    fs.mkdirSync(path.join(root,'p1'));fs.mkdirSync(path.join(root,'p2'));
    fs.writeFileSync(path.join(root,'p1','a.jsonl'),[
      JSON.stringify({type:'custom-title',customTitle:'Duża sesja',sessionId:'a'}),
      user(10,'zrób to'),
      asst('m1',9,{input_tokens:0,cache_read_input_tokens:1000,cache_creation_input_tokens:0,output_tokens:20}),
      asst('m1',9,{input_tokens:0,cache_read_input_tokens:1000,cache_creation_input_tokens:0,output_tokens:20}),
      user(8,[{type:'tool_result',content:[{type:'image',source:{}}]}]),
      user(7,[{type:'tool_result',content:'x'.repeat(30000)}]),
      '{not json',
      asst('m2',600,{output_tokens:1000}), // older than 5 h: today only
    ].join('\n'));
    fs.writeFileSync(path.join(root,'p2','b.jsonl'),asst('m3',5,{input_tokens:100,cache_creation_input_tokens:0,output_tokens:0},'C:/y/other'));
    const v=creditsView(root,now);
    // a: 1000*0.1 + 20*5 = 200 units; b: 100 units.
    assert.equal(v.hours5.units,300);
    assert.deepEqual(v.hours5.kinds.map(k=>k.percent),[33,33,33]);
    assert.deepEqual(v.hours5.sessions.map(s=>[s.title,s.project,s.percent,s.prompts,s.calls]),[['Duża sesja','proj',67,1,1],['','other',33,0,1]]);
    assert.equal(v.hours5.images,1);assert.equal(v.hours5.bigResults,1);
    assert.equal(v.today.units,5300);
  }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('missing folder is an empty view, not an error',()=>{
  const v=creditsView(path.join(os.tmpdir(),'nope-'+Date.now()),now);
  assert.equal(v.hours5.units,0);assert.equal(v.today.top,null);
});
