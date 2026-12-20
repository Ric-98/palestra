// Costanza settimanale, traguardi e pagella di fine allenamento.
import * as A from './allenamenti.js';
import { impostazioni } from './store.js';
import { fase } from './progressione.js';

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
const GRUPPI = [
  { id: 'all', nome: 'Allenamenti', soglie: [10, 25, 50, 100, 150, 200, 250, 300, 400, 500], testo: (n) => `${n} allenamenti` },
  { id: 'ton', nome: 'Tonnellate sollevate', soglie: [50, 100, 250, 500, 1000, 1500, 2000, 3000], testo: (n) => `${n.toLocaleString('it-IT')} tonnellate` },
  { id: 'fila', nome: 'Settimane di fila', soglie: [2, 4, 8, 12, 26, 52], testo: (n) => `${n} settimane di fila` },
  { id: 'kg', nome: 'Carico su un esercizio', soglie: [100, 150, 200, 250, 300], testo: (n) => `Primo ${n} kg` },
];

function misure(lista) {
  let volume = 0, kgMax = 0;
  for (const a of lista) {
    volume += A.statistiche(a).volume;
    for (const e of a.esercizi || []) for (const s of e.serie || []) if (s.fatto && s.tipo !== 'W') kgMax = Math.max(kgMax, num(s.kg) || 0);
  }
  return { all: lista.length, ton: Math.floor(volume / 1000), fila: settimaneDiFila(lista), kg: kgMax };
}

// Per ogni gruppo: i traguardi presi e il prossimo, con quanto manca
export function traguardi(extra = null) {
  const lista = extra ? [extra, ...A.tutti().filter((a) => a.id !== extra.id)] : A.tutti();
  const m = misure(lista);
  return GRUPPI.map((g) => {
    const valore = m[g.id];
    const presi = g.soglie.filter((s) => valore >= s).map((s) => ({ id: `${g.id}-${s}`, testo: g.testo(s) }));
    const prossima = g.soglie.find((s) => valore < s);
    return {
      id: g.id, nome: g.nome, valore, presi,
      prossimo: prossima ? { testo: g.testo(prossima), progresso: Math.max(0, Math.min(1, valore / prossima)) } : null,
    };
  });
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
