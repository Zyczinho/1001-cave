'use strict';
const DEMO = !window.ratchet;
if(!DEMO) window.addEventListener('ratchet:connection', e=>{
  const tag=document.getElementById('backendStatus');
  if(!tag) return;
  const up=!!e.detail?.online;
  tag.classList.toggle('offline',!up);
  // Online is a quiet dot; only a broken connection earns words.
  tag.title=up?'Połączono':'Brak połączenia z Rachetem';
  tag.innerHTML='<span class="live-dot"></span>'+(up?'<span class="sr-only">Połączono</span>':' Brak połączenia');
});
// Collapsed sections keep their open/closed state across the 30-second re-render.
const openMore=new Set();
document.addEventListener('toggle',e=>{const key=e.target?.dataset?.more;if(!key)return;if(e.target.open)openMore.add(key);else openMore.delete(key);},true);
function more(key,summary,body){return '<details class="more" data-more="'+key+'"'+(openMore.has(key)?' open':'')+'><summary>'+summary+'</summary><div class="more-body">'+body+'</div></details>';}
const demoInitial={
  state:{
    settings:{repo:'Zyczinho/city-route-app',notifications:true,autoStart:false,alwaysOnTop:true,avatarSize:84},
    schedule:[],
    links:[
      {id:'cityroute',title:'City Route',kind:'url',target:'https://city-route-app.jakublojek.workers.dev',group:'Projekt'},
      {id:'github',title:'City Route · GitHub',kind:'url',target:'https://github.com/Zyczinho/city-route-app',group:'Kod'},
      {id:'cave',title:'1001 CAVE',kind:'url',target:'https://github.com/Zyczinho/1001-cave',group:'Projekt'},
      {id:'box',title:'Box2Box',kind:'url',target:'https://box2box.com.pl',group:'Sklep'},
      {id:'chatgpt',title:'ChatGPT',kind:'url',target:'https://chatgpt.com/',group:'AI'},
      {id:'claude',title:'Claude',kind:'url',target:'https://claude.ai/',group:'AI'}
    ],agents:[],coordinator:{enabled:false,jobs:[]},chatgptRuns:[],chatgptSignals:[],activity:[],reminded:{},
    bills:[
      {id:'b-phone',title:'Telefon',amount:60,currency:'zł',day:12,mode:'manual',link:'',note:'',since:'2026-01-01',paid:[],alert:null},
      {id:'b-net',title:'Internet',amount:80,currency:'zł',day:28,mode:'manual',link:'',note:'',since:'2026-01-01',paid:[],alert:null},
      {id:'b-music',title:'Muzyka',amount:24,currency:'zł',day:5,mode:'auto',link:'',note:'',since:'2026-01-01',paid:[],alert:{text:'Karta odrzuciła płatność.',at:'2026-11-21T12:00:00Z'}}
    ]
  },
  bills:{needing:[{id:'b-music',kind:'alert',cycle:'',due:'',daysLeft:null},{id:'b-phone',kind:'due',cycle:'2026-11',due:'2026-11-12',daysLeft:2}],
    month:{month:'2026-11',rows:[{id:'b-music',title:'Muzyka',amount:24,currency:'zł',mode:'auto',due:'2026-11-05',state:'alert'},{id:'b-phone',title:'Telefon',amount:60,currency:'zł',mode:'manual',due:'2026-11-12',state:'soon'},{id:'b-net',title:'Internet',amount:80,currency:'zł',mode:'manual',due:'2026-11-28',state:'upcoming'}],totals:{'zł':{all:164,left:164,done:0}}}},
  github:null,githubError:'Podgląd przeglądarkowy — monitorowanie GitHuba działa w aplikacji Windows.'
};
const loadDemo=()=>{try{return JSON.parse(localStorage.getItem('ratchet-demo'))||demoInitial;}catch{return demoInitial;}};
const persistDemo=()=>{try{localStorage.setItem('ratchet-demo',JSON.stringify(snapshot));}catch{/* Podgląd osadzony może blokować storage — wtedy działa w pamięci. */}};
let snapshot=DEMO?loadDemo():demoInitial,tab='today',toastTimer,updateInfo=null;
// "Nie teraz" on a hint hides that kind of hint for an hour (UI only, kept per viewer).
const HINT_KEY='ratchet-hint-snooze';
let hintSnooze=(()=>{try{return JSON.parse(localStorage.getItem(HINT_KEY))||{};}catch{return {};}})();
function snoozeHint(id){
  hintSnooze[id]=Date.now()+3600000;
  try{localStorage.setItem(HINT_KEY,JSON.stringify(hintSnooze));}catch{/* the hour still holds in this session */}
}
const state=()=>snapshot.state;
const $=sel=>document.querySelector(sel);
const I=(name)=>`<span class="icon-slot" data-icon="${name}"></span>`;
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const short=v=>{const s=String(v??'');return s.length>54?s.slice(0,51)+'…':s;};
const now=()=>new Date();
const dateKey=(d=now())=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const weekdays=['Nd','Pn','Wt','Śr','Cz','Pt','Sb'];
const pad=n=>String(n).padStart(2,'0');
const plusMinutes=(time,minutes=60)=>{const [h,m]=String(time).split(':').map(Number);const v=Math.min(23*60+59,h*60+m+minutes);return `${pad(Math.floor(v/60))}:${pad(v%60)}`;};
const formatTime=t=>new Date(t).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'});
const formatDate=t=>new Date(t).toLocaleDateString('pl-PL',{day:'numeric',month:'long',weekday:'long'});
const todayTasks=()=>state().schedule.filter(x=>x.date?x.date===dateKey():x.days.includes(now().getDay())).sort((a,b)=>a.time.localeCompare(b.time));
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3800);}
function safe(asyncFn){Promise.resolve().then(asyncFn).catch(err=>{console.error(err);toast(err.message||'Nie udało się wykonać działania');});}
const bridge=window.ratchet||{
  snapshot:async()=>snapshot,
  onSnapshot:()=>()=>{},
  save:async(type,item)=>{const clean={...item,id:item.id||(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():`preview-${Date.now()}-${Math.random().toString(36).slice(2)}`),updatedAt:new Date().toISOString()};const a=state()[type];const i=a.findIndex(x=>x.id===clean.id);if(i>=0)a[i]=clean;else a.push(clean);persistDemo();return clean;},
  remove:async(type,id)=>{state()[type]=state()[type].filter(x=>x.id!==id);persistDemo();},
  clearActivity:async()=>{const removed=state().activity.length;state().activity=[];persistDemo();return {removed};},
  removeActivity:async id=>{state().activity=state().activity.filter(x=>x.id!==id);persistDemo();return {removed:1};},
  saveSettings:async data=>{state().settings={...state().settings,...data};persistDemo();},
  scheduleAction:async(id,action)=>{const t=state().schedule.find(x=>x.id===id);if(action==='snooze')t.snoozeUntil=new Date(Date.now()+600000).toISOString();if(action==='start'&&t.target)window.open(t.target,'_blank','noopener,noreferrer');persistDemo();},
  focusAgent:async()=>toast('Przejście do Claude działa w aplikacji Windows'),
  finishAgent:async id=>{state().agents=state().agents.filter(x=>x.id!==id);persistDemo();},
  guardStart:async()=>{throw Error('Strażnik działa w aplikacji Windows.');},
  guardStop:async()=>{},
  open:async(kind,target)=>{if(kind==='folder')throw Error('Otwieranie folderów działa w aplikacji Windows');if(!/^https?:\/\//.test(target))throw Error('Niepoprawny link');window.open(target,'_blank','noopener,noreferrer');},
  chatgptSignalRemove:async id=>{state().chatgptSignals=(state().chatgptSignals||[]).filter(x=>x.id!==id);persistDemo();return true;},
  chatgptCreate:async()=>{throw Error('Funkcja wymaga tokenu Workspace Agents w aplikacji Windows.');},
  chatgptRefresh:async()=>({ok:true}),
  chatgptResume:async()=>{throw Error('Wymagany token Workspace Agents.');},
  chatgptRemove:async id=>{state().chatgptRuns=(state().chatgptRuns||[]).filter(j=>j.id!==id);persistDemo();return true;},
  coordinatorCreate:async data=>{throw Error('Uruchamianie agentów działa w aplikacji Windows.');},
  coordinatorCheck:async()=>{throw Error('Sprawdzanie pracy działa w aplikacji Windows.');},
  coordinatorEnable:async enabled=>{state().coordinator.enabled=enabled;persistDemo();return {enabled};},
  coordinatorRetry:async()=>{throw Error('Uruchamianie agentów działa w aplikacji Windows.');},
  coordinatorRemove:async id=>{state().coordinator.jobs=state().coordinator.jobs.filter(j=>j.id!==id);persistDemo();},
  refineLink:async()=>{throw Error('Poprawianie linków przez Claude działa w aplikacji Windows.');},
  applyLink:async()=>{},
  undoLink:async()=>{},
  checkUpdate:async()=>({available:false,version:'0.2.16',current:'0.2.16'}),
  installUpdate:async()=>toast('Aktualizator działa w aplikacji Windows'),
  testNotification:async()=>({queued:false,notificationsEnabled:false}),
  notificationStatus:async()=>({found:false,delivery:null}),
  diagnose:async()=>{throw Error('Diagnostyka działa w aplikacji Windows');},
  hidePanel:async()=>toast('Podgląd: ukrywanie działa w aplikacji Windows'),
  quit:async()=>toast('Podgląd: wyłączanie działa w aplikacji Windows'),
  resetOrb:async()=>toast('Pozycja kuleczki działa w aplikacji Windows'),
  billSave:async()=>{throw Error('Rachunki zapisują się w aplikacji Windows.');},
  billRemove:async()=>{throw Error('Rachunki zapisują się w aplikacji Windows.');},
  billPaid:async()=>toast('Podgląd: „Zapłacone” działa w aplikacji Windows'),
  billUnpaid:async()=>toast('Podgląd: cofanie płatności działa w aplikacji Windows'),
  billResolved:async()=>toast('Podgląd: „Załatwione” działa w aplikacji Windows'),
  mailAdd:async()=>{throw Error('Podłączanie poczty działa w aplikacji Windows.');},
  mailCheck:async()=>{},voiceCheck:async()=>({}),voiceOlek:async()=>({brief:''}),
  mailRemove:async()=>{}
};
function health(){
  const agents=state().agents;
  const jobs=state().coordinator?.jobs||[],chatRuns=state().chatgptRuns||[],signals=state().chatgptSignals||[];
  const running=agents.filter(x=>x.status==='working').length+jobs.filter(x=>x.status==='running').length+chatRuns.filter(x=>['queued','in_progress','suspended','submitting'].includes(x.status)).length+signals.filter(x=>x.status==='working').length;
  const attention=agents.filter(x=>x.status==='needs_attention'||x.status==='blocked').length;
  return {running,attention};
}
// Sessions that stopped and wait for the owner: a question, an error or finished work.
// Longest wait first, because that one has been idle the longest (owner, 19.11).
const WAITING={needs_attention:'Pyta o decyzję',blocked:'Błąd — zajrzyj',ready:'Skończyła — zobacz'};
function waitingAgents(){
  return state().agents.filter(a=>WAITING[a.status])
    .sort((x,y)=>Date.parse(x.updatedAt||0)-Date.parse(y.updatedAt||0));
}
// The Agents tab shows a small count only when something needs the user.
function renderBadge(){
  const n=waitingAgents().length,badge=$('#agentsBadge');if(!badge)return;
  badge.hidden=!n;badge.textContent=n?String(n):'';
}
const minutesOf=t=>+String(t).slice(0,2)*60+Number(String(t).slice(3,5));
const doneToday=t=>Array.isArray(t.completedDates)&&t.completedDates.includes(dateKey());
// One answer to "what matters now": sessions waiting for you, else the current block, else the next one.
function renderNow(){
  const h=health(),nowMin=now().getHours()*60+now().getMinutes();
  const waiting=waitingAgents(),bills=billsNeeding();
  if(waiting.length||bills.length){
    // One row per session: click jumps straight into it, ✓ clears it without going there.
    // Bills that need you sit in the same list: a failed payment, overdue, or due in 3 days.
    return '<section class="now is-alert waiting"><div class="now-label">Czeka na Ciebie · '+(waiting.length+bills.length)+'</div>'
      +'<div class="rows">'+waiting.map(waitingRow).join('')+bills.map(billWaitingRow).join('')+'</div></section>';
  }
  const pending=todayTasks().filter(t=>t.enabled&&!doneToday(t));
  const current=pending.find(t=>minutesOf(t.time)<=nowMin&&nowMin<minutesOf(t.endTime||plusMinutes(t.time)));
  if(current){
    return '<section class="now"><div class="now-label">Teraz · do '+esc(current.endTime||plusMinutes(current.time))+'</div><h2>'+esc(current.title)+'</h2>'
      +'<div class="now-actions"><button class="btn" data-action="schedule-finish" data-id="'+esc(current.id)+'">'+I('check')+' Gotowe</button>'
      +(current.target?'<button class="btn secondary" data-action="open" data-kind="'+esc(current.kind||'url')+'" data-target="'+esc(current.target)+'">'+I('external')+' Otwórz</button>':'')
      +'</div></section>';
  }
  const next=pending.find(t=>minutesOf(t.time)>nowMin);
  const working=h.running?'<p>'+h.running+' '+(h.running===1?'agent pracuje':'agentów pracuje')+'. Dam znać, gdy skończą.</p>':'';
  if(next){
    return '<section class="now"><div class="now-label">Następne · '+esc(next.time)+'</div><h2>'+esc(next.title)+'</h2>'+working
      +'<div class="now-actions"><button class="btn secondary" data-action="schedule-start" data-id="'+esc(next.id)+'">'+I('play')+' Zacznij teraz</button></div></section>';
  }
  return '<section class="now is-calm"><div class="now-label">Spokojnie</div><h2>Nic pilnego</h2>'+(working||'<p>Dam znać, gdy coś będzie potrzebne.</p>')+'</section>';
}
// One quiet hint counted by Rachet from today's journal (nextHint in journal.cjs).
// Never while something already needs you; "Nie teraz" hides that kind for an hour.
function renderHint(){
  const h=snapshot.today?.hint;
  if(!h||waitingAgents().length||billsNeeding().length||(hintSnooze[h.id]||0)>Date.now())return '';
  return '<section class="hint-card" aria-label="Podpowiedź"><div><strong>'+esc(h.title)+'</strong><p>'+esc(h.text)+'</p></div>'
    +'<button class="btn tiny ghost" data-action="hint-snooze" data-id="'+esc(h.id)+'">Nie teraz</button></section>';
}
function sectionHeader(title,subtitle,button=''){return `<div class="section-header"><div><h1>${title}</h1>${subtitle?`<p class="sub">${subtitle}</p>`:''}</div>${button}</div>`;}
function empty(title,desc,emoji='✦'){return `<div class="empty"><div class="empty-emoji">${emoji}</div><strong>${title}</strong><p>${desc}</p></div>`;}
// Compact row: time, title (click = edit), one action. Everything else lives in the edit form.
function taskRow(t,dayKeyValue=dateKey()){
  const done=Array.isArray(t.completedDates)&&t.completedDates.includes(dayKeyValue);
  const isToday=dayKeyValue===dateKey();
  const act=!isToday||!t.enabled?''
    :done?'<span class="row-done" title="Zrobione">'+I('check')+'</span>'
    :minutesOf(t.time)<=now().getHours()*60+now().getMinutes()
      ?'<button class="row-act" data-action="schedule-finish" data-id="'+esc(t.id)+'" title="Gotowe" aria-label="Oznacz jako gotowe: '+esc(t.title)+'">'+I('check')+'</button>'
      :'<button class="row-act" data-action="schedule-start" data-id="'+esc(t.id)+'" title="Zacznij teraz" aria-label="Zacznij teraz: '+esc(t.title)+'">'+I('play')+'</button>';
  const meta=[t.endTime?'do '+t.endTime:'',t.project||'',t.date===null?'co tydzień':'',!t.enabled?'wyłączone':''].filter(Boolean).join(' · ');
  return '<article class="row'+(done?' is-done':'')+(!t.enabled?' is-off':'')+'"><span class="row-time">'+esc(t.time)+'</span>'
    +'<button class="row-main" data-action="edit" data-collection="schedule" data-id="'+esc(t.id)+'" title="Edytuj"><span class="row-title">'+esc(t.title)+'</span>'+(meta?'<span class="row-meta">'+esc(meta)+'</span>':'')+'</button>'+act+'</article>';
}
function taskActions(t){
  if(Array.isArray(t.completedDates)&&t.completedDates.includes(dateKey()))
    return '<div class="task-actions"><span class="pill good">✓ Ukończone dziś</span><button class="plain-icon" data-action="edit" data-collection="schedule" data-id="'+esc(t.id)+'" title="Edytuj" aria-label="Edytuj">'+I('edit')+'</button><button class="plain-icon" data-action="remove" data-collection="schedule" data-id="'+esc(t.id)+'" title="Usuń" aria-label="Usuń">'+I('trash')+'</button></div>';
  return `<div class="task-actions"><button class="btn small" data-action="schedule-start" data-id="${esc(t.id)}">${I('play')} Działam${t.target?' · otwórz':''}</button><button class="btn secondary small" data-action="schedule-finish" data-id="${esc(t.id)}">${I('check')} Zakończ</button><button class="btn ghost small" data-action="schedule-snooze" data-id="${esc(t.id)}">+10 min</button><button class="plain-icon" aria-label="Edytuj" title="Edytuj" data-action="edit" data-collection="schedule" data-id="${esc(t.id)}">${I('edit')}</button><button class="plain-icon" aria-label="Usuń" title="Usuń" data-action="remove" data-collection="schedule" data-id="${esc(t.id)}">${I('trash')}</button></div>`;}
function renderToday(){
  const tasks=todayTasks();
  let html=renderNow()+renderHint();
  html+='<div class="list-head"><h3>Dziś'+(tasks.length?' <span>· '+tasks.filter(doneToday).length+' z '+tasks.length+' zrobione</span>':'')+'</h3><button class="btn tiny secondary" data-action="calendar-add" data-date="'+dateKey()+'">+ Dodaj</button></div>';
  html+=tasks.length?'<div class="rows">'+tasks.map(t=>taskRow(t)).join('')+'</div>'
    :'<p class="list-empty">Pusto. Kliknij „+ Dodaj”.</p>';
  // Shortcuts used to be a tab; folded here they cost one line.
  html+=more('links','Skróty · '+state().links.length,(state().links.length?renderQuickLinks():'<p class="list-empty">Dodaj link do strony, czatu albo folder.</p>')
    +'<button class="btn tiny secondary" data-action="new" data-collection="links">+ Dodaj skrót</button>');
  return html;
}

// Rachunki (bills.cjs): the server says which bills need you and how the month stands.
const billById=id=>(state().bills||[]).find(b=>b.id===id);
const MONTHS=['styczeń','luty','marzec','kwiecień','maj','czerwiec','lipiec','sierpień','wrzesień','październik','listopad','grudzień'];
function money(amount,currency){
  if(amount===null||amount===undefined)return '';
  const n=Number(amount).toLocaleString('pl-PL',{minimumFractionDigits:Number.isInteger(amount)?0:2,maximumFractionDigits:2});
  return currency==='zł'?n+' zł':currency+n;
}
const shortDate=d=>{const [,m,day]=String(d).split('-').map(Number);return day+'.'+pad(m);};
function dueWords(daysLeft){
  if(daysLeft<0)return 'po terminie '+(-daysLeft)+' '+(daysLeft===-1?'dzień':'dni');
  return daysLeft===0?'termin dziś':daysLeft===1?'termin jutro':'termin za '+daysLeft+' dni';
}
function billsNeeding(){return (snapshot.bills?.needing||[]).filter(x=>billById(x.id));}
function billWaitingRow(x){
  const b=billById(x.id),amount=money(b.amount,b.currency);
  const alert=x.kind==='alert';
  const meta=alert?b.alert.text:[amount,dueWords(x.daysLeft)].filter(Boolean).join(' · ');
  const open=b.link?' data-action="open" data-kind="url" data-target="'+esc(b.link)+'" title="Otwórz płatność"':' data-action="bill-edit" data-id="'+esc(b.id)+'"';
  return '<article class="row agent-row bill-row"><span class="s-dot '+(alert||x.daysLeft<0?'red':'amber')+'" aria-hidden="true"></span>'
    +'<button class="row-main"'+open+'><span class="row-meta">'+(alert?'Płatność nie przeszła':'Rachunek')+'</span>'
    +'<span class="row-title">'+esc(b.title)+'</span><span class="row-meta">'+esc(meta)+'</span></button>'
    +(alert
      ?'<button class="btn tiny secondary" data-action="bill-resolved" data-id="'+esc(b.id)+'" aria-label="Załatwione: '+esc(b.title)+'">Załatwione</button>'
      :'<button class="btn tiny secondary" data-action="bill-paid" data-id="'+esc(b.id)+'" data-cycle="'+esc(x.cycle)+'" aria-label="Zapłacone: '+esc(b.title)+'">Zapłacone</button>')
    +'</article>';
}
const BILL_STATE={paid:'zapłacone',charged:'pobrane',untracked:'od przyszłego miesiąca',overdue:'po terminie',soon:'wkrótce',upcoming:'',alert:'nie przeszła'};
// Liczby (owner, 22.11): one tab for what can be counted — this month's bills first,
// then today's time. "Czeka na Ciebie" in Dziś still carries anything that needs a click.
function renderNumbers(){
  const m=snapshot.bills?.month,bills=state().bills||[];
  const add='<button class="btn tiny secondary" data-action="new" data-collection="bills">+ Dodaj</button>';
  let html='';
  if(!m||!bills.length){
    html+='<div class="list-head"><h3>Płatności</h3>'+add+'</div>'
      +'<p class="list-empty">Dodaj telefon, internet, czynsz. Rachet przypomni 3 dni przed terminem.</p>';
  }else{
    // Owner (15.12): one line per payment with its status on the right; no totals that mix
    // currencies. The month folds into one line; unpaid first, then paid.
    const monthName=MONTHS[Number(m.month.slice(5))-1];
    const isPaid=r=>['paid','charged'].includes(r.state);
    const todo=m.rows.filter(r=>!isPaid(r)&&r.state!=='untracked'),paid=m.rows.filter(isPaid),later=m.rows.filter(r=>r.state==='untracked');
    const bad=m.rows.filter(r=>['overdue','alert'].includes(r.state)).length;
    const status=r=>{
      const pill=(text,cls)=>'<span class="bill-status'+(cls?' '+cls:'')+'">'+esc(text)+'</span>';
      if(r.state==='alert')return pill('nie przeszła','is-bad');
      if(r.state==='charged')return pill('✓ pobrane z karty','is-ok');
      if(r.mode==='auto')return pill('z karty','');
      if(r.state==='paid')return '<button class="btn tiny secondary bill-toggle is-paid" data-action="bill-unpaid" data-id="'+esc(r.id)+'" data-cycle="'+esc(m.month)+'" title="Cofnij oznaczenie" aria-label="Cofnij oznaczenie: '+esc(r.title)+'">✓ zapłacone</button>';
      return (r.state==='overdue'?pill('po terminie','is-bad'):'')
        +'<button class="btn tiny secondary bill-toggle" data-action="bill-paid" data-id="'+esc(r.id)+'" data-cycle="'+esc(m.month)+'" aria-label="Potwierdź zapłatę: '+esc(r.title)+'">Potwierdź</button>';
    };
    const row=r=>'<article class="row bill-row'+(r.state==='untracked'?' is-later':'')+'">'
      +'<button class="row-main" data-action="bill-edit" data-id="'+esc(r.id)+'"><span class="row-title">'+esc(r.title)+'</span>'
      +'<span class="row-meta">'+esc([shortDate(r.due),r.mode==='auto'?'karta':'przelew'].join(' · '))+'</span></button>'
      +'<span class="bill-amount">'+esc(money(r.amount,r.currency)||'? kwota')+'</span>'
      +'<span class="bill-side">'+status(r)+'</span></article>';
    const group=(title,list)=>list.length?'<div class="bill-group">'+esc(title)+' · '+list.length+'</div><div class="rows">'+list.map(row).join('')+'</div>':'';
    const summary='Płatności · '+monthName+' · '+(todo.length?todo.length+' do zapłaty':paid.length?'wszystko zapłacone':'nic naliczonego')+(bad?' · '+bad+' wymaga uwagi':'');
    html+=more('bills-month',esc(summary),group('Do zapłaty',todo)+group('Zapłacone',paid)+group('Od przyszłego miesiąca',later)+'<div class="more-actions">'+add+'</div>');
  }
  html+=renderMail();
  html+=renderDayTime();
  html+=renderCredits();
  return html;
}
// Kredyty: where Claude Code usage goes (credits.cjs reads local transcripts, price-weighted).
function renderCredits(){
  const c=snapshot.credits;
  if(!c)return '';
  if(c.error)return more('credits','Kredyty Claude','<p class="list-empty">'+esc(c.error)+'</p>');
  const bar=(label,value,meta)=>'<div class="corp-goal"><div class="corp-goal-head"><span>'+esc(label)+'</span><b>'+value+'%</b></div>'
    +'<div class="corp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+value+'" aria-label="'+esc(label)+'"><span style="width:'+value+'%"></span></div>'
    +(meta?'<span class="row-meta">'+esc(meta)+'</span>':'')+'</div>';
  const block=w=>{
    if(!w||!w.units)return '<p class="list-empty">Brak zużycia w tym czasie.</p>';
    const tile=(value,label)=>'<div class="metric"><b>'+esc(String(value))+'</b><span>'+esc(label)+'</span></div>';
    const t=w.top;
    return '<div class="day-stats">'+tile(t.percent+'%','najdroższa sesja')+tile(t.prompts,'poleceń w niej')+tile(w.images,'zrzutów ekranu')+tile(w.bigResults,'dużych wyników narzędzi')+'</div>'
      +'<h4>Na co</h4>'+w.kinds.map(k=>bar(k.label,k.percent)).join('')
      +'<h4>Sesje</h4>'+w.sessions.map(s=>bar(s.title||s.project,s.percent,[s.title?s.project:'',s.prompts+' pol.',s.calls+' wywołań modelu'].filter(Boolean).join(' · '))).join('')
      +(w.more?'<p class="row-meta">+'+w.more+' mniejszych</p>':'');
  };
  return more('credits','Kredyty Claude · ostatnie 5 h',limitLine(c.limit)+block(c.hours5)+more('credits-today','Cały dzień',block(c.today)));
}
// Real percent of the 5-hour plan limit, from Claude Code's status line (claude-limit.cjs).
function limitLine(l){
  if(!l)return '<p class="row-meta">Limit 5 h: brak danych — Ratchet dostaje go z paska stanu Claude Code (ratchet-statusline).</p>';
  if(l.percent==null)return '<p class="row-meta">Limit 5 h: nowe okno, czekam na pierwszą odpowiedź Claude.</p>';
  const hh=l.resetsAt?new Date(l.resetsAt).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'}):'';
  const v=Math.max(0,Math.min(100,l.percent));
  return '<div class="corp-goal limit-goal'+(v>=75?' limit-high':'')+'"><div class="corp-goal-head"><span>Limit 5 h'+(hh?' · reset o '+esc(hh):'')+'</span><b>'+v+'%</b></div>'
    +'<div class="corp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+v+'" aria-label="Limit 5 h"><span style="width:'+v+'%"></span></div></div>';
}
// Firma (1001 Cave Corp): a calm progress bar of the owner's agent company. Read-only view of
// markdown files in the 1001-cave-corp folder (corp.cjs); edits happen there, in git.
function corpMd(text){
  const inline=t=>esc(t).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'$1');
  let html='',list=false;
  for(const line of String(text||'').split(/\r?\n/)){
    const item=/^\s*[-*]\s+(.*)/.exec(line);
    if(item){if(!list){html+='<ul>';list=true;}html+='<li>'+inline(item[1])+'</li>';continue;}
    if(list){html+='</ul>';list=false;}
    if(/^#\s/.test(line))continue;
    if(line.trim())html+='<p>'+inline(line.replace(/^#+\s*/,''))+'</p>';
  }
  return html+(list?'</ul>':'');
}
const CORP_STEP={zrobione:'zrobione','w toku':'w toku',otwarte:'',odrzucone:'odrzucone'};
// Owner (30.11): every section starts folded; a click on a letter opens that role's card —
// what it is for, its skills, what it was fed and what it did — readable for anyone.
let corpRole='';
// A blocky worker on a 12×20 grid: hair, face, open vest over a shirt, arms, legs.
function corpFigure(r){
  const f=r.figure||{},vest=/^hsl\(\d+,\d+%,\d+%\)$/.test(f.vest||'')?f.vest:'hsl(205,65%,50%)';
  const px=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>';
  const skin='#d6a27c',hair='#4a3122',shirt='#e7edf4',pants='#2f3d55';
  return '<svg class="corp-fig" viewBox="0 0 12 20" shape-rendering="crispEdges" aria-hidden="true">'
    +px(2,0,8,8,skin)
    +(f.hair?px(2,0,8,2,hair)+px(2,2,1,2,hair)+px(9,2,1,2,hair)+(f.woman?px(2,4,1,4,hair)+px(9,4,1,4,hair):''):'')
    +px(4,4,1,1,'#1b2330')+px(7,4,1,1,'#1b2330')
    +(f.beard?px(3,6,6,2,f.grey?'#cfd6de':hair):px(5,6,2,1,'#a86f52'))
    +px(2,8,8,6,shirt)+px(2,8,3,6,vest)+px(7,8,3,6,vest)
    +px(0,8,2,5,vest)+px(10,8,2,5,vest)+px(0,13,2,1,skin)+px(10,13,2,1,skin)
    +px(3,14,3,6,pants)+px(6,14,3,6,pants)
    +'</svg>';
}
// Separate current skills, knowledge changes, and reported participation.
function skillPlain(k){return k?.simple||k?.description||'Brak prostego opisu tej instrukcji.';}
function skillLabel(name){return String(name||'').replace(/[-_]+/g,' ');}
function roleHistoryGroups(items){
  const days=new Map();
  for(const item of items){
    const d=/^\d{4}-\d{2}-\d{2}$/.test(item.date||'')?item.date:'';
    if(!days.has(d))days.set(d,[]);
    days.get(d).push(item);
  }
  return [...days].sort(([a],[b])=>b.localeCompare(a));
}
function corpRoleCard(r,c){
  const book=Object.fromEntries([...(c.externalSkills||[]),...(c.skills||[])].map(k=>[k.name,k]));
  const key='role-'+encodeURIComponent(r.name)+'-';
  const dateLabel=d=>d===dateKey()?'Dzisiaj · '+d:d||'Bez daty';
  const detail=(label,value)=>value?'<p><b>'+esc(label)+':</b> '+esc(value)+'</p>':'';
  const list=(title,group,items,explain,draw)=>more(key+group,esc(title)+' · '+items.length+' wpisów',
    '<p class="corp-explain">'+esc(explain)+'</p>'+(items.length?roleHistoryGroups(items).map(([date,rows])=>
      {const entries=rows.map((item,i)=>draw(item,key+group+'-'+(date||'unknown')+'-'+i)).join('');
       const label=esc(dateLabel(date))+' · '+rows.length;
       return date===dateKey()?'<div class="corp-session-date">'+label+'</div>'+entries:more(key+group+'-day-'+(date||'unknown'),label,entries);}).join(''):'<p class="list-empty">Brak wpisów.</p>'));
  const participation=(m,k)=>more(k,'<span class="corp-one">'+esc(m.structured?(m.task||m.line):'Wzmianka: '+m.line)+'</span>',
    '<div class="corp-full">'+(m.structured
      ?detail('Zadanie',m.task)+detail('Kto',m.who)+detail('Co zrobił',m.line)+detail('Jak',m.how||'Nie zapisano')
      :detail('Temat raportu',m.task)+detail('Wymienieni',m.who)+detail('Wpis z raportu',m.line)+'<p class="row-meta">To wzmianka, nie potwierdzenie wykonania.</p>')+'</div>');
  const skills=r.skills||[],mentions=r.mentions||[];
  const instructions=skills.map(k=>more(key+'skill-'+encodeURIComponent(k.name),'<span class="corp-skill"><b>'+esc(skillLabel(k.name))+'</b><span>'+esc(skillPlain(book[k.name]))+'</span></span>',
    '<p class="corp-desc">'+esc(book[k.name]?.description||skillPlain(book[k.name]))+'</p>'));
  return '<div class="corp-card" role="region" aria-label="'+esc('Rola: '+r.name)+'">'
    +'<div class="corp-card-head"><div><strong>'+esc(r.name)+'</strong>'+(r.title?'<span class="corp-about">'+esc(r.title)+'</span>':'')+'</div></div>'
    +(r.agentDescription?more(key+'description','Pełny opis roli','<p class="corp-full">'+esc(r.agentDescription)+'</p>'):'')
    +more(key+'instructions','Umiejętności · '+skills.length,'<p class="corp-explain">Skille z naszych folderów przypisane temu pracownikowi.</p>'+(instructions.join('')||'<p class="list-empty">Brak przypisanych umiejętności.</p>'))
    +list('Udział w zadaniach','mention',mentions,'Zadania, w których brał udział według raportów. Wzmianki są oznaczone osobno.',participation)
    +'</div>';
}
// Clipboard: the panel runs on 127.0.0.1 (secure context); the textarea path is the fallback.
async function copyText(text){
  try{await navigator.clipboard.writeText(text);return true;}catch{}
  try{const t=document.createElement('textarea');t.value=text;t.setAttribute('readonly','');t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();const ok=document.execCommand('copy');t.remove();return ok;}catch{return false;}
}
// Notatki głosowe (0.2.19): iPhone -> iCloud Drive/VoiceInbox -> text on this computer.
function renderVoice(){
  const v=snapshot.voice;if(!v)return '';
  const st=[];
  if(v.missing?.length)st.push('<p class="list-empty is-bad">Brakuje: '+esc(v.missing.join(', '))+'.</p>');
  if(!v.inbox)st.push('<p class="list-empty">Nie widzę folderu VoiceInbox w iCloud Drive. Zainstaluj iCloud dla Windows i ustaw skrót „Notatka głosowa” na iPhonie.</p>');
  else st.push('<p class="corp-explain">Skrzynka: '+esc(v.inbox)+(v.waiting?' · czeka '+v.waiting:'')+(v.working?' · zamieniam na tekst…':'')+'</p>');
  if(v.lastError)st.push('<p class="list-empty is-bad">'+esc(v.lastError)+(v.stuck?' · '+v.stuck+' nagrań zostało w iCloud po 3 próbach':'')+'</p>');
  const rows=(v.notes||[]).map(n=>'<article class="row"><div class="row-main"><span class="row-title">'+esc(n.text.slice(0,140)||'(pusta)')+'</span><span class="row-meta">'+esc(n.date+(n.sent?' · u Olka':''))+'</span></div>'
    +'<button type="button" class="btn tiny '+(n.sent?'ghost':'secondary')+'" data-action="voice-olek" data-id="'+esc(n.base)+'" title="Skopiuj notatkę jako wiadomość do Olka">do Olka</button></article>').join('');
  return more('corp-voice','Notatki głosowe · '+(v.notes||[]).length,st.join('')
    +(rows?'<div class="rows">'+rows+'</div>':'<p class="list-empty">Jeszcze nie ma notatek.</p>')
    +'<button class="btn tiny ghost" data-action="voice-check">Sprawdź teraz</button> <button class="btn tiny ghost" data-action="open" data-kind="folder" data-target="'+esc(v.notesDir)+'">Otwórz folder</button>');
}
function renderCorp(){
  const c=snapshot.corp;
  const empty=msg=>'<p class="list-empty">'+esc(msg)+'</p>';
  if(!c||c.missing||c.error)return '<div class="list-head"><h3>1001 Cave Corp</h3></div>'+empty(c?.error||'Brak danych firmy.');
  let html=c.branch&&c.branch!=='main'?'<p class="list-empty is-bad">Folder firmy jest na gałęzi '+esc(c.branch)+', nie na main.</p>':'';
  const active=c.roles.filter(r=>r.active).length;
  const picked=c.roles.find(r=>r.name===corpRole);
  const room=c.roles.length?'<div class="corp-room">'+c.roles.filter(r=>r.active).map(r=>'<button type="button" class="corp-desk'+(r.active?'':' is-planned')+(r===picked?' is-picked':'')+'" data-action="corp-role" data-id="'+esc(r.name)+'" aria-pressed="'+(r===picked)+'" title="'+esc(r.name+' · '+r.status)+'">'
    +''+corpFigure(r)+'<span class="corp-table" aria-hidden="true"></span>'
    +'<span class="corp-name">'+esc(r.name)+'</span>'+(r.title?'<span class="corp-title">'+esc(r.title)+'</span>':'')+'<span class="corp-fed">'+(r.active?esc((r.skills||[]).length+' umiejętności'):'planowany')+'</span></button>').join('')+'</div>'
    +(picked?corpRoleCard(picked,c):'<p class="list-empty">Kliknij ludzika, żeby zobaczyć, co robi.</p>'):empty(c.teamError);
  html+=more('corp-team','Zespół · '+active+' '+(active===1?'aktywna rola':'aktywne role'),room);
  // "Gdzie skończyłem": one line per project from STAN ("## Teraz"); "Kontynuuj" copies a brief.
  const projects=c.projects||[];
  html+=more('corp-projects','Gdzie skończyłem · '+projects.length,projects.length
    ?'<p class="corp-explain">Kliknij „Kontynuuj”, wklej w nowej sesji Claude — zacznie od STAN, nie od starych czatów.</p><div class="rows">'+projects.map(p=>'<article class="row"><div class="row-main"><span class="row-title">'+esc(p.title)+'</span><span class="row-meta">'+esc([p.updated?'STAN z '+p.updated:'',p.now||'Brak sekcji „Teraz” w STAN.'].filter(Boolean).join(' · '))+'</span></div>'
      +'<button type="button" class="btn tiny secondary" data-action="corp-continue" data-id="'+esc(p.name)+'" title="Skopiuj brief do nowej sesji">Kontynuuj</button></article>').join('')+'</div>'
    :empty('Brak plików projekty/*/STAN.md.'));
  html+=renderVoice();
  const current=c.goals.filter(g=>!g.archived),archived=c.goals.filter(g=>g.archived);
  const done=current.reduce((n,g)=>n+g.done,0),total=current.reduce((n,g)=>n+g.total,0);
  const dates=(started,finished)=>[started?'Rozpoczęto: '+started:'',finished?'Zakończono: '+finished:''].filter(Boolean).join(' · ');
  const goal=(g,group)=>more('goal-'+group+'-'+encodeURIComponent(g.title),
    '<span class="corp-goal-summary"><span class="corp-goal-head"><span>'+esc(g.title)+(g.stale?' <em class="corp-sleep">· '+g.stale+' uśpione</em>':'')+'</span><b>'+g.done+'/'+g.total+'</b></span>'
    +'<span class="corp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+g.percent+'" aria-label="'+esc(g.title)+'"><span style="width:'+g.percent+'%"></span></span></span>',
    (dates(g.started,g.finished)?'<div class="corp-goal-dates">'+esc(dates(g.started,g.finished))+'</div>':'')
    +g.steps.map(s=>'<div class="corp-step is-'+s.status.replace(' ','-')+'"><span class="row-title">'+esc(s.step)+'</span><span class="row-meta">'+(s.fresh==='stale'?'<em class="corp-sleep">uśpione '+s.age+' dni</em> · ':s.fresh==='undated'?'<em class="corp-sleep">brak daty</em> · ':'')+esc([CORP_STEP[s.status]||'do zrobienia',s.note,s.age!=null&&s.fresh!=='stale'?(s.age===0?'ruch dziś':'ruch '+s.age+' dni temu'):s.date&&s.age==null?'Data: '+s.date:'',s.started?'Start: '+s.started:'',s.finished?'Koniec: '+s.finished:''].filter(Boolean).join(' · '))+'</span></div>').join(''));
  const sleeping=current.reduce((n,g)=>n+(g.stale||0),0),undated=current.reduce((n,g)=>n+(g.undated||0),0);
  html+=more('corp-goals','Cele firmy · '+done+'/'+total+' kroków'+(sleeping?' · '+sleeping+' uśpione':'')+(undated?' · '+undated+' bez daty':''),
    '<p class="corp-explain">Kliknij nazwę celu, aby zobaczyć zadania potrzebne do jego osiągnięcia.</p>'
    +(current.length?current.map(g=>goal(g,'active')).join(''):empty(c.goalsError||'Brak aktywnych celów.'))
    +more('corp-goal-archive','Archiwum celów · '+archived.length,archived.length?archived.map(g=>goal(g,'archive')).join(''):empty('Brak zakończonych lub zarchiwizowanych celów.')));
  let sessions;
  if(c.sessions.length){
    const [last,...older]=c.sessions;
    // Owner (01.12): date + session title, so a session can be found by its topic.
    const label=s=>esc(s.date)+(s.titles?.length?' · '+esc(s.titles.join(' · ')):'');
    sessions=[last,...older].map(s=>more('sess-'+s.date,label(s),'<div class="corp-session">'+corpMd(s.text)+'</div>')).join('');
  }else sessions=empty(c.sessionsError);
  html+=more('corp-sessions','Dziennik sesji · '+c.sessions.length,sessions);
  const scope=k=>k.scope==='project'?'Cały projekt'+(k.roles?.length?' · '+k.roles.join(', '):''):k.roles?.length?'Przypisanie: '+k.roles.join(', '):'Dostępny w projekcie · brak potwierdzonego przypisania';
  // Owner (01.12): every skill the company has — the firm's own first, then global and
  // workshop skills (many older than the firm), each with the roles that use it.
  const libs=c.libraries||[],libCount=libs.reduce((n,l)=>n+l.skills.length,0);
  const skillRow=(k,meta)=>more('skill-'+encodeURIComponent(k.name),'<span class="corp-skill"><b>'+esc(k.name)+'</b><span>'+esc(meta)+'</span><span>'+esc(skillPlain(k))+'</span></span>','<p class="corp-desc">'+esc(k.description||'Brak opisu.')+'</p>');
  const own=c.skills.length?c.skills.map(k=>skillRow(k,scope(k))).join(''):empty(c.skillsError);
  const WHERE={globalny:'Globalne (~/.claude, także sprzed firmy)'};
  html+=more('corp-skills','Księga skilli · '+(c.skills.length+libCount),
    (libs.length?more('skills-firma','Skille firmy · '+c.skills.length,own):own)
    +libs.map(l=>more('skills-'+encodeURIComponent(l.where),esc((WHERE[l.where]||'Warsztat '+l.where)+' · '+l.skills.length),l.skills.map(k=>skillRow(k,k.roles.length?k.roles.join(', '):'bez roli')).join(''))).join(''));
  return html;
}
// Poczta: mailboxes Rachet reads once an hour (read-only) for invoices and failed payments.
function renderMail(){
  const accounts=snapshot.mail?.accounts||[],checking=snapshot.mail?.checking;
  let html='<div class="list-head"><h3>Poczta'+(checking?' <span>· sprawdzam…</span>':'')+'</h3>'
    +(accounts.length?'<button class="btn tiny ghost" data-action="mail-check">Sprawdź teraz</button>':'')+'</div>';
  if(accounts.length){
    html+='<div class="rows">'+accounts.map(a=>{
      const meta=a.lastError||(a.lastCheck?'sprawdzone '+formatTime(a.lastCheck)+(a.lastChanges.length?' · '+a.lastChanges.slice(-2).join(', '):''):'jeszcze nie sprawdzone');
      return '<article class="row"><span class="s-dot '+(a.lastError?'red':'green')+'" aria-hidden="true"></span>'
        +'<div class="row-main"><span class="row-title">'+esc(a.email)+'</span><span class="row-meta'+(a.lastError?' is-bad':'')+'">'+esc(meta)+'</span></div>'
        +'<button class="row-act quiet-act" data-action="mail-remove" data-id="'+esc(a.email)+'" title="Odłącz skrzynkę" aria-label="Odłącz '+esc(a.email)+'">'+I('x')+'</button></article>';
    }).join('')+'</div>';
  }else html+='<p class="list-empty">Podłącz skrzynkę, a Rachet sam znajdzie faktury i nieudane płatności.</p>';
  return html+'<button class="btn tiny secondary" data-action="new" data-collection="mail">+ Podłącz skrzynkę</button>';
}
// Today's time, counted by Rachet from its local event log (journal.cjs, daySummary).
function duration(ms){
  const min=Math.round((ms||0)/60000);
  return min<60?min+' min':Math.floor(min/60)+' h'+(min%60?' '+min%60+' min':'');
}
// Day summaries are written in Claude chat (owner's choice, 12.11); the panel only shows
// today's counts. The facts behind a summary stay available as the day:review action.
function renderDayTime(){
  const d=snapshot.today;
  if(!d||!d.since)return '';
  const tile=(value,label)=>'<div class="metric"><b>'+esc(String(value))+'</b><span>'+esc(label)+'</span></div>';
  return '<div class="list-head"><h3>Czas dziś <span>· od '+formatTime(d.since)+'</span></h3></div>'
    +'<div class="day-stats">'+tile(d.projects,'projekty')+tile(d.switches,'przełączenia')
    +tile(duration(d.workMs),'agenci pracowali')+tile(duration(d.waitMs),'czekali na Ciebie')+'</div>';
}
// Links: one line each. Click the name to open; the pencil edits (delete is in the form).
function renderQuickLinks(limit){
  const items=state().links.slice(0,limit||100);
  return '<div class="rows">'+items.map(x=>'<article class="row link-row"><span class="row-icon">'+I(x.kind==='folder'?'folder':'link')+'</span>'
    +'<button class="row-main" data-action="open" data-kind="'+esc(x.kind)+'" data-target="'+esc(x.target)+'" title="Otwórz"><span class="row-title">'+esc(x.title)+'</span>'+(x.group?'<span class="row-meta">'+esc(x.group)+'</span>':'')+'</button>'
    // Only saved searches (an address with a query) get "Popraw wyniki".
    +(x.kind==='url'&&/\?./.test(x.target)?'<button class="row-act quiet-act" data-action="refine" data-id="'+esc(x.id)+'" title="Popraw wyniki" aria-label="Popraw wyniki: '+esc(x.title)+'">'+I('tune')+'</button>':'')
    +'<button class="row-act quiet-act" data-action="edit" data-collection="links" data-id="'+esc(x.id)+'" title="Edytuj" aria-label="Edytuj: '+esc(x.title)+'">'+I('edit')+'</button></article>').join('')+'</div>';
}
// "Popraw wyniki": one sentence about what is wrong, Claude proposes a new address,
// the owner sees the change and saves it (or opens it first). Nothing changes without "Zapisz".
let refineProposal=null;
function showRefine(id,note=''){
  const link=state().links.find(x=>x.id===id);if(!link)return;
  refineProposal=null;
  const last=link.history?.[0];
  $('#modalTitle').textContent='Popraw wyniki';
  const form=$('#itemForm');form.dataset.mode='refine';form.dataset.id=id;
  form.innerHTML='<p class="refine-name">'+esc(link.title)+'</p>'
    +'<div class="field"><label for="field-refine">Co jest nie tak z wynikami?</label><textarea id="field-refine" name="note" maxlength="300" required placeholder="Np. za dużo stanowisk seniorskich, za dużo firm konsultingowych">'+esc(note)+'</textarea></div>'
    +'<div id="refineResult" aria-live="polite"></div>'
    +(last?'<p class="hint">Ostatnia zmiana: '+esc(last.change||last.note)+' <button type="button" class="btn tiny ghost" data-action="refine-undo" data-id="'+esc(id)+'">Cofnij</button></p>':'')
    +'<div class="form-actions" id="refineActions"><button class="btn secondary" type="button" data-action="modal-close">Anuluj</button><button class="btn" type="submit">'+I('tune')+' Popraw</button></div>';
  window.ratchetHydrateIcons?.($('#modal'));
  $('#modal').hidden=false;$('#field-refine').focus();
}
async function submitRefine(form){
  const id=form.dataset.id,note=String(new FormData(form).get('note')||'').trim();
  if(!note)throw Error('Napisz, co jest nie tak z wynikami.');
  const btn=form.querySelector('button[type="submit"]');btn.disabled=true;btn.textContent='Claude poprawia…';
  $('#refineResult').innerHTML='<p class="hint">Claude poprawia link, zwykle 20–40 sekund.</p>';
  try{refineProposal={...await bridge.refineLink(id,note),note};}
  catch(e){$('#refineResult').innerHTML='';btn.disabled=false;btn.innerHTML=I('tune')+' Popraw';throw e;}
  const p=refineProposal;
  $('#refineResult').innerHTML='<div class="refine-proposal"><strong>'+esc(p.same?'Bez zmian: '+p.change.replace(/^bez zmian:?\s*/i,''):p.change)+'</strong><span class="refine-url">'+esc(p.url)+'</span></div>';
  $('#refineActions').innerHTML='<button class="btn ghost" type="button" data-action="refine-preview">'+I('external')+' Podgląd</button><span class="spacer"></span>'
    +'<button class="btn secondary" type="button" data-action="refine-again" data-id="'+esc(id)+'">Jeszcze raz</button>'
    +(p.same?'':'<button class="btn" type="button" data-action="refine-save" data-id="'+esc(id)+'">'+I('check')+' Zapisz</button>');
  window.ratchetHydrateIcons?.($('#modal'));
}
// Three words a person understands: works, done, needs you.
const labels={working:['Pracuje','blue'],needs_attention:['Potrzebuje Cię','amber'],ready:['Gotowe — zobacz','green'],blocked:['Potrzebuje Cię','red'],idle:['Spoczynek','idle']};
// A Claude Code session leads to the Claude window; a manual entry to its link.
function agentOpen(a){
  return a.source==='hook'?' data-action="agent-focus" data-id="'+esc(a.id)+'" title="Przejdź do Claude"'
    :a.target?' data-action="open" data-kind="'+esc(a.kind||'url')+'" data-target="'+esc(a.target)+'" title="Otwórz"'
    :' data-action="edit" data-collection="agents" data-id="'+esc(a.id)+'" title="Edytuj"';
}
// Every automatic row reads the same way. Grey above: where it runs (tool · folder or
// ChatGPT project). White: what it is about (session or chat title), never the folder.
function agentNames(a){
  const tool=a.source==='hook'?'Claude':a.source==='browser'?'ChatGPT':'';
  const topic=tool?(a.topic||'Bez tematu'):'';
  const folder=tool&&String(a.title).toLowerCase()!==tool.toLowerCase()?a.title:'';
  const place=tool?[tool,folder?'Folder: '+folder:'Bez folderu'].join(' · '):'';
  return {tool,topic,place};
}
function waitingRow(a){
  const {tool,topic,place}=agentNames(a);
  const since=a.updatedAt?Date.now()-Date.parse(a.updatedAt):0;
  const wait=since>=60000?' · '+duration(since):'';
  const color=a.status==='ready'?'green':a.status==='blocked'?'red':'amber';
  return '<article class="row agent-row"><span class="s-dot '+color+'" aria-hidden="true"></span>'
    +'<button class="row-main"'+agentOpen(a)+'>'+(place?'<span class="row-meta">'+esc(place)+'</span>':'')
    +'<span class="row-title">'+esc(topic||a.title)+'</span><span class="row-meta">'+esc(WAITING[a.status]+wait)+'</span></button>'
    +(tool?'<button class="row-act quiet-act" data-action="agent-finish" data-id="'+esc(a.id)+'" title="Odhacz" aria-label="Odhacz: '+esc(topic)+'">'+I('check')+'</button>':'')
    +'</article>';
}
function renderAgent(a){
  const [label,color]=labels[a.status]||labels.idle;
  const open=agentOpen(a),{tool,topic,place}=agentNames(a);
  // Guard (pilot): a shield on Claude rows whose project has a proof. On = the agent
  // may not finish until the proof passes (see guardVerdict in core.cjs).
  const guardOptions=snapshot.guardOptions?.[a.id]||[],guardOption=guardOptions[0];
  const guardOn=Object.values(state().guards||{}).find(g=>g.row===a.id);
  // "Zweryfikowane" only when the latest proof for this project passed and the agent is done.
  const lastProof=(state().verifications||[]).find(v=>v.row===a.id);
  const guardNote=guardOn?' · Strażnik '+guardOn.rounds+'/'+((guardOptions.find(g=>g.id===guardOn.guard)||guardOption)?.maxRounds||3)
    :lastProof?.verdict==='pass'&&a.status==='ready'?' · Zweryfikowane':'';
  return '<article class="row agent-row"><span class="s-dot '+color+'" aria-hidden="true"></span>'
    +'<button class="row-main"'+open+'>'+(place?'<span class="row-meta">'+esc(place)+'</span>':'')
    +'<span class="row-title">'+esc(topic||a.title)+'</span><span class="row-meta">'+esc(label)+esc(guardNote)+(a.updatedAt?' · '+formatTime(a.updatedAt):'')+'</span></button>'
    +(guardOption?'<button class="row-act'+(guardOn?'':' quiet-act')+'" data-action="guard-toggle" data-id="'+esc(a.id)+'" data-guard="'+esc(guardOption.id)+'" data-on="'+(guardOn?'1':'')+'" aria-pressed="'+(guardOn?'true':'false')+'" title="'+(guardOn?'Wyłącz strażnika':'Strażnik: '+esc(guardOption.label))+'" aria-label="'+(guardOn?'Wyłącz strażnika':'Włącz strażnika: '+esc(guardOption.label))+'">'+I('shield')+'</button>':'')
    // Rows Rachet keeps itself end with one click (no question asked); they come back
    // when that work starts again. Rows added by hand keep the edit button.
    +(tool
      ?'<button class="row-act quiet-act" data-action="agent-finish" data-id="'+esc(a.id)+'" title="Zakończ" aria-label="Zakończ: '+esc(topic)+'">'+I('check')+'</button>'
      :'<button class="row-act quiet-act" data-action="edit" data-collection="agents" data-id="'+esc(a.id)+'" title="Edytuj" aria-label="Edytuj: '+esc(a.title)+'">'+I('edit')+'</button>')
    +'</article>';
}
function renderAgents(){
  const a=state().agents;
  const order={needs_attention:0,blocked:0,ready:1,working:2,idle:3};
  const sorted=[...a].sort((x,y)=>(order[x.status]??4)-(order[y.status]??4));
  let html='';
  html+='<div class="list-head"><h3>Foldery</h3><button class="btn tiny secondary" data-action="new" data-collection="agents">+ Dodaj</button></div>';
  html+=sorted.length?'<div class="rows">'+sorted.map(renderAgent).join('')+'</div>'
    :'<p class="list-empty">Brak aktywnych folderów. Gdy zadanie się skończy albo będzie wymagało uwagi, dam znać.</p>';
  return html;
}
function renderUpdates(){
  const available=!!updateInfo?.available;
  return `<div class="settings-group update-group"><h3>Wersja <strong>0.2.19</strong></h3>
  ${available?`<p class="update-ready">Dostępna wersja ${esc(updateInfo.version)}: ${esc(updateInfo.notes)}</p><button class="btn full" type="button" data-action="update-install">${I('download')} Zainstaluj ${esc(updateInfo.version)}</button>`:
  `<button class="btn secondary small" type="button" data-action="update-check">${I('refresh')} Sprawdź aktualizacje</button>`}
  <p class="hint">Aktualizacje przez GitHub CLI (gh auth login), pliki sprawdzane SHA-256.</p></div>`;
}
function renderSettings(){
  const s=state().settings,size=Number(s.avatarSize||84);
  const sizes=[[48,'48 px'],[56,'56 px'],[64,'64 px'],[72,'72 px'],[84,'84 px'],[100,'100 px'],[112,'112 px']];
  return '<div class="list-head"><h3>Ustawienia</h3><button class="btn tiny ghost" data-action="switch" data-tab="today">Gotowe</button></div>'
    +'<form id="settingsForm"><div class="settings-group">'
    +'<div class="field"><label for="avatarSize">Rozmiar kuleczki</label><select id="avatarSize" name="avatarSize">'+sizes.map(([v,l])=>'<option value="'+v+'"'+(size===v?' selected':'')+'>'+l+'</option>').join('')+'</select></div>'
    +'<label class="checkbox-row"><input type="checkbox" name="notifications" '+(s.notifications?'checked':'')+'> Powiadomienia</label>'
    +'<label class="checkbox-row"><input type="checkbox" name="alwaysOnTop" '+(s.alwaysOnTop?'checked':'')+'> Kuleczka zawsze na wierzchu</label>'
    +'<label class="checkbox-row"><input type="checkbox" name="autoStart" '+(s.autoStart?'checked':'')+'> Uruchamiaj z Windows</label>'
    +'<div class="form-actions"><button type="button" class="btn ghost small" data-action="notification-test">'+I('bell')+' Test</button><button class="btn small" type="submit">Zapisz</button></div></div>'
    +more('settings-more','Więcej',
      '<div class="field"><label for="repo">Repozytorium GitHub</label><input id="repo" name="repo" value="'+esc(s.repo)+'" placeholder="Zyczinho/city-route-app" required></div>'
      +'<div class="inline-actions"><button type="button" class="btn secondary small" data-action="reset-orb">Kuleczka na ekran główny</button><button type="button" class="btn secondary small" data-action="reset-panel-size">Mały panel 360 × 520</button></div>')
    +'</form>'+renderUpdates()
    +'<p class="hint">Dane zostają na tym komputerze. Rachet nie wysyła promptów sam i nie scala kodu.</p>'
    +(DEMO?'<div class="alert">Podgląd w przeglądarce. Kuleczka, powiadomienia i foldery działają w aplikacji Windows.</div>':'');
}
function compactConfirm(message){
  return new Promise(resolve=>{
    const modal=$('#confirmModal'),text=$('#confirmText'),yes=$('#confirmAccept'),no=$('#confirmCancel');
    const previous=document.activeElement;
    text.textContent=message;modal.hidden=false;
    const finish=value=>{
      modal.hidden=true;yes.removeEventListener('click',accept);no.removeEventListener('click',cancel);
      modal.removeEventListener('keydown',keys);previous?.focus?.();resolve(value);
    };
    const accept=()=>finish(true),cancel=()=>finish(false);
    const keys=e=>{
      if(e.key==='Escape'){e.preventDefault();cancel();}
      if(e.key==='Tab'){e.preventDefault();(document.activeElement===yes?no:yes).focus();}
    };
    yes.addEventListener('click',accept);no.addEventListener('click',cancel);
    modal.addEventListener('keydown',keys);no.focus();
  });
}
function render(){renderBadge();document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x.dataset.tab===tab));$('#view').innerHTML=tab==='today'?renderToday():tab==='agents'?renderAgents():tab==='numbers'?renderNumbers():tab==='corp'?renderCorp():renderSettings();window.ratchetHydrateIcons?.(document);}
const templateMap={job:{title:'Szukanie pracy',time:'09:00',project:'Kariera',target:'https://chatgpt.com/'},city:{title:'Praca nad City Route',time:'10:00',project:'City Route',target:'https://github.com/Zyczinho/city-route-app'},box:{title:'Promocje Box2Box',time:'14:00',project:'Box2Box',target:'https://box2box.com.pl'}};
const input=(name,label,value='',opts='')=>`<div class="field"><label for="field-${name}">${label}</label><input id="field-${name}" name="${name}" value="${esc(value)}" ${opts}></div>`;
const select=(name,label,value,options)=>`<div class="field"><label for="field-${name}">${label}</label><select id="field-${name}" name="${name}">${options.map(([v,l])=>`<option value="${esc(v)}" ${v===value?'selected':''}>${l}</option>`).join('')}</select></div>`;
function showModal(collection,id='',prefill={}){
  const item=(state()[collection]||[]).find(x=>x.id===id)||prefill||{};
  $('#modalTitle').textContent=(id?'Edytuj':'Dodaj')+' '+({schedule:'blok dnia',links:'skrót',agents:'agenta',bills:'rachunek',mail:'skrzynkę'}[collection]);
  const days=item.days||[now().getDay()];
  let fields='';
  if(collection==='schedule'){
    fields+=input('title','Co robimy?',item.title,'placeholder="Np. spotkanie z zespołem" required maxlength="160"');
    fields+=`<div class="form-grid">${input('time','Początek',item.time||'09:00','type="time" required')}${input('endTime','Koniec',item.endTime||plusMinutes(item.time||'09:00'),'type="time" required')}</div>`;
    fields+=`<div id="onceFields">${input('date','Dzień',item.date||dateKey(),'type="date" required')}</div>`;
    fields+=input('target','Otwórz jednym kliknięciem — strona, czat lub folder',item.target,'placeholder="https://... lub C:\\Users\\... (opcjonalnie)"');
    fields+=`<div class="field"><label for="field-note">Notatka</label><textarea id="field-note" name="note" placeholder="Co dokładnie masz zrobić? (opcjonalnie)">${esc(item.note||'')}</textarea></div>`;
    let extra=select('repeat','Powtarzanie',item.date===null?'weekly':'once',[['once','Jednorazowo'],['weekly','Co tydzień']]);
    extra+=`<div class="field" id="weeklyFields"><label>Dni tygodnia (cyklicznie)</label><div class="weekday-row">${[1,2,3,4,5,6,0].map(d=>`<label class="daycheck"><input type="checkbox" name="days" value="${d}" ${days.includes(d)?'checked':''}><span>${weekdays[d]}</span></label>`).join('')}</div></div>`;
    extra+=input('project','Projekt',item.project,'placeholder="Np. City Route"');
    extra+=`<label class="checkbox-row"><input type="checkbox" name="enabled" ${item.enabled!==false?'checked':''}> Przypominaj o początku i końcu</label>`;
    fields+=more('task-more','Więcej opcji',extra);
  } else if(collection==='mail'){
    fields+=input('email','Adres e-mail','','type="email" required autocomplete="off" placeholder="np. ktos@gmail.com"');
    fields+=input('password','Hasło','','type="password" required autocomplete="new-password"');
    fields+='<p class="hint"><b>Gmail:</b> wklej hasło aplikacji z myaccount.google.com/apppasswords (wymaga weryfikacji dwuetapowej), nie zwykłe hasło.<br>'
      +'<b>Onet (op.pl):</b> najpierw włącz w ustawieniach poczty dostęp przez programy pocztowe (IMAP), potem wpisz hasło do poczty.<br>'
      +'Rachet tylko czyta (nie oznacza maili jako przeczytane). Hasło zostaje na tym komputerze, zaszyfrowane przez Windows.</p>';
  } else if(collection==='bills'){
    fields+=input('title','Za co?',item.title,'placeholder="Np. Telefon, Internet, Czynsz" required maxlength="80"');
    fields+=`<div class="form-grid">${input('amount','Kwota',item.amount??'','inputmode="decimal" placeholder="Np. 80"')}${select('currency','Waluta',item.currency||'zł',[['zł','zł'],['€','€'],['$','$']])}</div>`;
    fields+=`<div class="form-grid">${input('day','Dzień miesiąca',item.day||'','type="number" min="1" max="31" required')}${select('mode','Jak płacisz?',item.mode||'manual',[['manual','Sam (przypomnij)'],['auto','Z karty (tylko pokaż)']])}</div>`;
    fields+=input('link','Link do płatności (opcjonalnie)',item.link,'placeholder="https://..."');
  } else if(collection==='links'){
    fields+=input('title','Nazwa skrótu',item.title,'placeholder="Np. Sesja o City Route" required');
    fields+=select('kind','Typ celu',item.kind||'url',[['url','Strona / czat'],['folder','Folder / plik Windows']]);
    fields+=input('target','Adres / ścieżka',item.target,'placeholder="https://... lub C:\\Users\\..." required');
    fields+=input('group','Kategoria',item.group||'Projekt','placeholder="Np. Projekt"');
  } else {
    fields+=input('title','Nazwa zadania',item.title,'placeholder="Np. Claude — poprawki UX" required');
    fields+=select('tool','Model / narzędzie',item.tool||'ChatGPT',[['ChatGPT','ChatGPT'],['Claude','Claude (web)'],['Claude Code','Claude Code'],['Codex','Codex'],['Cursor','Cursor'],['Inny model','Inny model']]);
    fields+=select('status','Status',item.status||'working',[['working','Pracuje'],['needs_attention','Czeka na mnie'],['ready','Zgłoszone jako gotowe (niezweryfikowane)'],['blocked','Zablokowane'],['idle','Spoczynek']]);
    fields+=select('kind','Typ celu',item.kind||'url',[['url','Link do konwersacji'],['folder','Folder projektu Windows']]);
    fields+=input('target','Otwórz sesję',item.target,'placeholder="Wklej adres rozmowy lub folder"');
    fields+=input('branch','Gałąź Git (opcjonalnie)',item.branch,'placeholder="feature/xyz"');
    fields+=`<div class="field"><label for="field-note">Co dokładnie robi agent?</label><textarea id="field-note" name="note" placeholder="Ostatnie polecenie, na co czeka, co przetestować">${esc(item.note||'')}</textarea></div>`;
  }
  $('#itemForm').dataset.collection=collection;$('#itemForm').dataset.id=id;delete $('#itemForm').dataset.mode;
  const removeBtn=id?`<button class="btn ghost danger-text" type="button" data-action="remove" data-collection="${esc(collection)}" data-id="${esc(id)}">Usuń</button><span class="spacer"></span>`:'';
  $('#itemForm').innerHTML=fields+`<div class="form-actions">${removeBtn}<button class="btn secondary" type="button" data-action="modal-close">Anuluj</button><button class="btn" type="submit">${id?'Zapisz':'Dodaj'}</button></div>`;
  window.ratchetHydrateIcons?.($('#modal'));
  $('#modal').hidden=false;
  $('#itemForm input[name="title"]')?.focus();
  toggleRepeatFields();
}
function toggleRepeatFields(){const select=$('#itemForm select[name="repeat"]');if(!select)return;const weekly=select.value==='weekly';const once=$('#onceFields'),week=$('#weeklyFields');if(once)once.style.display=weekly?'none':'block';if(week)week.style.display=weekly?'block':'none';const date=$('#itemForm input[name="date"]');if(date)date.required=!weekly;}
async function saveForm(form){
  const col=form.dataset.collection,id=form.dataset.id;
  const data=new FormData(form);const item={id:id||undefined};
  for(const [key,val] of data.entries())if(key!=='days')item[key]=val;
  if(col==='schedule'&&id){
    const previous=state().schedule.find(x=>x.id===id);
    if(previous?.completedDates)item.completedDates=previous.completedDates;
  }
  if(col==='schedule'){
    item.days=data.getAll('days').map(Number);
    if(data.get('repeat')==='once')item.date=data.get('date');else item.date=null;
    if(!item.date&&!item.days.length)throw Error('Wybierz co najmniej jeden dzień');
    item.enabled=data.get('enabled')==='on';
    item.kind=/^(?:[a-zA-Z]:[\\/]|\\\\)/.test(String(item.target||'').trim())?'folder':'url';
    if(!item.endTime||item.endTime<=item.time)throw Error('Koniec bloku musi być później niż początek');
  }
  if(col==='agents'){
    item.source='manual';item.updatedAt=new Date().toISOString();
  }
  if(col==='mail'){
    // Connecting reads up to 45 days of mail once, so it can take a while.
    toast('Łączę ze skrzynką i czytam ostatnie 45 dni…');
    const r=await bridge.mailAdd(item);
    snapshot=await bridge.snapshot();$('#modal').hidden=true;render();
    toast(r?.changes?.length?'Podłączone ✓ Zmiany: '+r.changes.length:'Podłączone ✓ Nic nowego');
    return;
  }
  if(col==='bills')await bridge.billSave(item);
  else await bridge.save(col,item);
  if(!DEMO)snapshot=await bridge.snapshot();
  $('#modal').hidden=true;
  render();toast('Zapisane ✓');
}
async function handleAction(el){
  const act=el.dataset.action,id=el.dataset.id,col=el.dataset.collection;
  if(act==='new')showModal(col);
  if(act==='calendar-add'){
    // One add form for Today; it starts at the next full hour.
    const day=/^\d{4}-\d{2}-\d{2}$/.test(el.dataset.date||'')?el.dataset.date:dateKey();
    const start=day===dateKey()?pad(Math.min(23,now().getHours()+1))+':00':'09:00';
    showModal('schedule','',{date:day,time:start});
  }
  if(act==='template')showModal('schedule','',templateMap[el.dataset.template]);
  if(act==='switch'){tab=el.dataset.tab;render();}
  if(act==='corp-continue'){const p=(snapshot.corp?.projects||[]).find(x=>x.name===el.dataset.id);if(p)copyText(p.brief).then(ok=>toast(ok?'Brief skopiowany. Wklej go w nowej sesji Claude.':'Nie udało się skopiować. Brief jest w projekty/'+p.name+'/STAN.md.'));}
  if(act==='voice-olek'){const r=await bridge.voiceOlek(el.dataset.id);const ok=await copyText(r.brief);if(!DEMO)snapshot=await bridge.snapshot();render();toast(ok?'Skopiowane. Wklej w sesji Claude — Olek rozbije notatkę na fakty.':'Nie udało się skopiować.');}
  if(act==='voice-check'){toast('Sprawdzam skrzynkę…');await bridge.voiceCheck();if(!DEMO)snapshot=await bridge.snapshot();render();}
  if(act==='corp-role'){corpRole=corpRole===el.dataset.id?'':el.dataset.id;render();}
  if(act==='activity-remove'){
    await bridge.removeActivity(id);if(!DEMO)snapshot=await bridge.snapshot();render();toast('Sygnał usunięty');
  }
  if(act==='activity-clear'){
    if(!await compactConfirm('Wyczyścić historię sygnałów? Zadania i przypomnienia pozostaną bez zmian.'))return;
    await bridge.clearActivity();if(!DEMO)snapshot=await bridge.snapshot();render();toast('Sygnały wyczyszczone');
  }
  if(act==='edit')showModal(col,id);
  if(act==='modal-close')$('#modal').hidden=true;
  if(act==='remove') {
    const item=(state()[col]||[]).find(x=>x.id===id);
    if(!await compactConfirm(`Usunąć: ${item?.title||'element'}?`))return;
    $('#modal').hidden=true;
    if(col==='bills')await bridge.billRemove(id);else await bridge.remove(col,id);
    if(!DEMO)snapshot=await bridge.snapshot();render();toast('Usunięto');
  }
  if(act==='schedule-start'||act==='schedule-snooze'||act==='schedule-finish'){
    await bridge.scheduleAction(id,act==='schedule-start'?'start':act==='schedule-finish'?'finish':'snooze');
    if(!DEMO)snapshot=await bridge.snapshot();render();toast(act==='schedule-start'?'Działamy! ✦':act==='schedule-finish'?'Zakończono ✓':'Przypomnę za 10 minut');
  }
  if(act==='open'){await bridge.open(el.dataset.kind,el.dataset.target);toast('Otwieram ↗');}
  if(act==='refine')showRefine(id);
  if(act==='refine-again')showRefine(id,refineProposal?.note||'');
  if(act==='refine-preview'&&refineProposal){await bridge.open('url',refineProposal.url);toast('Otwieram podgląd ↗');}
  if(act==='refine-save'&&refineProposal){
    await bridge.applyLink(id,refineProposal);refineProposal=null;
    if(!DEMO)snapshot=await bridge.snapshot();$('#modal').hidden=true;render();toast('Link poprawiony ✓');
  }
  if(act==='refine-undo'){
    await bridge.undoLink(id);if(!DEMO)snapshot=await bridge.snapshot();$('#modal').hidden=true;render();toast('Przywrócono poprzedni link');
  }
  if(act==='agent-focus'){await bridge.focusAgent(id);toast('Przechodzę do Claude ↗');}
  if(act==='hint-snooze'){snoozeHint(id);render();return;}
  if(act==='bill-edit')showModal('bills',id);
  if(act==='mail-check'){toast('Sprawdzam pocztę…');await bridge.mailCheck();if(!DEMO)snapshot=await bridge.snapshot();render();toast('Poczta sprawdzona ✓');}
  if(act==='mail-remove'){
    if(!await compactConfirm('Odłączyć '+id+'? Rachet usunie zapisane hasło.'))return;
    await bridge.mailRemove(id);if(!DEMO)snapshot=await bridge.snapshot();render();toast('Odłączone');
  }
  if(act==='bill-paid'){await bridge.billPaid(id,el.dataset.cycle);if(!DEMO)snapshot=await bridge.snapshot();render();toast('Zapłacone ✓');}
  if(act==='bill-unpaid'){await bridge.billUnpaid(id,el.dataset.cycle);if(!DEMO)snapshot=await bridge.snapshot();render();toast('Cofnięto oznaczenie płatności');}
  if(act==='bill-resolved'){await bridge.billResolved(id);if(!DEMO)snapshot=await bridge.snapshot();render();toast('Załatwione ✓');}
  if(act==='agent-finish'){await bridge.finishAgent(id);if(!DEMO)snapshot=await bridge.snapshot();render();toast('Zakończone. Wróci, gdy znów zaczniesz ✓');}
  if(act==='guard-toggle'){
    if(el.dataset.on){await bridge.guardStop(id);if(!DEMO)snapshot=await bridge.snapshot();render();toast('Strażnik wyłączony');return;}
    // A project can have several proofs: they are offered one by one, the first "yes" wins.
    let option=null;
    for(const g of snapshot.guardOptions?.[id]||[]){
      if(await compactConfirm('Włączyć strażnika „'+g.label+'” dla sesji, w której teraz pracujesz? Gdy agent powie „gotowe”, Rachet to sprawdzi. Jeśli warunek nie jest spełniony, odeśle agenta do pracy (najwyżej '+g.maxRounds+' razy), potem da Ci znać. '+(g.note||'')))
      {option=g;break;}
    }
    if(!option)return;
    await bridge.guardStart(id,option.id);if(!DEMO)snapshot=await bridge.snapshot();render();toast('Strażnik pilnuje tej sesji 🛡');
  }
  if(act==='diagnose'){await bridge.diagnose();$('#appMenu').hidden=true;toast('Zlecono lokalną diagnostykę. Raport otworzy się na komputerze.');}
  if(act==='update-check'){
    tab='settings';render();toast('Sprawdzam kanał aktualizacji…');
    updateInfo=await bridge.checkUpdate();
    render();toast(updateInfo.available?'Dostępna aktualizacja '+updateInfo.version:'Masz aktualną wersję ✓');
  }
  if(act==='update-install'){
    if(!await compactConfirm('Zainstalować Rachet '+updateInfo.version+'? Aplikacja uruchomi się ponownie, a Twoje zadania pozostaną zapisane.'))return;
    toast('Pobieram i weryfikuję aktualizację…');
    await bridge.installUpdate();
    toast('Rachet uruchomi się ponownie.');
  }
  if(act==='reset-orb'){await bridge.resetOrb();toast('Kuleczka wróciła na ekran główny');}
  if(act==='reset-panel-size'){await bridge.saveSettings({panelSize:null});toast('Następnym razem panel otworzy się w rozmiarze 360 × 520');}
  if(act==='notification-test'){
    const result=await bridge.testNotification();
    if(!result?.queued){toast(DEMO?'Test działa tylko w aplikacji Windows':'Włącz powiadomienia i zapisz ustawienia');return;}
    toast('Test w kolejce. Sprawdź dymek przy kuleczce…');
    setTimeout(()=>safe(async()=>{
      const status=await bridge.notificationStatus(result.id);
      toast(status.delivery?.bubbleShown?'Kuleczka potwierdziła wyświetlenie dymku ✓':'Brak potwierdzenia dymku — uruchom diagnostykę');
    }),3200);
  }
  if(act==='show-settings'){tab='settings';render();$('#appMenu').hidden=true;$('#appMenuToggle').setAttribute('aria-expanded','false');}
  if(act==='hide-panel'){$('#appMenu').hidden=true;await bridge.hidePanel();}
  if(act==='quit'){
    if(!await compactConfirm('Zakończyć Rachet? Kuleczka i przypomnienia przestaną działać do ponownego uruchomienia.'))return;
    await bridge.quit();
    $('#appMenu').hidden=true;
    if(!DEMO){
      $('#view').innerHTML='<div class="empty"><div class="empty-emoji">✓</div><strong>Rachet zakończył pracę</strong><p>Zadania i skróty są bezpiecznie zapisane. Możesz zamknąć to okno.</p></div>';
      setTimeout(()=>{try{window.close();}catch{}},350);
    }
  }
}
document.addEventListener('change',e=>{if(e.target.name==='repeat')toggleRepeatFields();});
document.addEventListener('click',e=>{
  if(e.target.closest('#appMenuToggle')){
    const menu=$('#appMenu');menu.hidden=!menu.hidden;
    $('#appMenuToggle').setAttribute('aria-expanded',String(!menu.hidden));return;
  }
  if(!e.target.closest('.panel-menu-wrap')){
    $('#appMenu').hidden=true;
    $('#appMenuToggle').setAttribute('aria-expanded','false');
  }
  const tabButton=e.target.closest('[data-tab].tab');
  if(tabButton){tab=tabButton.dataset.tab;render();return;}
  const a=e.target.closest('[data-action]');if(a)safe(()=>handleAction(a));
});
document.addEventListener('submit',e=>{
  if(e.target.id==='itemForm'){e.preventDefault();safe(()=>e.target.dataset.mode==='refine'?submitRefine(e.target):saveForm(e.target));}
  if(e.target.id==='settingsForm'){
    e.preventDefault();safe(async()=>{
      const data=new FormData(e.target),s={repo:String(data.get('repo')||'').trim(),notifications:data.get('notifications')==='on',alwaysOnTop:data.get('alwaysOnTop')==='on',autoStart:data.get('autoStart')==='on',avatarSize:Number(data.get('avatarSize')||84)};
      if(!/^[\w.-]+\/[\w.-]+$/.test(s.repo))throw Error('Podaj repozytorium jako właściciel/nazwa');
      await bridge.saveSettings(s);if(!DEMO)snapshot=await bridge.snapshot();render();toast('Ustawienia zapisane');
    });
  }
});
$('#closePanel').addEventListener('click',()=>safe(()=>bridge.hidePanel()));
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('#modal').hidden=true;});
bridge.onSnapshot(next=>{snapshot=next;render();});
safe(async()=>{snapshot=await bridge.snapshot();if(DEMO)persistDemo();render();if(!DEMO){try{updateInfo=await bridge.checkUpdate();if(updateInfo.available){document.body.classList.add('update-available');toast('Nowy Rachet '+updateInfo.version+' — otwórz Ustawienia');}}catch(e){console.info('Rachet update check:',e.message);}}});
setInterval(()=>{if(tab==='today'||tab==='numbers')render();},30000);
