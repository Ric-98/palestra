// Copia dei dati su GitHub, nel repository privato Ric-98/palestra-dati.
// L'app non ha un server: con una chiave di accesso (fine-grained token, limitata a quel solo
// repository) scrive lì lo stesso file del backup. Serve come backup automatico e per far
// leggere i dati a Claude. La chiave resta solo su questo telefono e non finisce mai nel file.
import { store, creaBackup, leggiBackup } from './store.js';
import { CONDIVISE, impronta, creaBase, unisciDati, uguali } from './unione.js';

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

// Avvisa l'app quando da GitHub sono arrivati dati nuovi
let ascoltatore = null;
export function quandoArrivanoDati(fn) { ascoltatore = fn; }

async function leggiCopia() {
  const g = await fetch(API + '?t=' + Date.now(), { headers: intestazioni({ Accept: 'application/vnd.github.object+json' }), cache: 'no-store' });
  if (g.status === 404) return { sha: undefined, dati: async () => ({}) };
  if (!g.ok) throw new Error(errore(g));
  const { sha } = await g.json();
  return {
    sha,
    // il contenuto esatto di quella versione, anche sopra 1 MB
    dati: async () => {
      const r = await fetch(`https://api.github.com/repos/${REPO}/git/blobs/${sha}`, { headers: intestazioni({ Accept: 'application/vnd.github.raw+json' }), cache: 'no-store' });
      if (!r.ok) throw new Error(errore(r));
      return leggiBackup(await r.text()).dati;
    },
  };
}
const improntaDati = (dati) => impronta(JSON.stringify([...CONDIVISE, 'allenamentoInCorso'].map((k) => dati[k])));

async function sincronizza({ forza, leggi }) {
  if (!forza && !leggi && stato().impronta === improntaDati(contenuto().dati)) return 'invariato';
  const copia = await leggiCopia();
  const st = stato();
  if (!forza && copia.sha && st.sha === copia.sha && st.impronta === improntaDati(contenuto().dati)) return 'invariato';
  const la = await copia.dati();
  // Da qui alla scrittura in memoria non ci sono attese: nessuna modifica può perdersi in mezzo.
  // Un dispositivo già collegato con la versione precedente non ha la base: valgono i suoi dati.
  const qui = contenuto().dati;
  const uniti = unisciDati(qui, la, stato().base, !!stato().impronta);
  const arrivati = !uguali(qui, uniti);
  if (arrivati) for (const k of Object.keys(uniti)) if (!store.set(k, uniti[k])) throw new Error('Memoria del telefono piena');
  const obj = contenuto();
  const imp = improntaDati(obj.dati);
  let sha = copia.sha;
  const daInviare = forza || !sha || !uguali(la, obj.dati) || JSON.stringify(la.allenamentoInCorso) !== JSON.stringify(obj.dati.allenamentoInCorso);
  if (daInviare) {
    const p = await fetch(API, {
      method: 'PUT',
      headers: intestazioni({ 'Content-Type': 'application/json' }),
      // con lo sha GitHub rifiuta se nel frattempo un altro dispositivo ha scritto
      body: JSON.stringify({ message: `Dati del ${new Date().toLocaleString('it-IT')}`, content: base64(JSON.stringify(obj, null, 1)), sha }),
    });
    if (p.status === 409 || p.status === 422) { if (arrivati && ascoltatore) ascoltatore(); return 'conflitto'; }
    if (!p.ok) throw new Error(errore(p));
    sha = (await p.json()).content.sha;
  }
  store.set('syncStato', { impronta: imp, sha, base: creaBase(obj.dati), ultimo: new Date().toISOString(), errore: null });
  if (arrivati && ascoltatore) ascoltatore();
  return daInviare ? 'inviato' : 'ricevuto';
}

let inCorso = null;
// Legge la copia su GitHub, la unisce ai dati di qui e la riscrive se serve. Non si scrive mai
// senza aver prima letto. leggi: controlla anche se qui non è cambiato niente. forza: scrive comunque.
export function invia({ forza = false, leggi = false } = {}) {
  if (!attivo() || !navigator.onLine) return Promise.resolve('saltato');
  if (inCorso) return inCorso;
  inCorso = (async () => {
    let esito = await sincronizza({ forza, leggi });
    if (esito === 'conflitto') esito = await sincronizza({ forza, leggi: true });
    if (esito === 'conflitto') throw new Error('Un altro dispositivo sta scrivendo: riprovo più tardi');
    return esito;
  })().catch((e) => {
    if (attivo()) store.set('syncStato', { ...stato(), errore: e.message || String(e) });
    throw e;
  }).finally(() => { inCorso = null; });
  return inCorso;
}
// Invio in sottofondo: gli errori restano nello stato, visibili nel Profilo
export function inviaPiano() { invia().catch(() => {}); }
let ultimaLettura = 0;
export function aggiornaPiano() {
  if (Date.now() - ultimaLettura < 30000) return;
  ultimaLettura = Date.now();
  invia({ leggi: true }).catch(() => {});
}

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
