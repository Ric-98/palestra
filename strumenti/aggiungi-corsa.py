#!/usr/bin/env python3
"""Aggiunge o corregge UNA corsa in corse.json (repository privato dei dati).

Uso: aggiungi-corsa.py corsa.json [--scrivi]     senza --scrivi controlla soltanto

Formato (tempi "mm:ss" o "h:mm:ss", passi "m:ss" al km, distanze in metri; facoltativi tutti
i campi di "corsa" tranne durata e distanza):
{ "inizio": "2027-01-15T18:00:00+01:00", "titolo": "Corsa", "note": "",
  "corsa": { "durata": "30:00", "distanzaM": 4000, "passo": "7:30", "bpmMedi": 145, "bpmMax": 165,
    "kcalAttive": 250, "kcalTotali": 310, "dislivelloM": 10, "cadenza": 150, "potenzaW": 180, "sforzo": 4,
    "blocchi": [ { "tipo": "corsa" | "camminata", "durata": "5:00", "distanzaM": 690, "passo": "7:14" } ],
    "km":   [ { "durata": "7:30", "passo": "7:30", "bpm": 145 } ],
    "zone": [ { "zona": 2, "durata": "12:00", "da": 139, "a": 150 } ] } }

In "corsa" può esserci anche "seduta": l'id della seduta del piano che la corsa completa.

Il piano sta nello stesso file:  aggiungi-corsa.py --piano piano.json [--scrivi]
{ "titolo": "", "obiettivo": "", "zona": {"da": 139, "a": 150}, "regole": [""],
  "sedute": [ { "id": "s1", "titolo": "", "ritmo": "", "nota": "", "blocchi": [
    { "tipo": "camminata", "min": 5 },
    { "ripeti": 4, "tratti": [ { "tipo": "corsa", "min": 5 }, { "tipo": "camminata", "min": 2 } ] } ] } ] }
Gli id delle sedute già fatte non si cambiano e non si tolgono: le corse ci puntano.

Tocca solo corse.json e solo la corsa con lo stesso inizio: le altre voci restano identiche.
"""
import base64, json, subprocess, sys
from datetime import datetime

REPO, FILE = "Ric-98/palestra-dati", "corse.json"
URL = f"repos/{REPO}/contents/{FILE}"
NUMERI = ["bpmMedi", "bpmMax", "kcalAttive", "kcalTotali", "dislivelloM", "cadenza", "potenzaW", "sforzo"]


def sec(t):
    parti = [int(x) for x in str(t).split(":")]
    if not 2 <= len(parti) <= 3 or any(p < 0 for p in parti) or any(p > 59 for p in parti[1:]):
        raise ValueError(f"tempo non valido: {t}")
    n = 0
    for p in parti:
        n = n * 60 + p
    return n


def tratto(b):
    """Converte durata e passo in secondi, lasciando il resto com'è."""
    out = {k: v for k, v in b.items() if k not in ("durata", "passo")}
    if "durata" in b:
        out["durataSec"] = sec(b["durata"])
    if "passo" in b:
        out["passoSec"] = sec(b["passo"])
    return out


def prepara(v):
    inizio = datetime.fromisoformat(v["inizio"])
    if inizio.tzinfo is None:
        raise ValueError("in 'inizio' manca il fuso orario (+01:00 d'inverno, +02:00 d'estate)")
    if inizio > datetime.now(inizio.tzinfo):
        raise ValueError("la corsa è nel futuro")
    c = tratto(v["corsa"])
    ignoti = set(c) - {"durataSec", "passoSec", "distanzaM", "blocchi", "km", "zone", "seduta", *NUMERI}
    if ignoti:
        raise ValueError(f"campi sconosciuti: {sorted(ignoti)}")
    for k in ("blocchi", "km", "zone"):
        if k in c:
            c[k] = [tratto(x) for x in c[k]]
    for z in c.get("zone", []):
        z["sec"] = z.pop("durataSec")
    return {"id": inizio.strftime("corsa-%Y-%m-%d-%H%M"), "inizio": inizio.isoformat(),
            "titolo": v.get("titolo") or "Corsa", "note": v.get("note", ""), "corsa": c}


def controlla(c):
    """Incrocia i numeri fra loro: se uno screenshot è stato letto male, qui non torna."""
    err = []
    if not c.get("durataSec", 0) > 0 or not c.get("distanzaM", 0) > 0:
        return ["servono durata e distanza"]

    def passo_ok(nome, x):
        if x.get("passoSec") and x.get("distanzaM") and x.get("durataSec"):
            vero = x["durataSec"] / (x["distanzaM"] / 1000)
            if abs(vero - x["passoSec"]) > max(4, vero * 0.015):
                err.append(f"{nome}: passo {x['passoSec']}s ma durata/distanza dà {vero:.0f}s")

    passo_ok("totale", c)
    blocchi = c.get("blocchi", [])
    for i, b in enumerate(blocchi, 1):
        if b.get("tipo") not in ("corsa", "camminata") or not b.get("durataSec") or not b.get("distanzaM"):
            err.append(f"blocco {i}: servono tipo (corsa o camminata), durata e distanza")
        passo_ok(f"blocco {i}", b)
    if blocchi and not err:
        d, m = sum(b["durataSec"] for b in blocchi), sum(b["distanzaM"] for b in blocchi)
        if abs(d - c["durataSec"]) > 5:
            err.append(f"i blocchi durano {d}s, il totale è {c['durataSec']}s")
        if abs(m - c["distanzaM"]) > 20:
            err.append(f"i blocchi fanno {m} m, il totale è {c['distanzaM']} m")
    if c.get("km") and abs(sum(k["durataSec"] for k in c["km"]) - c["durataSec"]) > 5:
        err.append("la somma dei tempi per km non torna con la durata")
    if sum(z["sec"] for z in c.get("zone", [])) > c["durataSec"] + 5:
        err.append("le zone durano più della corsa")
    if c.get("bpmMedi") and c.get("bpmMax") and c["bpmMedi"] > c["bpmMax"]:
        err.append("battiti medi sopra il picco")
    return err


def gh(*args, dati=None):
    return subprocess.run(["gh", "api", *args], input=dati, capture_output=True, text=True)


def leggi():
    r = gh(URL)
    if r.returncode:
        if "HTTP 404" in r.stderr:
            return {"app": "palestra-corse", "versione": 1, "corse": []}, None
        sys.exit("Non riesco a leggere corse.json, non scrivo nulla: " + r.stderr.strip())
    f = json.loads(r.stdout)
    d = json.loads(base64.b64decode(f["content"]))
    if d.get("app") != "palestra-corse" or not isinstance(d.get("corse"), list):
        sys.exit("corse.json non ha il formato atteso, non scrivo nulla")
    return d, f["sha"]


def unisci(corse, voce):
    """Nuova lista: tutte le altre voci identiche, più questa."""
    return sorted([x for x in corse if x["id"] != voce["id"]] + [voce], key=lambda x: x["id"])


def scrivi(dati, sha, messaggio):
    testo = json.dumps(dati, ensure_ascii=False, indent=1)
    corpo = {"message": messaggio, "content": base64.b64encode(testo.encode()).decode()}
    if sha:
        corpo["sha"] = sha  # se il file è cambiato nel frattempo GitHub rifiuta
    r = gh("-X", "PUT", URL, "--input", "-", dati=json.dumps(corpo))
    if r.returncode:
        sys.exit("Scrittura non riuscita: " + r.stderr.strip())
    if leggi()[0] != dati:
        sys.exit("Scritto, ma rileggendo il file non corrisponde: controlla a mano")
    print("Scritto e ricontrollato.")


def controlla_piano(p, corse):
    err = []
    ids = [s.get("id") for s in p.get("sedute", [])]
    if not p.get("titolo") or not ids:
        return ["servono titolo e sedute"]
    if len(set(ids)) != len(ids) or not all(ids):
        err.append("id delle sedute mancanti o ripetuti")
    for s in p["sedute"]:
        tratti = [t for b in s.get("blocchi", []) for t in b.get("tratti", [b])]
        if not s.get("titolo") or not tratti or any(t.get("tipo") not in ("corsa", "camminata") or not t.get("min", 0) > 0 for t in tratti):
            err.append(f"seduta {s.get('id')}: servono titolo e blocchi validi")
    err += [f"manca la seduta {c['corsa']['seduta']}, già fatta con {c['id']}" for c in corse if c["corsa"].get("seduta") and c["corsa"]["seduta"] not in ids]
    return err


def main_piano(percorso):
    piano = json.load(open(percorso, encoding="utf-8"))
    dati, sha = leggi()
    err = controlla_piano(piano, dati["corse"])
    if err:
        sys.exit("Il piano non va bene:\n- " + "\n- ".join(err))
    print(f"Piano «{piano['titolo']}», {len(piano['sedute'])} sedute; corse invariate: {len(dati['corse'])}")
    if "--scrivi" not in sys.argv:
        print("Prova: non ho scritto nulla. Per scrivere aggiungi --scrivi.")
        return
    dati["piano"] = piano
    scrivi(dati, sha, "Piano di corsa")


def main():
    args = [a for a in sys.argv[1:] if a != "--scrivi"]
    if len(args) == 2 and args[0] == "--piano":
        return main_piano(args[1])
    if len(args) != 1:
        sys.exit(__doc__)
    voce = prepara(json.load(open(args[0], encoding="utf-8")))
    err = controlla(voce["corsa"])
    if err:
        sys.exit("I numeri non tornano, ricontrolla gli screenshot:\n- " + "\n- ".join(err))
    dati, sha = leggi()
    seduta = voce["corsa"].get("seduta")
    if seduta and seduta not in [s["id"] for s in dati.get("piano", {}).get("sedute", [])]:
        sys.exit(f"La seduta {seduta} non è nel piano")
    gia = next((x for x in dati["corse"] if x["id"] == voce["id"]), None)
    print(json.dumps(voce, ensure_ascii=False, indent=1))
    if gia == voce:
        print("Già presente e identica: niente da fare.")
        return
    print(f"{'Corregge' if gia else 'Aggiunge'} {voce['id']}; altre corse invariate: {len(dati['corse']) - bool(gia)}")
    if "--scrivi" not in sys.argv:
        print("Prova: non ho scritto nulla. Per scrivere aggiungi --scrivi.")
        return
    dati["corse"] = unisci(dati["corse"], voce)
    scrivi(dati, sha, f"{'Corretta' if gia else 'Aggiunta'} {voce['id']}")


if __name__ == "__main__":
    main()
