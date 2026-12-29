import { route, avviaRouter, vai } from './router.js';
import { richiediPersistenza } from './store.js';
import { caricaDati } from './dati.js';
import { caricaStoricoIncluso } from './storico-incluso.js';
import { avviaBenvenuto } from './benvenuto.js';
import { inviaPiano, aggiornaPiano, quandoArrivanoDati } from './sync.js';
import { aggiornaCorse } from './corse.js';
import { aggiornaSalute } from './salute.js';
import { aggiornaPesi } from './misure.js';
import { avviaSchermo } from './schermo.js';
import { conta, toast } from './ui.js';
import { inCorso } from './corrente.js';
import { formattaOrologio } from './allenamenti.js';
import { ascoltaRiposo, letto } from './timer.js';
import { renderHome } from './views/home.js';
import { renderAllenamento } from './views/allenamento.js';
import { renderGiorno } from './views/scheda.js';
import { renderModifica } from './views/modifica.js';
import { renderAllena } from './views/allena.js';
import { renderStorico, renderDettaglio } from './views/storico.js';
import { renderAlimentazione } from './views/alimentazione.js';
import { renderDieta } from './views/dieta.js';
import { renderConvertitore } from './views/convertitore.js';
import { renderCorsa } from './views/corsa.js';
import { renderSonno } from './views/sonno.js';
import { renderProfilo } from './views/profilo.js';
import { renderStatistiche } from './views/statistiche.js';
import { renderEsercizi, renderEsercizio } from './views/esercizi.js';
import { renderMisure } from './views/misure.js';
import { renderCalendario } from './views/calendario.js';

const view = document.getElementById('view');
const tabs = Array.from(document.querySelectorAll('.tabbar .tab'));

route('/home', renderHome);
route('/allenamento', renderAllenamento);
route('/giorno/:scheda/:giorno', renderGiorno);
route('/modifica/:scheda/:giorno', renderModifica);
route('/allena', renderAllena);
route('/storico', renderStorico);
route('/storico/:id', renderDettaglio);
route('/alimentazione', renderAlimentazione);
route('/dieta/:id', renderDieta);
route('/dieta/:id/:pasto', renderDieta);
route('/convertitore', renderConvertitore);
route('/convertitore/:alimento/:g', renderConvertitore);
route('/corsa', renderCorsa);
route('/sonno', renderSonno);
route('/profilo', renderProfilo);
route('/statistiche', renderStatistiche);
route('/esercizi', renderEsercizi);
route('/esercizio/:id', renderEsercizio);
route('/misure', renderMisure);
route('/calendario', renderCalendario);

// Profondità delle schermate per decidere la direzione della transizione
const PROFONDITA = { home: 0, allenamento: 0, corsa: 0, sonno: 0, alimentazione: 0, statistiche: 2, esercizi: 2, misure: 2, calendario: 2, allena: 2, esercizio: 3, modifica: 2 };
function profondita(path) {
  const segs = path.split('/').filter(Boolean);
  let d = PROFONDITA[segs[0]];
  if (d === undefined) d = 1;
  if (segs[0] === 'storico' && segs.length > 1) d = 2;
  return d;
}
let pathPrecedente = null;
const riduciMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const TAB_DI = { home: 'home', profilo: 'home', statistiche: 'home', esercizi: 'home', esercizio: 'home', misure: 'home', calendario: 'home', allenamento: 'allenamento', giorno: 'allenamento', modifica: 'allenamento', allena: 'allenamento', storico: 'allenamento', corsa: 'corsa', sonno: 'sonno', alimentazione: 'alimentazione', dieta: 'alimentazione', convertitore: 'alimentazione' };
let smonta = null;

async function avvia() {
  avviaBenvenuto(); // prima di tutto, così non si vede la schermata sotto
  try {
    await caricaDati();
    await caricaStoricoIncluso();
  } catch (e) {
    view.innerHTML = '<div class="empty"><h3>Dati non caricati</h3><p>Controlla la connessione e riapri l\'app.</p></div>';
    console.error(e);
    return;
  }
  avviaRouter('/home', (path, r, params) => {
    const tab = TAB_DI[path.split('/')[1]] || '';
    for (const a of tabs) {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const disegna = () => {
      if (typeof smonta === 'function') { try { smonta(); } catch (e) { console.warn(e); } }
      smonta = null;
      view.innerHTML = '';
      const esito = r.handler(view, params);
      if (typeof esito === 'function') smonta = esito;
      window.scrollTo(0, 0);
      agganciaTitolo();
      aggiornaBarraCorso(path);
    };
    const primaVolta = pathPrecedente === null;
    const dPrima = primaVolta ? 0 : profondita(pathPrecedente);
    const dDopo = profondita(path);
    document.documentElement.dataset.nav = dDopo > dPrima ? 'avanti' : dDopo < dPrima ? 'indietro' : 'tab';
    pathPrecedente = path;
    // La schermata va disegnata una volta sola; se la transizione non parte (pagina non
    // in primo piano, browser che la salta) dopo 250 ms si disegna comunque.
    let disegnata = false;
    const unaVolta = () => { if (disegnata) return; disegnata = true; disegna(); };
    if (!primaVolta && !riduciMovimento && typeof document.startViewTransition === 'function' && document.visibilityState === 'visible') {
      try {
        const vt = document.startViewTransition(unaVolta);
        if (vt && vt.finished) vt.finished.catch(() => {});
        if (vt && vt.ready) vt.ready.catch(() => {});
        if (vt && vt.updateCallbackDone) vt.updateCallbackDone.catch(() => {});
      } catch (e) { unaVolta(); }
      setTimeout(unaVolta, 250);
    } else {
      unaVolta();
    }
  });
  cercaCorse();
}

// ---- Allenamento in corso, visto dalle altre schermate ----
// In Allenamento c'è già la scheda "Allenamento in corso": lì la riga non serve.
const barraCorso = document.getElementById('barra-corso');
barraCorso.onclick = () => vai('/allena');
function aggiornaBarraCorso(path) {
  const w = path === '/allena' || path === '/allenamento' ? null : inCorso();
  barraCorso.hidden = !w;
  document.body.classList.toggle('con-barra', !!w);
  if (!w) return;
  document.getElementById('bc-nome').textContent = (w.modifica ? 'Modifica · ' : '') + w.titolo;
  tempoBarraCorso();
}
function tempoBarraCorso() {
  if (barraCorso.hidden) return;
  const t = letto();
  document.getElementById('bc-tempo').textContent = !t.attivo ? '' : t.restante > 0 ? formattaOrologio(t.restante) : 'riposo finito';
}
ascoltaRiposo(tempoBarraCorso);
avviaSchermo();

// ---- Titolo che reagisce allo scorrimento (stile iOS) ----
// Tirando la pagina oltre l'inizio il titolo grande si allunga un poco (l'elastico è quello di
// iOS); scorrendo in giù il titolo grande sfuma e compare quello piccolo nella barra in alto.
const compatto = document.getElementById('titolo-compatto');
let titoloGrande = null;
let rafTitolo = 0;
function agganciaTitolo() {
  titoloGrande = view.querySelector('.page-title');
  if (compatto) compatto.textContent = titoloGrande ? titoloGrande.textContent.trim() : '';
  aggiornaTitolo();
}
function aggiornaTitolo() {
  rafTitolo = 0;
  const y = window.scrollY;
  if (titoloGrande) {
    const tira = Math.max(0, -y);
    const p = Math.max(0, Math.min(1, (y - 8) / 36));
    titoloGrande.style.transform = tira ? `scale(${1 + Math.min(tira, 160) / 650})` : p ? `translateY(${p * 6}px) scale(${1 - p * 0.08})` : '';
    titoloGrande.style.opacity = String(1 - p);
    if (compatto) compatto.classList.toggle('su', p >= 0.95);
  } else if (compatto) compatto.classList.remove('su');
}
window.addEventListener('scroll', () => { if (!rafTitolo) rafTitolo = requestAnimationFrame(aggiornaTitolo); }, { passive: true });

// Copia su GitHub: all'apertura, quando torna la rete e quando l'app va in secondo piano
setTimeout(aggiornaPiano, 4000);
window.addEventListener('online', aggiornaPiano);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') inviaPiano(); else { cercaCorse(); aggiornaPiano(); } });
quandoArrivanoDati(ridisegnaSePossibile); // allenamenti fatti su un altro dispositivo

// Corse inserite da Claude: si cercano all'apertura e ogni volta che si torna nell'app.
// La schermata si ridisegna solo dove si vedono, mai durante un allenamento o una modifica.
const CON_DATI = ['/home', '/corsa', '/sonno', '/allenamento', '/storico', '/profilo', '/calendario', '/statistiche'];
function ridisegnaSePossibile() {
  if (CON_DATI.includes(pathPrecedente) && !document.querySelector('.sheet-backdrop')) window.dispatchEvent(new Event('hashchange'));
}
async function cercaCorse() {
  aggiornaSalute().then((nuovi) => { if (nuovi) ridisegnaSePossibile(); }).catch((e) => console.warn('salute', e));
  aggiornaPesi().then((n) => { if (!n) return; ridisegnaSePossibile(); toast(conta(n, 'pesata aggiornata', 'pesate aggiornate'), 3000); inviaPiano(); }).catch((e) => console.warn('pesi', e));
  try {
    const { nuove, aggiornate, pianoNuovo } = await aggiornaCorse();
    if (!nuove && !aggiornate && !pianoNuovo) return;
    ridisegnaSePossibile();
    toast(nuove ? conta(nuove, 'corsa aggiunta allo storico', 'corse aggiunte allo storico') : aggiornate ? 'Corsa aggiornata' : 'Piano di corsa aggiornato', 3000);
    inviaPiano();
  } catch (e) { console.warn('corse', e); }
}

richiediPersistenza();
avvia();

// ---- Aggiornamenti automatici (service worker) ----
let swReg = null;
let bloccoAutoAggiornamento = false; // lo step 2 lo alza durante un allenamento
let ricaricando = false;
let workerInAttesa = null;

export function bloccaAutoAggiornamento(valore) {
  bloccoAutoAggiornamento = !!valore;
  if (!bloccoAutoAggiornamento && workerInAttesa) applicaAggiornamento(workerInAttesa);
}

function applicaAggiornamento(worker) {
  worker.postMessage({ tipo: 'SKIP_WAITING' });
}

function nuovaVersionePronta(worker) {
  workerInAttesa = worker;
  if (!bloccoAutoAggiornamento) { applicaAggiornamento(worker); return; }
  const banner = document.getElementById('update-banner');
  banner.hidden = false;
  document.getElementById('update-btn').onclick = () => { banner.hidden = true; applicaAggiornamento(worker); };
}

async function registraServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  let avevaController = !!navigator.serviceWorker.controller;
  try {
    swReg = await navigator.serviceWorker.register('sw.js');
    if (swReg.waiting && avevaController) nuovaVersionePronta(swReg.waiting);
    swReg.addEventListener('updatefound', () => {
      const nuovo = swReg.installing;
      if (!nuovo) return;
      nuovo.addEventListener('statechange', () => {
        if (nuovo.state === 'installed' && navigator.serviceWorker.controller) nuovaVersionePronta(nuovo);
      });
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!avevaController) { avevaController = true; return; } // prima installazione: niente ricarica
      if (ricaricando) return;
      ricaricando = true;
      location.reload();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') swReg.update().catch(() => {});
    });
  } catch (e) {
    console.warn('Service worker non registrato', e);
  }
}

export async function controllaAggiornamenti() {
  if (!swReg) return 'non-disponibile';
  try {
    await swReg.update();
  } catch (e) {
    return 'non-disponibile';
  }
  return (swReg.installing || swReg.waiting) ? 'trovato' : 'aggiornato';
}

registraServiceWorker();
