// Costanza settimanale, traguardi e pagella di fine allenamento.
import * as A from './allenamenti.js';
import { impostazioni } from './store.js';
import { fase } from './progressione.js';
import { nomeEsercizio } from './dati.js';

const num = (x) => Number(String(x ?? '').replace(',', '.'));

// ---- Costanza ----
export function obiettivoSettimana() { return Number(impostazioni().obiettivoSettimana) || 4; }

// Settimane consecutive con l'obiettivo centrato. La settimana in corso conta solo se è già
// centrata: finché è aperta non rompe la serie.
export function settimaneDiFila(lista = A.tutti()) {
  const ob = obiettivoSettimana();
  const conta = new Map();
  for (const a of lista) {
    const k = A.inizioSettimana(new Date(a.inizio)).getTime();
    conta.set(k, (conta.get(k) || 0) + 1);
  }
  const giorno = 7 * 86400000;
  let k = A.inizioSettimana().getTime();
  let n = 0;
  if ((conta.get(k) || 0) >= ob) n++;
  for (k -= giorno; (conta.get(k) || 0) >= ob; k -= giorno) n++;
  return n;
}
export function allenamentiQuestaSettimana(lista = A.tutti()) {
  const da = A.inizioSettimana().getTime();
  return lista.filter((a) => new Date(a.inizio).getTime() >= da).length;
}

// ---- Traguardi ----
// Ogni traguardo preso sa dove è stato preso: l'allenamento (e per i carichi la serie)
// con cui hai superato la soglia. I gruppi "Nel <anno>" ripartono da zero ogni 1° gennaio.
const fmtT = (n) => n.toLocaleString('it-IT');
const GRUPPI = [
  { id: 'all', nome: 'Allenamenti', soglie: [10, 25, 50, 100, 150, 200, 250, 300, 400, 500], testo: (n) => `${n} allenamenti` },
  { id: 'ton', nome: 'Tonnellate sollevate', soglie: [50, 100, 250, 500, 1000, 1500, 2000, 3000], testo: (n) => `${fmtT(n)} tonnellate` },
  { id: 'fila', nome: 'Settimane di fila', soglie: [2, 4, 8, 12, 26, 52], testo: (n) => `${n} settimane di fila` },
  { id: 'kg', nome: 'Carico su un esercizio', soglie: [100, 150, 200, 250, 300], testo: (n) => `Primo ${n} kg` },
];
const GRUPPI_ANNO = [
  { id: 'anno-all', nome: 'Allenamenti nel {anno}', soglie: [25, 50, 75, 100, 125, 150, 175, 200], testo: (n) => `${n} allenamenti` },
  { id: 'anno-ton', nome: 'Tonnellate nel {anno}', soglie: [100, 250, 500, 750, 1000, 1500], testo: (n) => `${fmtT(n)} tonnellate` },
];

const dalPrimo = (lista) => lista.slice().sort((a, b) => new Date(a.inizio) - new Date(b.inizio));
const luogo = (a, riga = '') => ({ data: a.inizio, titolo: a.titolo || 'Allenamento', id: a.id, riga });

// Allenamento numero n (dal primo)
function nEsimo(crono, n) { return crono[n - 1] ? luogo(crono[n - 1]) : null; }
// Allenamento con cui il volume totale ha superato t tonnellate
function sogliaVolume(crono, t) {
  let v = 0;
  for (const a of crono) { v += A.statistiche(a).volume; if (v >= t * 1000) return luogo(a); }
  return null;
}
// Prima serie con almeno kg
function primoCarico(crono, kg) {
  for (const a of crono) for (const e of a.esercizi || []) for (const s of e.serie || []) {
    if (s.fatto && s.tipo !== 'W' && (num(s.kg) || 0) >= kg) return luogo(a, `${nomeEsercizio(e.exId, e.nome || e.exId)} · ${A.formattaKg(num(s.kg))} kg × ${s.reps}`);
  }
  return null;
}
// Settimana in cui la serie di settimane centrate ha raggiunto n
function settimanaFila(crono, n) {
  const ob = obiettivoSettimana(), giorno = 7 * 86400000;
  const conta = new Map();
  for (const a of crono) { const k = A.inizioSettimana(new Date(a.inizio)).getTime(); conta.set(k, (conta.get(k) || 0) + 1); }
  const chiavi = Array.from(conta.keys()).sort((x, y) => x - y);
  let fila = 0, ultimaCentrata = null;
  for (const k of chiavi) {
    if (conta.get(k) < ob) { fila = 0; continue; }
    fila = ultimaCentrata !== null && k - ultimaCentrata === giorno && fila ? fila + 1 : 1;
    ultimaCentrata = k;
    if (fila === n) {
      const ultimo = crono.filter((a) => A.inizioSettimana(new Date(a.inizio)).getTime() === k).pop();
      return luogo(ultimo, `Settimana dal ${new Date(k).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}`);
    }
  }
  return null;
}

function costruisci(g, valore, dove, anno = '') {
  const presi = g.soglie.filter((s) => valore >= s).map((s) => ({ id: `${g.id}${anno ? '-' + anno : ''}-${s}`, testo: g.testo(s), gruppo: g.id, soglia: s, dove: () => dove(s) }));
  const prossima = g.soglie.find((s) => valore < s);
  return {
    id: g.id, nome: g.nome.replace('{anno}', anno), valore, presi,
    prossimo: prossima ? { testo: g.testo(prossima), progresso: Math.max(0, Math.min(1, valore / prossima)), manca: prossima - valore } : null,
  };
}

// Per ogni gruppo: i traguardi presi (con dove) e il prossimo, con quanto manca
export function traguardi(extra = null) {
  const lista = extra ? [extra, ...A.tutti().filter((a) => a.id !== extra.id)] : A.tutti();
  const crono = dalPrimo(lista);
  let volume = 0, kgMax = 0;
  for (const a of crono) {
    volume += A.statistiche(a).volume;
    for (const e of a.esercizi || []) for (const s of e.serie || []) if (s.fatto && s.tipo !== 'W') kgMax = Math.max(kgMax, num(s.kg) || 0);
  }
  const anno = new Date().getFullYear();
  const cronoAnno = crono.filter((a) => new Date(a.inizio).getFullYear() === anno);
  const volAnno = cronoAnno.reduce((m, a) => m + A.statistiche(a).volume, 0);
  const [gAll, gTon, gFila, gKg] = GRUPPI;
  const [yAll, yTon] = GRUPPI_ANNO;
  return [
    costruisci(yAll, cronoAnno.length, (s) => nEsimo(cronoAnno, s), anno),
    costruisci(yTon, Math.floor(volAnno / 1000), (s) => sogliaVolume(cronoAnno, s), anno),
    costruisci(gAll, crono.length, (s) => nEsimo(crono, s)),
    costruisci(gTon, Math.floor(volume / 1000), (s) => sogliaVolume(crono, s)),
    costruisci(gFila, settimaneDiFila(lista), (s) => settimanaFila(crono, s)),
    costruisci(gKg, kgMax, (s) => primoCarico(crono, s)),
  ];
}
const idPresi = (t) => new Set(t.flatMap((g) => g.presi.map((p) => p.id)));

// ---- Pagella ----
// Confronta l'allenamento con la volta precedente di ogni esercizio.
export function pagella(w) {
  const f = fase();
  let progressione = 0, tenuti = 0, totali = 0, record = 0;
  for (const e of w.esercizi || []) {
    const fatte = (e.serie || []).filter((s) => s.fatto && s.tipo !== 'W' && num(s.reps) > 0);
    record += fatte.filter((s) => s.pr).length;
    if (!fatte.length) continue;
    const prev = A.precedente(e.exId, w.id);
    if (!prev) continue;
    const prima = prev.serie.filter((s) => (s.tipo || 'N') !== 'W' && num(s.reps) > 0);
    if (!prima.length) continue;
    totali++;
    const top = Math.max(...fatte.map((s) => num(s.kg) || 0));
    const topP = Math.max(...prima.map((s) => num(s.kg) || 0));
    const repsA = (arr, kg) => arr.filter((s) => Math.abs((num(s.kg) || 0) - kg) < 0.001).reduce((m, s) => m + num(s.reps), 0);
    if (top > topP + 0.001 || (Math.abs(top - topP) < 0.001 && repsA(fatte, top) > repsA(prima, top))) progressione++;
    else if (top >= topP - 0.001 || (f === 'definizione' && top >= topP * 0.95)) tenuti++;
  }
  // volume rispetto all'ultima volta dello stesso giorno della scheda
  let volumePerc = null;
  const vol = A.statistiche({ ...w, fine: w.fine || new Date().toISOString() }).volume;
  if (w.giornoId) {
    const ultimo = A.tutti().find((a) => a.id !== w.id && a.giornoId === w.giornoId);
    if (ultimo) { const v = A.statistiche(ultimo).volume; if (v) volumePerc = Math.round(((vol - v) / v) * 100); }
  }
  // traguardi sbloccati da questo allenamento
  const prima = idPresi(traguardi());
  const dopo = traguardi({ ...w, fine: w.fine || new Date().toISOString(), esercizi: (w.esercizi || []).map((e) => ({ ...e, serie: (e.serie || []).filter((s) => s.fatto) })) });
  const nuovi = dopo.flatMap((g) => g.presi).filter((p) => !prima.has(p.id));
  return { fase: f, progressione, tenuti, totali, record, volume: vol, volumePerc, nuovi };
}
