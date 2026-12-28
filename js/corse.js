// Corse: Riccardo le registra con l'Apple Watch, Claude legge gli screenshot e scrive i dati in
// corse.json, nel repository privato palestra-dati. L'app legge quel file e unisce le corse allo
// storico. Il file è separato dal backup: il telefono scrive solo il backup, Claude solo corse.json,
// quindi nessuno dei due può sovrascrivere il lavoro dell'altro.
import { store } from './store.js';
import * as A from './allenamenti.js';
import { attivo, leggiFile } from './sync.js';

const FILE = 'corse.json';
const ID_VALIDO = /^corsa-\d{4}-\d{2}-\d{2}-\d{4}$/;
const positivo = (x) => typeof x === 'number' && isFinite(x) && x > 0;

export const eCorsa = A.eCorsa;
export const formattaKm = (m) => (m / 1000).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' km';
export const formattaPasso = (sec) => `${Math.floor(Math.round(sec) / 60)}'${String(Math.round(sec) % 60).padStart(2, '0')}"`;
export const passo = (c) => c.passoSec || c.durataSec / (c.distanzaM / 1000);
export function riassunto(a) {
  const c = a.corsa;
  return `${A.formattaDurata(c.durataSec)} · ${formattaKm(c.distanzaM)} · ${formattaPasso(passo(c))} /km`;
}

// Da una voce di corse.json a un allenamento dello storico; null se non è valida
function daVoce(v) {
  if (!v || !ID_VALIDO.test(v.id) || isNaN(new Date(v.inizio)) || !v.corsa) return null;
  if (!positivo(v.corsa.durataSec) || !positivo(v.corsa.distanzaM)) return null;
  const inizio = new Date(v.inizio);
  return {
    id: v.id, tipo: 'corsa', origine: 'apple', titolo: String(v.titolo || 'Corsa'),
    inizio: inizio.toISOString(),
    fine: new Date(inizio.getTime() + v.corsa.durataSec * 1000).toISOString(), // tempo di corsa, pause escluse
    note: String(v.note || ''), esercizi: [], corsa: v.corsa,
  };
}

// Aggiunge le corse nuove e aggiorna quelle corrette. Non toglie mai niente, non tocca gli
// allenamenti che non sono corse e non rimette le corse eliminate dal telefono.
export function unisci(voci) {
  const eliminate = new Set(store.get('corseEliminate', []));
  const esito = { nuove: 0, aggiornate: 0 };
  for (const v of Array.isArray(voci) ? voci : []) {
    const a = daVoce(v);
    if (!a || eliminate.has(a.id)) continue;
    const gia = A.perId(a.id);
    if (gia && !eCorsa(gia)) continue;
    if (gia && JSON.stringify(gia) === JSON.stringify(a)) continue;
    if (!A.salva(a)) continue;
    if (gia) esito.aggiornate++; else esito.nuove++;
  }
  return esito;
}

export function eliminaCorsa(id) {
  store.set('corseEliminate', Array.from(new Set([...store.get('corseEliminate', []), id])));
  A.elimina(id);
}

let ultimoControllo = 0;
export async function aggiornaCorse() {
  if (!attivo() || !navigator.onLine || Date.now() - ultimoControllo < 30000) return { nuove: 0, aggiornate: 0 };
  ultimoControllo = Date.now();
  const testo = await leggiFile(FILE);
  return testo ? unisci(JSON.parse(testo).corse) : { nuove: 0, aggiornate: 0 };
}
