// Unione fra i dati di questo dispositivo e la copia su GitHub, voce per voce. "base" sono le
// impronte dell'ultima copia uguale da entrambe le parti: dice chi ha cambiato, aggiunto o tolto cosa.
// Senza base (dispositivo appena collegato) non si toglie mai niente.

export const CHIAVI_LISTA = ['allenamenti', 'misure', 'eserciziMiei']; // elenchi di voci con id
const CHIAVI_MAPPA = ['impostazioni', 'prefEsercizi', 'schedeModifiche', 'corseEliminate']; // si uniscono campo per campo
export const CONDIVISE = [...CHIAVI_LISTA, ...CHIAVI_MAPPA];
const MAX_TOLTE = 3; // più sparizioni insieme sono quasi certamente una copia vuota o vecchia

export function impronta(testo) {
  let h = 0;
  for (let i = 0; i < testo.length; i++) h = (h * 31 + testo.charCodeAt(i)) | 0;
  return `${h}.${testo.length}`;
}
// Testo che non dipende dall'ordine dei campi
const testo = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const imp = (v) => impronta(testo(v));

function inMappa(k, v) {
  if (CHIAVI_LISTA.includes(k)) return new Map((v || []).map((x) => [x.id, x]));
  if (k === 'corseEliminate') return new Map((v || []).map((x) => [x, x]));
  return new Map(Object.entries(v || {}));
}
function daMappa(k, m) {
  return CHIAVI_LISTA.includes(k) || k === 'corseEliminate' ? Array.from(m.values()) : Object.fromEntries(m);
}

export function creaBase(dati) {
  return Object.fromEntries(CONDIVISE.map((k) => [k, Object.fromEntries(Array.from(inMappa(k, dati[k]), ([id, v]) => [id, imp(v)]))]));
}

function unisciMappa(qui, la, base, vinceQui) {
  const tolteQui = [], tolteLa = [];
  for (const id of Object.keys(base || {})) {
    if (!qui.has(id) && la.has(id) && imp(la.get(id)) === base[id]) tolteQui.push(id);
    if (qui.has(id) && !la.has(id) && imp(qui.get(id)) === base[id]) tolteLa.push(id);
  }
  const togli = new Set([...(tolteQui.length > MAX_TOLTE ? [] : tolteQui), ...(tolteLa.length > MAX_TOLTE ? [] : tolteLa)]);
  const out = new Map();
  for (const id of new Set([...qui.keys(), ...la.keys()])) {
    if (togli.has(id)) continue;
    if (!la.has(id)) out.set(id, qui.get(id));
    else if (!qui.has(id)) out.set(id, la.get(id));
    else {
      const b = base && base[id];
      const cambiatoQui = b ? imp(qui.get(id)) !== b : vinceQui;
      out.set(id, cambiatoQui ? qui.get(id) : la.get(id));
    }
  }
  return out;
}

// Solo le chiavi condivise. vinceQui: senza base, a parità di voce, tiene quella del dispositivo.
export function unisciDati(qui, la, base, vinceQui = false) {
  const out = {};
  for (const k of CONDIVISE) {
    if (qui[k] === undefined && la[k] === undefined) continue;
    out[k] = daMappa(k, unisciMappa(inMappa(k, qui[k]), inMappa(k, la[k]), base && base[k], vinceQui));
  }
  return out;
}
// Stesse voci, senza badare all'ordine
export function uguali(a, b) {
  return CONDIVISE.every((k) => {
    const x = inMappa(k, a[k]), y = inMappa(k, b[k]);
    return x.size === y.size && Array.from(x).every(([id, v]) => y.has(id) && imp(v) === imp(y.get(id)));
  });
}
