/* GENERATORE BARCODE online - archivio dei fogli su Google Drive.
   Il collegamento passa da un "ponte": un piccolo script Google (script.google.com) che gira col tuo
   account e salva l'archivio in un file del tuo Drive. Chi apre il link con la chiave usa l'archivio
   senza accedere a Google (cosi' sul PC dell'ufficio basta il link).
   Senza ponte l'archivio resta in questo browser. Una copia resta sempre anche nel browser. */
"use strict";

const ARCHIVIO = (() => {
  const leggi = (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
  const scrivi = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* memoria piena o bloccata */ } };
  const URL_OK = /^https:\/\/script\.google(usercontent)?\.com\/[A-Za-z0-9/_.?=&-]+$/;
  const CHIAVE_OK = /^[A-Za-z0-9]{24,80}$/;

  // ---------------------------------------------------------------- arrivo dal link: #ponte=<indirizzo>&k=<chiave>
  (function daLink() {
    if (!location.hash.includes("ponte=")) return;
    const p = new URLSearchParams(location.hash.slice(1));
    const url = p.get("ponte") || "", k = p.get("k") || "";
    history.replaceState(null, "", location.pathname + location.search);
    if (!URL_OK.test(url) || !CHIAVE_OK.test(k)) return;
    if (leggi("gb_ponte_k") !== k) scrivi("gb_versione", "");
    scrivi("gb_ponte_url", url); scrivi("gb_ponte_k", k);
  })();
  window.addEventListener("hashchange", () => { if (location.hash.includes("ponte=")) location.reload(); });

  const collegato = () => !!(leggi("gb_ponte_url") && leggi("gb_ponte_k"));

  async function chiama(azione, extra = {}, url = leggi("gb_ponte_url"), k = leggi("gb_ponte_k")) {
    let r;
    // corpo di testo semplice: niente richiesta preliminare, Google risponde col permesso giusto
    try { r = await fetch(url, { method: "POST", body: JSON.stringify({ azione, k, ...extra }), redirect: "follow" }); }
    catch { throw new Error("Google Drive non risponde (rete o indirizzo del ponte)."); }
    if (!r.ok) throw new Error(`Il ponte di Google ha risposto con un errore (${r.status}).`);
    let d;
    try { d = await r.json(); }
    catch { throw new Error("Il ponte non ha risposto bene: controlla che sia distribuito come App web con accesso «Chiunque»."); }
    if (d.errore) { const e = new Error(d.errore); e.chiave = !!d.chiave; throw e; }
    return d;
  }

  // ---------------------------------------------------------------- stato
  let versione = leggi("gb_versione");         // versione del file su Drive che ho letto/scritto io
  let daSalvare = null;                         // testo dell'archivio in attesa di andare su Drive
  let timer = null, inCorso = null, ultimoControllo = 0, errore = "";

  function etichetta() {
    const b = document.getElementById("btn-drive");
    const t = document.getElementById("drive-stato");
    if (!b || !t) return;
    b.classList.toggle("drive-ok", collegato() && !errore);
    b.classList.toggle("drive-errore", !!errore);
    t.textContent = !collegato() ? "Archivio nel browser · collega Drive"
      : errore ? "Google Drive: non salvato"
      : (daSalvare || inCorso) ? "Google Drive: salvo…" : "Archivio su Google Drive";
    b.title = errore || (collegato() ? "L'archivio dei fogli è salvato nel tuo Google Drive" : "L'archivio è solo in questo browser: collega Google Drive");
    const p = document.getElementById("percorso-arch");
    if (p) p.textContent = collegato() ? "Archivio su Google Drive" : "Archivio solo in questo browser (Google Drive non collegato)";
  }

  async function caricaDaDrive() {
    const d = await chiama("leggi");
    versione = d.versione || ""; scrivi("gb_versione", versione);
    if (d.dati) { importaArchivio(d.dati); scrivi("gb_archivio", d.dati); }
    else importaArchivio(leggi("gb_archivio") || "{}");     // Drive ancora vuoto: parto dalla copia del browser
    ultimoControllo = Date.now();
    return !!d.dati;
  }

  async function avvio() {
    importaArchivio(leggi("gb_archivio") || "{}");
    if (collegato()) {
      try {
        const cera = await caricaDaDrive();
        const a = JSON.parse(MOTORE.ultimoArchivio || "{}");
        if (!cera && (Object.keys(a.fogli || {}).length || (a.cartelle || []).length)) cambiato(MOTORE.ultimoArchivio);
        errore = "";
      } catch (e) {
        errore = e.message;
        setTimeout(() => notifica("Archivio di Google Drive non raggiungibile: uso la copia di questo browser. " + e.message, "errore"), 800);
      }
    }
    etichetta();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) controlla(true); });
    window.addEventListener("beforeunload", (e) => { if (daSalvare || inCorso) { e.preventDefault(); e.returnValue = ""; } });
  }

  /** Prima di ogni operazione: se l'archivio su Drive e' cambiato (altro dispositivo), lo riprendo. */
  async function prima() {
    if (inCorso) { try { await inCorso; } catch { /* gia' segnalato */ } }
    if (Date.now() - ultimoControllo > 30000) await controlla(false);
  }

  async function controlla(ridisegna) {
    if (!collegato() || daSalvare || inCorso) return;
    ultimoControllo = Date.now();
    try {
      const v = (await chiama("versione")).versione || "";
      if (v && v !== versione) {
        await caricaDaDrive();
        if (ridisegna && typeof caricaArchivio === "function") { caricaArchivio(); aggiorna(); }
        notifica("Archivio aggiornato da Google Drive.", "info");
      }
      if (errore) { errore = ""; etichetta(); }
    } catch (e) { errore = e.message; etichetta(); }
  }

  /** L'archivio in memoria e' cambiato: copia nel browser subito, su Drive tra un attimo. */
  function cambiato(testo) {
    scrivi("gb_archivio", testo);
    if (!collegato()) return;
    daSalvare = testo;
    etichetta();
    clearTimeout(timer);
    timer = setTimeout(salva, 1200);
  }

  async function salva() {
    if (!daSalvare) return;
    if (inCorso) { clearTimeout(timer); timer = setTimeout(salva, 800); return; }
    const testo = daSalvare;
    daSalvare = null;
    inCorso = (async () => {
      try {
        const d = await chiama("salva", { dati: testo, base: versione });
        if (d.conflitto) {
          // qualcuno ha cambiato l'archivio su Drive nel frattempo: tengo il suo e lo segnalo
          await caricaDaDrive();
          if (typeof caricaArchivio === "function") { caricaArchivio(); aggiorna(); }
          notifica("L'archivio era stato cambiato da un altro dispositivo: ho ripreso quello di Google Drive. Controlla l'ultima modifica.", "errore");
        } else {
          versione = d.versione || ""; scrivi("gb_versione", versione);
        }
        errore = "";
      } catch (e) {
        errore = e.message;
        if (!daSalvare) daSalvare = testo;          // riprovo alla prossima modifica o tra poco
        clearTimeout(timer); timer = setTimeout(salva, 15000);
        notifica("Archivio non salvato su Google Drive: " + e.message + " Riprovo da solo; la copia nel browser c'è.", "errore");
      } finally { inCorso = null; etichetta(); }
    })();
    etichetta();
    await inCorso;
  }

  // ---------------------------------------------------------------- collegamento (finestra Google Drive)
  const chiaveNuova = () => {
    const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    return [...crypto.getRandomValues(new Uint32Array(32))].map((n) => a[n % a.length]).join("");
  };
  const linkPerAltri = () => collegato()
    ? location.origin + location.pathname + "#ponte=" + encodeURIComponent(leggi("gb_ponte_url")) + "&k=" + leggi("gb_ponte_k") : "";

  async function collega(url) {
    url = (url || "").trim();
    if (!URL_OK.test(url) || !/\/exec$/.test(url)) throw new Error("Incolla l'indirizzo dell'App web dello script: comincia con https://script.google.com/ e finisce con /exec.");
    const chiave = chiaveNuova();
    const r = await chiama("imposta", { chiave }, url, "");
    if (!r.ok) throw new Error("Il ponte non ha accettato la chiave.");
    const p = await chiama("prova", {}, url, chiave);
    if (!p.ok) throw new Error("Il ponte non risponde con la chiave nuova.");
    scrivi("gb_ponte_url", url); scrivi("gb_ponte_k", chiave); scrivi("gb_versione", "");
    versione = "";
    const cera = await caricaDaDrive();
    if (!cera) { const t = esportaArchivio(); MOTORE.ultimoArchivio = t; cambiato(t); await salva(); }
    errore = ""; etichetta();
    caricaArchivio(); aggiorna();
    return cera;
  }

  function scollega() {
    ["gb_ponte_url", "gb_ponte_k", "gb_versione"].forEach((k) => scrivi(k, ""));
    versione = ""; daSalvare = null; errore = ""; etichetta();
  }

  async function copia(testo) {
    try { await navigator.clipboard.writeText(testo); notifica("Link copiato."); }
    catch { notifica("Non riesco a copiare: seleziona il link e usa Ctrl+C.", "errore"); }
  }

  function finestra() {
    if (collegato()) {
      const link = el("textarea", { class: "campo link-ponte", readonly: "", rows: "3", spellcheck: "false" });
      link.value = linkPerAltri();
      apriFinestra([
        el("h2", {}, "Archivio su Google Drive"),
        el("div", { class: "nota" }, errore ? "Ultimo salvataggio non riuscito: " + errore : "Collegato: ogni foglio archiviato si salva da solo nel tuo Google Drive (file «Generatore_Barcode_archivio.json»)."),
        el("div", { class: "nota" }, "Per usare lo stesso archivio su un altro computer o sul telefono apri lì questo link (per esempio mandandolo per email). Non serve accedere a Google. Chi ha il link può vedere e cambiare l'archivio: non condividerlo."),
        el("div", { class: "campi" }, link),
        piede(
          el("button", { class: "btn btn-grigio", type: "button", onclick: async () => {
            if (!(await conferma("Scollegare Google Drive?", "Su questo computer l'archivio resterà solo nel browser. Il file su Google Drive resta com'è e puoi ricollegarti con il link.", "SCOLLEGA", true))) return;
            scollega(); notifica("Google Drive scollegato su questo computer.", "info");
          } }, "SCOLLEGA"),
          el("button", { class: "btn btn-grigio", type: "button", onclick: () => { chiudiFinestra(); controlla(true); } }, "AGGIORNA ORA"),
          el("button", { class: "btn btn-blu", type: "button", onclick: () => copia(link.value) }, "COPIA LINK")),
      ], true);
      return;
    }
    const url = el("input", { class: "campo", placeholder: "https://script.google.com/macros/s/…/exec", spellcheck: "false", autocomplete: "off" });
    const passo = (n, ...testo) => el("li", {}, el("strong", {}, n + " "), ...testo);
    const vai = async () => {
      const b = v.querySelector(".btn-blu");
      b.disabled = true; b.textContent = "COLLEGO…";
      try {
        const c = await collega(url.value);
        chiudiFinestra();
        notifica(c ? "Collegato: archivio preso da Google Drive." : "Collegato: archivio salvato su Google Drive.");
        finestra();
      } catch (e) { notifica(e.message, "errore"); b.disabled = false; b.textContent = "COLLEGA"; }
    };
    const v = apriFinestra([
      el("h2", {}, "Collega l'archivio a Google Drive"),
      el("div", { class: "nota" }, "Da fare una volta sola, da un computer o telefono dove sei entrato in Google (non serve quello dell'ufficio). Poi ti do un link: aprendolo sul PC dell'ufficio usi lo stesso archivio senza accedere a Google."),
      el("ol", { class: "passi-ponte" },
        passo("1.", "Apri ", el("a", { href: "https://script.google.com/home/projects/create", target: "_blank", rel: "noopener" }, "script.google.com → Nuovo progetto"), "."),
        passo("2.", "Cancella quello che c'è e incolla il codice del ponte: ",
          el("button", { class: "btn btn-grigio btn-piccolo", type: "button", onclick: async () => {
            const t = await (await fetch("ponte/Codice.gs")).text(); copia(t);
          } }, "COPIA IL CODICE"), " Poi salva (icona del dischetto)."),
        passo("3.", "In alto a destra: Esegui il deployment → Nuovo deployment → tipo «App web». Esegui come: «Io». Chi ha accesso: «Chiunque». Premi Esegui il deployment e autorizza con il tuo account."),
        passo("4.", "Copia l'«URL dell'app web» (finisce con /exec) e incollalo qui sotto.")),
      el("div", { class: "campi" }, url),
      piede(btnAnnulla(), el("button", { class: "btn btn-blu", type: "button", onclick: vai }, "COLLEGA")),
    ], true);
    v.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === url) vai(); });
  }

  return { avvio, prima, cambiato, finestra, etichetta, collegato };
})();
