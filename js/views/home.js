// Home: come sta andando davvero. Una frase, poi forza, recupero, sonno e settimana.
// Niente punteggio unico: i calcoli e le soglie stanno in andamento.js e salute.js.
import { html, raw, icone, formattaData, mostraFoglio, toast } from '../ui.js';
import { vai } from '../router.js';
import * as A from '../allenamenti.js';
import * as M from '../misure.js';
import * as S from '../salute.js';
import * as G from '../traguardi.js';
import * as R from '../corse.js';
import { forza, peso, frase } from '../andamento.js';
import { fase } from '../progressione.js';
import { schedaAttiva } from '../dati.js';
import { inviaPiano } from '../sync.js';

const PROFILO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0 10c4.4 0 8 2.2 8 5v1H4v-1c0-2.800 3.600-5 8-5z"/></svg>';
const perc = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(1).replace('.', ',')}%`;
const kg = (x) => A.formattaKg(Math.round(x * 10) / 10);
const giorno = (d) => formattaData(d, { weekday: 'short', day: 'numeric' });

function scheda({ id, titolo, valore, stato = '', tono = '', spenta = false, sub }) {
  return html`<button type="button" class="card ho-card ${spenta ? 'spenta' : ''}" id="${id}">
    <span class="ho-testa"><span>${titolo}</span>${raw(icone.chevron)}</span>
    <span class="ho-valore"><strong>${valore}</strong>${stato ? html`<span class="ho-stato ${tono}">${stato}</span>` : ''}</span>
    ${sub.filter(Boolean).map((t) => html`<span class="ho-sub">${t}</span>`)}
  </button>`;
}

function testoPeso() {
  const p = peso(), u = M.ultimi().peso;
  if (u === undefined) return '';
  if (p.stato === 'insufficienti') return `Peso ${A.formattaKg(A.num(u))} kg · per l'andamento servono ${p.servono} pesate ogni 2 settimane: ${p.pesate} nelle ultime due, ${p.prima} nelle due prima`;
  return `Peso medio ${kg(p.kg)} kg, ${perc(p.perc)} a settimana: ${{ dentro: 'al ritmo giusto', sopra: 'sopra il ritmo', sotto: 'sotto il ritmo' }[p.stato]} per la ${fase() === 'definizione' ? 'definizione' : 'massa'}`;
}

function cardForza(f) {
  if (f.stato === 'insufficienti') return scheda({ id: 'ho-forza', titolo: 'Forza', valore: '–', stato: 'Dati insufficienti', sub: ['Servono almeno 3 esercizi fatti due volte in ciascuno degli ultimi due mesi.', testoPeso()] });
  const def = fase() === 'definizione';
  const parola = { su: 'in salita', stabile: 'stabile', giu: 'in calo' }[f.stato];
  const tono = f.stato === 'su' || (def && f.stato === 'stabile') ? 'bene' : f.stato === 'giu' ? 'occhio' : '';
  return scheda({ id: 'ho-forza', titolo: 'Forza', valore: perc(f.perc), stato: parola, tono, sub: [`Ultime 4 settimane contro le 4 prima. ${f.n.su} su, ${f.n.stabile} stabili, ${f.n.giu} giù`, testoPeso()] });
}
const SERVE_EXPORT = `Più di ${S.VECCHI} giorni senza dati nuovi: serve un export di Salute`;
function cardRecupero(r) {
  if (S.vecchi()) return scheda({ id: 'ho-recupero', titolo: 'Recupero', valore: '–', spenta: true, sub: [SERVE_EXPORT] });
  if (r.stato === 'insufficienti') return scheda({ id: 'ho-recupero', titolo: 'Recupero', valore: 'Dati insufficienti', sub: [`${r.notti} ${r.notti === 1 ? 'notte' : 'notti'} su 7`] });
  if (r.stato === 'imparo') return scheda({ id: 'ho-recupero', titolo: 'Recupero', valore: 'Sto imparando i tuoi valori', sub: [`${r.riferimento} notti su ${S.MIN_RIFERIMENTO}`] });
  return scheda({ id: 'ho-recupero', titolo: 'Recupero', valore: r.stato === 'sotto' ? 'Sotto la norma' : 'Nella norma', sub: [`HRV ${Math.round(r.hrv.ora)} ms · battito ${Math.round(r.bpm.ora)}, media di ${r.notti} notti`, r.stato === 'sotto' ? 'Possibili motivi: poco sonno, alcol, malattia' : ''] });
}
function cardSonno(s) {
  if (S.vecchi()) return scheda({ id: 'ho-sonno', titolo: 'Sonno', valore: '–', spenta: true, sub: [SERVE_EXPORT] });
  return scheda({
    id: 'ho-sonno', titolo: 'Sonno', valore: s.ultima ? S.formattaOre(s.ultima.min) : '–',
    stato: s.ultima && s.ultima.min < S.CORTA ? 'notte corta' : '', tono: 'occhio',
    sub: [s.media !== null ? `Media ${S.formattaOre(s.media)} su ${s.notti} notti` : `Media: ${s.notti} ${s.notti === 1 ? 'notte' : 'notti'} su 7, ne servono ${S.MIN_NOTTI}`],
  });
}

function bloccoSettimana() {
  const ob = G.obiettivoSettimana(), lun = A.inizioSettimana();
  const fatti = A.tutti().filter((a) => new Date(a.inizio) >= lun);
  const corse = fatti.filter(A.eCorsa).length, pesi = fatti.length - corse;
  const s = schedaAttiva();
  const id = s && (s.giorni || []).length ? A.prossimoGiorno(s.id, s.giorni.map((g) => g.id)) : null;
  const prossimo = id && s.giorni.find((g) => g.id === id);
  const piano = R.piano(), tetto = R.tettoMetri();
  return html`<div class="card">
      <div class="costanza" data-quota="${Math.min(1, fatti.length / ob)}">
        <svg class="cs-anello" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" class="pg-fondo"/><circle cx="22" cy="22" r="19" class="pg-arco" pathLength="100"/></svg>
        <span class="cs-testo"><span class="cs-titolo">${fatti.length} di ${ob} questa settimana</span><span class="cs-sub">Palestra ${pesi} di ${ob - 1} · corsa ${corse} di 1</span></span>
      </div>
    </div>
    <div class="list" style="margin-top:12px">
      ${prossimo ? html`<button type="button" class="list-item" data-vai="/allenamento"><span class="li-body"><div class="li-sub">Prossima seduta</div><div class="li-title">${prossimo.nome || prossimo.titolo}</div></span><span class="li-right">${raw(icone.chevron)}</span></button>` : ''}
      <button type="button" class="list-item" data-vai="/corsa"><span class="li-body"><div class="li-sub">Prossima corsa, ${R.giorniUtili().map(giorno).join(' o ')}</div><div class="li-title">${piano ? piano.prossima.titolo : 'Corsa tranquilla'}</div>${tetto ? html`<div class="li-sub">Al massimo ${A.formattaKg(tetto / 1000)} km</div>` : ''}</span><span class="li-right">${raw(icone.chevron)}</span></button>
    </div>`;
}

function foglioForza(f) {
  const segno = { su: 'bene', giu: 'occhio', stabile: '' };
  mostraFoglio({ titolo: 'Forza, esercizio per esercizio', corpoHtml: html`
    <p class="card-sub">Massimale stimato: media delle ultime 4 settimane contro le 4 prima. Entro il 2,5% è stabile. Contano gli esercizi con almeno 2 sedute in ciascun periodo.</p>
    <div class="plan-table ho-esercizi">${f.esercizi.map((x) => html`<div class="plan-row"><span>${x.nome}</span><span class="ho-stato ${segno[x.verso] || ''}">${perc(x.perc)}</span></div>`)}</div>`.toString() });
}
function foglioRecupero(r) {
  const riga = (nome, x, u) => html`<div class="plan-row"><span>${nome}</span><span>${Math.round(x.ora)}${u}</span><span class="muted">${Math.round(x.da)}-${Math.round(x.a)}${u}</span></div>`;
  mostraFoglio({ titolo: 'Recupero', corpoHtml: html`
    ${r.hrv ? html`<div class="plan-table so-tendenze"><div class="plan-row piano"><span></span><span>7 notti</span><span>di solito</span></div>${riga('HRV', r.hrv, ' ms')}${riga('Battito', r.bpm, '')}</div>` : html`<p class="card-sub">Notti con HRV e battito: ${r.notti} su 7 negli ultimi giorni (ne servono ${S.MIN_NOTTI}), ${r.riferimento} nei 60 giorni prima (ne servono ${S.MIN_RIFERIMENTO}).</p>`}
    <p class="card-sub" style="margin-top:10px">Confronto fra le ultime 7 notti e i tuoi 60 giorni prima, solo con l'Apple Watch. Avviso solo se l'HRV scende e il battito sale insieme: una sola delle due, o una notte storta, non basta.</p>`.toString() });
}

// Pesata veloce: il numero parte dall'ultimo valore. Una al giorno: la seconda corregge la prima.
function foglioPeso(ridisegna) {
  const c = M.CAMPI.find((x) => x.id === 'peso'), oggi = M.delGiorno(new Date());
  const ultimo = oggi ? oggi.peso : M.ultimi().peso;
  const chiudi = mostraFoglio({ titolo: 'Peso di oggi', chiudiTesto: 'Annulla', corpoHtml: html`
    <div class="ho-peso"><button type="button" class="btn" data-d="-0.1" aria-label="Un etto in meno">−</button><input class="input" id="ho-kg" type="text" inputmode="decimal" autocomplete="off" aria-label="Peso in kg" value="${ultimo === undefined ? '' : A.formattaKg(A.num(ultimo))}" placeholder="kg"><button type="button" class="btn" data-d="0.1" aria-label="Un etto in più">+</button></div>
    ${oggi ? html`<p class="card-sub" style="margin-top:8px">Oggi c'è già una pesata: salvando la correggi.</p>` : ''}
    <button type="button" class="btn primary block" id="ho-salva" style="margin-top:14px">Salva</button>`.toString() });
  const f = chiudi.foglio, campo = f.querySelector('#ho-kg');
  f.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { campo.value = A.formattaKg(Math.round((A.num(campo.value) + Number(b.dataset.d)) * 10) / 10); }; });
  f.querySelector('#ho-salva').onclick = () => {
    const v = A.num(campo.value);
    if (v < c.min || v > c.max) { toast(`Controlla il valore, deve stare tra ${c.min} e ${c.max} kg`, 3000); campo.focus(); return; }
    M.salva(oggi ? { ...oggi, peso: v } : M.nuova({ peso: v }));
    chiudi(); toast('Peso salvato'); inviaPiano(); ridisegna();
  };
}

export function renderHome(el) {
  const f = forza(), fine = S.finoA(), r = S.recupero(fine), s = S.sonno(fine), oggi = M.delGiorno(new Date());
  el.innerHTML = html`
    <header class="page-head"><h1 class="page-title">Home</h1><button type="button" class="icon-btn" id="btn-profilo" aria-label="Profilo">${raw(PROFILO)}</button></header>
    <p class="ho-frase">${frase()}</p>
    <div class="stack">
      ${cardForza(f)}
      ${S.ci() ? html`${cardRecupero(r)}${cardSonno(s)}` : ''}
    </div>
    ${S.ci() ? html`<p class="muted small" style="margin:8px 2px 0">Recupero e sonno: dati al ${formattaData(S.aData(fine), { day: 'numeric', month: 'long' })}</p>` : ''}
    <button type="button" class="btn block" id="btn-peso" style="margin-top:12px">${oggi ? `Peso di oggi: ${A.formattaKg(A.num(oggi.peso))} kg` : 'Segna il peso'}</button>
    <h2 class="section-title">Settimana</h2>
    ${bloccoSettimana()}
  `.toString();
  const q = (x) => el.querySelector(x);
  q('#btn-profilo').onclick = () => vai('/profilo');
  q('#ho-forza').onclick = () => (f.esercizi.length ? foglioForza(f) : vai('/statistiche'));
  if (S.ci()) { q('#ho-recupero').onclick = () => foglioRecupero(r); q('#ho-sonno').onclick = () => vai('/sonno'); }
  q('#btn-peso').onclick = () => foglioPeso(() => { const y = window.scrollY; renderHome(el); window.scrollTo(0, y); });
  el.querySelectorAll('[data-vai]').forEach((b) => { b.onclick = () => vai(b.dataset.vai); });
  const anello = q('.costanza');
  anello.querySelector('.pg-arco').style.strokeDashoffset = String(100 - 100 * Number(anello.dataset.quota));
}
