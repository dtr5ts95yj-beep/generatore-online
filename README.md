# Generatore Barcode – online

Il Generatore Barcode (Barcode/Inventario e Correzione giacenze) come pagina web: si apre da un link,
senza installare niente. Il programma è lo stesso dell'EXE: il codice Python gira dentro il browser (Pyodide).

- Importa righe di testo, PDF del gestionale (DDT, ordini, proposte), Excel/CSV; controlla; stampa il foglio A4 con i barcode Code 128.
- Archivio dei fogli nel tuo Google Drive tramite un piccolo script Google (cartella `ponte/`), con link per il PC dell'ufficio senza accedere a Google.
- I PDF scansionati non si leggono (serviva il lettore di testo di Windows).

Il codice è pubblico, i dati no: l'archivio resta nel tuo Google Drive e nel browser.

Aggiornare dal programma: `python sorgente/prepara.py <Generatore-Barcode> <pyodide> <pypdf>`.
