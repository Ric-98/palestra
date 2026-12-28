// Tab Corsa: prossima seduta, piano, andamento e corse fatte.
// Il piano lo scrive Claude in corse.json (repository privato): si cambia senza pubblicare l'app.
import { html, raw, icone, conta, formattaData, mostraFoglio } from '../ui.js';
import { vai } from '../router.js';
import * as A from '../allenamenti.js';
import * as R from '../corse.js';
import { graficoLinea } from '../grafici.js';

const nomeTratto = (t) => (t.tipo === 'corsa' ? 'Corsa' : 'Camminata');
const minuti = (s, tipo) => (s.blocchi || []).reduce((m, b) => m + (b.ripeti || 1) * (b.tratti || [b]).reduce((n, t) => n + (!tipo || t.tipo === tipo ? t.min : 0), 0), 0);

function righeBlocchi(s) {
  return html`<div class="plan-table corsa-piano">${(s.blocchi || []).map((b) => (b.tratti
    ? html`<div class="plan-row"><span>${b.ripeti} volte</span><span>${b.tratti.map((t) => `${t.min}' ${nomeTratto(t).toLowerCase()}`).join(' + ')}</span></div>`
    : html`<div class="plan-row piano"><span>${b.min}'</span><span>${nomeTratto(b)}</span></div>`))}</div>`;
}
function dettagli(s, zona) {
  return html`${righeBlocchi(s)}
    <div class="mini-stats">
      <div><span>Totale</span><strong>${minuti(s)} min</strong></div>
      <div><span>Di corsa</span><strong>${minuti(s, 'corsa')} min</strong></div>
      ${zona ? html`<div><span>Battiti</span><strong>${zona.da}-${zona.a}</strong></div>` : ''}
    </div>
    ${s.ritmo ? html`<p class="card-sub" style="margin-top:10px">Ritmo: ${s.ritmo}</p>` : ''}
    ${s.nota ? html`<p class="card-sub" style="margin-top:4px">${s.nota}</p>` : ''}`;
}

export function renderCorsa(el) {
  const piano = R.piano();
  const corse = A.tutti().filter(A.eCorsa);
  const fatta = (s) => corse.find((a) => a.corsa.seduta === s.id);
  const sedute = piano ? piano.sedute : [];
  const prossima = sedute.find((s) => !fatta(s));
  const nFatte = sedute.filter(fatta).length;
  const conPasso = corse.map((a) => ({ a, passo: R.passoInCorsa(a) })).filter((x) => x.passo).reverse().slice(-12);

  el.innerHTML = html`
    <header class="page-head"><h1 class="page-title">Corsa</h1></header>

    ${prossima ? html`
      <h2 class="section-title">Prossima corsa</h2>
      <div class="card prossimo">
        <p class="card-title">${prossima.titolo}</p>
        ${dettagli(prossima, piano.zona)}
      </div>` : ''}

    ${piano ? html`
      <div class="row between" style="margin:28px 0 12px">
        <h2 class="section-title" style="margin:0">${piano.titolo}</h2>
        <span class="badge">${nFatte} di ${sedute.length}</span>
      </div>
      ${piano.obiettivo ? html`<p class="muted small" style="margin:-4px 0 12px">${piano.obiettivo}</p>` : ''}
      <div class="list">${sedute.map((s, i) => {
        const f = fatta(s);
        return html`<button type="button" class="list-item" data-seduta="${s.id}">
          <span class="corsa-num ${f ? 'fatta' : s === prossima ? 'ora' : ''}">${f ? raw(icone.check) : i + 1}</span>
          <span class="li-body"><div class="li-title">${s.titolo}</div><div class="li-sub">${f ? `${formattaData(new Date(f.inizio), { weekday: 'short', day: 'numeric', month: 'short' })} · ${R.formattaPasso(R.passoInCorsa(f) || R.passo(f.corsa))} /km` : `${minuti(s, 'corsa')} min di corsa`}</div></span>
          <span class="li-right">${raw(icone.chevron)}</span>
        </button>`;
      })}</div>
      ${(piano.regole || []).length ? html`<h2 class="section-title">Come si va avanti</h2>
      <div class="card"><ul class="corsa-regole">${piano.regole.map((r) => html`<li>${r}</li>`)}</ul></div>` : ''}` : ''}

    ${conPasso.length > 1 ? html`
      <h2 class="section-title">Passo nei tratti di corsa</h2>
      <div class="card">${raw(graficoLinea({ punti: conPasso.map((x) => ({ etichetta: formattaData(new Date(x.a.inizio), { day: 'numeric', month: 'short' }), valore: x.passo })), formatoY: R.formattaPasso, altezza: 180 }))}
        <p class="card-sub">Più in basso vuol dire più veloce.</p></div>` : ''}

    <h2 class="section-title">Le tue corse</h2>
    ${corse.length ? html`<div class="list">${corse.map((a) => html`
      <button type="button" class="list-item" data-id="${a.id}">
        <span class="li-body"><div class="li-title">${a.titolo}</div><div class="li-sub">${formattaData(new Date(a.inizio), { weekday: 'short', day: 'numeric', month: 'short' })} · ${R.riassunto(a)}</div></span>
        <span class="li-right">${raw(icone.chevron)}</span>
      </button>`)}</div>` : html`<div class="card"><div class="empty"><h3>Nessuna corsa</h3><p>${R.collegata() ? 'Manda a Claude gli screenshot di Fitness: la corsa compare qui.' : 'Per vedere piano e corse collega la copia su GitHub dal Profilo.'}</p></div></div>`}
  `.toString();

  el.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => vai('/storico/' + b.dataset.id); });
  el.querySelectorAll('[data-seduta]').forEach((b) => {
    b.onclick = () => {
      const s = sedute.find((x) => x.id === b.dataset.seduta);
      const f = fatta(s);
      if (f) vai('/storico/' + f.id);
      else mostraFoglio({ titolo: s.titolo, corpoHtml: dettagli(s, piano.zona).toString() });
    };
  });
}
