#!/usr/bin/env python3
"""Legge il testo prodotto dal Comando rapido (crea-comando-salute.py) e ne ricava le notti, come fa importa-salute.py.

Uso: leggi-comando-salute.py testo.txt [--salute salute.json --uscita nuovo.json]
     leggi-comando-salute.py --cartella salute-nuovi --salute salute.json   (nel repository dei dati: unisce tutto e toglie i file dei giorni prima)
     da solo mostra cosa ha capito; con --salute unisce le notti a quelle già salvate, senza scrivere su GitHub.
"""
import argparse, importlib.util, json, os, re, sys

sys.dont_write_bytecode = True
_s = importlib.util.spec_from_file_location("imp", os.path.join(os.path.dirname(os.path.abspath(__file__)), "importa-salute.py"))
imp = importlib.util.module_from_spec(_s)
_s.loader.exec_module(imp)

# nomi inglesi, italiani e codici di HealthKit; None = a letto, non si conta
FASI = {"in bed": None, "a letto": None, "0": None, "asleep": 4, "addormentato": 4, "sonno": 4, "1": 4, "awake": 0, "sveglio": 0, "veglia": 0, "2": 0,
        "core": 1, "principale": 1, "essenziale": 1, "leggero": 1, "3": 1, "deep": 2, "profondo": 2, "4": 2, "rem": 3, "5": 3}


def leggi(testo):
    righe = [r.strip() for r in testo.strip().splitlines() if r.strip()]
    if not righe or not righe[0].startswith("palestra-salute 1"):
        sys.exit("Non è il testo del Comando")
    if righe[-1] != "fine":
        sys.exit("Il testo è tagliato: manca la riga finale")
    dati, fonti, ignote = {"sonno": [], "rip": [], "hrv": [], "bpm": []}, {}, set()
    for r in righe[1:-1]:
        if r.startswith("D|"):
            dati["quando"] = imp.ora(r[2:])
            continue
        parti = r.split("|", 4)
        if len(parti) != 5:
            ignote.add(r)
            continue
        sigla, a, b, v, fonte = parti
        # per il sonno iOS non dice la fonte: le fasi le misura solo l'orologio, il sonno generico no e più sotto si scarta
        f = "watch" if sigla == "S" and not fonte.strip() else imp.fonte(fonte)
        fonti[fonte, sigla] = fonti.get((fonte, sigla), 0) + 1
        if f != "watch":
            continue
        try:
            imp.ora(a), imp.ora(b)
            if sigla == "S":
                fase = FASI[v.strip().lower()]
                if fase is not None and not (fase == 4 and not fonte.strip()):
                    dati["sonno"].append((a, b, fase))
            else:
                n = re.search(r"\d+(?:[.,]\d+)?", v)
                dati[{"R": "rip", "V": "hrv"}[sigla]].append((a, float(n[0].replace(",", "."))))
        except (KeyError, ValueError, TypeError):
            ignote.add(r)
    return dati, fonti, ignote


def aggiungi(vecchie, nuove):
    """Una notte già salvata non si accorcia mai: quella al bordo dei giorni letti può arrivare tagliata."""
    prima = {(n["g"], n["f"]): n for n in vecchie}
    buone = []
    for n in nuove:
        v = prima.get((n["g"], n["f"]))
        if v and v["min"] > n["min"]:
            continue
        buone.append({**(v or {}), **n})
    return imp.unisci(vecchie, buone)


def cartella(dove, salute):
    """Un file rotto non blocca gli altri: resta lì e lo si segnala."""
    d = json.load(open(salute, encoding="utf-8"))
    letti, rotti = [], []
    for nome in sorted(n for n in os.listdir(dove) if n.endswith(".txt")):
        percorso = os.path.join(dove, nome)
        try:
            dati, _, ignote = leggi(open(percorso, encoding="utf-8").read())
            notti = aggiungi(d["notti"], imp.notti_da(dati, "watch").values())
            err = imp.controlla(notti) + [f"{len(ignote)} righe non capite"] * bool(ignote)
            if err:
                raise ValueError("; ".join(err))
        except (SystemExit, Exception) as e:
            rotti.append(f"{nome}: {e}")
            continue
        d["notti"] = notti
        if "quando" in dati:
            d["esportato"] = max(d.get("esportato", ""), dati["quando"].isoformat())
        letti.append(percorso)
    if letti:
        with open(salute, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
        # quelli di oggi restano: finché il file del giorno c'è, il telefono non lo rimanda. Rileggerli non cambia nulla
        oggi = max(os.path.basename(x)[:10] for x in letti)
        for x in letti:
            if os.path.basename(x)[:10] < oggi:
                os.remove(x)
    print(f"letti {len(letti)}, da controllare {len(rotti)}")  # nel registro niente dati di salute
    return rotti


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("testo", nargs="?")
    p.add_argument("--cartella")
    p.add_argument("--salute")
    p.add_argument("--uscita")
    o = p.parse_args()
    if o.cartella:
        if not o.salute:
            p.error("con --cartella serve --salute")
        cartella(o.cartella, o.salute)
        return
    if not o.testo:
        p.error("manca il testo")
    dati, fonti, ignote = leggi(open(o.testo, encoding="utf-8").read())
    print("fonti:", {f"{f} {s}": n for (f, s), n in fonti.items()})
    for r in sorted(ignote):
        print("non capita:", r)
    notti = imp.notti_da(dati, "watch")
    for n in notti.values():
        print({k: v for k, v in n.items() if k != "tr"})
    if o.salute and o.uscita:
        d = json.load(open(o.salute, encoding="utf-8"))
        d["notti"] = aggiungi(d["notti"], notti.values())
        err = imp.controlla(d["notti"])
        if err:
            sys.exit("I conti non tornano:\n- " + "\n- ".join(err))
        with open(o.uscita, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
        os.chmod(o.uscita, 0o600)


if __name__ == "__main__":
    main()
