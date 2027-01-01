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
const PREV = CH('M15 5l-7 7 7 7'), NEXT = CH('M9 5l7 7-7 7');

let rec = {cats:[], items:[], mig:1};
const S = {v:'0', date:null, note:'', last:null, lastAt:0, tab:'add', p:'month', d:today(), y:0, m:0};
async function write(fn){ rec = await EXP.change(fn); }

// ---------- aggiungi ----------
function drawAmount(){
  const [i,f] = S.v.split(','), t = i.replace(/\B(?=(\d{3})+$)/g,'.') + (f != null ? ','+f : '');
  const o = $('#amount'); o.textContent = t + '\u00a0€'; o.className = t.length > 8 ? 's' : t.length > 6 ? 'm' : '';
}
let underT;
function under(msg){
  clearTimeout(underT); const u = $('#under');
  if (msg) u.innerHTML = `<span>${esc(msg)}</span>`;
  else if (S.last){
    u.innerHTML = `<span>${esc(eur(S.last.c))} saved in ${esc(S.last.cat)}</span><button class="act" id="undo">Undo</button>`;
    $('#undo').onclick = undoAdd;
  } else {
    u.innerHTML = `<button id="note">${S.note ? esc(S.note) : 'Add a note'}</button>`;
    $('#note').onclick = noteSheet;
  }
  if (msg || S.last) underT = setTimeout(() => { S.last = null; drawCats(); under(); }, msg ? 2200 : 6000);
}
function press(k){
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
  // al tocco, non al rilascio: con due pollici veloci Safari perde qualche "click". Il click resta per tastiera e VoiceOver
  const K = $('#keys'); let touched = false;
  K.onpointerdown = e => { const b = e.target.closest('button'); if (!b || e.button) return; touched = true; b.classList.add('on'); press(b.dataset.k); };
  for (const t of ['pointerup','pointercancel','pointerout']) K.addEventListener(t, e => { e.target.closest('button')?.classList.remove('on'); if (t === 'pointercancel') touched = false; });
  K.onclick = e => { const b = e.target.closest('button'); if (b && !touched) press(b.dataset.k); touched = false; };
}
function drawCats(){
  $('#cats').innerHTML = rec.cats.map((c,i) => `<button data-i="${i}" class="${S.last?.cat === c ? 'done' : ''}"><span>${esc(c)}</span></button>`).join('') + '<button class="new"><span>+ New</span></button>';
}
$('#cats').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('new')) return catsSheet();
  saveIn(rec.cats[+b.dataset.i]);
};
let saving = false;
async function saveIn(cat){
  if (saving || Date.now()-S.lastAt < 600) return; // doppio tocco
  const c = cents(S.v); if (!c){ S.last = null; drawCats(); return under('Type the amount first'); }
  saving = true;
  const x = {id:crypto.randomUUID(), c, cat, d:S.date || today(), n:S.note, t:Date.now()}, v = S.v;
  try {
    await write(r => { r.items.push(x); });
    S.last = {...x, v}; S.lastAt = Date.now(); S.v = '0'; S.note = '';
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
  const t = today(), d = S.date || t, i = $('#date');
  i.max = t; i.value = d; $('#dateText').textContent = dayName(d, true); $('#dateChip').classList.toggle('past', d !== t);
}
$('#date').onchange = e => { const v = e.target.value; S.date = v && v < today() ? v : null; drawDate(); };
$('#date').onclick = e => { try { e.target.showPicker?.(); } catch {} };

// ---------- fogli ----------
const dlg = $('#dlg');
function sheet(html, focus){
  dlg.innerHTML = html; if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0; (focus ? $(focus) : dlg.querySelector('h2'))?.focus({preventScroll:true});
}
const close = () => dlg.close();
let downOut = false;
dlg.addEventListener('pointerdown', e => { const r = dlg.getBoundingClientRect(); downOut = e.target === dlg && e.clientY < r.top; });
dlg.addEventListener('click', e => { if (downOut && e.target === dlg) close(); downOut = false; });
const title = (t, of) => `<h2 id="dlgT" tabindex="-1">${esc(t)}</h2>${of ? `<p class="of">${of}</p>` : ''}`;
// la tastiera dell'iPhone copre il fondo dello schermo: il foglio sale sopra
if (window.visualViewport){
  const kb = () => { const v = visualViewport, h = v.scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)); dlg.style.setProperty('--kb', (h > 60 ? h : 0) + 'px'); dlg.classList.toggle('kb', h > 60); };
  visualViewport.addEventListener('resize', kb); visualViewport.addEventListener('scroll', kb);
}

function noteSheet(){
  sheet(`<form id="fm">${title('Note')}<label class="f">You only see it when you open the expense<input id="n" maxlength="200" autocomplete="off" enterkeyhint="done" value="${esc(S.note)}"></label>
    <div class="btns" style="margin-top:20px"><button type="button" id="cx">Cancel</button><button class="ok">Done</button></div></form>`, '#n');
  $('#cx').onclick = close;
  $('#fm').onsubmit = e => { e.preventDefault(); S.note = $('#n').value.trim(); close(); under(); };
}

const same = (a,b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
function catsSheet(){
  sheet(`${title('Categories')}<form id="fm"><label class="f">New category<input id="n" maxlength="24" autocomplete="off" autocapitalize="sentences" enterkeyhint="done"></label>
    <p class="err" id="er" role="alert"></p><div class="btns"><button type="button" id="cx">Close</button><button class="ok">Add category</button></div></form>
    ${rec.cats.length ? `<div class="list">${rec.cats.map((c,i) => `<button class="row" data-i="${i}"><span>${esc(c)}</span><span class="of">Edit</span></button>`).join('')}</div>` : ''}`);
  $('#cx').onclick = close;
  $('#fm').onsubmit = async e => {
    e.preventDefault(); const n = $('#n').value.trim().replace(/\s+/g,' ');
    if (!n) return $('#er').textContent = 'Write a name';
    if (rec.cats.some(c => same(c,n))) return $('#er').textContent = `${n} is already there`;
    const old = rec.items.find(x => same(x.cat,n))?.cat; // tolta in passato: torna con lo stesso nome
    try { await write(r => { r.cats.push(old || n); }); } catch { return $('#er').textContent = 'Not saved. Try again'; }
    close(); drawCats(); $('#cats').scrollTop = 1e6;
  };
  dlg.querySelector('.list')?.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) catSheet(rec.cats[+b.dataset.i]); });
}
function catSheet(cat){
  const n = rec.items.filter(x => x.cat === cat).length;
  sheet(`${title(cat, n ? `${n} ${n===1 ? 'expense' : 'expenses'}. If you remove the category they stay in the recap` : '')}<form id="fm"><label class="f">Name<input id="n" maxlength="24" autocomplete="off" enterkeyhint="done" value="${esc(cat)}"></label>
    <p class="err" id="er" role="alert"></p><div class="btns"><button type="button" class="del" id="rm">Remove</button><button class="ok">Save name</button></div></form>`);
  const go = async fn => { try { await write(fn); } catch { return $('#er').textContent = 'Not saved. Try again'; } S.last = null; drawCats(); under(); catsSheet(); };
  $('#rm').onclick = () => go(r => { r.cats = r.cats.filter(c => c !== cat); });
  $('#fm').onsubmit = e => {
    e.preventDefault(); const v = $('#n').value.trim().replace(/\s+/g,' ');
    if (!v) return $('#er').textContent = 'Write a name';
    if (v === cat) return catsSheet();
    if ([...rec.cats, ...rec.items.map(x => x.cat)].some(c => c !== cat && same(c,v))) return $('#er').textContent = `${v} is already used`;
    go(r => { r.cats = r.cats.map(c => c === cat ? v : c); r.items.forEach(x => { if (x.cat === cat) x.cat = v; }); });
  };
}

function editSheet(id){
  const x = rec.items.find(i => i.id === id); if (!x) return;
  const cats = rec.cats.includes(x.cat) ? rec.cats : [x.cat, ...rec.cats];
  sheet(`<form id="fm">${title('Edit expense')}
    <div class="two"><label class="f">Amount in €<input id="a" inputmode="decimal" autocomplete="off" value="${num(x.c)}"></label>
    <label class="f">Date<input id="d" type="date" required max="${today()}" value="${x.d}"></label></div>
    <label class="f">Category<select id="c">${cats.map(c => `<option${c===x.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    <label class="f">Note<input id="n" maxlength="200" autocomplete="off" value="${esc(x.n)}"></label>
    <p class="err" id="er" role="alert"></p>
    <div class="btns"><button type="button" class="del" id="rm">Delete</button><button class="ok">Save</button></div></form>`);
  $('#rm').onclick = async () => {
    try { await write(r => { r.items = r.items.filter(i => i.id !== id); }); } catch { return $('#er').textContent = 'Not deleted. Try again'; }
    close(); drawRecap();
    toast(`${eur(x.c)} deleted`, async () => { await write(r => { if (!r.items.some(i => i.id === id)) r.items.push(x); }); drawRecap(); });
  };
  $('#fm').onsubmit = async e => {
    e.preventDefault(); const c = cents($('#a').value), d = $('#d').value;
    if (!c) return $('#er').textContent = 'Write the amount like 12,50';
    if (!d || d > today()) return $('#er').textContent = 'Choose a date up to today';
    const up = {c, d, cat:cats[$('#c').selectedIndex], n:$('#n').value.trim()};
    try { await write(r => { const i = r.items.find(i => i.id === id); if (i) Object.assign(i, up); }); } catch { return $('#er').textContent = 'Not saved. Try again'; }
    close(); drawRecap();
  };
}
function listSheet(cat, items, when){
  sheet(`${title(cat, `${esc(eur(sum(items)))}, ${esc(when)}`)}<div class="list">${[...items].sort(newest).map(x => `<button class="row" data-id="${esc(x.id)}"><span>${dayName(x.d)}${x.n ? NOTE : ''}</span><span>${eur(x.c)}</span></button>`).join('')}</div><div class="btns" style="margin-top:20px"><button id="cx">Close</button></div>`);
  $('#cx').onclick = close;
}

let toastT;
function toast(msg, undo){
  const t = $('#toast'); clearTimeout(toastT);
  t.innerHTML = `<span>${esc(msg)}</span><button>Undo</button>`; t.classList.add('on');
  t.querySelector('button').onclick = async () => { t.classList.remove('on'); try { await undo(); } catch { } };
  toastT = setTimeout(() => t.classList.remove('on'), 6000);
}

// ---------- recap ----------
const newest = (a,b) => b.d.localeCompare(a.d) || b.t - a.t || b.id.localeCompare(a.id);
const row = x => `<button class="row" data-id="${esc(x.id)}"><span>${esc(x.cat)}${x.n ? NOTE : ''}</span><span>${eur(x.c)}</span></button>`;
function byDay(items){
  let h = '', cur;
  const tot = {}; for (const x of items) tot[x.d] = (tot[x.d]||0) + x.c;
  for (const x of [...items].sort(newest)){ if (x.d !== cur){ cur = x.d; h += `<div class="day"><span>${dayName(cur)}</span><span>${eur(tot[cur])}</span></div>`; } h += row(x); }
  return h;
}
function bars(items){
  const by = {}; for (const x of items) by[x.cat] = (by[x.cat]||0) + x.c;
  const r = Object.entries(by).sort((a,b) => b[1]-a[1]);
  return `<div class="bars">${r.map(([n,c]) => `<button data-cat="${esc(n)}"><span class="pair"><span>${esc(n)}</span><span>${eur(c)}</span></span><span class="track"><i style="width:${c/r[0][1]*100}%"></i></span></button>`).join('')}</div>`;
}
const totalH = c => { const s = eur(c); return `<p class="total ${s.length > 11 ? 's' : s.length > 9 ? 'm' : ''}">${s}</p>`; };
const navH = (label, prev, next) => `<div class="nav"><button class="icon" data-go="-1" aria-label="Previous"${prev ? '' : ' disabled'}>${PREV}</button><span aria-live="polite">${label}</span><button class="icon" data-go="1" aria-label="Next"${next ? '' : ' disabled'}>${NEXT}</button></div>`;
const tapCols = (a, label) => { const mx = Math.max(1, ...a.map(x => x.c));
  return `<div class="cols tap" role="group" aria-label="${label}">${a.map(x => `<button data-jump="${x.to}" class="${x.now ? 'now' : ''}" aria-label="${x.name}: ${eur(x.c)}"${x.c ? '' : ' disabled'}><span><i class="${x.c ? (x.now ? 'now' : '') : 'zero'}" style="height:${Math.round(x.c/mx*84)}px"></i></span>${x.l}</button>`).join('')}</div>`; };
function drawRecap(keep){
  const view = $('#view'), top = view.scrollTop, all = rec.items, t = today(), T = parts(t);
  $$('#seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === S.p));
  const first = all.reduce((a,x) => x.d < a ? x.d : a, t), F = parts(first);
  const pre = y => all.filter(x => x.d.startsWith(y));
  let h = '', items = [], when = '';
  if (S.p === 'day'){
    items = pre(S.d); when = dayName(S.d).toLowerCase() === 'today' ? 'today' : dayName(S.d);
    h = navH(dayName(S.d, true), S.d > first, S.d < t) + totalH(sum(items));
    h += items.length ? `<div class="block">${items.sort(newest).map(row).join('')}</div>` : '<p class="none">No expenses on this day</p>';
  }
  if (S.p === 'month'){
    const k = `${S.y}-${pad(S.m+1)}`, now = k === t.slice(0,7), n = daysIn(S.y,S.m), upto = now ? T.d : n;
    items = pre(k); when = `${MON[S.m]} ${S.y}`;
    h = navH(when, k > first.slice(0,7), k < t.slice(0,7)) + totalH(sum(items));
    // confronto con il mese prima; se il mese è in corso, solo fino allo stesso giorno
    const pm = new Date(S.y, S.m-1, 1), pk = `${pm.getFullYear()}-${pad(pm.getMonth()+1)}`, prev = pre(pk);
    if (items.length && prev.length){
      const diff = sum(items) - sum(now ? prev.filter(x => +x.d.slice(8) <= T.d) : prev), P = MON[pm.getMonth()] + (now ? ` by day ${T.d}` : '');
      h += `<p class="sub">${diff ? `${eur(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${P}` : `The same as ${P}`}</p>`;
    }
    if (items.length){
      const d = Array(n).fill(0); for (const x of items) d[+x.d.slice(8)-1] += x.c; const mx = Math.max(...d);
      h += bars(items) + `<div class="block"><div class="head"><h2>Day by day</h2><span>${eur(Math.round(sum(items)/upto))} a day</span></div>
        <div class="cols" role="img" aria-label="Spending for each day of ${when}. Highest: ${eur(mx)} on day ${d.indexOf(mx)+1}">${d.map((c,i) => `<i class="${c ? (now && i+1 === T.d ? 'now' : '') : 'zero'}" style="height:${c ? Math.max(3, Math.round(c/mx*72)) : 2}px"></i>`).join('')}</div></div>
        <div class="block"><h2>Expenses</h2>${byDay(items)}</div>`;
    } else h += `<p class="none">No expenses in ${MON[S.m]}</p>`;
  }
  const months = (y) => Array.from({length:12}, (_,m) => ({l:MON[m][0], name:`${MON[m]} ${y}`, c:sum(pre(`${y}-${pad(m+1)}`)), now:y === T.y && m === T.m, to:`${y}-${m}`}));
  if (S.p === 'year'){
    items = pre(`${S.y}-`); when = String(S.y);
    h = navH(when, S.y > F.y, S.y < T.y) + totalH(sum(items));
    if (items.length){
      const a = S.y === F.y ? F.m : 0, b = S.y === T.y ? T.m : 11;
      if (b > a) h += `<p class="sub">${eur(Math.round(sum(items)/(b-a+1)))} a month on average</p>`;
      h += bars(items) + `<div class="block"><div class="head"><h2>Month by month</h2></div>${tapCols(months(S.y), 'Months')}</div>`;
    } else h += `<p class="none">No expenses in ${S.y}</p>`;
  }
  if (S.p === 'all'){
    items = all; when = `since ${MON[F.m]} ${F.y}`;
    h = `<div class="nav" style="justify-content:center;min-height:44px"><span>${all.length ? `Since ${MON[F.m]} ${F.y}` : 'All time'}</span></div>` + totalH(sum(all));
    if (all.length){
      const n = (T.y-F.y)*12 + T.m-F.m + 1;
      if (n > 1) h += `<p class="sub">${eur(Math.round(sum(all)/n))} a month on average</p>`;
      h += bars(all);
      if (T.y > F.y) h += `<div class="block"><div class="head"><h2>Year by year</h2></div>${tapCols(Array.from({length:T.y-F.y+1}, (_,i) => F.y+i).map(y => ({l:y, name:String(y), c:sum(pre(`${y}-`)), now:y === T.y, to:String(y)})), 'Years')}</div>`;
      h += '<button class="export" id="csv">Export as CSV</button>';
    } else h += '<p class="none">No expenses yet</p>';
  }
  if (!rec.mig && hasJournal) h += '<p class="hint">Expenses already in the Journal appear here after you open it once</p>';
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
  S.tab = t; $('#add').hidden = t !== 'add'; $('#recap').hidden = t !== 'recap'; $('#toast').classList.remove('on');
  $$('.tabs button').forEach(b => b.dataset.tab === t ? b.setAttribute('aria-current','page') : b.removeAttribute('aria-current'));
  if (t === 'recap') drawRecap(); else { drawCats(); under(); }
}
$('.tabs').onclick = e => { const t = e.target.closest('button')?.dataset.tab; if (!t) return; if (t === 'recap' && S.tab !== 'recap') nowPeriod(); tab(t); };
let hasJournal = false, seen = today();
async function refresh(){
  rec = await EXP.load(); hasJournal = !!(await EXP.get('meta'));
  if (dlg.open) return;
  if (S.tab === 'recap') drawRecap(); else { drawCats(); drawDate(); }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (seen !== today()){ seen = today(); S.date = null; nowPeriod(); drawDate(); }
  refresh().catch(() => {});
});
window.addEventListener('pageshow', e => { if (e.persisted) refresh().catch(() => {}); });
drawKeys(); drawAmount(); drawDate(); nowPeriod(); tab('add');
refresh().catch(() => under('Expenses not readable. Close the app and open it again'));
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
