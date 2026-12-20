// Registro allenamento in corso (stile Hevy "Log Workout").
import { html, raw, esc, icone, toast, conferma, chiediTesto, mostraFoglio } from '../ui.js';
import { vai } from '../router.js';
import * as C from '../corrente.js';
import * as A from '../allenamenti.js';
import { tuttiEsercizi, schedaAttiva } from '../dati.js';
import * as T from '../timer.js';
import { bloccaAutoAggiornamento } from '../app.js';
import * as P from '../progressione.js';
import * as G from '../traguardi.js';
import { inviaPiano } from '../sync.js';

let w = null;
let prevCache = {};
let recCache = {};
let coachCache = {}; // consiglio del coach per esercizio (calcolato all'apertura)
let primoDisegno = false; // le frasi del coach entrano animate solo alla prima apertura
let orologio = null;
let salvaTimer = null;
let el = null;
let chiuso = false; // true dopo Termina/Annulla: la pagina non deve più salvare lo stato

const RIPOSI = [0, 60, 90, 120, 150, 180, 240, 300];
// Timer: di base un pallino; toccandolo si apre la barra intera, che si richiude da sola dopo
// qualche secondo o toccando un altro punto dello schermo. Ogni nuovo riposo riparte dal pallino.
const CHIUDI_DOPO_MS = 5000;
let timerAperto = false;
let chiudiTimerDopo = null;
const RPE = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

function salva() {
  clearTimeout(salvaTimer);
  salvaTimer = setTimeout(() => C.salvaInCorso(w), 150);
}
function salvaSubito() { clearTimeout(salvaTimer); C.salvaInCorso(w); }

function calcolaCache() {
  for (const e of w.esercizi) {
    if (!(e.exId in prevCache)) prevCache[e.exId] = A.precedente(e.exId, w.id);
    if (!(e.exId in recCache)) recCache[e.exId] = A.record(e.exId, w.id);
    if (!w.modifica && !(e.exId in coachCache)) {
      try { coachCache[e.exId] = P.consiglio(e, w.id); } catch (err) { console.warn('coach', err); coachCache[e.exId] = null; }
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
  if (!sec) return 'Off';
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}min ${s}s`;
}
function testoSet(s) {
  if (!s) return '—';
  const kg = s.kg === null || s.kg === '' || s.kg === undefined ? null : A.formattaKg(s.kg);
  if (kg === null) return `${s.reps} reps`;
  return `${kg}kg × ${s.reps}`;
}
// Cella "Precedente": kg × reps e, sotto in piccolo, l'RPE di quella volta
function cellaPrev(s) {
  return html`<span class="prev-set">${testoSet(s)}</span>${s && s.rpe ? html`<span class="prev-rpe">RPE ${String(s.rpe).replace('.', ',')}</span>` : ''}`;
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
      <input class="set-in" type="text" inputmode="decimal" autocomplete="off" data-campo="kg" data-ex="${i}" data-set="${j}" value="${s.kg ?? ''}" placeholder="${kgPh}">
      <input class="set-in" type="text" inputmode="numeric" autocomplete="off" data-campo="reps" data-ex="${i}" data-set="${j}" value="${s.reps ?? ''}" placeholder="${repsPh}">
      <button type="button" class="set-rpe ${s.rpe ? 'on' : ''}" data-azione="rpe" data-ex="${i}" data-set="${j}">${s.rpe ? s.rpe : raw(icone.rpe)}</button>
      <button type="button" class="set-check ${s.fatto ? 'on' : ''}" data-azione="check" data-ex="${i}" data-set="${j}" aria-label="Completato">${s.pr ? raw(icone.trofeo) : raw(icone.check)}</button>
    </div>
    ${s.notaSet ? html`<div class="set-nota">${s.notaSet}</div>` : ''}`;
}

function rigaCoach(e, i) {
  const c = coachCache[e.exId];
  if (!c || !c.testo) return '';
  const sub = P.testoAndamento(c);
  return html`<div class="coach ${primoDisegno ? 'entra' : ''} coach-${c.tipo}" style="--ritardo:${Math.min(i, 6) * 70}ms">
      <p class="coach-testo">${c.testo}</p>${sub ? html`<p class="coach-sub">${sub}</p>` : ''}
    </div>`;
}

function cardEsercizio(i) {
  const e = w.esercizi[i];
  return html`
    <section class="ex-card" data-ex="${i}" id="ex-${i}">
      <div class="ex-head">
        <div class="ex-name">${e.nome}${e.superset ? html` <span class="tag-ss">Superserie ${e.superset}</span>` : ''}</div>
        <button type="button" class="icon-btn small" data-azione="menu-ex" data-ex="${i}" aria-label="Opzioni esercizio">${raw(icone.punti)}</button>
      </div>
      <div class="ex-tools">
        <button type="button" class="pill" data-azione="riposo" data-ex="${i}">${raw(icone.timer)} Riposo: ${fmtRiposo(e.riposo)}</button>
        <button type="button" class="pill" data-azione="nota" data-ex="${i}">${raw(icone.nota)} Nota</button>
      </div>
      ${e.nota ? html`<div class="ex-note">${e.nota}</div>` : ''}
      ${rigaCoach(e, i)}
      <div class="set-table">
        <div class="set-row head"><span>Set</span><span>Precedente</span><span>Kg</span><span>Reps</span><span>RPE</span><span>${raw(icone.check)}</span></div>
        ${e.serie.map((_, j) => rigaSet(e, i, j))}
      </div>
      <button type="button" class="btn block small" data-azione="add-set" data-ex="${i}">+ Aggiungi set</button>
    </section>`;
}

function layout() {
  return html`
    <header class="allena-head">
      <div class="allena-top">
        <button type="button" class="icon-btn" id="btn-min" aria-label="Riduci">${raw(icone.giu)}</button>
        <div class="allena-title">${w.modifica ? 'Modifica · ' : ''}${w.titolo}</div>
        <button type="button" class="btn primary small" id="btn-fine">${w.modifica ? 'Salva' : 'Termina'}</button>
      </div>
      <button type="button" class="timer-pallino" id="timer-pallino" data-azione="t-apri" aria-label="Apri il timer di riposo" hidden>
        <span class="tp-torta" aria-hidden="true"></span>
        <span class="tp-tempo" id="tp-tempo">0:00</span>
      </button>
      <div class="timer-bar" id="timer-bar" hidden>
        <div class="timer-progress"><div class="timer-progress-fill" id="timer-fill"></div></div>
        <button type="button" class="timer-btn" data-azione="t-meno">-15</button>
        <button type="button" class="timer-time" id="timer-time" data-azione="t-chiudi" aria-label="Riduci il timer">0:00</button>
        <button type="button" class="timer-btn" data-azione="t-piu">+15</button>
        <button type="button" class="timer-btn salta" data-azione="t-salta">Salta</button>
      </div>
    </header>
    <div class="allena-stats allena-piede">
      <div><span>Durata</span><strong id="st-durata">0:00</strong></div>
      <div><span>Volume</span><strong id="st-volume">0 kg</strong></div>
      <div><span>Serie</span><strong id="st-serie">0</strong></div>
      ${w.modifica ? '' : html`<div><span>Fine</span><strong id="st-fine">—</strong></div>`}
    </div>
    <div id="esercizi">${w.esercizi.map((_, i) => cardEsercizio(i))}</div>
    <div class="stack" style="margin-top:16px">
      <button type="button" class="btn block" id="btn-add-ex">+ Aggiungi esercizio</button>
      <button type="button" class="btn block ghost rosso" id="btn-annulla">${w.modifica ? 'Annulla modifiche' : 'Annulla allenamento'}</button>
    </div>`.toString();
}

function aggiornaStats() {
  const st = A.statistiche({ ...w, fine: new Date().toISOString() });
  el.querySelector('#st-volume').textContent = `${st.volume.toLocaleString('it-IT')} kg`;
  el.querySelector('#st-serie').textContent = String(st.serie);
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
function aggiornaTimer() {
  const bar = el.querySelector('#timer-bar');
  const pallino = el.querySelector('#timer-pallino');
  if (!bar || !pallino) return;
  const t = T.letto();
  bar.hidden = !t.attivo || !timerAperto;
  pallino.hidden = !t.attivo || timerAperto;
  if (!t.attivo) return;
  const oltre = t.restante < 0;
  const testo = oltre ? '+' + A.formattaOrologio(-t.restante) : A.formattaOrologio(t.restante);
  const perc = oltre ? 100 : t.durata ? Math.max(0, Math.min(100, (t.restante / t.durata) * 100)) : 0;
  const tempo = el.querySelector('#timer-time');
  tempo.textContent = testo;
  tempo.classList.toggle('over', oltre);
  el.querySelector('[data-azione="t-salta"]').textContent = oltre ? 'Ok' : 'Salta';
  el.querySelector('#timer-fill').style.width = perc + '%';
  el.querySelector('#tp-tempo').textContent = testo;
  pallino.style.setProperty('--resto', perc + '%');
  pallino.classList.toggle('over', oltre);
}
function apriTimer(aperto) {
  timerAperto = aperto;
  clearTimeout(chiudiTimerDopo);
  if (aperto) chiudiTimerDopo = setTimeout(() => apriTimer(false), CHIUDI_DOPO_MS);
  aggiornaTimer();
}
// Tocco fuori dalla barra aperta: torna pallino (il tocco fa comunque la sua azione)
function toccoFuori(ev) {
  if (!timerAperto) return;
  const bar = el && el.querySelector('#timer-bar');
  if (bar && bar.contains(ev.target)) { apriTimer(true); return; } // usarla tiene la barra aperta
  apriTimer(false);
}
// Ridisegnare cambia il DOM sotto il dito: si chiude la tastiera se il campo attivo sta lì dentro
// e si rimette la pagina dov'era, altrimenti su iPhone lo schermo salta.
function fermaPagina(dentro, f) {
  const y = window.scrollY;
  const att = document.activeElement;
  if (att && dentro && dentro.contains(att)) att.blur();
  f();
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
// Solo la riga del set (più la sua eventuale nota): il resto della scheda non si tocca
function ridisegnaRiga(i, j) {
  const riga = el.querySelector(`#ex-${i} .set-row[data-set="${j}"]`);
  if (!riga) { ridisegnaCard(i); return; }
  fermaPagina(riga, () => {
    const dopo = riga.nextElementSibling;
    if (dopo && dopo.classList.contains('set-nota')) dopo.remove();
    riga.insertAdjacentHTML('afterend', rigaSet(w.esercizi[i], i, j).toString());
    riga.remove();
  });
}
function ridisegnaTutto() {
  el.querySelector('#esercizi').innerHTML = w.esercizi.map((_, i) => cardEsercizio(i)).join('');
  aggiornaStats();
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
  if (prev.kg !== null && prev.kg !== undefined) s.kg = String(A.formattaKg(prev.kg)).replace(',', '.');
  if (prev.reps) s.reps = String(prev.reps);
  if (prev.rpe) s.rpe = Number(prev.rpe);
  salva(); ridisegnaRiga(i, j);
}

function spunta(i, j) {
  const e = w.esercizi[i], s = e.serie[j];
  T.sbloccaAudio();
  if (s.fatto) {
    s.fatto = false; s.pr = false;
    chiudiRiposo(); // spunta tolta per sbaglio: il riposo si ferma
    salva(); ridisegnaRiga(i, j); aggiornaStats();
    return;
  }
  chiudiRiposo();
  const prev = A.setPrecedente(prevCache[e.exId], s.tipo, indiceNelTipo(e, j));
  const sug = suggerito(e, j); // i valori grigi nei campi sono quelli del coach: spuntando valgono quelli
  if (s.kg === '' || s.kg === null || s.kg === undefined) {
    if (sug) s.kg = String(sug.kg);
    else if (prev && prev.kg !== null && prev.kg !== undefined) s.kg = String(A.formattaKg(prev.kg)).replace(',', '.');
  }
  if (!s.reps) {
    if (sug) s.reps = String(sug.reps);
    else if (prev && prev.reps) s.reps = String(prev.reps);
    else { const t = parseInt(s.target, 10); if (t) s.reps = String(t); }
  }
  if (!s.reps || !(Number(String(s.reps).replace(',', '.')) > 0)) { toast('Inserisci le ripetizioni'); return; }
  s.fatto = true;
  s.pr = false;
  const kg = Number(String(s.kg).replace(',', '.'));
  const reps = Number(String(s.reps).replace(',', '.'));
  if (s.tipo !== 'W' && kg > 0) {
    const rec = recCache[e.exId] || { kgMax: 0, rmMax: 0 };
    const rm = A.oneRm(kg, reps);
    if ((rec.kgMax > 0 || rec.rmMax > 0) && (kg > rec.kgMax + 0.001 || rm > rec.rmMax + 0.001)) s.pr = true;
    rec.kgMax = Math.max(rec.kgMax, kg); rec.rmMax = Math.max(rec.rmMax, rm);
    recCache[e.exId] = rec;
  }
  salva();
  // Dopo l'ultima serie dell'ultimo esercizio (o quando non resta niente da fare) il riposo non serve
  const ultimaDelGiorno = i === w.esercizi.length - 1 && j === e.serie.length - 1;
  const tuttoFatto = w.esercizi.every((x) => x.serie.every((y) => y.fatto));
  if (!w.modifica && e.riposo > 0 && !primoDiSuperset(i) && !ultimaDelGiorno && !tuttoFatto) { timerAperto = false; clearTimeout(chiudiTimerDopo); T.avviaRiposo(e.riposo); }
  ridisegnaRiga(i, j); aggiornaStats();
  festeggiaSerie(i, j, prev);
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
    document.querySelectorAll('.sheet .scelta').forEach((b) => {
      b.onclick = () => { chiudi(); resolve(b.dataset.v); };
    });
    document.querySelector('.sheet [data-annulla]').addEventListener('click', () => resolve(null));
  });
}

async function menuEsercizio(i) {
  const e = w.esercizi[i];
  const v = await sceltaLista({ titolo: e.nome, voci: [
    { valore: 'nota', testo: 'Nota esercizio' },
    { valore: 'riposo', testo: 'Tempo di riposo' },
    { valore: 'su', testo: 'Sposta su' },
    { valore: 'giu', testo: 'Sposta giù' },
    { valore: 'rimuovi', testo: 'Rimuovi esercizio', classe: 'rosso' },
  ] });
  if (v === 'nota') return notaEsercizio(i);
  if (v === 'riposo') return riposoEsercizio(i);
  if (v === 'su' && i > 0) { [w.esercizi[i - 1], w.esercizi[i]] = [w.esercizi[i], w.esercizi[i - 1]]; salva(); ridisegnaTutto(); }
  if (v === 'giu' && i < w.esercizi.length - 1) { [w.esercizi[i + 1], w.esercizi[i]] = [w.esercizi[i], w.esercizi[i + 1]]; salva(); ridisegnaTutto(); }
  if (v === 'rimuovi') {
    const ok = await conferma({ titolo: 'Rimuovere ' + e.nome + '?', ok: 'Rimuovi', pericoloso: true });
    if (ok) { w.esercizi.splice(i, 1); salva(); ridisegnaTutto(); }
  }
}
async function notaEsercizio(i) {
  const e = w.esercizi[i];
  const v = await chiediTesto({ titolo: 'Nota per ' + e.nome, valore: e.nota || '', placeholder: 'es. sedile al 4, presa larga' });
  if (v === null) return;
  e.nota = v;
  C.salvaPrefEsercizio(e.exId, { nota: v });
  salva(); ridisegnaCard(i);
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
  const v = await sceltaLista({ titolo: 'Set ' + numeroSet(e, j), valore: s.tipo, voci: [
    { valore: 'W', testo: 'Avvicinamento (W)' },
    { valore: 'N', testo: 'Allenante' },
    { valore: 'elimina', testo: 'Elimina set', classe: 'rosso' },
  ] });
  if (v === null) return;
  if (v === 'elimina') e.serie.splice(j, 1);
  else s.tipo = v;
  salva(); ridisegnaCard(i); aggiornaStats();
}
async function rpeSet(i, j) {
  const s = w.esercizi[i].serie[j];
  const v = await sceltaLista({ titolo: 'RPE: quanto è stato duro?', valore: s.rpe, griglia: true, voci: [
    ...RPE.map((r) => ({ valore: r, testo: String(r) })),
    { valore: 'nessuno', testo: 'Nessuno' },
  ] });
  if (v === null) return;
  s.rpe = v === 'nessuno' ? null : Number(v);
  salva(); ridisegnaRiga(i, j);
  stimoloRpe(i, j);
}
// RPE basso su una serie e ce n'è ancora un'altra da fare: il coach spinge
function stimoloRpe(i, j) {
  const e = w.esercizi[i], s = e.serie[j];
  if (w.modifica || !s.rpe || s.rpe > 7 || s.tipo === 'W') return;
  const altra = e.serie.slice(j + 1).some((x) => !x.fatto && x.tipo !== 'W');
  if (!altra) return;
  const inCanna = Math.round(10 - s.rpe);
  if (P.fase() === 'definizione') { toast(`RPE ${String(s.rpe).replace('.', ',')}: hai margine. La prossima spingi di più.`, 3200); return; }
  const r = P.range(s.target);
  const reps = Number(String(s.reps).replace(',', '.')) || 0;
  const kg = Number(String(s.kg).replace(',', '.')) || 0;
  const c = coachCache[e.exId];
  const salto = (c && c.passo) || P.passo(e.exId, kg).passo;
  const testo = r && reps >= r.max && kg > 0
    ? `RPE ${String(s.rpe).replace('.', ',')}? Ne avevi ${inCanna} in canna. Prossima serie ${A.formattaKg(kg + salto)} kg.`
    : `RPE ${String(s.rpe).replace('.', ',')}? Ne avevi ${inCanna} in canna. Prossima serie fino in fondo.`;
  toast(testo, 3400);
}
function aggiungiSet(i) {
  const e = w.esercizi[i];
  const ultimo = e.serie[e.serie.length - 1];
  e.serie.push({ tipo: 'N', kg: '', reps: '', rpe: null, fatto: false, target: ultimo ? ultimo.target : '' });
  salva(); ridisegnaCard(i);
}

async function aggiungiEsercizio() {
  const s = schedaAttiva();
  const blocchi = (s && s.extra) || [];
  const gruppi = {};
  for (const e of tuttiEsercizi()) (gruppi[e.gruppo || 'Altro'] ||= []).push(e);
  const corpo = `
    <input class="input" id="cerca-ex" type="search" placeholder="Cerca esercizio" autocomplete="off" style="margin-bottom:12px">
    <div class="lista-ex">
      ${blocchi.map((b) => `<button type="button" class="scelta blocco" data-blocco="${esc(b.id)}">${esc(b.nome)} <span class="muted small">· ${b.esercizi.length} esercizi</span></button>`).join('')}
      ${Object.keys(gruppi).sort().map((g) => `<div class="lista-gruppo">${esc(g)}</div>${gruppi[g].sort((a, b) => a.nome.localeCompare(b.nome)).map((e) => `<button type="button" class="scelta" data-ex-id="${esc(e.id)}" data-nome="${esc(e.nome.toLowerCase())}">${esc(e.nome)}</button>`).join('')}`).join('')}
    </div>`;
  const chiudi = mostraFoglio({ titolo: 'Aggiungi esercizio', corpoHtml: corpo, chiudiTesto: 'Chiudi' });
  const foglio = document.querySelector('.sheet');
  foglio.classList.add('sheet-alta');
  const cerca = foglio.querySelector('#cerca-ex');
  cerca.oninput = () => {
    const q = cerca.value.trim().toLowerCase();
    foglio.querySelectorAll('[data-ex-id]').forEach((b) => { b.hidden = q && !b.dataset.nome.includes(q); });
    foglio.querySelectorAll('.lista-gruppo').forEach((g) => { g.hidden = !!q; });
  };
  foglio.querySelectorAll('[data-ex-id]').forEach((b) => {
    b.onclick = () => {
      chiudi();
      w.esercizi.push(C.esercizioDaPiano({ ex: b.dataset.exId, serie: '3x10' }));
      calcolaCache(); salva(); ridisegnaTutto();
      setTimeout(() => el.querySelector(`#ex-${w.esercizi.length - 1}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    };
  });
  foglio.querySelectorAll('[data-blocco]').forEach((b) => {
    b.onclick = () => {
      chiudi();
      const blocco = blocchi.find((x) => x.id === b.dataset.blocco);
      for (const v of blocco.esercizi) w.esercizi.push(C.esercizioDaPiano(v));
      calcolaCache(); salva(); ridisegnaTutto();
      toast(blocco.nome + ' aggiunto');
    };
  });
}

// Pagella: anello dei miglioramenti, numeri che contano, traguardi sbloccati
function htmlPagella(pg) {
  const def = pg.fase === 'definizione';
  const buoni = def ? pg.progressione + pg.tenuti : pg.progressione;
  const quota = pg.totali ? buoni / pg.totali : 0;
  const etichetta = def ? 'Tenuti o migliorati' : 'In progressione';
  const vol = pg.volumePerc === null ? '' : `${pg.volumePerc >= 0 ? '+' : ''}${pg.volumePerc}%`;
  const frase = !pg.totali ? 'Primo giro con questi esercizi: da qui si misura tutto.'
    : quota >= 0.7 ? (def ? 'In definizione e tieni tutto: allenamento da campione.' : 'Allenamento da manuale. Si cresce.')
    : quota >= 0.4 ? (def ? 'Hai tenuto il grosso. In definizione è oro.' : 'Buon passo avanti. La prossima ne prendi di più.')
    : (def ? 'Giornata dura, normale in definizione. Domani si riparte.' : 'Oggi si è tenuto duro. La prossima si spinge.');
  return `<div class="pagella" data-quota="${quota}">
    <svg class="pg-anello" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" class="pg-fondo"/><circle cx="22" cy="22" r="19" class="pg-arco" pathLength="100"/></svg>
    <div class="pg-numeri">
      <div><span>${etichetta}</span><strong data-conta="${buoni}" data-dopo=" su ${pg.totali}">0 su ${pg.totali}</strong></div>
      <div><span>Record</span><strong data-conta="${pg.record}">0</strong></div>
      <div><span>Volume</span><strong data-conta="${pg.volume}" data-dopo=" kg">0 kg</strong>${vol ? `<em>${vol} rispetto all'ultima volta</em>` : ''}</div>
    </div>
  </div>
  <p class="pg-frase">${esc(frase)}</p>
  ${pg.nuovi.length ? `<div class="pg-traguardi">${pg.nuovi.map((t) => `<span class="pg-medaglia">${icone.trofeo}${esc(t.testo)}</span>`).join('')}</div>` : ''}`;
}
function animaPagella(box) {
  if (!box) return;
  const arco = box.querySelector('.pg-arco');
  const quota = Number(box.dataset.quota) || 0;
  const conta = Array.from(box.querySelectorAll('[data-conta]'));
  const t0 = performance.now(), D = 1100;
  const passo = (n) => {
    const p = Math.min(1, (n - t0) / D), e = 1 - Math.pow(1 - p, 3);
    arco.style.strokeDashoffset = String(100 - quota * 100 * e);
    for (const c of conta) c.textContent = Math.round(Number(c.dataset.conta) * e).toLocaleString('it-IT') + (c.dataset.dopo || '');
    if (p < 1) requestAnimationFrame(passo);
  };
  setTimeout(() => requestAnimationFrame(passo), 250);
}

async function termina() {
  if (!w.modifica) chiudiRiposo();
  const st = A.statistiche({ ...w, fine: new Date().toISOString() });
  if (st.serie === 0) {
    const ok = await conferma({ titolo: 'Nessun set completato', testo: 'Vuoi annullare questo allenamento?', ok: 'Annulla allenamento', annulla: 'Continua', pericoloso: true });
    if (ok) annulla(true);
    return;
  }
  let nonFatti = 0;
  for (const e of w.esercizi) for (const s of e.serie) if (!s.fatto) nonFatti++;
  let pg = null;
  if (!w.modifica) { try { pg = G.pagella(w); } catch (err) { console.warn('pagella', err); } }
  const ok = await new Promise((resolve) => {
    const chiudi = mostraFoglio({
      titolo: w.modifica ? 'Salvare le modifiche?' : 'Terminare l\'allenamento?',
      corpoHtml: `${pg ? htmlPagella(pg) : ''}<p class="muted" style="margin:0 0 6px">${st.serie} serie completate, ${st.volume.toLocaleString('it-IT')} kg di volume.${nonFatti ? ` I ${nonFatti} set non spuntati verranno scartati.` : ''}</p>
        <p class="muted" style="margin:0 0 10px">Durata ${A.formattaDurata(w.modifica && w.fine ? Math.round((new Date(w.fine) - new Date(w.inizio)) / 1000) : Math.round((Date.now() - new Date(w.inizio)) / 1000))}${w.stimatoSec ? ` · stimata ${A.formattaDurata(w.stimatoSec)}` : ''}${w.sforamentoSec ? ` · riposi sforati ${A.formattaDurata(Math.round(w.sforamentoSec))}` : ''}</p>
        <input class="input" id="nota-fine" placeholder="Nota (facoltativa): come è andata?" value="${esc(w.note || '')}">
        <div class="actions" style="margin-top:12px"><button type="button" class="btn primary" id="btn-ok-fine">${w.modifica ? 'Salva' : 'Termina'}</button></div>`,
      chiudiTesto: 'Continua',
    });
    if (pg) animaPagella(document.querySelector('.sheet .pagella'));
    document.getElementById('btn-ok-fine').onclick = () => { w.note = document.getElementById('nota-fine').value.trim(); chiudi(); resolve(true); };
    document.querySelector('.sheet [data-annulla]').addEventListener('click', () => resolve(false));
  });
  if (!ok) return;
  const finale = {
    ...w,
    fine: w.modifica && w.fine ? w.fine : new Date().toISOString(),
    esercizi: w.esercizi
      .map((e) => ({
        exId: e.exId, nome: e.nome, superset: e.superset || null, riposo: e.riposo, nota: e.nota || '',
        serie: e.serie.filter((s) => s.fatto).map((s) => ({
          tipo: s.tipo,
          kg: s.kg === '' || s.kg === null || s.kg === undefined ? null : Number(String(s.kg).replace(',', '.')),
          reps: Number(String(s.reps).replace(',', '.')),
          rpe: s.rpe ?? null,
          fatto: true,
          pr: !!s.pr,
          target: s.target || '',
        })),
      }))
      .filter((e) => e.serie.length),
  };
  delete finale.modifica;
  clearTimeout(salvaTimer);
  chiuso = true;
  A.salva(finale);
  C.azzeraInCorso();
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
    const ok = await conferma({ titolo: 'Annullare l\'allenamento?', testo: 'I set inseriti andranno persi.', ok: 'Annulla allenamento', annulla: 'Continua', pericoloso: true });
    if (!ok) return;
  }
  clearTimeout(salvaTimer);
  chiuso = true;
  C.azzeraInCorso();
  T.fermaRiposo();
  vai('/allenamento', { sostituisci: true });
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
      case 'usa-prev': return usaPrecedente(i, j);
      case 'tipo': return tipoSet(i, j);
      case 'rpe': return rpeSet(i, j);
      case 'add-set': return aggiungiSet(i);
      case 'menu-ex': return menuEsercizio(i);
      case 'riposo': return riposoEsercizio(i);
      case 'nota': return notaEsercizio(i);
      case 't-meno': return T.aggiungiRiposo(-15);
      case 't-piu': return T.aggiungiRiposo(15);
      case 't-salta': chiudiRiposo(); salva(); return apriTimer(false);
      case 't-apri': return apriTimer(true);
      case 't-chiudi': return apriTimer(false);
      default: return undefined;
    }
  });
  root.addEventListener('input', (ev) => {
    const inp = ev.target.closest('.set-in');
    if (!inp) return;
    const s = w.esercizi[Number(inp.dataset.ex)].serie[Number(inp.dataset.set)];
    s[inp.dataset.campo] = inp.value.trim();
    salva();
  });
  // Con la tastiera aperta iOS sposta a metà schermo tutto ciò che è fissato in basso:
  // finché si scrive in un campo, la barra in basso si nasconde.
  root.addEventListener('focusin', (ev) => {
    const inp = ev.target.closest('.set-in');
    if (!inp) return;
    document.body.classList.add('tastiera');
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
  prevCache = {}; recCache = {}; coachCache = {};
  chiuso = false;
  primoDisegno = true;
  timerAperto = false;
  calcolaCache();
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
  document.addEventListener('pointerdown', toccoFuori, true);
  return () => {
    document.removeEventListener('pointerdown', toccoFuori, true);
    clearTimeout(chiudiTimerDopo);
    clearInterval(orologio);
    stop();
    if (!chiuso) salvaSubito();
    document.body.classList.remove('in-allenamento', 'tastiera');
    bloccaAutoAggiornamento(false);
    T.schermoAccesoDurante(false);
  };
}
