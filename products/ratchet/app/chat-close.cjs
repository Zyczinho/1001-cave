'use strict';
// Owner (01.12): a chat ends with "koniec" (lessons saved), "nieistotne" (skipped on
// purpose) or silence. Claude cannot write after an hour of silence, so Rachet reminds
// once: "Czat X czeka: koniec / wracam / nieistotne". No model calls, zero tokens.
// The hook sends only a yes/no flag (closes), never the text of the owner's message.
const CLOSE_RE=/^\s*(koniec|wrap[\s-]?up|wrapup|do widzenia|do zobaczenia|nieistotne|nie zapisuj|zamknij dzie[nń]|podsumuj dzie[nń])\b/i;
const IDLE_MS=30*60*1000; // 16.12 (owner): 30 min, było 60
function closesChat(prompt){return CLOSE_RE.test(String(prompt||'').slice(0,200));}

// Chat bookkeeping per session, updated on every hook event.
function chatAfterEvent(prev,event,{closes=false,at=new Date().toISOString()}={}){
  const c={prompts:0,closed:false,ended:false,stoppedAt:'',reminded:false,...(prev||{})};
  if(event==='UserPromptSubmit'){c.prompts++;c.closed=!!closes;c.reminded=false;c.stoppedAt='';}
  if(event==='Stop')c.stoppedAt=at;
  if(event==='SessionEnd')c.ended=true;
  return c;
}
// Sessions to remind now: two or more owner messages (one-liners are not worth a note),
// Claude answered (Stop) at least IDLE_MS ago, no new message since, not closed, not
// ended, not reminded yet.
function idleChats(sessions,now=Date.now(),idleMs=IDLE_MS){
  return [...sessions].filter(s=>{
    const c=s&&s.chat;
    return c&&!c.closed&&!c.ended&&!c.reminded&&c.prompts>=2&&c.stoppedAt&&now-Date.parse(c.stoppedAt)>=idleMs;
  });
}
function reminderText(s){
  return 'Czat „'+(s.topic||s.title||'Claude Code')+'” czeka od 30 min: koniec / wracam / nieistotne';
}
module.exports={CLOSE_RE,IDLE_MS,closesChat,chatAfterEvent,idleChats,reminderText};
