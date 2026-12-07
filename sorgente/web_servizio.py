"""Generatore Barcode nel browser: le stesse funzioni del programma (invbarcode), senza EXE.

Gira dentro Pyodide. Rispetto al programma Windows cambia solo cio' che tocca il computer:
- i PDF non si aprono con Windows: tornano alla pagina (base64), che li stampa o li scarica;
- l'archivio sta in una cartella in memoria (/archivio) che la pagina salva su Google Drive
  (esporta_archivio / importa_archivio);
- niente lettore di scansioni (era il lettore di testo di Windows) e niente aggiornamenti EXE.
"""
from __future__ import annotations

import base64
import json
import os
import shutil
import tempfile
import uuid
from datetime import datetime
from pathlib import Path

RADICE = Path("/archivio")
os.environ["GENERATORE_BARCODE_ARCHIVIO"] = str(RADICE)

from invbarcode import __version__                                    # noqa: E402
from invbarcode.archivio import ESTENSIONE, Archivio                  # noqa: E402
from invbarcode.appunti import scrivi_correzione                      # noqa: E402
from invbarcode.core import Elenco                                    # noqa: E402
from invbarcode import webapp                                         # noqa: E402

VERSIONE_WEB = "web"
SCANSIONE = ("Questo PDF è una scansione (un'immagine, non testo): la versione online non la legge. "
             "Usa il PDF originale del gestionale, oppure mandalo a Claude in chat e incolla il testo che ti dà.")


def _b64(percorso: str) -> str:
    with open(percorso, "rb") as fh:
        return base64.b64encode(fh.read()).decode()


class ServizioWeb(webapp.Servizio):
    def __init__(self):
        super().__init__(Archivio(RADICE))
        self.finestra = True          # niente "ping" della modalita' browser del programma

    # ------------------------------------------------------------------ informazioni
    def info(self):
        return {"nome": webapp.NOME, "versione": __version__, "finestra": True, "build": "",
                "web": True, "oggi": datetime.now().strftime("%d/%m/%Y")}

    def aggiornamento_controlla(self):
        raise ValueError("La versione online è sempre aggiornata: basta ricaricare la pagina.")

    def aggiornamento_installa(self):
        raise ValueError("La versione online è sempre aggiornata: basta ricaricare la pagina.")

    def leggi_appunti(self):
        raise ValueError("appunti dal browser")          # la pagina usa gli appunti del browser

    def apri_finestra_importa(self):
        return {"aperta": False}

    # ------------------------------------------------------------------ PDF: niente scansioni
    def prepara_pdf(self, nome, contenuto):
        from invbarcode.documenti import PdfScansionato, leggi_documento
        try:
            dati = base64.b64decode(contenuto)
        except ValueError:
            raise ValueError("File non valido") from None
        if len(dati) > 40 * 1024 * 1024:
            raise ValueError("PDF troppo grande (massimo 40 MB)")
        try:
            r = self._risposta_lettura(leggi_documento(dati))
        except PdfScansionato:
            raise ValueError(SCANSIONE) from None
        r["nome"] = nome
        return r

    def pdf_in_testo(self, nome, contenuto):
        from invbarcode.documenti import PdfScansionato, leggi_documento
        try:
            dati = base64.b64decode(contenuto)
        except ValueError:
            raise ValueError("File non valido") from None
        try:
            voci = leggi_documento(dati)["voci"]
        except PdfScansionato:
            raise ValueError(SCANSIONE) from None
        righe = [f"{c} {d} PZ {q}".replace("  ", " ") for _, (c, d, q) in voci]
        return {"testo": "\n".join(righe), "righe": len(righe), "nome": nome}

    # ------------------------------------------------------------------ PDF alla pagina
    def _pdf(self, titolo, ordine, elenco=None):
        p, pagine = self._pdf_temporaneo(titolo, ordine, elenco)
        try:
            return {"pdf": _b64(p), "nome": webapp._nome_pdf(titolo), "pagine": pagine}
        finally:
            os.remove(p)

    def _stampa_lavoro(self, titolo, ordine, cartella, azione):
        if self.elenco.vuoto():
            raise ValueError("Il foglio di lavoro è vuoto: incolla prima le righe")
        foglio = self._archivia(titolo, cartella, stampato=True)
        r = self._pdf(titolo, ordine)
        self._libera()
        return {**r, "azione": azione, "inviato": False, "archiviato": foglio}

    def stampa(self, titolo="", ordine="incollato", cartella=None):
        return self._stampa_lavoro(titolo, ordine, cartella, "stampa")

    def apri_pdf(self, titolo="", ordine="incollato", cartella=None):
        return self._stampa_lavoro(titolo, ordine, cartella, "apri")

    def salva_pdf(self, titolo="", ordine="incollato", cartella=None):
        return self._stampa_lavoro(titolo, ordine, cartella, "salva")

    def stampa_foglio(self, id, ordine="incollato"):
        dati = self.archivio.leggi(id)
        e = Elenco()
        e.carica(dati["righe"])
        r = self._pdf(dati["titolo"], ordine, e)
        self.archivio.segna_stampato(id)
        return {**r, "azione": "stampa", "inviato": False}

    def _correzione(self, righe, titolo, testo="", chiave="codice", crescente=True, segno="tutti"):
        f = super().appunti_pdf(testo, chiave, crescente, segno, titolo, righe, _solo_file=True)
        try:
            return {"pdf": _b64(f["percorso"]), "nome": f["nome"], "pagine": f["pagine"]}
        finally:
            os.remove(f["percorso"])

    def appunti_stampa(self, testo="", chiave="codice", crescente=True, segno="tutti", titolo="", righe=None):
        return {**self._correzione(righe, titolo, testo, chiave, crescente, segno), "azione": "stampa", "inviato": False}

    def appunti_pdf(self, testo="", chiave="codice", crescente=True, segno="tutti", titolo="", righe=None, _solo_file=False):
        if _solo_file:
            return super().appunti_pdf(testo, chiave, crescente, segno, titolo, righe, _solo_file=True)
        return {**self._correzione(righe, titolo, testo, chiave, crescente, segno), "azione": "salva"}

    def archivio_elenco(self):
        e = super().archivio_elenco()
        e["percorso"] = ""
        return e

    def diagnostica(self):
        prova = Elenco()
        prova.importa("0100234 VITE TE M6X20 ZINCATA 8.8 PZ 150\nA-7781 RACCORDO 1/2 PZ 12")
        fd, p = tempfile.mkstemp(suffix=".pdf")
        os.close(fd)
        try:
            prova.pdf(p, "Diagnostica", "incollato", self._adesso())
            dati = Path(p).read_bytes()
        finally:
            os.remove(p)
        return {"ok": dati.startswith(b"%PDF") and len(prova.stato()["righe"]) == 2}

    # ------------------------------------------------------------------ archivio <-> Google Drive
    def esporta_archivio(self) -> str:
        """Tutto l'archivio in un testo JSON: cartelle (anche vuote) e fogli."""
        cartelle, fogli = [], {}
        if RADICE.exists():
            for d in sorted(RADICE.iterdir()):
                if d.is_dir() and not d.name.startswith("."):
                    cartelle.append(d.name)
            for p in sorted(RADICE.rglob("*" + ESTENSIONE)):
                fogli[p.relative_to(RADICE).as_posix()] = p.read_text(encoding="utf-8")
        return json.dumps({"formato": 1, "cartelle": cartelle, "fogli": fogli}, ensure_ascii=False, sort_keys=True)

    def importa_archivio(self, testo: str) -> int:
        """Rimette l'archivio com'e' nel testo (sostituisce quello in memoria)."""
        dati = json.loads(testo or "{}") or {}
        if RADICE.exists():
            shutil.rmtree(RADICE)
        RADICE.mkdir(parents=True)
        for c in dati.get("cartelle", []):
            if c and "/" not in c and not c.startswith("."):
                (RADICE / c).mkdir(exist_ok=True)
        for rel, contenuto in (dati.get("fogli") or {}).items():
            p = (RADICE / rel)
            if RADICE.resolve() not in p.resolve().parents or not rel.endswith(ESTENSIONE) or rel.count("/") > 1:
                continue
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(contenuto, encoding="utf-8")
        # un foglio aperto che non c'e' piu' (cambiato dall'altro dispositivo) si chiude
        if self.aperto and not (RADICE / self.aperto).exists():
            self.aperto = None
        return len(dati.get("fogli") or {})


servizio = ServizioWeb()


def chiama(nome: str, args_json: str) -> str:
    """Una funzione dell'interfaccia, come faceva il server del programma: {"ok", "dati"|"errore"}."""
    from invbarcode.archivio import ErroreArchivio
    from invbarcode.lettore import ErroreLettura
    if nome not in webapp.ESPOSTE:
        return json.dumps({"ok": False, "errore": "funzione sconosciuta"})
    try:
        args = json.loads(args_json or "{}")
        dati = getattr(servizio, nome)(**args)
        return json.dumps({"ok": True, "dati": dati}, ensure_ascii=False)
    except (ValueError, KeyError, ErroreArchivio, ErroreLettura) as e:
        return json.dumps({"ok": False, "errore": str(e) or "dato non valido"}, ensure_ascii=False)
    except Exception as e:                     # noqa: BLE001
        return json.dumps({"ok": False, "errore": f"{type(e).__name__}: {e}"}, ensure_ascii=False)
