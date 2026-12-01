'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {closesChat,chatAfterEvent,idleChats}=require('../chat-close.cjs');
// 01.12: a chat left without "koniec" gets one reminder after an hour of silence.
test('closing words, one reminder after an hour, none after koniec',()=>{
  assert.ok(closesChat('Koniec na dziś')&&closesChat('wrap up')&&closesChat('nieistotne'));
  assert.ok(!closesChat('kończymy temat X?')&&!closesChat('dalej'));
  let c=chatAfterEvent(null,'UserPromptSubmit');c=chatAfterEvent(c,'UserPromptSubmit');
  c=chatAfterEvent(c,'Stop',{at:'2026-12-01T10:00:00Z'});
  const s={chat:c,topic:'T'},t=Date.parse('2026-12-01T11:01:00Z');
  assert.equal(idleChats([s],Date.parse('2026-12-01T10:30:00Z')).length,0);
  assert.equal(idleChats([s],t).length,1);
  s.chat.reminded=true;assert.equal(idleChats([s],t).length,0);
  const closed={chat:chatAfterEvent(chatAfterEvent(c,'UserPromptSubmit',{closes:true}),'Stop',{at:'2026-12-01T10:00:00Z'})};
  assert.equal(idleChats([closed],t).length,0);
});
