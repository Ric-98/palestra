// Foglio "Aggiungi esercizio": ricerca nel catalogo, blocchi della scheda, esercizio nuovo.
// Nel registro ci sono prima gli esercizi della scheda, giorno per giorno; il catalogo intero esce cercando.
// Lo usano il registro dell'allenamento e l'editor del giorno.
import { esc, toast, mostraFoglio } from '../ui.js';
import { tuttiEsercizi, gruppiMuscolari, creaEsercizio } from '../dati.js';

export function scegliEsercizio({ giorni = [], blocchi = [], onScelta, onBlocco, onVoce }) {
  const gruppi = {};
  for (const e of tuttiEsercizi()) (gruppi[e.gruppo || 'Altro'] ||= []).push(e);
  const chiudi = mostraFoglio({
    titolo: 'Aggiungi esercizio',
    corpoHtml: `
      <input class="input" id="cerca-ex" type="search" placeholder="${giorni.length ? 'Cerca un altro esercizio' : 'Cerca o scrivi un nome nuovo'}" autocomplete="off" style="margin-bottom:12px">
      <div class="lista-ex">
        ${blocchi.map((b) => `<button type="button" class="scelta blocco" data-blocco="${esc(b.id)}">${esc(b.nome)} <span class="muted small">· ${b.esercizi.length} esercizi</span></button>`).join('')}
        ${giorni.map((g, i) => `<div class="lista-gruppo" data-giorno>${esc(g.nome)}</div>${g.voci.map((v, j) => `<button type="button" class="scelta" data-voce="${i}-${j}">${esc(v.nome)}${v.scheda ? ` <span class="muted small">· ${esc(v.scheda)}</span>` : ''}</button>`).join('')}`).join('')}
        ${Object.keys(gruppi).sort().map((g) => `<div class="lista-gruppo"${giorni.length ? ' hidden' : ''}>${esc(g)}</div>${gruppi[g].sort((a, b) => a.nome.localeCompare(b.nome)).map((e) => `<button type="button" class="scelta" data-ex-id="${esc(e.id)}" data-nome="${esc(e.nome.toLowerCase())}"${giorni.length ? ' hidden' : ''}>${esc(e.nome)}</button>`).join('')}`).join('')}
        <p class="muted nessuno" id="ex-nessuno" hidden>Nessun esercizio trovato.</p>
        <button type="button" class="scelta blocco" id="ex-crea" hidden></button>
      </div>`,
  });
  const foglio = chiudi.foglio;
  foglio.classList.add('sheet-alta');
  const cerca = foglio.querySelector('#cerca-ex');
  const crea = foglio.querySelector('#ex-crea');
  cerca.oninput = () => {
    const nome = cerca.value.trim(), q = nome.toLowerCase();
    let visti = 0, uguale = false;
    foglio.querySelectorAll('[data-ex-id]').forEach((b) => {
      b.hidden = q ? !b.dataset.nome.includes(q) : giorni.length > 0;
      if (!b.hidden) visti++;
      if (b.dataset.nome === q) uguale = true;
    });
    foglio.querySelectorAll('.lista-gruppo, [data-blocco], [data-voce]').forEach((x) => { x.hidden = !!q; });
    if (!q && giorni.length) foglio.querySelectorAll('.lista-gruppo:not([data-giorno])').forEach((x) => { x.hidden = true; });
    foglio.querySelector('#ex-nessuno').hidden = !q || visti > 0;
    crea.hidden = !q || uguale;
    crea.textContent = `Crea «${nome}»`;
  };
  foglio.querySelectorAll('[data-ex-id]').forEach((b) => { b.onclick = () => { chiudi(); onScelta(b.dataset.exId); }; });
  foglio.querySelectorAll('[data-voce]').forEach((b) => { b.onclick = () => { const [i, j] = b.dataset.voce.split('-'); chiudi(); onVoce(giorni[i].voci[j].voce); }; });
  foglio.querySelectorAll('[data-blocco]').forEach((b) => { b.onclick = () => { chiudi(); onBlocco(blocchi.find((x) => x.id === b.dataset.blocco)); }; });
  crea.onclick = () => { const nome = cerca.value.trim(); chiudi(); scegliGruppo(nome, onScelta); };
}

function scegliGruppo(nome, onScelta) {
  const chiudi = mostraFoglio({
    titolo: `Crea «${nome}»`,
    corpoHtml: `<p>Che muscoli allena?</p><div class="chips">${[...gruppiMuscolari(), 'Altro'].map((g) => `<button type="button" class="chip" data-gruppo="${esc(g)}">${esc(g)}</button>`).join('')}</div>`,
    chiudiTesto: 'Annulla',
  });
  chiudi.foglio.querySelectorAll('[data-gruppo]').forEach((b) => {
    b.onclick = () => {
      chiudi();
      const e = creaEsercizio(nome, b.dataset.gruppo);
      if (!e) { toast('Memoria del telefono piena: esercizio non creato', 3500); return; }
      onScelta(e.id);
    };
  });
}
