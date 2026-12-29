// iPhone, tastiera e barre fisse. Se si scrive in un campo vicino alla fine della pagina, iOS non può
// scorrere oltre e sposta la "finestra" visibile; chiusa la tastiera a volte non la rimette a posto
// (visualViewport.offsetTop resta alto, difetto noto di WebKit) e tutto ciò che è fisso resta a metà
// schermo. Qui: 1) mentre si scrive c'è spazio in fondo, così la pagina scorre e basta;
// 2) se lo spostamento resta comunque, le parti fisse si riportano al loro posto.
const vv = window.visualViewport;
const radice = document.documentElement;
const CAMPI = 'input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select';
const scrive = () => !!(document.activeElement && document.activeElement.matches(CAMPI));

function spostamento() {
  if (!vv || scrive() || Math.abs(vv.scale - 1) > 0.01) return 0;
  return vv.offsetTop > 1 ? vv.offsetTop : 0;
}
function allinea() {
  const d = spostamento();
  radice.classList.toggle('schermo-spostato', d > 0);
  if (d) radice.style.setProperty('--spostato', d + 'px');
  else radice.style.removeProperty('--spostato');
}
// Prima un piccolo scorrimento, che di solito basta a far rimettere le cose a posto a iOS
function raddrizza() {
  if (spostamento()) { window.scrollBy(0, -1); window.scrollBy(0, 1); }
  requestAnimationFrame(allinea);
}

// Lo spazio in più si toglie solo quando non si vede, così la pagina non salta
export function spazioTastiera(si) { document.body.classList.toggle('spazio-tastiera', si); }
function togliSpazio() {
  if (!document.body.classList.contains('spazio-tastiera') || scrive()) return;
  const extra = parseFloat(getComputedStyle(radice).getPropertyValue('--spazio-tastiera')) || 0;
  if (window.scrollY + window.innerHeight <= radice.scrollHeight - extra) spazioTastiera(false);
}

export function avviaSchermo() {
  document.addEventListener('focusout', () => {
    // la tastiera ci mette circa 300 ms a chiudersi
    setTimeout(raddrizza, 350);
    setTimeout(() => { raddrizza(); togliSpazio(); }, 750);
  });
  document.addEventListener('focusin', allinea);
  window.addEventListener('scroll', togliSpazio, { passive: true });
  if (!vv) return;
  vv.addEventListener('scroll', () => { if (radice.classList.contains('schermo-spostato')) allinea(); });
  vv.addEventListener('resize', () => { if (radice.classList.contains('schermo-spostato')) allinea(); });
}
