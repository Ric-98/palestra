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
Le corse contano nello storico, nel calendario e nelle ore, non nell'obiettivo settimanale né nei traguardi.
Il formato del JSON è in testa allo script.
