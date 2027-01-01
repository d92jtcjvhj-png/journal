/* Journal — fase 1: quaderno mensile funzionale.
   Dati solo sul telefono (IndexedDB), cifrati con AES-GCM. Chiave = PBKDF2(PIN). */
'use strict';
{
// ---------- costanti ----------
const MESI = ['January','February','March','April','May','June','July','August','September','October','November','December'];
// Colonne della griglia, nell'ordine deciso: corpo | mente | vizi | svago | mood
const COLS = [
  {k:'workout', l:'Workout'}, {k:'doccia', l:'Cold shower'},
  {k:'reading', l:'Reading', sep:1}, {k:'screen3', l:'Social <1.5h', auto:1},
  {k:'w420', l:'420', sep:1}, {k:'alcol', l:'NO Alcohol'}, {k:'procrast', l:'NO Procrastination'}, {k:'azzardo', l:'NO Gambling'},
  {k:'sex', l:'Sex', sep:1}, {k:'snow', l:'Snowboard'},
  {k:'mood', l:'Mood', sep:1}
];
// Dal v55 queste colonne sono "NO …": verde = non l'ho fatto. I mesi segnati prima (verde = l'ho fatto) si invertono una volta sola (mo.noV = 1).
const NO_COLS = ['alcol','procrast','azzardo'];
const PESO_DAYS = [1,8,15,22,29];
const SOCIAL_MAX = 90; // minuti sui social: sotto = verde (dato salvato in dd.screen)
const CAT_INIZIALI = ['Tobacco','Hash','Bar','Restaurant'];
// Vecchi nomi italiani delle categorie → nomi in inglese (decisi da Nicolò). Convertiti all'apertura.
const CAT_EN = {__proto__:null, 'Tabacchi':'Tobacco', 'Fumo (canne)':'Hash', 'Ristorante':'Restaurant'};
const PBKDF2_ITER = 310000;
const LOCK_AFTER_MS = 60000; // blocco col PIN se l'app resta in background più di 1 minuto

// ---------- utilità ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2,'0');
const mkey = (y,m) => `${y}-${pad(m+1)}`;
const daysIn = (y,m) => new Date(y, m+1, 0).getDate();
const b64 = buf => { let s=''; const b=new Uint8Array(buf); for (let i=0;i<b.length;i+=0x8000) s+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const fmtHM = min => min==null ? '' : `${Math.floor(min/60)}h${min%60 ? pad(min%60) : ''}`;
const fmtEur = c => (c/100).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
const avg = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;

// ---------- IndexedDB ----------
let dbp;
function db(){
  return dbp ??= new Promise((res,rej)=>{
    const r = indexedDB.open('journal',1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
// Nota: niente Promise dentro le transazioni (Safari le chiude in un ordine diverso da Chrome).
// I risultati si leggono negli onsuccess e la Promise si risolve a transazione completata.
async function tx(mode, fn){
  working++;
  try{
    const d = await db();
    return await new Promise((res,rej)=>{
      const t = d.transaction('kv',mode); const out = {};
      fn(t.objectStore('kv'), out);
      t.oncomplete = () => res(out.v); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('abort'));
    });
  } finally { working--; }
}
let working = 0; // cifrature e transazioni in corso (vedi quiet)
const kvGet = k => tx('readonly', (s,o) => { s.get(k).onsuccess = e => { o.v = e.target.result; }; });
const kvSet = (k,v) => tx('readwrite', s => { s.put(v,k); });
const kvDel = k => tx('readwrite', s => { s.delete(k); });
const kvClear = () => tx('readwrite', s => { s.clear(); });
const kvAll = () => tx('readonly', (s,o) => {
  let keys, vals;
  const done = () => { if (keys && vals) o.v = keys.map((k,i)=>[k,vals[i]]); };
  s.getAllKeys().onsuccess = e => { keys = e.target.result; done(); };
  s.getAll().onsuccess = e => { vals = e.target.result; done(); };
});

// ---------- cifratura ----------
let KEY = null;
async function deriveKey(pin, salt){
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2', salt, iterations:PBKDF2_ITER, hash:'SHA-256'}, base, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}
async function enc(obj, key=KEY){
  working++;
  try{
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, new TextEncoder().encode(JSON.stringify(obj)));
    return {iv:b64(iv), ct:b64(ct)};
  } finally { working--; }
}
async function dec(rec, key=KEY){
  const pt = await crypto.subtle.decrypt({name:'AES-GCM', iv:unb64(rec.iv)}, key, unb64(rec.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

// ---------- stato ----------
const S = { months:{}, settings:{cats:[...CAT_INIZIALI]}, y:0, m:0, tool:null, meta:null, photoCache:{},
  view:'month', hoek:{cards:[]}, sogni:{items:{}}, years:{} };
function month(k = mkey(S.y,S.m)){
  return S.months[k] ??= {days:{}, noV:1, obiettivi:[], flip:0, songMese:null, pensiero:'', fotoMese:null, photos:{}};
}
function day(d, k){ const mo = month(k); return mo.days[d] ??= {yn:{}}; }
// Ogni modifica si salva subito, appena finisce il tocco che l'ha fatta (più modifiche nello stesso tocco = un salvataggio solo).
// La cifratura può finire in ordine diverso: ogni salvataggio ha un numero e uno vecchio non scrive mai sopra uno più nuovo.
const pendingSaves = {}, saveNo = {}, saveDone = {};
function later(id, obj, key){
  if (!pendingSaves[id]) queueMicrotask(() => startSave(id));
  pendingSaves[id] = [obj, key];
}
async function startSave(id){
  const p = pendingSaves[id]; if (!p) return;
  delete pendingSaves[id];
  const n = saveNo[id] = (saveNo[id]||0) + 1, rec = await enc(...p);
  if (n < saveDone[id]) return;
  saveDone[id] = n; await kvSet(id, rec);
}
function flushSaves(){ for (const id of Object.keys(pendingSaves)) startSave(id); }
// Si risolve quando non c'è più niente da salvare: serve prima di cambiare pagina (vedi EXP.exit)
async function quiet(){
  flushSaves(); await expKey;
  do await new Promise(r => setTimeout(r)); while (working);
  await EXP.idle();
}
function save(k = mkey(S.y,S.m)){ later('m:'+k, S.months[k], KEY); }
async function saveSettings(){ await kvSet('settings', await enc(S.settings)); }
// Hoekédex (record 'h') e sogni (record 's'): un record cifrato ciascuno, foto a parte.
function saveHoek(){ later('h', S.hoek, KEY); }
function saveSogni(){ later('s', S.sogni, KEY); }

// ---------- PIN ----------
let pinBuf = '', pinMode = 'unlock', pinFirst = '';
function renderKeypad(){
  const keys = ['1','2','3','4','5','6','7','8','9','canc','0','ok'];
  $('#keypad').innerHTML = keys.map(k => k==='canc' ? '<button class="wide" data-k="del">Delete</button>'
    : k==='ok' ? '<button class="wide" data-k="ok">OK</button>' : `<button data-k="${k}">${k}</button>`).join('');
}
function renderDots(){ $('#dots').innerHTML = Array.from({length:Math.max(4,pinBuf.length)},(_,i)=>`<i class="${i<pinBuf.length?'f':''}"></i>`).join(''); }
function lockMsg(t){ $('#lockMsg').textContent = t; }
function shake(){ const b=$('.lock-box'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }

async function showLock(){
  if (KEY) flushSaves(); // prima di chiudere salva quello che è in attesa
  KEY = null; document.body.classList.remove(...THEMES.map(x => x[0]).filter(Boolean)); S.months = {}; S.photoCache = {}; S.hoek = {cards:[]}; S.sogni = {items:{}}; S.years = {}; S.view = 'month';
  $('#app').hidden = true; $('#lock').hidden = false; onSheetClose = null; closeSheet();
  S.meta = await kvGet('meta');
  pinBuf=''; pinFirst='';
  if (!S.meta){ pinMode='setup1'; lockMsg('Create a PIN (4–8 digits)'); $('#restoreBtn').hidden=false; }
  else { pinMode='unlock'; lockMsg('Enter your PIN'); $('#restoreBtn').hidden=true; }
  renderDots();
}
let busy = false;
async function pinOk(){
  if (busy) return;
  busy = true;
  try { await pinOk2(); }
  catch(err){ pinBuf=''; renderDots(); lockMsg('Error: ' + (err?.message || err) + '. Try again'); shake(); }
  finally { busy = false; }
}
async function pinOk2(){
  if (pinBuf.length < 4){ lockMsg('The PIN must have at least 4 digits'); shake(); return; }
  if (pinMode==='setup1'){ pinFirst=pinBuf; pinBuf=''; pinMode='setup2'; lockMsg('Repeat the PIN'); renderDots(); return; }
  if (pinMode==='setup2'){
    if (pinBuf!==pinFirst){ pinMode='setup1'; pinBuf=''; pinFirst=''; lockMsg("The PINs don't match. Try again"); shake(); renderDots(); return; }
    lockMsg('Creating your safe…');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    KEY = await deriveKey(pinBuf, salt);
    S.meta = {salt:b64(salt), check: await enc('ok'), created:Date.now(), lastBackup:null};
    await kvSet('meta', S.meta); await saveSettings();
    return openApp();
  }
  lockMsg('Opening…');
  try{
    const key = await deriveKey(pinBuf, unb64(S.meta.salt));
    if (await dec(S.meta.check, key) !== 'ok') throw 0;
    KEY = key;
  }catch{ pinBuf=''; renderDots(); lockMsg('Wrong PIN'); shake(); return; }
  await openApp();
}
$('#keypad').addEventListener('click', e => {
  const k = e.target.closest('button')?.dataset.k; if (!k || busy) return;
  if (k==='del') pinBuf = pinBuf.slice(0,-1);
  else if (k==='ok') return pinOk();
  else if (pinBuf.length < 8) pinBuf += k;
  renderDots();
});

async function openApp(){
  for (const [k,v] of await kvAll()){
    if (k.startsWith('m:')) { try{ S.months[k.slice(2)] = await dec(v); }catch{} }
    if (k.startsWith('y:')) { try{ S.years[k.slice(2)] = await dec(v); }catch{} }
    if (k==='settings') { try{ S.settings = await dec(v); }catch{} }
    if (k==='h') { try{ S.hoek = await dec(v); for (const c of S.hoek.cards||[]) if (c.look!=null && c.face==null){ c.face = c.look; delete c.look; } }catch{} }
    if (k==='s') { try{ S.sogni = await dec(v); }catch{} }
  }
  translateCats();
  flipNoCols();
  await loadSpese();
  applyTheme();
  const now = new Date(); S.y = now.getFullYear(); S.m = now.getMonth();
  $('#lock').hidden = true; $('#app').hidden = false; pinBuf=''; nbReset(); setView('desk', false);
  if (navigator.storage?.persist) navigator.storage.persist().catch(()=>{});
  renderAll();
  deskIntro();
}

// Le spese si scrivono nell'app Expenses (expenses.html) e stanno in exp.js. Qui si copiano nei giorni (dd.spese)
// a ogni apertura, così tutte le pagine del quaderno le leggono come prima. La copia nei mesi è solo da guardare.
let expKey = Promise.resolve();
async function loadSpese(){
  let rec;
  try{ rec = await EXP.sync({dec, months:S.months, cats:S.settings.cats}); }
  catch(err){ setTimeout(() => toast('Expenses not updated: ' + (err?.message || err)), 500); return; }
  for (const mo of Object.values(S.months)) for (const dd of Object.values(mo.days)) delete dd.spese;
  for (const x of rec.items){ const dd = day(+x.d.slice(8), x.d.slice(0,7)); (dd.spese ||= []).push({c:x.c, cat:x.cat}); }
  const key = KEY;
  expKey = EXP.ensureKey(o => enc(o, key), r => dec(r, key)).catch(() => {}); // serve ai backup
  // Expenses usata prima del primo PIN: il backup della settimana non poteva partire, si riprova adesso
  expKey.then(() => { if (KEY===key && weeklyDue() && tokenOk()) driveBackup(false, true); });
}

function flipNoCols(){
  for (const [k,mo] of Object.entries(S.months)){
    if (mo.noV) continue;
    for (const dd of Object.values(mo.days||{})) for (const c of NO_COLS) if (dd.yn && typeof dd.yn[c]==='boolean') dd.yn[c] = !dd.yn[c];
    mo.noV = 1; save(k);
  }
}
function translateCats(){
  const tr = c => CAT_EN[c] ?? c;
  const cats = [...new Set(S.settings.cats.map(tr))];
  if (cats.join('|') !== S.settings.cats.join('|')){ S.settings.cats = cats; saveSettings(); }
  for (const [k,mo] of Object.entries(S.months)){
    let ch = false;
    for (const dd of Object.values(mo.days)) for (const e of dd.spese||[]) if (CAT_EN[e.cat]){ e.cat = CAT_EN[e.cat]; ch = true; }
    if (ch) save(k);
  }
}

window.addEventListener('pagehide', flushSaves);
// ---------- stile dei quaderni (fase 4: si prova dalle impostazioni) ----------
const THEMES = [['', 'Classic'], ['th-1', '1 · Minimal ink'], ['th-2', '2 · Elegant lettering'], ['th-3', '3 · Pastel'], ['th-4', '4 · Vintage fountain pen'], ['th-5', '5 · Marker pop']];
function applyTheme(){
  const t = S.settings.theme || '';
  document.body.classList.remove(...THEMES.map(x => x[0]).filter(Boolean));
  if (t) document.body.classList.add(t);
}
function themeSheet(){
  openSheet(`<h3>Style</h3><div class="menu-list">${THEMES.map(([k,l]) => `<button data-th="${k}" class="${(S.settings.theme||'')===k ? 'sel' : ''}">${(S.settings.theme||'')===k ? '✓ ' : ''}${l}</button>`).join('')}</div>
    <p class="small">Applies to every notebook. You can change it whenever you want.</p><div class="btns"><button id="cx">Close</button></div>`);
  $('#cx').onclick = closeSheet;
  $('#sheet').querySelectorAll('[data-th]').forEach(b => b.onclick = async () => {
    S.settings.theme = b.dataset.th; applyTheme(); renderAll(); await saveSettings(); themeSheet();
  });
}

// blocco automatico
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden){ hiddenAt = Date.now(); flushSaves(); }
  else if (KEY && hiddenAt && Date.now()-hiddenAt > LOCK_AFTER_MS && !pickingFile) showLock();
});

window.addEventListener('pageshow', e => { if (e.persisted) showLock(); });

// ---------- penne ----------
function setTool(t){
  S.tool = S.tool===t ? null : t;
  document.querySelectorAll('.tool, .ds-pen').forEach(b => b.classList.toggle('on', b.dataset.tool===S.tool));
  if (S.view==='hoek') renderHoek(); // la casella "+ foto" compare solo con la penna nera
}
$('#desk').addEventListener('click', e => { const b = e.target.closest('.tool'); if (b) setTool(b.dataset.tool); });
// Penne vere sulla scrivania: asse di ogni penna nella foto (x0,y0 → x1,y1, raggio). Si possono prendere a qualunque
// ingrandimento, basta toccarle dove si vedono (non dove le copre il quaderno o le sue pagine).
const PENS = {black:[564,512,457,992,18], green:[649,520,555,1000,32], red:[730,525,638,1010,32], eraser:[815,725,812,905,66]};
function penAt(cx, cy){
  const r = $('#dsWorld').getBoundingClientRect(); if (!r.width) return null;
  const k = 1520/r.width, x = (cx-r.left)*k, y = (cy-r.top)*k, tol = 14*k;
  let best = null, bd = 0;
  for (const [t,[x0,y0,x1,y1,rad]] of Object.entries(PENS)){
    const dx = x1-x0, dy = y1-y0, u = Math.max(0, Math.min(1, ((x-x0)*dx+(y-y0)*dy)/(dx*dx+dy*dy)));
    const d = Math.hypot(x-x0-u*dx, y-y0-u*dy) - rad;
    if (d < tol && (!best || d < bd)){ best = t; bd = d; }
  }
  return best;
}
document.addEventListener('click', e => {
  if ($('#deskScene').hidden || !e.target.closest('#book, #deskScene') || e.target.closest('#spreads .spread, button:not(.ds-hot)')) return;
  if (nbOn() && ['#nbPL','#nbPR','#nbCover'].some(s => { const b = $(s).getBoundingClientRect(); return e.clientX>=b.left && e.clientX<=b.right && e.clientY>=b.top && e.clientY<=b.bottom; })) return;
  const t = penAt(e.clientX, e.clientY); if (!t) return;
  e.stopPropagation(); e.preventDefault(); setTool(t);
}, true);
function needTool(msg){ toast(msg); }

// ---------- toast con annulla ----------
let toastT;
function toast(msg, undo, stay){ // stay = resta finché non arriva un altro messaggio
  const t = $('#toast'); clearTimeout(toastT);
  t.innerHTML = esc(msg) + (undo ? ' <button>Undo</button>' : '');
  t.hidden = false;
  if (undo) t.querySelector('button').onclick = () => { PW.skip = Date.now(); undo(); t.hidden = true; }; // annulla: niente penna che scrive
  if (!stay) toastT = setTimeout(()=> t.hidden = true, undo ? 4500 : 2200);
}
function snapshot(k = mkey(S.y,S.m)){ const copy = JSON.parse(JSON.stringify(month(k))); return () => { S.months[k] = copy; save(k); renderAll(); }; }

// ---------- finestra ----------
let onSheetClose = null; // azione da fare quando la finestra si chiude (es. tornare al mensile)
function openSheet(html){ $('#sheet').innerHTML = html; $('#sheetWrap').hidden = false; }
function closeSheet(){ $('#sheetWrap').hidden = true; $('#sheet').innerHTML=''; fixViewport(); const f = onSheetClose; onSheetClose = null; f?.(); }
// iPhone: dopo la tastiera la pagina resta spostata e i tocchi finiscono nel punto sbagliato.
// Riporta sempre la vista in posizione 0.
function fixViewport(){ setTimeout(()=>{ if (!document.activeElement || !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) window.scrollTo(0,0); }, 60); }
document.addEventListener('focusout', fixViewport);
window.visualViewport?.addEventListener('resize', fixViewport);
window.addEventListener('scroll', () => { if (window.scrollY || window.scrollX) fixViewport(); }, {passive:true});
$('#sheetWrap').addEventListener('click', e => { if (e.target.id==='sheetWrap') closeSheet(); });
const opts = (arr, sel) => arr.map(([v,l]) => `<option value="${v}" ${String(v)===String(sel)?'selected':''}>${l}</option>`).join('');
const range = (a,b,step=1) => { const r=[]; for(let i=a;i<=b+1e-9;i+=step) r.push(Math.round(i*100)/100); return r; };
function wheelSheet(title, selects, onOk){
  openSheet(`<h3>${esc(title)}</h3><div class="row">${selects.map((s,i)=>`<select id="w${i}" aria-label="${esc(s.label)}">${opts(s.values,s.sel)}</select>`).join('')}</div>
    <div class="btns"><button id="cx">Cancel</button><button class="ok" id="okw">Confirm</button></div>`);
  $('#cx').onclick = closeSheet;
  $('#okw').onclick = () => { const v = selects.map((_,i)=>$('#w'+i).value); closeSheet(); onOk(v); };
}

// ---------- render ----------
function renderAll(){
  nbHold();
  $('#monthTitle').textContent = S.view==='hoek' ? 'Hoekédex' : S.view==='sogni' ? 'Dreams' : S.view==='year' ? `Year ${S.y}` : `${MESI[S.m]} ${S.y}`;
  if (S.view==='hoek') renderHoek();
  else if (S.view==='sogni') renderSogni();
  else if (S.view==='year') renderYear();
  else { renderP0(); renderP1(); renderP2(); renderP3(); fitP1(); refitSoon(); }
  layoutZoom();
  if (NB.open && !NB.turning) nbSync();
}
// Quaderno 3D aperto: quando la pagina vera cambia, Safari la ridisegna in prospettiva a pezzi e per un attimo
// si vedeva mezza bianca. Per quel momento la pagina vera diventa invisibile e si vede la copia sotto (quella di prima);
// poi la pagina vera ricompare già ridisegnata e la copia si aggiorna (nbSync).
let nbHoldT = 0;
function nbHold(){
  if (!nbOn() || document.body.classList.contains('nbAnim') || NB.turning) return;
  document.body.classList.add('nbHold'); clearTimeout(nbHoldT);
  nbHoldT = setTimeout(nbRelease, 750);
}
function nbRelease(){
  if (PW.on) return;   // mentre la penna scrive si vede la copia: la pagina vera ricompare alla fine
  if (!document.body.classList.contains('nbHold')) return;
  document.body.classList.remove('nbHold'); spreads.animate([{opacity:.01},{opacity:1}], {duration:180, easing:'ease-out'});
}
function setView(v, render=true){
  S.view = v;
  const on3d = NB.open && v===NB.kind; // quaderno aperto sulla scrivania: la scena resta dietro
  $('#deskScene').hidden = v!=='desk' && !on3d;
  document.body.classList.toggle('desk3d', on3d);
  if (on3d) document.body.style.setProperty('--nbSW', NB.cfg.sw+'px');
  if (v==='desk'){ deskLabels(); deskFit(); return; }
  const book = true; // tutti i quaderni: doppia pagina con lo zoom
  $('#book').hidden = false;
  $('#sp0').hidden = v!=='month' || Z.spread!==0; $('#sp1').hidden = v!=='month' || Z.spread!==1; $('#sp2').hidden = v!=='year'; $('#sp3').hidden = v!=='hoek'; $('#sp4').hidden = v!=='sogni';
  $('#tabs').hidden = v!=='month';
  $('#prevM').hidden = $('#nextM').hidden = !book;
  if (v!=='hoek' && v!=='sogni') $('#prevM').disabled = $('#nextM').disabled = false;
  $('#backBtn').hidden = false; // da ogni quaderno si torna alla scrivania
  if (render) renderAll();
  if (book){ $('#book').scrollTo(0,0); requestAnimationFrame(()=>layoutZoom(true)); }
}
function isToday(d){ const n=new Date(); return n.getFullYear()===S.y && n.getMonth()===S.m && n.getDate()===d; }

function cellClass(c, dd){
  if (c.k==='mood') return dd?.mood ? 'm'+dd.mood : '';
  if (c.k==='screen3') return dd?.screen==null ? '' : (dd.screen < SOCIAL_MAX ? 'y' : 'n');
  const v = dd?.yn?.[c.k]; return v===true ? 'y' : v===false ? 'n' : '';
}
const pageTitle = (big, t) => `<div class="ptitle ${big ? 'lg' : ''}">${t ?? MESI[S.m]+' '+S.y}</div>`; // maiuscolo via CSS (uno stile può scriverlo in corsivo normale)
function renderP0(){
  const N = daysIn(S.y,S.m), mo = month();
  const cols = `24px repeat(${COLS.length}, var(--cell))`;
  let h = pageTitle(true) + `<div style="display:flex;align-items:flex-start"><div class="grid1" style="grid-template-columns:${cols}">`;
  h += `<div class="hd"></div>` + COLS.map(c=>`<div class="hd ${c.sep?'sep':''}"><span>${esc(c.l)}</span></div>`).join('');
  for (let d=1; d<=N; d++){
    const dd = mo.days[d];
    h += `<div class="day ${isToday(d)?'today':''}">${d}</div>`;
    h += COLS.map(c => {
      const txt = c.k==='w420' && dd?.yn?.w420 && dd.canne ? dd.canne : '';
      return `<button class="c ${c.sep?'sep':''} ${c.auto?'auto':''} ${cellClass(c,dd)}" data-d="${d}" data-c="${c.k}" aria-label="${esc(c.l)} day ${d}">${txt}</button>`;
    }).join('');
  }
  h += `</div><div class="graphs" style="flex:1">`;
  for (const g of GRAPHS){
    h += `<div><div class="hd"><span>${g.label}</span></div>
      <div class="gcol" data-g="${g.k}" style="height:calc(var(--row)*${N})">${graphSvg(g, mo, N)}
      ${Array.from({length:N},(_,i)=>`<div class="rowtap ${g.k==='peso' && !PESO_DAYS.includes(i+1)?'off':''}" style="top:calc(var(--row)*${i})" data-d="${i+1}"></div>`).join('')}
      </div><div class="gscale"><span>${g.min}</span><span>${g.max}</span></div></div>`;
  }
  h += `</div></div>`;
  $('#p0').innerHTML = h;
}
const GRAPHS = [
  {k:'sonno', label:'Sleep (h)', min:3, max:12, val:dd=>dd?.sonno!=null ? dd.sonno/60 : null, line:7.5},
  {k:'peso', label:'Weight (kg)', min:0, max:0, val:dd=>dd?.peso ?? null, line:68},
  {k:'screen', label:'Social (h)', min:0, max:5, val:dd=>dd?.screen!=null ? dd.screen/60 : null, line:1.5},
];
function graphSvg(g, mo, N){
  const pts = [];
  for (let d=1; d<=N; d++){ const v = g.val(mo.days[d]); if (v!=null) pts.push([d,v]); }
  if (g.k==='peso'){ // scala simmetrica attorno a 68 kg, così la linea centrale resta al centro
    const span = Math.max(4, ...pts.map(p=>Math.ceil(Math.abs(p[1]-g.line)+1)));
    g.min = g.line - span; g.max = g.line + span;
  }
  const H = N*24, x = v => Math.max(2, Math.min(98, (v-g.min)/(g.max-g.min)*96+2)), y = d => (d-0.5)*24;
  let s = `<svg viewBox="0 0 100 ${H}" preserveAspectRatio="none">`;
  if (g.line) s += `<line x1="${x(g.line)}" x2="${x(g.line)}" y1="0" y2="${H}" class="gref" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`;
  if (pts.length>1) s += `<polyline points="${pts.map(([d,v])=>`${x(v)},${y(d)}`).join(' ')}" fill="none" class="gl" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  s += `</svg>`;
  // punti come HTML per restare rotondi anche con la scala deformata
  s += pts.map(([d,v])=>`<i class="gdot" style="position:absolute;left:calc(${x(v)}% - 3px);top:${y(d)-3}px;width:6px;height:6px;border-radius:50%;pointer-events:none"></i>`).join('');
  return s;
}

function renderP1(){
  const N = daysIn(S.y,S.m), mo = month();
  // in alto: Monthly Objectives · Monthly Expenses · Thought of the month, uno accanto all'altro;
  // sotto la tabella dei giorni a tutta larghezza (righe allineate con la griglia della pagina 1)
  let h = `<div class="p1top">${pageTitle(false)}<div class="p1boxes"><div class="box"><h4>Monthly Objectives</h4><div class="bx">`;
  h += mo.obiettivi.map((o,i)=>`<div class="ob ${obClass(o)}"><button class="ck" data-ob="${i}">${obMark(o)}</button><button class="tx" data-obt="${i}" style="text-align:left">${esc(o.t)}</button></div>`).join('');
  h += `</div></div><div class="box"><h4>Monthly Expenses</h4><div class="bx">${speseRecap(mo)}</div></div>
    <div class="box"><h4>Thought of the month</h4><button class="ypens bx" id="pensiero"><span>${esc(mo.pensiero||'')}</span></button></div></div></div>`;
  h += `<div class="tbl2"><div class="h"></div><div class="h">Moments to remember</div><div class="h">Song of the day</div><div class="h" style="justify-content:flex-end">€</div>`;
  for (let d=1; d<=N; d++){
    const dd = mo.days[d] || {};
    const tot = (dd.spese||[]).reduce((a,e)=>a+e.c,0);
    h += `<div class="day ${isToday(d)?'today':''}">${d}</div>
      <button class="t fit" data-f="momento" data-d="${d}"><span class="ft">${esc(dd.momento||'')}</span></button>
      <button class="t fit" data-f="song" data-d="${d}" data-st="${esc(dd.song?.t||'')}" data-sa="${esc(dd.song?.a||'')}"><span class="ft">${dd.song ? esc(dd.song.t)+(dd.song.a?' – '+esc(dd.song.a):'') : ''}</span></button>
      <button class="t e" data-f="spese" data-d="${d}">${tot ? esc((tot/100).toFixed(2).replace('.',',')) : ''}</button>`;
  }
  h += `</div>`;
  $('#p1').innerHTML = h;
}
function speseRecap(mo){
  const by = Object.create(null); let tot = 0;
  for (const dd of Object.values(mo.days)) for (const e of dd.spese||[]){ by[e.cat]=(by[e.cat]||0)+e.c; tot+=e.c; }
  const rows = Object.entries(by).sort((a,b)=>b[1]-a[1]);
  if (!rows.length) return `<p class="dim">No expenses</p>`;
  // solo le 5 categorie più alte, sennò non ci sta; il totale conta tutte le spese
  return rows.slice(0,5).map(([c,v])=>`<div class="sp" data-cat="${esc(c)}"><span>${esc(c)}</span><span>${fmtEur(v)}</span></div>`).join('') + `<div class="sp tot"><span>Total</span><span>${fmtEur(tot)}</span></div>`;
}

function monthStats(k){
  const mo = S.months[k]; if (!mo) return null;
  const ds = Object.entries(mo.days).map(([d,v])=>[+d,v]);
  const peso = ds.filter(([,v])=>v.peso!=null).sort((a,b)=>a[0]-b[0]);
  return {
    canne: ds.reduce((a,[,v])=>a+(v.yn?.w420 ? (v.canne||0) : 0),0),
    lettura: ds.reduce((a,[,v])=>a+(v.yn?.reading ? (v.readMin||0) : 0),0),
    flip: mo.flip||0,
    sex: ds.filter(([,v])=>v.yn?.sex===true).length,
    sonno: avg(ds.filter(([,v])=>v.sonno!=null).map(([,v])=>v.sonno)),
    screen: avg(ds.filter(([,v])=>v.screen!=null).map(([,v])=>v.screen)),
    mood: avg(ds.filter(([,v])=>v.mood).map(([,v])=>v.mood)),
    pesoIn: peso.length ? peso[0][1].peso : null, pesoFin: peso.length ? peso[peso.length-1][1].peso : null,
  };
}
function delta(cur, prev, fmt, goodDown, per='month'){
  if (cur==null || prev==null) return '';
  const dv = cur-prev; if (Math.abs(dv) < 1e-9) return `<span class="d eq">= last ${per}</span>`;
  const cls = goodDown==null ? 'eq' : ((dv<0)===goodDown ? 'dn' : 'up');
  return `<span class="d ${cls}">${dv>0?'+':'−'}${fmt(Math.abs(dv))} vs last ${per}</span>`;
}
function renderP2(){
  const k = mkey(S.y,S.m), mo = month(), pd = new Date(S.y, S.m-1, 1), st = monthStats(k) || {}, pv = monthStats(mkey(pd.getFullYear(),pd.getMonth())) || {};
  const n = v => v==null ? '—' : v, f1 = v => (Math.round(v*10)/10).toString().replace('.',',');
  const cards = [
    ['Joints', n(st.canne), delta(st.canne,pv.canne,v=>v,true)],
    ['Reading minutes', n(st.lettura), delta(st.lettura,pv.lettura,v=>v,false)],
    ['Sex', n(st.sex), delta(st.sex,pv.sex,v=>v,null)],
    ['Avg sleep', st.sonno!=null?fmtHM(Math.round(st.sonno)):'—', delta(st.sonno,pv.sonno,v=>fmtHM(Math.round(v)),false)],
    ['Avg social time', st.screen!=null?fmtHM(Math.round(st.screen)):'—', delta(st.screen,pv.screen,v=>fmtHM(Math.round(v)),true)],
    ['Avg mood', st.mood!=null?f1(st.mood):'—', delta(st.mood,pv.mood,f1,false)],
    ['Weight, start of month', st.pesoIn!=null?f1(st.pesoIn)+' kg':'—', ''],
    ['Weight, end of month', st.pesoFin!=null?f1(st.pesoFin)+' kg':'—', delta(st.pesoFin,pv.pesoFin,v=>f1(v)+' kg',null)],
  ];
  // stessi riquadri delle stats dell'annuale; i giorni verdi su quanti giorni ha il mese
  const N = daysIn(S.y,S.m), ds = Object.values(mo.days), pmo = S.months[mkey(pd.getFullYear(),pd.getMonth())];
  const goodDown = {w420:true};
  let h = pageTitle(true) + `<h3>Stats</h3><div class="ycards">`;
  h += cards.slice(0,2).map(([l,v,d])=>`<div class="st"><span>${l}</span><b>${v}</b>${d}</div>`).join('');
  h += `<button class="st" id="flipCard"><span>Flip</span><b>${st.flip||0}</b>${delta(st.flip,pv.flip,v=>v,null)}</button>`;
  h += cards.slice(2).map(([l,v,d])=>`<div class="st"><span>${l}</span><b>${v}</b>${d}</div>`).join('');
  h += `</div><div class="ygreen">`;
  h += YN_COLS.map(c => {
    const v = ds.filter(x => isGreen(c,x)).length, pvv = pmo ? Object.values(pmo.days).filter(x => isGreen(c,x)).length : null;
    return `<div class="yg-d"><span>${esc(c.l)}</span><b>${v}<small>/${N}</small></b><i><u style="width:${v/N*100}%"></u></i>${delta(v, pvv, x=>x+' days', goodDown[c.k] ?? false)}</div>`;
  }).join('');
  h += `</div><div class="songrow"><h3>Song of the month</h3><button class="line" id="songMese">${mo.songMese ? esc(mo.songMese.t)+(mo.songMese.a?' – '+esc(mo.songMese.a):'') : ''}</button></div>`;
  const top = topSongs(ds.map(x => x.song), 3);
  h += `<h3>Wrapped</h3><div class="wrap-wide">${top.length ? `<ol class="wrap">${top.map(s => `<li><span>${esc(s.t)}${s.a ? `<em>${esc(s.a)}</em>` : ''}</span><b>×${s.n}</b></li>`).join('')}</ol>` : `<p class="dim">No songs yet</p>`}</div>`;
  const kp = mkey(S.y,S.m) + '-';
  const news = sortedCards().map((c,i) => [c,i]).filter(([c]) => !c.past && c.entry.startsWith(kp));
  const dreams = Object.keys(S.sogni.items).filter(d => d.startsWith(kp)).sort();
  const boxes = [];
  if (news.length) boxes.push(`<div class="box"><h4>Hoekédex: new entries</h4>${news.map(([c,i]) => `<button class="nx" data-hkgo="${i}"><b>N° ${pad(i+1).padStart(3,'0')}</b> ${esc(c.name)} ${flagImg(c.nat,'flagmini')}<em>${+c.entry.slice(8)} ${MESI3[S.m]}</em></button>`).join('')}</div>`);
  if (dreams.length) boxes.push(`<div class="box"><h4>Dreams</h4>${dreams.map(d => `<button class="nx" data-sgread="${d}"><b>${+d.slice(8)} ${MESI3[S.m]}</b> ${esc(S.sogni.items[d])}</button>`).join('')}</div>`);
  if (boxes.length) h += `<div class="p3extra">${boxes.join('')}</div>`;
  $('#p2').innerHTML = h;
}

async function photo(key){
  if (key in S.photoCache) return S.photoCache[key];
  const rec = await kvGet('p:'+key); let v = null;
  if (rec) try{ v = await dec(rec); }catch{}
  return S.photoCache[key] = v;
}
// Foto come istantanee stampate: cornice bianca (più spessa sotto), colori vintage caldi, nastro adesivo,
// un po' storte; sul bordo bianco si scrive a pennarello (giorno, mese o anno).
const tilt = seed => (((seed*37) % 9) - 4) * 0.7;
function polaroid(src, caption, seed){
  return `<span class="pol" style="--rot:${tilt(seed)}deg"><span class="tape"></span><span class="pimg"><img alt="" data-src="${src}"></span><span class="cap">${caption}</span></span>`;
}
async function renderP3(){
  const N = daysIn(S.y,S.m), k = mkey(S.y,S.m), mo = month();
  let h = pageTitle(false) + `<h3>Pics of the month</h3><div class="photos">`;
  for (let d=1; d<=N; d++) h += mo.photos[d] ? `<button class="ph has" data-ph="${d}">${polaroid(`${k}-${pad(d)}`, `${d} ${MESI3[S.m]}`, d)}</button>` : `<button class="ph" data-ph="${d}"><em>${d}</em></button>`;
  h += `<button class="big ${mo.fotoMese ? 'has' : ''}" id="bigPh">${mo.fotoMese ? polaroid(`${k}-mese`, MESI[S.m], S.m+40) : '<span>pic of the month</span>'}</button></div>`;
  $('#p3').innerHTML = h;
  for (const img of $('#p3').querySelectorAll('img[data-src]')){ const src = await photo(img.dataset.src); if (src) img.src = src; }
}

// ---------- testi della pagina 2 sempre interi ----------
// Song of the day: per intero; se non ci sta l'artista diventa le iniziali (Young Boy Never Broke Again → YBNBA),
// poi la scrittura si rimpicciolisce e al limite va su due righe. Moments to remember: più piccolo e su due righe.
// Si misura solo quando la pagina è visibile (da nascosta non ha dimensioni).
function initials(a){
  return a.split(/[\s\-&]+/).filter(Boolean).map(w => (w.match(/[A-Z]/g)?.length > 1 ? w.match(/[A-Z]/g).join('') : w[0].toUpperCase())).join('');
}
// Misure fatte con le posizioni reali sullo schermo (getBoundingClientRect), divise per lo zoom del quaderno,
// e confrontate con misure fisse (riga = --row, riquadro = il suo bordo): così Safari e Chrome danno lo stesso risultato.
// Il testo sta dentro <span class="ft"> (Safari misura male il testo direttamente nei pulsanti).
const ROW = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--row')) || 24;
const zoomOf = el => { const r = el.getBoundingClientRect().width; return (r && el.offsetWidth) ? r / el.offsetWidth : 1; };
function fitP1(){
  if ($('#sp0').hidden || $('#book').hidden) return;
  fitBoxes();
  // spese del giorno: un importo grande (es. 130,50) si rimpicciolisce finché sta tutto nella colonna, senza puntini
  for (const el of $('#p1').querySelectorAll('.t.e')){
    el.style.fontSize = ''; if (!el.textContent) continue;
    const cs = getComputedStyle(el), room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const rg = document.createRange(); rg.selectNodeContents(el);
    const textW = () => rg.getBoundingClientRect().width * el.offsetWidth / (el.getBoundingClientRect().width || 1);   // misura senza zoom
    for (let z = 17; textW() > room - 1.5 && z >= 9; z--) el.style.fontSize = z+'px';
  }
  const rowH = ROW() - 1; // la riga ha un bordo sotto di 1px
  const fits = el => {
    const z = zoomOf(el), cs = getComputedStyle(el);
    const cell = el.getBoundingClientRect(), t = el.firstElementChild.getBoundingClientRect();
    const w = cell.width / z - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return t.width / z <= w + 0.5 && t.height / z <= rowH + 0.5;
  };
  const sized = (el, two, sizes) => { el.classList.toggle('two', two); for (const z of sizes){ el.style.fontSize = z+'px'; if (fits(el)) return true; } return false; };
  for (const el of $('#p1').querySelectorAll('.t.fit')){
    const sp = el.firstElementChild;
    el.style.fontSize = ''; el.classList.remove('two');
    if (el.dataset.f==='song' && el.dataset.st) sp.textContent = el.dataset.st + (el.dataset.sa ? ' – ' + el.dataset.sa : '');
    if (!sp.textContent || fits(el)) continue;
    if (el.dataset.f==='song'){
      const t = el.dataset.st, a = el.dataset.sa, full = sp.textContent, short = a && initials(a)!==a ? t + ' – ' + initials(a) : null;
      if (sized(el, false, [17,16])) continue;                                   // 1. intera, appena più piccola
      if (short){ sp.textContent = short; if (sized(el, false, [18,17,16,15,14])) continue; } // 2. artista con le iniziali
      sp.textContent = full; if (sized(el, true, [12,11,10,9])) continue;        // 3. intera su due righe
      if (short){ sp.textContent = short; if (sized(el, true, [12,11,10,9,8])) continue; }   // 4. iniziali su due righe
      sp.textContent = full;
    } else {
      if (sized(el, false, [16,15])) continue;
      if (sized(el, true, [12,11,10,9,8,7,6])) continue;
    }
  }
}
// riquadri in alto della pagina 2: se il contenuto non ci sta, la scrittura si rimpicciolisce (mai scorrevole)
function fitBoxes(){
  // il contenuto deve finire prima del bordo inferiore del riquadro (non ci si fida di scrollHeight: Safari a volte allunga il contenitore)
  const fits = el => {
    const box = el.closest('.box'), z = zoomOf(box), bottom = box.getBoundingClientRect().bottom - 4 * z;
    const kids = el.tagName==='BUTTON' ? [el.firstElementChild] : [...el.children];
    return kids.every(k => k.getBoundingClientRect().bottom <= bottom + 0.5);
  };
  for (const el of $('#p1').querySelectorAll('.p1boxes .bx')){
    el.style.removeProperty('--bxf');
    if (fits(el)) continue;
    for (const z of [15,14,13,12,11,10,9,8]){ el.style.setProperty('--bxf', z+'px'); if (fits(el)) break; }
  }
}
// Hoekédex: il racconto sta sulle righe; se è lungo, righe e scrittura si rimpiccioliscono insieme finché ci sta
function fitHk(){
  if ($('#sp3').hidden || $('#book').hidden) return;
  for (const box of $('#sp3').querySelectorAll('.hk-lines')){
    const tx = box.firstElementChild, bl = tx.firstElementChild; box.style.removeProperty('--lh');
    // misure di impaginazione (offset*), non sullo schermo: valgono anche col quaderno 3D in prospettiva
    const fits = () => tx.offsetTop + tx.offsetHeight <= box.clientHeight - 2;
    let l = 30;
    if (tx.textContent) for (l of [30,28,26,24,22,21,20,19,18,17,16,15,14,13,12,11,10]){ box.style.setProperty('--lh', l+'px'); if (fits()) break; }
    // le righe stanno appena sotto la base della scrittura, qualunque sia il font: le sposto dove cade la base vera
    const base = bl.offsetTop;
    box.style.backgroundPositionY = (base + Math.round(l*.22) - (l - 1)) + 'px'; // riga poco sotto la base: le lettere galleggiano sopra
  }
}
// Le misure cambiano quando arriva il font vero: rifai quando i font sono pronti e, per sicurezza
// (Safari non sempre avvisa), anche dopo un attimo da ogni aggiornamento della pagina.
document.fonts?.addEventListener?.('loadingdone', () => { fitP1(); fitHk(); });
document.fonts?.ready.then(() => { fitP1(); fitHk(); });
let refitT = [];
function refitSoon(){
  refitT.forEach(clearTimeout);
  refitT = [400, 1500, 3500].map(ms => setTimeout(() => { fitP1(); fitHk(); }, ms));
  if (document.fonts?.status === 'loading') document.fonts.ready.then(() => { fitP1(); fitHk(); });
}

// ---------- interazioni pagina 1 (griglia) ----------
$('#p0').addEventListener('click', e => {
  const c = e.target.closest('.c'); if (c) return tapCell(+c.dataset.d, c.dataset.c);
  const r = e.target.closest('.rowtap'); if (r) return tapGraph(r.closest('.gcol').dataset.g, +r.dataset.d);
});
function tapCell(d, k){
  const dd = day(d), keyM = mkey(S.y,S.m);
  if (k==='screen3') return toast('It fills in by itself: enter the social media time in the graph');
  if (S.tool==='eraser'){
    const undo = snapshot();
    if (k==='mood') delete dd.mood; else { delete dd.yn[k]; if (k==='w420') delete dd.canne; if (k==='reading') delete dd.readMin; if (k==='sex'){ delete dd.hoek; delete dd.hoekMin; } }
    save(); renderAll(); return toast('Erased', undo);
  }
  if (k==='mood'){
    openSheet(`<h3>Mood, day ${d}</h3><div class="moods">${[1,2,3,4,5].map(i=>`<button data-m="${i}" class="${dd.mood===i?'sel':''}" style="background:var(--m${i})">${i}</button>`).join('')}</div>
      <p class="small">1 = awful day · 5 = top</p><div class="btns"><button id="cx">Cancel</button></div>`);
    $('#cx').onclick = closeSheet;
    $('#sheet').querySelectorAll('[data-m]').forEach(b => b.onclick = () => { dd.mood = +b.dataset.m; closeSheet(); PW.case = {k:'m'+dd.mood, at:Date.now()}; save(); renderAll(); pop(d,'mood'); });
    return;
  }
  if (!S.tool && dd.yn?.[k]===true && k==='w420') return joints(d);
  if (!S.tool && dd.yn?.[k]===true && k==='reading') return readMins(d);
  if (S.tool!=='green' && S.tool!=='red') return needTool('Take the green pen (Yes) or the red pen (No)');
  const yes = S.tool==='green';
  dd.yn[k] = yes;
  if (!yes){ if (k==='w420') delete dd.canne; if (k==='reading') delete dd.readMin; if (k==='sex'){ delete dd.hoek; delete dd.hoekMin; } }
  save(); renderAll(); pop(d,k);
  if (yes && k==='w420') joints(d);
  if (yes && k==='sex') hoekPick(keyM, d);
  if (yes && k==='reading') readMins(d);
}
// Obiettivi (mensili e annuali): penna verde = ✓ completato, penna rossa = ✗ non completato; la stessa penna di nuovo toglie il segno
const obClass = o => o.done ? 'done' : o.fail ? 'fail' : '';
const obMark = o => o.done ? '✓' : o.fail ? '✗' : '';
function markOb(o, saveFn){
  // quaderno aperto sulla scrivania: scegli ✓ o ✗ e la penna giusta esce dall'astuccio a segnarlo
  if (nbOn()){
    openSheet(`<h3>${esc(o.t)}</h3><div class="btns obpick"><button class="ok" id="obY">✓ Done</button><button id="obN">✗ Not done</button></div>
      <div class="btns">${o.done||o.fail ? '<button id="obX">Remove mark</button>' : ''}<button id="cx">Cancel</button></div>`);
    $('#cx').onclick = closeSheet;
    const pick = done => { closeSheet(); if (done){ o.done = true; delete o.fail; } else { o.fail = true; o.done = false; }
      PW.case = {k: done ? 'ok' : 'no', at:Date.now()}; saveFn(); renderAll(); };
    $('#obY').onclick = () => pick(true); $('#obN').onclick = () => pick(false);
    if ($('#obX')) $('#obX').onclick = () => { closeSheet(); o.done = false; delete o.fail; PW.skip = Date.now(); saveFn(); renderAll(); };
    return;
  }
  if (S.tool==='green'){ o.done = !o.done; if (o.done) delete o.fail; }
  else if (S.tool==='red'){ o.fail = !o.fail; if (o.fail) o.done = false; else delete o.fail; }
  else return needTool('Take the green pen (✓ done) or the red pen (✗ not done)');
  saveFn(); renderAll();
}
// totali: finestra con − e + (si apre toccando la voce; nel quaderno non si vedono i pulsanti)
function joints(d){ const k = mkey(S.y,S.m), dd = day(d, k); if (dd.canne==null) dd.canne = 1;
  stepSheet(`Joints, day ${d}`, () => dd.canne, v => { dd.canne = v; save(k); renderAll(); }, 1, 1, v => v); }
function readMins(d){ const k = mkey(S.y,S.m), dd = day(d, k); if (dd.readMin==null) dd.readMin = 30;
  stepSheet(`Reading minutes, day ${d}`, () => dd.readMin, v => { dd.readMin = v; save(k); renderAll(); }, 5, 5, v => v+' min'); }
function pop(d,k){ const el = $(`#p0 .c[data-d="${d}"][data-c="${k}"]`); el?.classList.add('pop'); }

function tapGraph(g, d){
  const dd = day(d);
  if (S.tool==='eraser'){ const undo=snapshot(); delete dd[g]; save(); renderAll(); return toast('Erased', undo); }
  if (g==='peso' && !PESO_DAYS.includes(d)) return toast('Weight is logged on days 1, 8, 15, 22, 29');
  if (g==='sonno'){
    const cur = dd.sonno ?? 450;
    return wheelSheet(`Sleep, day ${d}`, [
      {label:'Ore', values:range(0,16).map(v=>[v,v+' h']), sel:Math.floor(cur/60)},
      {label:'Minuti', values:[0,15,30,45].map(v=>[v,pad(v)+' min']), sel:cur%60 - cur%15}
    ], ([h,m]) => { dd.sonno = +h*60 + +m; save(); renderAll(); });
  }
  if (g==='screen'){
    const cur = dd.screen ?? 60;
    return wheelSheet(`Social media, day ${d}`, [
      {label:'Hours', values:range(0,18).map(v=>[v,v+' h']), sel:Math.floor(cur/60)},
      {label:'Minutes', values:range(0,55,5).map(v=>[v,pad(v)+' min']), sel:cur%60 - cur%5}
    ], ([h,m]) => { dd.screen = +h*60 + +m; save(); renderAll(); });
  }
  if (g==='peso'){
    const last = lastPeso() ?? 75;
    const cur = dd.peso ?? last;
    return wheelSheet(`Weight, day ${d}`, [
      {label:'Kg', values:range(35,180).map(v=>[v,v+' kg']), sel:Math.floor(cur)},
      {label:'Decimi', values:range(0,9).map(v=>[v,','+v]), sel:Math.round((cur%1)*10)%10}
    ], ([kg,dc]) => { dd.peso = +kg + dc/10; save(); renderAll(); });
  }
}
function lastPeso(){
  const ks = Object.keys(S.months).sort().reverse();
  for (const k of ks){ const ds = Object.entries(S.months[k].days).filter(([,v])=>v.peso!=null).sort((a,b)=>b[0]-a[0]); if (ds.length) return ds[0][1].peso; }
  return null;
}

// ---------- interazioni pagina 2 (momenti, song, spese, obiettivi) ----------
function allSongs(){
  const m = new Map();
  for (const mo of Object.values(S.months)){
    for (const dd of Object.values(mo.days)) if (dd.song?.t) m.set(dd.song.t.toLowerCase().trim(), dd.song);
    if (mo.songMese?.t) m.set(mo.songMese.t.toLowerCase().trim(), mo.songMese);
  }
  return [...m.values()];
}
function songSheet(title, cur, onOk){
  const songs = allSongs();
  openSheet(`<h3>${esc(title)}</h3>
    <input id="sT" placeholder="Title" list="dlT" value="${esc(cur?.t||'')}" autocomplete="off">
    <datalist id="dlT">${songs.map(s=>`<option value="${esc(s.t)}">${esc(s.a||'')}</option>`).join('')}</datalist>
    <div style="height:8px"></div>
    <input id="sA" placeholder="Artist" list="dlA" value="${esc(cur?.a||'')}" autocomplete="off">
    <datalist id="dlA">${[...new Set(songs.map(s=>s.a).filter(Boolean))].map(a=>`<option value="${esc(a)}">`).join('')}</datalist>
    <div class="btns"><button id="cx">Cancel</button><button class="ok" id="okS">Confirm</button></div>`);
  const t = $('#sT'), a = $('#sA');
  t.addEventListener('change', () => { const f = songs.find(s=>s.t.toLowerCase().trim()===t.value.toLowerCase().trim()); if (f){ t.value=f.t; if (!a.value) a.value=f.a||''; } });
  $('#cx').onclick = closeSheet;
  $('#okS').onclick = () => { const v = {t:t.value.trim(), a:a.value.trim()}; closeSheet(); onOk(v.t ? v : null); };
  setTimeout(()=>$('#sT')?.focus(), 50);
}
function textSheet(title, cur, onOk){
  openSheet(`<h3>${esc(title)}</h3><textarea id="tx">${esc(cur||'')}</textarea>
    <div class="btns"><button id="cx">Cancel</button><button class="ok" id="okT">Confirm</button></div>`);
  $('#cx').onclick = closeSheet;
  $('#okT').onclick = () => { const v = $('#tx').value.trim(); closeSheet(); onOk(v); };
  setTimeout(()=>$('#tx')?.focus(), 50);
}
function readSheet(title, text){
  openSheet(`<h3>${esc(title)}</h3><p class="read">${esc(text)}</p><div class="btns"><button class="ok" id="cx">Close</button></div>`);
  $('#cx').onclick = closeSheet;
}
$('#p1').addEventListener('click', e => {
  const t = e.target.closest('.t');
  if (t){
    const d = +t.dataset.d, f = t.dataset.f, dd = day(d);
    if (f==='spese') return speseSheet(d);
    if (S.tool==='eraser'){
      const undo = snapshot();
      delete dd[f];
      save(); renderAll(); return toast('Erased', undo);
    }
    if (f==='momento'){
      if (S.tool==='black') return textSheet(`Moment to remember, day ${d}`, dd.momento, v => { if (v) dd.momento=v; else delete dd.momento; save(); renderAll(); });
      if (dd.momento) return readSheet(`Day ${d}`, dd.momento);
      return needTool('Take the black pen to write');
    }
    if (f==='song'){
      if (S.tool==='black') return songSheet(`Song of the day ${d}`, dd.song, v => { if (v) dd.song=v; else delete dd.song; save(); renderAll(); });
      if (dd.song) return readSheet(`Song of the day ${d}`, dd.song.t + (dd.song.a ? ' – '+dd.song.a : ''));
      return needTool('Take the black pen to write');
    }
  }
  const sc = e.target.closest('[data-cat]');
  if (sc) return catSheet(sc.dataset.cat);
  const ck = e.target.closest('[data-ob]');
  if (ck){ const o = month().obiettivi[+ck.dataset.ob];
    if (S.tool==='eraser'){ const undo=snapshot(); month().obiettivi.splice(+ck.dataset.ob,1); save(); renderAll(); return toast('Objective erased', undo); }
    return markOb(o, save); }
  const ot = e.target.closest('[data-obt]');
  if (ot){ const i = +ot.dataset.obt, o = month().obiettivi[i];
    if (S.tool==='eraser'){ const undo=snapshot(); month().obiettivi.splice(i,1); save(); renderAll(); return toast('Objective erased', undo); }
    if (S.tool==='black') return textSheet('Edit objective', o.t, v => { if (v) o.t=v; else month().obiettivi.splice(i,1); save(); renderAll(); });
    return markOb(o, save); }
});
// tocchi una categoria in Monthly Expenses: tutte le spese di quella categoria nel mese, giorno per giorno (solo da guardare)
function catSheet(cat){
  const mo = month(), days = Object.keys(mo.days).map(Number).sort((a,b)=>a-b);
  let n = 0, tot = 0, h = '';
  for (const d of days){
    const es = (mo.days[d].spese||[]).filter(e => e.cat===cat); if (!es.length) continue;
    n += es.length; es.forEach(e => tot += e.c);
    h += `<div class="exp cat-d"><span>${MESI3[S.m]} ${d}</span><span>${es.map(e=>`<b>${fmtEur(e.c)}</b>`).join('')}</span></div>`;
  }
  openSheet(`<h3>${esc(cat)} — ${MESI[S.m]}</h3><div class="exp-list">${h || '<p class="dim">No expenses</p>'}</div>
    <p><b>${n} ${n===1?'expense':'expenses'} · Total: ${fmtEur(tot)}</b></p><div class="btns"><button class="ok" id="cx">Close</button></div>`);
  $('#cx').onclick = closeSheet;
}
// le spese del giorno si guardano soltanto: si scrivono, correggono e cancellano nell'app Expenses
function speseSheet(d){
  const list = month().days[d]?.spese || [], tot = list.reduce((a,e)=>a+e.c,0);
  openSheet(`<h3>Expenses, day ${d}</h3>
    <div class="exp-list">${list.map(e=>`<div class="exp"><span>${esc(e.cat)}</span><span>${fmtEur(e.c)}</span></div>`).join('') || '<p class="dim">No expenses</p>'}</div>
    <p><b>Total: ${fmtEur(tot)}</b></p>
    <p class="small">Add or change them in the Expenses app.</p>
    <div class="btns"><button class="ok" id="cx">Close</button></div>`);
  $('#cx').onclick = closeSheet;
}

// ---------- statistiche ----------
$('#p2').addEventListener('click', e => {
  const hk = e.target.closest('[data-hkgo]');
  if (hk){ S.hkSpread = Math.floor(+hk.dataset.hkgo / 2); setView('hoek'); return; }
  const sg = e.target.closest('[data-sgread]');
  if (sg) return readSheet(fmtDate(sg.dataset.sgread), S.sogni.items[sg.dataset.sgread]);
  if (e.target.closest('#flipCard')) flipSheet();
});

// Flip: tocchi il riquadro e si apre la finestra con − e +
function flipSheet(){
  const k = mkey(S.y,S.m);
  stepSheet(`Flip — ${MESI[S.m]}`, () => month(k).flip||0, v => { month(k).flip = v; save(k); renderP2(); }, 1, 0, v => v);
}
// finestra − / + : get() valore attuale, set(v) salva subito; step = di quanto cambia, min = valore minimo
function stepSheet(title, get, set, step, min, fmt){
  openSheet(`<h3>${esc(title)}</h3><div class="flipbig"><button id="stM" aria-label="Minus">−</button><b class="hand" id="stV">${fmt(get())}</b><button id="stP" aria-label="Plus">+</button></div>
    <div class="btns"><button class="ok" id="cx">Done</button></div>`);
  const show = () => { $('#stV').textContent = fmt(get()); };
  $('#cx').onclick = closeSheet;
  $('#stM').onclick = () => { set(Math.max(min, get() - step)); show(); };
  $('#stP').onclick = () => { set(get() + step); show(); };
}

// ---------- foto ----------
let pickingFile = false, photoTarget = null;
async function compress(file){
  const bmp = await createImageBitmap(file);
  const max = 1600, r = Math.min(1, max/Math.max(bmp.width,bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width*r); cv.height = Math.round(bmp.height*r);
  cv.getContext('2d').drawImage(bmp,0,0,cv.width,cv.height);
  return cv.toDataURL('image/jpeg', 0.82);
}
function pickPhoto(target){ photoTarget = target; pickingFile = true; $('#fileImg').value=''; $('#fileImg').click(); }
$('#fileImg').addEventListener('change', async () => {
  pickingFile = false;
  const f = $('#fileImg').files[0]; if (!f || !photoTarget) return;
  toast('Saving the photo…');
  try{
    if (photoTarget.h) return await saveHoekPhoto(await compress(f), photoTarget);
    if (photoTarget.yr) return await saveYearPhoto(await compress(f), photoTarget.yr);
    const data = await compress(f), {k, d} = photoTarget, key = d==='mese' ? `${k}-mese` : `${k}-${pad(d)}`;
    await kvSet('p:'+key, await enc(data)); S.photoCache[key] = data;
    const mo = month(k); if (d==='mese') mo.fotoMese = 'upload'; else mo.photos[d] = true;
    save(k); renderAll(); toast('Photo saved');
  }catch{ toast("Can't read this photo"); }
});
window.addEventListener('focus', () => { setTimeout(()=>{ pickingFile = false; }, 1500); });

async function onP23(e){
  const k = mkey(S.y,S.m), mo = month();
  const ph = e.target.closest('[data-ph]');
  if (ph){
    const d = +ph.dataset.ph, key = `${k}-${pad(d)}`;
    if (S.tool==='eraser' && mo.photos[d]){
      if (!confirmDel()) return;
      await kvDel('p:'+key); delete S.photoCache[key]; delete mo.photos[d]; save(); renderAll(); return toast('Photo deleted');
    }
    if (S.tool==='black') return pickPhoto({k, d});
    if (mo.photos[d]){ const src = await photo(key); return openSheet(`<h3>Day ${d}</h3><img class="photo-full" src="${src}" alt=""><div class="btns"><button class="ok" id="cx">Close</button></div>`), $('#cx').onclick = closeSheet; }
    return needTool('Take the black pen to add the photo');
  }
  if (e.target.closest('#bigPh')){
    const key = `${k}-mese`;
    if (S.tool==='eraser' && mo.fotoMese){ if (!confirmDel()) return; await kvDel('p:'+key); delete S.photoCache[key]; mo.fotoMese=null; save(); renderAll(); return toast('Pic of the month deleted'); }
    if (S.tool==='black'){
      const days = Object.keys(mo.photos).map(Number).sort((a,b)=>a-b);
      openSheet(`<h3>Pic of the month</h3><p class="small">Pick one of the daily pics or upload a new one.</p>
        <div class="pick">${days.map(d=>`<button data-pk="${d}"><img alt="" data-src="${k}-${pad(d)}"></button>`).join('')}</div>
        <div class="btns"><button id="cx">Cancel</button><button class="ok" id="up">Upload new</button></div>`);
      for (const img of $('#sheet').querySelectorAll('img[data-src]')){ const s = await photo(img.dataset.src); if (s) img.src = s; }
      $('#cx').onclick = closeSheet;
      $('#up').onclick = () => { closeSheet(); pickPhoto({k, d:'mese'}); };
      $('#sheet').querySelectorAll('[data-pk]').forEach(b => b.onclick = async () => {
        const src = await photo(`${k}-${pad(+b.dataset.pk)}`);
        await kvSet('p:'+key, await enc(src)); S.photoCache[key] = src; mo.fotoMese = 'day'; closeSheet(); save(); renderAll();
      });
      return;
    }
    if (mo.fotoMese){ const src = await photo(key); openSheet(`<h3>Pic of the month</h3><img class="photo-full" src="${src}" alt=""><div class="btns"><button class="ok" id="cx">Close</button></div>`); $('#cx').onclick = closeSheet; return; }
    return needTool('Take the black pen');
  }
  if (e.target.closest('#songMese')){
    if (S.tool==='eraser'){ const undo=snapshot(); mo.songMese=null; save(); renderAll(); return toast('Erased', undo); }
    if (S.tool!=='black') return needTool('Take the black pen to write');
    return songSheet('Song of the month', mo.songMese, v => { mo.songMese = v; save(); renderAll(); });
  }
  if (e.target.closest('#pensiero')){
    if (S.tool==='eraser'){ const undo=snapshot(); mo.pensiero=''; save(); renderAll(); return toast('Erased', undo); }
    if (S.tool==='black') return textSheet('Thought of the month', mo.pensiero, v => { mo.pensiero = v; save(); renderAll(); });
    if (mo.pensiero) return readSheet('Thought of the month', mo.pensiero);
    return needTool('Take the black pen to write');
  }
}
$('#p1').addEventListener('click', onP23); // thought of the month sta in pagina 2
$('#p2').addEventListener('click', onP23);
$('#p3').addEventListener('click', onP23);
function confirmDel(){ return window.confirm ? window.confirm('Delete this photo?') : true; }

// ---------- Hoekédex ----------
// Scheda: {id, name, nat, entry:'AAAA-MM-GG', eta, avv, catt, look (0,5–5), voto (1–10), pensiero, media, grande, piccole:[id]}
// Le volte si contano dai giorni del mensile con Sex = Sì collegati alla scheda (dd.hoek = id).
const NAZ = ('IT AL AD AT BE BY BA BG HR CY CZ DK EE FI FR DE GR HU IS IE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH TR UA GB VA '+
  'AR BO BR CA CL CO CR CU DO EC SV GT HT HN JM MX NI PA PY PE PR TT US UY VE '+
  'AF AM AZ BH BD BT KH CN GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TM AE UZ VN YE '+
  'DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW '+
  'AU NZ FJ PG WS TO').split(' ');
let natName = c => c;
try{ const dn = new Intl.DisplayNames(['en'], {type:'region'}); natName = c => { try{ return dn.of(c) || c; }catch{ return c; } }; }catch{}
const flag = c => c ? String.fromCodePoint(...[...c].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 65)) : ''; // solo nell'elenco di scelta (le <select> non mostrano immagini)
// bandiera rettangolare disegnata (file in flags/, da flag-icons, MIT)
const flagImg = (c, cls='flagimg') => c ? `<img class="${cls}" src="flags/${c.toLowerCase()}.svg" alt="">` : '';
const fmtDate = (iso, loc='en-GB') => { const [y,m,d] = iso.split('-').map(Number); return new Date(y,m-1,d).toLocaleDateString(loc,{day:'numeric',month:'long',year:'numeric'}); };
const isoDay = (k,d) => `${k}-${pad(d)}`;
const todayIso = () => { const n = new Date(); return `${n.getFullYear()}-${pad(n.getMonth()+1)}-${pad(n.getDate())}`; };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2,6);

// ordine cronologico: data di ingresso, poi ordine di creazione
const sortedCards = () => S.hoek.cards.slice().sort((a,b) => a.entry < b.entry ? -1 : a.entry > b.entry ? 1 : a.created - b.created);
const cardNum = id => pad(sortedCards().findIndex(c => c.id===id) + 1).padStart(3,'0');
function hoekCount(id){
  let n = S.hoek.cards.find(c => c.id===id)?.pastTimes || 0; // volte prima del journal, segnate a mano

  for (const mo of Object.values(S.months)) for (const dd of Object.values(mo.days)) if (dd.yn?.sex===true && dd.hoek===id) n++;
  return n;
}
function hoekSnapshot(){ const copy = JSON.parse(JSON.stringify(S.hoek)); return () => { S.hoek = copy; saveHoek(); renderAll(); }; }

// Sex = Sì nel mensile: si apre l'Hoekédex, scegli la scheda o ne crei una nuova, poi torna al mensile.
// Sex = Sì a quaderno aperto sulla scrivania (v76, scelta di Nicolò): il mensile si chiude, si apre l'Hoekédex e lì
// si sceglie chi. Scheda esistente: si gira alla sua pagina, la penna aggiunge il segno, poi si torna al mensile.
// Scheda nuova: si gira alla pagina dov'è il suo posto, la penna la scrive e si resta sull'Hoekédex.
const waitFor = (ok, g) => new Promise(r => { const t = () => g!==HK3.gen ? null : ok() ? r() : setTimeout(t, 60); t(); });
const HK3 = {gen:0};
async function hoekPick3d(k, d){
  const g = ++HK3.gen, [y, m] = k.split('-').map(Number), dd = month(k).days[d];
  const idle = () => !deskBusy && !NB.turning && !PW.on && !document.body.classList.contains('nbAnim');
  await waitFor(idle, g); nbClose();
  await waitFor(idle, g); deskBusy = true; nbOpen('hoek');
  await waitFor(idle, g);
  const backToMonth = async () => { await waitFor(idle, g); nbClose(); await waitFor(idle, g); deskBusy = true; nbOpen('month', {y, m: m-1}); };
  const goTo = async sp => { if (sp===S.hkSpread) return;
    nbTurn(sp > S.hkSpread ? 1 : -1, () => { S.hkSpread = sp; renderHoek(); layoutZoom(true); });
    await waitFor(idle, g); await new Promise(r => setTimeout(r, 150)); };
  const cards = sortedCards();
  openSheet(`<h3>Sex, day ${d} — who?</h3>
    <div class="menu-list">${cards.map(c => `<button data-hk="${c.id}">N° ${cardNum(c.id)} · ${esc(c.name)} ${flagImg(c.nat,'flagmini')} <span class="dim">(${hoekCount(c.id)})</span></button>`).join('')}
    <button id="hkNew">＋ New card</button></div>
    <div class="btns"><button id="cx">Later</button></div>`);
  onSheetClose = backToMonth;   // "Later" o tocco fuori: si torna al mensile
  $('#cx').onclick = closeSheet;
  const pickDone = () => { onSheetClose = null; closeSheet(); };
  const stamina = (c, after) => { onSheetClose = after;
    durSheet(`Stamina — ${c.name}, day ${d}`, dd.hoekMin, v => { dd.hoekMin = v; save(k); renderHoek(); }, 'Later'); };
  $('#sheet').querySelectorAll('[data-hk]').forEach(b => b.onclick = async () => {
    pickDone(); const id = b.dataset.hk, c = S.hoek.cards.find(x => x.id===id);
    await goTo(Math.floor(sortedCards().findIndex(x => x.id===id) / 2));
    dd.hoek = id; save(k); renderHoek();   // la penna scrive il segno in più
    toast(`${c.name}: ${hoekCount(id)} ${hoekCount(id)===1 ? 'time' : 'times'}`);
    await waitFor(() => !PW.on, g); await new Promise(r => setTimeout(r, 300));
    stamina(c, backToMonth);
  });
  $('#hkNew').onclick = () => { onSheetClose = null; inputSheet('New card — name', '', 'Name (or full name)', async v => {
    pickDone(); if (!v) return backToMonth();
    const c = {id:newId(), created:Date.now(), name:v, entry:isoDay(k,d), piccole:[]};
    const idx = [...sortedCards(), c].sort((a,b) => a.entry < b.entry ? -1 : a.entry > b.entry ? 1 : a.created - b.created).indexOf(c);
    await goTo(Math.floor(idx / 2));   // si gira alla pagina (vuota) della scheda nuova, poi la penna la scrive
    S.hoek.cards.push(c); saveHoek(); dd.hoek = c.id; save(k); renderHoek();
    await waitFor(() => !PW.on, g); await new Promise(r => setTimeout(r, 300));
    stamina(c, null);   // si resta sull'Hoekédex
  }, true); onSheetClose = backToMonth; };   // Cancel sul nome: si torna al mensile
}
function hoekPick(k, d){
  if (nbOn()) return hoekPick3d(k, d);
  setView('hoek');
  onSheetClose = () => setView('month');
  const dd = month(k).days[d], cards = sortedCards();
  openSheet(`<h3>Sex, day ${d} — who?</h3>
    <div class="menu-list">${cards.map(c => `<button data-hk="${c.id}" class="${dd.hoek===c.id?'sel':''}">N° ${cardNum(c.id)} · ${esc(c.name)} ${flagImg(c.nat,'flagmini')} <span class="dim">(${hoekCount(c.id)})</span></button>`).join('')}
    <button id="hkNew">＋ New card</button></div>
    <div class="btns"><button id="cx">Later</button></div>`);
  const done = id => {
    dd.hoek = id; save(k);
    const c = S.hoek.cards.find(x => x.id===id);
    toast(`${c.name}: ${hoekCount(id)} ${hoekCount(id)===1 ? 'time' : 'times'}`);
    durSheet(`Stamina — ${c.name}, day ${d}`, dd.hoekMin, m => { dd.hoekMin = m; save(k); }, 'Later');
  };
  $('#cx').onclick = closeSheet;
  $('#sheet').querySelectorAll('[data-hk]').forEach(b => b.onclick = () => done(b.dataset.hk));
  $('#hkNew').onclick = () => {
    inputSheet('New card — name', '', 'Name (or full name)', v => {
      if (!v) return closeSheet();
      const c = {id:newId(), created:Date.now(), name:v, entry:isoDay(k,d), piccole:[]};
      S.hoek.cards.push(c); saveHoek(); done(c.id);
    }, true);
  };
}
// keepOpen: la finestra resta aperta (la chiude chi la usa)
function inputSheet(title, cur, ph, onOk, keepOpen){
  openSheet(`<h3>${esc(title)}</h3><input id="inp" placeholder="${esc(ph)}" value="${esc(cur||'')}" autocomplete="off">
    <div class="btns"><button id="cx">Cancel</button><button class="ok" id="okI">Confirm</button></div>`);
  $('#cx').onclick = closeSheet;
  $('#okI').onclick = () => { const v = $('#inp').value.trim(); if (!keepOpen) closeSheet(); onOk(v); };
  setTimeout(()=>$('#inp')?.focus(), 50);
}

const tallySvg = n => {
  let s = '';
  for (let g=0; g<Math.ceil(n/5); g++){
    const k = Math.min(5, n-g*5);
    s += `<svg class="tally" viewBox="0 0 40 30" aria-hidden="true">`;
    for (let i=0; i<Math.min(4,k); i++) s += `<line x1="${6+i*8}" y1="3" x2="${5+i*8}" y2="27"/>`;
    if (k===5) s += `<line x1="1" y1="24" x2="35" y2="6"/>`;
    s += `</svg>`;
  }
  return s;
};
const stars = v => `<span class="stars"><span>★★★★★</span><span class="fg" style="width:${(v||0)/5*100}%">★★★★★</span></span>`;
// stelle (5, a quarti): FACE, BODY, ASS, TITS; LOOK = media di quelle segnate (automatico)
const HK_STARS = [['face','Face'],['body','Body'],['ass','Ass'],['tits','Tits']];
const lookAvg = c => { const v = HK_STARS.map(([f]) => c[f]).filter(Boolean); return v.length ? v.reduce((a,b)=>a+b,0)/v.length : 0; };
// BORN: anno di nascita; accanto l'età di oggi calcolata da sola (se è scritto un anno)
const bornText = v => { const t = esc(v||''); const y = /^\s*(19|20)\d\d\s*$/.test(v||'') ? +v : null; return y ? `${y} <small>· ${new Date().getFullYear() - y}</small>` : t; };
// dati fisici: altezza (cm), capelli, occhi — piccola scheda tecnica sotto la prima foto
function physHtml(c, pen){
  const rows = [['Height', c.height ? (c.height/100).toFixed(2).replace('.',',')+' m' : ''], ['Hair', esc(c.hair||'')], ['Eyes', esc(c.eyes||'')]];
  if (!rows.some(r => r[1])) return pen ? '<button class="hk-phys" data-f="phys"><span class="dim">+ height · hair · eyes</span></button>' : '';
  return `<button class="hk-phys" data-f="phys">${rows.map(([l,v]) => `<span class="hk-pr"><span class="hk-lbl">${l}</span><b>${v || '—'}</b></span>`).join('')}</button>`;
}
// BASED IN: dove vive (paese con bandierina + città facoltativa), piccolo sotto la nazionalità
function baseHtml(c, pen){
  if (!c.liv && !c.city) return pen ? '<button class="hk-base" data-f="base"><span class="dim">+ based in</span></button>' : '';
  return `<button class="hk-base" data-f="base"><span class="hk-lbl">Based in</span>${flagImg(c.liv,'flagmini')}<b>${esc(c.city || (c.liv ? natName(c.liv) : ''))}</b></button>`;
}
function baseSheet(c, upd){
  if (S.tool==='eraser'){ const undo = hoekSnapshot(); delete c.liv; delete c.city; upd(); return toast('Erased', undo); }
  if (S.tool!=='black') return needTool('Take the black pen to write');
  const list = NAZ.map(k => [k, natName(k)]).sort((a,b) => a[1].localeCompare(b[1],'en'));
  openSheet(`<h3>${esc(c.name)} · based in</h3>
    <div class="row"><select id="bsC" aria-label="Country">${opts([['','Country —'], ...list.map(([k,l]) => [k, flag(k)+' '+l])], c.liv || '')}</select></div>
    <div class="row"><input id="bsCity" placeholder="City (e.g. Barcelona)" value="${esc(c.city||'')}" autocomplete="off"></div>
    <div class="btns"><button id="cx">Cancel</button><button class="ok" id="okBs">Confirm</button></div>`);
  $('#cx').onclick = closeSheet;
  $('#okBs').onclick = () => {
    const k = $('#bsC').value, city = $('#bsCity').value.trim();
    if (k) c.liv = k; else delete c.liv; if (city) c.city = city; else delete c.city;
    closeSheet(); upd();
  };
}
function physSheet(c, upd){
  if (S.tool==='eraser'){ const undo = hoekSnapshot(); delete c.height; delete c.hair; delete c.eyes; upd(); return toast('Erased', undo); }
  if (S.tool!=='black') return needTool('Take the black pen to write');
  openSheet(`<h3>${esc(c.name)}</h3>
    <div class="row"><select id="phH" aria-label="Height">${opts([['','Height —'], ...range(140,200).map(v=>[v,(v/100).toFixed(2).replace('.',',')+' m'])], c.height||'')}</select></div>
    <div class="row"><input id="phHair" placeholder="Hair (e.g. blonde, long)" value="${esc(c.hair||'')}" autocomplete="off"></div>
    <div class="row"><input id="phEyes" placeholder="Eyes (e.g. green)" value="${esc(c.eyes||'')}" autocomplete="off"></div>
    <div class="btns"><button id="cx">Cancel</button><button class="ok" id="okPh">Confirm</button></div>`);
  $('#cx').onclick = closeSheet;
  $('#okPh').onclick = () => {
    const h = +$('#phH').value, hair = $('#phHair').value.trim(), eyes = $('#phEyes').value.trim();
    if (h) c.height = h; else delete c.height; if (hair) c.hair = hair; else delete c.hair; if (eyes) c.eyes = eyes; else delete c.eyes;
    closeSheet(); upd();
  };
}
const fmtNum = v => String(+(+v).toFixed(2)).replace('.',',');
// LOOKS (viso) e BODY (corpo): stelle da 0,25 a 5 a quarti; RATING (la scopata): da 1 a 10 a quarti
const quarterStars = v => '★'.repeat(Math.floor(v)) + ({0.25:'¼',0.5:'½',0.75:'¾'}[+(v%1).toFixed(2)] || '');
// STAMINA: durata di ogni volta (giorni del mensile + durate del passato segnate a mano), in grande la media
const fmtDur = m => m < 60 ? `${m} min` : `${Math.floor(m/60)}h${m%60 ? ' '+pad(m%60) : ''}`;
function hoekDurations(c){
  const out = (c.pastDur||[]).map((m,i) => ({min:m, past:i}));
  const days = [];
  for (const [k,mo] of Object.entries(S.months)) for (const [d,dd] of Object.entries(mo.days))
    if (dd.yn?.sex===true && dd.hoek===c.id && dd.hoekMin) days.push({min:dd.hoekMin, k, d:+d});
  days.sort((a,b) => (a.k+pad(a.d)) < (b.k+pad(b.d)) ? -1 : 1);
  return out.concat(days);
}
function staminaHtml(c){
  const ds = hoekDurations(c), avg = ds.length ? Math.round(ds.reduce((a,x)=>a+x.min,0)/ds.length) : 0;
  // una volta sola: solo quella durata; da due volte in su: "avg" + media, poi le singole durate piccole
  const all = ds.map(x => x.min).join(' · ');
  return `<button class="hk-stamina" data-f="stamina"><span class="hk-lbl">Stamina</span>${ds.length > 1 ? '<em>avg</em>' : ''}<b>${ds.length ? fmtDur(avg) : '—'}</b>${ds.length > 1 ? `<small>${all}</small>` : ''}</button>`;
}
// rotella ore + minuti (a 5) per una durata
function durSheet(title, cur, onOk, cancelLabel='Cancel'){
  const m0 = cur ?? 30;
  openSheet(`<h3>${esc(title)}</h3><div class="row"><select id="w0" aria-label="Hours">${opts(range(0,5).map(v=>[v,v+' h']), Math.floor(m0/60))}</select><select id="w1" aria-label="Minutes">${opts(range(0,55,5).map(v=>[v,pad(v)+' min']), m0%60 - m0%5)}</select></div>
    <div class="btns"><button id="cx">${esc(cancelLabel)}</button><button class="ok" id="okw">Confirm</button></div>`);
  $('#cx').onclick = closeSheet;
  $('#okw').onclick = () => { const m = +$('#w0').value*60 + +$('#w1').value; closeSheet(); if (m) onOk(m); };
}
function staminaSheet(c){
  const draw = () => {
    const ds = hoekDurations(c);
    openSheet(`<h3>Stamina — ${esc(c.name)}</h3>
      <div class="exp-list">${ds.map((x,i) => `<div class="exp"><span>${x.past!=null ? 'Before the journal' : `${x.d} ${MESI[+x.k.slice(5)-1]} ${x.k.slice(0,4)}`}</span><span><button data-ed="${i}" style="color:var(--ink)">${fmtDur(x.min)}</button>${x.past!=null ? ` <button data-del="${i}">delete</button>` : ''}</span></div>`).join('') || '<p class="dim">No times yet</p>'}</div>
      <p class="small">Each time you mark Sex = Yes you can add how long it lasted. Tap a time to change it.</p>
      <div class="btns"><button id="cx">Close</button><button class="ok" id="addP">＋ Past time</button></div>`);
    $('#cx').onclick = closeSheet;
    $('#addP').onclick = () => durSheet('Stamina — before the journal', 30, m => { (c.pastDur ||= []).push(m); saveHoek(); renderHoek(); draw(); });
    $('#sheet').querySelectorAll('[data-del]').forEach(b => b.onclick = () => { c.pastDur.splice(ds[+b.dataset.del].past,1); saveHoek(); renderHoek(); draw(); });
    $('#sheet').querySelectorAll('[data-ed]').forEach(b => b.onclick = () => {
      const x = ds[+b.dataset.ed];
      durSheet('Stamina', x.min, m => { if (x.past!=null) c.pastDur[x.past] = m; else { month(x.k).days[x.d].hoekMin = m; save(x.k); } saveHoek(); renderHoek(); draw(); });
    });
  };
  draw();
}

// Una pagina per ragazza: la doppia pagina S.hkSpread mostra le schede 2·i (sinistra) e 2·i+1 (destra).
// Scheda: in alto nome + data; sotto a sinistra la bandiera grande (tocchi = nazionalità), a destra la foto grande.
// Poi una fila di altre foto: la prima più grande ('media') e le piccole a destra, due per riga (fino a HK_SMALL).
// Poi i dati (Age · Spotted at · Caught at, Times, Look, Rating) e le righe del pensiero.
const HK_SMALL = 4; // grande + prima della fila + 4 piccole = 6 foto
function hoekCardHtml(c, i, total, pen){
  const n = hoekCount(c.id), pic = c.piccole||[];
  // foto come istantanee (cornice bianca, nastro, un po' storte), senza scritta sotto
  const inst = (key, seed) => `<span class="pol free" style="--rot:${tilt(seed)*0.6}deg"><span class="tape"></span><span class="pimg"><img alt="" data-src="${key}"></span><span class="cap"></span></span>`;
  const seedOf = str => [...str].reduce((a,ch)=>a+ch.charCodeAt(0),0);
  const ph = (slot, cls, label) => c[slot] ? `<button class="hk-ph ${cls} has" data-slot="${slot}">${inst(`h:${c.id}:${slot}`, seedOf(c.id+slot))}</button>` : `<button class="hk-ph ${cls}" data-slot="${slot}"><span>${label}</span></button>`;
  const small = pic.map(id => `<button class="hk-ph sm has" data-slot="${id}">${inst(`h:${c.id}:${id}`, seedOf(id))}</button>`);
  if (pic.length < HK_SMALL && (pen || pic.length < 2)) small.push(`<button class="hk-ph sm ${pen ? 'add' : ''}" data-slot="new"><span>${pen ? '+' : 'photo'}</span></button>`);
  while (small.length < 2) small.push(`<button class="hk-ph sm" data-slot="new"><span>photo</span></button>`);
  return `<div class="hk-card" data-id="${c.id}">
      <div class="hk-top">
        <div class="hk-left">
          <button class="hk-name" data-f="name"><span class="hk-num">N° ${pad(i+1).padStart(3,'0')}</span><b>${esc(c.name)}</b></button>
          <div class="hk-date">since ${entryText(c)}</div>
          <button class="hk-flagbig" data-f="nat">${c.nat ? `${flagImg(c.nat)}<span class="cn">${esc(natName(c.nat))}</span>` : '<span class="flagempty">flag</span><span class="cn">&nbsp;</span>'}</button>
          ${baseHtml(c, pen)}
        </div>
        <div class="hk-right">${ph('grande','big','big photo')}</div>
      </div>
      <div class="hk-photos" style="--rows:${Math.max(2, Math.ceil(small.length/2))}">
        <div class="hk-firstcol">${ph('media','first','photo')}${physHtml(c, pen)}</div>
        ${small.join('')}
      </div>
      <div class="hk-boxes">
        ${[['eta','Age'],['avv','Spotted at'],['catt','Caught at']].map(([f,l]) => `<button class="hk-box" data-f="${f}"><span>${l}</span><b>${f==='eta' ? bornText(c.eta) : esc(c[f]||'')}</b></button>`).join('')}
      </div>
      <div class="hk-row">
        <button class="hk-ig" data-f="ig"><span class="hk-lbl">Instagram</span><b>${c.ig ? esc(c.ig.startsWith('@') ? c.ig : '@'+c.ig) : '—'}</b></button>
        <button class="hk-times" data-f="times"><span class="hk-lbl">Times</span></button><div class="hk-tally" data-f="times">${n ? tallySvg(n) : '<span class="dim">—</span>'}</div>
        ${staminaHtml(c)}
      </div>
      <div class="hk-scores">
        <div class="hk-stars">
          <div class="hk-star main" data-f="lookavg"><span class="hk-lbl">Look</span>${stars(lookAvg(c))}<i>${lookAvg(c) ? fmtNum(+lookAvg(c).toFixed(2)) : ''}</i></div>
          ${HK_STARS.map(([f,l]) => `<button class="hk-star" data-f="${f}"><span class="hk-lbl">${l}</span>${stars(c[f])}<i>${c[f] ? fmtNum(c[f]) : ''}</i></button>`).join('')}
        </div>
        <div class="hk-scoreR">
          <button class="hk-rating" data-f="voto"><span class="hk-lbl">Rating</span><b class="hand">${c.voto ? fmtNum(c.voto) : '—'}</b><small>/10</small></button>
          <button class="hk-star hk-voice" data-f="voice"><span class="hk-lbl">Voice</span>${stars(c.voice)}<i>${c.voice ? fmtNum(c.voice) : ''}</i></button>
        </div>
      </div>
      <div class="hk-lines" role="button" data-f="pensiero"><span class="hk-tx"><i class="hk-bl"></i>${esc(c.pensiero||'')}</span></div>
      <p class="hk-pg">${i+1}</p>
    </div>`;
}
const entryText = c => c.past ? `${MESI[+c.entry.slice(5,7)-1]} ${c.entry.slice(0,4)}` : fmtDate(c.entry,'en-GB');
// Scheda del passato (ragazze prima del journal): nome + mese e anno di ingresso + volte; si mette in ordine cronologico
function pastCardSheet(){
  const now = new Date(), years = range(1990, now.getFullYear()).reverse();
  openSheet(`<h3>Past card</h3><input id="inp" placeholder="Name (or full name)" autocomplete="off">
    <div class="row"><select id="pm" aria-label="Month">${opts(MESI.map((m,i)=>[i,m]), now.getMonth())}</select><select id="py" aria-label="Year">${opts(years.map(y=>[y,y]), now.getFullYear()-1)}</select></div>
    <p class="small">Month and year she entered your life. Times, photos and the rest you fill in the Hoekédex.</p>
    <div class="btns"><button id="cx">Cancel</button><button class="ok" id="okP">Add</button></div>`);
  $('#cx').onclick = closeSheet;
  $('#okP').onclick = () => {
    const name = $('#inp').value.trim(); if (!name) return toast('Write her name');
    const entry = `${$('#py').value}-${pad(+$('#pm').value+1)}-01`;
    if (entry > todayIso()) return toast('Pick a past month');
    const c = {id:newId(), created:Date.now(), name, entry, past:true, pastTimes:1, piccole:[]};
    S.hoek.cards.push(c); saveHoek(); closeSheet();
    S.hkSpread = Math.floor(sortedCards().findIndex(x => x.id===c.id) / 2); setView('hoek');
    toast(`${name} added as N° ${cardNum(c.id)}`);
  };
  setTimeout(()=>$('#inp')?.focus(), 50);
}
const hoekSpreads = () => Math.max(1, Math.ceil(S.hoek.cards.length / 2));
function renderHoek(){
  const cards = sortedCards(), pen = S.tool==='black';
  S.hkSpread = Math.max(0, Math.min(hoekSpreads()-1, S.hkSpread||0));
  const a = S.hkSpread*2;
  $('#hk0').innerHTML = cards[a] ? hoekCardHtml(cards[a], a, cards.length, pen)
    : `<h3>Hoekédex</h3><p class="hand hk-empty">No cards yet.<br>A card is created when you mark Sex = Yes with the green pen in the monthly notebook.</p>`;
  $('#hk1').innerHTML = cards[a+1] ? hoekCardHtml(cards[a+1], a+1, cards.length, pen) : '';
  $('#prevM').disabled = S.hkSpread===0; $('#nextM').disabled = S.hkSpread>=hoekSpreads()-1;
  fitHk(); refitSoon();
  (async () => { for (const img of $('#sp3').querySelectorAll('img[data-src]')){ const s = await photo(img.dataset.src); if (s) img.src = s; } })();
}
// sfogliare l'Hoekédex: colpo di dito di lato o frecce in alto
function hoekTurn(dir){
  const to = (S.hkSpread||0) + dir;
  if (to < 0 || to >= hoekSpreads()) return;
  if (nbOn()) return nbTurn(dir, () => { S.hkSpread = to; renderHoek(); layoutZoom(true); });
  S.hkSpread = to; renderHoek(); book.scrollTo(0,0); layoutZoom(true);
  spreads.classList.remove('turnL','turnR'); void spreads.offsetWidth; spreads.classList.add(dir>0 ? 'turnL' : 'turnR');
}

$('#sp3').addEventListener('click', async e => {
  const page = e.target.closest('.hk-card[data-id]'); if (!page) return;
  const c = S.hoek.cards.find(x => x.id===page.dataset.id); if (!c) return;
  const slotEl = e.target.closest('[data-slot]');
  if (slotEl) return hoekPhotoTap(c, slotEl.dataset.slot);
  const f = e.target.closest('[data-f]')?.dataset.f; if (!f) return;
  const upd = () => { saveHoek(); renderHoek(); };
  if (f==='stamina') return staminaSheet(c);
  if (f==='phys') return physSheet(c, upd);
  if (f==='base') return baseSheet(c, upd);
  if (f==='lookavg') return toast('Look is the average of Face, Body, Ass and Tits (Voice is separate)');
  if (f==='times'){
    if (c.pastTimes==null && !c.past) c.pastTimes = 0;
    return stepSheet(`Times before the journal — ${c.name}`, () => c.pastTimes||0, v => { c.pastTimes = v; saveHoek(); renderHoek(); }, 1, 0,
      v => `${v}` + (hoekCount(c.id) - (c.pastTimes||0) ? ` + ${hoekCount(c.id) - (c.pastTimes||0)} in the journal` : ''));
  }
  if (f==='name'){
    if (S.tool==='eraser') return deleteCard(c);
    if (S.tool!=='black') return needTool('Take the black pen to write');
    return inputSheet('Name', c.name, 'Name (or full name)', v => { if (v){ c.name = v; upd(); } });
  }
  if (S.tool==='eraser'){
    if (!c[f]) return;
    const undo = hoekSnapshot(); delete c[f]; upd(); return toast('Erased', undo);
  }
  if (S.tool!=='black'){
    if (f==='pensiero' && c.pensiero) return readSheet(c.name, c.pensiero);
    return needTool('Take the black pen to write');
  }
  if (f==='nat'){
    const list = NAZ.map(k => [k, natName(k)]).sort((a,b) => a[1].localeCompare(b[1],'en'));
    return wheelSheet('Nationality', [{label:'Nationality', values:list.map(([k,l]) => [k, `${flag(k)} ${esc(l)}`]), sel:c.nat||'IT'}], ([v]) => { c.nat = v; upd(); });
  }
  if (f==='voice' || HK_STARS.some(([k]) => k===f)) return wheelSheet(f==='voice' ? 'Voice' : HK_STARS.find(([k]) => k===f)[1], [{label:'Stars', values:range(0.25,5,0.25).map(v => [v, quarterStars(v) + ' ' + fmtNum(v)]), sel:c[f]||3}], ([v]) => { c[f] = +v; upd(); });
  if (f==='voto') return wheelSheet('Rating', [{label:'Rating', values:range(1,10,0.25).map(v => [v, fmtNum(v)+'/10']), sel:c.voto||6}], ([v]) => { c.voto = +v; upd(); });
  if (f==='pensiero') return textSheet(`Thoughts on ${c.name}`, c.pensiero, v => { if (v) c.pensiero = v; else delete c.pensiero; upd(); });
  const label = {eta:'Age (birth year)', avv:'Spotted at', catt:'Caught at', ig:'Instagram'}[f];
  return inputSheet(label, c[f], label, v => { if (v) c[f] = v; else delete c[f]; upd(); });
});

async function hoekPhotoTap(c, slot){
  const has = slot==='new' ? false : slot==='media' || slot==='grande' ? !!c[slot] : true;
  const key = `h:${c.id}:${slot}`;
  if (S.tool==='eraser'){
    if (!has || !confirmDel()) return;
    await kvDel('p:'+key); delete S.photoCache[key];
    if (slot==='media' || slot==='grande') delete c[slot]; else c.piccole = c.piccole.filter(x => x!==slot);
    saveHoek(); renderHoek(); return toast('Photo deleted');
  }
  if (S.tool==='black') return pickPhoto({h:c.id, slot});
  if (has){ const src = await photo(key); openSheet(`<h3>${esc(c.name)}</h3><img class="photo-full" src="${src}" alt=""><div class="btns"><button class="ok" id="cx">Close</button></div>`); $('#cx').onclick = closeSheet; return; }
  needTool('Take the black pen to add the photo');
}
// Hoekédex: tieni premuto su una foto → si stacca dalla pagina, la trascini e la lasci su un'altra → si scambiano.
// Il riquadro decide la misura: una piccola portata sulla grande diventa grande, e viceversa.
const hkHas = (c, slot) => slot==='media' || slot==='grande' ? !!c[slot] : (c.piccole||[]).includes(slot);
async function hoekSwap(c, a, b){
  if (a===b) return;
  const small = s => s!=='media' && s!=='grande';
  if (b==='new'){ if (small(a)) return; if ((c.piccole||=[]).length >= HK_SMALL) return toast('No room for another small photo'); b = newId(); c.piccole.push(b); }
  const pa = c.piccole||[];
  if (small(a) && small(b) && hkHas(c,b)){ // due piccole: cambia solo l'ordine
    const i = pa.indexOf(a), j = pa.indexOf(b); [pa[i], pa[j]] = [pa[j], pa[i]];
  } else {
    const key = s => `h:${c.id}:${s}`;
    const da = await photo(key(a)), db = hkHas(c,b) ? await photo(key(b)) : null;
    const put = async (s, data) => {
      if (data){ await kvSet('p:'+key(s), await enc(data)); S.photoCache[key(s)] = data; if (!small(s)) c[s] = true; }
      else { await kvDel('p:'+key(s)); delete S.photoCache[key(s)]; if (small(s)) c.piccole = c.piccole.filter(x => x!==s); else delete c[s]; }
    };
    await put(b, da); await put(a, db);
  }
  saveHoek(); renderHoek();
}
(() => {
  const sp = $('#sp3'); let lp = null, drag = null, noClick = 0;
  const end = () => { clearTimeout(lp?.t); lp = null; };
  sp.addEventListener('touchstart', e => {
    const el = e.target.closest('.hk-ph.has[data-slot]');
    if (!el || e.touches.length!==1) return end();
    const t = e.touches[0];
    lp = {el, x:t.clientX, y:t.clientY, t:setTimeout(() => lift(el, t.clientX, t.clientY), 450)};
  }, {passive:true});
  function lift(el, x, y){
    const r = el.getBoundingClientRect(), card = el.closest('.hk-card');
    const g = document.createElement('div'); g.className = 'hk-drag';
    g.innerHTML = el.innerHTML; g.querySelector('.pol')?.style.setProperty('--rot','0deg');
    Object.assign(g.style, {left:r.left+'px', top:r.top+'px', width:r.width+'px', height:r.height+'px'});
    document.body.append(g); el.classList.add('lifted'); swipe = null;
    drag = {el, g, card, dx:x-r.left, dy:y-r.top, slot:el.dataset.slot, over:null};
    requestAnimationFrame(() => g.classList.add('up'));
    navigator.vibrate?.(10);
  }
  sp.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (!drag){ if (lp && Math.hypot(t.clientX-lp.x, t.clientY-lp.y) > 10) end(); return; }
    e.preventDefault(); e.stopPropagation();
    drag.g.style.left = (t.clientX - drag.dx)+'px'; drag.g.style.top = (t.clientY - drag.dy)+'px';
    const hit = document.elementFromPoint(t.clientX, t.clientY)?.closest('[data-slot]');
    const ok = hit && hit!==drag.el && drag.card.contains(hit) ? hit : null;
    if (ok !== drag.over){ drag.over?.classList.remove('hk-drop'); ok?.classList.add('hk-drop'); drag.over = ok; }
  }, {passive:false});
  const drop = async e => {
    end(); if (!drag) return;
    e.stopPropagation(); noClick = Date.now();
    const d = drag; drag = null;
    d.over?.classList.remove('hk-drop'); d.el.classList.remove('lifted'); d.g.remove();
    if (!d.over) return;
    const c = S.hoek.cards.find(x => x.id===d.card.dataset.id); if (!c) return;
    await hoekSwap(c, d.slot, d.over.dataset.slot);
  };
  sp.addEventListener('touchend', drop); sp.addEventListener('touchcancel', drop);
  // dopo un trascinamento il tocco non deve aprire la foto
  sp.addEventListener('click', e => { if (Date.now() - noClick < 500){ e.stopPropagation(); e.preventDefault(); } }, true);
})();
async function saveHoekPhoto(data, {h, slot}){
  const c = S.hoek.cards.find(x => x.id===h); if (!c) return;
  if (slot==='new'){ if ((c.piccole||=[]).length >= HK_SMALL) return; slot = newId(); c.piccole.push(slot); }
  const key = `h:${h}:${slot}`;
  await kvSet('p:'+key, await enc(data)); S.photoCache[key] = data;
  if (slot==='media' || slot==='grande') c[slot] = true;
  saveHoek(); renderHoek(); toast('Photo saved');
}
async function deleteCard(c){
  if (!window.confirm(`Delete the whole card of ${c.name}? Its photos will be lost. The Yes marks in the monthly notebook stay.`)) return;
  for (const slot of ['media','grande', ...(c.piccole||[])]){ await kvDel(`p:h:${c.id}:${slot}`); delete S.photoCache[`h:${c.id}:${slot}`]; }
  for (const [k,mo] of Object.entries(S.months)){
    let ch = false;
    for (const dd of Object.values(mo.days)) if (dd.hoek===c.id){ delete dd.hoek; delete dd.hoekMin; ch = true; }
    if (ch) save(k);
  }
  S.hoek.cards = S.hoek.cards.filter(x => x!==c); saveHoek(); renderHoek(); toast('Card deleted');
}

// ---------- quaderno dei sogni ----------
// S.sogni.items = {'AAAA-MM-GG': testo}. Un sogno per notte.
// Quaderno normale: pagine di lunghezza fissa (600×883, la forma delle pagine del quaderno Dreams) e scrittura fissa.
// I sogni si scrivono uno dopo l'altro; quando la pagina è piena il sogno continua nella pagina dopo.
// Doppia pagina S.sgSpread: pagine 2·i (sinistra) e 2·i+1 (destra). "+ dream" sta subito dopo l'ultimo sogno.
const SG_H = 883;
let sgPages = [];
function sgPaginate(){
  const ds = Object.keys(S.sogni.items).sort();
  // pagina di prova (stessa misura e stile), fuori dallo schermo: si riempie e si guarda se trabocca
  let m = $('#sgMeasure');
  if (!m){ m = document.createElement('div'); m.id = 'sgMeasure'; m.className = 'spread sgs'; m.innerHTML = '<div class="page sg"></div>';
    m.style.cssText = 'position:fixed;left:-5000px;top:0;visibility:hidden'; document.body.append(m); }
  const pg = m.firstChild, pages = []; let cur = '';
  const fits = html => { pg.innerHTML = html; return pg.scrollHeight <= pg.clientHeight; };
  const head = n => n===0 ? `<h3 class="sg-h">Dreams</h3>` : '';
  const block = (d, text, cont) => `<button class="sg-e${cont ? ' cont' : ''}" data-sg="${d}">${cont ? '' : `<span class="sg-d">${fmtDate(d)}</span>`}<span class="sg-t">${esc(text)}</span></button>`;
  const flush = () => { pages.push(cur); cur = head(pages.length); };
  cur = head(0);
  for (const d of ds){
    let words = S.sogni.items[d].split(/(\s+)/), cont = false;
    while (words.length){
      if (fits(cur + block(d, words.join(''), cont))){ cur += block(d, words.join(''), cont); break; }
      // quante parole stanno ancora in questa pagina (ricerca dimezzando)
      let lo = 0, hi = words.length;
      while (lo < hi){ const mid = Math.ceil((lo+hi)/2); if (fits(cur + block(d, words.slice(0, mid).join(''), cont))) lo = mid; else hi = mid - 1; }
      if (lo > 0 && words.slice(0, lo).join('').trim()){ cur += block(d, words.slice(0, lo).join(''), cont); words = words.slice(lo); while (words.length && !words[0].trim()) words.shift(); cont = true; }
      flush();
      if (!lo && cur===head(pages.length) && !fits(cur + block(d, words[0], cont))) { cur += block(d, words.shift(), cont); cont = true; } // parola enorme: non si blocca
    }
  }
  const add = `<button class="add" id="addSogno">+ dream (black pen)</button>`;
  if (!ds.length) cur += `<p class="hand hk-empty">No dreams yet.</p>`;
  if (fits(cur + add)) cur += add; else { flush(); cur += add; }
  pages.push(cur);
  return pages;
}
const sgSpreads = () => Math.ceil(sgPages.length / 2);
function renderSogni(){
  sgPages = sgPaginate();
  S.sgSpread = Math.max(0, Math.min(sgSpreads()-1, S.sgSpread ?? 1e9));
  const a = S.sgSpread*2, num = i => `<div class="sg-num">${i+1}</div>`;
  $('#sg0').innerHTML = (sgPages[a] ?? '') + num(a);
  $('#sg1').innerHTML = (sgPages[a+1] ?? '') + num(a+1);
  if (S.view==='sogni'){ $('#prevM').disabled = S.sgSpread===0; $('#nextM').disabled = S.sgSpread>=sgSpreads()-1; }
}
function sgTurn(dir){
  const to = S.sgSpread + dir;
  if (to < 0 || to >= sgSpreads()) return;
  if (nbOn()) return nbTurn(dir, () => { S.sgSpread = to; renderSogni(); layoutZoom(true); });
  S.sgSpread = to; renderSogni(); book.scrollTo(0,0); layoutZoom(true);
  spreads.classList.remove('turnL','turnR'); void spreads.offsetWidth; spreads.classList.add(dir>0 ? 'turnL' : 'turnR');
}
// editing = aperto toccando un sogno esistente: cambiando data il sogno si sposta.
// Con "+ dream" cambiare data passa solo a quel giorno (carica il suo sogno o pagina vuota).
function sognoSheet(date, editing){
  const orig = editing ? date : null;
  let loaded = S.sogni.items[date] || '';
  openSheet(`<h3>Dream</h3><input type="date" id="sgDate" value="${date}" max="${todayIso()}">
    <div style="height:8px"></div><textarea id="tx" placeholder="What did you dream?">${esc(S.sogni.items[date]||'')}</textarea>
    <div class="btns"><button id="cx">Cancel</button><button class="ok" id="okT">Confirm</button></div>`);
  const di = $('#sgDate');
  di.onchange = () => {
    if (editing) return;
    const tx = $('#tx');
    if (tx.value === loaded){ loaded = S.sogni.items[di.value] || ''; tx.value = loaded; } // testo non toccato: mostra il sogno di quel giorno
  };
  $('#cx').onclick = closeSheet;
  $('#okT').onclick = () => {
    const d = di.value || date, v = $('#tx').value.trim();
    if (v) S.sogni.items[d] = v; else delete S.sogni.items[d];
    if (orig && d!==orig) delete S.sogni.items[orig]; // data cambiata: sposto il sogno
    closeSheet(); saveSogni(); S.sgSpread = 1e9; renderAll();
  };
  if (!S.sogni.items[date]) setTimeout(()=>$('#tx')?.focus(), 50);
}
$('#sp4').addEventListener('click', e => {
  const en = e.target.closest('[data-sg]');
  if (en){
    const d = en.dataset.sg;
    if (S.tool==='eraser'){ const copy = {...S.sogni.items}; delete S.sogni.items[d]; saveSogni(); renderAll();
      return toast('Dream erased', () => { S.sogni.items = copy; saveSogni(); renderAll(); }); }
    if (S.tool==='black') return sognoSheet(d, true);
    return;
  }
  if (e.target.closest('#addSogno')){
    if (S.tool!=='black') return needTool('Take the black pen to write');
    sognoSheet(todayIso());
  }
});

// ---------- Quaderno annuale (fase 3) ----------
// Quasi tutto è calcolato dai 12 mesi. Solo obiettivi, moment of the year e pic of the year
// sono dell'anno: record cifrato 'y:AAAA'. Foto dell'anno: 'p:AAAA-anno'.
const MESI3 = MESI.map(m => m.slice(0,3));
function year(y = S.y){ return S.years[y] ??= {obiettivi:[], pensiero:'', fotoAnno:null}; }
function saveYear(y = S.y){ later('y:'+y, S.years[y], KEY); }
function yearSnapshot(y = S.y){ const copy = JSON.parse(JSON.stringify(year(y))); return () => { S.years[y] = copy; saveYear(y); renderAll(); }; }
const monthsOf = y => Array.from({length:12}, (_,m) => S.months[mkey(y,m)]);
function yearDays(y){
  const out = [];
  monthsOf(y).forEach((mo,m) => { if (mo) for (const [d,v] of Object.entries(mo.days)) out.push([m,+d,v]); });
  return out.sort((a,b) => a[0]-b[0] || a[1]-b[1]);
}
const YN_COLS = COLS.filter(c => c.k!=='mood' && c.k!=='sex'); // sex è già tra le stats
const isGreen = (c, v) => c.k==='screen3' ? (v.screen!=null && v.screen<SOCIAL_MAX) : v.yn?.[c.k]===true;
function yearStats(y){
  if (!monthsOf(y).some(Boolean)) return null;
  const ds = yearDays(y).map(x => x[2]), peso = ds.filter(v => v.peso!=null);
  const st = {
    canne: ds.reduce((a,v)=>a+(v.yn?.w420 ? (v.canne||0) : 0),0),
    lettura: ds.reduce((a,v)=>a+(v.yn?.reading ? (v.readMin||0) : 0),0),
    flip: monthsOf(y).reduce((a,mo)=>a+(mo?.flip||0),0),
    sex: ds.filter(v=>v.yn?.sex===true).length,
    sonno: avg(ds.filter(v=>v.sonno!=null).map(v=>v.sonno)),
    screen: avg(ds.filter(v=>v.screen!=null).map(v=>v.screen)),
    mood: avg(ds.filter(v=>v.mood).map(v=>v.mood)),
    pesoIn: peso.length ? peso[0].peso : null, pesoFin: peso.length ? peso[peso.length-1].peso : null,
    green: {},
  };
  for (const c of YN_COLS) st.green[c.k] = ds.filter(v => isGreen(c,v)).length;
  return st;
}
// canzoni uguali = stesso titolo e artista; le più presenti per prime
function topSongs(list, n){
  const m = new Map();
  for (const s of list){ if (!s?.t) continue; const k = (s.t+'|'+(s.a||'')).toLowerCase().trim(); const e = m.get(k) || {t:s.t, a:s.a, n:0}; e.n++; m.set(k,e); }
  return [...m.values()].sort((a,b) => b.n-a.n).slice(0,n);
}
function wrapped(y){
  const list = [];
  for (const mo of monthsOf(y)) if (mo){ for (const dd of Object.values(mo.days)) list.push(dd.song); list.push(mo.songMese); }
  return topSongs(list, 5);
}
const monthAvg = (y, f) => monthsOf(y).map(mo => { if (!mo) return null; const vs = Object.values(mo.days).map(f).filter(v => v!=null); return vs.length ? avg(vs) : null; });
function yGraph(label, vals, min, max, line){
  const W = 650, H = 130, x = i => 8 + i*(W-16)/11, yy = v => H-16 - (Math.max(min,Math.min(max,v))-min)/(max-min)*(H-24);
  const pts = vals.map((v,i) => v==null ? null : [x(i), yy(v)]).filter(Boolean);
  let s = `<div class="yg"><div class="yg-l">${label}</div><svg viewBox="0 0 ${W} ${H}">
    <line x1="4" y1="${H-14}" x2="${W-2}" y2="${H-14}" class="ax"/><line x1="4" y1="4" x2="4" y2="${H-14}" class="ax"/>
    <line x1="4" x2="${W-2}" y1="${yy(line)}" y2="${yy(line)}" class="ref"/><text class="rv" x="${W-1}" y="${yy(line)-3}">${String(line).replace('.',',')}</text>`;
  if (pts.length > 1) s += `<polyline points="${pts.map(p=>p.join(',')).join(' ')}" class="ln"/>`;
  s += pts.map(([a,b]) => `<circle cx="${a}" cy="${b}" r="2.4"/>`).join('');
  s += MESI3.map((m,i) => `<text x="${x(i)}" y="${H-3}">${m}</text>`).join('');
  return s + `</svg></div>`;
}

function renderYear(){
  const y = S.y, yd = year(y), st = yearStats(y) || {}, pv = yearStats(y-1) || {};
  const n = v => v==null ? '—' : v, f1 = v => (Math.round(v*10)/10).toString().replace('.',',');
  const dY = (a,b,f,g) => delta(a,b,f,g,'year');
  const nDays = (y%4===0 && y%100!==0) || y%400===0 ? 366 : 365;
  // --- pagina sinistra ---
  let h = pageTitle(true, y) + `<h3>Mood tracker</h3><div class="ymood">`;
  monthsOf(y).forEach((mo,m) => {
    h += `<span class="ym-l">${MESI3[m]}</span>`;
    for (let d=1; d<=31; d++){
      const v = d<=daysIn(y,m) ? mo?.days[d]?.mood : null;
      h += d<=daysIn(y,m) ? `<i class="${v ? 'm'+v : ''}"></i>` : `<i class="off"></i>`;
    }
  });
  h += `</div>`;
  const rows = [
    ['Joints', n(st.canne), dY(st.canne,pv.canne,v=>v,true)],
    ['Reading minutes', n(st.lettura), dY(st.lettura,pv.lettura,v=>v,false)],
    ['Flip', n(st.flip), dY(st.flip,pv.flip,v=>v,null)],
    ['Sex', n(st.sex), dY(st.sex,pv.sex,v=>v,null)],
    ['Avg sleep', st.sonno!=null?fmtHM(Math.round(st.sonno)):'—', dY(st.sonno,pv.sonno,v=>fmtHM(Math.round(v)),false)],
    ['Avg social time', st.screen!=null?fmtHM(Math.round(st.screen)):'—', dY(st.screen,pv.screen,v=>fmtHM(Math.round(v)),true)],
    ['Avg mood', st.mood!=null?f1(st.mood):'—', dY(st.mood,pv.mood,f1,false)],
    ['Weight, start of year', st.pesoIn!=null?f1(st.pesoIn)+' kg':'—', ''],
    ['Weight, end of year', st.pesoFin!=null?f1(st.pesoFin)+' kg':'—', dY(st.pesoFin,pv.pesoFin,v=>f1(v)+' kg',null)],
  ];
  const goodDown = {w420:true};
  const green = YN_COLS.map(c => [esc(c.l), st.green ? st.green[c.k] : 0, dY(st.green?.[c.k], pv.green?.[c.k], v=>v+' days', goodDown[c.k] ?? false)]);
  const top = wrapped(y);
  const wrapList = top.length ? `<ol class="wrap">${top.map(s => `<li><span>${esc(s.t)}${s.a ? `<em>${esc(s.a)}</em>` : ''}</span><b>×${s.n}</b></li>`).join('')}</ol>` : `<p class="dim">No songs yet</p>`;
  h += `<h3>Stats</h3><div class="ycards">${rows.map(([l,v,d]) => `<div class="st"><span>${l}</span><b>${v}</b>${d}</div>`).join('')}</div>
    <div class="ygreen">${green.map(([l,v,d]) => `<div class="yg-d"><span>${l}</span><b>${v}<small>/${nDays}</small></b><i><u style="width:${v/nDays*100}%"></u></i>${d}</div>`).join('')}</div>
`;
  const sl = monthAvg(y, v => v.sonno!=null ? v.sonno/60 : null), pe = monthAvg(y, v => v.peso ?? null), sc = monthAvg(y, v => v.screen!=null ? v.screen/60 : null);
  const span = Math.max(4, ...pe.filter(v=>v!=null).map(v => Math.ceil(Math.abs(v-68)+1)));
  h += `<div class="ygraphs">${yGraph('Sleep (h)', sl, 3, 12, 7.5) + yGraph('Weight (kg)', pe, 68-span, 68+span, 68) + yGraph('Social media (h)', sc, 0, 5, 1.5)}</div>`;
  $('#y0').innerHTML = h;

  // --- pagina destra ---
  const by = Object.create(null), perM = Array(12).fill(0); let tot = 0;
  monthsOf(y).forEach((mo,m) => { if (mo) for (const dd of Object.values(mo.days)) for (const e of dd.spese||[]){ by[e.cat]=(by[e.cat]||0)+e.c; perM[m]+=e.c; tot+=e.c; } });
  const cats = Object.entries(by).sort((a,b)=>b[1]-a[1]);
  // solo i mesi con spese: i 3 più cari e i 3 più economici (senza ripetere un mese)
  const spent = perM.map((v,m)=>[m,v]).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
  const most = spent.slice(0,3), least = spent.slice(3).slice(-3).reverse();
  const mrow = ([m,v]) => `<li><span>${MESI[m]}</span><span>${fmtEur(v)}</span></li>`;
  h = pageTitle(false, y) + `<div class="ytop"><div class="box"><h4>Thoughts of the month</h4><div class="ymoments">${monthsOf(y).map((mo,m) => `<button class="ymo" data-ymo="${m}"><b>${MESI[m]}</b><span>${esc(mo?.pensiero||'')}</span></button>`).join('')}</div></div>`;
  h += `<div class="ycol"><div class="box"><h4>Yearly Objectives</h4>`;
  h += yd.obiettivi.map((o,i)=>`<div class="ob ${obClass(o)}"><button class="ck" data-yob="${i}">${obMark(o)}</button><button class="tx" data-yobt="${i}" style="text-align:left">${esc(o.t)}</button></div>`).join('');
  h += `<div class="ys-h">Monthly objectives done</div><div class="yrecap">${monthsOf(y).map((mo,m) => { const ob = mo?.obiettivi||[]; return `<span><b>${MESI3[m]}</b> ${ob.length ? ob.filter(o=>o.done).length+'/'+ob.length : '—'}</span>`; }).join('')}</div></div>`;
  h += `<div class="box"><h4>Thought of the year</h4><button class="ypens" id="yPens">${esc(yd.pensiero||'')}</button></div></div></div>`;
  h += `<div class="box yexp"><h4>Expenses of the year</h4><div class="yexp-in"><div>`;
  h += cats.length ? cats.map(([c,v])=>`<div class="sp"><span>${esc(c)}</span><span>${fmtEur(v)}</span></div>`).join('') + `<div class="sp tot"><span>Total</span><span>${fmtEur(tot)}</span></div>` : `<p class="dim">No expenses</p>`;
  h += `</div><div><div class="ys-h">Most expensive months</div>${most.length ? `<ol class="rank">${most.map(mrow).join('')}</ol>` : '<p class="dim">—</p>'}
    <div class="ys-h">Cheapest months</div>${least.length ? `<ol class="rank">${least.map(mrow).join('')}</ol>` : '<p class="dim">—</p>'}</div></div></div>`;
  h += `<h3>Wrapped</h3><div class="wrap-wide">${wrapList}</div>`;
  h += `<h3>Pics of the month</h3><div class="ypics"><div class="ypm">${monthsOf(y).map((mo,m) => mo?.fotoMese ? `<button class="ph has" data-ypm="${m}">${polaroid(`${mkey(y,m)}-mese`, MESI3[m], m+3)}</button>` : `<button class="ph" data-ypm="${m}"><em>${MESI3[m]}</em></button>`).join('')}</div>
    <button class="big ${yd.fotoAnno ? 'has' : ''}" id="yPic">${yd.fotoAnno ? polaroid(`${y}-anno`, y, y) : '<span>pic of the year</span>'}</button></div>`;
  $('#y1').innerHTML = h;
  (async () => { for (const img of $('#y1').querySelectorAll('img[data-src]')){ const s = await photo(img.dataset.src); if (s) img.src = s; } })();
}

$('#y1').addEventListener('click', async e => {
  const y = S.y, yd = year(y);
  const ck = e.target.closest('[data-yob]');
  if (ck){ const i = +ck.dataset.yob;
    if (S.tool==='eraser'){ const undo = yearSnapshot(); yd.obiettivi.splice(i,1); saveYear(); renderAll(); return toast('Objective erased', undo); }
    return markOb(yd.obiettivi[i], () => saveYear()); }
  const ot = e.target.closest('[data-yobt]');
  if (ot){ const i = +ot.dataset.yobt, o = yd.obiettivi[i];
    if (S.tool==='eraser'){ const undo = yearSnapshot(); yd.obiettivi.splice(i,1); saveYear(); renderAll(); return toast('Objective erased', undo); }
    if (S.tool==='black') return textSheet('Edit objective', o.t, v => { if (v) o.t = v; else yd.obiettivi.splice(i,1); saveYear(); renderAll(); });
    return markOb(o, () => saveYear()); }
  const mo = e.target.closest('[data-ymo]');
  if (mo){ const m = +mo.dataset.ymo, t = S.months[mkey(y,m)]?.pensiero;
    if (t) return readSheet(`Thought of ${MESI[m]}`, t);
    return toast("It's written in that month's notebook"); }
  if (e.target.closest('#yPens')){
    if (S.tool==='eraser'){ const undo = yearSnapshot(); yd.pensiero = ''; saveYear(); renderAll(); return toast('Erased', undo); }
    if (S.tool==='black') return textSheet(`Thought of ${y}`, yd.pensiero, v => { yd.pensiero = v; saveYear(); renderAll(); });
    if (yd.pensiero) return readSheet(`Thought of ${y}`, yd.pensiero);
    return needTool('Take the black pen to write');
  }
  const pm = e.target.closest('[data-ypm]');
  if (pm){ const m = +pm.dataset.ypm;
    if (!S.months[mkey(y,m)]?.fotoMese) return toast("It's picked in that month's notebook");
    const src = await photo(`${mkey(y,m)}-mese`); openSheet(`<h3>${MESI[m]}</h3><img class="photo-full" src="${src}" alt=""><div class="btns"><button class="ok" id="cx">Close</button></div>`); $('#cx').onclick = closeSheet; return; }
  if (e.target.closest('#yPic')){
    const key = `${y}-anno`;
    if (S.tool==='eraser' && yd.fotoAnno){ if (!confirmDel()) return; await kvDel('p:'+key); delete S.photoCache[key]; yd.fotoAnno = null; saveYear(); renderAll(); return toast('Photo deleted'); }
    if (S.tool==='black'){
      const ms = monthsOf(y).map((mo,m)=>[mo,m]).filter(([mo]) => mo?.fotoMese).map(([,m]) => m);
      openSheet(`<h3>Pic of the year</h3><p class="small">Pick one of the pics of the month or upload a new one.</p>
        <div class="pick">${ms.map(m=>`<button data-pk="${m}"><img alt="" data-src="${mkey(y,m)}-mese"></button>`).join('')}</div>
        <div class="btns"><button id="cx">Cancel</button><button class="ok" id="up">Upload new</button></div>`);
      for (const img of $('#sheet').querySelectorAll('img[data-src]')){ const s = await photo(img.dataset.src); if (s) img.src = s; }
      $('#cx').onclick = closeSheet;
      $('#up').onclick = () => { closeSheet(); pickPhoto({yr:y}); };
      $('#sheet').querySelectorAll('[data-pk]').forEach(b => b.onclick = async () => {
        const src = await photo(`${mkey(y,+b.dataset.pk)}-mese`);
        await kvSet('p:'+key, await enc(src)); S.photoCache[key] = src; yd.fotoAnno = 'month'; closeSheet(); saveYear(); renderAll();
      });
      return;
    }
    if (yd.fotoAnno){ const src = await photo(key); openSheet(`<h3>Pic of ${y}</h3><img class="photo-full" src="${src}" alt=""><div class="btns"><button class="ok" id="cx">Close</button></div>`); $('#cx').onclick = closeSheet; return; }
    return needTool('Take the black pen');
  }
});
async function saveYearPhoto(data, y){
  const key = `${y}-anno`;
  await kvSet('p:'+key, await enc(data)); S.photoCache[key] = data;
  year(y).fotoAnno = 'upload'; saveYear(y); renderAll(); toast('Photo saved');
}


// ---------- scrivania (fase 5) ----------
// La foto (1520×2688) copre lo schermo; le zone da toccare e le etichette sono in px della foto.
function deskFit(){ $('#dsCam').style.setProperty('--k', Math.max(innerWidth/1520, innerHeight/2688)); }
addEventListener('resize', () => { if (S.view==='desk' || NB.open){ deskFit(); NB.pts = null; } });
// etichette: la scritta si rimpicciolisce se è più larga dell'etichetta (es. "September")
const DS_LABELS = {dsYear:{size:104, max:300}, dsMonth:{size:57, max:236}}; // larghezza utile dell'etichetta, px del ritaglio
function deskLabels(d = new Date()){
  $('#dsYear').textContent = d.getFullYear(); $('#dsMonth').textContent = MESI[d.getMonth()];
  for (const [id, {size, max}] of Object.entries(DS_LABELS)){
    const el = $('#'+id); let z = size; el.style.fontSize = z+'px';
    const pad = () => el.offsetWidth - parseFloat(getComputedStyle(el).paddingLeft)*2;
    while (pad() > max && z > size*0.6){ z -= 2; el.style.fontSize = z+'px'; }
  }
}
document.fonts?.ready.then(() => { if (S.view==='desk') deskLabels(); });
// Entrata: ti siedi — la vista parte più vicina e alta e si assesta, il buio si dissolve
function deskIntro(){
  $('#dsWorld').animate([{transform:'translateY(-70px) scale(1.14)'},{transform:'translateY(0) scale(1)'}], {duration:2400, easing:'cubic-bezier(.16,1,.3,1)'});
  $('#dsDark').animate([{opacity:1},{opacity:0}], {duration:1400, easing:'cubic-bezier(.4,0,.2,1)', fill:'forwards'});
}
// Tocchi un quaderno: la vista si avvicina a quel quaderno e si apre il quaderno vero
let deskBusy = false;
$('#deskScene').addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b || deskBusy) return;
  deskBusy = true;
  nbOpen(b.dataset.go);
});
// ---------- quaderni che si aprono sulla scrivania (fase 5, dal prototipo prototypes/open/apertura.html) ----------
// I quattro quaderni chiusi sono ritagli della foto (#dsYearNb, #dsMonthNb, #dsHoekNb, #dsDreamsNb). Quando ne tocchi uno,
// al suo posto compare il quaderno 3D #nb (costruito già aperto, messo all'inizio dov'è il ritaglio) con le misure e i colori
// di quel quaderno: gli altri vicini vengono spinti via, il quaderno viene davanti, l'elastico si sfila, la copertina gira.
// Alla fine le pagine vere dell'app vengono messe sopra la carta del quaderno, nella stessa prospettiva.
// Misure: x, y, w, h, r = ritaglio sul tavolo; pw×ph = una pagina del quaderno aperto (stessa forma della copertina);
// cw×ch = una pagina dell'app (si rimpicciolisce senza deformarsi e sta al centro della pagina del quaderno); T = spessore;
// elX = dove passa l'elastico (px della pagina); push = dove vengono spinti gli altri quaderni.
const NB_CFG = {
  month:{el:'#dsMonthNb', x:935, y:1567, w:452.8, h:730.3, r:-0.0468, pw:480, ph:850, cw:600, ch:1062, T:40, elX:419, nbc:'#1d1916', img:'nb-month', lab:{size:62, left:51, top:30.5}},
  year: {el:'#dsYearNb',  x:115, y:1280, w:747, h:1056, r:-0.0431, pw:581, ph:820, cw:700, ch:1368, T:40, elX:522, nbc:'#1d1916', img:'nb-year', lab:{size:83, left:49, top:34.5}},
  hoek: {el:'#dsHoekNb',  x:777, y:-68,  w:400, h:545,  r:-0.14,   pw:604, ph:820, cw:600, ch:1062, T:46, elX:537, nbc:'#3e1712', img:'nb-hoek'},
  sogni:{el:'#dsDreamsNb',x:1211,y:-130, w:371, h:548,  r:-0.09,   pw:557, ph:820, cw:600, ch:883,  T:42, elX:456, nbc:'#121a2a', img:'nb-dreams'},
};
const NB_PUSH = {year:'translate(-720px,390px) rotate(-14deg)', month:'translate(640px,330px) rotate(13deg)'};
const NB_BASE = {year:'rotate(-2.47deg)', month:'rotate(-.0468rad)'};
for (const c of Object.values(NB_CFG)){
  c.top = 1765 - c.ph/2;                       // centro del quaderno aperto sempre allo stesso punto
  c.s = c.ph/c.ch; c.sw = 2*c.pw/c.s;          // pagine dell'app rimpicciolite di s; doppia pagina larga sw (con i margini)
  // aperto deve stare tutto nello schermo: i quaderni più larghi del mensile si appoggiano un po' più piccoli (f)
  c.f = Math.min(1, 480*1.04/c.pw);
  c.end = `translate(0px,${c.ph*(1-c.f)/2}px) rotate(0rad) scale(${c.f},${c.f})`;
  c.start = `translate(${c.x-760 + c.w/2}px,${c.y-c.top + c.h/2}px) rotate(${c.r}rad) translate(${-c.w/2}px,${-c.h/2}px) scale(${c.w/(c.pw+14)},${c.h/(c.ph+22)})`;
}
const NB = {open:false, kind:'month', cfg:NB_CFG.month, anims:[], pts:null, segs:[], gen:0}; // gen: i timer di un'apertura/chiusura vecchia non fanno più niente
const NB_END = 4300; // tutte le animazioni finiscono insieme (così chiudendo si riavvolgono insieme)
// prepara il quaderno 3D per quel quaderno: misure, colori, copertina, elastico chiuso, posizione di partenza
function nbConfig(kind){
  const c = NB.cfg = NB_CFG[kind], nb = $('#nb'); NB.kind = kind;
  nb.style.setProperty('--pw', c.pw+'px'); nb.style.setProperty('--ph', c.ph+'px'); nb.style.setProperty('--nbc', c.nbc);
  nb.style.setProperty('--nbSW', c.sw+'px');
  nb.style.top = c.top+'px'; nb.style.transform = c.start;
  $('#nbBlockR').style.setProperty('--t', c.T+'px');
  $('#nbCover').style.transform = `translateZ(${c.T+4}px)`;
  $('#nbLeaf').style.transform = `translateZ(${c.T+2}px)`;
  $('#nbElx').style.transform = `translateZ(${c.T+6}px)`;
  $('#nbElE').style.left = (c.elX-13)+'px'; $('#nbElE').style.height = (c.T+6)+'px';
  $('#nbCoverImg').src = `assets/scene/${c.img}.webp`;
  const lab = $('#nbLab'); lab.hidden = !c.lab;
  if (c.lab){ lab.style.fontSize = c.lab.size+'px'; lab.style.left = c.lab.left+'%'; lab.style.top = c.lab.top+'%';
    lab.textContent = kind==='year' ? S.y : MESI[S.m]; }
  const {ks} = nbElFrames(); NB.segs.forEach((d,i) => d.style.transform = ks[i][0].transform);
}
// copia delle pagine vere (solo da guardare: niente id, niente tocchi) dentro la carta del quaderno 3D
const nbSpread = () => ({month: Z.spread===1 ? $('#sp1') : $('#sp0'), year:$('#sp2'), hoek:$('#sp3'), sogni:$('#sp4')})[NB.kind];
// side 'l' o 'r': si copia solo quella pagina (l'altra resta vuota), così il quaderno 3D resta leggero per Safari
function nbCopy(sp, side){
  const c = sp.cloneNode(true); c.removeAttribute('id'); c.hidden = false;
  c.children[side==='l' ? 1 : 0].replaceChildren();
  c.querySelectorAll('[id]').forEach(el => { if (el.id==='p0') el.classList.add('pg0'); if (el.id==='p1') el.classList.add('pg1'); el.removeAttribute('id'); });
  const h = sp.offsetHeight || NB.cfg.ch, k = NB.cfg.ph/h;   // stessa scala in larghezza e altezza: niente foto schiacciate
  c.style.setProperty('--nbSW', 2*NB.cfg.pw/k + 'px'); c.style.transform = `scale(${k})`; return c;
}
function nbPages(){ const sp = nbSpread(); PW.key = pwKey(); $('#nbPgL').replaceChildren(nbCopy(sp,'l')); $('#nbPgR').replaceChildren(nbCopy(sp,'r')); }
// Le copie sulla carta restano sotto le pagine vere: quando scrivi un dato Safari ridisegna le pagine vere (in prospettiva
// ci mette un attimo) e intanto si vede la copia sotto invece della carta vuota. La copia si aggiorna dopo, quando
// le pagine vere sono già ridisegnate (così non si vede mai il bianco). Il foglio che gira invece si svuota.
function nbFree(){ for (const el of document.querySelectorAll('#nbLeaf .nb-pg')) el.replaceChildren(); }
let nbSyncT = 0;
function nbSync(){
  clearTimeout(nbSyncT);
  nbSyncT = setTimeout(() => { if (PW.on) return nbSync(); if (nbOn() && !NB.turning && !document.body.classList.contains('nbAnim')) nbPages(); }, 1100);
}
// ---------- penna che scrive (v71) ----------
// Quaderno aperto sulla scrivania con una penna in mano: quando un dato cambia sulla pagina, la penna vera vola sulla
// pagina, lo scrive (il testo compare dietro la punta, riga per riga) e torna al suo posto; i pennarelli colorano la
// casella con due passate; la gomma strofina e la scritta sparisce. In tutto ~1,2 s.
// Come: la pagina vera resta invisibile (nbHold) e l'animazione si fa sulla COPIA sotto (nbPgL/nbPgR), confrontata
// con la pagina vera nuova: si sostituiscono nella copia solo i pezzi cambiati. Alla fine la pagina vera ricompare.
const PW = {on:false, gen:0, key:'', tapX:0, tapY:0, skip:0, case:null};
// Astuccio (v73): pennarelli del mood (m1..m5) e penne ✓/✗ (ok/no). [larghezza, altezza, punta x, punta y] del ritaglio
// in px della foto; escono dalla fessura della zip (CASE_SLIT) quando l'astuccio si apre (case-open.webp).
const CASE_TOOLS = {m1:[239,446,26,442], m2:[238,445,24,441], m3:[244,447,25,443], m4:[244,447,25,443], m5:[235,448,20,444], ok:[201,428,9,424], no:[196,418,9,414]};
const CASE_SLIT = [249, 683];
const PEN_TIP = {black:[8,480], green:[25,478], red:[18,481], eraser:[71,128]}; // punta nel ritaglio (px della foto)
const pwKey = () => [NB.kind, S.view, Z.spread, S.y, S.m, S.hkSpread, S.sgSpread].join();
function pwSig(el){
  let s = el.tagName + '|' + (el.hidden ? 'h' : '');
  for (const a of el.attributes){ if (a.name==='id' || a.name==='style') continue;
    s += '|' + a.name + '=' + (a.name==='class' ? a.value.replace(/\bpg[01]\b/g,'').trim() : a.value); }
  for (const n of el.childNodes) if (n.nodeType===3) s += '|' + n.data;
  return s;
}
// copia di un pezzo della pagina vera come fa nbCopy (niente id; le pagine #p0/#p1 tengono il loro stile)
function pwClone(n){ const c = n.cloneNode(true); for (const el of [c, ...c.querySelectorAll('[id]')]){ if (el.id==='p0') el.classList.add('pg0'); if (el.id==='p1') el.classList.add('pg1'); el.removeAttribute('id'); } return c; }
const pwTop = els => els.filter(e => !els.some(o => o!==e && o.contains(e)));
const pwPath = (el, root) => { const p = []; while (el && el!==root){ p.unshift([...el.parentNode.children].indexOf(el)); el = el.parentNode; } return p; };
const pwAt = (root, p) => p.reduce((e,i) => e?.children[i], root);
function pwRect(rs){ const l=Math.min(...rs.map(r=>r.left)), t=Math.min(...rs.map(r=>r.top)), r=Math.max(...rs.map(r=>r.right)), b=Math.max(...rs.map(r=>r.bottom)); return {left:l, top:t, right:r, bottom:b, width:r-l, height:b-t}; }
const pwNear = (rs) => { let bi = 0, bd = Infinity; rs.forEach((r,i) => { const dx = Math.max(r.left-PW.tapX, 0, PW.tapX-r.right), dy = Math.max(r.top-PW.tapY, 0, PW.tapY-r.bottom), d = dx*dx+dy*dy; if (d<bd){ bd=d; bi=i; } }); return bi; };
// cosa è cambiato in una pagina (side 0/1): coppie vecchio→nuovo da sostituire nella copia
function pwDiff(side){
  const real = nbSpread()?.children[side], copy = $(side ? '#nbPgR' : '#nbPgL').firstElementChild?.children[side];
  if (!real || !copy) return null;
  const A = [...copy.querySelectorAll('*')], B = [...real.querySelectorAll('*')];
  if (A.length===B.length){
    const ch = []; for (let i=0;i<A.length;i++) if (pwSig(A[i])!==pwSig(B[i])) ch.push(i);
    if (!ch.length) return null;
    const olds = pwTop(ch.map(i => A[i])), set = new Set(olds);
    return {pairs: ch.filter(i => set.has(A[i])).map(i => [A[i], B[i]])};
  }
  // elementi aggiunti o tolti: si sostituisce il più piccolo contenitore comune
  let p = 0; while (p<A.length && p<B.length && pwSig(A[p])===pwSig(B[p])) p++;
  let s = 0; while (s<A.length-p && s<B.length-p && pwSig(A[A.length-1-s])===pwSig(B[B.length-1-s])) s++;
  const nb = B.slice(p, B.length-s), na = A.slice(p, A.length-s);
  // contenitore comune (stesso percorso nella copia e nella pagina vera) che contiene tutti i pezzi tolti e aggiunti
  const ps = [...pwTop(nb).map(e => pwPath(e.parentNode, real)), ...pwTop(na).map(e => pwPath(e.parentNode, copy))];
  if (!ps.length) return null;
  const cp = ps.reduce((a, b) => { let n = 0; while (n<a.length && n<b.length && a[n]===b[n]) n++; return a.slice(0, n); });
  const lca = pwAt(real, cp), oldL = pwAt(copy, cp);
  if (!lca || !oldL || oldL.tagName!==lca.tagName) return {whole:true};
  return {pairs:[[oldL, lca]], inner: pwTop(nb).map(e => pwPath(e, lca)), olds: pwTop(na)};
}
function pwWatch(){
  if (!nbOn() || NB.turning || document.body.classList.contains('nbAnim')) return;
  if (pwKey()!==PW.key) return;   // le copie sono di un'altra doppia pagina
  if (PW.on) return;   // mentre la penna lavora, altri ritocchi della pagina (adattamenti, ecc.) li sistema nbSync alla fine
  const cs = PW.case && Date.now()-PW.case.at < 4000 ? PW.case.k : null, tool = cs || S.tool;
  if (!tool || Date.now()-PW.skip < 600 || !$('#nbPgL').firstElementChild) return;
  const ds = [0,1].map(pwDiff).filter(Boolean);
  if (!ds.length || ds.some(d => d.whole)) return;
  PW.case = null; pwRun(ds, tool);
}
setTimeout(() => new MutationObserver(() => pwWatch()).observe(spreads, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['class','hidden','src','d','points','cx','cy','r','x','y','width','height']}));
document.addEventListener('click', e => { if (e.target.closest?.('#book')) { PW.tapX = e.clientX; PW.tapY = e.clientY; } }, true);
// Posizioni: Safari sbaglia i rettangoli degli elementi in 3D (soprattutto da ingrandito). Si misura la pagina vera
// senza prospettiva (coordinate della doppia pagina) e si porta sullo schermo con la stessa prospettiva di nbFit.
function pwMap(){
  const r = sizer.getBoundingClientRect(), q = NB.pts.map(([x,y]) => [x*CAM.s + CAM.x - r.left, y*CAM.s + CAM.y - r.top]);
  const [a,d,,g, b,e,,hh, , , , , c,f] = homography(spreadW(), spreads.offsetHeight, q);
  return (x, y) => { const w = g*x + hh*y + 1; return [(a*x + b*y + c)/w + r.left, (d*x + e*y + f)/w + r.top]; };
}
function pwScreenBox(L, map){ const P = [[L.left,L.top],[L.right,L.top],[L.right,L.bottom],[L.left,L.bottom]].map(([x,y]) => map(x,y));
  return pwRect(P.map(([x,y]) => ({left:x, right:x, top:y, bottom:y}))); }
// posizione di layout (senza trasformazioni) di un elemento della copia rispetto alla sua radice
function pwOff(el, root){
  while (el && !(el instanceof HTMLElement)) el = el.parentElement;
  const abs = e => { let x = 0, y = 0; while (e){ x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return [x, y]; };
  const [x, y] = abs(el), [rx, ry] = abs(root);
  return {left:x-rx, top:y-ry, right:x-rx+el.offsetWidth, bottom:y-ry+el.offsetHeight, width:el.offsetWidth, height:el.offsetHeight};
}
function pwRun(ds, tool){
  const gen = ++PW.gen, fromCase = !!CASE_TOOLS[tool];
  // nella copia: i pezzi nuovi (nascosti dove la penna deve ancora passare) al posto dei vecchi
  const items = [];   // {el (nella copia), real (nella pagina vera)}
  const olds = [];
  for (const d of ds) for (const [o, n] of d.pairs){
    if (tool==='eraser'){ olds.push(...(d.olds || [o])); items.push({o, n}); continue; }
    const c = pwClone(n); o.replaceWith(c);
    const tgts = d.inner ? d.inner.map(p => [pwAt(c, p), pwAt(n, p)]).filter(x => x[0] && x[1]) : [[c, n]];
    tgts.forEach(([el, real]) => items.push({el, real}));
  }
  document.body.classList.add('nbHold'); clearTimeout(nbHoldT);
  PW.on = true;
  const pen = fromCase ? null : document.querySelector(`.ds-pen[data-tool="${tool}"]`), pn = pen?.querySelector('.pn');
  // misure senza prospettiva (coordinate della doppia pagina)
  const tr = spreads.style.transform; spreads.style.transform = 'none';
  const o0 = spreads.getBoundingClientRect(), loc = r => ({left:r.left-o0.left, top:r.top-o0.top, right:r.right-o0.left, bottom:r.bottom-o0.top, width:r.width, height:r.height});
  let map = pwMap(), main, rest, box, er, lines = [];
  if (tool==='eraser'){
    const sp = loc(nbSpread().getBoundingClientRect());
    box = pwRect(olds.map(e => { const r = pwOff(e, e.closest('#nbPgL,#nbPgR').firstElementChild);
      return {left:r.left+sp.left, top:r.top+sp.top, right:r.right+sp.left, bottom:r.bottom+sp.top}; }));
    main = olds; rest = [];
  } else {
    const ls = items.map(i => loc(i.real.getBoundingClientRect())), k = pwNear(ls.map(L => pwScreenBox(L, map)));
    main = [items[k].el]; rest = items.filter((_,i) => i!==k).map(i => i.el);
    const real = items[k].real; er = box = ls[k];
    const hasText = /\S/.test(real.textContent) && real.tagName!=='IMG' && !real.closest('svg');
    if (hasText){ const r = document.createRange(); r.selectNodeContents(real);
      const rs = [...r.getClientRects()].filter(q => q.width>1 && q.height>1).map(loc);
      for (const q of rs){ const L = lines.find(x => Math.abs(x.top-q.top) < q.height*.5);   // stessa riga
        if (L){ L.left = Math.min(L.left,q.left); L.right = Math.max(L.right,q.right); L.bottom = Math.max(L.bottom,q.bottom); } else lines.push({left:q.left,right:q.right,top:q.top,bottom:q.bottom}); }
      lines.sort((a,b) => a.top-b.top); }
    if (!lines.length) lines = [{left:box.left,right:box.right,top:box.top,bottom:box.top+box.height/2},{left:box.left,right:box.right,top:box.top+box.height/2,bottom:box.bottom}];
    lines = lines.slice(0, 8);
  }
  spreads.style.transform = tr;
  rest.forEach(e => e.style.visibility = 'hidden');
  // la penna che vola: stessa grandezza di quella sul tavolo (o di quelle nell'astuccio)
  let pr, sc, tx, ty, home, src;
  if (fromCase){
    const wr = $('#dsWorld').getBoundingClientRect(), k = wr.width/1520, [w,h,px,py] = CASE_TOOLS[tool];
    sc = k; [tx,ty] = [px,py]; pr = {width:w*k, height:h*k}; src = `assets/scene/tool-${tool}.webp`;
    home = [wr.left + (CASE_SLIT[0] + px - w/2)*k, wr.top + (CASE_SLIT[1] + py - h/2)*k];   // il centro dello strumento sulla fessura
  } else {
    pr = pn.getBoundingClientRect(); sc = pr.width / parseFloat(pn.style.width); [tx,ty] = PEN_TIP[tool]; src = pn.src;
    home = [pr.left + tx*sc, pr.top + ty*sc];
  }
  const fly = document.createElement('img'); fly.id = 'penFly'; fly.src = src; fly.alt = '';
  fly.style.width = pr.width+'px'; fly.style.height = pr.height+'px'; fly.style.filter = `drop-shadow(${22*sc}px ${32*sc}px ${16*sc}px rgba(0,0,0,.55))`;
  document.body.appendChild(fly); pen?.classList.add('fly');
  const caseImg = $('#dsCaseOpen');
  if (fromCase){ fly.style.opacity = '0'; caseImg.classList.add('on'); }
  const place = (x, y, rot=0) => fly.style.transform = `translate(${x - tx*sc}px,${y - ty*sc}px) rotate(${rot}deg)`;
  place(...home);
  const OPEN = fromCase ? 260 : 0, FLY = 260, WORK = 700, BACK = 260, T = OPEN+FLY+WORK+BACK, CLOSE = fromCase ? 240 : 0;
  const ease = q => q<.5 ? 2*q*q : 1-Math.pow(-2*q+2,2)/2;
  // percorso della punta mentre lavora (coordinate della doppia pagina, poi sullo schermo): p 0..1
  const total = lines.reduce((s,L) => s + (L.right-L.left), 0) || 1;
  const at = p => { let d = p*total;
    for (let i=0;i<lines.length;i++){ const L = lines[i], w = L.right-L.left; if (d <= w || i===lines.length-1) return {i, f: w ? Math.min(1, d/w) : 1}; d -= w; } };
  const pxs = pwScreenBox(box, map).width / (box.width || 1);   // px dello schermo per px della pagina
  const tipAt = (p, t) => {
    map = pwMap();   // segue anche lo zoom fatto mentre scrive
    if (tool==='eraser'){ const k = Math.sin(p*Math.PI*7), ax = Math.max(box.width*.42, pr.width*.22/pxs), ay = Math.max(box.height*.25, pr.width*.06/pxs);
      return map(box.left + box.width/2 + ax*k, box.top + box.height/2 + ay*Math.sin(p*Math.PI*2.5)); }
    const {i, f} = at(p), L = lines[i], h = L.bottom-L.top;
    return map(L.left + f*(L.right-L.left), L.bottom - h*.25 + Math.sin(t/22)*h*.12);
  };
  const el0 = main[0];
  const clip = p => {   // percentuali dentro il pezzo: righe già scritte intere, quella corrente fino alla punta
    const {i, f} = at(p), L = lines[i], W = er.width||1, H = er.height||1;
    const top = Math.max(0, (L.top-er.top)/H*100), bot = i===lines.length-1 ? 100 : Math.min(100, (lines[i+1].top-er.top)/H*100);
    const x = Math.min(100, Math.max(0, (L.left + f*(L.right-L.left) - er.left)/W*100 + 1));
    el0.style.clipPath = `polygon(0% 0%,100% 0%,100% ${top}%,${x}% ${top}%,${x}% ${bot}%,0% ${bot}%)`;
  };
  if (tool!=='eraser') clip(0);
  const start = tipAt(0, 0), t0 = performance.now();
  let done = false;
  const finish = PW.finish = () => {
    if (done) return; done = true; fly.remove(); pen?.classList.remove('fly'); caseImg.classList.remove('on');
    if (tool==='eraser') for (const {o, n} of items) o.replaceWith(pwClone(n));
    else { el0.style.clipPath = ''; rest.forEach(e => e.style.visibility = ''); }
    PW.on = false; PW.finish = null; nbRelease(); nbSync();
  };
  const frame = now => {
    if (done || gen!==PW.gen) return;
    if (!nbOn() || !NB.pts) return finish();   // il quaderno si è chiuso nel frattempo
    const t = now - t0 - OPEN;
    if (t < 0) return requestAnimationFrame(frame);   // l'astuccio si apre
    if (fromCase) fly.style.opacity = String(Math.min(1, t/(FLY*.45), Math.max(0, (T-OPEN-t)/(BACK*.45))));   // esce dalla fessura e ci rientra
    if (t < FLY){ const q = ease(t/FLY), lift = Math.sin(q*Math.PI)*40*sc*3;
      place(home[0] + (start[0]-home[0])*q, home[1] + (start[1]-home[1])*q - lift); }
    else if (t < FLY+WORK){ const p = (t-FLY)/WORK, [x,y] = tipAt(p, t); place(x, y);
      if (tool==='eraser') olds.forEach(e => e.style.opacity = String(Math.max(0, 1 - p*1.25)));
      else clip(p); }
    else if (t < T-OPEN){ if (tool!=='eraser') el0.style.clipPath = '';
      const q = ease((t-FLY-WORK)/BACK), end = tipAt(1, FLY+WORK), lift = Math.sin(q*Math.PI)*40*sc*3;
      place(end[0] + (home[0]-end[0])*q, end[1] + (home[1]-end[1])*q - lift); }
    else { if (fromCase && t < T-OPEN+CLOSE){ fly.style.opacity = '0'; caseImg.classList.remove('on'); return requestAnimationFrame(frame); } return finish(); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  setTimeout(finish, T + CLOSE + 600);   // per sicurezza (Safari a volte salta i fotogrammi)
}
// Elastico: 14 segmenti che seguono una curva; i fotogrammi si calcolano una volta per quaderno.
// Da chiuso (fotogramma 0) è teso sulla copertina, dove nella foto c'era l'elastico.
const NB_SEG = {N:14, SEG:100}, nbElCache = {};
function nbElFrames(){
  if (nbElCache[NB.kind]) return nbElCache[NB.kind];
  const c = NB.cfg, {N, SEG} = NB_SEG, X = c.elX, EDGE = c.pw + 12, H = c.ph + 22, Z0 = c.T + 6;
  const ks = NB.segs.map(() => []), kx = [], ke = [];
  const sm = v => v<=0 ? 0 : v>=1 ? 1 : v*v*(3-2*v), cl = v => Math.max(0, Math.min(1, v));
  for (let f=0; f<=60; f++){
    const ms = f/60*1500;
    let xt, xb, mx, my, z, tail = 1, wScale = 1;
    const lift = sm(cl(ms/150)), pull = sm(cl((ms-120)/480));
    const slideT = sm(cl((ms-250)/450)), slideB = sm(cl((ms-290)/450));
    mx = X + 8*lift + pull*(EDGE + 44 - X - 8);
    xb = X + slideB*(EDGE + 2 - X); xt = X + slideT*(EDGE + 2 - X);
    my = H/2 + (slideB - slideT)*90; z = Z0 + 7*lift;
    if (ms > 780){
      const q = cl((ms-780)/130), qi = q*q*q;
      let xs = EDGE + 44 - qi*41;
      if (ms > 910){ const t = ms - 910; xs = EDGE + 3 + 15*Math.exp(-t/80)*Math.cos(2*Math.PI*t/120); }
      xt = xb = mx = xs; my = H/2; z = Z0 + 7 - qi*(Z0 + 3); tail = 0; wScale = 1 - 0.8*qi;
    }
    const P0 = [xt, 0], P2 = [xb, H], C = [2*mx - (xt+xb)/2, 2*my - H/2];
    const at = t => [(1-t)*(1-t)*P0[0] + 2*(1-t)*t*C[0] + t*t*P2[0], (1-t)*(1-t)*P0[1] + 2*(1-t)*t*C[1] + t*t*P2[1]];
    for (let i=0;i<N;i++){
      const p = at(i/N), q2 = at((i+1)/N), dx = q2[0]-p[0], dy = q2[1]-p[1];
      ks[i].push({transform:`translate(${p[0]}px,${p[1]}px) rotate(${-Math.atan2(dx, dy)*180/Math.PI}deg) scale(${wScale},${(Math.hypot(dx, dy) + 1.5)/SEG})`});
    }
    kx.push({transform:`translateZ(${z}px)`});
    ke.push({transform:`translate(${xb - X}px,0) rotateX(-90deg)`, opacity:tail});
  }
  return nbElCache[NB.kind] = {ks, kx, ke};
}
for (let i=0;i<NB_SEG.N;i++){ const d = document.createElement('div'); d.className = 'elseg'; $('#nbElx').append(d); NB.segs.push(d); }
nbConfig('month');
// copertine già caricate e decodificate: aprendo Hoekédex o Dreams la copertina c'è subito (prima per un attimo era nera)
const NB_IMGS = Object.values(NB_CFG).map(c => { const i = new Image(); i.src = `assets/scene/${c.img}.webp`; i.decode?.().catch(() => {}); return i; });
function nbPlay(){
  const A = NB.anims = [], c = NB.cfg, k = NB.kind;
  const E = (el, kf, o) => { o = Object.assign({fill:'both', delay:0}, o); o.endDelay = NB_END - o.delay - o.duration; const a = el.animate(kf, o); A.push(a); return a; };
  // 0. il ritaglio sparisce e al suo posto c'è il quaderno 3D (identico)
  E($(c.el), [{visibility:'hidden'},{visibility:'hidden'}], {duration:NB_END});
  E($('#nb'), [{visibility:'visible'},{visibility:'visible'}], {duration:NB_END});
  // 1. i quaderni vicini (annuale e mensile, sono dove si apre) vengono spinti di lato: partono decisi, l'attrito li rallenta
  for (const o of ['year','month']) if (o!==k)
    E($(NB_CFG[o].el), [{transform:NB_BASE[o]},{transform:NB_PUSH[o]}], {duration:900, easing:'cubic-bezier(.25,.75,.35,1)'});
  // 2. il quaderno viene davanti a te, sul tavolo (da lontano un po' più lento)
  const far = k==='hoek' || k==='sogni';
  E($('#nb'), [{transform:c.start},{transform:c.end}], {duration:far ? 1150 : 1000, delay:far ? 150 : 250, easing:'cubic-bezier(.45,0,.25,1)'});
  // 3. l'elastico (ricerca "Elastico quaderno apertura 3D"): cucito nella copertina dietro, si sfila con il centro
  // che va a destra (curva "<"), gli estremi scivolano agli angoli (prima l'alto), poi scatta attorno al bordo destro
  // con un piccolo rimbalzo e resta in piedi contro il bordo della copertina dietro
  const EL = {duration:1500, delay:1200}, {ks, kx, ke} = nbElFrames();
  NB.segs.forEach((d,i) => E(d, ks[i], EL)); E($('#nbElx'), kx, EL); E($('#nbElE'), ke, EL);
  E($('#nbElStub'), [{opacity:0},{opacity:0,offset:.85},{opacity:1}], EL);
  // 4. la copertina gira attorno al dorso (lo scambio davanti/retro è fatto a mano: Safari non rispetta sempre backface-visibility)
  const C = {duration:1100, delay:2750}, Zc = c.T + 4;
  E($('#nbCover'), [{transform:`translateZ(${Zc}px) rotateY(0deg)`, easing:'cubic-bezier(.5,0,.9,.6)'},{transform:`translateZ(${Zc}px) rotateY(-95deg)`, offset:.5, easing:'cubic-bezier(.1,.4,.25,1)'},{transform:'translateZ(1px) rotateY(-180deg)'}], C);
  E($('#nbCover .back'), [{visibility:'visible'},{visibility:'visible',offset:.98},{visibility:'hidden'}], {duration:C.duration+250, delay:C.delay});
  E($('#nbCover .front'), [{opacity:1},{opacity:1,offset:.47},{opacity:0,offset:.4701},{opacity:0}], C);
  E($('#nbCover .back'), [{opacity:0},{opacity:0,offset:.47},{opacity:1,offset:.4701},{opacity:1}], C);
  E($('#nbCover .front .shade'), [{opacity:0},{opacity:.15,offset:.25},{opacity:.55,offset:.47}], C);
  E($('#nbCover .back .shade'), [{opacity:.6,offset:0},{opacity:.6,offset:.47},{opacity:.1,offset:.8},{opacity:0}], C);
  E($('#nbCast'), [{opacity:0},{opacity:.8,offset:.35},{opacity:.35,offset:.6},{opacity:0,offset:.85},{opacity:0}], C);
  E($('#nbLeft'), [{visibility:'hidden'},{visibility:'hidden',offset:.6},{visibility:'visible',offset:.6001},{visibility:'visible'}], C);
  // 5. niente fogli da sfogliare: appena la copertina è giù compare la pagina sinistra
  E($('#nbPgL'), [{opacity:0},{opacity:1}], {duration:250, delay:C.delay+C.duration});
  // la vista si avvicina un poco al quaderno aperto
  E($('#dsWorld'), [{transform:'scale(1)'},{transform:'scale(1)',offset:.3},{transform:'translateY(-30px) scale(1.03)'}], {duration:4100, easing:'cubic-bezier(.4,0,.2,1)'});
  // fine con un timer: su Safari a volte la promessa "finished" delle animazioni non arriva mai (l'app restava bloccata)
  return new Promise(r => setTimeout(r, NB_END + 60));
}
// Apri un quaderno: mensile (mese corrente, dall'inizio), annuale (anno corrente), Hoekédex (prima doppia pagina),
// Dreams (ultima doppia pagina scritta, dove c'è posto per il sogno nuovo).
function nbOpen(kind, at){
  const n = new Date();
  if (kind==='month'){ S.y = at?.y ?? n.getFullYear(); S.m = at?.m ?? n.getMonth(); Z.spread = 0; showSpreadReset(); }
  if (kind==='year') S.y = n.getFullYear();
  if (kind==='hoek') S.hkSpread = 0;
  if (kind==='sogni') S.sgSpread = 1e9;
  nbConfig(kind);
  NB.open = true; NB.pts = null; camSet(1, 0, 0); const g = ++NB.gen;
  $('#dsDark').getAnimations().forEach(a => a.cancel());
  document.body.classList.add('nbAnim');
  setView(kind);
  const cov = $('#nbCoverImg'), ready = cov.complete && cov.naturalWidth ? Promise.resolve() : (cov.decode ? cov.decode() : new Promise(r => cov.onload = r)).catch(() => {});
  ready.then(() => requestAnimationFrame(() => { if (g!==NB.gen) return; nbPages(); nbPlay().then(() => {
    if (!NB.open || g!==NB.gen) return;
    document.body.classList.remove('nbAnim'); deskBusy = false;
    layoutZoom(true);
    if (nbOn()) for (const el of [$('#app>.top'), $('#tabs'), $('#book'), $('#desk')]) el.animate([{opacity:0},{opacity:1}], {duration:350, easing:'ease-out'});
  }); }));
}
// Chiudere: le pagine vere tornano nella copia, tutto si riavvolge (più veloce)
function nbClose(){
  if (deskBusy) return; deskBusy = true;
  nbPages(); if (NB.cfg.lab) $('#nbLab').textContent = NB.kind==='year' ? S.y : MESI[S.m]; // si chiude il quaderno che guardavi
  NB.open = false; NB.pts = null; const g = ++NB.gen;
  setView('desk');
  spreads.style.transform = '';
  const back = () => { NB.anims.forEach(a => { a.playbackRate = 1.8; a.reverse(); });
    setTimeout(() => { if (g!==NB.gen) return; NB.anims.forEach(a => a.cancel()); NB.anims = []; deskBusy = false; deskLabels(); }, NB_END/1.8 + 80); };
  // se eri ingrandito, prima la vista torna indietro
  if (CAM.s > 1.001){ const sc = $('#deskScene'), from = sc.style.transform; camSet(1, 0, 0); sc.animate([{transform:from},{transform:'none'}], {duration:350, easing:'cubic-bezier(.3,0,.2,1)'}); setTimeout(back, 360); }
  else back();
}
// Senza animazione (es. blocco col PIN): il quaderno torna chiuso al suo posto
function nbReset(){ NB.gen++; NB.anims.forEach(a => a.cancel()); NB.anims = []; NB.open = false; NB.pts = null; NB.turning = false; camSet(1, 0, 0); document.body.classList.remove('desk3d','nbAnim','nbTurn'); spreads.style.transform = ''; deskBusy = false; }
// Zoom sul quaderno aperto: si ingrandisce tutta la scena insieme, come una foto (la pagina resta giù sul tavolo, in prospettiva)
const CAM = {s:1, x:0, y:0}, CAM_MAX = 4;
function camSet(s, x, y){
  s = Math.max(1, Math.min(CAM_MAX, s));
  CAM.s = s; CAM.x = Math.min(0, Math.max(innerWidth*(1-s), x)); CAM.y = Math.min(0, Math.max(innerHeight*(1-s), y));
  $('#deskScene').style.transform = s===1 && !CAM.x && !CAM.y ? '' : `translate(${CAM.x}px,${CAM.y}px) scale(${s})`;
  if (nbOn() && !document.body.classList.contains('nbAnim')) nbFit();
}
// Girare pagina sul quaderno aperto: un foglio vero gira sul dorso (avanti: da destra a sinistra; indietro: al contrario).
// change() cambia doppia pagina, mese o anno; le pagine vere si nascondono mentre gira e ricompaiono sopra la carta nuova.
function nbTurn(dir, change){
  if (NB.turning) return; NB.turning = true;
  const old = nbSpread(), oL = nbCopy(old,'l'), oR = nbCopy(old,'r');
  change();
  const nw = nbSpread(), nL = nbCopy(nw,'l'), nR = nbCopy(nw,'r');
  const leaf = $('#nbLeaf'), [front, back] = leaf.querySelectorAll('.nb-pg'), Zl = NB.cfg.T + 2;
  document.body.classList.add('nbTurn');
  if (dir > 0){ $('#nbPgR').replaceChildren(nR); $('#nbPgL').replaceChildren(oL); front.replaceChildren(oR); back.replaceChildren(nL); }
  else { $('#nbPgL').replaceChildren(nL); $('#nbPgR').replaceChildren(oR); front.replaceChildren(nR); back.replaceChildren(oL); }
  const T = {duration:750, fill:'both', direction: dir > 0 ? 'normal' : 'reverse'};
  const as = [
    leaf.animate([{transform:`translateZ(${Zl}px) rotateY(0deg)`, visibility:'visible', easing:'cubic-bezier(.45,0,.9,.7)'},{transform:`translateZ(${Zl+12}px) rotateY(-90deg)`, visibility:'visible', offset:.45, easing:'cubic-bezier(.1,.4,.3,1)'},{transform:'translateZ(4px) rotateY(-180deg)', visibility:'visible'}], T),
    leaf.querySelector('.front').animate([{opacity:1},{opacity:1,offset:.45},{opacity:0,offset:.4501},{opacity:0}], T),
    leaf.querySelector('.back').animate([{opacity:0},{opacity:0,offset:.45},{opacity:1,offset:.4501},{opacity:1}], T),
    leaf.querySelector('.front .shade').animate([{opacity:0},{opacity:.35,offset:.45}], T),
    leaf.querySelector('.back .shade').animate([{opacity:.45,offset:0},{opacity:.45,offset:.45},{opacity:0}], T),
  ];
  setTimeout(() => {
    as.forEach(a => a.cancel()); NB.turning = false;
    document.body.classList.remove('nbTurn'); layoutZoom(true); nbFree(); nbPages(); // copie della doppia pagina nuova (servono alla penna che scrive)
  }, 780);
}
const nbOn = () => NB.open && S.view===NB.kind;
// Dove stanno sullo schermo i 4 angoli della carta del quaderno aperto (li misura il browser, con la prospettiva)
function nbCorners(){
  const p = c => { const r = $(`#nb .nb-mk[data-c=${c}]`).getBoundingClientRect(); return [r.left, r.top]; };
  return [p('tl'), p('tr'), p('br'), p('bl')];
}
// Prospettiva che porta il rettangolo w×h sui 4 punti q (matrice CSS matrix3d)
function homography(w, h, q){
  const src = [[0,0],[w,0],[w,h],[0,h]], A = [], B = [];
  src.forEach(([x,y],i) => { const [X,Y] = q[i]; A.push([x,y,1,0,0,0,-X*x,-X*y]); B.push(X); A.push([0,0,0,x,y,1,-Y*x,-Y*y]); B.push(Y); });
  for (let c=0;c<8;c++){ let p=c; for (let r=c+1;r<8;r++) if (Math.abs(A[r][c])>Math.abs(A[p][c])) p=r; [A[c],A[p]]=[A[p],A[c]]; [B[c],B[p]]=[B[p],B[c]];
    for (let r=0;r<8;r++) if (r!==c){ const f=A[r][c]/A[c][c]; for (let k=c;k<8;k++) A[r][k]-=f*A[c][k]; B[r]-=f*B[c]; } }
  const [a,b,c,d,e,f,g,hh] = B.map((v,i)=>v/A[i][i]);
  return [a,d,0,g, b,e,0,hh, 0,0,1,0, c,f,0,1];
}
function showSpreadReset(){ $('#sp0').hidden = false; $('#sp1').hidden = true; document.querySelectorAll('#tabs button').forEach((b,j)=>b.classList.toggle('on', j===0)); }
// Indietro: dal quaderno alla scrivania (la scrivania riappare e si allontana un po')
function deskBack(){
  if (NB.open) return nbClose();
  setView('desk');
  $('#dsWorld').animate([{transform:'scale(1.08)'},{transform:'scale(1)'}], {duration:600, easing:'cubic-bezier(.2,.8,.2,1)'});
  $('#dsDark').animate([{opacity:.7},{opacity:0}], {duration:500, easing:'ease-out', fill:'forwards'});
}
$('#dsMenu').onclick = () => $('#menuBtn').click();
// ---------- mesi e pagine ----------
$('#prevM').onclick = () => { if (S.view==='hoek') return hoekTurn(-1); if (S.view==='sogni') return sgTurn(-1); if (nbOn() && S.view==='year') return nbTurn(-1, () => { S.y--; renderAll(); }); if (nbOn()) return nbTurn(-1, () => { if (--S.m < 0){ S.m=11; S.y--; } renderAll(); }); if (S.view==='year') S.y--; else if (--S.m < 0){ S.m=11; S.y--; } renderAll(); };
$('#nextM').onclick = () => { if (S.view==='hoek') return hoekTurn(1); if (S.view==='sogni') return sgTurn(1); if (nbOn() && S.view==='year') return nbTurn(1, () => { S.y++; renderAll(); }); if (nbOn()) return nbTurn(1, () => { if (++S.m > 11){ S.m=0; S.y++; } renderAll(); }); if (S.view==='year') S.y++; else if (++S.m > 11){ S.m=0; S.y++; } renderAll(); };
// La doppia pagina è disegnata a grandezza fissa (SPREAD_W) e rimpicciolita per stare nello schermo.
// Due dita: ingrandisci. Un dito: ti sposti. Quando non è ingrandita, scorri di lato per girare pagina.
const ZMAX = 3, spreadW = () => nbOn() ? NB.cfg.sw : S.view==='year' ? 1400 : 1200; // l'annuale è più largo; sulla scrivania con i margini del quaderno
const book = $('#book'), sizer = $('#sizer'), spreads = $('#spreads');
const Z = {s:1, fit:1, spread:0};
function applyZoom(){
  if (nbOn()) nbScale(); // prima la larghezza vera della doppia pagina (Hoekédex: dipende dall'altezza), poi le misure
  spreads.style.transform = `scale(${Z.s})`;
  spreads.style.width = spreadW() + 'px';
  sizer.style.width = spreadW()*Z.s + 'px';
  sizer.style.height = spreads.offsetHeight*Z.s + 'px';
  if (nbOn() && !document.body.classList.contains('nbAnim')) nbFit();
}
// Mensile sulla scrivania: le pagine vere stanno sulla carta del quaderno 3D (stessa prospettiva) e seguono lo zoom della scena.
// La pagina dell'app può essere più alta del previsto (es. Hoekédex con tante foto): la scala si ricalcola dall'altezza vera,
// uguale in larghezza e altezza, e la doppia pagina si allarga di conseguenza (margini più larghi, niente deformazioni).
function nbScale(){
  const h = nbSpread()?.offsetHeight, c = NB.cfg; if (!h) return;
  c.s = c.ph/h; c.sw = 2*c.pw/c.s; document.body.style.setProperty('--nbSW', c.sw+'px');
}
function nbFit(){
  nbScale(); spreads.style.width = spreadW() + 'px'; // il contenitore (e la luce .nb-light dentro) largo quanto la doppia pagina
  if (!NB.pts) NB.pts = nbCorners().map(([x,y]) => [(x - CAM.x)/CAM.s, (y - CAM.y)/CAM.s]); // angoli con la vista non ingrandita
  const r = sizer.getBoundingClientRect(), q = NB.pts.map(([x,y]) => [x*CAM.s + CAM.x - r.left, y*CAM.s + CAM.y - r.top]);
  spreads.style.transform = `matrix3d(${homography(spreadW(), spreads.offsetHeight, q).join(',')})`;
}
function layoutZoom(reset){
  if (!['month','year','hoek','sogni'].includes(S.view) || book.hidden) return;
  const was = Z.fit;
  Z.fit = Math.min(1.2, (book.clientWidth - 8) / spreadW());
  if (reset || Math.abs(Z.s - was) < 1e-3) Z.s = Z.fit; // se non era ingrandita resta "intera"
  Z.s = Math.max(Z.fit, Math.min(ZMAX, Z.s));
  applyZoom();
}
const zoomed = () => Z.s > Z.fit * 1.03;
function showSpread(i, dir){
  if (S.view!=='month' || i<0 || i>1 || i===Z.spread) return;
  if (nbOn() && !NB.inTurn){ NB.inTurn = true; nbTurn(dir, () => showSpread(i, dir)); NB.inTurn = false; return; }
  Z.spread = i;
  $('#sp0').hidden = i!==0; $('#sp1').hidden = i!==1;
  if (i===0){ fitP1(); refitSoon(); }
  document.querySelectorAll('#tabs button').forEach((b,j)=>b.classList.toggle('on', i===j));
  book.scrollTo(0,0);
  layoutZoom(true);
  if (nbOn()) return; // sulla scrivania gira il foglio vero
  spreads.classList.remove('turnL','turnR'); void spreads.offsetWidth;
  spreads.classList.add(dir>0 ? 'turnL' : 'turnR');
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) showSpread(+b.dataset.s, +b.dataset.s - Z.spread); });

let pinch = null, swipe = null;
const dist = (a,b) => Math.hypot(a.clientX-b.clientX, a.clientY-b.clientY);
book.addEventListener('touchstart', e => {
  if (nbOn()) return camTouch(e);
  if (e.touches.length===2){
    const [a,b] = e.touches, r = book.getBoundingClientRect();
    const mx = (a.clientX+b.clientX)/2 - r.left, my = (a.clientY+b.clientY)/2 - r.top;
    pinch = {d:dist(a,b), s:Z.s, cx:(book.scrollLeft+mx)/Z.s, cy:(book.scrollTop+my)/Z.s};
    swipe = null;
  } else if (e.touches.length===1 && !zoomed()){
    swipe = {x:e.touches[0].clientX, y:e.touches[0].clientY};
  }
}, {passive:true});
book.addEventListener('touchmove', e => {
  if (nbOn()) return camTouch(e);
  if (!pinch || e.touches.length!==2) return;
  e.preventDefault();
  const [a,b] = e.touches, r = book.getBoundingClientRect();
  const mx = (a.clientX+b.clientX)/2 - r.left, my = (a.clientY+b.clientY)/2 - r.top;
  Z.s = Math.max(Z.fit, Math.min(ZMAX, pinch.s * dist(a,b) / pinch.d));
  applyZoom();
  book.scrollLeft = pinch.cx*Z.s - mx; book.scrollTop = pinch.cy*Z.s - my;
}, {passive:false});
book.addEventListener('touchend', e => {
  if (nbOn()) return camTouch(e);
  if (pinch && e.touches.length<2){ pinch = null; if (Z.s < Z.fit*1.05){ Z.s = Z.fit; applyZoom(); } return; }
  if (swipe && e.changedTouches.length){
    const t = e.changedTouches[0], dx = t.clientX-swipe.x, dy = t.clientY-swipe.y;
    if (Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx)*0.6){
      if (S.view==='hoek') hoekTurn(dx<0 ? 1 : -1);
      else if (S.view==='sogni') sgTurn(dx<0 ? 1 : -1);
      else showSpread(Z.spread + (dx<0 ? 1 : -1), dx<0 ? 1 : -1);
    }
  }
  swipe = null;
});
// Sulla scrivania: due dita ingrandiscono tutta la scena (il punto tra le dita resta fermo), un dito sposta la vista
// quando sei ingrandito; non ingrandito, scorri di lato per girare pagina.
let camG = null;
function camTouch(e){
  const T = e.touches, mid = () => [(T[0].clientX+T[1].clientX)/2, (T[0].clientY+T[1].clientY)/2];
  if (e.type==='touchstart'){
    if (T.length===2){ const [mx,my] = mid(); camG = {pinch:true, d:dist(T[0],T[1]), s:CAM.s, wx:(mx-CAM.x)/CAM.s, wy:(my-CAM.y)/CAM.s}; }
    else if (T.length===1) camG = {pinch:false, x:T[0].clientX, y:T[0].clientY, cx:CAM.x, cy:CAM.y};
    return;
  }
  if (e.type==='touchmove'){
    if (!camG) return; e.preventDefault();
    if (camG.pinch && T.length===2){ const [mx,my] = mid(), s = Math.max(1, Math.min(CAM_MAX, camG.s*dist(T[0],T[1])/camG.d)); camSet(s, mx - camG.wx*s, my - camG.wy*s); }
    else if (!camG.pinch && T.length===1 && CAM.s > 1.02) camSet(CAM.s, camG.cx + T[0].clientX - camG.x, camG.cy + T[0].clientY - camG.y);
    return;
  }
  // fine del gesto
  if (camG?.pinch){ if (T.length<2){ camG = null; if (CAM.s < 1.06){ const sc = $('#deskScene'), from = sc.style.transform; camSet(1,0,0); if (from) sc.animate([{transform:from},{transform:'none'}], {duration:250, easing:'ease-out'}); } } return; }
  if (camG && !camG.pinch && CAM.s <= 1.02 && e.changedTouches.length){
    const t = e.changedTouches[0], dx = t.clientX-camG.x, dy = t.clientY-camG.y;
    if (Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx)*0.6){ const d = dx<0 ? 1 : -1;
      if (S.view==='hoek') hoekTurn(d); else if (S.view==='sogni') sgTurn(d); else if (S.view==='month') showSpread(Z.spread + d, d); }
  }
  camG = null;
}
// iPhone: niente zoom di sistema (lo gestiamo noi solo sul quaderno)
document.addEventListener('gesturestart', e => e.preventDefault());
window.addEventListener('resize', () => layoutZoom(true));
window.addEventListener('orientationchange', () => setTimeout(()=>layoutZoom(true), 300));


// ---------- menu: backup ----------
function ago(ts){ if (!ts) return 'never'; const d = Math.floor((Date.now()-ts)/86400000); return d===0 ? 'today' : d===1 ? 'yesterday' : `${d} days ago`; }
$('#menuBtn').onclick = () => {
  openSheet(`<h3>Menu</h3><div class="menu-list">
    <button id="mBackup">💾 Back up to Google Drive</button>
    <button id="mRestore">↩︎ Restore from a backup file</button>
    <button id="mDrive">☁️ Google Drive backup…</button>
    <button id="mLock">🔒 Lock now</button>
    <button id="mHoek">📕 Hoekédex</button>
    <button id="mSogni">🌙 Dream journal</button>
    <button id="mYear">📘 Yearly notebook</button>
    <button id="mStyle">🎨 Style</button>
    <button id="mOb">＋ Add monthly objective (${MESI[S.m]})</button>
    <button id="mYOb">＋ Add yearly objective (${S.y})</button>
    <button id="mPast">＋ Add past card (Hoekédex)</button></div>
    <p class="small">Last backup: ${ago(S.meta?.lastBackup)}. Automatic every Sunday at 22:00. The backup is encrypted: it only opens with your PIN.</p>
    <div class="btns"><button id="cx">Close</button></div>`);
  $('#cx').onclick = closeSheet;
  $('#mBackup').onclick = () => { if (driveReady() && drive().connected){ closeSheet(); driveBackup(true); } else driveSheet(); };
  $('#mRestore').onclick = () => { closeSheet(); startRestore(); };
  $('#mDrive').onclick = driveSheet;
  $('#mLock').onclick = showLock;
  $('#mHoek').onclick = () => { closeSheet(); S.hkSpread = 0; setView('hoek'); };
  $('#mYear').onclick = () => { closeSheet(); setView('year'); };
  $('#mStyle').onclick = themeSheet;
  $('#mPast').onclick = pastCardSheet;
  $('#mYOb').onclick = () => { const y = S.y; textSheet(`New objective — ${y}`, '', v => { if (v){ year(y).obiettivi.push({t:v, done:false}); saveYear(y); renderAll(); } }); };
  // obiettivo del mese che stai guardando nel mensile
  $('#mOb').onclick = () => { const k = mkey(S.y,S.m); textSheet(`New objective — ${MESI[S.m]} ${S.y}`, '', v => { if (v){ month(k).obiettivi.push({t:v, done:false}); save(k); renderAll(); } }); };
  $('#mSogni').onclick = () => { closeSheet(); S.sgSpread = 1e9; setView('sogni'); };
};
$('#backBtn').onclick = () => deskBack();
async function doBackup(){
  await expKey;
  let all; try{ all = await EXP.seal(await kvAll()); }catch(e){ return toast('Backup failed: ' + (e?.message || e)); }
  const data = {app:'journal', v:1, exported:Date.now(), records:all.filter(([k])=>k!=='meta'), meta:{salt:S.meta.salt, check:S.meta.check, created:S.meta.created}};
  const name = `journal-backup-${new Date().toISOString().slice(0,10)}.json`;
  const file = new File([JSON.stringify(data)], name, {type:'application/json'});
  try{
    if (navigator.canShare?.({files:[file]})){ pickingFile = true; await navigator.share({files:[file], title:name}); pickingFile = false; }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href), 5000); }
    S.meta.lastBackup = Date.now(); await kvSet('meta', S.meta);
    closeSheet(); toast('Backup ready. Choose Google Drive or "Save to Files"');
  }catch(err){
    pickingFile = false; if (err?.name==='AbortError') return;
    if (err?.name!=='NotAllowedError') return toast('Backup failed: ' + (err?.message || err));
    // con tante foto il file è lungo da preparare e iPhone vuole un tocco nuovo per aprire Condividi
    openSheet(`<h3>The backup file is ready</h3><div class="btns"><button id="cx">Cancel</button><button class="ok" id="shB">Save the file</button></div>`);
    $('#cx').onclick = closeSheet;
    $('#shB').onclick = async () => { pickingFile = true;
      try{ await navigator.share({files:[file], title:name}); S.meta.lastBackup = Date.now(); await kvSet('meta', S.meta); closeSheet(); toast('Backup saved'); }
      catch(e){ if (e?.name!=='AbortError') toast('Backup failed: ' + (e?.message || e)); } finally{ pickingFile = false; } };
  }
}
function startRestore(){ pickingFile = true; $('#fileBackup').value=''; $('#fileBackup').click(); }
$('#restoreBtn').onclick = startRestore;
// sulla schermata del PIN: con dati → backup su Drive; telefono nuovo (nessun dato) → ripristino da Drive
$('#driveLockBtn').onclick = () => { if (S.meta) driveBackup(true); else if (window.confirm('Restore your journal from the backup on Google Drive?')) driveRestore(); };
$('#fileBackup').addEventListener('change', async () => {
  pickingFile = false;
  const f = $('#fileBackup').files[0]; if (!f) return;
  let data; try{ data = JSON.parse(await f.text()); }catch{ return toast('Invalid backup file'); }
  if (data?.app!=='journal' || !data.meta?.salt) return toast('This is not a Journal backup');
  if (!window.confirm('Restoring replaces ALL the data on this phone with the backup. Continue?')) return;
  await restoreData(data);
});
let restoring = false; // un ripristino a metà perderebbe dei dati: la freccia indietro lo aspetta
async function restoreData(data){
  if (data?.app!=='journal' || !data.meta?.salt) return toast('This is not a Journal backup');
  restoring = true;
  try{
    await kvClear();
    for (const [k,v] of data.records) await kvSet(k, v);
    await kvSet('meta', {...data.meta, lastBackup:data.exported});
  } finally { restoring = false; }
  toast('Backup restored. Enter the backup PIN');
  showLock();
}

// ---------- backup su Google Drive ----------
// L'app si collega a Drive con il permesso "drive.file": vede solo i file che crea lei.
// Il file di backup contiene i record già cifrati col PIN, quindi si può caricare anche prima dello sblocco.
// Ogni backup (automatico o manuale) carica il file nuovo e poi cancella i vecchi: su Drive resta solo il più recente.
// Automatico: alla prima apertura dopo domenica alle 22:00 (iOS non lascia svegliare un'app web chiusa);
// se l'app è aperta in quel momento, parte alle 22:00.
const GOOGLE_CLIENT_ID = '555083477313-0sdehohte96eh4nlc6239v6q9i4rsqj9.apps.googleusercontent.com'; // ID client OAuth (Google Cloud → Credenziali → "Applicazione web"). Non è un segreto.
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_NAME = 'Journal backup.json';
const LS = { get(k){ try{ return JSON.parse(localStorage.getItem('jr.'+k)); }catch{ return null; } }, set(k,v){ try{ localStorage.setItem('jr.'+k, JSON.stringify(v)); }catch{} } };
const drive = () => LS.get('drive') || {};               // {connected, last, token, exp}
const setDrive = patch => LS.set('drive', {...drive(), ...patch});
const driveReady = () => !!GOOGLE_CLIENT_ID;
const tokenOk = () => { const d = drive(); return d.token && d.exp > Date.now() + 60000; };
function lastSunday22(now = new Date()){
  const t = new Date(now); t.setHours(22,0,0,0); t.setDate(t.getDate() - t.getDay()); // domenica di questa settimana
  if (t > now) t.setDate(t.getDate() - 7);
  return t.getTime();
}
const weeklyDue = () => driveReady() && drive().connected && (drive().last||0) < lastSunday22();
// tentativo silenzioso già fatto questa settimana? (su iPhone spesso fallisce: niente secondo giro, sennò l'app si ricarica all'infinito)
const silentTried = () => drive().silentWeek === lastSunday22();

async function buildBackup(){
  await expKey;
  const raw = await kvAll(), meta = raw.find(([k]) => k==='meta')?.[1];
  if (!meta) throw new Error('nothing to back up yet');
  const all = await EXP.seal(raw); // le spese sul telefono sono in chiaro: nel file vanno cifrate
  return {app:'journal', v:1, exported:Date.now(), records:all.filter(([k])=>k!=='meta'), meta:{salt:meta.salt, check:meta.check, created:meta.created}};
}
// login Google: si va alla pagina di Google e si torna qui con il permesso (dopo il primo "Consenti" è quasi istantaneo)
function driveAuth(silent, then){
  const st = Math.random().toString(36).slice(2);
  try{ sessionStorage.setItem('jr.oauth', JSON.stringify({st, then, silent})); }catch{}
  if (silent) setDrive({silentWeek: lastSunday22()});
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({client_id:GOOGLE_CLIENT_ID, redirect_uri:new URL('./', location.href).href.split(/[?#]/)[0], response_type:'token',
    scope:DRIVE_SCOPE, include_granted_scopes:'true', state:st, ...(silent ? {prompt:'none'} : {})});
  location.href = u.toString();
}
async function gapi(url, opts={}){
  // con poca rete la richiesta può restare appesa per sempre: si ferma da sola dopo 30 secondi
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 30000);
  let r;
  try{ r = await fetch(url, {...opts, signal:ac.signal, headers:{Authorization:'Bearer '+drive().token, ...(opts.headers||{})}}); }
  catch{ throw new Error(ac.signal.aborted ? 'Google did not answer' : 'no connection'); }
  finally{ clearTimeout(t); }
  if (r.status===401){ setDrive({token:null, exp:0}); throw new Error('auth'); }
  if (!r.ok) throw new Error('Drive ' + r.status);
  return r;
}
// Manda il file e dice a che punto è (con le foto sono decine di MB: può volerci qualche minuto).
// Si ferma solo se per un minuto intero non passa più niente.
function drivePut(url, body, onPct){
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest(); let t;
    const alive = () => { clearTimeout(t); t = setTimeout(() => x.abort(), 60000); };
    x.open('PUT', url); x.setRequestHeader('Authorization', 'Bearer '+drive().token); x.setRequestHeader('Content-Type', 'application/json');
    x.upload.onprogress = e => { alive(); if (e.lengthComputable) onPct?.(Math.floor(e.loaded/e.total*100)); };
    x.onload = () => { if (x.status===401){ setDrive({token:null, exp:0}); return rej(new Error('auth')); }
      if (x.status<200 || x.status>=300) return rej(new Error('Drive ' + x.status));
      try{ res(JSON.parse(x.responseText)); }catch(e){ rej(e); } };
    x.onerror = () => rej(new Error('no connection')); x.onabort = () => rej(new Error('the connection stopped'));
    x.onloadend = () => clearTimeout(t);
    alive(); x.send(new Blob([body], {type:'application/json'}));
  });
}
// cartella "Journal" su Drive (creata dall'app; la ritrova anche se la rinomini o la sposti)
const DRIVE_FOLDER = 'Journal';
async function driveFolder(){
  const q = "appProperties has { key='journal' and value='folder' } and mimeType='application/vnd.google-apps.folder' and trashed=false";
  const found = await (await gapi('https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(q) + '&fields=files(id)')).json();
  if (found.files?.[0]) return found.files[0].id;
  const r = await gapi('https://www.googleapis.com/drive/v3/files?fields=id', {method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:DRIVE_FOLDER, mimeType:'application/vnd.google-apps.folder', appProperties:{journal:'folder'}})});
  return (await r.json()).id;
}
async function driveUpload(onPct){
  const body = JSON.stringify(await buildBackup());
  const folder = await driveFolder();
  // caricamento "resumable": funziona anche con tante foto (file grandi)
  const start = await gapi('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {method:'POST',
    headers:{'Content-Type':'application/json; charset=UTF-8', 'X-Upload-Content-Type':'application/json'},
    body:JSON.stringify({name:DRIVE_NAME, mimeType:'application/json', parents:[folder], appProperties:{journal:'backup'}})});
  const {id} = await drivePut(start.headers.get('Location'), body, onPct);
  // cancella i backup precedenti (solo quelli creati dall'app)
  const list = await (await gapi("https://www.googleapis.com/drive/v3/files?q=" + encodeURIComponent("appProperties has { key='journal' and value='backup' } and trashed=false") + "&fields=files(id)")).json();
  for (const f of list.files||[]) if (f.id!==id) await gapi('https://www.googleapis.com/drive/v3/files/'+f.id, {method:'DELETE'}).catch(()=>{});
  const now = Date.now(); setDrive({last:now});
  try{ const m = await kvGet('meta'); if (m){ m.lastBackup = now; await kvSet('meta', m); if (S.meta) S.meta.lastBackup = now; } }catch{}
}
let driveBusy = false;
async function driveBackup(manual, stay){ // stay = non aprire mai la pagina di Google
  if (!driveReady()) return;
  if (driveBusy){ if (manual) toast('Backup in progress. Keep the app open', null, true); return; }
  if (!tokenOk()){
    if (!manual && silentTried()) return lockMsg('Weekly backup: tap "Back up to Drive" below');
    return driveAuth(!manual, manual ? 'manual' : 'weekly');
  }
  driveBusy = true;
  if (manual) toast('Saving to Google Drive…', null, true); // resta finché non finisce
  try{ await driveUpload(manual ? n => toast(`Saving to Google Drive… ${n}%`, null, true) : null); toast(manual ? 'Backup saved to Google Drive' : 'Weekly backup saved to Google Drive'); }
  catch(e){ if (e.message==='auth' && !stay && (manual || !silentTried())) return driveAuth(!manual, manual ? 'manual' : 'weekly'); toast('Drive backup failed: ' + e.message); }
  finally{ driveBusy = false; }
}
async function driveRestore(){
  if (!tokenOk()) return driveAuth(false, 'restore');
  try{
    const list = await (await gapi("https://www.googleapis.com/drive/v3/files?q=" + encodeURIComponent("appProperties has { key='journal' and value='backup' } and trashed=false") + "&orderBy=createdTime desc&fields=files(id,createdTime)")).json();
    const f = list.files?.[0]; if (!f) return toast('No backup on Google Drive');
    const data = await (await gapi('https://www.googleapis.com/drive/v3/files/'+f.id+'?alt=media')).json();
    await restoreData(data);
  }catch(e){ toast('Restore from Drive failed: ' + e.message); }
}
// ritorno dalla pagina di Google
function driveOnLoad(){
  if (!location.hash.includes('state=')) return null;
  const h = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  let pend = null; try{ pend = JSON.parse(sessionStorage.getItem('jr.oauth')); sessionStorage.removeItem('jr.oauth'); }catch{}
  if (!pend || pend.st !== h.get('state')) return null;
  if (h.get('access_token')){ setDrive({connected:true, token:h.get('access_token'), exp:Date.now() + (+h.get('expires_in')||3600)*1000}); return pend.then; }
  if (pend.silent) setTimeout(() => lockMsg('Weekly backup: tap "Back up to Drive" below'), 50);
  else toast('Google Drive: access not given');
  return null;
}
// controllo ogni minuto mentre l'app è aperta (domenica alle 22:00)
setInterval(() => { if (weeklyDue() && tokenOk()) driveBackup(false); }, 60000);
function driveSheet(){
  const d = drive();
  openSheet(`<h3>Google Drive backup</h3>
    ${!driveReady() ? '<p class="small">Not set up yet: the Google Client ID is missing in the app.</p>' : ''}
    <p class="small">${d.connected ? '✓ Connected.' : 'Not connected.'} Last backup on Drive: ${ago(d.last)}.<br>Every Sunday at 22:00 (or the first time you open the app after) the backup goes to Drive by itself and replaces the previous one. It is encrypted: it only opens with your PIN.</p>
    <div class="menu-list">
      <button id="dNow" ${driveReady() ? '' : 'disabled'}>☁️ Back up to Drive now</button>
      <button id="dRest" ${driveReady() ? '' : 'disabled'}>↩︎ Restore from Drive</button>
      <button id="dFile">📄 Save a copy as a file</button></div>
    <div class="btns"><button id="cx">Close</button></div>`);
  $('#cx').onclick = closeSheet;
  $('#dNow').onclick = () => { closeSheet(); driveBackup(true); };
  $('#dRest').onclick = () => { if (window.confirm('Restoring replaces ALL the data on this phone with the backup on Drive. Continue?')){ closeSheet(); driveRestore(); } };
  $('#dFile').onclick = doBackup;
}

// ---------- errori visibili (per capire subito cosa non va sull'iPhone) ----------
const showErr = m => { if (!$('#lock').hidden) lockMsg('Error: ' + m); else toast('Error: ' + m); };
window.addEventListener('error', e => showErr(e.message));
window.addEventListener('unhandledrejection', e => showErr(e.reason?.message || String(e.reason)));

// ---------- avvio ----------
if ($('.lock-back')) EXP.exit($('.lock-back'), quiet, () => restoring ? 60000 : 2000);
renderKeypad();
showLock().then(() => {
  const then = driveOnLoad();
  if (driveReady()){ $('#driveLockBtn').hidden = false; $('#driveLockBtn').textContent = S.meta ? 'Back up to Google Drive' : 'Restore from Google Drive'; }
  if (then==='manual' || then==='weekly') driveBackup(then==='manual');
  else if (then==='restore') driveRestore();
  else if (weeklyDue()) driveBackup(false);
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
}
