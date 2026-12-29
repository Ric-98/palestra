#!/usr/bin/env python3
"""Crea i Comandi rapidi per l'iPhone che leggono da Salute gli ultimi giorni di sonno, battito a riposo e HRV.

Uso: crea-comando-salute.py cartella-di-uscita [--giorni 3] [--invia]
     senza --invia: Comando di prova, copia il risultato negli appunti;
     con --invia: Comando definitivo, lo mette in salute-nuovi/ nel repository privato dei dati, una volta al giorno.
Parte a ogni apertura dell'app scelta, ma si ferma subito se è notte (prima delle 5) o se oggi ha già inviato; fino a mezzogiorno
aspetta che in Salute ci sia il sonno di oggi, così la prima apertura troppo presto non brucia l'invio del giorno.
La chiave GitHub non sta mai nel file: la chiede l'iPhone quando si aggiunge il Comando.

Una riga per misura: tipo|inizio|fine|valore|fonte (tipo: S sonno, R battito a riposo, V HRV).
Le righe si leggono con leggi-comando-salute.py.
"""
import argparse, os, plistlib, subprocess, sys, uuid

PROVA, INVIO = "Palestra prova Salute", "Palestra ogni giorno"
URL = "https://api.github.com/repos/Ric-98/palestra-dati/contents/salute-nuovi/"
DATI = [("S", "Sleep"), ("R", "Resting Heart Rate"), ("V", "Heart Rate Variability")]
FORMATO = "yyyy-MM-dd HH:mm:ss Z"
az = "is.workflow.actions."


def uid():
    return str(uuid.uuid4()).upper()


def rif(u, nome):
    return {"Value": {"OutputUUID": u, "Type": "ActionOutput", "OutputName": nome}, "WFSerializationType": "WFTextTokenAttachment"}


def testo(*parti):
    s, dove = "", {}
    for p in parti:
        if isinstance(p, tuple):
            dove["{%d, 1}" % len(s)] = {"OutputUUID": p[0], "Type": "ActionOutput", "OutputName": p[1]}
            p = "\ufffc"
        s += p
    v = {"string": s}
    if dove:
        v["attachmentsByRange"] = dove
    return {"Value": v, "WFSerializationType": "WFTextTokenString"}


def azione(nome, **par):
    par.setdefault("UUID", uid())
    return {"WFWorkflowActionIdentifier": az + nome, "WFWorkflowActionParameters": par}


def u(a):
    return a["WFWorkflowActionParameters"]["UUID"]


def cerca(tipo, giorni):
    return azione("filter.health.quantity", WFContentItemFilter={
        "Value": {"WFActionParameterFilterPrefix": 1, "WFContentPredicateBoundedDate": False, "WFActionParameterFilterTemplates": [
            {"Bounded": True, "Operator": 4, "Property": "Type", "Removable": False,
             "Values": {"Enumeration": {"Value": tipo, "WFSerializationType": "WFStringSubstitutableState"}}},
            {"Bounded": True, "Operator": 1001, "Property": "Start Date", "Removable": False, "Values": {"Number": giorni, "Unit": 16}}]},
        "WFSerializationType": "WFContentPredicateTableTemplate"},
        WFContentItemSortProperty="Start Date", WFContentItemSortOrder="Oldest First", WFContentItemLimitEnabled=False)


def dettaglio(nome):
    return azione("properties.health.quantity", WFContentItemPropertyName=nome,
                  WFInput={"Value": {"Type": "Variable", "VariableName": "Repeat Item"}, "WFSerializationType": "WFTextTokenAttachment"})


def data(a, nome):
    return azione("format.date", WFDate=testo((u(a), nome)), WFDateFormatStyle="Custom", WFDateFormat=FORMATO)


def blocco(sigla, tipo, giorni):
    trova, gruppo, fine_ciclo = cerca(tipo, giorni), uid(), uid()
    inizio, fine, valore, fonte = (dettaglio(n) for n in ("Start Date", "End Date", "Value", "Source"))
    inizio_t, fine_t = data(inizio, "Start Date"), data(fine, "End Date")
    riga = azione("gettext", WFTextActionText=testo(sigla + "|", (u(inizio_t), "Formatted Date"), "|", (u(fine_t), "Formatted Date"),
                                                    "|", (u(valore), "Value"), "|", (u(fonte), "Source")))
    unite = azione("text.combine", WFTextSeparator="New Lines", text=rif(fine_ciclo, "Repeat Results"))
    ciclo = {"Value": {"OutputUUID": u(trova), "Type": "ActionOutput", "OutputName": "Health Samples", "Aggrandizements": [
        {"CoercionItemClass": "WFHKSampleContentItem", "Type": "WFCoercionVariableAggrandizement"}]}, "WFSerializationType": "WFTextTokenAttachment"}
    return [trova, azione("repeat.each", GroupingIdentifier=gruppo, WFControlFlowMode=0, WFInput=ciclo),
            inizio, inizio_t, fine, fine_t, valore, fonte, riga,
            azione("repeat.each", GroupingIdentifier=gruppo, WFControlFlowMode=2, UUID=fine_ciclo), unite], u(unite)


def campi(**voci):
    return {"Value": {"WFDictionaryFieldValueItems": [{"WFItemType": 0, "WFKey": testo(k), "WFValue": v} for k, v in voci.items()]},
            "WFSerializationType": "WFDictionaryFieldValue"}


def se(gruppo, modo, risposta=None, contiene=None):
    par = {"GroupingIdentifier": gruppo, "WFControlFlowMode": modo}
    if modo == 0:
        par.update(WFInput={"Type": "Variable", "Variable": rif(u(risposta), "Text")}, WFCondition=99, WFConditionalActionString=contiene)
    return azione("conditional", **par)


def intestazioni(chiave):
    return campi(Authorization=testo("Bearer ", (u(chiave), "Text")), Accept=testo("application/vnd.github+json"))


def ferma_se(valore, contiene):
    g = uid()
    return [se(g, 0, valore, contiene), {"WFWorkflowActionIdentifier": az + "exit", "WFWorkflowActionParameters": {}}, se(g, 2)]


def controlli(chiave, adesso, oggi):
    """Notte o già inviato oggi: si ferma prima di leggere Salute."""
    ora = azione("format.date", WFDate=testo((u(adesso), "Date")), WFDateFormatStyle="Custom", WFDateFormat="HH")
    notte = azione("gettext", WFTextActionText="00 01 02 03 04")
    fatto = azione("downloadurl", WFURL=testo(URL, (u(oggi), "Formatted Date"), ".txt"), WFHTTPMethod="GET", ShowHeaders=True, WFHTTPHeaders=intestazioni(chiave))
    risposta = azione("gettext", WFTextActionText=testo((u(fatto), "Contents of URL")))
    return ora, [ora, notte] + ferma_se(notte, testo((u(ora), "Formatted Date"))) + [fatto, risposta] + ferma_se(risposta, "salute-nuovi")


def aspetta_sonno(sonno, ora, oggi):
    """Di mattina, senza sonno di oggi, si ferma: riprova alla prossima apertura."""
    copia = azione("gettext", WFTextActionText=testo((sonno, "Combined Text")))
    mattina = azione("gettext", WFTextActionText="05 06 07 08 09 10 11")
    a, b = uid(), uid()
    return [copia, mattina, se(a, 0, copia, testo("|", (u(oggi), "Formatted Date"))), azione("nothing"), se(a, 1)] + ferma_se(mattina, testo((u(ora), "Formatted Date"))) + [se(a, 2)]


def invio(tutto, chiave, oggi):
    b64 = azione("base64encode", WFEncodeMode="Encode", WFBase64LineBreakMode="None", WFInput=rif(u(tutto), "Text"))
    manda = azione("downloadurl", WFURL=testo(URL, (u(oggi), "Formatted Date"), ".txt"), WFHTTPMethod="PUT", ShowHeaders=True,
                   WFHTTPHeaders=intestazioni(chiave),
                   WFHTTPBodyType="JSON", WFJSONValues=campi(message=testo("Salute dal telefono"), content=testo((u(b64), "Base64 Encoded"))))
    risposta = azione("gettext", WFTextActionText=testo((u(manda), "Contents of URL")))
    def avviso(*t):
        return azione("notification", WFNotificationActionTitle="Palestra", WFNotificationActionBody=testo(*t), WFNotificationActionSound=False)
    a, b = uid(), uid()
    # «sha» compare quando il file di oggi c'è già: non è un errore e non si avvisa
    return [b64, manda, risposta, se(a, 0, risposta, "salute-nuovi"), avviso("Dati di Salute inviati."), se(a, 1),
            se(b, 0, risposta, "sha"), azione("nothing"), se(b, 1), avviso("Invio non riuscito: ", (u(risposta), "Text")), se(b, 2), se(a, 2)]


def crea(giorni, invia):
    azioni, pezzi, domande = [], ["palestra-salute 1\n"], []
    if invia:
        chiave = azione("gettext", WFTextActionText="")
        adesso = azione("date", WFDateActionMode="Current Date")
        quando = data(adesso, "Date")
        oggi = azione("format.date", WFDate=testo((u(adesso), "Date")), WFDateFormatStyle="Custom", WFDateFormat="yyyy-MM-dd")
        ora, prima = controlli(chiave, adesso, oggi)
        azioni += [chiave, adesso, oggi] + prima + [quando]
        pezzi += ["D|", (u(quando), "Formatted Date"), "\n"]
        domande = [{"ActionIndex": 0, "Category": "Parameter", "DefaultValue": "", "ParameterKey": "WFTextActionText",
                    "Text": "Incolla qui la chiave GitHub creata per il Comando. Resta sul tuo iPhone."}]
    for sigla, tipo in DATI:
        a, risultato = blocco(sigla, tipo, giorni)
        azioni += a
        if invia and sigla == "S":
            azioni += aspetta_sonno(risultato, ora, oggi)
        pezzi += [(risultato, "Combined Text"), "\n"]
    tutto = azione("gettext", WFTextActionText=testo(*pezzi, "fine"))
    azioni += [tutto] + invio(tutto, chiave, oggi) if invia else [tutto, azione("setclipboard", WFInput=rif(u(tutto), "Text")),
               azione("alert", WFAlertActionTitle="Palestra", WFAlertActionCancelButtonShown=False,
                      WFAlertActionMessage="Fatto. I dati sono negli appunti: torna nella chat e incolla.")]
    return {"WFWorkflowActions": azioni, "WFWorkflowClientVersion": "3100.0.4.2", "WFWorkflowMinimumClientVersion": 900,
            "WFWorkflowMinimumClientVersionString": "900", "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4292093695, "WFWorkflowIconGlyphNumber": 59781},
            "WFWorkflowImportQuestions": domande, "WFWorkflowTypes": [], "WFWorkflowInputContentItemClasses": [], "WFWorkflowHasShortcutInputVariables": False}


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("uscita")
    p.add_argument("--giorni", type=int, default=3)
    p.add_argument("--invia", action="store_true")
    o = p.parse_args()
    nome = INVIO if o.invia else PROVA
    grezzo, firmato = (os.path.join(o.uscita, nome + f) for f in (".grezzo.shortcut", ".shortcut"))
    with open(grezzo, "wb") as f:
        plistlib.dump(crea(o.giorni, o.invia), f)
    r = subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", grezzo, "--output", firmato], capture_output=True, text=True)
    if r.returncode or not os.path.exists(firmato):
        sys.exit("Firma non riuscita: " + r.stderr.strip())
    os.remove(grezzo)
    print(firmato)


if __name__ == "__main__":
    main()
