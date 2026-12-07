"""Prepara il sito del Generatore Barcode online partendo dal programma (repository Generatore-Barcode).

    python sorgente/prepara.py <cartella del programma> <cartella pyodide> <cartella pypdf>

Copia l'interfaccia del programma e la adatta al browser (poche modifiche, tutte qui sotto),
e impacchetta il codice Python (invbarcode + pypdf + web_servizio) in py/codice.zip.
Ogni modifica controlla di aver trovato il testo: se il programma cambia, lo script si ferma.
"""
from __future__ import annotations

import re
import shutil
import sys
import zipfile
from pathlib import Path

QUI = Path(__file__).resolve().parent
SITO = QUI.parent
FILE_PYODIDE = ["pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]


def sostituisci(testo: str, vecchio: str, nuovo: str, conta: int = 1) -> str:
    n = testo.count(vecchio)
    if n != conta:
        raise SystemExit(f"Modifica non applicabile ({n} volte invece di {conta}):\n{vecchio[:200]}")
    return testo.replace(vecchio, nuovo)


def interfaccia(programma: Path, versione: str):
    static = programma / "invbarcode" / "static"
    # ------------------------------------------------------------------ index.html
    h = (static / "index.html").read_text(encoding="utf-8")
    h = sostituisci(h, '<link rel="icon" type="image/png" href="/static/icona.png">',
                    '<link rel="icon" type="image/png" href="icona.png">\n<link rel="apple-touch-icon" href="icona.png">')
    h = sostituisci(h, '<link rel="stylesheet" href="/static/app.css">',
                    f'<link rel="stylesheet" href="app.css?v={versione}">\n<link rel="stylesheet" href="web.css?v={versione}">')
    h = sostituisci(h, '<script>window.TOKEN = "__TOKEN__";</script>', f'<script>window.VERSIONE_WEB = "{versione}";</script>')
    h = sostituisci(h, '<body class="sez-elenco">',
                    '<body class="sez-elenco in-avvio">\n'
                    '<div class="avvio" id="avvio"><div class="avvio-scheda"><img src="icona.png" alt="">'
                    '<div class="avvio-nome">Generatore Barcode</div><div class="avvio-gira" aria-hidden="true"></div>'
                    '<div class="avvio-testo" id="avvio-testo">Carico…</div></div></div>')
    h = sostituisci(h, "Ogni stampa diventa un foglio modificabile nella cartella «Archivio» accanto al programma.",
                    "Ogni stampa diventa un foglio modificabile nell'archivio, salvato nel tuo Google Drive.")
    vecchio_bottone = re.search(r'<button type="button" class="btn-aggiorna" id="btn-aggiorna".*?</button>', h, re.S)
    if not vecchio_bottone:
        raise SystemExit("Pulsante aggiornamenti non trovato")
    h = h.replace(vecchio_bottone.group(0),
                  '<button type="button" class="btn-aggiorna btn-drive" id="btn-drive">\n'
                  '        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/></svg>\n'
                  '        <span id="drive-stato">Google Drive</span>\n      </button>')
    h = sostituisci(h, '<script src="/static/app.js"></script>',
                    f'<script src="py/pyodide.js"></script>\n<script src="motore.js?v={versione}"></script>\n'
                    f'<script src="archivio.js?v={versione}"></script>\n<script src="app.js?v={versione}"></script>\n'
                    f'<script src="web.js?v={versione}"></script>')
    (SITO / "index.html").write_text(h, encoding="utf-8")

    # ------------------------------------------------------------------ app.js
    js = (static / "app.js").read_text(encoding="utf-8")
    inizio = js.index("// ------------------------------------------------------------ server ----")
    fine = js.index("// ------------------------------------------------------------ utilità ----")
    js = js[:inizio] + "// api(): in motore.js (il programma Python gira nel browser)\n\n" + js[fine:]
    # PDF della correzione: si scarica dal browser (motore.js), qui solo il messaggio
    js = sostituisci(js, 'if (r.scarica) window.location.href = r.scarica + "&token=" + encodeURIComponent(window.TOKEN);\n', "")
    js = sostituisci(js, 'if (r.scarica) { window.location.href = r.scarica + "&token=" + encodeURIComponent(window.TOKEN); notifica(`PDF pronto (${pag}).`); }\n    else ', "")
    js = sostituisci(js, 'if (r.scarica) { window.location.href = r.scarica + "&token=" + encodeURIComponent(window.TOKEN); notifica("PDF pronto da scaricare."); }\n  else ', "")
    js = sostituisci(js, 'notifica(`PDF aperto (${pag}): stampalo da lì con Ctrl+P.`, "info");',
                     'notifica(`Correzione pronta per la stampa · ${pag}.`);')
    js = sostituisci(js, 'r.inviato ? `Inviato alla stampante (${r.pagine} ${r.pagine === 1 ? "pagina" : "pagine"})` : "PDF aperto per la stampa"',
                     '`Pronto per la stampa (${r.pagine} ${r.pagine === 1 ? "pagina" : "pagine"})`')
    js = sostituisci(js, 'notifica(r.inviato ? `«${x.titolo}» inviato alla stampante` : `«${x.titolo}» aperto per la stampa`);',
                     'notifica(`«${x.titolo}» pronto per la stampa`);')
    js = sostituisci(js, '$("percorso-arch").textContent = `Archivio: ${a.percorso}`;', "ARCHIVIO.etichetta();")
    # niente "Cerca aggiornamenti": la pagina e' sempre l'ultima versione
    inizio = js.index("/* ============================================================ CERCA AGGIORNAMENTI */")
    fine = js.index("/* ============================================================ PASSO 3: STAMPA DALL'ELENCO */")
    js = js[:inizio] + js[fine:]
    (SITO / "app.js").write_text(js, encoding="utf-8")

    shutil.copy(static / "app.css", SITO / "app.css")
    shutil.copy(static / "icona.png", SITO / "icona.png")
    for nome in ("motore.js", "archivio.js", "web.js", "web.css"):
        t = (QUI / nome).read_text(encoding="utf-8")
        (SITO / nome).write_text(t, encoding="utf-8")


def codice(programma: Path, pypdf: Path):
    (SITO / "py").mkdir(exist_ok=True)
    with zipfile.ZipFile(SITO / "py" / "codice.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted((programma / "invbarcode").rglob("*.py")):
            rel = p.relative_to(programma)
            if rel.name in ("aggiornamento_auto.py", "foto.py"):
                continue                    # niente aggiornamenti EXE e niente lettore di Windows
            z.write(p, rel.as_posix())
        for p in sorted(pypdf.rglob("*.py")):
            z.write(p, ("pypdf" / p.relative_to(pypdf)).as_posix())
        z.write(QUI / "web_servizio.py", "web_servizio.py")
        z.writestr("invbarcode/aggiornamento_auto.py", "def build_attuale():\n    return ''\n")


def main():
    programma, pyodide, pypdf = (Path(a) for a in sys.argv[1:4])
    versione = re.search(r'__version__\s*=\s*"([^"]+)"', (programma / "invbarcode" / "__init__.py").read_text()).group(1)
    interfaccia(programma, versione)
    codice(programma, pypdf)
    for n in FILE_PYODIDE:
        shutil.copy(pyodide / n, SITO / "py" / n)
    print("Sito pronto, versione", versione)


if __name__ == "__main__":
    main()
