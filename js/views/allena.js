// Registro allenamento in corso (stile Hevy "Log Workout").
import { html, raw, esc, icone, conta, toast, toastAnnulla, chiudiToastAzione, conferma, mostraFoglio, isIOS } from '../ui.js';
import { vai } from '../router.js';
import * as C from '../corrente.js';
import * as A from '../allenamenti.js';
import { schedaAttiva } from '../dati.js';
import { store, impostazioni } from '../store.js';
import * as T from '../timer.js';
import { bloccaAutoAggiornamento } from '../app.js';
import * as P from '../progressione.js';
import { inviaPiano } from '../sync.js';
import { scegliEsercizio } from './scegli.js';
import { segnaAppenaFinito } from './storico.js';
import { spazioTastiera } from '../schermo.js';

let w = null;
let prevCache = {};
let recBase = {}; // record prima di questo allenamento, per esercizio
let coachCache = {}; // consiglio del coach per esercizio (calcolato all'apertura)
let frasiUsate = new Set(); // la stessa frase del coach non si ripete nello stesso allenamento
let rpeRapido = null; // { i, j }: serie appena spuntata che aspetta il voto RPE
let senzaKg = new WeakSet(); // serie avvisate che mancano i kg: al secondo tocco si accettano
let aperto = null; // l'esercizio che stai facendo: è l'unico riquadro grande, gli altri sono una riga
let primoDisegno = false; // le frasi del coach entrano animate solo alla prima apertura
let orologio = null;
let salvaTimer = null;
let el = null;
let chiuso = false; // true dopo Termina/Annulla: la pagina non deve più salvare lo stato

const RIPOSI = [0, 60, 90, 120, 150, 180, 240, 300];
const RPE = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const RPE_RAPIDI = [7, 7.5, 8, 8.5, 9, 9.5, 10]; // sotto il 7 si usa il foglio completo

function salva() {
  clearTimeout(salvaTimer);
  salvaTimer = setTimeout(() => C.salvaInCorso(w), 150);
}
function salvaSubito() { clearTimeout(salvaTimer); C.salvaInCorso(w); }

function calcolaCache() {
  const primaDi = w.modifica ? w.inizio : null; // un allenamento vecchio si confronta solo con quelli prima
  for (const e of w.esercizi) {
    if (!(e.exId in prevCache)) prevCache[e.exId] = A.precedente(e.exId, w.id, primaDi);
    if (!(e.exId in recBase)) recBase[e.exId] = A.record(e.exId, w.id, primaDi);
    if (!w.modifica && !(e.exId in coachCache)) {
      try { coachCache[e.exId] = P.consiglio(e, w.id, frasiUsate); } catch (err) { console.warn('coach', err); coachCache[e.exId] = null; }
    }
  }
}
// Suggerimento del coach per la serie j (solo serie allenanti)
function suggerito(e, j) {
  const c = coachCache[e.exId];
  if (!c || !c.serie || !c.serie.length || e.serie[j].tipo === 'W') return null;
  const k = indiceNelTipo(e, j);
  return c.serie[k] || c.serie[c.serie.length - 1];
}

function fmtRiposo(sec) {
  if (!sec) return 'no';
  const m = Math.floor(sec / 60), s = sec % 60;
  return s ? `${m}min ${s}s` : `${m}min`;
}
function testoSerie(s) {
  if (!s) return '—';
  const kg = s.kg === null || s.kg === '' || s.kg === undefined ? null : A.formattaKg(s.kg);
  if (kg === null) return `${s.reps} reps`;
  return `${kg} × ${s.reps}`;
}
// Cella "Precedente": kg × reps e, sotto in piccolo, l'RPE di quella volta
function cellaPrev(s) {
  return html`<span class="prev-set">${testoSerie(s)}</span>${s && s.rpe ? html`<span class="prev-rpe">RPE ${A.conVirgola(s.rpe)}</span>` : ''}`;
}
function numeroSet(e, j) {
  if (e.serie[j].tipo === 'W') return 'W';
  let n = 0;
  for (let k = 0; k <= j; k++) if (e.serie[k].tipo !== 'W') n++;
  return String(n);
}
function indiceNelTipo(e, j) {
  const t = e.serie[j].tipo;
  let n = 0;
  for (let k = 0; k < j; k++) if (e.serie[k].tipo === t) n++;
  return n;
}
function primoDiSuperset(i) {
  const e = w.esercizi[i], n = w.esercizi[i + 1];
  return !!(e.superset && n && n.superset === e.superset);
}
// Esercizi di fila con la stessa lettera: una superserie, in un unico riquadro
function gruppi() {
  const out = [];
  w.esercizi.forEach((e, i) => {
    const g = out[out.length - 1];
    if (g && e.superset && w.esercizi[g.da].superset === e.superset) g.a = i;
    else out.push({ da: i, a: i });
  });
  return out;
}
const gruppoDi = (i) => gruppi().find((g) => i >= g.da && i <= g.a);
// "A1", "A2" dentro una superserie, altrimenti niente
function sigla(i) {
  const g = gruppoDi(i);
  return g.a > g.da ? `${w.esercizi[i].superset}${i - g.da + 1}` : '';
}

function rigaSet(e, i, j) {
  const s = e.serie[j];
  const prev = A.setPrecedente(prevCache[e.exId], s.tipo, indiceNelTipo(e, j));
  const sug = suggerito(e, j);
  const kgPh = sug ? A.formattaKg(sug.kg) : prev && prev.kg !== null && prev.kg !== undefined ? A.formattaKg(prev.kg) : '';
  const repsPh = sug ? String(sug.reps) : s.target || (prev ? String(prev.reps) : '');
  return html`
    <div class="set-row ${s.fatto ? 'done' : ''}" data-set="${j}">
      <button type="button" class="set-num ${s.tipo === 'W' ? 'w' : ''}" data-azione="tipo" data-ex="${i}" data-set="${j}">${numeroSet(e, j)}</button>
      ${prev && !s.fatto ? html`<button type="button" class="set-prev" data-azione="usa-prev" data-ex="${i}" data-set="${j}" title="Usa questi valori">${cellaPrev(prev)}</button>` : html`<span class="set-prev">${cellaPrev(prev)}</span>`}
      <input class="set-in" type="text" inputmode="decimal" autocomplete="off" data-campo="kg" data-ex="${i}" data-set="${j}" value="${A.conVirgola(s.kg)}" placeholder="${kgPh}">
      <input class="set-in" type="text" inputmode="numeric" autocomplete="off" data-campo="reps" data-ex="${i}" data-set="${j}" value="${s.reps ?? ''}" placeholder="${repsPh}">
      <button type="button" class="set-rpe ${s.rpe ? 'on' : ''}" data-azione="rpe" data-ex="${i}" data-set="${j}">${s.rpe ? A.conVirgola(s.rpe) : raw(icone.rpe)}</button>
      <button type="button" class="set-check ${s.fatto ? 'on' : ''}" data-azione="check" data-ex="${i}" data-set="${j}" aria-label="Completato">${s.pr ? raw(icone.trofeo) : raw(icone.check)}</button>
    </div>
    ${s.notaSet ? html`<div class="set-nota">${s.notaSet}</div>` : ''}
    ${rpeRapido && rpeRapido.i === i && rpeRapido.j === j ? html`<div class="rpe-rapido"><span>RPE</span>${RPE_RAPIDI.map((r) => html`<button type="button" data-azione="rpe-voto" data-ex="${i}" data-set="${j}" data-voto="${r}">${A.conVirgola(r)}</button>`)}</div>` : ''}`;
}

// Tre note diverse: quella del coach (dalla scheda), quella fissa dell'esercizio, quella di oggi
function rigaNote(e) {
  const fissa = w.modifica ? '' : C.prefEsercizio(e.exId).nota;
  const note = [['Coach', e.notaCoach], ['Fissa', fissa], [w.modifica ? 'Nota' : 'Oggi', e.nota]].filter(([, t]) => t);
  if (!note.length) return '';
  return html`<div class="ex-note">${note.map(([chi, t]) => html`<p><span>${chi}</span>${t}</p>`)}</div>`;
}

function rigaCoach(e, i) {
  const c = coachCache[e.exId];
  if (!c || !c.testo) return '';
  const sub = P.testoAndamento(c);
  return html`<div class="coach ${primoDisegno ? 'entra' : ''} coach-${c.tipo}" style="--ritardo:${Math.min(i, 6) * 70}ms">
      <p class="coach-testo">${c.testo}</p>${sub ? html`<p class="coach-sub">${sub}</p>` : ''}
    </div>`;
}

// ---- Un esercizio per volta ----
const daFare = (e) => e.serie.some((s) => !s.fatto);
// Dopo l'ultima serie spuntata, il primo esercizio che ne ha ancora; se è tutto fatto resta l'ultimo
function esercizioAdesso() {
  const ultimo = w.esercizi.map((e) => e.serie.some((s) => s.fatto)).lastIndexOf(true);
  const g = ultimo < 0 ? null : gruppoDi(ultimo);
  if (g && w.esercizi.slice(g.da, g.a + 1).some(daFare)) return w.esercizi[g.da];
  return w.esercizi.slice(ultimo + 1).find(daFare) || w.esercizi.find(daFare) || w.esercizi[Math.max(0, ultimo)] || null;
}
function eAperto(i) {
  if (w.modifica) return true;
  const k = w.esercizi.indexOf(aperto);
  if (k < 0) return false;
  const g = gruppoDi(i);
  return k >= g.da && k <= g.a; // una superserie si apre intera
}
function apri(e) {
  aperto = e;
  rpeRapido = null;
  el.querySelector('#esercizi').innerHTML = listaEsercizi().join('');
  vaiAllAperto(true);
}
function vaiAllAperto(piano = false) {
  const i = w.esercizi.indexOf(aperto);
  if (i < 0) return;
  const c = el.querySelector(`#ex-${i}`);
  if (c) (c.closest('.ss-gruppo') || c).scrollIntoView({ block: 'start', behavior: piano ? 'smooth' : 'auto' });
}
// Finito il riquadro aperto si passa da soli al prossimo
function avantiSeFinito() {
  const k = w.esercizi.indexOf(aperto);
  if (w.modifica || k < 0 || rpeRapido) return; // c'è ancora un voto da dare
  const g = gruppoDi(k);
  if (w.esercizi.slice(g.da, g.a + 1).some(daFare)) return;
  const e = w.esercizi.slice(g.a + 1).find(daFare) || w.esercizi.find(daFare);
  if (e) apri(e);
}
function rigaChiusa(i) {
  const e = w.esercizi[i], tot = e.serie.length, n = e.serie.filter((s) => s.fatto).length;
  return html`<button type="button" class="ex-chiuso ${tot && n === tot ? 'fatto' : ''}" data-azione="apri" data-ex="${i}" id="ex-${i}">
      <span class="ex-chiuso-nome">${sigla(i) ? html`<span class="tag-ss">${sigla(i)}</span> ` : ''}${e.nome}</span>
      <span class="ex-chiuso-n">${tot && n === tot ? raw(icone.check) : n ? `${n} di ${tot}` : e.scheda || `${tot} serie`}</span>
    </button>`;
}

function cardEsercizio(i) {
  const e = w.esercizi[i];
  if (!eAperto(i)) return rigaChiusa(i);
  const g = w.modifica;
  const riposo = primoDiSuperset(i) ? '' : html`<button type="button" class="pill" data-azione="riposo" data-ex="${i}">${raw(icone.timer)} ${g ? 'Riposo: ' : ''}${fmtRiposo(e.riposo)}</button>`;
  const nota = html`<button type="button" class="pill" data-azione="nota" data-ex="${i}">${raw(icone.nota)} Nota</button>`;
  const scheda = e.scheda ? html`<p class="scheda-riga"><span>Scheda</span>${e.scheda}</p>` : '';
  return html`
    <section class="ex-card ${g ? '' : 'grande'}" data-ex="${i}" id="ex-${i}">
      <div class="ex-head">
        <div class="ex-name">${sigla(i) ? html`<span class="tag-ss">${sigla(i)}</span> ` : ''}${e.nome}</div>
        <button type="button" class="icon-btn small" data-azione="menu-ex" data-ex="${i}" aria-label="Opzioni esercizio">${raw(icone.punti)}</button>
      </div>
      ${g ? html`<div class="ex-tools">${riposo}${nota}</div>` : html`<div class="ex-guida">${scheda}${riposo}</div>`}
      ${rigaNote(e)}
      ${rigaCoach(e, i)}
      ${g ? scheda : ''}
      <div class="set-table">
        <div class="set-row head"><span>N.</span><span>${g ? 'Precedente' : 'Ultima'}</span><span>Kg</span><span>Reps</span><span>RPE</span><span>${raw(icone.check)}</span></div>
        ${e.serie.map((_, j) => rigaSet(e, i, j))}
      </div>
      ${g ? html`<button type="button" class="btn block small" data-azione="add-set" data-ex="${i}">+ Aggiungi serie</button>`
        : html`<div class="ex-coda"><button type="button" data-azione="add-set" data-ex="${i}">+ Serie</button><button type="button" data-azione="nota" data-ex="${i}">+ Nota</button></div>`}
    </section>`;
}

function listaEsercizi() {
  return gruppi().flatMap((g) => {
    const carte = [];
    for (let i = g.da; i <= g.a; i++) carte.push(cardEsercizio(i));
    if (g.a === g.da || !eAperto(g.da)) return carte;
    return html`<div class="ss-gruppo"><p class="ss-testa"><strong>Superserie ${w.esercizi[g.da].superset}</strong> riposo solo dopo ${sigla(g.a)}</p>${carte}</div>`;
  });
}

// Domanda facoltativa all'inizio: si risponde con un tocco, si salta con la x, e sparisce da sola
// alla prima serie spuntata
function rigaSento() {
  if (w.modifica || w.sento || w.sentoSaltato || w.esercizi.some((e) => e.serie.some((s) => s.fatto))) return '';
  return html`<div class="card sento">
      <div class="row between"><p class="card-title">Come ti senti?</p><button type="button" class="icon-btn small" data-azione="sento-no" aria-label="Salta">${raw(icone.x)}</button></div>
      <div class="sento-voti">${[1, 2, 3, 4, 5].map((n) => html`<button type="button" class="scelta" data-azione="sento" data-voto="${n}">${n}</button>`)}</div>
      <div class="row between sento-estremi"><span>Scarico</span><span>In forma</span></div>
    </div>`;
}
function togliSento() { const r = el.querySelector('#sento'); if (r) r.innerHTML = ''; } // sentoSaltato e sento restano nell'allenamento in corso

function layout() {
  return html`
    <header class="allena-head">
      <div class="allena-top">
        <button type="button" class="icon-btn" id="btn-min" aria-label="Riduci">${raw(icone.giu)}</button>
        <div class="allena-title">${w.modifica ? 'Modifica · ' : ''}${w.titolo}</div>
        <span class="timer-testa" id="timer-testa" hidden></span>
        <button type="button" class="btn primary small" id="btn-fine">${w.modifica ? 'Salva' : 'Termina'}</button>
      </div>
    </header>
    <div class="allena-piede">
      <div class="timer-riga" id="timer-riga" hidden>
        <span class="tp-torta" aria-hidden="true"></span>
        <span class="timer-testo"><strong id="timer-time">0:00</strong><span id="timer-sotto">riposo</span></span>
        <button type="button" class="timer-btn" data-azione="t-meno">−15</button>
        <button type="button" class="timer-btn" data-azione="t-piu">+15</button>
        <button type="button" class="timer-btn salta" data-azione="t-salta">Salta</button>
      </div>
      <div class="allena-stats">
        <div><span>Durata</span><strong id="st-durata">0:00</strong></div>
        ${w.modifica ? html`<div><span>Volume</span><strong id="st-volume">0 kg</strong></div>
        <div><span>Serie</span><strong id="st-serie">0</strong></div>` : html`<div><span>Fine</span><strong id="st-fine">—</strong></div>`}
      </div>
    </div>
    <div id="sento">${rigaSento()}</div>
    <div id="esercizi">${listaEsercizi()}</div>
    <div class="stack" style="margin-top:16px">
      <button type="button" class="btn block" id="btn-add-ex">+ Aggiungi esercizio</button>
      <button type="button" class="btn block ghost rosso" id="btn-annulla">${w.modifica ? 'Annulla modifiche' : 'Annulla allenamento'}</button>
    </div>`.toString();
}

function aggiornaStats() {
  if (w.modifica) {
    const st = A.statistiche(w);
    el.querySelector('#st-volume').textContent = `${st.volume.toLocaleString('it-IT')} kg`;
    el.querySelector('#st-serie').textContent = String(st.serie);
  }
  aggiornaManca();
}
// Tempo che manca: per ogni set non ancora spuntato 40 secondi di lavoro più il suo riposo
// (nelle superserie il riposo conta solo dopo il secondo esercizio), corretto con il fattore
// di ritmo, più il riposo in corso.
function mancaSec() {
  let sec = 0, rimasti = 0;
  w.esercizi.forEach((e, i) => {
    const n = e.serie.filter((s) => !s.fatto).length;
    rimasti += n;
    sec += n * (C.SECONDI_PER_SET + (primoDiSuperset(i) ? 0 : (e.riposo || 0)));
  });
  sec *= C.fattoreRitmo(); // calibrato sul ritmo reale degli ultimi allenamenti
  const t = T.letto();
  if (t.attivo && t.restante > 0) sec += t.restante;
  return { sec, rimasti };
}
// Ora di fine stimata: adesso più il tempo che manca. Si ricalcola ogni secondo, quindi si sposta
// da sola se un riposo sfora, se un set dura di più o se aggiungi o togli set ed esercizi.
function aggiornaManca() {
  const m = el.querySelector('#st-fine');
  if (!m) return;
  const { sec, rimasti } = mancaSec();
  const fine = new Date(Date.now() + (rimasti ? sec : 0) * 1000);
  m.textContent = (rimasti ? '≈ ' : '') + fine.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}
function aggiornaDurata() {
  const d = el.querySelector('#st-durata');
  if (!d) return;
  const fine = w.modifica && w.fine ? new Date(w.fine) : Date.now();
  d.textContent = A.formattaOrologio((fine - new Date(w.inizio)) / 1000);
  aggiornaManca();
}
// Il riposo sta nella barra in basso, a portata di pollice. Con la tastiera aperta la barra si
// nasconde e il tempo passa in alto, accanto al titolo.
function aggiornaTimer() {
  const riga = el.querySelector('#timer-riga');
  if (!riga) return;
  const testa = el.querySelector('#timer-testa');
  const t = T.letto();
  riga.hidden = !t.attivo;
  testa.hidden = !t.attivo;
  if (!t.attivo) return;
  const oltre = t.restante <= 0;
  const testo = oltre ? '+' + A.formattaOrologio(-t.restante) : A.formattaOrologio(t.restante);
  const perc = oltre ? 100 : t.durata ? Math.max(0, Math.min(100, (t.restante / t.durata) * 100)) : 0;
  el.querySelector('#timer-time').textContent = testo;
  testa.textContent = testo;
  el.querySelector('#timer-sotto').textContent = oltre ? 'riposo finito' : `di ${A.formattaOrologio(t.durata)}`;
  riga.style.setProperty('--resto', perc + '%');
  riga.classList.toggle('over', oltre);
  el.querySelector('[data-azione="t-meno"]').hidden = oltre; // a riposo finito non c'è più niente da togliere o aggiungere
  el.querySelector('[data-azione="t-piu"]').hidden = oltre;
  el.querySelector('[data-azione="t-salta"]').textContent = oltre ? 'Ok' : 'Salta';
}
// Ridisegnare cambia il DOM sotto il dito: si chiude la tastiera se il campo attivo sta lì dentro
// e si rimette la pagina dov'era, altrimenti su iPhone lo schermo salta.
// ancora: selettore che deve restare fermo sullo schermo anche se sopra cambia l'altezza.
function fermaPagina(dentro, f, ancora = null) {
  let y = window.scrollY;
  const alto = () => { const x = ancora && el.querySelector(ancora); return x ? x.getBoundingClientRect().top : null; };
  const prima = alto();
  const att = document.activeElement;
  if (att && dentro && dentro.contains(att)) att.blur();
  f();
  const dopo = alto();
  if (prima !== null && dopo !== null) y = Math.max(0, window.scrollY + dopo - prima);
  window.scrollTo(0, y);
  requestAnimationFrame(() => { if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y); });
}
function ridisegnaCard(i) {
  const vecchio = el.querySelector(`#ex-${i}`);
  if (!vecchio) return;
  fermaPagina(vecchio, () => {
    const tmp = document.createElement('div');
    tmp.innerHTML = cardEsercizio(i).toString();
    vecchio.replaceWith(tmp.firstElementChild);
  });
}
// Solo la riga della serie (più nota e voto RPE sotto): il resto della scheda non si tocca
function ridisegnaRiga(i, j) {
  const riga = el.querySelector(`#ex-${i} .set-row[data-set="${j}"]`);
  if (!riga) { ridisegnaCard(i); return; }
  fermaPagina(riga, () => {
    el.querySelectorAll('.rpe-rapido').forEach((x) => x.remove()); // uno solo alla volta
    const dopo = riga.nextElementSibling;
    if (dopo && dopo.classList.contains('set-nota')) dopo.remove();
    riga.insertAdjacentHTML('afterend', rigaSet(w.esercizi[i], i, j).toString());
    riga.remove();
  }, `#ex-${i} .set-row[data-set="${j}"]`);
}
function ridisegnaTutto() {
  rpeRapido = null; // le posizioni sono cambiate
  el.querySelector('#esercizi').innerHTML = listaEsercizi().join('');
  aggiornaStats();
}

// Record: si ricalcolano da capo a ogni cambiamento, dallo storico più le serie spuntate oggi.
// Così un numero sbagliato e poi corretto non lascia il record falsato.
function ricalcolaRecord(exId) {
  const rec = { ...(recBase[exId] || { kgMax: 0, rmMax: 0 }) };
  w.esercizi.forEach((e, i) => {
    if (e.exId !== exId) return;
    e.serie.forEach((s, j) => {
      const prima = !!s.pr;
      s.pr = false;
      const kg = A.num(s.kg), reps = A.num(s.reps);
      if (s.fatto && s.tipo !== 'W' && kg > 0 && reps > 0) {
        const rm = A.oneRm(kg, reps);
        if (rec.kgMax > 0 && (kg > rec.kgMax + 0.001 || rm > rec.rmMax + 0.001)) s.pr = true;
        rec.kgMax = Math.max(rec.kgMax, kg); rec.rmMax = Math.max(rec.rmMax, rm);
      }
      if (s.pr !== prima) {
        const b = el.querySelector(`#ex-${i} .set-row[data-set="${j}"] .set-check`);
        if (b) b.innerHTML = s.pr ? icone.trofeo : icone.check;
      }
    });
  });
}

// Ferma il riposo; se era già scaduto, il tempo in più va nei "riposi sforati"
function chiudiRiposo() {
  const t = T.letto();
  if (t.attivo && t.restante < 0) w.sforamentoSec = (w.sforamentoSec || 0) + (-t.restante);
  T.fermaRiposo();
}

function usaPrecedente(i, j) {
  const e = w.esercizi[i], s = e.serie[j];
  if (s.fatto) return;
  const prev = A.setPrecedente(prevCache[e.exId], s.tipo, indiceNelTipo(e, j));
  if (!prev) return;
  if (prev.kg !== null && prev.kg !== undefined) s.kg = A.formattaKg(prev.kg);
  if (prev.reps) s.reps = String(prev.reps);
  // l'RPE no: quello di oggi si dà a serie fatta
  salva(); ridisegnaRiga(i, j);
}

const campo = (i, j, nome) => el.querySelector(`#ex-${i} .set-row[data-set="${j}"] [data-campo="${nome}"]`);
const vuoto = (x) => x === '' || x === null || x === undefined;

// Un peso molto sopra il massimo mai fatto è quasi sempre un errore di battitura
function kgStrani(exId, kg) {
  const max = (recBase[exId] || {}).kgMax || 0;
  return max > 0 ? kg > max * 1.5 && kg - max >= 10 : kg > 500;
}
// Esercizio a corpo libero: l'ultima volta, o oggi, è stato fatto senza kg
function corpoLibero(e) {
  const prev = prevCache[e.exId];
  if (prev && prev.serie.every((s) => !A.num(s.kg))) return true;
  return e.serie.some((s) => s.fatto && !A.num(s.kg));
}

async function spunta(i, j) {
  const e = w.esercizi[i], s = e.serie[j];
  T.sbloccaAudio();
  if (s.fatto) {
    s.fatto = false; s.pr = false;
    rpeRapido = null;
    if (!w.modifica) chiudiRiposo(); // spunta tolta per sbaglio: il riposo si ferma
    ricalcolaRecord(e.exId);
    salva(); ridisegnaRiga(i, j); aggiornaStats();
    return;
  }
  const prev = A.setPrecedente(prevCache[e.exId], s.tipo, indiceNelTipo(e, j));
  const sug = suggerito(e, j); // i valori grigi nei campi sono quelli del coach: spuntando valgono quelli
  let kgT = String(s.kg ?? ''), repsT = String(s.reps ?? '');
  if (!kgT) kgT = sug ? A.formattaKg(sug.kg) : prev && !vuoto(prev.kg) ? A.formattaKg(prev.kg) : '';
  if (!repsT) repsT = sug ? String(sug.reps) : prev && prev.reps ? String(prev.reps) : String(parseInt(s.target, 10) || '');
  // Prima si controlla, poi si tocca il timer: un errore non deve fermare il riposo
  if (!kgT && !corpoLibero(e) && !senzaKg.has(s)) {
    senzaKg.add(s);
    toast('Mancano i kg. Se è a corpo libero, tocca di nuovo la spunta.', 3800);
    campo(i, j, 'kg').focus();
    return;
  }
  if (!(A.num(repsT) > 0)) { toast('Inserisci le reps'); campo(i, j, 'reps').focus(); return; }
  const kg = A.num(kgT), reps = A.num(repsT);
  if (kgStrani(e.exId, kg) || reps > 100) {
    const max = (recBase[e.exId] || {}).kgMax;
    const ok = await conferma({
      titolo: `${kgT ? kgT + ' kg × ' : ''}${repsT} reps?`,
      testo: max ? `Qui il tuo massimo è ${A.formattaKg(max)} kg. Confermi il numero?` : 'Il numero sembra molto alto. Confermi?',
      ok: 'Sì, è giusto', annulla: 'Correggo',
    });
    if (!ok) { campo(i, j, reps > 100 ? 'reps' : 'kg')?.focus(); return; }
  }
  if (!w.modifica) chiudiRiposo();
  s.kg = kgT; s.reps = repsT;
  s.fatto = true;
  ricalcolaRecord(e.exId);
  togliSento();
  rpeRapido = !w.modifica && !s.rpe && s.tipo !== 'W' ? { i, j } : null;
  salva();
  // Dopo l'ultima serie dell'ultimo esercizio (o quando non resta niente da fare) il riposo non serve
  const ultimaDelGiorno = i === w.esercizi.length - 1 && j === e.serie.length - 1;
  const tuttoFatto = w.esercizi.every((x) => x.serie.every((y) => y.fatto));
  if (!w.modifica && e.riposo > 0 && !primoDiSuperset(i) && !ultimaDelGiorno && !tuttoFatto) { T.avviaRiposo(e.riposo); proponiTimerIphone(); }
  ridisegnaRiga(i, j); aggiornaStats();
  festeggiaSerie(i, j, prev);
}
// Una volta sola, al primo riposo: a schermo bloccato iOS può fermare il suono dell'app
function proponiTimerIphone() {
  if (!isIOS() || impostazioni().timerIphone || store.get('propostoComando', false)) return;
  setTimeout(async () => {
    if (chiuso || document.querySelector('.sheet')) return; // c'è già un foglio aperto: sarà per il prossimo riposo
    store.set('propostoComando', true);
    const nome = impostazioni().nomeComando || 'Riposo';
    const ok = await conferma({
      titolo: 'Il segnale a schermo bloccato',
      testo: `Se blocchi il telefono, il suono di fine riposo può non partire. Se nell'app Comandi hai un comando «${nome}», l'app può avviare anche il timer dell'iPhone. Si accende e si prova dal Profilo; l'allenamento resta aperto.`,
      ok: 'Vai al Profilo', annulla: 'No, va bene così',
    });
    if (ok) vai('/profilo');
  }, 1200);
}
// Spunta a molla, riga che si riempie d'oro, confronto con la volta scorsa che sale
function festeggiaSerie(i, j, prev) {
  const s = w.esercizi[i].serie[j];
  const riga = el.querySelector(`#ex-${i} .set-row[data-set="${j}"]`);
  if (!riga) return;
  riga.classList.add('appena');
  setTimeout(() => riga.classList.remove('appena'), 900);
  const testo = s.tipo !== 'W' ? P.confrontoSerie(s, prev) : null;
  if (testo) {
    const chip = document.createElement('span');
    chip.className = 'chip-progresso' + (testo.startsWith('+') ? ' su' : '');
    chip.textContent = testo;
    riga.appendChild(chip);
    setTimeout(() => chip.remove(), 1500);
  }
  if (s.pr) {
    riga.querySelector('.set-check')?.classList.add('pr-nuovo');
    toast('Nuovo record personale', 2600, 'record');
  }
}

function sceltaLista({ titolo, voci, valore, griglia = false }) {
  return new Promise((resolve) => {
    const corpo = `<div class="scelte ${griglia ? 'griglia' : ''}">${voci.map((v) => `<button type="button" class="scelta ${v.valore === valore ? 'on' : ''} ${v.classe || ''}" data-v="${esc(String(v.valore))}">${esc(v.testo)}</button>`).join('')}</div>`;
    const chiudi = mostraFoglio({ titolo, corpoHtml: corpo, chiudiTesto: 'Annulla' });
    chiudi.foglio.querySelectorAll('.scelta').forEach((b) => {
      b.onclick = () => { chiudi(); resolve(b.dataset.v); };
    });
    chiudi.foglio.querySelector('[data-annulla]').addEventListener('click', () => resolve(null));
  });
}

// Sposta un esercizio di un posto; una superserie si muove tutta insieme e non si spezza
function sposta(i, dir) {
  const g = gruppoDi(i), k = i + dir;
  if (k < 0 || k >= w.esercizi.length) return;
  if (k >= g.da && k <= g.a) [w.esercizi[i], w.esercizi[k]] = [w.esercizi[k], w.esercizi[i]];
  else {
    const vicino = dir < 0 ? gruppoDi(g.da - 1) : gruppoDi(g.a + 1);
    if (!vicino) return;
    const [x, y] = dir < 0 ? [vicino, g] : [g, vicino];
    w.esercizi.splice(x.da, y.a - x.da + 1, ...w.esercizi.slice(y.da, y.a + 1), ...w.esercizi.slice(x.da, x.a + 1));
  }
  salva(); ridisegnaTutto();
}
async function menuEsercizio(i) {
  const e = w.esercizi[i];
  const v = await sceltaLista({ titolo: e.nome, voci: [
    { valore: 'nota', testo: 'Nota esercizio' },
    ...(primoDiSuperset(i) ? [] : [{ valore: 'riposo', testo: 'Tempo di riposo' }]),
    { valore: 'su', testo: 'Sposta su' },
    { valore: 'giu', testo: 'Sposta giù' },
    { valore: 'rimuovi', testo: 'Rimuovi esercizio', classe: 'rosso' },
  ] });
  if (v === 'nota') return notaEsercizio(i);
  if (v === 'riposo') return riposoEsercizio(i);
  if (v === 'su') sposta(i, -1);
  if (v === 'giu') sposta(i, 1);
  if (v === 'rimuovi') {
    const ok = await conferma({ titolo: 'Rimuovere ' + e.nome + '?', ok: 'Rimuovi', pericoloso: true });
    if (ok) { w.esercizi.splice(i, 1); salva(); if (!w.esercizi.includes(aperto)) aperto = esercizioAdesso(); ridisegnaTutto(); }
  }
}
// Nota di oggi (resta in questo allenamento) e nota fissa (torna ogni volta). Un tocco le sposta.
function notaEsercizio(i) {
  const e = w.esercizi[i];
  const fissa = C.prefEsercizio(e.exId).nota || '';
  const area = (id, valore, ph) => `<textarea class="input" id="${id}" rows="2" placeholder="${ph}">${esc(valore)}</textarea>`;
  const chiudi = mostraFoglio({
    titolo: 'Note · ' + e.nome,
    corpoHtml: `
      ${e.notaCoach ? `<p>Coach: ${esc(e.notaCoach)}</p>` : ''}
      <label class="campo"><span class="li-sub">${w.modifica ? 'Nota di quel giorno' : 'Solo oggi'}</span>${area('n-oggi', e.nota || '', 'es. macchina occupata, spalla rigida')}</label>
      ${w.modifica ? '' : `<button type="button" class="btn ghost small nota-sposta" id="n-giu">Tienila per sempre</button>
      <label class="campo"><span class="li-sub">Fissa, torna ogni volta</span>${area('n-fissa', fissa, 'es. sedile al 4, presa larga')}</label>
      <button type="button" class="btn ghost small nota-sposta" id="n-su">Vale solo oggi</button>`}
      <button type="button" class="btn primary block" id="n-salva" style="margin-top:12px">Salva</button>`,
    chiudiTesto: 'Annulla',
  });
  const q = (id) => chiudi.foglio.querySelector('#' + id);
  if (!w.modifica) {
    const passa = (da, a) => { const t = q(da).value.trim(); if (!t) return; q(a).value = [q(a).value.trim(), t].filter(Boolean).join(', '); q(da).value = ''; vedi(); };
    const vedi = () => { q('n-giu').hidden = !q('n-oggi').value.trim(); q('n-su').hidden = !q('n-fissa').value.trim(); };
    q('n-giu').onclick = () => passa('n-oggi', 'n-fissa');
    q('n-su').onclick = () => passa('n-fissa', 'n-oggi');
    q('n-oggi').oninput = vedi; q('n-fissa').oninput = vedi;
    vedi();
  }
  q('n-salva').onclick = () => {
    e.nota = q('n-oggi').value.trim();
    if (!w.modifica) C.salvaPrefEsercizio(e.exId, { nota: q('n-fissa').value.trim() });
    chiudi(); salva(); ridisegnaCard(i);
  };
}
async function riposoEsercizio(i) {
  const e = w.esercizi[i];
  const v = await sceltaLista({ titolo: 'Riposo per ' + e.nome, valore: e.riposo, voci: RIPOSI.map((r) => ({ valore: r, testo: fmtRiposo(r) })) });
  if (v === null) return;
  e.riposo = Number(v);
  C.salvaPrefEsercizio(e.exId, { riposo: e.riposo });
  salva(); ridisegnaCard(i);
}
async function tipoSet(i, j) {
  const e = w.esercizi[i], s = e.serie[j];
  const v = await sceltaLista({ titolo: s.tipo === 'W' ? 'Avvicinamento' : 'Serie ' + numeroSet(e, j), valore: s.tipo, voci: [
    { valore: 'W', testo: 'Avvicinamento (W)' },
    { valore: 'N', testo: 'Allenante' },
    { valore: 'elimina', testo: 'Elimina serie', classe: 'rosso' },
  ] });
  if (v === null) return;
  const aggiorna = () => {
    const k = w.esercizi.indexOf(e);
    if (k < 0) return;
    rpeRapido = null;
    ricalcolaRecord(e.exId); salva(); ridisegnaCard(k); aggiornaStats();
  };
  if (v === 'elimina') {
    e.serie.splice(j, 1);
    toastAnnulla('Serie eliminata', () => { e.serie.splice(j, 0, s); aggiorna(); });
  } else s.tipo = v;
  aggiorna();
}
async function rpeSet(i, j) {
  const s = w.esercizi[i].serie[j];
  const v = await sceltaLista({ titolo: 'RPE: quanto è stato duro?', valore: s.rpe, griglia: true, voci: [
    ...RPE.map((r) => ({ valore: r, testo: A.conVirgola(r) })),
    { valore: 'nessuno', testo: 'Nessuno' },
  ] });
  if (v !== null) votaRpe(i, j, v === 'nessuno' ? null : Number(v));
}
function votaRpe(i, j, voto) {
  w.esercizi[i].serie[j].rpe = voto;
  rpeRapido = null;
  salva(); ridisegnaRiga(i, j);
  stimoloRpe(i, j);
  setTimeout(() => { if (!chiuso && el.querySelector('#esercizi')) avantiSeFinito(); }, 450); // il tempo di vedere il voto
}
// RPE basso su una serie e ce n'è ancora un'altra da fare: il coach spinge
function stimoloRpe(i, j) {
  const e = w.esercizi[i], s = e.serie[j];
  if (w.modifica || !s.rpe || s.rpe > 7 || s.tipo === 'W') return;
  const altra = e.serie.slice(j + 1).some((x) => !x.fatto && x.tipo !== 'W');
  if (!altra) return;
  const inCanna = Math.round(10 - s.rpe);
  if (P.fase() === 'definizione') { toast(`RPE ${A.conVirgola(s.rpe)}: hai margine. La prossima spingi di più.`, 3200); return; }
  const r = P.range(s.target);
  const reps = A.num(s.reps), kg = A.num(s.kg);
  const c = coachCache[e.exId];
  const salto = (c && c.passo) || P.passo(e.exId, kg).passo;
  const testo = r && reps >= r.max && kg > 0
    ? `RPE ${A.conVirgola(s.rpe)}? Ne avevi ${inCanna} in canna. Prossima serie ${A.formattaKg(kg + salto)} kg.`
    : `RPE ${A.conVirgola(s.rpe)}? Ne avevi ${inCanna} in canna. Prossima serie fino in fondo.`;
  toast(testo, 3400);
}
function aggiungiSet(i) {
  const e = w.esercizi[i];
  const ultimo = e.serie[e.serie.length - 1];
  e.serie.push({ tipo: 'N', kg: '', reps: '', rpe: null, fatto: false, target: ultimo ? ultimo.target : '' });
  salva(); ridisegnaCard(i);
}

function aggiungiEsercizio() {
  const s = schedaAttiva();
  const aggiungi = (e) => {
    w.esercizi.push(e);
    aperto = e;
    calcolaCache(); salva(); ridisegnaTutto();
    setTimeout(() => el.querySelector(`#ex-${w.esercizi.length - 1}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  // Dalla scheda, giorno per giorno: arriva con le sue serie, reps e note. Il giorno di oggi non serve.
  const giorni = ((s && s.giorni) || []).filter((g) => g.id !== w.giornoId).map((g) => ({
    nome: g.nome, voci: (g.esercizi || []).map((voce) => { const e = C.esercizioDaPiano(voce); return { voce, nome: e.nome, scheda: e.scheda }; }),
  })).filter((g) => g.voci.length);
  scegliEsercizio({
    giorni,
    blocchi: (s && s.extra) || [],
    onVoce: (voce) => aggiungi(C.esercizioDaPiano({ ...voce, superset: null })),
    onScelta: (id) => aggiungi(C.esercizioDaPiano({ ex: id, serie: '3x10', libero: true })),
    onBlocco: (blocco) => {
      for (const v of blocco.esercizi) w.esercizi.push(C.esercizioDaPiano(v));
      aperto = w.esercizi[w.esercizi.length - blocco.esercizi.length] || aperto;
      calcolaCache(); salva(); ridisegnaTutto(); vaiAllAperto(true);
      toast(blocco.nome + ' aggiunto');
    },
  });
}

async function termina() {
  const st = A.statistiche(w);
  if (st.serie === 0) {
    if (w.modifica) { toast('Serve almeno una serie spuntata', 3000); return; }
    const ok = await conferma({ titolo: 'Nessuna serie completata', testo: 'Vuoi annullare questo allenamento?', ok: 'Annulla allenamento', annulla: 'Continua', pericoloso: true });
    if (ok) annulla(true);
    return;
  }
  const nonFatti = w.esercizi.reduce((n, e) => n + e.serie.filter((s) => !s.fatto).length, 0);
  const durata = Math.round(((w.modifica && w.fine ? new Date(w.fine) : Date.now()) - new Date(w.inizio)) / 1000);
  // Il riposo in corso si ferma solo alla conferma: con "Continua" il timer va avanti
  const ok = await new Promise((resolve) => {
    const chiudi = mostraFoglio({
      titolo: w.modifica ? 'Salvare le modifiche?' : 'Terminare l\'allenamento?',
      corpoHtml: `<p>${conta(st.serie, 'serie completata', 'serie completate')} in ${A.formattaDurata(durata - (durata % 60) || durata)}.${nonFatti ? ` ${nonFatti === 1 ? 'Una serie non spuntata verrà scartata' : `${nonFatti} serie non spuntate verranno scartate`}.` : ''}</p>
        <input class="input" id="nota-fine" placeholder="Come è andata? (facoltativo)" value="${esc(w.note || '')}">
        <div class="actions" style="margin-top:12px"><button type="button" class="btn primary" id="btn-ok-fine">${w.modifica ? 'Salva' : 'Termina'}</button></div>`,
      chiudiTesto: 'Continua',
    });
    chiudi.foglio.querySelector('#btn-ok-fine').onclick = () => { w.note = chiudi.foglio.querySelector('#nota-fine').value.trim(); chiudi(); resolve(true); };
    chiudi.foglio.querySelector('[data-annulla]').addEventListener('click', () => resolve(false));
  });
  if (!ok) return;
  if (!w.modifica) chiudiRiposo();
  const finale = {
    ...w,
    fine: w.modifica && w.fine ? w.fine : new Date().toISOString(),
    // servono alla pagella, che si può rileggere anche mesi dopo
    fase: w.modifica ? w.fase : P.fase(),
    serieSaltate: w.modifica ? w.serieSaltate : nonFatti,
    esercizi: w.esercizi
      .map((e) => ({
        exId: e.exId, nome: e.nome, superset: e.superset || null, riposo: e.riposo, nota: e.nota || '', notaCoach: e.notaCoach || '',
        serie: e.serie.filter((s) => s.fatto).map((s) => ({
          tipo: s.tipo,
          kg: vuoto(s.kg) ? null : A.num(s.kg),
          reps: A.num(s.reps),
          rpe: s.rpe ?? null,
          fatto: true,
          pr: !!s.pr,
          target: s.target || '',
        })),
      }))
      .filter((e) => e.serie.length),
  };
  delete finale.modifica;
  delete finale.sentoSaltato;
  if (!A.salva(finale)) { toast('Memoria del telefono piena: non salvato. L\'allenamento resta in corso.', 5000); return; }
  clearTimeout(salvaTimer);
  chiuso = true;
  C.azzeraInCorso();
  if (!w.modifica) segnaAppenaFinito(finale.id);
  inviaPiano(); // copia su GitHub, se collegato
  T.fermaRiposo();
  toast(w.modifica ? 'Modifiche salvate' : 'Allenamento salvato');
  vai('/storico/' + finale.id, { sostituisci: true });
}
async function annulla(giaConfermato = false) {
  if (w.modifica) {
    const ok = await conferma({ titolo: 'Annullare le modifiche?', testo: 'L\'allenamento resta com\'era.', ok: 'Annulla modifiche', annulla: 'Continua', pericoloso: true });
    if (!ok) return;
    clearTimeout(salvaTimer);
    chiuso = true;
    C.azzeraInCorso();
    vai('/storico/' + w.id, { sostituisci: true });
    return;
  }
  if (!giaConfermato) {
    const ok = await conferma({ titolo: 'Annullare l\'allenamento?', testo: 'Le serie inserite andranno perse.', ok: 'Annulla allenamento', annulla: 'Continua', pericoloso: true });
    if (!ok) return;
  }
  clearTimeout(salvaTimer);
  chiuso = true;
  C.azzeraInCorso();
  T.fermaRiposo();
  vai('/allenamento', { sostituisci: true });
}

// Solo cifre e, per i kg, una virgola sola (il punto diventa virgola)
function soloNumero(v, decimali) {
  if (!decimali) return v.replace(/\D/g, '');
  const [intero, ...resto] = v.replace(/[^\d.,]/g, '').replace(/\./g, ',').split(',');
  return resto.length ? `${intero},${resto.join('')}` : intero;
}

// Riaprendo a metà allenamento si torna all'esercizio che stavi facendo
function vaiDoveEriArrivato() {
  if (w.esercizi.some((e) => e.serie.some((s) => s.fatto))) vaiAllAperto();
}

function bind() {
  const root = el.querySelector('#allena-root');
  el.querySelector('#btn-min').onclick = () => { salvaSubito(); vai('/allenamento'); };
  el.querySelector('#btn-fine').onclick = termina;
  el.querySelector('#btn-annulla').onclick = () => annulla(false);
  el.querySelector('#btn-add-ex').onclick = aggiungiEsercizio;

  // Gli ascoltatori stanno sul contenitore della pagina, che viene distrutto quando si cambia
  // schermata: così non si accumulano riaprendo il registro (ogni tocco veniva eseguito due volte).
  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-azione]');
    if (!b) return;
    const i = Number(b.dataset.ex), j = Number(b.dataset.set);
    switch (b.dataset.azione) {
      case 'check': return spunta(i, j);
      case 'apri': return apri(w.esercizi[i]);
      case 'usa-prev': return usaPrecedente(i, j);
      case 'tipo': return tipoSet(i, j);
      case 'rpe': return rpeSet(i, j);
      case 'rpe-voto': return votaRpe(i, j, Number(b.dataset.voto));
      case 'add-set': return aggiungiSet(i);
      case 'menu-ex': return menuEsercizio(i);
      case 'riposo': return riposoEsercizio(i);
      case 'nota': return notaEsercizio(i);
      case 'sento': w.sento = Number(b.dataset.voto); togliSento(); return salva();
      case 'sento-no': w.sentoSaltato = true; togliSento(); return salva();
      case 't-meno': return T.aggiungiRiposo(-15);
      case 't-piu': return T.aggiungiRiposo(15);
      case 't-salta': chiudiRiposo(); return salva();
      default: return undefined;
    }
  });
  root.addEventListener('input', (ev) => {
    const inp = ev.target.closest('.set-in');
    if (!inp) return;
    const e = w.esercizi[Number(inp.dataset.ex)], s = e.serie[Number(inp.dataset.set)];
    const pulito = soloNumero(inp.value, inp.dataset.campo === 'kg');
    if (pulito !== inp.value) inp.value = pulito;
    s[inp.dataset.campo] = pulito;
    salva();
    if (s.fatto) { ricalcolaRecord(e.exId); aggiornaStats(); } // correzione di una serie già spuntata
  });
  root.addEventListener('change', (ev) => {
    const inp = ev.target.closest('.set-in');
    if (!inp) return;
    const i = Number(inp.dataset.ex), j = Number(inp.dataset.set), e = w.esercizi[i], s = e.serie[j];
    if (!s.fatto) return;
    if (!A.num(s.reps)) {
      s.fatto = false; rpeRapido = null; ricalcolaRecord(e.exId); salva(); aggiornaStats();
      setTimeout(() => ridisegnaRiga(i, j), 50);
      toast('Senza reps la serie non conta: spunta tolta', 3000);
    } else if (kgStrani(e.exId, A.num(s.kg))) toast(`${s.kg} kg è molto sopra il tuo massimo qui. Controlla il numero.`, 3800);
  });
  // Con la tastiera aperta iOS sposta a metà schermo tutto ciò che è fissato in basso:
  // finché si scrive in un campo, la barra in basso si nasconde.
  root.addEventListener('focusin', (ev) => {
    const inp = ev.target.closest('.set-in');
    if (!inp) return;
    document.body.classList.add('tastiera');
    spazioTastiera(true); // anche all'ultimo esercizio la pagina deve poter scorrere
    setTimeout(() => inp.select(), 0);
  });
  root.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!document.activeElement || !document.activeElement.closest('.set-in')) document.body.classList.remove('tastiera');
    }, 60);
  });
}

export function renderAllena(elemento) {
  el = elemento;
  w = C.inCorso();
  if (!w) { vai('/allenamento', { sostituisci: true }); return undefined; }
  prevCache = {}; recBase = {}; coachCache = {};
  frasiUsate = new Set(); senzaKg = new WeakSet(); rpeRapido = null;
  chiuso = false;
  primoDisegno = true;
  calcolaCache();
  aperto = esercizioAdesso();
  document.body.classList.add('in-allenamento');
  bloccaAutoAggiornamento(true);
  T.schermoAccesoDurante(true);
  el.innerHTML = '<div id="allena-root">' + layout() + '</div>';
  primoDisegno = false;
  bind();
  aggiornaStats();
  aggiornaDurata();
  orologio = setInterval(aggiornaDurata, 1000);
  const stop = T.ascoltaRiposo(aggiornaTimer);
  aggiornaTimer();
  if (!w.modifica) setTimeout(vaiDoveEriArrivato, 0); // dopo che il router ha riportato la pagina in cima
  return () => {
    chiudiToastAzione();
    clearInterval(orologio);
    stop();
    if (!chiuso) salvaSubito();
    document.body.classList.remove('in-allenamento', 'tastiera');
    spazioTastiera(false);
    bloccaAutoAggiornamento(false);
    T.schermoAccesoDurante(false);
  };
}
