// Misure corporee: peso e circonferenze, salvate sul dispositivo.
import { store } from './store.js';
import { nuovoId, chiaveGiorno } from './allenamenti.js';
import { attivo, leggiFile } from './sync.js';

export const CAMPI = [
  // min e max: limiti plausibili, fermano gli errori di battitura (8500 kg invece di 85,00)
  { id: 'peso', nome: 'Peso', unita: 'kg', min: 30, max: 250 },
  { id: 'vita', nome: 'Vita', unita: 'cm', min: 40, max: 200 },
  { id: 'petto', nome: 'Petto', unita: 'cm', min: 50, max: 200 },
  { id: 'fianchi', nome: 'Fianchi', unita: 'cm', min: 50, max: 200 },
  { id: 'braccio', nome: 'Braccio', unita: 'cm', min: 15, max: 80 },
  { id: 'coscia', nome: 'Coscia', unita: 'cm', min: 25, max: 120 },
];

export function tutte() {
  return (store.get('misure', []) || []).slice().sort((a, b) => new Date(b.data) - new Date(a.data));
}
export function salva(m) {
  const arr = store.get('misure', []) || [];
  const i = arr.findIndex((x) => x.id === m.id);
  if (i >= 0) arr[i] = m; else arr.push(m);
  store.set('misure', arr);
}
export function elimina(id) {
  // una pesata arrivata da pesi.json tornerebbe alla lettura dopo: si segna come eliminata
  if (DA_FILE.test(id)) store.set('corseEliminate', Array.from(new Set([...store.get('corseEliminate', []), id])));
  store.set('misure', (store.get('misure', []) || []).filter((x) => x.id !== id));
}
export function nuova(valori, data) {
  return { id: nuovoId(), data: data || new Date().toISOString(), ...valori };
}
// Ultimo valore disponibile per campo
export function ultimi() {
  const out = {};
  for (const m of tutte()) for (const c of CAMPI) if (out[c.id] === undefined && m[c.id] !== undefined && m[c.id] !== null && m[c.id] !== '') out[c.id] = m[c.id];
  return out;
}

const haPeso = (m) => m.peso !== undefined && m.peso !== null && m.peso !== '';
export const delGiorno = (d) => tutte().find((m) => haPeso(m) && chiaveGiorno(new Date(m.data)) === chiaveGiorno(d)) || null;

// Pesate scritte in chat: Claude le mette in pesi.json, nel repository privato, e qui si uniscono
// alle misure. Una per giorno: se quel giorno c'è già un peso segnato nell'app, vale quello.
// "daFile" ricorda il valore letto, così una correzione fatta nell'app non viene annullata.
const DA_FILE = /^peso-(\d{4}-\d{2}-\d{2})$/;
export function unisciPesi(voci) {
  const eliminate = new Set(store.get('corseEliminate', []));
  const { min, max } = CAMPI[0];
  let cambiate = 0;
  for (const v of Array.isArray(voci) ? voci : []) {
    const g = v && DA_FILE.exec(v.id);
    if (!g || eliminate.has(v.id) || !(v.peso >= min && v.peso <= max)) continue;
    const data = new Date(g[1] + 'T12:00:00');
    if (isNaN(data)) continue;
    const gia = tutte().find((m) => m.id === v.id);
    if (gia ? gia.daFile === v.peso : delGiorno(data)) continue;
    salva({ ...(gia || { id: v.id, data: data.toISOString() }), peso: v.peso, daFile: v.peso });
    cambiate++;
  }
  return cambiate;
}
let ultimoControllo = 0;
export async function aggiornaPesi() {
  if (!attivo() || !navigator.onLine || Date.now() - ultimoControllo < 30000) return 0;
  ultimoControllo = Date.now();
  const testo = await leggiFile('pesi.json');
  return testo ? unisciPesi(JSON.parse(testo).pesi) : 0;
}
