# Palestra

Web app personale per allenamento e alimentazione. Nessun server, nessun account:
i dati restano sul dispositivo, con backup su file.

- `index.html`, `css/`, `js/` — l'app (HTML, CSS e JavaScript puro, senza build)
- `data/` — schede e diete in JSON
- `sw.js` — cache offline e aggiornamento automatico
- `strumenti/aggiungi-corsa.py` — aggiunge una corsa allo storico (vedi sotto)
- `publish.sh` — pubblica una nuova versione

## Corse

Le corse si registrano con l'Apple Watch. Dagli screenshot di Fitness si prepara un file JSON con una
corsa e lo si passa allo script, che lo controlla e lo scrive in `corse.json` nel repository privato
dei dati. L'app lo legge all'apertura e aggiunge la corsa allo storico. Il backup scritto dal telefono
(`palestra-backup.json`) non va mai modificato: il telefono lo riscrive.

```
python3 strumenti/aggiungi-corsa.py corsa.json            # controlla e mostra, non scrive
python3 strumenti/aggiungi-corsa.py corsa.json --scrivi   # scrive
```

Per correggere una corsa si rilancia lo script con lo stesso `inizio`. Eliminarla si fa dall'app.
Le corse contano nello storico, nel calendario, nelle ore e nell'obiettivo settimanale (5: quattro in palestra e una corsa, dal
28.12.2026), non negli altri traguardi. Dopo ogni corsa si rivede anche il piano: `aggiungi-corsa.py --piano piano.json`.
Il formato del JSON è in testa allo script.

## Peso e sonno

- **Peso**: si segna dalla Home, oppure Riccardo lo scrive in chat e lo si inserisce con
  `python3 strumenti/aggiungi-peso.py 82,4 [AAAA-MM-GG] --scrivi`. Finisce in `pesi.json`; una pesata al giorno, e se
  quel giorno il peso è già nell'app vale quello.
- **Sonno, battito nel sonno e HRV**: dall'export completo di Apple Salute, con `strumenti/importa-salute.py`. Finiscono
  in `salute.json`. Si può rilanciare a ogni export: non crea doppioni.
- Soglie e regole della Home stanno in `js/andamento.js` e `js/salute.js`; gli anelli e i loro movimenti in `js/anelli.js`, le schermate Sonno, Recupero e Forza in `js/views/andamento.js`, i passaggi fra schermate in `js/anima.js`.

`corse.json`, `pesi.json` e `salute.json` stanno solo nel repository privato: l'app li legge e non li scrive mai.
