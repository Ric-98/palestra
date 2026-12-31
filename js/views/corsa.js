// Tab Corsa: le corse fatte, la prossima nei dettagli, cosa viene dopo e andamento.
// Il piano lo scrive Claude in corse.json (repository privato) e lo rivede dopo ogni corsa: si
// cambia senza pubblicare l'app.
import { html, raw, icone, formattaData, mostraFoglio } from '../ui.js';
import { vai } from '../router.js';
import * as A from '../allenamenti.js';
import * as R from '../corse.js';
import { graficoLinea } from '../grafici.js';

const nomeTratto = (t) => (t.tipo === 'corsa' ? 'Corsa' : 'Camminata');
const IN_VISTA = 3; // le corse più recenti in cima; le altre si aprono con un tocco
const giorno = (d) => formattaData(d, { weekday: 'long', day: 'numeric', month: 'long' });

function dettagli(s, zona) {
  return html`<div class="plan-table corsa-piano">${s.blocchi.map((b) => (b.tratti
    ? html`<div class="plan-row"><span>${b.ripeti} volte</span><span>${b.tratti.map((t) => `${t.min}' ${nomeTratto(t).toLowerCase()}`).join(' + ')}</span></div>`
    : html`<div class="plan-row piano"><span>${b.min}'</span><span>${nomeTratto(b)}</span></div>`))}</div>
    <div class="mini-stats">
      <div><span>Totale</span><strong>${R.minuti(s)} min</strong></div>
      <div><span>Di corsa</span><strong>${R.minuti(s, 'corsa')} min</strong></div>
      ${zona ? html`<div><span>Battiti</span><strong>${zona.da}-${zona.a}</strong></div>` : ''}
    </div>`;
}

export function renderCorsa(el) {
  const piano = R.piano();
  const p = piano && piano.prossima;
  const corse = A.tutti().filter(A.eCorsa);
  const tetto = R.tettoMetri();
  // corsa arrivata dopo l'ultima revisione del piano: la prossima non ne tiene ancora conto
  const daRivedere = piano && corse[0] && !(piano.fatte || []).some((f) => f.corsa === corse[0].id);
  const conPasso = corse.map((a) => ({ a, passo: R.passoInCorsa(a) })).filter((x) => x.passo).reverse().slice(-12);
  const esito = (a) => ((piano && piano.fatte) || []).find((f) => f.corsa === a.id);

  const riga = (a) => html`
      <button type="button" class="list-item" data-id="${a.id}">
        <span class="li-body"><div class="li-title">${a.titolo}</div><div class="li-sub">${formattaData(new Date(a.inizio), { weekday: 'short', day: 'numeric', month: 'short' })} · ${R.riassunto(a)}</div>${esito(a) ? html`<div class="li-sub">${esito(a).esito}</div>` : ''}</span>
        <span class="li-right">${raw(icone.chevron)}</span>
      </button>`;

  el.innerHTML = html`
    <header class="page-head"><h1 class="page-title">Corsa</h1></header>

    ${p && piano.obiettivo ? html`<p class="muted small" style="margin:-10px 0 14px">${piano.obiettivo}</p>` : ''}
    <h2 class="section-title">Le tue corse</h2>
    ${corse.length ? html`<div class="list">${corse.slice(0, IN_VISTA).map(riga)}</div>
      ${corse.length > IN_VISTA ? html`<details class="corsa-altre"><summary>Vedi le altre (${corse.length - IN_VISTA})</summary><div class="list">${corse.slice(IN_VISTA).map(riga)}</div></details>` : ''}` : html`<div class="card"><div class="empty"><h3>Nessuna corsa</h3><p>${R.collegata() ? 'Manda a Claude gli screenshot di Fitness: la corsa compare qui.' : 'Per vedere piano e corse collega la copia su GitHub dal Profilo.'}</p></div></div>`}

    ${p ? html`
      <h2 class="section-title">Prossima corsa</h2>
      <div class="card prossimo">
        <p class="card-title">${p.titolo}</p>
        <p class="card-sub">${R.giorniUtili().map(giorno).join(' o ')}</p>
        ${daRivedere ? html`<p class="corsa-motivo">Il piano non tiene ancora conto dell'ultima corsa: Claude lo rivede da quei dati.</p>` : ''}
        ${dettagli(p, piano.zona)}
        ${p.ritmo ? html`<p class="card-sub" style="margin-top:10px">Ritmo: ${p.ritmo}</p>` : ''}
        ${p.nota ? html`<p class="card-sub" style="margin-top:4px">${p.nota}</p>` : ''}
        ${tetto ? html`<p class="card-sub" style="margin-top:4px">Al massimo ${A.formattaKg(tetto / 1000)} km in tutto, camminate comprese.</p>` : ''}
        ${p.breve ? html`<button type="button" class="btn small" id="btn-breve" style="margin-top:12px">Oggi non è giornata? Versione corta</button>` : ''}
      </div>
      ${piano.motivo ? html`<h2 class="section-title">Perché questa</h2>
      <div class="card"><p class="card-sub">${piano.motivo}</p>${piano.aggiornato ? html`<p class="muted small" style="margin:8px 0 0">Piano rivisto il ${formattaData(new Date(piano.aggiornato + 'T12:00:00'), { day: 'numeric', month: 'long' })}</p>` : ''}</div>` : ''}

      ${(piano.regole || []).length || (piano.poi || []).length ? html`<details class="corsa-avanti">
        <summary class="list-item"><span class="li-body"><span class="li-title">Come si va avanti</span></span><span class="li-right">${raw(icone.chevron)}</span></summary>
        ${(piano.regole || []).length ? html`<div class="card"><ul class="corsa-regole">${piano.regole.map((r) => html`<li>${r}</li>`)}</ul></div>` : ''}
        ${(piano.poi || []).length ? html`<h2 class="section-title">Poi, indicativamente</h2>
        <div class="list">${piano.poi.map((s) => html`
          <div class="list-item">
            <span class="corsa-num ${s.tappa ? 'ora' : ''}">${s.tappa ? raw(icone.trofeo) : ''}</span>
            <span class="li-body"><div class="li-title">${s.titolo}</div>${s.nota ? html`<div class="li-sub">${s.nota}</div>` : ''}</span>
          </div>`)}</div>` : ''}
      </details>` : ''}` : ''}

    ${conPasso.length > 1 ? html`
      <h2 class="section-title">Passo nei tratti di corsa</h2>
      <div class="card">${raw(graficoLinea({ punti: conPasso.map((x) => ({ etichetta: formattaData(new Date(x.a.inizio), { day: 'numeric', month: 'short' }), valore: x.passo })), formatoY: R.formattaPasso, altezza: 180 }))}
        <p class="card-sub">Più in basso vuol dire più veloce.</p></div>` : ''}
  `.toString();

  el.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => vai('/storico/' + b.dataset.id); });
  const breve = el.querySelector('#btn-breve');
  if (breve) breve.onclick = () => mostraFoglio({ titolo: p.breve.titolo, corpoHtml: dettagli(p.breve, piano.zona).toString() + html`<p class="card-sub" style="margin-top:10px">Per pioggia, freddo o gambe stanche. Conta come corsa della settimana.</p>` });
}
