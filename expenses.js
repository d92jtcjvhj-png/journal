/* Expenses: segna le spese e fa i resoconti. Senza PIN. I dati stanno in exp.js, da dove li legge anche il Journal. */
'use strict';
{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WD = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MAX = 9999999; // 99.999,99 €
const pad = n => String(n).padStart(2,'0');
const iso = (y,m,d) => `${y}-${pad(m+1)}-${pad(d)}`;
const today = () => { const n = new Date(); return iso(n.getFullYear(), n.getMonth(), n.getDate()); };
const parts = d => { const [y,m,g] = d.split('-').map(Number); return {y, m:m-1, d:g}; };
const shift = (d, n) => { const p = parts(d), x = new Date(p.y, p.m, p.d+n); return iso(x.getFullYear(), x.getMonth(), x.getDate()); };
const daysIn = (y,m) => new Date(y, m+1, 0).getDate();
const num = c => { const [i,f] = (c/100).toFixed(2).split('.'); return i.replace(/\B(?=(\d{3})+$)/g,'.') + ',' + f; };
const eur = c => num(c) + '\u00a0€';
const sum = a => a.reduce((t,x) => t+x.c, 0);
const dayName = (d, long) => { const t = today(), p = parts(d); const s = `${p.d} ${MON[p.m].slice(0,3)}${p.y !== parts(t).y ? ' '+p.y : ''}`;
  if (d === t) return long ? `Today, ${s}` : 'Today'; if (d === shift(t,-1)) return long ? `Yesterday, ${s}` : 'Yesterday';
  return `${WD[new Date(p.y,p.m,p.d).getDay()]}, ${s}`; };
// "12,50" "1.234,56" "12.5" "1.234" → centesimi; null se non è un importo
function cents(s){
  s = s.replace(/[\s€]/g,'');
  if (s.includes(',')) s = s.replace(/\./g,'').replace(',','.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g,'');
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(s)) return null;
  const c = Math.round(parseFloat(s)*100); return c > 0 && c <= MAX ? c : null;
}
const NOTE = '<svg class="ic" viewBox="0 0 24 24" role="img" aria-label="Has a note"><path d="M5 6h14M5 12h14M5 18h8"/></svg>';
const CH = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PREV = CH('M15 5l-7 7 7 7'), NEXT = CH('M9 5l7 7-7 7'), X = CH('M6 6l12 12M18 6L6 18');

let rec = {cats:[], items:[], mig:1};
let loaded = false, broken = false; // broken = le spese non si leggono
const S = {v:'0', date:null, note:'', last:null, lastAt:0, tab:'add', p:'month', d:today(), y:0, m:0};
async function write(fn){ rec = await EXP.change(fn); loaded = true; broken = false; }

// ---------- aggiungi ----------
function drawAmount(){
  const [i,f] = S.v.split(','), t = i.replace(/\B(?=(\d{3})+$)/g,'.') + (f != null ? ','+f : '');
  const o = $('#amount'); o.textContent = t + '\u00a0€'; o.className = t.length > 8 ? 's' : t.length > 6 ? 'm' : '';
}
let underT, underH;
function under(msg){
  clearTimeout(underT); const u = $('#under'), stay = !msg && broken;
  if (stay) msg = "Can't read expenses. Reopen the app"; // questo resta finché non si riesce a leggere
  const h = msg ? `<span>${esc(msg)}</span>` : S.last ? `<span>${esc(eur(S.last.c))} saved in ${esc(S.last.cat)}</span><button class="act" id="undo">Undo</button>`
    : `<button id="note">${S.note ? esc(S.note) : 'Add a note'}</button>`;
  if (h !== underH) u.innerHTML = underH = h; // solo se cambia, sennò VoiceOver lo rilegge a ogni tasto
  if (!stay && (msg || S.last)) underT = setTimeout(() => { S.last = null; drawCats(); under(); }, msg ? 2200 : 6000);
}
$('#under').onclick = e => { const b = e.target.closest('button'); if (b) b.id === 'undo' ? undoAdd() : noteSheet(); };
function press(k){
  newDay(); S.lastAt = 0; // un tasto premuto vuol dire un'altra spesa: la categoria si può ritoccare subito
  if (S.last){ S.last = null; drawCats(); }
  let v = S.v; const f = v.split(',')[1];
  if (k === 'del') v = v.length > 1 ? v.slice(0,-1) : '0';
  else if (k === ','){ if (f == null) v += ','; }
  else if (f != null ? f.length < 2 : v.length < 5) v = v === '0' ? k : v + k;
  S.v = v; drawAmount(); under();
}
function drawKeys(){
  $('#keys').innerHTML = ['1','2','3','4','5','6','7','8','9',',','0','del'].map(k => `<button data-k="${k}"${k===',' ? ' aria-label="Comma"' : k==='del' ? ' aria-label="Delete"' : ''}>${
    k==='del' ? CH('M9 6h11v12H9l-6-6zM12 9.5l5 5M17 9.5l-5 5') : k}</button>`).join('');
  // al tocco, non al rilascio: con due pollici veloci Safari perde qualche "click". Il click resta per tastiera e VoiceOver:
  // ogni tocco lascia qui il suo tasto, e il click che arriva dopo (anche in ritardo, anche mescolato) lo ritira e non scrive niente
  const K = $('#keys'); let due = [];
  K.onpointerdown = e => { const b = e.target.closest('button'); if (!b || e.button) return; due.push({k:b.dataset.k, id:e.pointerId, up:0}); b.classList.add('on'); press(b.dataset.k); };
  for (const t of ['pointerup','pointercancel','pointerout']) K.addEventListener(t, e => e.target.closest('button')?.classList.remove('on'));
  addEventListener('pointerup', e => { const p = due.find(p => !p.up && p.id === e.pointerId); if (p) p.up = Date.now(); });
  addEventListener('pointercancel', e => { due = due.filter(p => p.up || p.id !== e.pointerId); });
  K.onclick = e => {
    const k = e.target.closest('button')?.dataset.k; if (!k) return;
    due = due.filter(p => !p.up || Date.now()-p.up < 1500);
    const i = due.findIndex(p => p.k === k); if (i < 0) press(k); else due.splice(i, 1);
  };
}
function drawCats(){
  $('#cats').innerHTML = rec.cats.map((c,i) => `<button data-i="${i}" class="${S.last?.cat === c ? 'done' : ''}"><span>${esc(c)}</span></button>`).join('') + '<button class="new"><span>+ New</span></button>';
  more();
}
// la sfumatura in fondo alle categorie c'è solo se ce ne sono altre sotto
const more = () => { const c = $('#cats'); c.classList.toggle('more', c.scrollHeight - c.clientHeight - c.scrollTop > 2); };
$('#cats').onscroll = more; addEventListener('resize', more); document.fonts?.ready.then(more);
$('#cats').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('new')) return catsSheet();
  saveIn(rec.cats[+b.dataset.i]);
};
let saving = false;
async function saveIn(cat){
  if (saving || Date.now()-S.lastAt < 600) return; // doppio tocco
  const c = cents(S.v); if (!c) return S.last ? undefined : under('Type the amount first'); // appena salvata: "Undo" resta lì
  saving = true; newDay();
  const x = {id:crypto.randomUUID(), c, cat, d:S.date || today(), n:S.note, t:Date.now()}, v = S.v;
  try {
    await write(r => { r.items.push(x); });
    hideToast(); S.last = {...x, v}; S.lastAt = Date.now(); S.v = '0'; S.note = '';
    drawAmount(); drawCats(); under();
  } catch { under('Not saved. Tap the category again'); }
  finally { saving = false; }
}
async function undoAdd(){
  const l = S.last; if (!l) return;
  try { await write(r => { r.items = r.items.filter(x => x.id !== l.id); }); } catch { return under('Not undone. Delete it from Recap'); }
  S.last = null; S.lastAt = 0; S.v = l.v; S.note = l.n; drawAmount(); drawCats(); under();
}
function drawDate(){
  const t = today(), i = $('#date'); if (S.date >= t) S.date = null;
  const d = S.date || t;
  i.max = t; i.value = d; $('#dateText').textContent = dayName(d, true); $('#dateChip').classList.toggle('past', d !== t);
}
$('#date').onchange = e => { const v = e.target.value; S.date = v && v < today() ? v : null; drawDate(); };
$('#date').onclick = e => { try { e.target.showPicker?.(); } catch {} };

// mezzanotte con l'app aperta: la data scritta in alto e quella salvata sono sempre la stessa
let seen = today();
function newDay(){ if (seen === today()) return; seen = today(); drawDate(); if (S.tab === 'recap') drawRecap(); }
setInterval(newDay, 5000);

// ---------- fogli ----------
const dlg = $('#dlg');
function sheet(html, focus){
  dlg.onclose = null; dlg.innerHTML = html; if (!dlg.open) dlg.showModal();
  const x = $('#cx'); if (x) x.onclick = close;
  dlg.scrollTop = 0; (focus ? $(focus) : dlg.querySelector('h2'))?.focus({preventScroll:true});
}
const close = () => dlg.close();
let downOut = false;
dlg.addEventListener('pointerdown', e => { const r = dlg.getBoundingClientRect(); downOut = e.target === dlg && e.clientY < r.top; });
dlg.addEventListener('click', e => { if (downOut && e.target === dlg) close(); downOut = false; });
const title = (t, of) => `<div class="ttl"><h2 id="dlgT" tabindex="-1">${esc(t)}</h2><button type="button" class="icon" id="cx" aria-label="Close">${X}</button></div>${of ? `<p class="of">${of}</p>` : ''}`;
// errore in un foglio; se è colpa di un campo lo segna e ci porta il cursore
function bad(msg, field){
  $('#er').textContent = msg; if (!field) return;
  const f = $(field); f.setAttribute('aria-invalid', 'true'); f.setAttribute('aria-describedby', 'er'); f.focus();
  f.oninput = () => { f.removeAttribute('aria-invalid'); $('#er').textContent = ''; };
}
const focusOn = s => $(s)?.focus({preventScroll:true});
// dopo un tocco il fuoco torna al suo posto senza disegnare il bordo: quello serve solo a chi usa la tastiera
const root = document.documentElement;
addEventListener('pointerdown', () => root.classList.add('tap'), true);
addEventListener('keydown', e => { if (/^(Tab|Arrow)/.test(e.key)) root.classList.remove('tap'); }, true);
// la tastiera dell'iPhone copre il fondo dello schermo: il foglio sale sopra
if (window.visualViewport){
  const kb = () => { const v = visualViewport, h = v.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)); dlg.style.setProperty('--kb', (h > 60 ? h : 0) + 'px'); dlg.classList.toggle('kb', h > 60); };
  visualViewport.addEventListener('resize', kb); visualViewport.addEventListener('scroll', kb);
}

function noteSheet(){
  sheet(`<form id="fm"><div class="ttl"><h2 id="dlgT" tabindex="-1">Note</h2></div><label class="f">Shown when you open the expense<input id="n" maxlength="200" autocomplete="off" enterkeyhint="done" value="${esc(S.note)}"></label>
    <div class="btns" style="margin-top:20px"><button type="button" id="cx">Cancel</button><button class="ok">Done</button></div></form>`, '#n');
  let keep = true; $('#cx').onclick = () => { keep = false; close(); };
  $('#fm').onsubmit = e => { e.preventDefault(); close(); };
  dlg.onclose = () => { if (keep) S.note = $('#n').value.trim(); under(); focusOn('#note'); }; // anche toccando fuori: solo Cancel butta via
}

const same = EXP.same;
function catsSheet(){
  sheet(`${title('Categories')}<form id="fm"><label class="f">New category<input id="n" maxlength="24" autocomplete="off" autocapitalize="sentences" enterkeyhint="done"></label>
    <p class="err" id="er" role="alert"></p><div class="btns"><button class="ok">Add category</button></div></form>
    ${rec.cats.length ? `<div class="list">${rec.cats.map((c,i) => `<button class="row" data-i="${i}"><span>${esc(c)}</span><span class="of">Edit</span></button>`).join('')}</div>` : ''}`);
  $('#fm').onsubmit = async e => {
    e.preventDefault(); const n = $('#n').value.trim().replace(/\s+/g,' ');
    if (!n) return bad('Type a name', '#n');
    if (rec.cats.some(c => same(c,n))) return bad(`${n} is already there`, '#n');
    try { await write(r => { EXP.addCat(r, n); }); } catch { return bad('Not saved. Try again'); } // se c'è già (doppio tocco) non la rimette
    close(); drawCats(); $('#cats').scrollTop = 1e6;
  };
  dlg.querySelector('.list')?.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) catSheet(rec.cats[+b.dataset.i]); });
}
function catSheet(cat){
  const n = rec.items.filter(x => x.cat === cat).length;
  sheet(`${title(cat, n === 1 ? '1 expense. It stays in the recap if you remove this category' : n ? `${n} expenses. They stay in the recap if you remove this category` : '')}<form id="fm"><label class="f">Name<input id="n" maxlength="24" autocomplete="off" enterkeyhint="done" value="${esc(cat)}"></label>
    <p class="err" id="er" role="alert"></p><div class="btns"><button type="button" class="del" id="rm">Remove</button><button class="ok">Save name</button></div></form>`);
  const go = async fn => { try { await write(fn); } catch { return bad('Not saved. Try again'); } S.last = null; drawCats(); under(); catsSheet(); };
  $('#rm').onclick = () => go(r => EXP.removeCat(r, cat));
  $('#fm').onsubmit = e => {
    e.preventDefault(); const v = $('#n').value.trim().replace(/\s+/g,' ');
    if (!v) return bad('Type a name', '#n');
    if (v === cat) return catsSheet();
    if ([...rec.cats, ...rec.items.map(x => x.cat)].some(c => c !== cat && same(c,v))) return bad(`${v} is already used`, '#n');
    go(r => EXP.renameCat(r, cat, v));
  };
}

function editSheet(id){
  const x = rec.items.find(i => i.id === id); if (!x) return;
  const cats = rec.cats.includes(x.cat) ? rec.cats : [x.cat, ...rec.cats];
  const max = x.d > today() ? x.d : today(); // dal vecchio Journal può arrivare una data futura: si tiene, ma non se ne scelgono altre
  sheet(`<form id="fm" novalidate>${title('Edit expense')}
    <div class="two"><label class="f">Amount in €<input id="a" inputmode="decimal" autocomplete="off" value="${num(x.c)}"></label>
    <label class="f">Date<input id="d" type="date" required max="${max}" value="${x.d}"></label></div>
    <label class="f">Category<select id="c">${cats.map(c => `<option${c===x.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    <label class="f">Note<input id="n" maxlength="200" autocomplete="off" value="${esc(x.n)}"></label>
    <p class="err" id="er" role="alert"></p>
    <div class="btns"><button type="button" class="del" id="rm">Delete</button><button class="ok">Save</button></div></form>`);
  $('#rm').onclick = async () => {
    try { await write(r => { r.items = r.items.filter(i => i.id !== id); }); } catch { return bad('Not deleted. Try again'); }
    if (S.last?.id === id) S.last = null;
    close(); drawRecap();
    toast(`${eur(x.c)} deleted`, async () => { await write(r => { if (!r.items.some(i => i.id === id)) r.items.push(x); }); drawRecap(); });
  };
  $('#fm').onsubmit = async e => {
    e.preventDefault(); const a = $('#a').value, c = a === num(x.c) ? x.c : cents(a), d = $('#d').value; // importo e data non toccati vanno sempre bene
    if (!c) return bad('Type an amount like 12,50', '#a');
    if (!d || (d !== x.d && d > today())) return bad('Choose a date up to today', '#d');
    const up = {c, d, cat:cats[$('#c').selectedIndex], n:$('#n').value.trim()};
    try { await write(r => { const i = r.items.find(i => i.id === id); if (i) Object.assign(i, up); }); } catch { return bad('Not saved. Try again'); }
    if (S.last?.id === id) S.last = null;
    close(); drawRecap(); focusOn(`#view [data-id="${CSS.escape(id)}"]`);
  };
}
function listSheet(cat, items, when){
  sheet(`${title(cat, `${esc(eur(sum(items)))}, ${esc(when)}`)}<div class="list">${[...items].sort(newest).map(x => `<button class="row" data-id="${esc(x.id)}"><span>${dayName(x.d)}${x.n ? NOTE : ''}</span><span>${eur(x.c)}</span></button>`).join('')}</div>`);
}

let toastT;
const hideToast = () => { clearTimeout(toastT); $('#toast').classList.remove('on'); };
function toast(msg, undo){
  const t = $('#toast'); clearTimeout(toastT);
  t.innerHTML = `<span>${esc(msg)}</span><button>Undo</button>`; t.classList.add('on');
  t.querySelector('button').onclick = async () => { hideToast(); try { await undo(); } catch { } };
  toastT = setTimeout(hideToast, 6000);
}

// ---------- recap ----------
const newest = (a,b) => b.d.localeCompare(a.d) || b.t - a.t || b.id.localeCompare(a.id);
const row = x => `<button class="row" data-id="${esc(x.id)}"><span>${esc(x.cat)}${x.n ? NOTE : ''}</span><span>${eur(x.c)}</span></button>`;
function byDay(items){
  let h = '', cur;
  const tot = Object.create(null); for (const x of items) tot[x.d] = (tot[x.d]||0) + x.c;
  for (const x of [...items].sort(newest)){ if (x.d !== cur){ cur = x.d; h += `<div class="day"><span>${dayName(cur)}</span><span>${eur(tot[cur])}</span></div>`; } h += row(x); }
  return h;
}
function bars(items){
  const by = Object.create(null); for (const x of items) by[x.cat] = (by[x.cat]||0) + x.c;
  const r = Object.entries(by).sort((a,b) => b[1]-a[1]);
  return `<div class="bars">${r.map(([n,c]) => `<button data-cat="${esc(n)}"><span class="pair"><span>${esc(n)}</span><span>${eur(c)}</span></span><span class="track"><i style="width:${c/r[0][1]*100}%"></i></span></button>`).join('')}</div>`;
}
const totalH = c => { const s = eur(c); return `<p class="total ${s.length > 11 ? 's' : s.length > 9 ? 'm' : ''}">${s}</p>`; };
const navH = (label, prev, next) => `<div class="nav"><button class="icon" data-go="-1" aria-label="Previous ${S.p}"${prev ? '' : ' disabled'}>${PREV}</button><span aria-live="polite">${label}</span><button class="icon" data-go="1" aria-label="Next ${S.p}"${next ? '' : ' disabled'}>${NEXT}</button></div>`;
const tapCols = (a, label) => { const mx = Math.max(1, ...a.map(x => x.c));
  return `<div class="cols tap" role="group" aria-label="${label}">${a.map(x => `<button data-jump="${x.to}" class="${x.now ? 'now' : ''}" aria-label="${x.name}: ${eur(x.c)}"${x.c ? '' : ' disabled'}><span><i class="${x.c ? (x.now ? 'now' : '') : 'zero'}" style="height:${Math.round(x.c/mx*84)}px"></i></span>${x.l}</button>`).join('')}</div>`; };
function drawRecap(keep){
  const view = $('#view'), top = view.scrollTop, all = rec.items, t = today(), T = parts(t);
  $$('#seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === S.p));
  const first = all.reduce((a,x) => x.d < a ? x.d : a, t), F = parts(first);
  const last = all.reduce((a,x) => x.d > a ? x.d : a, t), L = parts(last); // di solito oggi; dal vecchio Journal possono arrivare date future
  const pre = y => all.filter(x => x.d.startsWith(y));
  let h = '', items = [], when = '';
  if (S.p === 'day'){
    items = pre(S.d); when = dayName(S.d).toLowerCase() === 'today' ? 'today' : dayName(S.d);
    h = navH(dayName(S.d, true), S.d > first, S.d < last) + totalH(sum(items));
    h += items.length ? `<div class="block">${items.sort(newest).map(row).join('')}</div>` : '<p class="none">No expenses on this day</p>';
  }
  if (S.p === 'month'){
    const k = `${S.y}-${pad(S.m+1)}`, now = k === t.slice(0,7), n = daysIn(S.y,S.m), upto = now ? T.d : n, lk = last.slice(0,7);
    items = pre(k); when = `${MON[S.m]} ${S.y}`;
    h = navH(when, k > first.slice(0,7), k < lk) + totalH(sum(items));
    // confronto con il mese prima; se il mese è in corso, solo fino allo stesso giorno
    const pm = new Date(S.y, S.m-1, 1), pk = `${pm.getFullYear()}-${pad(pm.getMonth()+1)}`, prev = pre(pk);
    if (items.length && prev.length && k <= t.slice(0,7)){
      const cut = a => now ? a.filter(x => +x.d.slice(8) <= T.d) : a, e = Math.min(T.d, daysIn(pm.getFullYear(), pm.getMonth()));
      const diff = sum(cut(items)) - sum(cut(prev)), P = (now ? (e > 1 ? `1–${e} ` : '1 ') : '') + MON[pm.getMonth()];
      h += `<p class="sub">${diff ? `${eur(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${P}` : `The same as ${P}`}</p>`;
    }
    if (items.length){
      const d = Array(n).fill(0); for (const x of items) d[+x.d.slice(8)-1] += x.c; const mx = Math.max(...d);
      h += bars(items) + `<div class="block"><div class="head"><h2>Day by day</h2><span>${eur(Math.round(sum(items)/upto))} a day</span></div>
        <div class="cols" role="img" aria-label="Spending for each day of ${when}. Highest: ${eur(mx)} on day ${d.indexOf(mx)+1}">${d.map((c,i) => `<i class="${c ? (now && i+1 === T.d ? 'now' : '') : 'zero'}" style="height:${c ? Math.max(3, Math.round(c/mx*72)) : 2}px"></i>`).join('')}</div>
        <div class="nums" aria-hidden="true">${d.map((_,i) => `<span>${[1,10,20,n].includes(i+1) ? i+1 : ''}</span>`).join('')}</div></div>
        <div class="block"><h2>Expenses</h2>${byDay(items)}</div>`;
    } else h += `<p class="none">No expenses in ${MON[S.m]}</p>`;
  }
  const months = (y) => Array.from({length:12}, (_,m) => ({l:MON[m][0], name:`${MON[m]} ${y}`, c:sum(pre(`${y}-${pad(m+1)}`)), now:y === T.y && m === T.m, to:`${y}-${m}`}));
  if (S.p === 'year'){
    items = pre(`${S.y}-`); when = String(S.y);
    h = navH(when, S.y > F.y, S.y < L.y) + totalH(sum(items));
    if (items.length){
      const a = S.y === F.y ? F.m : 0, b = S.y === L.y ? L.m : 11;
      if (b > a) h += `<p class="sub">${eur(Math.round(sum(items)/(b-a+1)))} a month on average</p>`;
      h += bars(items) + `<div class="block"><div class="head"><h2>Month by month</h2></div>${tapCols(months(S.y), 'Months')}</div>`;
    } else h += `<p class="none">No expenses in ${S.y}</p>`;
  }
  if (S.p === 'all'){
    items = all; when = `since ${MON[F.m]} ${F.y}`;
    h = `<div class="nav" style="justify-content:center;min-height:44px"><span>${all.length ? `Since ${MON[F.m]} ${F.y}` : 'All time'}</span></div>` + totalH(sum(all));
    if (all.length){
      const n = (L.y-F.y)*12 + L.m-F.m + 1;
      if (n > 1) h += `<p class="sub">${eur(Math.round(sum(all)/n))} a month on average</p>`;
      h += bars(all);
      if (L.y > F.y) h += `<div class="block"><div class="head"><h2>Year by year</h2></div>${tapCols(Array.from({length:L.y-F.y+1}, (_,i) => F.y+i).map(y => ({l:y, name:String(y), c:sum(pre(`${y}-`)), now:y === T.y, to:String(y)})), 'Years')}</div>`;
      h += '<button class="export" id="csv">Export as CSV</button>';
    } else h += '<p class="none">No expenses yet</p>';
  }
  if (!rec.mig && hasJournal) h += '<p class="hint">Open the Journal once to bring in its expenses</p>';
  view.innerHTML = h; view.scrollTop = keep === false ? 0 : top;
  view.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.id) return editSheet(b.dataset.id);
    if (b.dataset.cat != null) return listSheet(b.dataset.cat, items.filter(x => x.cat === b.dataset.cat), when);
    if (b.dataset.jump){ const [y,m] = b.dataset.jump.split('-').map(Number); S.y = y; if (m != null){ S.m = m; S.p = 'month'; } else S.p = 'year'; return drawRecap(false); }
    if (b.dataset.go) return go(+b.dataset.go);
    if (b.id === 'csv') exportCsv();
  };
}
dlg.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) editSheet(b.dataset.id); });
function go(n){
  if (S.p === 'day') S.d = shift(S.d, n);
  if (S.p === 'month'){ const x = new Date(S.y, S.m+n, 1); S.y = x.getFullYear(); S.m = x.getMonth(); }
  if (S.p === 'year') S.y += n;
  drawRecap(false);
}
function nowPeriod(){ const T = parts(today()); S.d = today(); S.y = T.y; S.m = T.m; }
$('#seg').onclick = e => { const p = e.target.closest('button')?.dataset.p; if (!p) return; nowPeriod(); S.p = p; drawRecap(false); };

async function exportCsv(){
  const q = s => `"${String(s).replace(/"/g,'""')}"`;
  const csv = '\ufeff' + ['Date;Amount;Category;Note', ...[...rec.items].sort(newest).map(x => [x.d, (x.c/100).toFixed(2).replace('.',','), q(x.cat), q(x.n || '')].join(';'))].join('\r\n');
  const f = new File([csv], `expenses-${today()}.csv`, {type:'text/csv'});
  if (navigator.canShare?.({files:[f]})) return navigator.share({files:[f]}).catch(() => {});
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- avvio ----------
function tab(t){
  S.tab = t; $('#add').hidden = t !== 'add'; $('#recap').hidden = t !== 'recap';
  (t === 'add' ? $('.amount') : $('.app')).append($('#toast')); // in Add "Undo" sta al posto della nota, così non copre i tasti
  $$('.tabs button').forEach(b => b.dataset.tab === t ? b.setAttribute('aria-current','page') : b.removeAttribute('aria-current'));
  if (t === 'recap') drawRecap(); else { drawCats(); under(); }
}
$('.tabs').onclick = e => { const t = e.target.closest('button')?.dataset.tab; if (!t) return; if (t === 'recap' && S.tab !== 'recap') nowPeriod(); tab(t); };
let hasJournal = false;
async function refresh(){
  rec = await EXP.load(); hasJournal = !!(await EXP.get('meta'));
  const was = broken; broken = false; loaded = true;
  if (S.last && !rec.items.some(x => x.id === S.last.id)) S.last = null;
  if (dlg.open) return;
  if (S.tab === 'recap') drawRecap(); else { drawCats(); drawDate(); if (was) under(); }
}
let left = today(); // giorno in cui si è usciti: se si torna in un altro, la data riparte da oggi
document.addEventListener('visibilitychange', () => {
  if (document.hidden){ left = today(); return; }
  if (left !== today()){ left = today(); S.date = null; nowPeriod(); drawDate(); }
  refresh().catch(() => {});
});
window.addEventListener('pageshow', e => { if (e.persisted) refresh().catch(() => {}); });
drawKeys(); drawAmount(); drawDate(); nowPeriod(); tab('add');
const unreadable = () => { if (!loaded){ broken = true; if (S.tab === 'add') under(); } };
refresh().catch(unreadable); setTimeout(unreadable, 5000); // anche se il database non risponde proprio
EXP.exit($('a.icon'));
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
