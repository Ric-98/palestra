// Copia dei dati su GitHub, nel repository privato Ric-98/palestra-dati.
// L'app non ha un server: con una chiave di accesso (fine-grained token, limitata a quel solo
// repository) scrive lì lo stesso file del backup. Serve come backup automatico e per far
// leggere i dati a Claude. La chiave resta solo su questo telefono e non finisce mai nel file.
import { store, creaBackup, leggiBackup } from './store.js';

export const REPO = 'Ric-98/palestra-dati';
const FILE = 'palestra-backup.json';
const API = `https://api.github.com/repos/${REPO}/contents/${FILE}`;
export const CHIAVI_PRIVATE = ['syncToken', 'syncStato'];

export const chiave = () => store.get('syncToken', '');
export const stato = () => store.get('syncStato', {});
export const attivo = () => !!chiave();

const intestazioni = (extra = {}) => ({
  Authorization: `Bearer ${chiave()}`,
  'X-GitHub-Api-Version': '2022-11-28',
  ...extra,
});

// Il backup senza la chiave e senza lo stato della sincronizzazione
function contenuto() {
  const b = creaBackup();
  for (const k of CHIAVI_PRIVATE) delete b.dati[k];
  delete b.dati.timerRiposo; // cambia ogni secondo durante i riposi: non serve
  return b;
}
function impronta(testo) {
  let h = 0;
  for (let i = 0; i < testo.length; i++) h = (h * 31 + testo.charCodeAt(i)) | 0;
  return String(h);
}
function base64(testo) {
  const byte = new TextEncoder().encode(testo);
  let s = '';
  for (let i = 0; i < byte.length; i += 0x8000) s += String.fromCharCode.apply(null, byte.subarray(i, i + 0x8000));
  return btoa(s);
}
function errore(r) {
  if (r.status === 401) return 'Chiave non valida o scaduta';
  if (r.status === 403 || r.status === 404) return 'La chiave non può scrivere in ' + REPO;
  return 'GitHub ha risposto ' + r.status;
}

let inCorso = null;
// Invia i dati se sono cambiati dall'ultimo invio. forza: invia comunque.
export function invia({ forza = false } = {}) {
  if (!attivo() || !navigator.onLine) return Promise.resolve('saltato');
  if (inCorso) return inCorso;
  inCorso = (async () => {
    const obj = contenuto();
    const confronto = JSON.stringify(obj.dati);
    const imp = impronta(confronto);
    if (!forza && stato().impronta === imp) return 'invariato';
    const testo = JSON.stringify(obj, null, 1);
    const g = await fetch(API + '?t=' + Date.now(), { headers: intestazioni({ Accept: 'application/vnd.github.object+json' }), cache: 'no-store' });
    if (g.status !== 200 && g.status !== 404) throw new Error(errore(g));
    const sha = g.status === 200 ? (await g.json()).sha : undefined;
    const p = await fetch(API, {
      method: 'PUT',
      headers: intestazioni({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ message: `Dati del ${new Date().toLocaleString('it-IT')}`, content: base64(testo), sha }),
    });
    if (!p.ok) throw new Error(errore(p));
    store.set('syncStato', { impronta: imp, ultimo: new Date().toISOString(), errore: null });
    return 'inviato';
  })().catch((e) => {
    store.set('syncStato', { ...stato(), errore: e.message || String(e) });
    throw e;
  }).finally(() => { inCorso = null; });
  return inCorso;
}
// Invio in sottofondo: gli errori restano nello stato, visibili nel Profilo
export function inviaPiano() { invia().catch(() => {}); }

// Legge da GitHub il backup salvato (per il ripristino su un telefono nuovo)
export async function scarica() {
  const r = await fetch(API + '?t=' + Date.now(), { headers: intestazioni({ Accept: 'application/vnd.github.raw+json' }), cache: 'no-store' });
  if (r.status === 404) throw new Error('Su GitHub non c\'è ancora nessun backup');
  if (!r.ok) throw new Error(errore(r));
  return leggiBackup(await r.text());
}

// Legge un altro file dello stesso repository; null se non esiste
export async function leggiFile(nome) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/contents/${nome}?t=${Date.now()}`, { headers: intestazioni({ Accept: 'application/vnd.github.raw+json' }), cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(errore(r));
  return r.text();
}

// Controlla la chiave prima di salvarla
export async function provaChiave(token) {
  const r = await fetch(`https://api.github.com/repos/${REPO}`, {
    headers: { Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' }, cache: 'no-store',
  });
  if (r.status === 401) throw new Error('Chiave non valida');
  if (!r.ok) throw new Error('La chiave non vede ' + REPO);
  const info = await r.json();
  if (info.permissions && !info.permissions.push) throw new Error('La chiave può leggere ma non scrivere: serve Contents in lettura e scrittura');
}
