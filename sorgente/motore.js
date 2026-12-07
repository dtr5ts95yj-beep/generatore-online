/* GENERATORE BARCODE online - motore: lo stesso programma in Python, dentro il browser (Pyodide).
   Prende il posto del server locale dell'EXE: api(nome, args) chiama le stesse funzioni.
   I PDF tornano qui e si stampano / aprono / scaricano dal browser. */
"use strict";

const MOTORE = { py: null, pronto: null, ultimoArchivio: null };

/** Funzioni che non cambiano l'archivio (dopo queste non serve salvarlo). */
const SOLA_LETTURA = new Set(["info", "ping", "stato", "prepara_testo", "prepara_pdf", "pdf_in_testo",
  "applica_colonne", "controlli", "anteprima", "archivio_elenco", "diagnostica", "appunti_carica",
  "appunti_risultato", "appunti_pdf", "appunti_stampa", "leggi_appunti", "apri_finestra_importa",
  "aggiornamento_controlla", "aggiornamento_installa", "svuota", "chiudi_foglio"]);

MOTORE.pronto = (async () => {
  const testo = document.getElementById("avvio-testo");
  const scrivi = (t) => { if (testo) testo.textContent = t; };
  scrivi("Preparo il programma…");
  const py = await loadPyodide({ indexURL: new URL("py/", location.href).href });
  scrivi("Carico le funzioni…");
  const zip = await (await fetch("py/codice.zip?v=" + (window.VERSIONE_WEB || ""))).arrayBuffer();
  py.unpackArchive(zip, "zip", { extractDir: "/codice" });
  py.runPython("import sys; sys.path.insert(0, '/codice'); import web_servizio");
  MOTORE.py = py;
  MOTORE.chiama = py.globals.get("web_servizio").chiama;
  MOTORE.servizio = py.runPython("web_servizio.servizio");
  scrivi("Apro l'archivio…");
  await ARCHIVIO.avvio();          // archivio da Google Drive (o dal browser)
  document.body.classList.remove("in-avvio");
})().catch((e) => {
  const testo = document.getElementById("avvio-testo");
  if (testo) testo.textContent = "Il programma non si è avviato: " + (e && e.message || e) + ". Ricarica la pagina.";
  throw e;
});

/** Testo JSON dell'archivio in memoria (per salvarlo). */
function esportaArchivio() { return MOTORE.servizio.esporta_archivio(); }
function importaArchivio(testo) { MOTORE.servizio.importa_archivio(testo); MOTORE.ultimoArchivio = esportaArchivio(); }

function chiamaSubito(nome, args) {
  const j = JSON.parse(MOTORE.chiama(nome, JSON.stringify(args || {})));
  if (!j.ok) throw new Error(j.errore || "errore");
  return j.dati;
}

async function api(nome, args = {}) {
  await MOTORE.pronto;
  if (nome !== "archivio_elenco" && nome !== "info") await ARCHIVIO.prima();    // archivio cambiato altrove: lo riprendo
  await new Promise((r) => setTimeout(r, 0));          // lascia ridisegnare la pagina (es. "occupato")
  const dati = chiamaSubito(nome, args);
  if (!SOLA_LETTURA.has(nome)) {
    const ora = esportaArchivio();
    if (ora !== MOTORE.ultimoArchivio) { MOTORE.ultimoArchivio = ora; ARCHIVIO.cambiato(ora); }
  }
  if (dati && dati.pdf) consegnaPdf(dati);
  return dati;
}

// ------------------------------------------------------------------ PDF: stampa, apri, scarica
function blobPdf(b64) {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Blob([u], { type: "application/pdf" });
}
function scaricaPdf(url, nome) {
  const a = document.createElement("a");
  a.href = url; a.download = nome || "Generatore_Barcode.pdf";
  document.body.append(a); a.click(); a.remove();
}
function apriPdf(url, nome) {
  const w = window.open(url, "_blank");
  if (!w) scaricaPdf(url, nome);               // finestra bloccata: lo scarico
}
function stampaPdf(url, nome) {
  // il PDF in una cornice nascosta e la finestra di stampa del browser
  document.querySelectorAll("iframe.cornice-stampa").forEach((f) => f.remove());
  const f = document.createElement("iframe");
  f.className = "cornice-stampa";
  f.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
  f.src = url;
  f.onload = () => {
    setTimeout(() => {
      try { f.contentWindow.focus(); f.contentWindow.print(); }
      catch { apriPdf(url, nome); }
    }, 250);
  };
  document.body.append(f);
}
function consegnaPdf(r) {
  const url = URL.createObjectURL(blobPdf(r.pdf));
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
  if (r.azione === "salva") { scaricaPdf(url, r.nome); r.salvato = r.nome; }
  else if (r.azione === "apri") apriPdf(url, r.nome);
  else stampaPdf(url, r.nome);
  delete r.pdf;
}
