// Tab Sonno: ultima notte, ultimi 7 giorni, regolarità, tendenze e storico.
import { html, raw, icone, formattaData, mostraFoglio } from '../ui.js';
import * as S from '../salute.js';
import { graficoLinea } from '../grafici.js';

const FASI = ['Sveglio', 'Leggero', 'Profondo', 'REM', 'Sonno'];
const g = (iso, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => formattaData(S.aData(iso), opts);
const ora = (iso) => iso.slice(11, 16);
const conFasi = (n) => n.fasi && n.fasi.length === 3;
const FONTE = { watch: 'Apple Watch', whoop: 'Whoop' };

// Notte dall'inizio alla fine: quattro livelli, dal sonno profondo (in basso) alla veglia (in alto)
function ipnogramma(n) {
  if (!n.tr || !n.tr.length) return '';
  const LIVELLO = { 0: 0, 3: 1, 1: 2, 4: 2, 2: 3 };
  const tot = n.tr.reduce((m, [, min]) => m + min, 0);
  let x = 0;
  const barre = n.tr.map(([f, min]) => {
    const w = (min / tot) * 300, r = `<rect x="${(44 + x).toFixed(1)}" y="${LIVELLO[f] * 18 + 3}" width="${Math.max(1, w).toFixed(1)}" height="12" rx="2" class="so-f${f}"/>`;
    x += w;
    return r;
  }).join('');
  const nomi = ['Sveglio', 'REM', 'Leggero', 'Profondo'].map((t, i) => `<text x="0" y="${i * 18 + 12}" class="g-asse">${t}</text>`).join('');
  return html`<svg class="grafico" viewBox="-6 0 352 90" role="img" aria-label="Fasi della notte">${raw(nomi)}${raw(barre)}<text x="44" y="88" class="g-asse">${ora(n.a)}</text><text x="344" y="88" text-anchor="end" class="g-asse">${ora(n.b)}</text></svg>`;
}
function dettaglio(n) {
  return html`${ipnogramma(n)}
    <div class="so-griglia">
      <div><span>Dormito</span><strong>${S.formattaOre(n.min)}</strong></div>
      <div><span>Orari</span><strong>${ora(n.a)}-${ora(n.b)}</strong></div>
      ${n.ri !== undefined && n.ri !== null ? html`<div><span>Risvegli</span><strong>${n.ri}</strong></div>` : ''}
      ${conFasi(n) ? html`<div><span>Leggero</span><strong>${S.formattaOre(n.fasi[0])}</strong></div><div><span>Profondo</span><strong>${S.formattaOre(n.fasi[1])}</strong></div><div><span>REM</span><strong>${S.formattaOre(n.fasi[2])}</strong></div>` : ''}
      ${n.sv ? html`<div><span>Sveglio</span><strong>${Math.round(n.sv)} min</strong></div>` : ''}
      ${n.bpm ? html`<div><span>Battito</span><strong>${Math.round(n.bpm)}</strong></div>` : ''}
      ${n.hrv ? html`<div><span>HRV</span><strong>${Math.round(n.hrv)} ms</strong></div>` : ''}
    </div>`;
}

// Le 7 notti fino all'ultimo dato; dove manca la registrazione c'è un trattino
function settimana(fine) {
  const per = new Map(S.ultimeNotti(7).map((n) => [n.g, n]));
  return html`<div class="so-sette">${[6, 5, 4, 3, 2, 1, 0].map((k) => {
    const giorno = S.spostaGiorno(fine, -k), n = per.get(giorno);
    return html`<div><span class="so-ore">${n ? S.formattaOre(n.min).replace('h ', ':') : '–'}</span><i style="--h:${n ? Math.min(1, n.min / 600).toFixed(3) : 0}" class="${n && n.min < S.CORTA ? 'corta' : ''}"></i><span>${g(giorno, { weekday: 'short' })}</span></div>`;
  })}</div>`;
}

const media = (lista, f) => { const v = lista.filter((n) => f(n) !== undefined && f(n) !== null).map(f); return v.length >= S.MIN_RIFERIMENTO ? S.media(v) : null; };
function tendenze(fine) {
  const ora60 = S.ultimeNotti(60), prima = S.notti().filter((n) => n.g > S.spostaGiorno(fine, -150) && n.g <= S.spostaGiorno(fine, -90));
  const intero = (x, u) => `${Math.round(x)}${u}`;
  const righe = [
    ['Durata', (n) => n.min, S.formattaOre],
    ['Profondo', (n) => (conFasi(n) ? n.fasi[1] : null), S.formattaOre],
    ['REM', (n) => (conFasi(n) ? n.fasi[2] : null), S.formattaOre],
    ['Risvegli', (n) => n.ri, (x) => x.toFixed(1).replace('.', ',')],
    ['Battito', (n) => n.bpm, (x) => intero(x, '')],
    ['HRV', (n) => n.hrv, (x) => intero(x, ' ms')],
  ];
  return html`<div class="plan-table so-tendenze">
    <div class="plan-row piano"><span></span><span>60 giorni</span><span>3 mesi prima</span></div>
    ${righe.map(([nome, f, fmt]) => { const a = media(ora60, f), b = media(prima, f); return html`<div class="plan-row"><span>${nome}</span><span>${a === null ? '–' : fmt(a)}</span><span class="muted">${b === null ? '–' : fmt(b)}</span></div>`; })}
  </div>
  <p class="muted small" style="margin:10px 0 0">Medie di ${ora60.length} notti contro ${prima.length}. Con meno di ${S.MIN_RIFERIMENTO} notti resta un trattino.</p>`;
}

// Ore medie per mese, solo mesi con abbastanza notti
function perMese(lista) {
  const m = new Map();
  for (const n of lista) { const k = n.g.slice(0, 7); if (!m.has(k)) m.set(k, []); m.get(k).push(n.min / 60); }
  return Array.from(m).filter(([, v]) => v.length >= 7).slice(-18).map(([k, v]) => ({ etichetta: formattaData(new Date(k + '-15T12:00:00'), { month: 'short', year: '2-digit' }), valore: S.media(v) }));
}

let quante = 14;
export function renderSonno(el) {
  if (!S.ci()) {
    el.innerHTML = html`<header class="page-head"><h1 class="page-title">Sonno</h1></header>
      <div class="card"><div class="empty"><h3>Ancora nessuna notte</h3><p>Le notti arrivano dall'export di Apple Salute, tramite la copia su GitHub.</p></div></div>`.toString();
    return;
  }
  const s = S.sonno(), fine = s.fine, tutte = S.tutte().reverse(), mesi = perMese(tutte.slice().reverse());
  const reg = S.regolarita(S.ultimeNotti(28));
  el.innerHTML = html`
    <header class="page-head"><h1 class="page-title">Sonno</h1></header>
    <p class="muted small" style="margin:-10px 0 14px">Dati fino al ${g(fine, { day: 'numeric', month: 'long' })}${S.vecchi(fine) ? ', serve un nuovo export' : ''}</p>

    <h2 class="section-title">Ultima notte</h2>
    <div class="card">${s.ultima ? dettaglio(s.ultima) : html`<p class="card-title">–</p><p class="card-sub">Notte del ${g(fine, { day: 'numeric', month: 'long' })} non registrata.</p>`}</div>

    <h2 class="section-title">Ultimi 7 giorni</h2>
    <div class="card">${settimana(fine)}
      <p class="card-sub" style="margin-top:12px">${s.media !== null ? `Media ${S.formattaOre(s.media)} su ${s.notti} notti registrate.` : `Dati insufficienti: ${s.notti} ${s.notti === 1 ? 'notte' : 'notti'} su 7. Per la media ne servono ${S.MIN_NOTTI}.`}</p></div>

    <h2 class="section-title">Regolarità</h2>
    <div class="card">${reg ? html`
      <div class="so-griglia">
        <div><span>Ti addormenti</span><strong>${S.formattaOra(reg.a.ora)}</strong><span>± ${Math.round(reg.a.scarto)} min</span></div>
        <div><span>Ti svegli</span><strong>${S.formattaOra(reg.b.ora)}</strong><span>± ${Math.round(reg.b.scarto)} min</span></div>
      </div>
      <p class="card-sub" style="margin-top:10px">Ultime 4 settimane, ${reg.notti} notti. ${Math.max(reg.a.scarto, reg.b.scarto) > S.IRREGOLARE ? 'Gli orari cambiano di oltre un\'ora.' : 'Orari abbastanza regolari: cambiano di meno di un\'ora.'}</p>` : html`<p class="card-sub">Servono almeno ${S.MIN_NOTTI} notti nelle ultime 4 settimane.</p>`}</div>

    <h2 class="section-title">Come sta cambiando</h2>
    <div class="card">${tendenze(fine)}</div>

    ${mesi.length > 1 ? html`<h2 class="section-title">Ore per notte, mese per mese</h2>
    <div class="card">${raw(graficoLinea({ punti: mesi, altezza: 180, formatoY: (v) => S.formattaOre(v * 60), maxEtichette: 4 }))}
      <p class="card-sub">Apple Watch, e Whoop dove il Watch non c'era. Solo mesi con almeno 7 notti.</p></div>` : ''}

    <h2 class="section-title">Tutte le notti</h2>
    <div class="list">${tutte.slice(0, quante).map((n) => html`
      <button type="button" class="list-item" data-g="${n.g}">
        <span class="li-body"><div class="li-title">${g(n.g, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</div><div class="li-sub">${ora(n.a)}-${ora(n.b)} · ${FONTE[n.f]}</div></span>
        <span class="li-right">${S.formattaOre(n.min)}</span>
      </button>`)}</div>
    ${tutte.length > quante ? html`<button type="button" class="btn block" id="btn-altre" style="margin-top:12px">Mostra altre notti</button>` : ''}
  `.toString();
  el.querySelectorAll('[data-g]').forEach((b) => {
    b.onclick = () => {
      const n = tutte.find((x) => x.g === b.dataset.g);
      mostraFoglio({ titolo: g(n.g, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), corpoHtml: dettaglio(n).toString() + html`<p class="card-sub" style="margin-top:12px">Registrata con ${FONTE[n.f]}.${n.f === 'whoop' && n.hrv ? ' L\'HRV di Whoop è un\'altra misura: non si confronta con quello del Watch.' : ''}</p>` });
    };
  });
  const altre = el.querySelector('#btn-altre');
  if (altre) altre.onclick = () => { quante += 60; const y = window.scrollY; renderSonno(el); window.scrollTo(0, y); };
}
