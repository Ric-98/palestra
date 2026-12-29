// Anelli e movimenti della Home e delle schermate Sonno, Recupero e Forza.
// Ogni disegno nasce già finito: il movimento parte solo se si può (niente «Riduci movimento»),
// così se non parte si vede comunque la schermata giusta.
export const COLORI = { oro: '#D9B85C', chiaro: '#F3E5B8', scuro: '#94783A', spento: '#6b6351', grigio: '#444447', zona: '#8e8e93' };
const n1 = (x) => x.toFixed(1);
const riduci = window.matchMedia('(prefers-reduced-motion: reduce)');
export const siMuove = () => !riduci.matches && document.visibilityState === 'visible';

const punto = (c, r, gradi) => { const a = ((gradi - 90) * Math.PI) / 180; return [c + r * Math.cos(a), c + r * Math.sin(a)]; };
function arco(c, r, da, a) {
  const [x, y] = punto(c, r, da), [u, v] = punto(c, r, a);
  return `M${n1(x)},${n1(y)}A${r},${r} 0 ${a - da > 180 ? 1 : 0} 1 ${n1(u)},${n1(v)}`;
}

// ---- Anello sottile (Home) ----
const D1 = 104, SP1 = 8, R1 = (D1 - SP1) / 2;
const tratto = (quota) => {
  const q = Math.max(0, Math.min(1, quota));
  if (q <= 0) return '';
  return `<path d="${arco(D1 / 2, R1, 0, Math.min(359.9, q * 360))}" fill="none" stroke="${COLORI.oro}" stroke-width="${SP1}" stroke-linecap="round"/>`;
};
const pallino1 = (gradi) => { const [x, y] = punto(D1 / 2, R1, gradi); return `<circle cx="${n1(x)}" cy="${n1(y)}" r="7.5" fill="${COLORI.oro}" stroke="#0c0c0d" stroke-width="3"/>`; };
/** quota: quanto è pieno (0-1). gradi: invece del pieno, un pallino sulla zona dei valori soliti. */
export function anelloSottile({ quota = 0, gradi = null }) {
  const fondo = `<circle cx="${D1 / 2}" cy="${D1 / 2}" r="${R1}" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="${SP1}"/>`;
  const zona = gradi === null ? '' : `<path d="${arco(D1 / 2, R1, -60, 60)}" fill="none" stroke="${COLORI.zona}" stroke-width="${SP1}" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 ${D1} ${D1}" aria-hidden="true">${fondo}${zona}<g data-su>${gradi === null ? tratto(quota) : pallino1(gradi)}</g></svg>`;
}
export function muoviSottile(svg, { quota = 0, gradi = null }, ritardo) {
  const g = svg.querySelector('[data-su]');
  return muovi(900, ritardo, (t) => { g.innerHTML = gradi === null ? tratto(quota * t) : pallino1(-60 + (gradi + 60) * t); });
}

// Dove sta il valore rispetto al solito: 0° è la media, ±60° i bordi della zona solita
export const gradiDaZ = (z, soglia) => Math.max(-150, Math.min(150, (z / soglia) * 60));

// ---- Anello a pezzi (schermate) ----
/** lista: [da, a, colore] in gradi. */
function fette(D, sp, lista) {
  const c = D / 2, k = sp * 0.42, re = c - k / 2, ri = c - sp + k / 2, ea = (k / 2 / re) * 57.3, ia = (k / 2 / ri) * 57.3;
  const p = (r, g) => punto(c, r, g).map(n1).join(',');
  let o = '';
  for (const [da, a, colore] of lista) {
    if (a - da >= 359.9) { o += `<circle cx="${c}" cy="${c}" r="${c - sp / 2}" fill="none" stroke="${colore}" stroke-width="${sp}"/>`; continue; }
    const A = da + 2, B = a - 2;
    if (B - A < 2 * ia + 0.5) continue;
    const g = (x) => (B - A - 2 * x > 180 ? 1 : 0);
    o += `<path d="M${p(re, A + ea)}A${re},${re} 0 ${g(ea)} 1 ${p(re, B - ea)}L${p(ri, B - ia)}A${ri},${ri} 0 ${g(ia)} 0 ${p(ri, A + ia)}Z" fill="${colore}" stroke="${colore}" stroke-width="${n1(k)}" stroke-linejoin="round"/>`;
  }
  return o;
}
/** Quote → pezzi in fila da mezzogiorno. Una quota piccola resta visibile (almeno 14°). */
export function inFila(quote) {
  const v = quote.filter((q) => q[0] > 0), tot = v.reduce((s, q) => s + q[0], 0);
  const larghi = v.map((q) => Math.max(14, (q[0] / tot) * 360)), somma = larghi.reduce((s, x) => s + x, 0);
  let a = 0;
  return v.map((q, i) => { const w = (larghi[i] / somma) * 360, r = [a, a + w, q[1]]; a += w; return r; });
}
const pallino2 = (D, sp, gradi) => { const [x, y] = punto(D / 2, (D - sp) / 2, gradi); return `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(sp * 0.33)}" fill="#fff" stroke="#000" stroke-width="${n1(sp * 0.1)}"/>`; };
const LATO = 290, SPESSO = 54, SOTTILE = 22; // SOTTILE: lo spessore degli anelli della Home, a questa scala
/** a = { fondo, sopra, gradi }: pezzi spenti, pezzi accesi, pallino */
const pezzi = (a, D, sp) => fette(D, sp, a.fondo || []) + fette(D, sp, a.sopra || []) + (a.gradi === undefined ? '' : pallino2(D, sp, a.gradi));
export function anelloGrosso(a, D = LATO, sp = SPESSO) {
  return `<svg viewBox="0 0 ${D} ${D}" width="${D}" height="${D}" aria-hidden="true">${pezzi(a, D, sp)}</svg>`;
}

// ---- Dalla Home alla schermata e ritorno ----
// Entrando, l'anello toccato cresce fino a diventare quello grande; uscendo torna piccolo al suo
// posto. arrivo.da è dov'era l'anello della Home, solo mentre si disegna la schermata nuova.
export const arrivo = { da: null };
export const disegnoDi = new WeakMap(); // svg grande → i suoi pezzi
const centro = (r) => [r.left + r.width / 2, r.top + r.height / 2];
export function cresce(svg, a, da) {
  const r = svg.getBoundingClientRect(), [x, y] = centro(r), [x0, y0] = centro(da);
  // la schermata nuova parte sempre dall'inizio, anche se la Home era un po' scorsa
  const dy = y0 - (y + window.scrollY), m = svg.animate([
    { transform: `translate(${n1(x0 - x)}px,${n1(dy)}px) scale(${da.width / r.width})` },
    { transform: 'translateY(6px) scale(1.035)', offset: 0.72 }, { transform: 'none' },
  ], { duration: 680, easing: 'cubic-bezier(.3,.7,.2,1)' });
  const ferma = muovi(560, 0, (t) => { svg.innerHTML = pezzi(a, LATO, SOTTILE + (SPESSO - SOTTILE) * t); });
  return () => { m.cancel(); ferma(); };
}
/** strato: copia fissa dell'anello grande, che si rimpicciolisce sopra quello della Home. */
export function rimpicciolisce(strato, a, da, piccolo, durata) {
  const r = piccolo.getBoundingClientRect(), [x, y] = centro(r), [x0, y0] = centro(da);
  strato.style.cssText = `left:${da.left}px;top:${da.top}px;width:${da.width}px;height:${da.height}px`;
  const o = { duration: durata, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'both' };
  const moti = [
    strato.animate([{ transform: 'none' }, { transform: `translate(${n1(x - x0)}px,${n1(y - y0)}px) scale(${r.width / da.width})` }], o),
    strato.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: durata, fill: 'both' }),
    piccolo.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], { duration: durata, fill: 'backwards' }),
  ];
  const ferma = muovi(durata * 0.8, 0, (t) => { strato.innerHTML = `<svg viewBox="0 0 ${LATO} ${LATO}" width="100%" height="100%">${pezzi(a, LATO, SPESSO - (SPESSO - SOTTILE) * t)}</svg>`; });
  return () => { ferma(); moti.forEach((m) => m.cancel()); };
}

// ---- Movimenti ----
const morbido = (t) => 1 - (1 - t) ** 3.2;
/** Chiama passo(0…1) a ogni fotogramma. Restituisce la funzione per fermarsi (sempre alla fine del movimento). */
export function muovi(durata, ritardo, passo) {
  const via = performance.now() + ritardo;
  let id = 0, finito = false;
  const giro = () => {
    const t = Math.max(0, Math.min(1, (performance.now() - via) / durata));
    passo(morbido(t));
    if (t < 1) id = requestAnimationFrame(giro); else finito = true;
  };
  passo(0);
  id = requestAnimationFrame(giro);
  return () => { if (finito) return; finito = true; cancelAnimationFrame(id); passo(1); };
}
/** Il numero sale fino al suo valore; alla fine torna il testo di partenza, identico. */
export function conta(el, valore, scrivi, ritardo) {
  const testo = el.textContent;
  return muovi(1000, ritardo, (t) => { el.textContent = t >= 1 ? testo : scrivi(valore * t); });
}
const CURVA = 'cubic-bezier(.2,.8,.2,1)';
/** Quello che sta sotto l'anello: entra salendo; grafici e barre si disegnano quando si arriva a vederli. */
export function entra(el, ritardo) {
  el.querySelectorAll('[data-entra]').forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: ritardo + Math.min(i, 6) * 70, easing: CURVA, fill: 'backwards' }));
  const cresce = (e, asse, i, attesa) => e.animate([{ transform: `scale${asse}(0)` }, { transform: 'none' }], { duration: 650, delay: attesa + i * 45, easing: CURVA, fill: 'backwards' });
  const parte = (blocco, attesa) => {
    if (blocco.dataset.disegna === 'linea') blocco.animate([{ clipPath: 'inset(-20px 100% -20px 0)' }, { clipPath: 'inset(-20px -20px -20px 0)' }], { duration: 900, delay: attesa, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'backwards' });
    else blocco.querySelectorAll('[data-barra]').forEach((b, i) => cresce(b, blocco.dataset.disegna, i, attesa));
  };
  const blocchi = Array.from(el.querySelectorAll('[data-disegna]'));
  if (typeof IntersectionObserver !== 'function') return () => {};
  blocchi.forEach((b) => b.classList.add('da-disegnare'));
  const inizio = performance.now() + ritardo + 120;
  const oss = new IntersectionObserver((voci) => {
    for (const v of voci) {
      if (!v.isIntersecting) continue;
      oss.unobserve(v.target);
      v.target.classList.remove('da-disegnare');
      parte(v.target, Math.max(0, inizio - performance.now()));
    }
  }, { threshold: 0.2 });
  blocchi.forEach((b) => oss.observe(b));
  return () => { oss.disconnect(); blocchi.forEach((b) => b.classList.remove('da-disegnare')); };
}
