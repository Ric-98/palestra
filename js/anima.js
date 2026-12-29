// Passaggio da una schermata all'altra: quella vecchia esce di lato e la nuova entra, e nella
// barra in basso l'evidenziazione scivola da una sezione all'altra.
// Non usa la View Transitions API (sull'iPhone non si vedeva): la schermata vecchia si copia in
// uno strato a parte e si muovono i due strati con la Web Animations API.
import { arrivo, disegnoDi, rimpicciolisce } from './anelli.js';

const CURVA = 'cubic-bezier(.32,.72,0,1)'; // quella delle schermate di iOS
const view = document.getElementById('view');
const barra = document.getElementById('tabbar');
const tabs = Array.from(barra.querySelectorAll('.tab'));
const riduci = window.matchMedia('(prefers-reduced-motion: reduce)');

const pillola = document.createElement('i');
pillola.className = 'pillola';
barra.prepend(pillola);
let posto = null;   // dov'è la pillola adesso
let chiudi = null;  // porta subito alla fine il passaggio in corso

// Tornando indietro col dito dal bordo iOS muove già lui la schermata: non si anima due volte.
let mossaDaIos = false;
window.addEventListener('popstate', (e) => { mossaDaIos = !!e.hasUAVisualTransition; });

function leggiPosto() {
  const i = tabs.findIndex((t) => t.hasAttribute('aria-current'));
  return i < 0 || !tabs[i].offsetWidth ? null : { i, l: tabs[i].offsetLeft, w: tabs[i].offsetWidth };
}
function mettiPillola(p) { pillola.style.left = p.l + 'px'; pillola.style.width = p.w + 'px'; posto = p; }
function aggiornaPillola() { const p = leggiPosto(); if (p) mettiPillola(p); }
window.addEventListener('resize', aggiornaPillola);

function muoviPillola() {
  const b = leggiPosto(), a = posto;
  if (!b) return;
  mettiPillola(b);
  if (!a || a.i === b.i) return;
  const destra = b.l > a.l, passo = (b.l - a.l) * 0.45;
  // a metà strada si allunga verso la sezione nuova, poi si riassesta
  const meta = destra ? { left: a.l + passo + 'px', width: b.l + b.w - a.l - passo + 'px' } : { left: b.l + 'px', width: a.l + a.w + passo - b.l + 'px' };
  pillola.animate([
    { left: a.l + 'px', width: a.w + 'px', transform: 'none', easing: 'cubic-bezier(.4,0,.6,1)' },
    { ...meta, transform: 'scaleY(.9)', offset: 0.42, easing: 'cubic-bezier(.2,.9,.3,1)' },
    { left: b.l + (destra ? 3 : -3) + 'px', width: b.w + 'px', transform: 'scaleY(1.05)', offset: 0.75, easing: 'ease-in-out' },
    { left: b.l + 'px', width: b.w + 'px', transform: 'none' },
  ], { duration: 520 });
  tabs[b.i].querySelector('svg').animate([
    { transform: 'none' }, { transform: 'translateY(1px) scale(.84)', offset: 0.25 },
    { transform: 'translateY(-2px) scale(1.14)', offset: 0.62 }, { transform: 'none' },
  ], { duration: 520, easing: 'ease-out' });
}

function copiaSchermata() {
  const y = window.scrollY, copia = view.cloneNode(true);
  // un <select> copiato perde la scelta fatta, i campi quello che c'è scritto
  const campi = view.querySelectorAll('input, textarea, select');
  copia.querySelectorAll('input, textarea, select').forEach((c, i) => { if (c.type !== 'file') c.value = campi[i].value; if ('checked' in c) { c.checked = campi[i].checked; c.removeAttribute('name'); } });
  copia.removeAttribute('id');
  copia.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
  copia.removeAttribute('aria-live');
  copia.setAttribute('aria-hidden', 'true');
  copia.inert = true;
  copia.classList.add('strato');
  view.after(copia);
  copia.scrollTop = y;
  return copia;
}

// Fra la Home e Sonno, Recupero, Forza: la Home svanisce mentre il suo anello cresce, e viceversa.
// quale: 'sonno', 'recupero' o 'forza'. Restituisce false se l'anello non si vede: allora si scorre di lato.
const anelloHome = (quale) => view.querySelector(`[data-vai="/andamento/${quale}"] .ho-anello`);
function passaAnello(dentro, quale, disegna) {
  const e = dentro ? anelloHome(quale) : view.querySelector('.an-anello'), svg = e && e.querySelector('svg');
  if (!svg) return false;
  const da = svg.getBoundingClientRect(), a = dentro ? null : disegnoDi.get(svg);
  if (da.bottom < da.height * 0.5 || (!dentro && !a)) return false;
  e.style.visibility = 'hidden'; // nella copia l'anello non c'è: si muove a parte
  const vecchia = copiaSchermata();
  vecchia.classList.add('sopra');
  arrivo.da = dentro ? da : null;
  try { disegna(); } catch (err) { vecchia.remove(); throw err; } finally { arrivo.da = null; }
  aggiornaPillola();
  const durata = dentro ? 300 : 560, moti = [vecchia.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `scale(${dentro ? 1.06 : 0.97})` }], { duration: 300, easing: 'ease-out', fill: 'forwards' })];
  let strato = null, ferma = () => {};
  const piccolo = dentro ? null : anelloHome(quale);
  if (piccolo) {
    strato = document.createElement('div');
    strato.className = 'anello-volo';
    strato.setAttribute('aria-hidden', 'true');
    view.after(strato);
    ferma = rimpicciolisce(strato, a, da, piccolo, durata);
  }
  const fine = () => {
    if (chiudi !== fine) return;
    chiudi = null;
    clearTimeout(riserva);
    ferma();
    moti.forEach((m) => m.cancel());
    vecchia.remove();
    if (strato) strato.remove();
  };
  const riserva = setTimeout(fine, durata + 20);
  chiudi = fine;
  return true;
}

/** tipo: 'dentro' o 'fuori' (vedi passaAnello), 'avanti', 'indietro', 'tab' oppure null (stessa schermata ridisegnata, niente movimento). */
export function passa(tipo, disegna, quale) {
  if (chiudi) chiudi();
  const daIos = mossaDaIos;
  mossaDaIos = false;
  if (!tipo || daIos || riduci.matches || document.visibilityState !== 'visible' || !view.animate) { disegna(); aggiornaPillola(); return; }
  if (tipo === 'dentro' || tipo === 'fuori') {
    if (passaAnello(tipo === 'dentro', quale, disegna)) return;
    tipo = tipo === 'dentro' ? 'avanti' : 'indietro';
  }
  const prima = posto;
  let vecchia = null;
  try { vecchia = copiaSchermata(); } catch (e) { console.warn('animazione', e); }
  try { disegna(); } catch (e) { if (vecchia) vecchia.remove(); throw e; }
  muoviPillola();
  if (!vecchia) return;
  const verso = tipo === 'tab' ? (prima && posto.i < prima.i ? -1 : 1) : tipo === 'avanti' ? 1 : -1;
  const y = window.scrollY;
  view.classList.add('strato');
  view.scrollTop = y;
  const sopra = tipo === 'indietro' ? vecchia : view;
  sopra.classList.add('sopra');
  const o = { duration: tipo === 'tab' ? 460 : 500, easing: CURVA, fill: 'both' };
  const fuori = (x) => ({ transform: `translateX(${x}%)`, opacity: 1 }), fermo = { transform: 'none', opacity: 1 }, sotto = { transform: 'translateX(-30%)', opacity: 0.5 };
  const moti = tipo === 'tab' ? [vecchia.animate([fermo, fuori(-100 * verso)], o), view.animate([fuori(100 * verso), fermo], o)]
    : tipo === 'avanti' ? [vecchia.animate([fermo, sotto], o), view.animate([fuori(100), fermo], o)]
      : [vecchia.animate([fermo, fuori(100)], o), view.animate([sotto, fermo], o)];
  const fine = () => {
    if (chiudi !== fine) return;
    chiudi = null;
    clearTimeout(riserva);
    const dove = view.scrollTop;
    moti.forEach((m) => m.cancel());
    vecchia.remove();
    view.classList.remove('strato', 'sopra');
    window.scrollTo(0, dove);
  };
  const riserva = setTimeout(fine, o.duration + 250); // se l'app va in secondo piano a metà
  chiudi = fine;
  moti[1].onfinish = fine;
}
