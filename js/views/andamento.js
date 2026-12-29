// Schermate Sonno, Recupero e Forza, aperte dagli anelli della Home. Stile di Apple Salute:
// in alto si passa dall'una all'altra, poi un anello grande, una frase e i numeri.
import { html, raw, icone, formattaData } from '../ui.js';
import { vai, indietro } from '../router.js';
import * as A from '../allenamenti.js';
import * as M from '../misure.js';
import * as S from '../salute.js';
import { forza, settimane, peso } from '../andamento.js';
import { fase } from '../progressione.js';
import { COLORI as C, anelloGrosso, cresce, arrivo, disegnoDi, inFila, gradiDaZ, entra, siMuove } from '../anelli.js';

const n1 = (x) => x.toFixed(1);
const perc = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(1).replace('.', ',')}%`;
const kg = (x) => A.formattaKg(Math.round(x * 10) / 10);
const giorno = (g) => formattaData(S.aData(g), { day: 'numeric', month: 'long' });
const lettera = (g) => 'DLMMGVS'[S.aData(g).getDay()];
const ora = (iso) => iso.slice(11, 16);
const corte = (min) => S.formattaOre(min).replace('h ', ':');
const intero = (x) => String(Math.round(x));
const VUOTO = [[0, 360, C.grigio]];
const SERVE_EXPORT = `Più di ${S.VECCHI} giorni senza dati nuovi: serve un export di Salute.`;

// ---- Pezzi comuni ----
const testo = (x, y, t, a = 'middle', c = '') => `<text x="${n1(x)}" y="${n1(y)}" text-anchor="${a}" class="an-t ${c}">${t}</text>`;
const griglia = (voci) => html`<div class="an-griglia" data-entra>${voci.map(([nome, valore, sub]) => html`<div><span>${nome}</span><strong>${valore}</strong>${sub ? html`<small>${sub}</small>` : ''}</div>`)}</div>`;
const legenda = (voci) => html`<div>${voci.map(([nome, colore, valore]) => html`<div><span><i style="background:${colore}"></i>${nome}</span><b>${valore}</b></div>`)}</div>`;
const titolo = (t, sub = '') => html`<h2 class="an-h" data-entra>${t}</h2>${sub ? html`<p class="an-sp" data-entra>${sub}</p>` : ''}`;
const solito = (z, u = '') => (z ? `Di solito ${Math.round(z.da)}–${Math.round(z.a)}${u}` : '');

// Una linea notte per notte: numero sopra ogni punto, riga tratteggiata sul solito, puntini dove manca una notte
function linea(valori, media) {
  const v = valori.map((q) => q.v).filter(Boolean);
  if (!v.length) return html`<p class="an-sp">Nessuna notte registrata in questi 7 giorni.</p>`;
  const tutti = media ? v.concat(media) : v, min = Math.min(...tutti), max = Math.max(...tutti);
  const y = (q) => (max === min ? 62 : 88 - (52 * (q - min)) / (max - min)), x = (i) => 18 + i * 46;
  const p = valori.map((q, i) => (q.v ? { x: x(i), y: y(q.v), i, v: q.v } : null)).filter(Boolean);
  let c = '';
  if (media) c += `<line x1="0" x2="350" y1="${n1(y(media))}" y2="${n1(y(media))}" class="an-solito"/>${testo(350, y(media) - 7, 'solito', 'end')}${testo(350, y(media) + 16, Math.round(media), 'end')}`;
  let l = '';
  p.slice(1).forEach((b, k) => { const a = p[k]; l += `<line x1="${a.x}" y1="${n1(a.y)}" x2="${b.x}" y2="${n1(b.y)}" class="an-linea ${b.i - a.i > 1 ? 'salto' : ''}"/>`; });
  p.forEach((q) => { const u = q.i === valori.length - 1; l += `<circle cx="${q.x}" cy="${n1(q.y)}" r="${u ? 8 : 5.5}" class="an-punto"/><text x="${q.x}" y="${n1(q.y - 14)}" text-anchor="middle" class="an-num ${u ? 'ora' : ''}">${Math.round(q.v)}</text>`; });
  valori.forEach((q, i) => { c += testo(x(i), 124, lettera(q.g), 'middle', i === valori.length - 1 ? 'ora' : ''); });
  return raw(`<svg class="an-graf" viewBox="0 0 350 130" aria-hidden="true">${c}<g data-disegna="linea">${l}</g></svg>`);
}

// ---- Sonno ----
function sonno({ s, fine, vecchi, n }) {
  const u = !vecchi && s ? s.ultima : null;
  if (!u) {
    return { anello: { fondo: VUOTO }, centro: ['--', ''], breve: '--',
      titolo: vecchi || !s ? 'Nessun dato recente' : 'Notte non registrata',
      sub: vecchi ? SERVE_EXPORT : s ? `Manca la notte del ${giorno(fine)}.` : 'Le notti arrivano da Apple Salute.', corpo: s && !vecchi ? sette(fine, s) : '' };
  }
  const fasi = u.fasi && u.fasi.length === 3 ? u.fasi : null;
  const reg = S.regolarita(S.ultimeNotti(28));
  return {
    anello: { sopra: fasi ? inFila([[fasi[0], C.oro], [fasi[1], C.scuro], [fasi[2], C.chiaro]]) : [[0, 360, C.oro]] },
    centro: [corte(u.min), 'dormito'], breve: S.formattaOre(u.min),
    titolo: u.min < S.CORTA ? 'Notte corta' : `Hai dormito ${S.formattaOre(u.min)}`,
    sub: `Notte del ${giorno(fine)}, dalle ${ora(u.a)} alle ${ora(u.b)}. ${s.media !== null ? `In media dormi ${S.formattaOre(s.media)}.` : `Con ${S.MIN_NOTTI} notti su 7 vedrai anche la media.`}`,
    corpo: html`${fasi ? html`<div class="an-doppio" data-entra>${legenda([['Sveglio', '#8e8e93', S.formattaOre(u.sv || 0)], ['REM', C.chiaro, S.formattaOre(fasi[2])], ['Leggero', C.oro, S.formattaOre(fasi[0])], ['Profondo', C.scuro, S.formattaOre(fasi[1])]])}${raw(notte(u))}</div>` : ''}
      ${griglia([['Inizio sonno', ora(u.a), reg ? `Di solito ${S.formattaOra(reg.a.ora)}` : ''], ['Risveglio', ora(u.b), reg ? `Di solito ${S.formattaOra(reg.b.ora)}` : ''], ['HRV', u.hrv ? `${Math.round(u.hrv)} ms` : '--', solito(n && n.hrv)], ['Battito nel sonno', u.bpm ? intero(u.bpm) : '--', solito(n && n.bpm)]])}
      ${sette(fine, s)}`,
  };
}
// Le fasi dall'inizio alla fine della notte: in alto la veglia, in basso il sonno profondo
function notte(u) {
  if (!u.tr || !u.tr.length) return '';
  const RIGA = { 0: 0, 3: 1, 1: 2, 4: 2, 2: 3 }, COL = ['#8e8e93', C.chiaro, C.oro, C.scuro], tot = u.tr.reduce((m, [, min]) => m + min, 0);
  let t = 0, prima = null, o = '';
  for (const [f, min] of u.tr) {
    const r = RIGA[f] ?? 2, x = (t / tot) * 160, w = Math.max(2, (min / tot) * 160), y = r * 30 + 7;
    if (prima !== null) o += `<line x1="${n1(x)}" x2="${n1(x)}" y1="${prima + 8}" y2="${y + 8}" stroke="#5c5138" stroke-width="1.5"/>`;
    o += `<rect x="${n1(x)}" y="${y}" width="${n1(w)}" height="16" rx="${n1(Math.min(4, w / 2))}" fill="${COL[r]}"/>`;
    prima = y; t += min;
  }
  return `<svg viewBox="0 0 160 120" width="160" aria-hidden="true"><g data-disegna="linea">${o}</g></svg>`;
}
function sette(fine, s) {
  const v = S.perGiorno(7, 'min', fine), max = Math.max(480, ...v.map((q) => q.v || 0)), y = (m) => 112 - (84 * m) / max;
  const barre = v.map((q, i) => { const x = 25 + i * 50, u = i === 6 ? 'ora' : '';
    return `${q.v ? `<rect data-barra x="${x - 7}" y="${n1(y(q.v))}" width="14" height="${n1(112 - y(q.v))}" rx="7" class="an-barra ${u}"/><text x="${x}" y="${n1(y(q.v) - 9)}" text-anchor="middle" class="an-num piccolo ${u}">${corte(q.v)}</text>` : `<circle cx="${x}" cy="109" r="2.5" fill="#6b6b70"/>`}${testo(x, 134, lettera(q.g), 'middle', u)}`; }).join('');
  return html`${titolo('Ultime 7 notti', s.media !== null ? `Media ${S.formattaOre(s.media)} su ${s.notti} notti. La riga è a 8 ore` : `${s.notti} notti su 7, per la media ne servono ${S.MIN_NOTTI}. La riga è a 8 ore`)}
    ${raw(`<svg class="an-graf" viewBox="0 0 350 140" aria-hidden="true"><line x1="0" x2="350" y1="${n1(y(480))}" y2="${n1(y(480))}" class="an-solito"/><g data-disegna="Y">${barre}</g></svg>`)}
    <button type="button" class="btn block an-altro" data-vai="/sonno">Tutte le notti</button>`;
}

// ---- Recupero ----
function recupero({ r, fine, vecchi, n }) {
  const grafici = !fine || vecchi ? '' : html`${titolo('HRV, ultime 7 notti', 'Di solito, più è alto meglio è')}${linea(S.perGiorno(7, 'hrv', fine), n && n.hrv.m)}
    ${titolo('Battito, ultime 7 notti', 'Di solito, più è basso meglio è')}${linea(S.perGiorno(7, 'bpm', fine), n && n.bpm.m)}
    <p class="an-nota">Dati al ${giorno(fine)}, solo dall'Apple Watch. Ti avviso solo se l'HRV scende e il battito sale insieme: una notte storta non basta.</p>`;
  const numeri = griglia([['HRV', r.hrv && !vecchi ? `${Math.round(r.hrv.ora)} ms` : '--', solito(n && n.hrv)], ['Battito nel sonno', r.bpm && !vecchi ? intero(r.bpm.ora) : '--', solito(n && n.bpm)]]);
  if (vecchi || !fine) return { anello: { fondo: VUOTO }, centro: ['--', ''], breve: '--', titolo: 'Nessun dato recente', sub: vecchi ? SERVE_EXPORT : 'Le notti arrivano da Apple Salute.', corpo: '' };
  if (!r.hrv) {
    const imparo = r.stato === 'imparo', fatte = imparo ? r.riferimento : r.notti, servono = imparo ? S.MIN_RIFERIMENTO : S.MIN_NOTTI, passo = 360 / servono, pezzi = Array.from({ length: servono }, (_, i) => [i * passo, (i + 1) * passo, i < fatte ? C.oro : C.grigio]);
    const mancano = servono - fatte;
    return { anello: { fondo: pezzi.slice(fatte), sopra: pezzi.slice(0, fatte) }, centro: [`${fatte}/${servono}`, 'notti raccolte'], breve: imparo ? 'Sto imparando' : 'In raccolta',
      titolo: imparo ? 'Sto imparando i tuoi valori' : 'Ancora poche notti', sub: `Dormi con l'orologio ${mancano === 1 ? 'un\'altra notte' : `altre ${mancano} notti`} e ti dico come stai recuperando.`, corpo: html`${numeri}${grafici}` };
  }
  const sotto = r.stato === 'sotto';
  return { anello: { fondo: [[60, 180, '#58585c'], [180, 300, '#58585c']], sopra: [[-60, 60, C.oro]], gradi: gradiDaZ(r.hrv.z, S.SOGLIA) },
    centro: [intero(r.hrv.ora), `HRV, media di ${r.notti} notti`], breve: sotto ? 'Sotto la norma' : 'Nella norma',
    titolo: sotto ? 'Sotto il tuo solito' : 'Tutto nella norma',
    sub: sotto ? 'HRV più basso e battito più alto insieme. Possibili motivi: poco sonno, alcol, malattia.' : 'La parte oro è il tuo solito, il pallino sei tu negli ultimi 7 giorni.',
    corpo: html`${numeri}${grafici}` };
}

// ---- Forza ----
function pesoInBreve() {
  const p = peso(), u = M.ultimi().peso;
  if (u === undefined) return '';
  const t = p.stato === 'insufficienti' ? `Ultimo ${A.formattaKg(A.num(u))} kg. Per l'andamento servono ${p.servono} pesate ogni 2 settimane: ${p.pesate} nelle ultime due, ${p.prima} nelle due prima.`
    : `Media ${kg(p.kg)} kg, ${perc(p.perc)} a settimana: ${{ dentro: 'al ritmo giusto', sopra: 'sopra il ritmo', sotto: 'sotto il ritmo' }[p.stato]} per la ${fase() === 'definizione' ? 'definizione' : 'massa'}.`;
  return titolo('Peso', t);
}
function laForza({ f }) {
  if (f.stato === 'insufficienti') return { anello: { fondo: VUOTO }, centro: ['--', ''], breve: '--', titolo: 'Ancora pochi dati', sub: 'Servono almeno 3 esercizi fatti due volte in ciascuno degli ultimi due mesi.', corpo: pesoInBreve() };
  const v = settimane(f.esercizi), pieni = v.filter((x) => x !== null), min = Math.min(0, ...pieni), max = Math.max(0, ...pieni), y = (q) => 84 - (72 * (q - min)) / (max - min || 1);
  const p = v.map((q, i) => (q === null ? null : [4 + i * 21, y(q)])).filter(Boolean), u = p[p.length - 1];
  const graf = u ? `<svg viewBox="0 0 160 112" width="160" aria-hidden="true"><line x1="0" x2="160" y1="${n1(y(0))}" y2="${n1(y(0))}" class="an-solito"/><g data-disegna="linea"><path d="${p.map((q, i) => `${i ? 'L' : 'M'}${n1(q[0])},${n1(q[1])}`).join('')}" class="an-linea"/><circle cx="${n1(u[0])}" cy="${n1(u[1])}" r="7" class="an-punto"/></g>${testo(0, 108, '8 sett. fa', 'start')}${testo(160, 108, 'ora', 'end', 'ora')}</svg>` : '';
  const largo = Math.max(1, ...f.esercizi.map((x) => Math.abs(x.perc))), COL = { su: C.oro, stabile: C.chiaro, giu: C.spento };
  return { anello: { sopra: inFila([[f.n.su, C.oro], [f.n.stabile, C.chiaro], [f.n.giu, C.spento]]) },
    centro: [perc(f.perc), 'in un mese'], breve: perc(f.perc),
    titolo: { su: 'Forza in salita', stabile: 'Forza stabile', giu: 'Forza in calo' }[f.stato],
    sub: `${f.n.su} esercizi su ${f.esercizi.length} salgono rispetto a un mese fa.`,
    corpo: html`<div class="an-doppio" data-entra>${legenda([['In salita', C.oro, f.n.su], ['Stabili', C.chiaro, f.n.stabile], ['In calo', C.spento, f.n.giu]])}${raw(graf)}</div>
      ${titolo('Esercizi')}
      <div class="an-esercizi" data-disegna="X">${f.esercizi.map((x) => html`<div><span>${x.nome}</span><b>${perc(x.perc)}</b><u><s data-barra style="width:${n1(Math.max(2, (Math.abs(x.perc) / largo) * 100))}%;background:${COL[x.verso]}"></s></u></div>`)}</div>
      <p class="an-nota">Massimale stimato: ultime 4 settimane contro le 4 prima. Entro il 2,5% è stabile. Contano gli esercizi con almeno 2 sedute in ciascun periodo, e il numero grande è quello di mezzo.</p>
      ${pesoInBreve()}` };
}

const PAGINE = { sonno: ['Sonno', sonno], recupero: ['Recupero', recupero], forza: ['Forza', laForza] };
export function renderAndamento(el, { quale }) {
  if (!PAGINE[quale]) { vai('/home', { sostituisci: true }); return undefined; }
  const fine = S.finoA(), dati = { fine, vecchi: S.vecchi(fine), r: S.recupero(fine), s: S.sonno(fine), n: S.norma(fine), f: forza() };
  const tutte = Object.fromEntries(Object.entries(PAGINE).map(([k, [, fai]]) => [k, fai(dati)])), p = tutte[quale];
  el.innerHTML = html`<div class="an">
    <div class="an-barra-su">
      <button type="button" class="an-indietro" aria-label="Indietro">${raw(icone.indietro)}</button>
      <div class="an-chips">${Object.entries(PAGINE).map(([k, [nome]]) => html`<button type="button" class="an-chip" data-pagina="${k}" ${raw(k === quale ? 'aria-current="page"' : '')}>${raw(anelloGrosso(tutte[k].anello, 34, 7))}<span><small>${nome}</small><b>${tutte[k].breve}</b></span></button>`)}</div>
    </div>
    <div class="an-anello">${raw(anelloGrosso(p.anello))}<div class="an-centro"><b class="${p.centro[0].length > 4 ? 'lungo' : ''}">${p.centro[0]}</b>${p.centro[1] ? html`<small>${p.centro[1]}</small>` : ''}</div></div>
    <h1 class="an-titolo" data-entra>${p.titolo}</h1>
    <p class="an-sub" data-entra>${p.sub}</p>
    ${p.corpo}
  </div>`.toString();
  el.querySelector('.an-indietro').onclick = () => indietro('/home');
  el.querySelectorAll('[data-pagina]').forEach((b) => { b.onclick = () => { if (b.dataset.pagina !== quale) vai(`/andamento/${b.dataset.pagina}`, { sostituisci: true }); }; });
  el.querySelectorAll('[data-vai]').forEach((b) => { b.onclick = () => vai(b.dataset.vai); });
  const su = el.querySelector('.an-chips'), scelta = el.querySelector('.an-chip[aria-current]');
  su.scrollLeft = scelta.offsetLeft + scelta.offsetWidth / 2 - su.clientWidth / 2;
  const anello = el.querySelector('.an-anello svg'), numero = el.querySelector('.an-centro'), da = arrivo.da;
  disegnoDi.set(anello, p.anello);
  if (!siMuove()) return undefined;
  const ferma = [entra(el, da ? 300 : 160)];
  if (da) {
    ferma.push(cresce(anello, p.anello, da));
    su.parentElement.animate([{ opacity: 0, transform: 'translateY(-20px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 200, easing: 'ease-out', fill: 'backwards' });
  } else anello.animate([{ transform: 'scale(.82)', opacity: 0.2 }, { transform: 'scale(1.03)', opacity: 1, offset: 0.65 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'ease-out' });
  numero.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: da ? 260 : 80, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  return () => ferma.forEach((x) => x());
}
