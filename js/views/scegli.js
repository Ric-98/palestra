// Foglio "Aggiungi esercizio": ricerca nel catalogo, blocchi della scheda, esercizio nuovo.
// Lo usano il registro dell'allenamento e l'editor del giorno.
import { esc, toast, mostraFoglio } from '../ui.js';
import { tuttiEsercizi, gruppiMuscolari, creaEsercizio } from '../dati.js';

export function scegliEsercizio({ blocchi = [], onScelta, onBlocco }) {
  const gruppi = {};
  for (const e of tuttiEsercizi()) (gruppi[e.gruppo || 'Altro'] ||= []).push(e);
  const chiudi = mostraFoglio({
    titolo: 'Aggiungi esercizio',
    corpoHtml: `
      <input class="input" id="cerca-ex" type="search" placeholder="Cerca o scrivi un nome nuovo" autocomplete="off" style="margin-bottom:12px">
      <div class="lista-ex">
        ${blocchi.map((b) => `<button type="button" class="scelta blocco" data-blocco="${esc(b.id)}">${esc(b.nome)} <span class="muted small">· ${b.esercizi.length} esercizi</span></button>`).join('')}
        ${Object.keys(gruppi).sort().map((g) => `<div class="lista-gruppo">${esc(g)}</div>${gruppi[g].sort((a, b) => a.nome.localeCompare(b.nome)).map((e) => `<button type="button" class="scelta" data-ex-id="${esc(e.id)}" data-nome="${esc(e.nome.toLowerCase())}">${esc(e.nome)}</button>`).join('')}`).join('')}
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
      b.hidden = !!q && !b.dataset.nome.includes(q);
      if (!b.hidden) visti++;
      if (b.dataset.nome === q) uguale = true;
    });
    foglio.querySelectorAll('.lista-gruppo, [data-blocco]').forEach((x) => { x.hidden = !!q; });
    foglio.querySelector('#ex-nessuno').hidden = !q || visti > 0;
    crea.hidden = !q || uguale;
    crea.textContent = `Crea «${nome}»`;
  };
  foglio.querySelectorAll('[data-ex-id]').forEach((b) => { b.onclick = () => { chiudi(); onScelta(b.dataset.exId); }; });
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
