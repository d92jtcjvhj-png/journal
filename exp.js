/* Spese: il magazzino in comune tra l'app Expenses e il Journal.
   Sta nello stesso database del Journal (IndexedDB 'journal', store 'kv'), record 'exp', NON cifrato:
   l'app Expenses si apre senza PIN (scelta di Nicolò).
   Nei backup le spese viaggiano cifrate: si chiudono con una chiave pubblica (record 'expk') e si riaprono
   solo nel Journal, dopo il PIN. Così il backup automatico funziona anche prima di mettere il PIN.

   exp = { v:1, mig:0|1, cats:['Bar', …], items:[{id, c:centesimi, cat, d:'AAAA-MM-GG', n:nota, t:quando inserita}] }
   Finché mig è 0 (spese del vecchio Journal non ancora arrivate) può avere anche off:['Hash', …] = categorie tolte
   e ren:[['Bar','Pub'], …] = categorie rinominate, così l'importazione non le rimette com'erano. */
'use strict';
const EXP = (() => {
  const CATS = ['Tobacco','Hash','Bar','Restaurant'];
  const empty = () => ({v:1, mig:0, cats:[...CATS], items:[]});
  const b64 = buf => { let s=''; for (const x of new Uint8Array(buf)) s += String.fromCharCode(x); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const str = o => new TextEncoder().encode(JSON.stringify(o));
  const obj = b => JSON.parse(new TextDecoder().decode(b));

  let dbp;
  const open = () => dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('journal', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { r.result.onclose = () => { dbp = null; }; res(r.result); };
    r.onerror = () => { dbp = null; rej(r.error); };
  });
  // Safari: niente Promise dentro le transazioni, solo onsuccess (vedi app.js)
  let running = 0;
  async function tx(mode, fn){
    running++;
    try {
      const d = await open();
      return await new Promise((res, rej) => {
        const t = d.transaction('kv', mode), out = {};
        t.oncomplete = () => res(out.v);
        t.onabort = t.onerror = () => rej(out.err || t.error || new Error('not saved'));
        fn(t.objectStore('kv'), out, t);
      });
    } finally { running--; }
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // si risolve quando nessuna lettura o scrittura è in corso (il giro di setTimeout prende anche quelle una dietro l'altra)
  async function idle(){ do await sleep(0); while (running); }
  // Safari: se si cambia pagina durante una scrittura il database resta bloccato per tutte e due le app.
  // Quindi il link aspetta che "ready" finisca, al massimo max() millisecondi, e poi va.
  function exit(link, ready = idle, max = () => 2000){
    let going = false;
    link.addEventListener('click', async e => {
      e.preventDefault(); if (going) return; going = true;
      try { await Promise.race([ready(), sleep(max())]); } catch {}
      going = false; location.href = link.href;
    });
  }
  const get = k => tx('readonly', (s, o) => { s.get(k).onsuccess = e => { o.v = e.target.result; }; });
  const put = (k, v) => tx('readwrite', s => { s.put(v, k); });
  const load = async () => (await get('exp')) || empty();
  // legge, modifica e salva in un colpo solo: due modifiche vicine non si cancellano a vicenda
  const change = fn => tx('readwrite', (s, o, t) => {
    s.get('exp').onsuccess = e => {
      const rec = e.target.result || empty();
      try { fn(rec); } catch(err){ o.err = err; t.abort(); return; }
      s.put(rec, 'exp'); o.v = rec;
    };
  });

  // ---- categorie ----
  const low = s => String(s).toLocaleLowerCase(), same = (a, b) => low(a) === low(b);
  // queste tre modificano il record: si usano dentro change()
  function addCat(rec, n){
    const old = rec.cats.find(c => same(c, n)); if (old != null) return old;
    n = rec.items.find(x => same(x.cat, n))?.cat ?? n; // tolta in passato: torna con lo stesso nome
    rec.cats.push(n);
    if (!rec.mig){ rec.off = (rec.off || []).filter(c => !same(c, n)); rec.ren = (rec.ren || []).filter(([a]) => !same(a, n)); }
    return n;
  }
  function removeCat(rec, n){ rec.cats = rec.cats.filter(c => c !== n); if (!rec.mig) (rec.off ||= []).push(n); }
  function renameCat(rec, a, b){
    rec.cats = rec.cats.map(c => c === a ? b : c); for (const x of rec.items) if (x.cat === a) x.cat = b;
    if (rec.mig) return;
    rec.off = (rec.off || []).filter(c => !same(c, b));
    rec.ren = [...(rec.ren || []).map(([o, n]) => [o, n === a ? b : n]).filter(([o]) => !same(o, a) && !same(o, b)), [a, b]];
  }

  // ---- backup ----
  const RSA = {name:'RSA-OAEP', hash:'SHA-256'};
  // crea la coppia di chiavi la prima volta che il Journal si apre col PIN. enc/dec = cifratura col PIN del Journal
  async function ensureKey(enc, dec){
    const k = await get('expk');
    if (k){ try { await dec(k.prv); return; } catch {} }
    const p = await crypto.subtle.generateKey({...RSA, modulusLength:2048, publicExponent:new Uint8Array([1,0,1])}, true, ['encrypt','decrypt']);
    const pub = await crypto.subtle.exportKey('jwk', p.publicKey), prv = await enc(await crypto.subtle.exportKey('jwk', p.privateKey));
    await put('expk', {pub, prv});
  }
  // record del backup: le spese in chiaro diventano un record cifrato 'expz:…'
  async function seal(records){
    const i = records.findIndex(([k]) => k === 'exp'); if (i < 0) return records;
    const pub = records.find(([k]) => k === 'expk')?.[1].pub;
    if (!pub) throw new Error('open the Journal with your PIN once, then try again');
    const key = await crypto.subtle.generateKey({name:'AES-GCM', length:256}, true, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, str(records[i][1]));
    const k = await crypto.subtle.encrypt(RSA, await crypto.subtle.importKey('jwk', pub, RSA, false, ['encrypt']), await crypto.subtle.exportKey('raw', key));
    const out = records.slice(); out[i] = ['expz:' + Date.now(), {k:b64(k), iv:b64(iv), ct:b64(ct)}];
    return out;
  }
  async function unseal(z, prv){
    const raw = await crypto.subtle.decrypt(RSA, prv, unb64(z.k));
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    return obj(await crypto.subtle.decrypt({name:'AES-GCM', iv:unb64(z.iv)}, key, unb64(z.ct)));
  }

  /* Il Journal la chiama appena aperto col PIN. Fa due cose e restituisce le spese aggiornate:
     1. riapre le spese cifrate di un backup ripristinato (record 'expz:…');
     2. la prima volta, porta qui le spese scritte nel Journal prima dell'app Expenses. */
  async function sync({dec, months, cats}){
    const sealed = (await tx('readonly', (s, o) => {
      o.v = []; s.openCursor(IDBKeyRange.bound('expz:', 'expz:\uffff')).onsuccess = e => { const c = e.target.result; if (c){ o.v.push([c.key, c.value]); c.continue(); } };
    }));
    const back = [];
    if (sealed.length){
      const k = await get('expk');
      const prv = await crypto.subtle.importKey('jwk', await dec(k.prv), RSA, false, ['decrypt']);
      for (const [, z] of sealed) back.push(await unseal(z, prv));
    }
    return tx('readwrite', (s, o) => {
      s.get('exp').onsuccess = e => {
        // la base è il backup; quello che si è fatto in Expenses dopo il ripristino si aggiunge sopra
        const parts = [...back, ...(e.target.result ? [e.target.result] : [])], rec = parts.shift() || empty();
        for (const r of parts) merge(rec, r);
        for (const [k] of sealed) s.delete(k);
        if (!rec.mig){
          const all = [];
          for (const [m, mo] of Object.entries(months)) for (const [d, dd] of Object.entries(mo.days || {})){
            const day = `${m}-${String(d).padStart(2,'0')}`;
            (dd.spese || []).forEach((x, i) => all.push({id:`j-${day}-${i}`, c:x.c, cat:x.cat, d:day, n:'', t:0}));
          }
          bring(rec, all, cats); rec.mig = 1; delete rec.off; delete rec.ren;
        }
        s.put(rec, 'exp'); o.v = rec;
      };
    });
  }
  // aggiunge spese e categorie a un record: le maiuscole non contano, quelle rinominate prendono il nome nuovo, quelle tolte non tornano
  function bring(rec, items, cats){
    const off = new Set((rec.off || []).map(low)), ren = new Map((rec.ren || []).map(([a, b]) => [low(a), b]));
    const has = new Set(rec.items.map(x => x.id)), known = new Map([...rec.items.map(x => x.cat), ...rec.cats].map(c => [low(c), c]));
    const name = c => { c = ren.get(low(c)) ?? c; if (!known.has(low(c))) known.set(low(c), c); return known.get(low(c)); };
    const btn = new Set(rec.cats.map(low));
    for (const c of cats){ const n = name(c); if (!btn.has(low(n)) && !off.has(low(n)) && !off.has(low(c))){ btn.add(low(n)); rec.cats.push(n); } }
    for (const x of items) if (!has.has(x.id)){ has.add(x.id); rec.items.push({...x, cat:name(x.cat)}); }
  }
  // r è nato dopo rec (che viene da un backup): prima i suoi cambi alle categorie, poi le sue spese
  function merge(rec, r){
    const old = new Set(CATS.map(low)), ren = r.ren || [], off = r.off || [];
    for (const [a, b] of ren){ const c = rec.cats.find(c => same(c, a)) ?? rec.items.find(x => same(x.cat, a))?.cat; if (c != null) renameCat(rec, c, rec.cats.find(x => x !== c && same(x, b)) ?? b); }
    rec.cats = rec.cats.filter((c, i) => !off.some(o => same(o, c)) && rec.cats.findIndex(x => same(x, c)) === i);
    if (!rec.mig){ rec.off = [...(rec.off || []), ...off]; rec.ren = [...(rec.ren || []), ...ren.filter(([a]) => !(rec.ren || []).some(([o]) => same(o, a)))]; }
    // i quattro nomi iniziali sono in ogni record nuovo: se nel backup non ci sono, li aveva tolti Nicolò
    bring(rec, r.items, r.cats.filter(c => r.mig || !old.has(low(c))));
    if (r.mig){ rec.mig = 1; delete rec.off; delete rec.ren; }
  }
  return {load, change, get, seal, ensureKey, sync, idle, exit, same, addCat, removeCat, renameCat};
})();
