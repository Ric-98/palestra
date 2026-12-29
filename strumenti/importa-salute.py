#!/usr/bin/env python3
"""Ricava le notti da un export completo di Apple Salute e le mette in salute.json (repository privato dei dati).

Uso: importa-salute.py export.zip --uscita salute.json [--whoop sleeps.csv physiological_cycles.csv] [--scrivi]
     senza --scrivi prepara e controlla soltanto il file di uscita, che va tenuto FUORI da questa cartella.

Si può rilanciare con ogni nuovo export: le notti si riconoscono da giorno e fonte, quindi non si doppiano;
quelle già salvate che nel nuovo export non ci sono più restano.

Una notte: { "g": giorno del risveglio, "f": "watch" | "whoop", "a": inizio, "b": fine (ora locale), "min": minuti dormiti,
  "sv": minuti sveglio, "ri": risvegli di almeno 2 minuti, "fasi": [leggero, profondo, rem] in minuti,
  "bpm": battito medio nel sonno, "rip": battito a riposo, "hrv": media della notte, "nh": misure di hrv,
  "tr": [[fase, minuti], ...] solo per le notti più recenti; fase 0 sveglio, 1 leggero, 2 profondo, 3 rem, 4 sonno }
HRV: l'Apple Watch misura l'SDNN, Whoop l'RMSSD. Non si confrontano e non si mescolano mai.
"""
import argparse, base64, bisect, csv, json, os, subprocess, sys, zipfile
from datetime import datetime, timedelta
from xml.etree.ElementTree import iterparse
from zoneinfo import ZoneInfo

FUSO = ZoneInfo("Europe/Zurich")  # l'export scrive tutte le ore col fuso del giorno in cui è fatto: qui si riportano all'ora locale vera
REPO, FILE = "Ric-98/palestra-dati", "salute.json"
URL = f"repos/{REPO}/contents/{FILE}"
FASI = {"Awake": 0, "AsleepCore": 1, "AsleepDeep": 2, "AsleepREM": 3, "AsleepUnspecified": 4, "Asleep": 4}
PAUSA = timedelta(hours=2)   # oltre, è un altro sonno
MINIMO = 120                 # minuti: sotto è un pisolino, non una notte
CON_TRATTI = 45              # notti recenti con il dettaglio delle fasi
TIPI = {"HKCategoryTypeIdentifierSleepAnalysis": "sonno", "HKQuantityTypeIdentifierRestingHeartRate": "rip",
        "HKQuantityTypeIdentifierHeartRateVariabilitySDNN": "hrv", "HKQuantityTypeIdentifierHeartRate": "bpm"}


def ora(s):
    return datetime.strptime(s, "%Y-%m-%d %H:%M:%S %z").astimezone(FUSO)


def fonte(nome):
    nome = " ".join(nome.split())  # nel nome del Watch c'è uno spazio speciale
    if "Apple Watch" in nome:
        return "watch"
    return "whoop" if nome.upper() == "WHOOP" else None


def leggi_export(percorso):
    """Solo sonno, battito e HRV di Apple Watch e Whoop: in Salute scrivono anche altre app, e si sovrappongono."""
    dati = {f: {t: [] for t in TIPI.values()} for f in ("watch", "whoop")}
    esportato, radice, livello = None, None, 0
    with zipfile.ZipFile(percorso) as z:
        nome = max((i for i in z.infolist() if i.filename.endswith(".xml") and "cda" not in i.filename), key=lambda i: i.file_size)
        for ev, e in iterparse(z.open(nome), events=("start", "end")):
            if ev == "start":
                livello += 1
                radice = e if radice is None else radice
                continue
            livello -= 1
            if livello != 1:
                continue
            a = e.attrib
            if e.tag == "ExportDate":
                esportato = ora(a["value"])
            elif e.tag == "Record" and a["type"] in TIPI:
                f, t = fonte(a.get("sourceName", "")), TIPI[a["type"]]
                if f and t == "sonno":
                    fase = FASI.get(a["value"].replace("HKCategoryValueSleepAnalysis", ""))
                    if fase is not None:  # fuori «a letto»
                        dati[f][t].append((a["startDate"], a["endDate"], fase))
                elif f == "watch":
                    dati[f][t].append((a["startDate"], float(a["value"])))
            radice.clear()
    if not esportato:
        sys.exit("Nell'export non trovo la data: il file è completo?")
    return dati, esportato


def sessioni(tratti):
    """Unisce i tratti in sonni continui, senza contare due volte quelli sovrapposti."""
    out = []
    for a, b, fase in sorted((ora(a), ora(b), f) for a, b, f in tratti):
        if out and a - out[-1][-1][1] <= PAUSA:
            a = max(a, out[-1][-1][1])
            if b > a:
                out[-1].append((a, b, fase))
        elif b > a:
            out.append([(a, b, fase)])
    for s in out:  # via lo «sveglio» in testa e in coda
        while s and s[0][2] == 0:
            s.pop(0)
        while s and s[-1][2] == 0:
            s.pop()
    return [s for s in out if s]


def minuti(tratti):
    return sum((b - a).total_seconds() for a, b, _ in tratti) / 60


def notti_da(dati, f):
    serie = {t: sorted((ora(a), v) for a, v in dati[t]) for t in ("bpm", "hrv")}
    chiavi = {t: [x[0] for x in v] for t, v in serie.items()}
    riposo = {ora(a).date().isoformat(): v for a, v in dati["rip"]}
    notti = {}
    for s in sessioni(dati["sonno"]):
        dormito = [x for x in s if x[2]]
        m = round(minuti(dormito))
        g = s[-1][1].date().isoformat()
        if m < MINIMO or m <= notti.get(g, {}).get("min", 0):
            continue
        n = {"g": g, "f": f, "a": s[0][0].strftime("%Y-%m-%dT%H:%M"), "b": s[-1][1].strftime("%Y-%m-%dT%H:%M"), "min": m}
        fasi = [round(minuti([x for x in s if x[2] == k])) for k in (1, 2, 3)]
        if fasi[1] or fasi[2]:
            n["fasi"] = fasi
        if f == "watch":
            sveglio = [x for x in s if x[2] == 0]
            n["sv"], n["ri"] = round(minuti(sveglio)), sum(minuti([x]) >= 2 for x in sveglio)

            def nel_sonno(t):
                return [v for a, b, _ in dormito for _, v in serie[t][bisect.bisect_left(chiavi[t], a):bisect.bisect_right(chiavi[t], b)]]
            bpm, hrv = nel_sonno("bpm"), nel_sonno("hrv")
            if len(bpm) >= 10:
                n["bpm"] = round(sum(bpm) / len(bpm), 1)
            if hrv:
                n["hrv"], n["nh"] = round(sum(hrv) / len(hrv), 1), len(hrv)
            if g in riposo:
                n["rip"] = round(riposo[g])
            n["tr"] = [[x[2], round(minuti([x]), 1)] for x in s]
        notti[g] = n
    return notti


def notti_whoop(sonni, cicli):
    """Lo storico scaricato da Whoop: ha anche le fasi, che in Salute non arrivano."""
    def num(v):
        return float(v) if v not in (None, "") else None
    corpo = {r["Wake onset"]: r for r in csv.DictReader(open(cicli, encoding="utf-8-sig")) if r["Wake onset"]}
    notti = {}
    for r in csv.DictReader(open(sonni, encoding="utf-8-sig")):
        m = num(r["Asleep duration (min)"])
        if r["Nap"] == "true" or not m or m < MINIMO:
            continue
        g = r["Wake onset"][:10]
        if m <= notti.get(g, {}).get("min", 0):
            continue
        n = {"g": g, "f": "whoop", "a": r["Sleep onset"][:16].replace(" ", "T"), "b": r["Wake onset"][:16].replace(" ", "T"), "min": round(m),
             "sv": round(num(r["Awake duration (min)"]) or 0),
             "fasi": [round(num(r[k]) or 0) for k in ("Light sleep duration (min)", "Deep (SWS) duration (min)", "REM duration (min)")]}
        c = corpo.get(r["Wake onset"], {})
        for k, col in (("rip", "Resting heart rate (bpm)"), ("hrv", "Heart rate variability (ms)")):
            if num(c.get(col)) is not None:
                n[k] = round(num(c[col]))
        notti[g] = n
    return notti


def unisci(vecchie, nuove):
    tutte = {(n["g"], n["f"]): n for n in vecchie}
    for n in nuove:
        k = (n["g"], n["f"])
        if n["f"] == "whoop" and "fasi" in tutte.get(k, {}) and "fasi" not in n:
            continue  # la notte presa dal file di Whoop è più completa di quella che passa da Salute
        tutte[k] = n
    out = sorted(tutte.values(), key=lambda n: (n["g"], n["f"]))
    recenti = {n["g"] for n in [x for x in out if x["f"] == "watch"][-CON_TRATTI:]}
    return [{k: v for k, v in n.items() if k != "tr" or n["g"] in recenti} for n in out]


def controlla(notti):
    err = []
    for n in notti:
        durata = (datetime.fromisoformat(n["b"]) - datetime.fromisoformat(n["a"])).total_seconds() / 60
        if not MINIMO <= n["min"] <= 16 * 60:
            err.append(f"{n['g']} {n['f']}: {n['min']} minuti dormiti")
        if n["min"] > durata + 65:  # 65: la notte del cambio d'ora
            err.append(f"{n['g']} {n['f']}: dormiti {n['min']} minuti in una notte di {durata:.0f}")
        if n.get("fasi") and abs(sum(n["fasi"]) - n["min"]) > 5 and n["f"] == "whoop":
            err.append(f"{n['g']} {n['f']}: le fasi non tornano con il totale")
    if len({(n["g"], n["f"]) for n in notti}) != len(notti):
        err.append("notti doppie")
    return err


def gh(*args, dati=None):
    return subprocess.run(["gh", "api", *args], input=dati, capture_output=True, text=True)


def leggi():
    r = gh(URL)
    if r.returncode:
        if "HTTP 404" in r.stderr:
            return {"notti": []}, None
        sys.exit("Non riesco a leggere salute.json, mi fermo: " + r.stderr.strip())
    sha = json.loads(r.stdout)["sha"]
    testo = gh("-H", "Accept: application/vnd.github.raw", URL)  # oltre 1 MB il contenuto arriva solo così
    d = json.loads(testo.stdout)
    if d.get("app") != "palestra-salute" or not isinstance(d.get("notti"), list):
        sys.exit("salute.json non ha il formato atteso, mi fermo")
    return d, sha


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("export")
    p.add_argument("--uscita", required=True)
    p.add_argument("--whoop", nargs=2, metavar=("SONNI", "CICLI"))
    p.add_argument("--scrivi", action="store_true")
    o = p.parse_args()
    app = os.path.realpath(os.path.join(os.path.dirname(__file__), ".."))
    if os.path.realpath(o.uscita).startswith(app + os.sep):
        sys.exit("Il file di uscita contiene dati di salute: mettilo fuori dalla cartella dell'app, che è pubblica")
    prima, sha = leggi()
    if o.whoop:
        prima["notti"] = unisci(prima["notti"], notti_whoop(*o.whoop).values())
    dati, esportato = leggi_export(o.export)
    if prima.get("esportato", "") > esportato.isoformat():
        sys.exit("Nell'app c'è già un export più recente di questo: mi fermo")
    nuove = [n for f in ("watch", "whoop") for n in notti_da(dati[f], f).values()]
    notti = unisci(prima["notti"], nuove)
    err = controlla(notti)
    if err:
        sys.exit("I conti non tornano:\n- " + "\n- ".join(err[:20]))
    out = {"app": "palestra-salute", "versione": 1, "esportato": esportato.isoformat(), "notti": notti}
    testo = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    with open(o.uscita, "w", encoding="utf-8") as f:
        f.write(testo)
    os.chmod(o.uscita, 0o600)
    for f in ("watch", "whoop"):
        x = [n for n in notti if n["f"] == f]
        if x:
            print(f"{f}: {len(x)} notti, {x[0]['g']} → {x[-1]['g']}; con fasi {sum('fasi' in n for n in x)}, hrv {sum('hrv' in n for n in x)}, battito nel sonno {sum('bpm' in n for n in x)}")
    print(f"Export del {esportato:%d.%m.%Y}, {len(testo) // 1024} KB")
    if not o.scrivi:
        print("Prova: su GitHub non ho scritto nulla. Per scrivere aggiungi --scrivi.")
        return
    corpo = {"message": f"Salute, export del {esportato:%d.%m.%Y}", "content": base64.b64encode(testo.encode()).decode()}
    if sha:
        corpo["sha"] = sha
    r = gh("-X", "PUT", URL, "--input", "-", dati=json.dumps(corpo))
    if r.returncode:
        sys.exit("Scrittura non riuscita: " + r.stderr.strip())
    if leggi()[0] != out:
        sys.exit("Scritto, ma rileggendo il file non corrisponde: controlla a mano")
    print("Scritto e ricontrollato.")


if __name__ == "__main__":
    main()
