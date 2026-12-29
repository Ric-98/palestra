// Home: come sta andando davvero. Tre anelli (sonno, recupero, forza), una frase e la settimana.
// Toccando un anello si apre la sua schermata (andamento.js in questa cartella).
// Niente punteggio unico: i calcoli e le soglie stanno in andamento.js e salute.js.
import { html, raw, icone, formattaData, mostraFoglio, toast } from '../ui.js';
import { vai } from '../router.js';
import * as A from '../allenamenti.js';
import * as M from '../misure.js';
import * as S from '../salute.js';
import * as G from '../traguardi.js';
import * as R from '../corse.js';
import { forza, frase } from '../andamento.js';
import { anelloSottile, muoviSottile, conta, gradiDaZ, siMuove } from '../anelli.js';
import { schedaAttiva } from '../dati.js';
import { inviaPiano } from '../sync.js';

const PROFILO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0 10c4.4 0 8 2.2 8 5v1H4v-1c0-2.800 3.600-5 8-5z"/></svg>';
const perc = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(1).replace('.', ',')}%`;
const OTTO_ORE = 480; // riferimento dell'anello del sonno
const SERVE_EXPORT = `Più di ${S.VECCHI} giorni senza dati nuovi: serve un export di Salute`;
const ICONE = {
  forza: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10h2v4H3zM19 10h2v4h-2zM6 7h2v10H6zM16 7h2v10h-2zM8 11h8v2H8z"/></svg>',
  corsa: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.500 5.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9.800 8.900 7 23h2.100l1.800-8 2.100 2v6h2v-7.500l-2.100-2 .6-3A7.300 7.300 0 0 0 19 13v-2c-1.900 0-3.500-1-4.300-2.400l-1-1.600c-.4-.6-1-1-1.700-1-.3 0-.5.1-.8.1L6 8.300V13h2V9.600l1.800-.7"/></svg>',
};
const giorno = (d) => formattaData(d, { weekday: 'short', day: 'numeric' });

const oreCorte = (min) => S.formattaOre(min).replace('h ', ':');
const FRECCIA = raw(icone.chevron);

// I tre anelli. Ognuno dice una cosa sola: ore dormite su 8, recupero rispetto al solito, esercizi in salita.
function anelli(f, r, s, vecchi) {
  const u = !vecchi && s ? s.ultima : null, ok = f.stato !== 'insufficienti';
  return [
    { id: 'sonno', nome: 'Sonno', quota: u ? u.min / OTTO_ORE : 0, valore: u ? oreCorte(u.min) : '--', sub: u ? 'su 8 ore' : vecchi ? 'dati vecchi' : 'non registrata', conta: u && [u.min, oreCorte] },
    vecchi || !r.hrv
      ? { id: 'recupero', nome: 'Recupero', quota: 0, valore: '--', sub: vecchi ? 'dati vecchi' : r.stato === 'imparo' ? 'sto imparando' : r.notti === undefined ? 'nessun dato' : `${r.notti} notti di ${S.MIN_NOTTI}` }
      : { id: 'recupero', nome: 'Recupero', gradi: gradiDaZ(r.hrv.z, S.SOGLIA), valore: String(Math.round(r.hrv.ora)), sub: r.stato === 'sotto' ? 'sotto norma' : 'ms HRV', conta: [r.hrv.ora, (x) => String(Math.round(x))] },
    { id: 'forza', nome: 'Forza', quota: ok ? f.n.su / f.esercizi.length : 0, valore: ok ? perc(f.perc) : '--', sub: ok ? `${f.n.su}/${f.esercizi.length} in su` : 'pochi dati', conta: ok && [f.perc, perc] },
  ];
}

function settimana(pesata) {
  const ob = G.obiettivoSettimana(), lun = A.inizioSettimana();
  const fatti = A.tutti().filter((a) => new Date(a.inizio) >= lun).length;
  const s = schedaAttiva();
  const id = s && (s.giorni || []).length ? A.prossimoGiorno(s.id, s.giorni.map((g) => g.id)) : null;
  const prossimo = id && s.giorni.find((g) => g.id === id);
  const piano = R.piano(), tetto = R.tettoMetri(), ultimo = M.ultimi().peso;
  return html`<div class="ho-due">
      <div class="ho-box"><span class="ho-et">Questa settimana</span><span class="ho-punti">${Array.from({ length: ob }, (_, i) => raw(`<i class="${i < fatti ? 'si' : ''}"></i>`))}</span><span class="ho-pic">${fatti} di ${ob} allenamenti</span></div>
      <button type="button" class="ho-box" id="btn-peso"><span class="ho-et">Peso</span><strong>${ultimo === undefined ? '--' : `${A.formattaKg(A.num(pesata ? pesata.peso : ultimo))} kg`}</strong><span class="ho-pic">${pesata ? 'oggi' : 'segna quello di oggi'}</span></button>
    </div>
    <h2 class="ho-h">Prossimi</h2>
    <div class="ho-lista">
      ${prossimo ? html`<button type="button" data-vai="/allenamento">${raw(ICONE.forza)}<span>${prossimo.nome || prossimo.titolo}</span>${FRECCIA}</button>` : ''}
      <button type="button" data-vai="/corsa">${raw(ICONE.corsa)}<span>${piano ? piano.prossima.titolo : 'Corsa tranquilla'}<small>${R.giorniUtili().map(giorno).join(' o ')}${tetto ? `, al massimo ${A.formattaKg(tetto / 1000)} km` : ''}</small></span>${FRECCIA}</button>
    </div>`;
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

// Gli anelli si riempiono alla prima apertura, non a ogni ritorno. Se entro un attimo arrivano dati
// nuovi e la Home si ridisegna, il movimento riparte con quelli.
let vistaAlle = 0;
export function renderHome(el) {
  const f = forza(), fine = S.finoA(), vecchi = S.vecchi(fine), r = S.recupero(fine), s = S.sonno(fine);
  const tre = anelli(f, r, s, vecchi);
  el.innerHTML = html`<div class="ho">
    <header class="page-head"><h1 class="page-title">Home</h1><button type="button" class="icon-btn" id="btn-profilo" aria-label="Profilo">${raw(PROFILO)}</button></header>
    <div class="ho-tre">${tre.map((a) => html`<button type="button" data-vai="/andamento/${a.id}" aria-label="${a.nome}: ${a.valore} ${a.sub}">
      <span class="ho-anello">${raw(anelloSottile(a))}<span class="ho-dentro"><b>${a.valore}</b><small>${a.sub}</small></span></span>
      <span class="ho-nome">${a.nome}${FRECCIA}</span></button>`)}</div>
    <p class="ho-frase">${frase()}</p>
    ${S.ci() ? html`<p class="ho-dati">${vecchi ? SERVE_EXPORT : `Recupero e sonno: dati al ${formattaData(S.aData(fine), { day: 'numeric', month: 'long' })}`}</p>` : ''}
    ${settimana(M.delGiorno(new Date()))}
  </div>`.toString();
  const q = (x) => el.querySelector(x);
  q('#btn-profilo').onclick = () => vai('/profilo');
  q('#btn-peso').onclick = () => foglioPeso(() => { const y = window.scrollY; renderHome(el); window.scrollTo(0, y); });
  el.querySelectorAll('[data-vai]').forEach((b) => { b.onclick = () => vai(b.dataset.vai); });
  const adesso = performance.now();
  if (!vistaAlle) vistaAlle = adesso;
  if (adesso - vistaAlle > 1500 || !siMuove()) return undefined;
  const ferma = [];
  el.querySelectorAll('.ho-anello').forEach((e, i) => {
    const a = tre[i], ritardo = 200 + i * 130;
    if (a.quota || a.gradi !== undefined) ferma.push(muoviSottile(e.querySelector('svg'), a, ritardo));
    if (a.conta) ferma.push(conta(e.querySelector('b'), a.conta[0], a.conta[1], ritardo));
  });
  return () => ferma.forEach((x) => x());
}
