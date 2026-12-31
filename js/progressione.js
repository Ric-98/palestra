// Il coach: legge lo storico di un esercizio e propone l'obiettivo di oggi, con una frase.
//
// Regole (decise con Riccardo, dicembre 2026):
// - Doppia progressione: si sale di carico quando TUTTE le serie allenanti arrivano al massimo
//   del range della scheda (basta toccarlo, non superarlo). Dopo l'aumento si riparte dal
//   fondo del range. In massa si sale qualunque sia l'RPE (Riccardo, 31.12.2026).
// - Se tutte le serie con RPE segnato erano a RPE 8 o meno: salto doppio (Riccardo, 31.12.2026).
// - La frase dice sempre quante reps mancano davvero per salire, contate su tutte le serie:
//   mai "basta una rep" se ne mancano di più (Riccardo, 31.12.2026).
// - Dentro il range: stesso carico, una rep in più sulle serie rimaste sotto il massimo.
//   Con due o più serie a RPE 10 l'obiettivo di oggi è una rep in più su una serie sola.
// - Serie che calano (prima piena, ultime sotto il minimo): stesso carico, obiettivo tenere.
// - Una serie sola sotto il minimo: stesso carico, una rep in più su quella.
// - Almeno metà delle serie sotto il minimo: si tiene il carico, frase di sostegno. L'RPE 10 da
//   solo non è una giornata storta: Riccardo si allena a cedimento (dicembre 2026).
// - Una serie rimasta sotto il suo minimo non sale di carico, e non si chiedono mai meno
//   ripetizioni di quelle già fatte allo stesso carico.
// - Fermo da 3 sedute sullo stesso carico (in massa): prova il salto più piccolo.
// - Fase (Profilo): in massa si spinge; in definizione la vittoria è tenere, l'aumento si
//   propone solo con margine evidente (RPE massimo 8) e un calo entro il 5% conta come tenuta.
// - Il salto di carico si impara dallo storico dell'esercizio (quello usato più spesso),
//   con un tetto del 10% del carico: oltre si usa il passo più piccolo già usato lì.
import * as A from './allenamenti.js';
import { impostazioni } from './store.js';

export function fase() { return impostazioni().fase === 'definizione' ? 'definizione' : 'massa'; }

// "8-12" -> {min: 8, max: 12}; "12" -> {min: 12, max: 12}; altro -> null
export function range(target) {
  const t = String(target || '').trim();
  let m = t.match(/^(\d+)\s*[-–]\s*(\d+)/);
  if (m) return { min: Number(m[1]), max: Number(m[2]) };
  m = t.match(/^(\d+)/);
  if (m) return { min: Number(m[1]), max: Number(m[1]) };
  return null;
}

const { num } = A;
const allenanti = (serie) => (serie || []).filter((s) => s.fatto !== false && (s.tipo || 'N') !== 'W' && num(s.reps) > 0);
const arrotonda = (kg, unita) => Math.round(kg / unita) * unita;
const fmt = (kg) => A.formattaKg(Math.round(kg * 100) / 100);

// Sedute passate dell'esercizio (dalla più recente), escluso l'allenamento in corso
function sedute(exId, escludiId) {
  return A.storicoEsercizio(exId).filter((x) => x.id !== escludiId)
    .map((x) => ({ ...x, serie: allenanti(x.serie) }))
    .filter((x) => x.serie.length);
}

// Il salto che si fa di solito su questo esercizio, imparato dallo storico
export function passo(exId, kgAttuale, lista = null) {
  const ss = (lista || sedute(exId)).slice().reverse(); // dalla più vecchia
  const tops = ss.map((x) => Math.max(...x.serie.map((s) => num(s.kg) || 0))).filter((k) => k > 0);
  const salti = [];
  for (let i = 1; i < tops.length; i++) { const d = Math.round((tops[i] - tops[i - 1]) * 100) / 100; if (d >= 0.5) salti.push(d); }
  const kgs = Array.from(new Set(ss.flatMap((x) => x.serie.map((s) => num(s.kg)).filter((k) => k > 0)))).sort((a, b) => a - b);
  const distanze = [];
  for (let i = 1; i < kgs.length; i++) { const d = Math.round((kgs[i] - kgs[i - 1]) * 100) / 100; if (d >= 0.5) distanze.push(d); }
  const minimo = distanze.length ? Math.min(...distanze) : null;
  const conta = new Map();
  for (const s of salti) conta.set(s, (conta.get(s) || 0) + 1);
  const frequenti = Array.from(conta.entries()).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  let p;
  if (frequenti.length) p = frequenti[0][0]; // il salto che fai più spesso
  else if (salti.length) { const o = salti.slice().sort((a, b) => a - b); p = Math.max(0.5, Math.round(o[Math.floor(o.length / 2)] * 2) / 2); }
  else if (minimo) p = minimo;
  else p = kgAttuale < 10 ? 1 : kgAttuale < 40 ? 2 : 2.5;
  // il salto piccolo: il più piccolo usato almeno due volte, o comunque non sotto il 2,5% del carico
  const soglia = Math.max(0.5, kgAttuale * 0.025);
  const piccoli = frequenti.map(([k]) => k).filter((k) => k >= soglia && k < p);
  let piccolo = piccoli.length ? Math.min(...piccoli) : (minimo && minimo >= soglia && minimo < p ? minimo : p);
  // sopra i 30 kg il salto non supera il 10% del carico; sotto conta il passo della macchina
  if (kgAttuale >= 30 && p > kgAttuale * 0.1 && piccolo < p) p = piccolo;
  return { passo: p, piccolo };
}

// Esercizi con i manubri: dal nome, più quelli che nel nome non lo dicono
const MANUBRI_ID = ['curl-alternato-seduto', 'laterali-seduto'];
export const manubri = (e) => MANUBRI_ID.includes(e.exId) || /manubri/i.test(`${e.exId} ${e.nome || ''}`);

// Massimale stimato migliore di una seduta
const rmSeduta = (x) => Math.max(0, ...x.serie.map((s) => A.oneRm(num(s.kg), num(s.reps))));

// Andamento: media delle ultime 2 sedute contro le 2-3 di circa un mese prima, in %
function andamento(lista) {
  const giorni = (x) => (Date.now() - new Date(x.data)) / 86400000;
  const rec = lista.filter((x) => giorni(x) <= 30).map(rmSeduta);
  const vec = lista.filter((x) => giorni(x) > 30 && giorni(x) <= 60).map(rmSeduta);
  if (!rec.length || !vec.length) return null;
  const m = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const v = m(vec);
  if (!v) return null;
  return Math.round(((m(rec) - v) / v) * 100);
}

// Quante volte, dopo aver alzato il carico, il carico nuovo è stato tenuto la volta dopo
function aumentiTenuti(lista) {
  const ss = lista.slice().reverse();
  const tops = ss.map((x) => Math.max(...x.serie.map((s) => num(s.kg) || 0)));
  let n = 0, ok = 0;
  for (let i = 1; i < tops.length - 1; i++) {
    if (tops[i] > tops[i - 1]) { n++; if (tops[i + 1] >= tops[i]) ok++; }
  }
  return { n, ok };
}

// Frase scelta in modo stabile per esercizio e giorno (non cambia a ogni ridisegno).
// usate: frasi già dette oggi. Se sono finite torna '' e al loro posto va l'obiettivo in numeri.
function scegli(frasi, chiave, usate = null) {
  let h = 0;
  for (const c of chiave) h = (h * 31 + c.charCodeAt(0)) | 0;
  const da = Math.abs(h) % frasi.length;
  for (let k = 0; k < frasi.length; k++) {
    const f = frasi[(da + k) % frasi.length];
    if (usate && usate.has(f)) continue;
    if (usate) usate.add(f);
    return f;
  }
  return '';
}
const soloNumeri = (serie) => 'Obiettivo: ' + serie.map((s) => `${fmt(s.kg)} × ${s.reps}`).join(' · ');
const riempi = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));

const FRASI = {
  sali: [
    'Range chiuso in tutte le serie. Oggi {kg} kg: sono tuoi.',
    'Il carico della volta scorsa ti sta stretto. Si passa a {kg} kg.',
    'Hai finito le reps, non la forza. {kg} kg e si riparte da {min}.',
    'Tutte le serie al massimo. Oggi {kg} kg, senza pensarci troppo.',
  ],
  chiuso: [
    'Hai chiuso tutte le serie. Oggi si sale a {kg} kg.',
    'Scheda chiusa in ogni serie: il carico sale a {kg} kg.',
    'Tutte le reps fatte, anche spingendo forte. Oggi {kg} kg.',
  ],
  superato: [
    'La volta scorsa hai superato le reps della scheda. Oggi {kg} kg e si riparte da {min}.',
    'Hai fatto più reps del massimo previsto: il carico è pronto a salire. Oggi {kg} kg.',
    'Oltre il range della scheda, quindi si sale: {kg} kg, da {min} reps in su.',
  ],
  saliFiducia: [
    'Le ultime {n} volte che hai alzato qui l\'hai tenuto. Oggi {kg} kg: rifallo.',
    'Qui quando sali non torni indietro. {kg} kg, ce la fai.',
  ],
  doppio: [
    'La volta scorsa avevi margine in tutte le serie. Salto doppio: {kg} kg.',
    'Tutto chiuso con reps ancora in canna in ogni serie. Oggi {kg} kg.',
  ],
  saliDef: [
    'Anche in definizione hai margine. Prova {kg} kg: se non va, tieni il carico.',
  ],
  tieniDef: [
    'Range chiuso in definizione: è già una vittoria. Stesso carico, stessa qualità.',
    'Sei in definizione e tieni {kg} kg pieni. Questo è vincere.',
  ],
  reps: [
    'Per salire a {kgSu} kg servono {pieno}: {mancano}. Oggi una in più dove sei sotto.',
    '{mancano2} per chiudere {pieno} e passare a {kgSu} kg. Oggi una in più dove sei sotto.',
    'Stesso carico, una rep in più dove sei sotto. Con {pieno} si passa a {kgSu} kg: {mancano}.',
  ],
  limite: [
    'Tutto nel range, spingendo al massimo. Per i {kgSu} kg servono {pieno}: {mancano}. Oggi prendine una.',
    '{mancano2} per chiudere {pieno} e passare a {kgSu} kg. Oggi prendine una.',
    'Stesso carico, oggi una rep in più. Con {pieno} si passa a {kgSu} kg: {mancano}.',
  ],
  repsDef: [
    'Tieni {kg} kg e porta a casa le reps. In definizione conta questo.',
  ],
  calo: [
    'La prima serie era piena, le ultime sono calate. Oggi tieni il ritmo fino in fondo.',
    'Stesso carico: l\'obiettivo è portare anche l\'ultima serie dentro il range.',
  ],
  unaSotto: [
    'Una serie è rimasta sotto il range. Stesso carico: oggi rientra anche quella.',
    'Ancora {kg} kg: oggi una rep in più sulla serie rimasta corta.',
    'Una serie è ancora sotto il minimo. Stesso carico, recupera quella.',
  ],
  sotto: [
    'La volta scorsa è stata dura. Stesso carico, testa bassa e si riprende.',
    'Giornata storta capita. {kg} kg di nuovo, e stavolta comandi tu.',
  ],
  sottoDef: [
    'In definizione può calare: tieni {kg} kg e porta a casa le serie.',
  ],
  fermo: [
    'Fermo a {kg} kg da {n} sedute. Oggi prova il salto piccolo: {kgSu} kg.',
  ],
  nuovo: [
    'Prima volta qui: cerca un carico che ti porti a RPE 8 sull\'ultima serie.',
  ],
  ripresa: [
    'Non lo fai da {settimane} settimane. Riparti da {kg} kg e senti come risponde.',
    'Torni qui dopo {settimane} settimane: {kg} kg, tecnica pulita, poi si spinge.',
  ],
};

// Consiglio per un esercizio del registro (e = esercizio con le serie pianificate).
// Ritorna null se non c'è niente da dire. serie[] ha un suggerimento {kg, reps} per ogni
// serie allenante, nell'ordine.
export function consiglio(e, escludiId = null, usate = null) {
  const lista = sedute(e.exId, escludiId);
  const f = fase();
  const pianificate = (e.serie || []).filter((s) => (s.tipo || 'N') !== 'W');
  const r = pianificate.map((s) => range(s.target));
  const chiave = e.exId + new Date().toDateString();
  if (!lista.length) return { tipo: 'nuovo', testo: scegli(FRASI.nuovo, chiave, usate), serie: [] };

  const ult = lista[0].serie;
  const kgRef = Math.max(...ult.map((s) => num(s.kg) || 0));
  let { passo: p, piccolo } = passo(e.exId, kgRef, lista);
  // Manubri: si sale di 2 kg (regola di Riccardo); sotto i 10 kg vale il passo dello storico
  if (manubri(e) && kgRef >= 10) { p = 2; piccolo = 2; }
  const unita = 0.25;
  const trend = andamento(lista);
  const prevDi = (j) => ult[j] || ult[ult.length - 1];

  const confronti = pianificate.map((_, j) => {
    const s = prevDi(j), rr = r[j] || r[r.length - 1];
    return { s, rr, reps: num(s.reps), rpe: s.rpe ? Number(s.rpe) : null };
  });
  const conRange = confronti.filter((c) => c.rr);
  if (!conRange.length || !kgRef) return null; // senza range o senza kg (corpo libero) niente consiglio

  const tuttiAlMax = conRange.every((c) => c.reps >= c.rr.max);
  const superato = f === 'massa' && tuttiAlMax && conRange.some((c) => c.reps > c.rr.max);
  const nessunoSopra9 = confronti.every((c) => c.rpe === null || c.rpe <= 9);
  const rpeNoti = confronti.filter((c) => c.rpe !== null);
  const tuttiFacili = rpeNoti.length === confronti.length && rpeNoti.every((c) => c.rpe <= 8);
  const rpeMax = rpeNoti.length ? Math.max(...rpeNoti.map((c) => c.rpe)) : null;
  const sottoMin = conRange.filter((c) => c.reps < c.rr.min).length;
  const rpe10 = rpeNoti.filter((c) => c.rpe >= 10).length;
  const primaPiena = conRange[0] && conRange[0].reps >= conRange[0].rr.max;
  const minRange = conRange[0].rr.min, maxRange = conRange[0].rr.max;

  // fermo: le ultime 3 sedute con lo stesso carico e reps totali che non crescono
  let fermo = 0;
  if (lista.length >= 3) {
    const tops = lista.slice(0, 3).map((x) => Math.max(...x.serie.map((s) => num(s.kg) || 0)));
    const reps = lista.slice(0, 3).map((x) => x.serie.reduce((m, s) => m + num(s.reps), 0));
    if (tops.every((t) => t === tops[0]) && reps[0] <= reps[2]) fermo = 3;
  }

  const v = { kg: fmt(kgRef), min: minRange, max: maxRange, kgSu: fmt(arrotonda(kgRef + p, unita)) };
  // quanto manca davvero per salire: tutte le serie al massimo del range
  const manca = conRange.reduce((m, c) => m + Math.max(0, c.rr.max - c.reps), 0);
  const massimi = conRange.map((c) => c.rr.max);
  v.pieno = massimi.every((x) => x === massimi[0]) ? `${massimi.length} × ${massimi[0]}` : `${massimi.join(' + ')} rep`;
  v.mancano = manca === 1 ? 'ti manca 1 rep' : `ti mancano ${manca} rep`;
  v.mancano2 = manca === 1 ? 'Ti manca 1 rep' : `Ti mancano ${manca} rep`;
  let tipo, testo, serie;
  // aggiungi(c, j): la serie j prende una rep in più rispetto alla volta scorsa
  const stesse = (aggiungi) => confronti.map((c, j) => ({
    kg: num(c.s.kg) || kgRef,
    reps: c.reps + (aggiungi(c, j) ? 1 : 0),
  }));
  const nessuna = () => false;
  const sottoMax = (c) => !!c.rr && c.reps < c.rr.max;
  const sottoIlMinimo = (c) => !!c.rr && c.reps < c.rr.min;
  // ogni serie sale del salto partendo dal suo carico (le serie scaricate restano più leggere);
  // quella rimasta sotto il suo minimo tiene il carico e cerca una rep in più
  const salite = (salto) => confronti.map((c) => (sottoIlMinimo(c)
    ? { kg: num(c.s.kg) || kgRef, reps: c.reps + 1 }
    : { kg: arrotonda((num(c.s.kg) || kgRef) + salto, unita), reps: c.rr ? c.rr.min : c.reps }));
  // con reps fisse (es. 1 × 10 + 2 × 12) non c'è un fondo del range da cui ripartire
  const unFondo = conRange.every((c) => c.rr.min === minRange && c.rr.min < c.rr.max);
  const parla = (frasi, serieOggi) => riempi(scegli(unFondo ? frasi : frasi.filter((x) => !x.includes('{min}')), chiave, usate) || soloNumeri(serieOggi), v);

  // Esercizio fermo da più di 3 settimane (o con la scheda nuova): niente giudizi, si riparte
  const settimane = Math.floor((Date.now() - new Date(lista[0].data)) / (7 * 86400000));
  if (settimane >= 3) {
    v.settimane = settimane;
    const come = stesse(nessuna);
    return { tipo: 'ripresa', testo: parla(FRASI.ripresa, come), serie: come, passo: p, trend: null, fase: f };
  }

  if (tuttiAlMax && (f === 'massa' || nessunoSopra9)) {
    const salta = (f === 'massa' && tuttiFacili) ? p * 2 : p;
    const kgNuovo = arrotonda(kgRef + salta, unita);
    if (f === 'definizione' && !(rpeMax !== null && rpeMax <= 8)) {
      tipo = 'tieni'; serie = stesse(nessuna); testo = parla(FRASI.tieniDef, serie);
    } else {
      tipo = salta > p ? 'doppio' : 'sali';
      v.kg = fmt(kgNuovo);
      const fid = aumentiTenuti(lista);
      let pool = f === 'definizione' ? FRASI.saliDef : tipo === 'doppio' ? FRASI.doppio : nessunoSopra9 ? FRASI.sali : superato ? FRASI.superato : FRASI.chiuso;
      if (tipo === 'sali' && f === 'massa' && nessunoSopra9 && fid.n >= 2 && fid.ok / fid.n >= 0.7) { pool = FRASI.saliFiducia; v.n = fid.n; }
      serie = salite(salta);
      testo = parla(pool, serie);
      return { tipo, testo, serie, kgNuovo, passo: p, trend, fase: f };
    }
  } else if (sottoMin >= Math.ceil(conRange.length / 2)) {
    tipo = 'sotto'; serie = stesse(sottoIlMinimo);
    testo = parla(f === 'definizione' ? FRASI.sottoDef : FRASI.sotto, serie);
  } else if (primaPiena && sottoMin > 0) {
    tipo = 'calo'; serie = stesse(sottoMax);
    testo = parla(FRASI.calo, serie);
  } else if (fermo && f === 'massa') {
    tipo = 'fermo'; v.n = fermo;
    const kgNuovo = arrotonda(kgRef + piccolo, unita);
    v.kgSu = fmt(kgNuovo);
    serie = salite(piccolo);
    testo = parla(FRASI.fermo, serie);
    return { tipo, testo, serie, kgNuovo, passo: p, trend, fase: f };
  } else if (sottoMin > 0 && f === 'massa') {
    tipo = 'calo'; serie = stesse(sottoIlMinimo);
    testo = parla(FRASI.unaSotto, serie);
  } else if (rpe10 >= 2 && f === 'massa') {
    const prima = confronti.findIndex(sottoMax);
    tipo = 'limite'; serie = stesse((c, j) => j === prima);
    testo = parla(FRASI.limite, serie);
  } else {
    tipo = 'reps'; serie = stesse(sottoMax);
    testo = parla(f === 'definizione' ? FRASI.repsDef : FRASI.reps, serie);
  }
  return { tipo, testo, serie, passo: p, trend, fase: f };
}

const del = (n) => (n === 8 || n === 11 || (n >= 80 && n < 90) ? `dell'${n}` : `del ${n}`);
// Riga sotto la frase: l'andamento del massimale stimato nell'ultimo mese circa
export function testoAndamento(c) {
  if (!c || c.trend === null || c.trend === undefined) return '';
  if (c.fase === 'definizione') {
    if (c.trend >= 2) return `Massimale stimato +${c.trend}% nell'ultimo mese, anche in definizione.`;
    if (c.trend >= -5) return 'Massimale stimato tenuto nell\'ultimo mese.';
    return `Massimale stimato ${c.trend}% nell'ultimo mese: in definizione ci sta.`;
  }
  // La seconda riga non deve contraddire la prima
  if (c.trend >= 2) return c.tipo === 'sotto' || c.tipo === 'calo' ? `Nell'ultimo mese però sei salito ${del(c.trend)}%.` : `Qui sei salito ${del(c.trend)}% nell'ultimo mese.`;
  if (c.trend <= -3 && !['sali', 'doppio', 'fermo'].includes(c.tipo)) return `Ultimo mese ${c.trend}%: oggi si inverte la rotta.`;
  return '';
}

// Confronto di una serie appena spuntata con la stessa serie della volta scorsa
export function confrontoSerie(s, prev) {
  if (!prev) return null;
  const kg = num(s.kg), kgP = num(prev.kg), reps = num(s.reps), repsP = num(prev.reps);
  if (kg > kgP + 0.001) return `+${fmt(kg - kgP)} kg`;
  if (Math.abs(kg - kgP) < 0.001 && reps > repsP) return `+${reps - repsP} rep`;
  if (Math.abs(kg - kgP) < 0.001 && reps === repsP) return fase() === 'definizione' ? 'tenuto' : 'uguale';
  return null;
}
