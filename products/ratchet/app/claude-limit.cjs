'use strict';
// Claude 5-hour limit. credits.cjs only knows how usage splits between sessions; the real
// percent of the plan limit comes from Claude Code itself: it hands the status line
// `rate_limits.five_hour.{used_percentage,resets_at}` (Claude Code 2.1.x). Ratchet's status
// line script (statusline/ratchet-statusline.cjs) saves those two numbers to a small file;
// this module reads it and decides on ONE warning per 5-hour window at 75%.
const fs=require('fs');
const path=require('path');

const WARN_AT=75;

// resets_at may be epoch seconds, epoch ms or an ISO date: keep ms.
function resetMs(v){
  if(typeof v==='number'&&Number.isFinite(v))return v<1e12?v*1000:v;
  if(typeof v==='string'&&v.trim()){
    if(/^\d+(\.\d+)?$/.test(v.trim()))return resetMs(Number(v));
    const t=Date.parse(v);return Number.isNaN(t)?null:t;
  }
  return null;
}
// Status line input (JSON text or object) -> {percent, resetsAt} or null.
function limitFromStatusline(input){
  let data=input;
  if(typeof input==='string'){try{data=JSON.parse(input);}catch{return null;}}
  const w=data?.rate_limits?.five_hour;
  if(!w||typeof w.used_percentage!=='number'||!Number.isFinite(w.used_percentage))return null;
  const at=resetMs(w.resets_at);
  return {percent:Math.max(0,Math.min(100,Math.round(w.used_percentage))),resetsAt:at?new Date(at).toISOString():null};
}
// What the panel shows. A window whose reset already passed is a fresh window: unknown, not 90%.
function readLimit(file,now=Date.now()){
  let raw;
  try{let t=fs.readFileSync(file,'utf8');if(t.charCodeAt(0)===0xFEFF)t=t.slice(1);raw=JSON.parse(t);}catch{return null;}
  if(typeof raw?.percent!=='number')return null;
  const reset=resetMs(raw.resetsAt);
  if(reset&&reset<=now)return {percent:null,resetsAt:null,stale:true,updatedAt:raw.updatedAt||null};
  return {percent:raw.percent,resetsAt:reset?new Date(reset).toISOString():null,updatedAt:raw.updatedAt||null};
}
function writeLimit(file,limit,now=Date.now()){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const tmp=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify({...limit,updatedAt:new Date(now).toISOString()}),'utf8');
  fs.renameSync(tmp,file);
}
// The window is named by its reset time; without one, by the 5-hour slot of "now".
function windowKey(limit,now=Date.now()){
  return limit.resetsAt||('slot-'+Math.floor(now/(5*3600e3)));
}
// One alert per window: returns {text,key} the first time the window crosses 75%, else null.
function limitAlert(limit,lastKey,now=Date.now()){
  if(!limit||typeof limit.percent!=='number'||limit.percent<WARN_AT)return null;
  const key=windowKey(limit,now);
  if(key===lastKey)return null;
  const hh=limit.resetsAt?new Date(limit.resetsAt).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'}):'';
  return {key,text:`Limit Claude 5 h: ${limit.percent}%`+(hh?` · reset o ${hh}`:'')+'. Zostaw ciężką pracę na po resecie albo oddaj ją GPT.'};
}
module.exports={WARN_AT,limitFromStatusline,readLimit,writeLimit,limitAlert,windowKey,resetMs};
