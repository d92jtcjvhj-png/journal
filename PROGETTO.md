# Journal Project — decisioni di progetto

App diario-statistiche personale, solo per Nicolò, su iPhone. Questo file è la fonte di verità per chi continua lo sviluppo (Claude Code o altre sessioni). Le decisioni di prodotto le ha prese Nicolò; le "Note tecniche" spiegano come sono realizzate. **Non aggiungere decisioni senza chiederle a lui.**

**Link dell'app:** https://d92jtcjvhj-png.github.io/journal/

Documento originale di brainstorming: https://claude.ai/artifact/Q5g36KzAWh3tWYutWrvcKU

## Stato del progetto

| Fase | Cosa | Stato |
|---|---|---|
| 1 | Mensile completo funzionale | ✅ fatta, provata su iPhone |
| 2 | Hoekédex e quaderno dei sogni | ✅ fatta, provata su iPhone |
| — | Ristrutturazione mensile a doppia pagina (sketch di Nicolò) + nomi in inglese | ✅ fatta, provata su iPhone |
| 3 | Quaderno annuale | ✅ fatta, provata su iPhone |
| — | Ritocchi mensile: pagina 3 come l'annuale, titoli del mese, riquadri in alto in pagina 2, testi sempre interi | ✅ fatti |
| 4 | Stile realistico | ✅ fatta: 6 stili da scegliere nel menu "🎨 Style" (in futuro: stile componibile elemento per elemento) |
| — | Backup automatico su Google Drive (anticipato dalla fase 6) | ✅ fatto, provato su iPhone (cartella "Journal" su Drive) |
| 5 | Scrivania e animazioni | 🟡 in corso: scrivania fotografica, i 4 quaderni si aprono in 3D sul tavolo; penne vere (v70), penna che scrive (v71), astuccio (v73) e Sex → Hoekédex (v76) fatti; da fare foto |
| 6 | Sicurezza ed extra | da fare |

## Regole di lavoro con Nicolò

- Risposte in italiano, brevi e dirette.
- Non prendere decisioni di prodotto da solo: chiedi prima (una domanda alla volta, con opzioni).
- Quando costruisci: fai tu il lavoro e spiega in breve il perché di ogni scelta.
- Per le scelte di layout gli piace vedere più prove (screenshot) e scegliere o mescolarle.
- Le animazioni devono essere belle: nessun limite di durata imposto.
- Si lavora sul branch di sviluppo; si porta su `main` (= app pubblicata) quando Nicolò lo chiede, dopo aver fatto i "Controlli prima di ogni pubblicazione".
- Prove e screenshot solo con il motore di Safari (WebKit), non con Chrome: l'app si usa solo su iPhone e Safari si comporta diversamente. WebKit è installato nell'ambiente cloud "journal" (script di preparazione: `playwright install webkit` + `install-deps webkit`); nei test si usa `webkit` di Playwright con `devices['iPhone 13']`. Unica eccezione: il 3D dei quaderni sulla scrivania, che il WebKit dei test disegna piatto, si controlla con Chromium (vedi "Scrivania e animazioni"); il controllo finale è sempre sull'iPhone.
- Ogni modifica decisa va scritta subito in questo file, e ogni volta che lo si aggiorna si ricontrolla che non ci siano doppioni o contraddizioni.

## Decisioni generali

- Solo iPhone, app solo personale.
- Privacy: PIN all'apertura, dati criptati sul telefono.
- Salvataggio: dati solo sul telefono (cifrati). Backup su Google Drive:
  - Automatico ogni domenica alle 22:00. iOS non lascia svegliare un'app web chiusa, quindi parte alla prima apertura dopo domenica 22:00 (anche prima di mettere il PIN: il file è già cifrato); se l'app è aperta in quel momento, parte alle 22:00.
  - Il login silenzioso con Google si prova una sola volta a settimana (v77): su iPhone spesso fallisce e prima l'app si ricaricava all'infinito. Se fallisce, in basso compare "Weekly backup: tap 'Back up to Drive' below" e il backup si fa a mano.
  - Manuale: menu ⋯ "💾 Back up to Google Drive" (o dalla schermata del PIN). Mentre carica si legge "Saving to Google Drive…" con la percentuale; se Google non risponde si ferma e lo dice (v80: prima il tasto sembrava morto).
  - Ogni backup carica il file nuovo e cancella il precedente: su Drive resta sempre un solo file, il più recente ("Journal backup.json"), dentro la cartella "Journal" (creata dall'app; si può rinominare o spostare, l'app la ritrova). Contiene tutto: tutti i quaderni, foto, impostazioni. Si apre solo con il PIN.
  - Ripristino: menu ⋯ "☁️ Google Drive backup…" → "Restore from Drive"; su un telefono nuovo dalla schermata del PIN. Resta anche il backup/ripristino da file (menu Condividi).
  - Perché non a orario preciso col telefono spento: i dati esistono solo sull'iPhone (a differenza di un artifact di Claude, che tiene i dati sui server di Claude). Il Drive collegato a Claude non vede i dati del journal.
- Notifiche: nessuna.
- Tempo di compilazione libero. Un giorno non compilato resta vuoto finché non lo compili (si possono compilare giorni passati).
- Tecnologia: web app (PWA) su GitHub Pages pubblico. Codice visibile, dati solo sull'iPhone. Più avanti passaggio a Cloudflare (repo privato + accesso con email).
- Priorità: sempre utilizzabile + dati al sicuro.
- Nomi: "Moments to remember" per i giorni (un momento successo); "Thought of the month / of the year" per il pensiero del mese e dell'anno (una riflessione).
- Tutto il testo dentro i quaderni è scritto a mano (anche etichette piccole, intestazioni e scale dei grafici).
- Lingua: tutta l'app è in inglese (quaderni, Hoekédex, quaderno dei sogni, menu, avvisi, pulsanti, PIN, nomi dei mesi). Anche le categorie di spesa: Tobacco, Hash (= fumo/canne), Bar, Restaurant (i vecchi nomi italiani vengono convertiti da soli all'apertura).

## App Expenses (gennaio 2027)

Un'icona sola sul telefono: si apre una schermata di scelta con due riquadri, **Journal** (chiede il PIN, come sempre) ed **Expenses** (si apre subito).
- Expenses senza PIN (scelta di Nicolò): sul telefono le spese NON sono cifrate. Nei backup sì.
- Le spese si aggiungono, correggono e cancellano solo in Expenses. Nel Journal si guardano soltanto: la colonna €, Monthly Expenses ed Expenses of the year si riempiono da sole a ogni apertura.
- Le spese scritte nel Journal prima di Expenses passano di là da sole, la prima volta che si apre il Journal col PIN.
- Stile "A. Chiaro" (scelto fra 3): fondo verde-grigio, un solo verde, font Instrument Sans. Niente rosso e verde sulle spese. Inglese come il Journal.
- Aggiungere: importo col tastierino, poi un tocco sulla categoria = salvato. Compare "Undo" per qualche secondo. Data di oggi, si cambia toccandola (resta quella scelta finché l'app è aperta; a mezzanotte "oggi" si aggiorna da solo). Chiudendo la finestra della nota il testo resta, solo "Cancel" lo butta via. La nota è nascosta: nel recap si vede solo un segnetto, il testo si legge aprendo la spesa.
- Categorie aggiungibili, rinominabili e toglibili da "+ New" (l'ordine dei pulsanti non cambia mai da solo). Togliendo una categoria le sue spese restano. Maiuscole e minuscole non contano: "bar" e "Bar" sono la stessa. Le categorie tolte o rinominate prima di aprire il Journal la prima volta restano tolte o rinominate anche quando arrivano le spese vecchie.
- Recap Day / Month / Year / All: totale, categorie a barre (toccandole si vedono le spese), confronto col mese prima (il mese in corso si confronta con gli stessi giorni, es. "6,88 € more than 1–16 December"), media, grafico dei giorni / mesi / anni. In All c'è "Export as CSV".
- Cancellando una spesa compare "Undo" per 6 secondi, anche se si passa ad Add.
- Le spese con data futura o sopra 99.999,99 € si possono avere solo dal vecchio Journal: si vedono, si correggono e si cancellano; di nuove non se ne possono scrivere.
- Dal Journal si torna alla scelta con la freccia nella schermata del PIN.

## Menu ⋯

Hoekédex, quaderno dei sogni e quaderno annuale si aprono anche da qui (oltre che dalla scrivania).

- 💾 Back up to Google Drive · ↩︎ Restore from a backup file · ☁️ Google Drive backup… (stato, backup ora, ripristino da Drive, copia come file) · 🔒 Lock now
- 📕 Hoekédex · 🌙 Dream journal · 📘 Yearly notebook
- 🎨 Style (scelta dello stile dei quaderni, fase 4)
- ＋ Add monthly objective (aggiunge un obiettivo al mese che stai guardando) · ＋ Add yearly objective (all'anno che stai guardando)
- Sotto: data dell'ultimo backup.

## Come si inseriscono i dati

- Niente barra strumenti. Nell'app di oggi gli strumenti sono 3 penne (nera, verde, rossa) e la gomma, in basso sotto il quaderno. Con la scrivania (fase 5) diventeranno gli strumenti veri descritti in "Scrivania e animazioni → Strumenti".
- Tocchi una penna (si illumina leggermente), poi tocchi la casella.
- Sì/No: verde = Sì, rosso = No.
- Obiettivi: verde = ✓ completato, rosso = ✗ non completato.
- Numeri, due modi decisi da Nicolò (i soldi si scrivono nell'app Expenses):
  - Totali/conteggi (canne del giorno, minuti di Reading, Flip): finestra con − e + che si apre toccando la voce (i pulsanti non si vedono nel quaderno). Canne e Flip di 1 in 1, Reading di 5 minuti in 5. Si salva a ogni tocco, "Done" chiude.
  - Misure (Sleep, Weight, Social): rotella.
- Testi: tastiera iPhone, poi "Confirm" (in fase 5 partirà l'animazione della penna che lo scrive).
- Mood: tocchi la casella mood, scegli tra 5 colori.
- Gomma: la tocchi, poi tocchi il dato da cancellare (per qualche secondo compare "Undo" per annullare).

## Come si guardano i quaderni

- Mensile e annuale si vedono come quaderno aperto: doppia pagina intera (sinistra + destra insieme).
- iPhone in verticale: doppia pagina intera rimpicciolita, si ingrandisce con due dita; da ingrandita il dito sposta la vista.
- Si può girare l'iPhone in orizzontale per vederla più grande (le penne vanno in colonna a destra).
- Larghezza dei fogli: mensile 600 per foglio (doppia pagina 1200), annuale 700 per foglio (doppia pagina 1400).
- Il mensile ha sempre la stessa dimensione, alto come un mese da 31 giorni (1062 px): nei mesi più corti resta vuoto sotto. Tutte e due le doppie pagine del mensile hanno la stessa altezza.
- Dalla scrivania si apre sempre sul mese/anno corrente. Mensile: si apre sulla doppia pagina 1; colpo di dito di lato (o i pulsanti in alto "Grid · Moments" / "Stats · Pics") per la doppia pagina 2.

## Quaderno mensile

Due doppie pagine, disposte come lo sketch di Nicolò.
- Titolo del mese su ogni pagina (es. "DECEMBER 2026"): grande sulle pagine 1 e 3 (le sinistre), in alto a sinistra; piccolo sulle pagine 2 e 4, in alto a destra.
- Misure (in px della doppia pagina): righe dei giorni alte 24; caselle della griglia 22; intestazione verticale delle colonne 116; fascia del titolo in pagina 1 alta 150 (titolo in cima). Le righe dei giorni della pagina 1 e della pagina 2 sono sempre allineate.

### Doppia pagina 1 — sinistra: griglia + grafici
- Colonna dei giorni 1–31 dall'alto in basso.
- Colonne in quest'ordine: Workout, Cold shower | Reading, Social <1.5h | 420, NO Alcohol, NO Procrastination, NO Gambling | Sex, Snowboard | Mood.
- 420: dopo il verde si apre la finestra − / + per il numero di canne (parte da 1), scritto piccolo nella casella senza coprire il colore. Toccando di nuovo la casella verde (senza penna) si riapre per correggerlo.
- Reading: dopo il verde si apre la finestra − / + dei minuti (di 5 in 5, parte da 30); i minuti non si scrivono nella casella, vanno nelle statistiche del mese. Toccando di nuovo la casella verde (senza penna) si riapre.
- Social <1.5h: si colora da solo dal tempo sui social inserito nel grafico (meno di 1 ora e mezza = verde, altrimenti rosso; prima era meno di 1 ora, cambiato da Nicolò, vale anche per i giorni già inseriti). Prima era lo screen time totale (< 3 ore): sostituito, ora si segna solo il tempo sui social media.
- Sex = Sì: apre l'Hoekédex.
- NO Procrastination = niente sega.
- NO Alcohol, NO Procrastination, NO Gambling (scelta di Nicolò): verde = non l'ho fatto, rosso = l'ho fatto; più verde = meglio, come Workout. Prima si chiamavano Alcohol, Procrastination, Gambling e il verde voleva dire "l'ho fatto": i giorni già segnati sono stati invertiti una volta sola all'apertura, così lo storico resta giusto. 420 resta com'era.
- Mood: ultima colonna, voto 1–5: 1 rosso, 2 arancio, 3 giallo, 4 verde chiaro, 5 verde scuro.
- Subito dopo la griglia 3 grafici a linea verticali (scendono con i giorni):
  - Sleep (ore dormite), linea centrale 7,5 h (scala 3–12 h).
  - Weight, giorni fissi 1, 8, 15, 22, 29, linea centrale 68 kg (scala simmetrica attorno a 68).
  - Social (ore e minuti sui social media), linea centrale 1,5 h (scala 0–5 h).
  - Tocchi la riga del giorno nel grafico → rotella → punto e linea.

### Doppia pagina 1 — destra
- In alto (sotto il titolo piccolo), tre riquadri affiancati: Monthly Objectives (lista libera; si aggiungono dal menu ⋯ "Add monthly objective", nel quaderno non c'è il pulsante; penna verde = ✓ completato, penna rossa = ✗ non completato, la stessa penna di nuovo toglie il segno) · Monthly Expenses (resoconto spese del mese: solo le 5 categorie più alte + il totale di tutte, automatico, v80; tocchi una categoria e si apre il resoconto di quella categoria nel mese, giorno per giorno, con ogni spesa separata, es. "Dec 3: 8,00 € · 10,00 €", più numero di spese e totale; solo da guardare, v79) · Thought of the month (pensiero del mese, testo libero). Se il contenuto è tanto, la scrittura si rimpicciolisce da sola per starci tutta (mai scorrevole).
- Sotto, la tabella dei giorni a tutta larghezza del foglio, con le righe allineate alla griglia della pagina 1.
- Sulla stessa riga del giorno: Moments to remember · Song of the day · € (totale speso quel giorno). Colonne: Moments larga (circa 60%), Song of the day più a destra e più stretta, € in fondo a destra. Titoli delle colonne su una riga, con spazio tra Moments e Song.
- Moments to remember: testo libero; sempre intero nella riga del suo giorno (se è lungo, più piccolo e al limite su due righe). Toccandolo si apre il testo intero.
- Song of the day: titolo + artista, con suggerimenti delle canzoni già inserite. Sempre intera: prima un po' più piccola; se non ci sta l'artista diventa le iniziali (YoungBoy Never Broke Again → YBNBA); poi su due righe più piccola.
- €: le spese arrivano dall'app Expenses (v80, prima si scrivevano qui); toccando si vede l'elenco del giorno, solo da guardare; sulla riga solo il totale del giorno, sempre intero: se è grande (es. 130,50) la scrittura si rimpicciolisce finché ci sta, senza puntini (v75). Le categorie si gestiscono in Expenses; iniziali: Tobacco, Hash, Bar, Restaurant.

### Doppia pagina 2 — sinistra: Stats
- Stesso aspetto delle Stats dell'annuale (riquadri).
- Numeri: Joints, Reading minutes, Flip (aggiornato a mano: tocchi il riquadro e si apre la finestra con − e +), Sex, Avg sleep, Avg social time, Avg mood, Weight start/end of month.
- Sotto, senza titolo, i giorni verdi di ogni voce come "6/31" con barretta verde.
- Tutto con confronto con il mese prima ("vs last month").
- Sotto: Song of the month, scritta a mano sulla stessa riga del titolo (titolo + artista, con suggerimenti).
- Wrapped del mese (automatico): le 3 song of the day più presenti nel mese, con ×N.
- In fondo, solo se quel mese c'è qualcosa (tutto automatico dai quadernetti): "Hoekédex: new entries" (N°, nome, bandiera, giorno; tocchi e apri la scheda) e "Dreams" (data + inizio del sogno; tocchi e lo leggi).

### Doppia pagina 2 — destra: Pics of the month
- Una foto per giorno (massimo 1). Solo foto, niente video.
- Le foto sono istantanee stampate: quadrate, cornice bianca più spessa sotto, colori vintage caldi, attaccate all'album con un pezzo di nastro adesivo, un po' storte. Sul bordo bianco sotto è scritto a pennarello giorno + mese abbreviato, es. "1 Dec" (sulla Pic of the month il mese, sulla Pic of the year l'anno). Vale per foto dei giorni, Pic of the month (anche nell'annuale), Pic of the year e foto dell'Hoekédex (queste senza scritta sotto: cosa scriverci si deciderà più avanti).
- I giorni senza foto restano un riquadro vuoto con il numero.
- Pic of the month in grande in basso a destra: scelta tra quelle dei giorni oppure caricata nuova.

## Quaderno annuale (fase 3)

Riassunto dell'anno, una doppia pagina più larga di quella del mensile. Niente voci Sì/No da compilare. Si apre dalla scrivania (quaderno con l'anno) o dal menu ⋯ ("Yearly notebook"), titolo "Year 2026", frecce in alto per cambiare anno. Ogni annata ha il suo titolo sulla doppia pagina, come le schede del mensile (v78): anno grande in cima alla pagina sinistra, piccolo in alto a destra sulla pagina destra; stessi font e misure del titolo del mese.

### Pagina sinistra
- Mood tracker: 12 righe (mesi), caselle dei giorni da sinistra a destra, senza numeri, colorate col mood.
- Stats (su tutta la larghezza, a riquadri): Joints, Reading minutes, Flip, Sex, Avg sleep, Avg social time, Avg mood, Weight start/end of year. Subito sotto, senza titolo, i giorni verdi di ogni voce come "143/365" (366 negli anni bisestili) con una barretta verde. Sex non si ripete tra i giorni verdi.
- Tutto con confronto con l'anno prima ("vs last year").
- In fondo 3 grafici uno sotto l'altro, larghi quanto tutto il foglio, con le medie mensili da Jan a Dec: Sleep (linea 7,5 h), Weight (linea 68 kg), Social media (linea 1,5 h, scala 0–5 h).

### Pagina destra
- In alto a sinistra: Thoughts of the month, 1 colonna da 12 (mese + inizio del testo; tocchi e leggi tutto). Si scrivono nel mensile.
- In alto a destra: Yearly Objectives (lista libera; si aggiungono dal menu ⋯ "Add yearly objective", nel quaderno non c'è il pulsante; ✓ verde / ✗ rossa come nel mensile) + riepilogo dei Monthly Objectives completati (solo le ✓) in ogni mese (es. "Mar 4/6"); sotto il riquadro Thought of the year (pensiero dell'anno, scritto con la penna nera).
- Sotto, su tutta la larghezza, Expenses of the year: a sinistra totale per categoria + totale speso; a destra i 3 mesi più cari (Most expensive months) e i 3 più economici (Cheapest months). Contano solo i mesi in cui c'è almeno una spesa.
- Wrapped (sotto le spese, su tutta la larghezza; spostato dalla pagina sinistra nella v78 per fare posto al titolo): top 5 canzoni apparse più volte come song del giorno o del mese, con ×N.
- In fondo: Pics of the month (le 12 foto del mese) + Pic of the year (scelta tra le 12 oppure caricata nuova).

## Hoekédex (fase 2)

- Quadernetto piccolo, titolo "Hoekédex", sulla scrivania in alto a destra (si apre toccandolo, o dal menu ⋯). Scritto in inglese.
- Si apre in automatico quando nel mensile segni Sex = Sì: "Sex, day N — who?", scegli una scheda esistente (volte +1) o "＋ New card"; poi compare la rotella della durata (STAMINA) e infine torna da solo al mensile. "Later" lascia il Sì senza scheda (o senza durata).
- Una pagina per ragazza. Aprendo l'Hoekédex si vede una doppia pagina con due ragazze affiancate (una a sinistra, una a destra); sfogliando si passa alle due successive. Schede numerate in ordine cronologico (data di ingresso).
- Si vede come il mensile: doppia pagina intera rimpicciolita, zoom con due dita, si sfoglia con un colpo di dito di lato o con le frecce in alto. Numero di pagina in fondo a ogni pagina; se le ragazze sono dispari l'ultima pagina a destra resta bianca. Le righe del pensiero arrivano fino in fondo alla pagina.
- Disposizione della pagina (dallo schizzo di Nicolò), dall'alto:
  - A sinistra "N° 001" (rosso, grande) + nome (o nome e cognome, grande), "since <data di ingresso>", poi la bandiera della nazionalità in grande: bandiera vera, rettangolare, senza riquadro attorno (no stile emoji), con il nome del paese scritto piccolo sotto; tocchi con la penna nera e la scegli da elenco. Sotto, piccolo e facoltativo, BASED IN (dove vive; nome scelto da Nicolò): bandierina del paese + città, es. "BASED IN 🇪🇸 Barcelona" (senza città si vede il nome del paese); con la penna nera si sceglie il paese da elenco e si scrive la città; vuoto non si vede (con la penna nera compare "+ based in"). A destra la foto grande.
  - Tutte le foto sono istantanee come quelle del mese (cornice bianca, nastro adesivo, un po' storte), senza scritta sotto. Tutte le foto dell'Hoekédex sono quadrate 1:1 (scelta di Nicolò), grande compresa: cambia solo la misura; la foto viene ritagliata al centro. I riquadri vuoti hanno la stessa forma.
  - Fila di altre foto: la prima più grande (quadrata, a sinistra) e a destra le piccole, due per riga; all'inizio 2 piccole, se ne possono aggiungere fino a 4 (con la penna nera compare il riquadro "+"). Massimo 6 foto in tutto: grande + media + 4 piccole. Spostare le foto: tieni premuta una foto (con qualsiasi strumento) → si stacca dalla pagina e si alza; la trascini col dito e la lasci su un'altra foto della stessa ragazza → si scambiano; la misura la decide il posto (una piccola portata sulla grande diventa grande e viceversa). Lasciata su un riquadro vuoto ci si sposta. (Animazione più curata più avanti, nella fase 5.) Sotto la prima foto, nello spazio che resta libero, una piccola scheda tecnica facoltativa su tre righe con le etichette: HEIGHT (es. 1,68 m) · HAIR (es. blonde, long) · EYES (es. green). Si tocca con la penna nera: altezza con la rotella, capelli e occhi a testo libero; se è vuota non si vede (con la penna nera compare "+ height · hair · eyes"). Scelta di Nicolò: lì e non in alto, così la bandiera e le foto non scendono.
  - Poi i dati: 3 riquadri AGE · SPOTTED AT · CAUGHT AT (AGE: si scrive l'anno di nascita e accanto compare l'età di oggi calcolata da sola, es. "1999 · 27"; il nome resta AGE per scelta di Nicolò; gli altri testo libero, data e posto = prima volta); poi sulla stessa riga INSTAGRAM (nome utente, testo libero, scritto con @), TIMES e STAMINA, alla stessa distanza tra loro; poi i punteggi: a sinistra le stelle (LOOK in evidenza, sotto FACE, BODY, ASS, TITS a due colonne); a destra, staccati da una linea verticale sottile, il RATING grande in un riquadro e sotto VOICE (sulla stessa linea di ASS · TITS), centrati tra loro.
  - In fondo le righe per il racconto (il pensiero su di lei), fino al fondo della pagina. Solo righe, senza i quadretti della carta. La scrittura galleggia appena sopra le righe: le lettere non toccano la riga, solo le gambe di g, p, q la sfiorano (scelta di Nicolò). Testo normale = scrittura grande; se è lungo, righe e scrittura si rimpiccioliscono insieme finché tutto il testo sta nello spazio (mai tagliato, mai scorrevole).
- FACE, BODY, ASS, TITS: stelle fino a 5, a quarti (es. 4,25 · 4,5 · 4,75), con la penna nera. LOOK: voto estetico complessivo, calcolato da solo come media di FACE, BODY, ASS, TITS (non si scrive). VOICE (come si fa sentire a letto): 5 stelle a quarti, a parte, NON entra nella media del LOOK. RATING (la valutazione della scopata): voto su 10, a quarti (es. 9,75/10). Il numero del voto è sempre in Caveat grassetto grande, in tutti gli stili (scelta di Nicolò: si vede bene). Scelta di Nicolò: stelle per l'aspetto, voto su 10 per il rating.
- TIMES: contatore con le stanghette (4 dritte + quinta in diagonale). Toccando TIMES si apre la finestra − / + per le volte prima del journal (segnate a mano; una scheda del passato parte da 1). Le volte segnate nel mensile (Sex = Sì) si sommano sopra: se ricapita con una ragazza del passato, il conteggio sale da solo.
- STAMINA (la durata): ogni volta che nel mensile segni Sex = Sì e scegli la ragazza compare la rotella ore + minuti (si può saltare con "Later"). Sulla stessa riga di Instagram e Times: con una sola volta si vede solo quella durata (es. "40 min"); da due volte in su "avg" + la media (es. "avg 48 min") e subito dopo, più piccole e di un altro colore, tutte le singole durate. Toccando STAMINA si apre l'elenco: si correggono le durate e si aggiungono quelle "prima del journal" (per le schede del passato).
- Il pensiero è facoltativo.
- Schede del passato (ragazze prima del journal): si aggiungono dal menu ⋯ "＋ Add past card": nome + mese e anno di ingresso (es. "since June 2021", senza giorno). Vanno al loro posto in ordine cronologico, quindi vengono prima delle schede create dal mensile; le nuove finiscono dopo da sole. Poi si completano nell'Hoekédex come le altre. Non compaiono tra le "new entries" del mensile.

## Quaderno dei sogni (fase 2)

- Quadernetto sulla scrivania in alto a destra accanto all'Hoekédex (si apre toccandolo, o dal menu ⋯), titolo "Dreams". Stile appunti: data + sogno scritto libero, occupa lo spazio che serve.
- È un quaderno normale (scelta di Nicolò): pagine di lunghezza fissa e scrittura di grandezza fissa, "scrivo quanto scrivo". I sogni vanno uno dopo l'altro; quando la pagina è piena il sogno continua nella pagina dopo (senza ripetere la data). Numero di pagina in fondo. Si sfoglia a doppie pagine (‹ › o colpo di dito). Il titolo "Dreams" solo sulla prima pagina; "+ dream" subito dopo l'ultimo sogno.
- Si apre sull'ultima doppia pagina scritta (dove si scrive il prossimo sogno); dopo aver salvato un sogno torna lì.
- Un solo sogno per giorno (si dorme una volta). Data di oggi già pronta, si può cambiare per i giorni passati.

## Stile (fase 4)

Direzione decisa da Nicolò:
- Realistico. Interno: carta vera, tutto scritto a mano, molto artistico.
- Riferimenti: post Instagram di bullet journal (priyanshuforreal, kuoyin_, thepageofprogress, dominic.hartt).
- Carta a quadretti in mensile e annuale.
- Penne: scrittura nera (nello stile 4 l'inchiostro è marrone-nero), verde = Sì, rosso = No. Caselle della griglia piene, colorate verde o rosso.
- Hoekédex e quaderno dei sogni: stessa struttura dei quaderni (carta vera, scritto a mano). Le copertine sono descritte in "Scrivania e animazioni".

Decisione: niente stile unico. Restano tutti gli stili e si cambia quando si vuole dal menu ⋯ → "🎨 Style":
- Classic: lo stile di adesso (carta crema, scrittura Caveat).
- 1 · Minimal ink: carta bianca, pennarello nero fine, titoli alti e stretti in maiuscolo, colori smorzati, caselle con bordo nero, riquadri squadrati.
- 2 · Elegant lettering: carta avorio, titoli in corsivo calligrafico (non tutto maiuscolo), colori profondi, riquadri chiusi solo da una riga sopra e sotto.
- 3 · Pastel: carta bianca morbida, colori tenui, caselle arrotondate, nastro adesivo a righe pastello sui titoli, riquadri con angoli tondi.
- 4 · Vintage fountain pen: carta crema invecchiata con bordi scuri, inchiostro marrone-nero, caselle ad acquerello, riquadri storti fatti a mano, titoli sottolineati a onda.
- 5 · Marker pop: carta bianca con quadretti azzurri, titoli a pennarello grosso con evidenziatore, caselle a tratteggio, nastro adesivo azzurro sui titoli.
- Lo stile scelto vale sempre per tutti i quaderni (mensile, annuale, Hoekédex, sogni): carta, quadretti, inchiostro, scrittura, titoli, colori delle caselle, righe e bordi, grafici, stelle, riquadri delle foto e bandiere dell'Hoekédex (colori e bordo adattati allo stile, restano riconoscibili). Nel codice nessun colore fisso dentro i quaderni: si usano le variabili dello stile (`--ink`, `--r`, `--g`, `--paper`, `--star`…). Menu, finestre e penne non cambiano: cambieranno con la scrivania (fase 5).
- Evidenziatore e nastro adesivo negli stili sono solo decorazione della pagina, non strumenti per scrivere.

In futuro (idea di Nicolò, da fare più avanti): scegliere i singoli elementi (carta, inchiostro/scrittura, titoli, colori e forma delle caselle, riquadri, decorazioni come nastro o evidenziatore) per comporre la pagina come si vuole.

## Scrivania e animazioni (fase 5)

### Aspetto e metodo
- Scena in prima persona: scrivania di legno caldo medio, di notte, lampada d'ottone in alto a sinistra con luce calda.
- Aspetto FOTOGRAFICO (scelto da Nicolò dopo 3 prove: illustrata, fotografica, 3D). Metodo (dalla ricerca "Scrivania fotorealistica animata"): una foto AI master + poche varianti con la stessa inquadratura (modifiche della foto), oggetti ritagliati in livelli separati e animati dal codice; ritagli e pulizie fatti in locale gratis. Tutto ciò che cambia nel tempo (etichette anno/mese, scrittura dei dati, colore del pennarello, foto che si sviluppa) lo disegna il codice, così non si rigenera mai niente. Prima di ogni generazione si dice il costo a Nicolò.
- Immagine master: `assets/scene/src/desk-v2.webp` (job Higgsfield ae218815-730a-4df0-b25e-5881afce8c84). Nell'app si usa `assets/scene/desk-clear.webp`: la stessa foto senza nessuno dei 4 quaderni (unione di `src/desk-empty.webp` e `src/desk-clear-ai.webp`, la versione senza Hoekédex e Dreams generata con Higgsfield, 0,75 crediti); i quaderni sono tutti ritagli. Dalla v70 nella foto non ci sono neanche penna nera, pennarelli e gomma (tolti con Higgsfield, 1 credito, e uniti alla foto solo in quella zona): sono ritagli a parte. La foto con le penne resta in `src/desk-clear-pens.webp`.
- Provato e scartato: il cassetto con Hoekédex e Dreams dentro (l'animazione non convinceva). Le immagini col cassetto (`assets/scene/src/desk-drawer-*.webp`) non si usano più.

### Disposizione sulla scrivania
- In basso, vicino a te: quaderno annuale (grande, a sinistra) e mensile (piccolo, a destra), neri con elastico nero ed etichetta crema VUOTA nella foto: anno e mese li scrive il codice con scrittura a mano e cambiano da soli ogni mese/anno.
- In alto a sinistra vicino alla lampada: l'astuccio di tela verde oliva con zip, CHIUSO; accanto penna nera, pennarello verde, pennarello rosso e gomma.
- In alto a destra, nella zona più buia: Hoekédex e Dreams uno accanto all'altro.
- Copertine:
  - Mensile e annuale: neri, elastico nero, etichetta crema (testo dal codice).
  - Dreams: blu scuro, elastico nero, etichetta crema con scritto solo "Dreams".
  - Hoekédex: rosso bordeaux opaco, elastico nero, titolo "HOEKÉDEX" impresso a secco nella copertina (niente etichetta). Copertina DEFINITIVA scelta da Nicolò: `docs/riferimenti/hoekedex-copertina.png` (simbolo a linee curve aperte dentro il cerchio diviso da una linea orizzontale, solo linee impresse; sottotitolo "FIELD RESEARCH UNIT", tre barre in alto a sinistra, sei pallini in alto a destra, placca scura impressa in basso). Nella foto: stesso disegno in bordeaux opaco.

### Strumenti
- Fuori sul tavolo (i più usati): penna nera (scrive tutto: testi, numeri, punti dei grafici), pennarello verde (Sì) e pennarello rosso (No) per colorare le caselle del giorno, gomma.
- Dentro l'astuccio: i 5 pennarelli del mood, penna verde (✓ sugli obiettivi completati), penna rossa (✗ sugli obiettivi non completati, mensili e annuali).
- Il verde del Sì deve restare diverso dal verde scuro del mood 5.

### Fatto (nell'app)
- Dopo il PIN si apre la scrivania con l'entrata "ti siedi" (la vista scende e si assesta, il buio si dissolve).
- Tocchi un quaderno → si apre SULLA scrivania con la stessa animazione 3D del mensile: mensile (mese corrente), annuale (anno corrente), Hoekédex, Dreams. Annuale e mensile, che stanno dove si apre il quaderno, vengono spinti di lato; Hoekédex e Dreams vengono davanti da lontano (scelta di Nicolò). Da ogni quaderno il pulsante ⌂ in alto a sinistra lo richiude e torna alla scrivania. Il menu ⋯ c'è anche sulla scrivania.
- Copertine (v63): sotto l'elastico la copertina continua uguale al resto (grana e luce ricostruite, niente fasce); le etichette di annuale e mensile sono rettangoli puliti con gli angoli arrotondati come nella foto (tolti i pezzi d'etichetta vicino all'elastico).
- Annuale: si apre sull'anno corrente; ‹ › gira il foglio e cambia anno. Hoekédex: si apre sulla prima doppia pagina. Dreams: sull'ultima doppia pagina scritta. I quaderni più larghi del mensile (annuale, Hoekédex, Dreams) da aperti si appoggiano un po' più piccoli, così si vedono interi.
- Mensile (mese corrente): animazione 3D del prototipo approvato (annuale spinto via, elastico, copertina). Ogni mese è un quaderno suo: si apre all'inizio, senza sfogliare fogli vuoti; la prima pagina sinistra è dentro la copertina (scelta di Nicolò). Alla fine le pagine vere del mese stanno sulla carta del quaderno aperto, in prospettiva, con la luce della lampada; si tocca e si scrive anche così. Con due dita ingrandisci tutta la scena insieme, come una foto: la pagina resta giù sul tavolo in prospettiva, non si raddrizza (scelta di Nicolò, al posto del raddrizzamento); da ingrandito un dito sposta la vista. Cambiando doppia pagina (Grid/Stats o colpo di dito di lato) o mese (‹ ›) gira un foglio vero sul dorso: avanti da destra a sinistra, indietro al contrario. ⌂ chiude: tutto si riavvolge (più veloce) e il quaderno torna chiuso al suo posto.
- Comandi sui quaderni aperti: restano ‹ mese › e Grid/Stats, piccoli e trasparenti sopra la scena. I 4 pulsanti delle penne in basso spariscono: si usano le penne vere (v70). Nella vista piatta (dal menu ⋯) i pulsanti restano.
- Penne vere (v70): penna nera, pennarello verde, pennarello rosso e gomma sono ritagli della foto (`pen-*.webp`) con la loro ombra fotografata (`sh-*.webp`): a riposo la scrivania è identica alla foto. Tocchi una penna → si alza un po' dal tavolo (sale e si ingrandisce appena, l'ombra diventa più grande, sfumata e spostata) e resta alzata: è quella in mano. Toccandola di nuovo torna giù; toccandone un'altra si scambiano. Si prendono sulla scrivania, a quaderno aperto e a qualunque ingrandimento, ovunque si vedano (non dove le copre il quaderno). Il tocco usa l'asse di ogni penna nella foto (`PENS` in app.js), con un po' di margine per il dito.
- Penna che scrive (v71): a quaderno aperto sulla scrivania, quando un dato cambia sulla pagina, la penna che hai in mano vola dal tavolo alla pagina (stessa grandezza di quella sul tavolo, alzata con la sua ombra), lo scrive e torna al suo posto. In tutto ~1,2 s (scelta di Nicolò: veloce anche per i testi lunghi). Penna nera: il testo compare dietro la punta, riga per riga. Pennarello verde e rosso: colorano la casella con due passate. Gomma: strofina avanti e indietro e la scritta sparisce. Se cambiano più pezzi (es. totali), la penna scrive quello più vicino al tocco e gli altri compaiono alla fine. Niente penna con Annulla, nella vista piatta e quando si gira pagina. Come funziona: la pagina vera resta invisibile (come contro la pagina mezza bianca) e l'animazione si fa sulla copia sotto, sostituendo solo i pezzi cambiati; alla fine la pagina vera ricompare uguale. Codice: `pwWatch`/`pwRun` in app.js (si accorge da solo dei cambi della pagina, per tutti e 4 i quaderni). Dove va la punta (v72): Safari sbaglia le misure degli elementi in 3D da ingrandito (la penna finiva accanto al punto), quindi la pagina vera si misura senza prospettiva e si porta sullo schermo con la stessa prospettiva che la mette sulla carta (`pwMap`); così la punta segue anche lo zoom fatto mentre scrive.
- Scena: la foto è `assets/scene/desk-clear.webp` (senza i 4 quaderni); i quaderni sono ritagli raddrizzati con spessore vero (copertina `nb-*.webp` senza elastico + elastico a parte `el-*.webp`: `year`, `month`, `hoek`, `dreams`) su un tavolo 3D con la prospettiva della foto, con anno e mese scritti dal codice sulle etichette.

### Da fare (decisi da Nicolò)
Niente mani nelle animazioni (scelta di Nicolò): gli oggetti si muovono da soli.
1. Apertura del quaderno (✅ approvata da Nicolò e messa nell'app per il mensile; ✅ annuale, Hoekédex e Dreams allo stesso modo (v62, provati sull'iPhone); ✅ penne vere sulla scrivania (v70); prototipo: `prototypes/open/apertura.html`): toccandolo parte l'animazione e il quaderno APERTO resta appoggiato sulla scrivania con la scrivania di contorno (legno, lampada, astuccio, penne). Non più una schermata a tutto schermo: le pagine vere dell'app stanno sul quaderno aperto; zoom con due dita per avvicinarsi e scrivere. Gli strumenti diventano quelli veri sulla scrivania.
   - Fatto nel prototipo (seconda prova, approvata come direzione: "così è già meglio"):
     - 3D vero con la prospettiva della foto: tavolo inclinato di 19,6°, camera a 2940 px, calcolati dai due quaderni della foto.
     - Foto della scrivania senza i due quaderni neri (`assets/scene/src/desk-empty.webp`, generata con Higgsfield, 1,75 crediti); i quaderni sono ritagli della foto vera, raddrizzati.
     - L'altro quaderno viene spinto di lato (parte deciso, l'attrito lo rallenta, ruota un po') e resta sul tavolo.
     - Il quaderno viene davanti, la copertina (con spessore) gira sul dorso in 3D, poi si sfogliano tre fogli fino alla pagina giusta (nell'app tolti: il quaderno del mese si apre all'inizio).
     - Quaderno aperto dentro la scena: carta tinta dalla luce calda della lampada (come le etichette crema della foto), ombra nella piega, bordo nero della copertina, spessore del blocco pagine.
   - Richieste di Nicolò sulla seconda prova, fatte nella terza (approvate e nell'app):
     - Elastico (quinta prova, dalla ricerca approfondita `reports/Elastico quaderno apertura 3D.md`): largo circa 6 mm, cucito nella copertina DIETRO in alto e in basso, a circa 18 mm dal bordo destro; da chiuso passa sopra il bordo alto, scende sulla copertina davanti e torna dal bordo basso. Si sfila senza mani: il centro si alza e va verso destra piegandosi a curva "<", gli estremi scivolano lungo i bordi alto e basso fino agli angoli arrotondati, si libera prima l'alto e subito dopo il basso, poi scatta veloce attorno al bordo destro con un piccolo rimbalzo smorzato e resta in piedi contro il bordo della copertina dietro (dall'alto si vede solo una linea sottile). Poi si apre la copertina; l'elastico non si muove più.
     - L'altro quaderno è spinto più lontano (esce quasi tutto dallo schermo), così il quaderno aperto non ci finisce sopra.
   - Zoom: prima scelta "si raddrizza zoomando", poi cambiata da Nicolò dopo la prova sull'iPhone: si ingrandisce tutta la scena e la pagina resta in prospettiva sul tavolo.
   - Prova: il WebKit dei test qui disegna il 3D piatto (limite del computer di prova, non dell'iPhone); i video del 3D si registrano con Chromium e il controllo finale è sull'iPhone.
2. Penna che scrive a mano ogni dato inserito.
3. ✅ Astuccio (v73, scelte di Nicolò): a quaderno aperto sulla scrivania tocchi la casella del mood → scegli il colore → l'astuccio si apre (la zip si apre lungo la sua linea, la sagoma non cambia), dalla fessura esce il pennarello di quel colore, colora la casella e rientra, l'astuccio si richiude. Obiettivi (mensili e annuali): tocchi la casella → scegli ✓ Done o ✗ Not done (o Remove mark, senza animazione) → esce la penna verde o rossa e segna. Gli strumenti dell'astuccio non si toccano: si sceglie dal quaderno (non devono vedersi tutti nell'astuccio). Nella vista piatta (menu ⋯) obiettivi come prima, con penna verde/rossa. Immagini: `case-open.webp` (astuccio aperto, Higgsfield 1 credito, origine `src/case-open-ai.webp`) e i ritagli `tool-m1..m5`, `tool-ok`, `tool-no` presi da una prima prova con l'astuccio spalancato (`src/case-open-tools-ai.webp`, 1 credito; aveva 4 pennarelli: il giallo è il verde chiaro ricolorato). Codice: `CASE_TOOLS`, `PW.case` e `pwRun` in app.js.
4. ✅ Sex verde sulla scrivania (v76, scelte di Nicolò): segni Sex = Sì nel mensile → il mensile si chiude, si apre l'Hoekédex e chiede chi. Scheda esistente: gira fino alla sua pagina, la penna aggiunge la volta, chiede la stamina, poi l'Hoekédex si chiude e si riapre il mensile. Scheda nuova: va sulla prima pagina vuota, la penna scrive la scheda, chiede la stamina e resta sull'Hoekédex (al mensile si torna a mano). "Later" sulla domanda "chi" riapre il mensile. Nella vista piatta resta come prima. Codice: `hoekPick3d()` in app.js; `nbOpen(kind, {y, m})` apre il mensile di quel mese.
5. Foto: quando aggiungi una foto, arriva, si attacca all'album col nastro e si "sviluppa" dal grigio ai colori come un'istantanea (provata e messa da parte per farla con le altre animazioni).
6. "Tocca per saltare" le animazioni, attivabile dalle impostazioni.
7. ✅ Annuale come archivio di annate (v78, idea di Nicolò): ogni annata ha il suo titolo sulla doppia pagina, come le schede del mensile (vedi "Quaderno annuale").

## Piano a fasi (approvato)

1. **Mensile completo funzionale** — app sulla Home, PIN, dati criptati, backup manuale, tutte e 2 le doppie pagine. Grafica semplice su carta a quadretti.
2. **Hoekédex e quaderno dei sogni** — funzionanti, collegati al mensile.
3. **Quaderno annuale** — riassunto automatico.
4. **Stile realistico** — carta vera, scrittura a mano.
5. **Scrivania e animazioni**.
6. **Sicurezza ed extra** — backup automatico su Google Drive (✅ anticipato, vedi Decisioni generali), passaggio a Cloudflare.

Ogni fase si prova sull'iPhone prima di passare alla successiva.

## Controlli prima di ogni pubblicazione su `main`

Riassunto delle regole (descritte nelle sezioni sopra) che si sono già rotte una volta e non devono rompersi più. Ricontrollarle tutte con il motore di Safari (WebKit) e con dati lunghi prima di ogni push su `main`:
1. Monthly Objectives, Monthly Expenses, Thought of the month: se il contenuto è tanto la scrittura si rimpicciolisce e si vede tutto. Mai scorrevole, mai tagliato.
2. Moments to remember: sempre interi nella riga del loro giorno (più piccoli, al limite su due righe). Mai "…".
3. Song of the day: sempre intera (prima più piccola, poi iniziali dell'artista, poi due righe). Mai "…".
4. Titoli delle colonne (Moments to remember · Song of the day · €) su una riga, con spazio tra Moments e Song.
5. Il mensile è sempre alto come un mese da 31 giorni, anche a febbraio; le righe dei giorni di pagina 1 e pagina 2 sono allineate.
6. Funziona con tutti gli stili del menu "🎨 Style" (font diversi = misure diverse) e tutti i quaderni seguono lo stile scelto (nessun colore fisso).
7. Le misure vanno verificate anche quando i font arrivano in ritardo (prima apertura su iPhone): Safari si comporta diversamente da Chrome.
8. Ogni quaderno (mensile, annuale, Hoekédex, Dreams) si apre e si vede intero sia dalla scrivania sia dal menu ⋯.
9. Aumentare `VERSION` in `sw.js`.

## Note tecniche

### File e pubblicazione
- File: `index.html` (scelta dell'app), `journal.html` + `style.css` + `app.js` (Journal), `expenses.html` + `expenses.css` + `expenses.js` (Expenses), `exp.js` (dati delle spese, usato da tutti e due), `sw.js` (offline), `manifest.webmanifest` (rotazione libera), icone in `icons/`, bandiere in `flags/`, scrivania in `assets/scene/` (sorgenti in `assets/scene/src/`), riferimenti grafici in `docs/riferimenti/`, prototipi in `prototypes/`.
- Pubblicazione: GitHub Pages da branch `main`, cartella root (nessun passaggio di build, quindi niente GitHub Actions).
- `VERSION` in `sw.js`: va aumentata a ogni aggiornamento, altrimenti l'iPhone può tenere i file vecchi (vedi i controlli prima di pubblicare).

### Dati e cifratura
- IndexedDB (db `journal`, store `kv`). Ogni record è cifrato con AES-GCM; chiave da PBKDF2(PIN, salt). Senza PIN i dati e i backup sono illeggibili. Se il PIN si dimentica i dati non si recuperano.
- Safari: niente Promise/await dentro le transazioni IndexedDB (le chiude prima di Chrome). Usare gli onsuccess come in `tx()` in `app.js`.
- Record:
  - `meta`: salt, verifica PIN, data ultimo backup (non cifrato).
  - `settings`: categorie di spesa, stile scelto (`theme`: '' = Classic, `th-1`…`th-5`).
  - `m:AAAA-MM`: dati del mese (`noV: 1` = colonne NO … già invertite; giorni, obiettivi `{t, done, fail}`, flip, song del mese, pensiero = Thought of the month).
  - `y:AAAA`: dati propri dell'anno (`obiettivi`, `pensiero` = Thought of the year, `fotoAnno`).
  - `h`: Hoekédex `{cards:[…]}`. `s`: sogni `{items:{'AAAA-MM-GG': testo}}`.
  - Foto (ognuna un record cifrato): `p:AAAA-MM-GG` (giorno), `p:AAAA-MM-mese` (mese), `p:AAAA-anno` (anno), `p:h:<id scheda>:media|grande|<id foto piccola>` (Hoekédex: `grande` = foto grande in alto, `media` = prima foto della fila, più grande; le piccole fino a 4).
- Bandiere: file SVG in `flags/` (uno per paese dell'elenco, dal pacchetto flag-icons, licenza MIT in `flags/LICENSE-flag-icons.txt`). Sono dentro l'app: nessuna richiesta esterna, funzionano offline. L'emoji della bandiera resta solo nell'elenco di scelta (le liste di sistema non mostrano immagini).
- Scheda Hoekédex: campo `ig` = Instagram; `eta` = anno di nascita (riquadro AGE); `height` (cm), `hair`, `eyes`; `liv` (codice paese dove vive) e `city` = BASED IN; `face`, `body`, `ass`, `tits`, `voice` (stelle, a quarti; il vecchio `look` era il viso ed è convertito in `face` all'apertura), `voto` (rating su 10, a quarti); `pastDur` = durate prima del journal (minuti); la durata di ogni volta del mensile sta nel giorno (`hoekMin`, minuti); `past: true` = scheda del passato (`entry` = AAAA-MM-01, si mostra solo mese e anno); `pastTimes` = volte segnate a mano, sommate ai giorni del mensile in `hoekCount()`.
- Le chiavi interne dei dati restano in italiano anche se le scritte sono in inglese (es. `procrast`, `doccia`, `azzardo`, `sonno`, `peso`; `screen`/`screen3` = tempo sui social): non rinominarle, altrimenti si perdono i dati già inseriti.
- Backup: file `.json` con tutti i record cifrati; si ripristina solo con lo stesso PIN.
- Google Drive: login OAuth "implicit" con redirect alla pagina di Google e ritorno all'app (niente popup, che sulle app web di iPhone non funzionano bene); permesso `drive.file` (l'app vede solo i file che crea). ID client in `GOOGLE_CLIENT_ID` in `app.js` (OAuth "Applicazione web" su Google Cloud, origine autorizzata `https://d92jtcjvhj-png.github.io`, URI di reindirizzamento `https://d92jtcjvhj-png.github.io/journal/`). Il token dura 1 ora: alla domenica l'app torna da Google in automatico (`prompt=none`), senza chiedere nulla se il consenso c'è già. Stato in `localStorage` `jr.drive` (collegato, data ultimo backup, token). I file hanno `appProperties.journal = backup`; dopo ogni caricamento si cancellano gli altri.
- Service worker: tiene in copia solo i file dell'app e i font; le richieste a Google (Drive, login) vanno sempre in rete.
- Salvataggio: ogni modifica si salva da sola subito, a fine tocco (`later()`). I salvataggi dello stesso record sono numerati: uno vecchio, cifrato più lentamente, non scrive mai sopra uno più nuovo.
- Safari: se si cambia pagina mentre IndexedDB sta scrivendo, il database si blocca per tutte e due le app. Per questo le frecce verso la scelta passano da `EXP.exit()`, che aspetta la fine delle scritture (`EXP.idle()`, nel Journal `quiet()`) per al massimo 2 secondi; durante un ripristino aspetta che finisca. Ogni nuovo link interno che parte da una pagina che scrive deve fare lo stesso.

### Spese (`exp.js`)
- Record `exp` (in chiaro): `{v, mig, cats:[nomi], items:[{id, c: centesimi, cat, d: 'AAAA-MM-GG', n: nota, t}]}`. È l'unica fonte delle spese. `EXP.change(fn)` legge, modifica e salva in una sola transazione.
- All'apertura del Journal `loadSpese()` chiama `EXP.sync()` e copia le spese in `dd.spese` di ogni giorno: le pagine le leggono da lì come prima. Quella copia finisce anche nei mesi salvati, ma non conta: viene rifatta a ogni apertura. `mig: 1` = spese vecchie già importate. Finché è 0 il record tiene anche `off` (categorie tolte) e `ren` (rinominate), che l'importazione rispetta e poi cancella.
- Backup: `EXP.seal()` toglie `exp` e mette `expz:…`, cifrato con una chiave pubblica (`expk`; la parte privata è cifrata col PIN). Serve perché il backup parte anche prima del PIN. Dopo un ripristino `EXP.sync()` riapre `expz:…` al primo PIN: la base è il backup (spese e categorie), sopra si aggiunge quello che si è scritto in Expenses dopo il ripristino. Se Expenses è stata usata prima del primo PIN il backup settimanale non può partire: si riprova subito dopo lo sblocco, senza mai aprire il login di Google.
- iOS tiene separati i dati di due icone diverse: per questo è una sola app con la scelta all'inizio, e non due app.
- Google torna sempre a `/journal/` (indirizzo registrato): `index.html` rimanda subito a `journal.html` se nell'indirizzo c'è `state=`.
- `sw.js`: scelta ed Expenses si aprono dalla copia salvata senza aspettare la rete (`FAST`, solo indirizzi senza `?`); si aggiornano solo aumentando `VERSION`. Il Journal carica `exp.js?j`, che arriva dalla rete come `app.js`: così le due versioni vanno sempre insieme.
- La fascia scura in alto in Expenses serve perché l'orologio dell'iPhone è sempre bianco (`black-translucent`).

### Doppia pagina e zoom
- Mensile (`#sp0`, `#sp1`), annuale (`#sp2`), Hoekédex (`#sp3`, doppia pagina `S.hkSpread`) e Dreams (`#sp4`, doppia pagina `S.sgSpread`, pagine `#sg0/#sg1`) stanno nello stesso contenitore con lo zoom. Larghezza fissa: 1200 px (600 per foglio), 1400 px l'annuale (700 per foglio) (`spreadW()` in `app.js`), rimpicciolita con `transform: scale` per stare nello schermo; sulla scrivania la larghezza è quella del quaderno 3D (vedi "Scrivania").
- Hoekédex, il pensiero in fondo alla scheda: `fitHk()` prova distanze tra le righe da 30 a 10 px finché il testo ci sta, misurando con le misure di impaginazione (`offsetTop/offsetHeight`, valgono anche in 3D; con `getBoundingClientRect` la prospettiva falsava il calcolo). Poi sposta le righe (`background-position`) a 0,22 × distanza tra le righe sotto la base vera della scrittura, letta dal segnaposto `.hk-bl` all'inizio del testo: funziona con qualunque font. Sotto il testo lo sfondo è `--paper` pieno, così i quadretti non passano in mezzo alle lettere.
- Dreams: `sgPaginate()` riempie una pagina nascosta alta `SG_H` (883 px) sogno per sogno; un sogno che non ci sta si spezza per parole (ricerca binaria) e continua nella pagina dopo come `.sg-e.cont`. `renderSogni()` mostra le due pagine della doppia pagina; `sgTurn(dir)` gira.
- Zoom con due dita gestito a mano (lo zoom di sistema di Safari è bloccato). Il colpo di dito di lato gira pagina (mensile, Hoekédex, Dreams) solo quando non è ingrandito.

### Stili e testi
- Lettere accentate (v65): Gaegu (stile 3) e Nanum Pen Script (testo dello stile 4) non hanno à è é ì ò ù ç ñ ü … – — « » ° € e il telefono le scriveva con un altro font. In `assets/fonts/` ci sono font piccoli ('Gaegu Acc', 'Nanum Pen Acc') con quelle lettere costruite dai tratti dello stesso font (lettera + accento del font, la ì senza puntino, il € dalla C del font con due trattini); stanno subito dopo il font nelle variabili `--ht/--hb`, quindi il browser li usa solo per le lettere mancanti. Si rifanno con `assets/fonts/make-acc.py` (fontTools) partendo dai file latin di Google Fonts. Tutti gli altri font (Caveat, Amatic SC, Patrick Hand, Kaushan Script, Shadows Into Light Two, Covered By Your Grace, Permanent Marker, Kalam) hanno già tutte le lettere italiane (controllato).
- Font scritti a mano tramite variabili CSS: `--ht` (titoli) e `--hb` (tutto il resto); ogni stile le cambia. I font arrivano da Google Fonts.
- Ogni stile è una classe `th-1`…`th-5` su `<body>` (in `style.css`, sezione "FASE 4"); il colore delle caselle piene è in `--cc`.
- Testi sempre interi: `fitP1()` (righe dei giorni) e `fitBoxes()` (riquadri in alto) misurano con le posizioni reali sullo schermo (`getBoundingClientRect` diviso lo zoom) contro misure fisse (altezza riga `--row`, bordo del riquadro). Non usare `scrollHeight`/`offsetWidth` dei pulsanti: su Safari sbagliano. Si rimisura quando i font sono pronti e comunque dopo 0,4 / 1,5 / 3,5 secondi da ogni aggiornamento (`refitSoon()`), perché Safari non sempre avvisa quando un font è caricato.

### Scrivania
- `#deskScene` in `index.html`: la foto (1520×2688) copre lo schermo (`--k`); zone da toccare (`data-go`) ed etichette in px della foto. In `app.js`: `setView('desk')`, `deskIntro()`, `deskBack()`, `deskLabels()`. L'immagine è nella cache del service worker (funziona offline).
- Tavolo 3D in `#deskScene`: `#dsView` (perspective 2940px, origine 760/1344) > `#dsTable` (rotateX 19,64°) con i 4 ritagli `.ds-nb` (`#dsYearNb`, `#dsMonthNb`, `#dsHoekNb`, `#dsDreamsNb`: copertina `.top` alzata di `--T`, lati `.sdB/.sdR/.sdL` color `--nbc`) e `#nb`, un solo quaderno 3D costruito già aperto che fa da tutti e 4. `NB_CFG` in `app.js` per ogni quaderno: posizione e rotazione del ritaglio sul tavolo (x, y, w, h, r), misure della pagina 3D (pw, ph), misure della pagina dell'app (cw, ch), spessore T, posizione dell'elastico elX, colore, copertina, etichetta. `nbConfig(kind)` prepara `#nb` (variabili `--pw --ph --nbc --nbSW`). Le pagine dell'app sono rimpicciolite di s = ph/ch e la doppia pagina è larga `--nbSW` = 2·pw/s con le pagine centrate (margini uguali), così la copertina non si deforma. La scala vera si ricalcola dall'altezza della pagina (`nbScale()`, chiamata da `nbFit()`): uguale in larghezza e altezza, così le foto non si deformano anche se la pagina è più alta del previsto (Hoekédex con tante foto). `c.f` rimpicciolisce da aperti i quaderni più larghi del mensile (stanno interi nello schermo). `#deskScene` ha `overflow:clip`: con `hidden` il browser lo faceva scorrere di lato e il quaderno aperto finiva fuori centro. In `app.js` (sezione "quaderno che si apre sulla scrivania"): `nbOpen(kind)`, `nbPlay()` (tutte le animazioni finiscono a `NB_END` così `nbClose()` le riavvolge insieme con `reverse()`), `nbReset()` (al PIN), `nbPages()` copia la doppia pagina del quaderno aperto (`nbSpread()`; senza id: `#p0/#p1` diventano `.pg0/.pg1`, per questo il CSS usa `:is(#p0,.pg0)`) nella carta 3D, solo da guardare.
- Pagine vere sul quaderno 3D: classe `desk3d` su `<body>` (scena dietro con z-index 0, comandi sopra). `nbCorners()` legge sullo schermo i 4 angoli della carta (marcatori `.nb-mk`, misurati dal browser con la prospettiva), `homography()` calcola la `matrix3d` che porta `#spreads` su quegli angoli; `nbFit()` (chiamata da `applyZoom()` e `camSet()`) la ricalcola con lo zoom della scena: `CAM` {s,x,y} è una trasformazione su tutto `#deskScene` (gesti in `camTouch()`, al posto dello zoom con lo scorrimento), gli angoli misurati vengono trasformati allo stesso modo. Sulla scrivania `#book` copre tutto lo schermo. `nbTurn(dir, change)`: copie delle pagine vecchie e nuove sulla carta e sul foglio `#nbLeaf`, le pagine vere nascoste (`nbTurn` su body) finché il foglio gira. `.nb-light` dentro `#spreads` è la luce della lampada sulle pagine vere.
- Attenzione Safari: la fine delle animazioni del quaderno si aspetta con un timer (`NB_END`, 780 ms per il foglio), MAI con `animation.finished`: su WebKit quella promessa a volte non arriva e l'app restava bloccata con i comandi nascosti (bug della v58). `NB.gen` fa ignorare i timer di un'apertura/chiusura vecchia.
- Leggerezza per l'iPhone: le copie delle pagine nel quaderno 3D contengono una sola pagina ciascuna (`nbCopy(sp, 'l'|'r')`) e restano sotto le pagine vere: quando scrivi un dato Safari ridisegna le pagine in prospettiva con un attimo di ritardo, e senza la copia sotto la pagina spariva per mezzo secondo (bug della v60). Non bastava (v62: sull'iPhone mezza pagina bianca per un secondo): ora `nbHold()` (in `renderAll()`) rende la pagina vera quasi invisibile per 0,75 s mentre Safari la ridisegna, si vede la copia sotto, poi la pagina vera ricompare; `nbSync()` aggiorna la copia 1,1 s dopo ogni `renderAll()`.
- Luce della lampada sulle pagine vere: livello `.nb-light` in `mix-blend-mode: multiply` sopra le pagine (tinge carta, foto e riquadri). Non cambiarne l'aspetto (scelta di Nicolò): nella v67 era stata spostata nello sfondo della carta per evitare una striscia bianca che Safari ogni tanto lascia sulla pagina, ma veniva peggio ed è tornata com'era (v68). La striscia bianca la causava altro (risolto nella v69): nell'Hoekédex la doppia pagina si allarga quando la pagina è più alta (`nbScale()`), ma il contenitore `#spreads` e la luce dentro restavano larghi come prima, così l'ultima parte della pagina destra restava senza luce (bianca) e un po' spostata. Ora `applyZoom()` e `nbFit()` aggiornano prima la larghezza.
- `-webkit-text-size-adjust:100%` su `html` (v67): senza, Safari su iPhone ingrandiva da solo il testo delle pagine larghe (le doppie pagine sono molto più larghe dello schermo); il testo cambiava misura ma le righe disegnate no, e il pensiero dell'Hoekédex non stava sulle righe. I test con WebKit qui non lo mostrano: si vede solo sull'iPhone.
- Copertine del quaderno 3D: tutte caricate e decodificate all'avvio (`NB_IMGS`) e `nbOpen()` aspetta che la copertina sia pronta prima di partire (v62: aprendo Hoekédex o Dreams per mezzo secondo il quaderno era nero). Il foglio che gira si svuota (`nbFree()`). Niente copie sulla copertina che gira (lì la pagina compariva a metà, bianca).

### Collegamenti tra quaderni
- Il giorno del mensile con Sex = Sì tiene `hoek: <id scheda>`. Le volte della scheda = volte segnate a mano (`pastTimes`) + questi giorni: se cancelli il Sì o lo metti rosso, la scheda scende di 1.
- Cancellare una scheda Hoekédex: gomma sul nome (chiede conferma). I Sì nel mensile restano, scollegati.
- L'annuale è quasi tutto calcolato dai mesi. Thoughts e pics of the month nell'annuale sono in sola lettura: si scrivono nel mensile.
- Wrapped: conta song del giorno + song del mese con lo stesso titolo e artista.
