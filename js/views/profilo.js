import { html, raw, esc, icone, conta, toast, conferma, chiediTesto, mostraFoglio, isIOS, isStandalone, formattaBytes, formattaData } from '../ui.js';
import { store, impostazioni, salvaImpostazioni, esportaBackup, leggiBackup, applicaBackup, riassuntoBackup } from '../store.js';
import { APP_VERSION } from '../version.js';
import { controllaAggiornamenti } from '../app.js';
import * as A from '../allenamenti.js';
import { analizzaCsv, convertiHevy } from '../hevy.js';
import { sbloccaAudio, suonaFineRiposo, avviaTimerIphone } from '../timer.js';
import { vai } from '../router.js';
import { bloccoGraficoSettimanale, collegaGraficoSettimanale } from './statistiche.js';
import { mostraBenvenuto } from '../benvenuto.js';
import * as G from '../traguardi.js';
import * as S from '../sync.js';
import { fase } from '../progressione.js';

// Copia su GitHub: stato in una riga e foglio per chiave, invio e ripristino
function testoSync() {
  if (!S.attivo()) return 'Non collegata: tocca per inserire la chiave';
  const st = S.stato();
  if (st.errore) return 'Errore: ' + st.errore;
  if (!st.ultimo) return 'Collegata, primo invio in attesa';
  return 'Ultimo invio ' + new Date(st.ultimo).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
function foglioSync(el) {
  const ridisegna = () => { const y = window.scrollY; renderProfilo(el); window.scrollTo(0, y); };
  const collegata = S.attivo();
  const corpo = collegata
    ? `<p class="muted" style="margin:0 0 12px">I dati vengono uniti con la copia nel repository privato ${S.REPO}, a ogni apertura e dopo ogni allenamento. La chiave resta solo su questo dispositivo.</p>
       <button type="button" class="btn block" id="sy-invia">Invia ora</button>
       <button type="button" class="btn block" id="sy-ripristina" style="margin-top:8px">Ripristina da GitHub</button>
       <button type="button" class="btn block" id="sy-scollega" style="margin-top:8px">Scollega</button>`
    : `<p class="muted" style="margin:0 0 12px">Incolla la chiave di accesso creata su GitHub (inizia con github_pat_). Funziona solo con il repository privato ${S.REPO}. I dati salvati lì vengono scaricati e uniti a quelli di questo dispositivo.</p>
       <input type="password" id="sy-chiave" class="input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" style="width:100%;box-sizing:border-box">
       <button type="button" class="btn primary block" id="sy-salva" style="margin-top:10px">Collega</button>`;
  const chiudi = mostraFoglio({ titolo: 'Copia su GitHub', corpoHtml: corpo, chiudiTesto: 'Chiudi' });
  const q = (id) => document.querySelector('.sheet #' + id);
  if (!collegata) {
    q('sy-salva').onclick = async () => {
      const t = q('sy-chiave').value.trim();
      if (!t) { toast('Incolla la chiave'); return; }
      q('sy-salva').disabled = true;
      try {
        await S.provaChiave(t);
        store.set('syncToken', t);
        store.remove('syncStato'); // collegamento nuovo: prima arrivano i dati da GitHub, poi si invia
        await S.invia({ leggi: true });
        chiudi(); toast(`Collegata: ${conta(A.tutti().length, 'allenamento', 'allenamenti')} su questo dispositivo`, 3000); ridisegna();
      } catch (e) { q('sy-salva').disabled = false; toast(e.message, 3500); }
    };
    return;
  }
  q('sy-invia').onclick = async () => {
    try { await S.invia({ forza: true }); chiudi(); toast('Dati copiati su GitHub'); ridisegna(); }
    catch (e) { toast(e.message, 3500); }
  };
  q('sy-ripristina').onclick = async () => {
    let obj;
    try { obj = await S.scarica(); } catch (e) { toast(e.message, 3500); return; }
    chiudi();
    const r = riassuntoBackup(obj);
    const ok = await conferma({
      titolo: 'Ripristinare da GitHub?',
      testo: `Copia del ${r.creato ? r.creato.toLocaleString('it-IT') : '?'}: ${r.allenamenti} allenamenti, ${r.misure} misure. I dati attuali sul telefono verranno sostituiti; alla copia successiva tornano quelli che mancano.`,
      ok: 'Ripristina', pericoloso: true,
    });
    if (!ok) return;
    applicaBackup(obj);
    toast('Dati ripristinati');
    setTimeout(() => location.reload(), 600);
  };
  q('sy-scollega').onclick = () => {
    store.remove('syncToken'); store.remove('syncStato');
    chiudi(); toast('Scollegata'); ridisegna();
  };
}

// Costanza: anello degli allenamenti della settimana rispetto all'obiettivo
function bloccoCostanza() {
  const ob = G.obiettivoSettimana();
  const fatti = G.allenamentiQuestaSettimana();
  const fila = G.settimaneDiFila();
  const quota = Math.min(1, fatti / ob);
  return html`
    <button type="button" class="card costanza" id="btn-obiettivo" data-quota="${quota}">
      <svg class="cs-anello" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" class="pg-fondo"/><circle cx="22" cy="22" r="19" class="pg-arco" pathLength="100"/></svg>
      <span class="cs-testo">
        <span class="cs-titolo">${fatti} di ${ob} questa settimana</span>
        <span class="cs-sub">${fila ? `${fila} ${fila === 1 ? 'settimana' : 'settimane'} di fila con l'obiettivo centrato` : fatti >= ob ? 'Obiettivo centrato' : `${ob - fatti === 1 ? 'Ne manca' : 'Ne mancano'} ${ob - fatti} per centrare l'obiettivo`}</span>
        <span class="cs-modifica">Obiettivo: ${ob} a settimana, corsa compresa</span>
      </span>
    </button>`;
}

// Traguardi: una riga per gruppo con l'ultimo preso e quanto manca al prossimo.
// Toccandola si apre l'elenco di tutti quelli presi.
const UNITA = { all: ['allenamento', 'allenamenti'], ton: ['tonnellata', 'tonnellate'], fila: ['settimana', 'settimane'], kg: ['kg', 'kg'] };
const quantoManca = (g) => { const n = g.prossimo.manca; return `${n === 1 ? 'manca' : 'mancano'} ${conta(n, ...UNITA[g.id.replace('anno-', '')])}`; };
function bloccoTraguardi(gruppi) {
  return html`<div class="list">${gruppi.map((g) => {
    const ultimo = g.presi[g.presi.length - 1];
    return html`
    <button type="button" class="list-item tg" data-tg="${g.id}">
      <span class="li-body"><div class="li-title">${g.nome}</div><div class="li-sub">${g.prossimo ? `Prossimo ${g.prossimo.soglia.toLocaleString('it-IT')}: ${quantoManca(g)}` : 'Tutti presi'}</div></span>
      <span class="li-right">${ultimo ? html`<span class="tg-preso">${raw(icone.trofeo)}${ultimo.soglia.toLocaleString('it-IT')}</span>` : raw(icone.chevron)}</span>
      ${g.prossimo ? html`<i style="--p:${g.prossimo.progresso.toFixed(3)}"></i>` : ''}
    </button>`;
  })}</div>`;
}
function foglioTraguardi(g) {
  const presi = g.presi.slice().reverse();
  const chiudi = mostraFoglio({
    titolo: g.nome,
    corpoHtml: `${g.prossimo ? `<p>Prossimo: ${esc(g.prossimo.testo)}, ${esc(quantoManca(g))}.</p>` : ''}
      ${presi.length ? `<div class="scelte">${presi.map((t) => `<button type="button" class="scelta" data-id="${esc(t.id)}">${esc(t.testo)}</button>`).join('')}</div>` : '<p>Ancora nessuno preso.</p>'}`,
  });
  chiudi.foglio.classList.add('sheet-alta');
  chiudi.foglio.querySelector('.scelte')?.classList.add('lista-ex');
  chiudi.foglio.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => { chiudi(); foglioDove(presi.find((t) => t.id === b.dataset.id)); }; });
}
// Dove e quando è stato preso un traguardo
function foglioDove(t) {
  const d = t.dove();
  const quando = d ? new Date(d.data).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const chiudi = mostraFoglio({
    titolo: t.testo,
    corpoHtml: d
      ? `<div class="tg-dove">${d.riga ? `<p class="tg-riga">${esc(d.riga)}</p>` : ''}<p class="tg-quando">${esc(quando)}</p><p class="muted">${esc(d.titolo)}</p></div>
         <button type="button" class="btn block" id="tg-apri">Apri l'allenamento</button>`
      : '<p>Non trovo l\'allenamento con cui l\'hai preso.</p>',
  });
  const apri = chiudi.foglio.querySelector('#tg-apri');
  if (apri) apri.onclick = () => { chiudi(); vai('/storico/' + d.id); };
}

function statistiche() {
  const allenamenti = A.tutti();
  const inizioSettimana = new Date();
  const giorno = (inizioSettimana.getDay() + 6) % 7; // lunedì = 0
  inizioSettimana.setHours(0, 0, 0, 0);
  inizioSettimana.setDate(inizioSettimana.getDate() - giorno);
  let secondiSettimana = 0;
  let serie = 0;
  for (const a of allenamenti) {
    if (a.inizio && a.fine && new Date(a.inizio) >= inizioSettimana) {
      secondiSettimana += (new Date(a.fine) - new Date(a.inizio)) / 1000;
    }
    for (const e of a.esercizi || []) serie += (e.serie || []).filter((s) => s.fatto).length;
  }
  const ore = secondiSettimana / 3600;
  return {
    allenamenti: allenamenti.length,
    oreSettimana: ore >= 10 ? Math.round(ore) : Math.round(ore * 10) / 10,
    serie,
  };
}

export function renderProfilo(el) {
  const imp = impostazioni();
  const nome = imp.nome || 'Il mio profilo';
  const iniziale = (imp.nome || 'P').trim().charAt(0);
  const st = statistiche();
  const standalone = isStandalone();
  const gruppiTg = G.traguardi();
  const nHevy = A.tutti().filter((a) => a.origine === 'hevy').length;

  el.innerHTML = html`
    <header class="page-head">
      <button type="button" class="icon-btn" id="btn-back" aria-label="Indietro">${raw(icone.indietro)}</button>
      <h1 class="page-title" style="font-size:24px">Profilo</h1>
      <button type="button" class="icon-btn" id="btn-nome" aria-label="Modifica nome">${raw(icone.matita)}</button>
    </header>

    <div class="profile-head">
      <div class="avatar">${iniziale}</div>
      <div>
        <p class="profile-name">${nome}</p>
        <div class="profile-stats">
          <div><strong>${st.allenamenti}</strong>Allenamenti</div>
          <div><strong>${A.conVirgola(st.oreSettimana)} h</strong>Questa settimana</div>
          <div><strong>${st.serie}</strong>Serie</div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:4px">${bloccoGraficoSettimanale(el, { compatto: true })}</div>

    <h2 class="section-title">I tuoi dati</h2>
    <div class="grid-2">
      <button type="button" class="tile" data-vai="/statistiche">${raw(icone.statistiche)}Statistiche</button>
      <button type="button" class="tile" data-vai="/esercizi">${raw(icone.esercizi)}Esercizi</button>
      <button type="button" class="tile" data-vai="/misure">${raw(icone.misure)}Misure</button>
      <button type="button" class="tile" data-vai="/calendario">${raw(icone.calendario)}Calendario</button>
    </div>

    <h2 class="section-title">Costanza</h2>
    ${bloccoCostanza()}

    <h2 class="section-title">Traguardi</h2>
    ${bloccoTraguardi(gruppiTg)}

    <h2 class="section-title">Coach</h2>
    <div class="card">
      <div class="segmented" id="fase">
        <button type="button" data-fase="massa" class="${fase() === 'massa' ? 'on' : ''}">Massa</button>
        <button type="button" data-fase="definizione" class="${fase() === 'definizione' ? 'on' : ''}">Definizione</button>
      </div>
      <p class="card-sub" style="margin-top:10px">${fase() === 'massa'
        ? 'Il coach ti spinge a salire di carico e di reps appena chiudi il range.'
        : 'Il coach punta a farti tenere carichi e reps; propone di salire solo con margine evidente.'}</p>
    </div>

    <h2 class="section-title">Copie e importazione</h2>
    <div class="list">
      <button type="button" class="list-item" id="btn-sync">
        <span class="li-icon">${raw(icone.backup)}</span>
        <span class="li-body"><div class="li-title">Copia su GitHub</div><div class="li-sub">${testoSync()}</div></span>
        <span class="li-right">${raw(icone.chevron)}</span>
      </button>
      <button type="button" class="list-item" id="btn-esporta">
        <span class="li-icon">${raw(icone.backup)}</span>
        <span class="li-body"><div class="li-title">Esporta backup</div><div class="li-sub">Salva tutti i dati in un file</div></span>
        <span class="li-right">${raw(icone.chevron)}</span>
      </button>
      <button type="button" class="list-item" id="btn-importa">
        <span class="li-icon">${raw(icone.ripristina)}</span>
        <span class="li-body"><div class="li-title">Ripristina da backup</div><div class="li-sub">Sostituisce i dati con quelli del file</div></span>
        <span class="li-right">${raw(icone.chevron)}</span>
      </button>
      <input type="file" id="file-importa" accept=".json,application/json" hidden>
      <button type="button" class="list-item" id="btn-hevy">
        <span class="li-icon">${raw(icone.ripristina)}</span>
        <span class="li-body"><div class="li-title">Importa da Hevy</div><div class="li-sub">${nHevy ? `${nHevy} allenamenti importati` : 'File CSV esportato da Hevy'}</div></span>
        <span class="li-right">${raw(icone.chevron)}</span>
      </button>
      <input type="file" id="file-hevy" accept=".csv,text/csv,text/plain" hidden>
      <div class="list-item">
        <span class="li-icon">${raw(icone.info)}</span>
        <span class="li-body"><div class="li-title">Spazio usato</div><div class="li-sub">${formattaBytes(store.bytes())} sul dispositivo</div></span>
      </div>
      <button type="button" class="list-item danger" id="btn-reset">
        <span class="li-icon">${raw(icone.cestino)}</span>
        <span class="li-body"><div class="li-title">Cancella tutti i dati</div></span>
      </button>
    </div>

    <h2 class="section-title">Timer di riposo</h2>
    <div class="list">
      <button type="button" class="list-item" id="btn-timer-iphone">
        <span class="li-icon">${raw(icone.timer)}</span>
        <span class="li-body"><div class="li-title">Timer anche sull'iPhone</div><div class="li-sub">Avvia il Comando rapido "${imp.nomeComando || 'Riposo'}" a ogni riposo</div></span>
        <span class="switch ${imp.timerIphone ? 'on' : ''}" aria-hidden="true"></span>
      </button>
      <button type="button" class="list-item" id="btn-nome-comando">
        <span class="li-icon">${raw(icone.matita)}</span>
        <span class="li-body"><div class="li-title">Nome del Comando rapido</div><div class="li-sub">${imp.nomeComando || 'Riposo'}</div></span>
      </button>
      <button type="button" class="list-item" id="btn-prova-suono">
        <span class="li-icon">${raw(icone.play)}</span>
        <span class="li-body"><div class="li-title">Prova il suono</div><div class="li-sub">Il segnale di fine riposo, sopra la musica</div></span>
      </button>
      <button type="button" class="list-item" id="btn-prova-comando">
        <span class="li-icon">${raw(icone.play)}</span>
        <span class="li-body"><div class="li-title">Prova il Comando rapido</div><div class="li-sub">Avvia un timer di 10 secondi sull'iPhone</div></span>
      </button>
    </div>

    <h2 class="section-title">App</h2>
    <div class="list">
      ${standalone ? '' : html`
      <button type="button" class="list-item" id="btn-installa">
        <span class="li-icon">${raw(icone.telefono)}</span>
        <span class="li-body"><div class="li-title">Installa sull'iPhone</div><div class="li-sub">Aggiungi alla schermata Home</div></span>
        <span class="li-right">${raw(icone.chevron)}</span>
      </button>`}
      <button type="button" class="list-item" id="btn-saluto">
        <span class="li-icon">${raw(icone.play)}</span>
        <span class="li-body"><div class="li-title">Rivedi il saluto di oggi</div><div class="li-sub">Compare da solo alla prima apertura del giorno</div></span>
      </button>
      <button type="button" class="list-item" id="btn-aggiorna">
        <span class="li-icon">${raw(icone.aggiorna)}</span>
        <span class="li-body"><div class="li-title">Controlla aggiornamenti</div><div class="li-sub">Versione ${APP_VERSION}${standalone ? ' · installata' : ''}</div></span>
        <span class="li-right">${raw(icone.chevron)}</span>
      </button>
    </div>
  `.toString();

  // --- eventi ---
  el.querySelector('#btn-back').onclick = () => vai('/home');
  collegaGraficoSettimanale(el, () => { const y = window.scrollY; renderProfilo(el); window.scrollTo(0, y); });
  el.querySelectorAll('[data-vai]').forEach((b) => { b.onclick = () => vai(b.dataset.vai); });
  const ridisegna = () => { const y = window.scrollY; renderProfilo(el); window.scrollTo(0, y); };
  el.querySelectorAll('#fase [data-fase]').forEach((b) => {
    b.onclick = () => { salvaImpostazioni({ fase: b.dataset.fase }); ridisegna(); };
  });
  const cs = el.querySelector('.costanza');
  if (cs) requestAnimationFrame(() => setTimeout(() => cs.querySelector('.pg-arco').style.strokeDashoffset = String(100 - Number(cs.dataset.quota) * 100), 120));
  el.querySelector('#btn-obiettivo').onclick = () => {
    const ob = G.obiettivoSettimana();
    const chiudi = mostraFoglio({
      titolo: 'Allenamenti a settimana',
      corpoHtml: `<div class="scelte griglia">${[2, 3, 4, 5, 6, 7].map((n) => `<button type="button" class="scelta ${n === ob ? 'on' : ''}" data-n="${n}">${n}</button>`).join('')}</div>`,
      chiudiTesto: 'Annulla',
    });
    document.querySelectorAll('.sheet [data-n]').forEach((b) => {
      b.onclick = () => { chiudi(); salvaImpostazioni({ obiettivoSettimana: Number(b.dataset.n) }); ridisegna(); };
    });
  };
  el.querySelector('#btn-nome').onclick = async () => {
    const v = await chiediTesto({ titolo: 'Il tuo nome', valore: imp.nome || '', placeholder: 'es. rico' });
    if (v === null) return;
    salvaImpostazioni({ nome: v });
    renderProfilo(el);
  };

  el.querySelector('#btn-esporta').onclick = async () => {
    try {
      const esito = await esportaBackup();
      if (esito === 'scaricato') toast('Backup scaricato');
      else if (esito === 'condiviso') toast('Backup esportato');
    } catch (e) {
      toast('Esportazione non riuscita');
      console.error(e);
    }
  };

  el.querySelector('#btn-sync').onclick = () => foglioSync(el);
  el.querySelectorAll('[data-tg]').forEach((b) => { b.onclick = () => foglioTraguardi(gruppiTg.find((g) => g.id === b.dataset.tg)); });

  const fileInput = el.querySelector('#file-importa');
  el.querySelector('#btn-importa').onclick = () => { fileInput.value = ''; fileInput.click(); };
  fileInput.onchange = async () => {
    const f = fileInput.files && fileInput.files[0];
    if (!f) return;
    let obj;
    try {
      obj = leggiBackup(await f.text());
    } catch (e) {
      toast(e.message, 3500);
      return;
    }
    const r = riassuntoBackup(obj);
    const quando = r.creato ? formattaData(r.creato, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'data sconosciuta';
    const ok = await conferma({
      titolo: 'Ripristinare questo backup?',
      testo: `Backup del ${quando}: ${r.allenamenti} allenamenti, ${r.misure} misure. I dati attuali sul dispositivo verranno sostituiti.`,
      ok: 'Ripristina',
      pericoloso: true,
    });
    if (!ok) return;
    applicaBackup(obj);
    toast('Backup ripristinato');
    setTimeout(() => location.reload(), 600);
  };

  const fileHevy = el.querySelector('#file-hevy');
  el.querySelector('#btn-hevy').onclick = () => { fileHevy.value = ''; fileHevy.click(); };
  fileHevy.onchange = async () => {
    const f = fileHevy.files && fileHevy.files[0];
    if (!f) return;
    let esito;
    try {
      const righe = analizzaCsv(await f.text());
      if (!righe.length || !('exercise_title' in righe[0])) throw new Error('Il file non sembra un export di Hevy (manca la colonna exercise_title).');
      esito = convertiHevy(righe);
    } catch (e) {
      toast(e.message, 4000);
      return;
    }
    const ok = await conferma({
      titolo: 'Importare lo storico di Hevy?',
      testo: `${esito.allenamenti.length} allenamenti trovati nel file. Quelli già importati vengono saltati.${esito.nonCollegati.length ? ` ${esito.nonCollegati.length} esercizi non corrispondono al catalogo e restano con il nome di Hevy.` : ''}`,
      ok: 'Importa',
    });
    if (!ok) return;
    const n = A.salvaMolti(esito.allenamenti);
    toast(n ? `Importati ${n} allenamenti` : 'Niente di nuovo da importare', 3000);
    renderProfilo(el);
  };

  el.querySelector('#btn-timer-iphone').onclick = () => {
    salvaImpostazioni({ timerIphone: !imp.timerIphone });
    renderProfilo(el);
  };
  el.querySelector('#btn-nome-comando').onclick = async () => {
    const v = await chiediTesto({ titolo: 'Nome del Comando rapido', valore: imp.nomeComando || 'Riposo', placeholder: 'Riposo' });
    if (v === null) return;
    salvaImpostazioni({ nomeComando: v || 'Riposo' });
    renderProfilo(el);
  };
  el.querySelector('#btn-prova-suono').onclick = () => { sbloccaAudio(); setTimeout(suonaFineRiposo, 80); };
  el.querySelector('#btn-prova-comando').onclick = () => {
    if (!imp.timerIphone) { toast('Prima attiva "Timer anche sull\'iPhone"'); return; }
    avviaTimerIphone(10);
  };

  el.querySelector('#btn-reset').onclick = async () => {
    const ok = await conferma({
      titolo: 'Cancellare tutti i dati?',
      testo: 'Allenamenti, misure e impostazioni salvati su questo dispositivo verranno eliminati. Fai prima un backup se vuoi conservarli.',
      ok: 'Cancella tutto',
      pericoloso: true,
    });
    if (!ok) return;
    store.clear();
    toast('Dati cancellati');
    renderProfilo(el);
  };

  const btnInstalla = el.querySelector('#btn-installa');
  if (btnInstalla) {
    btnInstalla.onclick = () => {
      const ios = isIOS();
      mostraFoglio({
        titolo: 'Installa sull\'iPhone',
        corpoHtml: ios
          ? `<ol class="steps">
              <li>Apri questa pagina in <b>Safari</b> (non da Chrome o da un'altra app).</li>
              <li>Tocca il pulsante <b>Condividi</b> in basso (il quadrato con la freccia).</li>
              <li>Scorri e tocca <b>Aggiungi alla schermata Home</b>.</li>
              <li>Tocca <b>Aggiungi</b>. Da ora apri l'app dall'icona sulla Home.</li>
            </ol>`
          : `<p class="muted">Sull'iPhone apri questo stesso indirizzo in Safari, tocca <b>Condividi</b> e poi <b>Aggiungi alla schermata Home</b>.</p>`,
      });
    };
  }

  el.querySelector('#btn-saluto').onclick = () => mostraBenvenuto({ forza: true });
  el.querySelector('#btn-aggiorna').onclick = async () => {
    toast('Controllo...');
    const esito = await controllaAggiornamenti();
    if (esito === 'trovato') toast('Nuova versione trovata, arriva tra un attimo');
    else if (esito === 'aggiornato') toast('Sei già alla versione più recente');
    else toast('Aggiornamenti non disponibili in questa modalità');
  };
}
