// Notti e battito. I dati vengono dall'export di Apple Salute: Claude ne ricava salute.json nel
// repository privato (strumenti/importa-salute.py) e l'app lo legge soltanto. Qui non c'è niente
// in tempo reale: tutto si conta fino all'ultimo giorno coperto dall'export, che va sempre mostrato.
//
// Regole (ricerca sulla Home, dicembre 2026):
// - Giudizi solo dall'Apple Watch. Le notti di Whoop sono storico: il suo HRV è un'altra misura
//   (RMSSD, il Watch usa SDNN) e non entra mai nella stessa media.
// - Una notte sola non dice niente: si guardano medie di 7 notti, con almeno 4 registrate.
// - Una notte non registrata è un trattino: mai zero, mai il valore vecchio.
import { store } from './store.js';
import { chiaveGiorno } from './allenamenti.js';
import { attivo, leggiFile } from './sync.js';

const FILE = 'salute.json';
export const MIN_NOTTI = 4;       // su 7
export const MIN_RIFERIMENTO = 14; // nei 60 giorni prima
// Scelte nostre, non degli studi: si cambiano qui
export const SOGLIA = 0.75;              // deviazioni standard per l'avviso; da ricontrollare a marzo 2027
export const VECCHI = 10;         // giorni dall'ultimo dato: oltre, niente giudizi
export const IRREGOLARE = 60;     // minuti di scarto degli orari
export const CORTA = 6 * 60;      // minuti

const dati = () => store.get('salute', null);
export const ci = () => !!(dati() && dati().notti && dati().notti.length);
export const media = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const scarto = (a) => { const m = media(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };

export const aData = (g) => new Date(g + 'T12:00:00');
export function spostaGiorno(g, n) { const d = aData(g); d.setDate(d.getDate() + n); return chiaveGiorno(d); }

export const notti = (fonte = 'watch') => ((dati() && dati().notti) || []).filter((n) => n.f === fonte);
// Una notte per giorno: quella del Watch, o quella di Whoop se il Watch non c'era
export function tutte() {
  const m = new Map();
  for (const n of (dati() && dati().notti) || []) if (!m.has(n.g) || n.f === 'watch') m.set(n.g, n);
  return Array.from(m.values()).sort((a, b) => (a.g < b.g ? -1 : 1));
}

// Ultimo giorno coperto: quello dell'export, o quello prima se è stato fatto di mattina presto e
// la notte non c'era ancora
export function finoA() {
  const d = dati();
  if (!d || !d.esportato) return null;
  const e = new Date(d.esportato), g = chiaveGiorno(e);
  return e.getHours() >= 12 || notti().some((n) => n.g === g) ? g : spostaGiorno(g, -1);
}
export const vecchi = (fine = finoA()) => !!fine && giorniFa(fine) > VECCHI;
export const giorniFa = (g) => Math.round((aData(chiaveGiorno(new Date())) - aData(g)) / 86400000);

// Le notti fra due giorni compresi
const fra = (lista, da, a) => lista.filter((n) => n.g >= da && n.g <= a);
export const ultimeNotti = (quante, lista = notti(), fine = finoA()) => (fine ? fra(lista, spostaGiorno(fine, 1 - quante), fine) : []);

// Recupero: HRV (in logaritmo) e battito nel sonno, media di 7 notti contro i 60 giorni prima.
// Avvisa solo se peggiorano tutti e due.
export function recupero(fine = finoA()) {
  if (!fine) return { stato: 'assente' };
  const buone = notti().filter((n) => n.hrv && n.bpm);
  const sette = fra(buone, spostaGiorno(fine, -6), fine);
  const prima = fra(buone, spostaGiorno(fine, -66), spostaGiorno(fine, -7));
  const base = { notti: sette.length, riferimento: prima.length };
  if (sette.length < MIN_NOTTI) return { stato: 'insufficienti', ...base };
  if (prima.length < MIN_RIFERIMENTO) return { stato: 'imparo', ...base };
  const confronto = (f) => {
    const p = prima.map(f), m = media(p), s = scarto(p), ora = media(sette.map(f));
    return { z: s ? (ora - m) / s : 0, ora, da: m - SOGLIA * s, a: m + SOGLIA * s };
  };
  const h = confronto((n) => Math.log(n.hrv)), b = confronto((n) => n.bpm);
  const hrv = { z: h.z, ora: Math.exp(h.ora), da: Math.exp(h.da), a: Math.exp(h.a) };
  return { stato: h.z < -SOGLIA && b.z > SOGLIA ? 'sotto' : 'norma', ...base, hrv, bpm: b };
}

// I valori di solito: gli stessi 60 giorni e la stessa zona usati da recupero(). null se sono pochi.
export function norma(fine = finoA()) {
  if (!fine) return null;
  const prima = fra(notti().filter((n) => n.hrv && n.bpm), spostaGiorno(fine, -66), spostaGiorno(fine, -7));
  if (prima.length < MIN_RIFERIMENTO) return null;
  const zona = (f, torna = (x) => x) => { const p = prima.map(f), m = media(p), s = SOGLIA * scarto(p); return { da: torna(m - s), m: torna(m), a: torna(m + s) }; };
  return { hrv: zona((n) => Math.log(n.hrv), Math.exp), bpm: zona((n) => n.bpm) };
}
// Un valore per ciascuno degli ultimi giorni, null dove la notte non c'è
export function perGiorno(quanti, campo, fine = finoA()) {
  const m = new Map(notti().map((n) => [n.g, n]));
  return Array.from({ length: quanti }, (_, i) => { const g = spostaGiorno(fine, i + 1 - quanti), n = m.get(g); return { g, v: n && n[campo] ? n[campo] : null }; });
}

// Sonno: ultima notte (null se non registrata) e media di 7 notti (null sotto le 4)
export function sonno(fine = finoA()) {
  if (!fine) return null;
  const sette = ultimeNotti(7, notti(), fine);
  return { fine, ultima: sette.find((n) => n.g === fine) || null, notti: sette.length, media: sette.length >= MIN_NOTTI ? media(sette.map((n) => n.min)) : null };
}

// Minuti dopo mezzogiorno, così le 23:30 e l'1:10 stanno in fila
const daMezzogiorno = (iso) => { const [h, m] = iso.slice(11, 16).split(':').map(Number); return (h * 60 + m + 720) % 1440; };
const mediana = (a) => { const o = a.slice().sort((x, y) => x - y), k = o.length >> 1; return o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2; };
// Regolarità: ora tipica in cui ci si addormenta e ci si sveglia, e di quanto ci si scosta di solito
export function regolarita(lista) {
  if (lista.length < MIN_NOTTI) return null;
  const uno = (campo) => { const v = lista.map((n) => daMezzogiorno(n[campo])), m = mediana(v); return { ora: (m + 720) % 1440, scarto: media(v.map((x) => Math.abs(x - m))) }; };
  return { a: uno('a'), b: uno('b'), notti: lista.length };
}

export const formattaOre = (min) => { const m = Math.round(min); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}`; };
export const formattaOra = (min) => { const m = Math.round(min) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

let ultimoControllo = 0;
// true se sono arrivati dati nuovi. Un file non valido si ignora: restano i dati di prima.
export async function aggiornaSalute() {
  if (!attivo() || !navigator.onLine || Date.now() - ultimoControllo < 600000) return false;
  ultimoControllo = Date.now();
  const testo = await leggiFile(FILE);
  if (!testo) return false;
  const nuovi = JSON.parse(testo);
  if (nuovi.app !== 'palestra-salute' || !Array.isArray(nuovi.notti) || isNaN(new Date(nuovi.esportato))) return false;
  if (JSON.stringify(nuovi) === JSON.stringify(dati())) return false;
  return store.set('salute', nuovi);
}
