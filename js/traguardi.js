// Costanza settimanale, traguardi e pagella di fine allenamento.
import * as A from './allenamenti.js';
import { impostazioni } from './store.js';
import { fase } from './progressione.js';
import { nomeEsercizio } from './dati.js';

const { num } = A;

// ---- Costanza ----
// Dal 28.12.2026 l'obiettivo è 5: quattro allenamenti in palestra e una corsa, che conta come gli
// altri. Le settimane prima restano giudicate con la regola di allora: 4, solo pesi.
const DAL_5 = new Date(2026, 11, 28).getTime();
export function obiettivoSettimana(settimana = Date.now()) {
  return settimana < DAL_5 ? 4 : Number(impostazioni().obiettivoSettimana) || 5;
}
// Quanti allenamenti contano per l'obiettivo, settimana per settimana (chiave: il lunedì)
function perObiettivo(lista) {
  const conta = new Map();
  for (const a of lista) {
    const k = A.inizioSettimana(new Date(a.inizio)).getTime();
    if (A.eCorsa(a) && k < DAL_5) continue;
    conta.set(k, (conta.get(k) || 0) + 1);
  }
  return conta;
}
const settimanaPrima = (k) => { const d = new Date(k); d.setDate(d.getDate() - 7); return d.getTime(); };

// Settimane consecutive con l'obiettivo centrato. La settimana in corso conta solo se è già
// centrata: finché è aperta non rompe la serie.
export function settimaneDiFila(lista = A.tutti(), al = new Date()) {
  const conta = perObiettivo(lista);
  const centrata = (k) => (conta.get(k) || 0) >= obiettivoSettimana(k);
  let k = A.inizioSettimana(al).getTime();
  let n = centrata(k) ? 1 : 0;
  for (k = settimanaPrima(k); centrata(k); k = settimanaPrima(k)) n++;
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
function settimanaFila(lista, n) {
  const conta = perObiettivo(lista);
  let fila = 0, ultimaCentrata = null;
  for (const k of Array.from(conta.keys()).sort((x, y) => x - y)) {
    if (conta.get(k) < obiettivoSettimana(k)) { fila = 0; continue; }
    fila = ultimaCentrata !== null && settimanaPrima(k) === ultimaCentrata && fila ? fila + 1 : 1;
    ultimaCentrata = k;
    if (fila === n) {
      const ultimo = dalPrimo(lista).filter((a) => A.inizioSettimana(new Date(a.inizio)).getTime() === k).pop();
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
    prossimo: prossima ? { soglia: prossima, testo: g.testo(prossima), progresso: Math.max(0, Math.min(1, valore / prossima)), manca: prossima - valore } : null,
  };
}

// Per ogni gruppo: i traguardi presi (con dove) e il prossimo, con quanto manca.
// Le corse contano solo per le settimane di fila, come nell'obiettivo; il resto guarda ai pesi.
export function traguardi(lista = A.tutti(), al = new Date()) {
  const crono = dalPrimo(lista).filter((a) => !A.eCorsa(a));
  let volume = 0, kgMax = 0;
  for (const a of crono) {
    volume += A.statistiche(a).volume;
    for (const e of a.esercizi || []) for (const s of e.serie || []) if (s.fatto && s.tipo !== 'W') kgMax = Math.max(kgMax, num(s.kg) || 0);
  }
  const anno = al.getFullYear();
  const cronoAnno = crono.filter((a) => new Date(a.inizio).getFullYear() === anno);
  const volAnno = cronoAnno.reduce((m, a) => m + A.statistiche(a).volume, 0);
  const [gAll, gTon, gFila, gKg] = GRUPPI;
  const [yAll, yTon] = GRUPPI_ANNO;
  return [
    costruisci(yAll, cronoAnno.length, (s) => nEsimo(cronoAnno, s), anno),
    costruisci(yTon, Math.floor(volAnno / 1000), (s) => sogliaVolume(cronoAnno, s), anno),
    costruisci(gAll, crono.length, (s) => nEsimo(crono, s)),
    costruisci(gTon, Math.floor(volume / 1000), (s) => sogliaVolume(crono, s)),
    costruisci(gFila, settimaneDiFila(lista, al), (s) => settimanaFila(lista, s)),
    costruisci(gKg, kgMax, (s) => primoCarico(crono, s)),
  ];
}
const idPresi = (t) => new Set(t.flatMap((g) => g.presi.map((p) => p.id)));

// ---- Pagella ----
// Confronta un allenamento salvato con la volta precedente di ogni esercizio. Guarda solo a
// quello che c'era prima, quindi si può rileggere anche mesi dopo e dice le stesse cose.
export function pagella(w) {
  const f = w.fase || fase();
  const al = new Date(w.inizio);
  let progressione = 0, tenuti = 0, totali = 0, record = 0;
  for (const e of w.esercizi || []) {
    const fatte = (e.serie || []).filter((s) => s.fatto && s.tipo !== 'W' && num(s.reps) > 0);
    record += fatte.filter((s) => s.pr).length;
    if (!fatte.length) continue;
    const prev = A.precedente(e.exId, w.id, w.inizio);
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
  const st = A.statistiche(w);
  const vol = st.volume;
  if (w.giornoId) {
    const ultimo = A.soloPesi().find((a) => a.id !== w.id && a.giornoId === w.giornoId && new Date(a.inizio) < al);
    if (ultimo) { const v = A.statistiche(ultimo).volume; if (v) volumePerc = Math.round(((vol - v) / v) * 100); }
  }
  // traguardi sbloccati da questo allenamento
  const vecchi = A.tutti().filter((a) => a.id !== w.id && new Date(a.inizio) < al);
  const prima = idPresi(traguardi(vecchi, al));
  const nuovi = traguardi([w, ...vecchi], al).flatMap((g) => g.presi).filter((p) => !prima.has(p.id));
  // quota di serie fatte su quelle previste (le non spuntate non si salvano, resta il numero)
  const completate = st.serie / (st.serie + (w.serieSaltate || 0) || 1);
  return { fase: f, progressione, tenuti, totali, record, volumePerc, nuovi, completate };
}
