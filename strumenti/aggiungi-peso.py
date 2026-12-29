#!/usr/bin/env python3
"""Aggiunge o corregge UNA pesata in pesi.json (repository privato dei dati).

Uso: aggiungi-peso.py 82,4 [AAAA-MM-GG] [--scrivi]     senza data vale oggi, senza --scrivi controlla soltanto

Una pesata al giorno: la seconda dello stesso giorno sostituisce la prima. Se quel giorno il peso è
già stato segnato nell'app, l'app tiene il suo. Tocca solo pesi.json, mai il backup del telefono.
"""
import base64, json, subprocess, sys
from datetime import date

URL = "repos/Ric-98/palestra-dati/contents/pesi.json"


def gh(*args, dati=None):
    return subprocess.run(["gh", "api", *args], input=dati, capture_output=True, text=True)


def leggi():
    r = gh(URL)
    if r.returncode:
        if "HTTP 404" in r.stderr:
            return {"app": "palestra-pesi", "versione": 1, "pesi": []}, None
        sys.exit("Non riesco a leggere pesi.json, non scrivo nulla: " + r.stderr.strip())
    f = json.loads(r.stdout)
    d = json.loads(base64.b64decode(f["content"]))
    if d.get("app") != "palestra-pesi" or not isinstance(d.get("pesi"), list):
        sys.exit("pesi.json non ha il formato atteso, non scrivo nulla")
    return d, f["sha"]


def main():
    args = [a for a in sys.argv[1:] if a != "--scrivi"]
    if len(args) not in (1, 2):
        sys.exit(__doc__)
    peso = round(float(args[0].replace(",", ".")), 2)
    giorno = date.fromisoformat(args[1]) if len(args) == 2 else date.today()
    if not 30 <= peso <= 250:
        sys.exit("Il peso deve stare fra 30 e 250 kg")
    if giorno > date.today():
        sys.exit("La data è nel futuro")
    dati, sha = leggi()
    voce = {"id": f"peso-{giorno.isoformat()}", "peso": peso}
    altre = [x for x in dati["pesi"] if x["id"] != voce["id"]]
    vicine = [x for x in altre if abs((date.fromisoformat(x["id"][5:]) - giorno).days) <= 14]
    if vicine and min(abs(x["peso"] - peso) for x in vicine) > 4:
        print("ATTENZIONE: più di 4 kg di differenza dalle pesate vicine, controlla il numero.")
    print(f"{giorno:%d.%m.%Y}: {peso} kg; altre pesate invariate: {len(altre)}")
    if "--scrivi" not in sys.argv:
        print("Prova: non ho scritto nulla. Per scrivere aggiungi --scrivi.")
        return
    dati["pesi"] = sorted(altre + [voce], key=lambda x: x["id"])
    corpo = {"message": f"Pesata del {giorno:%d.%m.%Y}", "content": base64.b64encode(json.dumps(dati, ensure_ascii=False, indent=1).encode()).decode()}
    if sha:
        corpo["sha"] = sha  # se il file è cambiato nel frattempo GitHub rifiuta
    r = gh("-X", "PUT", URL, "--input", "-", dati=json.dumps(corpo))
    if r.returncode:
        sys.exit("Scrittura non riuscita: " + r.stderr.strip())
    if leggi()[0] != dati:
        sys.exit("Scritto, ma rileggendo il file non corrisponde: controlla a mano")
    print("Scritto e ricontrollato.")


if __name__ == "__main__":
    main()
