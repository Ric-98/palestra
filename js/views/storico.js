// Storico allenamenti: elenco e dettaglio.
import { html, raw, icone, conta, toast, conferma, mostraFoglio, formattaData } from '../ui.js';
import { vai, indietro } from '../router.js';
import * as A from '../allenamenti.js';
import * as C from '../corrente.js';
import { esercizio } from '../dati.js';
import { inizia } from './allenamento.js';
import { pagella } from '../traguardi.js';

// Allenamento appena terminato: la sua pagella si anima, una volta sola
let appenaFinito = null;
export function segnaAppenaFinito(id) { appenaFinito = id; }

// Pagella: anello dei miglioramenti, numeri che contano, traguardi sbloccati
function htmlPagella(pg) {
  const def = pg.fase === 'definizione';
  const buoni = def ? pg.progressione + pg.tenuti : pg.progressione;
  const quota = pg.totali ? buoni / pg.totali : 0;
  const frase = !pg.totali ? 'Primo giro con questi esercizi: da qui si misura tutto.'
    : pg.completate < 0.6 ? 'Allenamento più corto del previsto. Quello che hai fatto resta tuo.'
    : quota >= 0.7 ? (def ? 'In definizione e tieni tutto: allenamento da campione.' : 'Allenamento da manuale. Si cresce.')
    : quota >= 0.4 ? (def ? 'Hai tenuto il grosso. In definizione è oro.' : 'Buon passo avanti. La prossima ne prendi di più.')
    : (def ? 'Giornata dura, normale in definizione. Domani si riparte.' : 'Oggi si è tenuto duro. La prossima si spinge.');
  return html`<div class="card pagella-card">
    <div class="pagella" data-quota="${quota}">
      <svg class="pg-anello" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" class="pg-fondo"/><circle cx="22" cy="22" r="19" class="pg-arco" pathLength="100" style="stroke-dashoffset:${100 - quota * 100}"/></svg>
      <div class="pg-numeri">
        <div><span>${def ? 'Esercizi tenuti o migliorati' : 'Esercizi migliorati'}</span><strong data-conta="${buoni}" data-dopo=" su ${pg.totali}">${buoni} su ${pg.totali}</strong></div>
        <div><span>Record</span><strong data-conta="${pg.record}">${pg.record}</strong></div>
        ${pg.volumePerc === null ? '' : html`<div><span>Volume, rispetto alla volta prima</span><strong>${pg.volumePerc > 0 ? '+' : pg.volumePerc < 0 ? '−' : ''}${Math.abs(pg.volumePerc)}%</strong></div>`}
      </div>
    </div>
    <p class="pg-frase">${frase}</p>
    ${pg.nuovi.length ? html`<div class="pg-traguardi" style="margin:10px 0 0">${pg.nuovi.map((t) => html`<span class="pg-medaglia">${raw(icone.trofeo)}${t.testo}</span>`)}</div>` : ''}
  </div>`;
}
function animaPagella(box) {
  if (!box || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const arco = box.querySelector('.pg-arco');
  const quota = Number(box.dataset.quota) || 0;
  const numeri = Array.from(box.querySelectorAll('[data-conta]'));
  const D = 1100;
  const disegna = (e) => {
    arco.style.strokeDashoffset = String(100 - quota * 100 * e);
    for (const c of numeri) c.textContent = Math.round(Number(c.dataset.conta) * e).toLocaleString('it-IT') + (c.dataset.dopo || '');
  };
  disegna(0);
  let t0 = null;
  const passo = (n) => {
    if (t0 === null) t0 = n;
    const p = Math.min(1, (n - t0) / D);
    disegna(1 - Math.pow(1 - p, 3));
    if (p < 1) requestAnimationFrame(passo);
  };
  setTimeout(() => requestAnimationFrame(passo), 250);
  setTimeout(() => disegna(1), 2000); // anche se la pagina non era in primo piano
}

function riga(a) {
  const st = A.statistiche(a);
  return html`
    <button type="button" class="list-item" data-id="${a.id}">
      <span class="li-body">
        <div class="li-title">${a.titolo}</div>
        <div class="li-sub">${formattaData(new Date(a.inizio), { weekday: 'short', day: 'numeric', month: 'short' })} · ${A.formattaDurata(st.durataSec)} · ${st.volume.toLocaleString('it-IT')} kg · ${st.serie} serie</div>
      </span>
      <span class="li-right">${raw(icone.chevron)}</span>
    </button>`;
}

export function renderStorico(el) {
  const tutti = A.tutti();
  const mesi = new Map();
  for (const a of tutti) {
    const d = new Date(a.inizio);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (!mesi.has(k)) mesi.set(k, { titolo: formattaData(d, { month: 'long', year: 'numeric' }), voci: [] });
    mesi.get(k).voci.push(a);
  }
  el.innerHTML = html`
    <header class="page-head">
      <button type="button" class="icon-btn" id="btn-back" aria-label="Indietro">${raw(icone.indietro)}</button>
      <h1 class="page-title" style="font-size:24px">Storico</h1>
      <span style="width:44px"></span>
    </header>
    <p class="muted small" style="margin:0 4px 12px">${conta(tutti.length, 'allenamento', 'allenamenti')}</p>
    ${tutti.length ? Array.from(mesi.values()).map((m) => html`
      <h2 class="section-title" style="text-transform:capitalize">${m.titolo} <span class="muted small" style="font-weight:400">· ${m.voci.length}</span></h2>
      <div class="list">${m.voci.map(riga)}</div>`) : html`<div class="card"><div class="empty"><h3>Nessun allenamento</h3><p>Inizia dalla scheda o importa lo storico di Hevy dal Profilo.</p></div></div>`}
  `.toString();
  el.querySelector('#btn-back').onclick = () => indietro('/allenamento');
  el.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => vai('/storico/' + b.dataset.id); });
}

export function renderDettaglio(el, params) {
  const a = A.perId(params.id);
  if (!a) { vai('/storico', { sostituisci: true }); return; }
  const st = A.statistiche(a);
  const d = new Date(a.inizio);
  let pg = null;
  if (a.origine !== 'hevy') { try { pg = pagella(a); } catch (err) { console.warn('pagella', err); } }
  el.innerHTML = html`
    <header class="page-head">
      <button type="button" class="icon-btn" id="btn-back" aria-label="Indietro">${raw(icone.indietro)}</button>
      <div class="muted">Allenamento</div>
      <button type="button" class="icon-btn" id="btn-menu" aria-label="Opzioni">${raw(icone.punti)}</button>
    </header>
    <h1 class="page-title" style="font-size:26px">${a.titolo}</h1>
    <p class="muted" style="margin:4px 0 16px">${formattaData(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${formattaData(d, { hour: '2-digit', minute: '2-digit' })}${a.origine === 'hevy' ? ' · importato da Hevy' : ''}</p>
    <div class="allena-stats" style="margin:0 0 16px">
      <div><span>Durata</span><strong>${A.formattaDurata(st.durataSec)}</strong></div>
      <div><span>Volume</span><strong>${st.volume.toLocaleString('it-IT')} kg</strong></div>
      <div><span>Serie</span><strong>${st.serie}</strong></div>
    </div>
    ${pg ? htmlPagella(pg) : ''}
    ${a.stimatoSec || a.sforamentoSec ? html`<p class="muted small" style="margin:0 0 14px">${a.stimatoSec ? `Durata stimata ${A.formattaDurata(a.stimatoSec)} · effettiva ${A.formattaDurata(st.durataSec)}` : ''}${a.sforamentoSec ? ` · riposi sforati ${A.formattaDurata(Math.round(a.sforamentoSec))}` : ''}</p>` : ''}
    ${a.note ? html`<div class="ex-note" style="margin-bottom:12px">${a.note}</div>` : ''}
    <div class="stack">
      ${(a.esercizi || []).map((e) => html`
        <div class="card">
          <p class="card-title" style="color:var(--accent)">${A.nomeEsercizioLog(e)}</p>
          ${e.notaCoach ? html`<p class="card-sub">Coach: ${e.notaCoach}</p>` : ''}${e.nota ? html`<p class="card-sub">${e.nota}</p>` : ''}
          <div class="plan-table" style="margin-top:8px">
            ${(() => { let n = 0; return (e.serie || []).map((s) => {
              const num = s.tipo === 'W' ? 'W' : String(++n);
              const kg = s.kg === null || s.kg === undefined ? null : A.formattaKg(s.kg);
              return html`<div class="plan-row"><span class="${s.tipo === 'W' ? 'w' : ''}">${num}</span><span>${kg === null ? `${s.reps} reps` : `${kg} kg × ${s.reps}`}${s.pr ? raw(' <span class="trofeo">' + icone.trofeo + '</span>') : ''}</span><span class="muted">${s.rpe ? 'RPE ' + A.conVirgola(s.rpe) : ''}</span></div>`;
            }); })()}
          </div>
        </div>`)}
    </div>
  `.toString();
  el.querySelector('#btn-back').onclick = () => indietro('/allenamento');
  if (pg && appenaFinito === a.id) { appenaFinito = null; animaPagella(el.querySelector('.pagella')); }
  el.querySelector('#btn-menu').onclick = () => {
    const chiudi = mostraFoglio({ titolo: a.titolo, corpoHtml: '<div class="scelte"><button type="button" class="scelta" id="sc-ripeti">Ripeti allenamento</button><button type="button" class="scelta" id="sc-modifica">Modifica allenamento</button><button type="button" class="scelta rosso" id="sc-elimina">Elimina allenamento</button></div>' });
    document.getElementById('sc-ripeti').onclick = () => {
      chiudi();
      const voci = (a.esercizi || []).map((e) => ({ ex: e.exId, superset: e.superset || null, avvicinamento: false, serie: (e.serie || []).map((x) => ({ reps: String(x.reps || ''), tipo: x.tipo || 'N' })) }));
      inizia({ titolo: a.titolo, schedaId: a.schedaId || null, giornoId: a.giornoId || null, voci });
    };
    document.getElementById('sc-modifica').onclick = () => {
      chiudi();
      const aperto = C.inCorso();
      if (aperto) { toast(aperto.modifica ? 'Stai già modificando un altro allenamento: salvalo o annulla prima' : 'Termina prima l\'allenamento in corso', 3000); return; }
      const w = {
        ...a,
        modifica: true,
        esercizi: (a.esercizi || []).map((e) => ({
          exId: e.exId, nome: A.nomeEsercizioLog(e), gruppo: (esercizio(e.exId) || {}).gruppo || '', superset: e.superset || null, riposo: e.riposo || 0, nota: e.nota || '', notaCoach: e.notaCoach || '',
          serie: (e.serie || []).map((x) => ({ tipo: x.tipo || 'N', kg: x.kg === null || x.kg === undefined ? '' : String(x.kg), reps: String(x.reps ?? ''), rpe: x.rpe ?? null, fatto: true, pr: !!x.pr, target: x.target || '', notaSet: '' })),
        })),
      };
      C.salvaInCorso(w);
      vai('/allena');
    };
    document.getElementById('sc-elimina').onclick = async () => {
      chiudi();
      const ok = await conferma({ titolo: 'Eliminare questo allenamento?', testo: 'Non si può annullare.', ok: 'Elimina', pericoloso: true });
      if (!ok) return;
      A.elimina(a.id);
      toast('Allenamento eliminato');
      vai('/allenamento', { sostituisci: true });
    };
  };
}
