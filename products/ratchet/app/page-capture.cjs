'use strict';
// "Dodaj stronę": the Edge extension sends the address and title of the ONE tab Kuba
// clicked "Dodaj do Ratcheta" on. Nothing else about browsing ever reaches Ratchet.
const {randomUUID}=require('crypto');

// Job boards: their pages land in the "Praca" group.
const JOB_SITES=[
  {host:/(^|\.)pracuj\.pl$/i},
  {host:/(^|\.)linkedin\.com$/i,path:/^\/jobs(\/|$)/i},
  {host:/(^|\.)rocketjobs\.pl$/i},
  {host:/(^|\.)justjoin\.it$/i}
];
const DEFAULT_GROUP='Dodane';

function pageUrl(raw){
  let u;
  try{u=new URL(String(raw||'').trim());}catch{return null;}
  if(!['http:','https:'].includes(u.protocol)||!u.hostname)return null;
  u.hash='';
  const s=u.toString();
  return s.length<=2048?s:null;
}
function pageGroup(url){
  let u;try{u=new URL(url);}catch{return DEFAULT_GROUP;}
  return JOB_SITES.some(s=>s.host.test(u.hostname)&&(!s.path||s.path.test(u.pathname)))?'Praca':DEFAULT_GROUP;
}
function cleanTitle(title,url){
  const t=String(title||'').replace(/\s+/g,' ').trim().slice(0,160);
  if(t)return t;
  try{return new URL(url).hostname.replace(/^www\./,'');}catch{return 'Strona';}
}
// Returns the link to keep and whether it is new. The same address twice is one link
// (its title refreshed), so clicking again never makes duplicates.
function pageToLink(body,links=[]){
  const target=pageUrl(body?.url);
  if(!target)throw Error('To nie jest adres strony (http/https)');
  const title=cleanTitle(body?.title,target);
  const existing=links.find(l=>l&&l.kind!=='folder'&&l.target===target);
  if(existing)return {link:{...existing,title},added:false};
  return {link:{id:'page-'+randomUUID(),title,kind:'url',target,group:pageGroup(target)},added:true};
}
module.exports={pageToLink,pageGroup,pageUrl,DEFAULT_GROUP};
