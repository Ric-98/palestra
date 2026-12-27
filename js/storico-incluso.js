// Storico pubblicato insieme all'app (data/storico-hevy.json): viene caricato
// nella memoria del dispositivo una volta per versione del file.
import { store } from './store.js';
import { salvaMolti } from './allenamenti.js';

// Deve combaciare con "versione" dentro il file: se è già stato unito non si riscarica (213 KB)
const VERSIONE = '2026-11-04';

export async function caricaStoricoIncluso() {
  if (store.get('storicoInclusoVersione', '') === VERSIONE) return 0;
  try {
    const res = await fetch('data/storico-hevy.json');
    if (!res.ok) return 0;
    const dati = await res.json();
    const versione = String(dati.versione || '');
    if (store.get('storicoInclusoVersione', '') === versione) return 0;
    const n = salvaMolti(dati.allenamenti || []);
    store.set('storicoInclusoVersione', versione);
    return n;
  } catch (e) {
    console.warn('storico incluso', e);
    return 0;
  }
}
