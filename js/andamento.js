// Cosa dice la Home: forza, peso, settimana e la frase del giorno.
// Regole dalla ricerca di dicembre 2026. La frase è scritta da regole fisse: dice cosa fare e
// perché, non dà voti.
import * as A from './allenamenti.js';
import * as M from './misure.js';
import * as S from './salute.js';
import { fase } from './progressione.js';

const GIORNO = 86400000;
const { num } = A;
const STABILE = 2.5; // per cento
const MIN_PESATE = 4; // in ciascun blocco di 2 settimane; scelta nostra, non degli studi
const MIN_NOTTI_ORARI = 7; // nelle ultime 4 settimane, per parlare di orari nella frase
const MIN_SEDUTE = 2; // per esercizio, in ciascun blocco di 4 settimane
const mediana = (a) => { const o = a.slice().sort((x, y) => x - y), k = o.length >> 1; return o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2; };

// Massimale stimato delle ultime 4 settimane contro le 4 prima, esercizio per esercizio.
// Il numero è la mediana: un esercizio solo non sposta il giudizio.
export function forza(al = new Date()) {
  const per = new Map();
  for (const a of A.soloPesi()) {
    const eta = (al - new Date(a.inizio)) / GIORNO;
    if (eta < 0 || eta >= 56) continue;
    for (const e of a.esercizi || []) {
      const rm = Math.max(0, ...(e.serie || []).filter((s) => s.fatto && s.tipo !== 'W' && num(s.reps) <= 15).map((s) => A.oneRm(num(s.kg), num(s.reps))));
      if (!rm) continue;
      if (!per.has(e.exId)) per.set(e.exId, { exId: e.exId, nome: A.nomeEsercizioLog(e), ora: [], prima: [] });
      per.get(e.exId)[eta < 28 ? 'ora' : 'prima'].push(rm);
    }
  }
  const esercizi = Array.from(per.values()).filter((x) => x.ora.length >= MIN_SEDUTE && x.prima.length >= MIN_SEDUTE)
    .map((x) => ({ exId: x.exId, nome: x.nome, perc: (S.media(x.ora) / S.media(x.prima) - 1) * 100 }))
    .sort((x, y) => y.perc - x.perc);
  if (esercizi.length < 3) return { stato: 'insufficienti', esercizi };
  const perc = mediana(esercizi.map((x) => x.perc));
  const verso = (p) => (p > STABILE ? 'su' : p < -STABILE ? 'giu' : 'stabile');
  const n = { su: 0, stabile: 0, giu: 0 };
  for (const x of esercizi) { x.verso = verso(x.perc); n[x.verso]++; }
  return { stato: verso(perc), perc, esercizi, n };
}

// La stessa cosa settimana per settimana, per il grafico: ogni esercizio diviso la sua media delle
// prime 4, poi la mediana. null nelle settimane con meno di 3 valori.
export function settimane(esercizi, al = new Date()) {
  const contano = new Set(esercizi.map((x) => x.exId)), per = new Map(), q = Array.from({ length: 8 }, () => []);
  for (const a of A.soloPesi()) {
    const eta = (al - new Date(a.inizio)) / GIORNO;
    if (eta < 0 || eta >= 56) continue;
    for (const e of a.esercizi || []) {
      if (!contano.has(e.exId)) continue;
      const rm = Math.max(0, ...(e.serie || []).filter((s) => s.fatto && s.tipo !== 'W' && num(s.reps) <= 15).map((s) => A.oneRm(num(s.kg), num(s.reps))));
      if (!rm) continue;
      if (!per.has(e.exId)) per.set(e.exId, []);
      per.get(e.exId).push([7 - Math.floor(eta / 7), rm]);
    }
  }
  for (const v of per.values()) { const base = S.media(v.filter((x) => x[0] < 4).map((x) => x[1])); for (const [w, rm] of v) q[w].push((rm / base - 1) * 100); }
  return q.map((v) => (v.length >= 3 ? mediana(v) : null));
}

// Peso: media delle ultime 2 settimane contro le 2 prima, con almeno 4 pesate per blocco.
// Fra i due blocchi passano 2 settimane: la variazione si divide per avere quella settimanale.
// Con meno pesate si dice quante ne mancano, senza giudizi.
export function peso(al = new Date()) {
  const blocchi = [[], []], oggi = S.aData(A.chiaveGiorno(al)), visti = new Set();
  for (const m of M.tutte()) {
    const g = A.chiaveGiorno(new Date(m.data));
    if (!num(m.peso) || visti.has(g)) continue; // due pesate nello stesso giorno contano una volta
    visti.add(g);
    const i = Math.floor(Math.round((oggi - S.aData(g)) / GIORNO) / 14);
    if (i === 0 || i === 1) blocchi[i].push(num(m.peso));
  }
  if (blocchi.some((b) => b.length < MIN_PESATE)) return { stato: 'insufficienti', pesate: blocchi[0].length, prima: blocchi[1].length, servono: MIN_PESATE };
  const perc = ((S.media(blocchi[0]) / S.media(blocchi[1]) - 1) * 100) / 2;
  const [da, a] = fase() === 'definizione' ? [-1, -0.5] : [0.25, 0.5];
  return { stato: perc < da ? 'sotto' : perc > a ? 'sopra' : 'dentro', kg: S.media(blocchi[0]), perc, da, a };
}

// Le ultime tre risposte a «Come ti senti?», se recenti
function sensazioni() {
  const v = A.soloPesi().filter((a) => a.sento && Date.now() - new Date(a.inizio) < 14 * GIORNO).slice(0, 3).map((a) => a.sento);
  return v.length === 3 ? S.media(v) : null;
}

export function frase() {
  const f = forza(), def = fase() === 'definizione';
  const fine = S.finoA();
  const fresco = fine && S.giorniFa(fine) <= 3; // con dati più vecchi non si danno consigli per oggi
  const r = fresco ? S.recupero(fine) : null, s = fresco ? S.sonno(fine) : null, sento = sensazioni();
  const inizio = { su: 'Forza in salita', stabile: def ? 'Forza tenuta' : 'Forza stabile', giu: 'Forza in calo' }[f.stato];
  const con = (motivo, cosa) => `${inizio ? `${inizio}, ${motivo}` : motivo.charAt(0).toUpperCase() + motivo.slice(1)}: ${cosa}`;
  if (r && r.stato === 'sotto') return con('ma HRV e battito sono peggiorati insieme', 'oggi vai più leggero e stasera a letto prima.');
  if (s && s.media !== null && s.media < S.CORTA) return con('sonno corto da una settimana', 'stasera a letto prima.');
  const orari = fresco ? S.regolarita(S.ultimeNotti(28)) : null;
  if (orari && orari.notti >= MIN_NOTTI_ORARI && Math.max(orari.a.scarto, orari.b.scarto) > S.IRREGOLARE) return con('ma i tuoi orari di sonno cambiano di oltre un\'ora', 'stasera prova ad andare a letto alla solita ora.');
  if (sento !== null && sento <= 2) return con('ma ti senti scarico da tre allenamenti', 'tieni i carichi e togli una serie per esercizio.');
  if (f.stato === 'giu') return def ? 'Forza in calo: tieni i carichi, anche con qualche ripetizione in meno, e non tagliare altro cibo.' : 'Forza in calo in un mese: prima di aggiungere serie guarda quanto mangi e quanto dormi.';
  if (s && s.ultima && s.ultima.min < S.CORTA && S.giorniFa(fine) === 0) return con('ma stanotte hai dormito poco', 'allenati pure, senza cercare record.');
  if (f.stato === 'su') return def ? 'Forza in salita anche in definizione: continua così.' : 'Forza in salita: il lavoro sta funzionando, continua così.';
  if (f.stato === 'stabile') return def ? 'Forza tenuta in definizione: è quello che serve.' : 'Forza stabile da un mese: cerca una ripetizione in più dove il coach te la chiede.';
  return 'Servono ancora un paio di settimane di allenamenti per dire come va la forza.';
}
