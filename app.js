/* GENERATORE BARCODE - interfaccia */
"use strict";

const $ = (id) => document.getElementById(id);
const SVGNS = "http://www.w3.org/2000/svg";
const stato = {
  righe: [], riepilogo: {}, foglio: null, selezionata: null, sezione: "elenco", nuove: new Set(), info: {},
  arch: { cartelle: [], fogli: [], aperto: null, percorso: "" }, filtroCartella: "*", filtroKpi: null, bozza: "", foto: null,
};

// api(): in motore.js (il programma Python gira nel browser)

// ------------------------------------------------------------ utilità ----
function el(tag, attr = {}, ...figli) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attr)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v);
  }
  for (const f of figli.flat()) if (f !== null && f !== undefined) e.append(f.nodeType ? f : String(f));
  return e;
}
function svg(tag, attr = {}) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v);
  return e;
}
function icona(d) {
  const s = svg("svg", { class: "ico", viewBox: "0 0 24 24", "aria-hidden": "true" });
  for (const p of d.split("|")) s.append(svg("path", { d: p }));
  return s;
}
const ICO = {
  cartella: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  tutti: "M4 6h16M4 12h16M4 18h16",
  matita: "M4 20h4L19 9l-4-4L4 16z|M13.5 6.5l4 4",
  cestino: "M4 7h16|M9 7V4h6v3|M6 7l1 13h10l1-13",
  stampa: "M7 9V3h10v6|M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2|M7 14h10v7H7z",
  sposta: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M10 13h6m-2-2 2 2-2 2",
};
const numero = (n) => (n ?? 0).toLocaleString("it-IT");
const data = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "2-digit" }) + " " +
    d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
};
let timerNotifica;
function notifica(testo, tipo = "ok") {
  document.querySelectorAll(".notifica").forEach((n) => n.remove());
  const simbolo = { ok: "✓", errore: "!", info: "i" }[tipo] || "i";
  const n = el("div", { class: "notifica " + tipo, role: "status" },
    el("span", { class: "notifica-icona", "aria-hidden": "true" }, simbolo), el("span", { class: "notifica-testo" }, testo));
  document.body.append(n);
  clearTimeout(timerNotifica);
  timerNotifica = setTimeout(() => n.remove(), tipo === "errore" ? 6500 : 4000);
}
async function prova(fn) {
  try { return await fn(); } catch (e) { notifica(e.message, "errore"); return null; }
}
const ordine = () => $("ordine").value;
function inCampo(t) { return t && t.closest && (t.closest("input, textarea, select") || t.isContentEditable); }
const titoloOggi = () => `INVENTARIO ${stato.info.oggi || new Date().toLocaleDateString("it-IT")}`;

// ---------------------------------------------------------- barcode ----
function barcodeSvg(barre) {
  const s = svg("svg", { viewBox: "0 0 1000 80", preserveAspectRatio: "none", "aria-hidden": "true" });
  const d = barre.map(([x, w]) => `M${x} 0h${w}v80h-${w}z`).join("");
  s.append(svg("path", { d, fill: "#1c1c1e" }));
  return s;
}

// ------------------------------------------------------- foglio di lavoro ----
async function aggiorna() {
  const dati = await prova(() => api("stato", { ordine: ordine() }));
  if (!dati) return;
  const prima = stato.foglio && stato.foglio.id;
  stato.righe = dati.righe;
  stato.riepilogo = dati.riepilogo;
  stato.foglio = dati.foglio;
  if ((stato.foglio && stato.foglio.id) !== prima) {
    $("titolo").value = stato.foglio ? stato.foglio.titolo : titoloOggi();
    $("cartella-stampa").value = stato.foglio ? (stato.foglio.cartella || "") : $("cartella-stampa").value;
  }
  if (!stato.righe.some((r) => r.id === stato.selezionata)) stato.selezionata = null;
  disegnaBanner();
  disegnaTabella();
  disegnaRiepilogo();
  aggiornaBarraStampa();
  if (stato.sezione === "stampa") aggiornaStampa();
}

function disegnaBanner() {
  const f = stato.foglio;
  $("banner-foglio").hidden = !f;
  if (!f) return;
  $("banner-titolo").textContent = `Foglio aperto: ${f.titolo}`;
  $("banner-testo").textContent = (f.cartella ? `Cartella ${f.cartella}` : "Archivio") + " · le righe si salvano da sole nello stesso file";
  aggiornaBannerStato();
}

function animaNumero(e, fine) {
  const vecchio = Number(e.dataset.mostrato ?? 0);
  e.dataset.mostrato = fine;
  const ridotto = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (ridotto || fine === vecchio || Math.abs(fine) > 100000) { e.textContent = numero(fine); return; }
  const t0 = performance.now(), durata = 550;
  const passo = (t) => {
    const k = Math.min(1, (t - t0) / durata), f = 1 - Math.pow(1 - k, 3);
    e.textContent = numero(Math.round(vecchio + (fine - vecchio) * f));
    if (k < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

function disegnaRiepilogo() {
  const r = stato.riepilogo;
  animaNumero($("kpi-articoli"), r.articoli ?? 0);
  animaNumero($("kpi-verifica"), r.da_verificare ?? 0);
  animaNumero($("kpi-doppi"), r.codici_doppi ?? 0);
  const c = $("cont-elenco");
  c.hidden = !stato.righe.length;
  c.textContent = stato.righe.length;
  $("btn-annulla").disabled = !r.annullabile;
  $("btn-svuota").disabled = !stato.righe.length;
  document.body.classList.toggle("foglio-vuoto", !stato.righe.length);
}

function disegnaTabella() {
  const q = $("cerca").value.trim().toUpperCase();
  let righe = q ? stato.righe.filter((r) => r.codice.toUpperCase().includes(q) || r.descrizione.toUpperCase().includes(q)) : stato.righe;
  if (!stato.righe.length) stato.filtroKpi = null;
  const filtro = stato.filtroKpi;
  if (filtro === "verifica") righe = righe.filter((r) => r.verifica);
  else if (filtro === "doppi") {
    const conta = new Map();
    stato.righe.forEach((r) => { if (!r.verifica) conta.set(r.codice, (conta.get(r.codice) || 0) + 1); });
    righe = righe.filter((r) => !r.verifica && conta.get(r.codice) > 1);
  }
  document.querySelectorAll(".kpi-filtro:not(.kpi-articoli)").forEach((k) => {
    const on = k.dataset.filtro === filtro;
    k.classList.toggle("attivo", on);
    k.setAttribute("aria-pressed", on ? "true" : "false");
  });
  $("filtro-attivo").hidden = !filtro;
  if (filtro) $("filtro-attivo-testo").textContent = filtro === "verifica" ? "Solo righe da verificare" : "Solo codici doppi";
  const corpo = $("corpo");
  corpo.replaceChildren();
  const vuoto = $("vuoto");
  vuoto.hidden = righe.length > 0;
  if (!righe.length) {
    if (filtro && stato.righe.length && !q) {
      vuoto.replaceChildren(el("strong", {}, filtro === "verifica" ? "Nessuna riga da verificare" : "Nessun codice doppio"),
        "Tutto a posto. Premi di nuovo il riquadro per vedere tutte le righe.");
    } else {
    vuoto.replaceChildren(...(q ? [] : [$("tpl-illustrazione").content.cloneNode(true)]),
      el("strong", {}, q ? "Nessun risultato" : "Foglio di lavoro vuoto"),
      q ? "Nessuna riga contiene «" + $("cerca").value + "»." : "Premi IMPORTA in alto e incolla le righe, oppure apri un foglio dall'archivio.");
    }
  }
  const frammento = document.createDocumentFragment();
  for (const r of righe) {
    const tr = el("tr", { "data-id": r.id, class: [r.verifica ? "da-verificare" : "", r.id === stato.selezionata ? "selezionata" : "", stato.nuove.has(r.id) ? "nuova" : ""].join(" ").trim() });
    tr.append(el("td", { class: "c-n" }, r.n));
    tr.append(el("td", { class: "c-cod" }, r.codice));
    if (r.verifica) {
      tr.append(el("td", {}, el("span", { class: "badge verifica" }, "DA VERIFICARE"), " ",
        el("span", { class: "verifica-testo" }, "doppio clic per correggere la riga")));
      tr.append(el("td", { class: "c-bar" }), el("td", { class: "c-qta" }));
    } else {
      tr.append(el("td", { class: "c-desc" }, r.descrizione));
      const bc = el("td", { class: "c-bar" });
      if (r.barre.length) bc.append(el("div", { class: "etichetta-bc" }, barcodeSvg(r.barre), el("span", {}, r.codice)));
      else bc.append(el("span", { class: "errore-bc" }, "Codice con caratteri non stampabili"));
      tr.append(bc);
      tr.append(el("td", { class: "c-qta", title: "Doppio clic per cambiare la quantità" }, r.quantita ?? ""));
    }
    frammento.append(tr);
  }
  corpo.append(frammento);
  stato.nuove.clear();
}

$("corpo").addEventListener("click", (e) => {
  const tr = e.target.closest("tr");
  if (!tr) return;
  stato.selezionata = Number(tr.dataset.id);
  document.querySelectorAll("#corpo tr.selezionata").forEach((t) => t.classList.remove("selezionata"));
  tr.classList.add("selezionata");
});
$("corpo").addEventListener("dblclick", (e) => {
  const tr = e.target.closest("tr");
  if (!tr) return;
  const riga = stato.righe.find((r) => r.id === Number(tr.dataset.id));
  if (!riga) return;
  if (riga.verifica) return finestraCorreggi(riga);
  if (e.target.closest(".c-qta")) return quantitaInCella(riga, e.target.closest(".c-qta"));
  finestraArticolo(riga);
});

function quantitaInCella(riga, td) {
  const inp = el("input", { class: "input-qta", type: "text", inputmode: "numeric", value: riga.quantita ?? "" });
  td.replaceChildren(inp);
  inp.focus();
  inp.select();
  let chiuso = false;
  const salva = async () => {
    if (chiuso) return;
    chiuso = true;
    const v = inp.value.trim();
    if (v === String(riga.quantita ?? "")) return aggiorna();
    const r = await prova(() => api("modifica_quantita", { id: riga.id, quantita: v }));
    if (r) notifica(`${r.codice}: quantità ${numero(riga.quantita)} → ${numero(r.quantita)}`);
    aggiorna();
  };
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); salva(); }
    if (e.key === "Escape") { chiuso = true; aggiorna(); }
  });
  inp.addEventListener("blur", salva);
}

// ------------------------------------------------------------ finestre ----
function apriFinestra(contenuto, larga = false) {
  chiudiFinestra();
  const velo = el("div", { class: "velo", id: "velo" }, el("div", { class: "finestra" + (larga ? " larga" : "") + (typeof larga === "string" ? " " + larga : ""), role: "dialog", "aria-modal": "true" }, contenuto));
  velo.addEventListener("mousedown", (e) => { if (e.target === velo) chiudiFinestra(); });
  $("finestre").append(velo);
  const primo = velo.querySelector("input, select, button.btn-blu");
  if (primo) primo.focus();
  return velo;
}
function chiudiFinestra() { const v = $("velo"); if (v) v.remove(); }
const piede = (...pulsanti) => el("div", { class: "finestra-piede" }, ...pulsanti);
const btnAnnulla = (fn) => el("button", { class: "btn btn-grigio", type: "button", onclick: fn || chiudiFinestra }, "ANNULLA");

/** Nuovo articolo (riga = null) o modifica di un articolo. */
function finestraArticolo(riga) {
  const nuovo = !riga;
  const cod = el("input", { class: "campo", value: riga ? riga.codice : "", autocomplete: "off" });
  const desc = el("input", { class: "campo", value: riga ? riga.descrizione : "", autocomplete: "off" });
  const qta = el("input", { class: "campo", value: riga ? (riga.quantita ?? "") : "", inputmode: "numeric", autocomplete: "off" });
  const salva = async () => {
    const r = await prova(() => nuovo
      ? api("aggiungi", { codice: cod.value, descrizione: desc.value, quantita: qta.value })
      : api("modifica", { id: riga.id, codice: cod.value, descrizione: desc.value, quantita: qta.value }));
    if (!r) return;
    chiudiFinestra();
    if (nuovo) stato.nuove.add(r.id);
    notifica(nuovo ? `Aggiunto ${r.codice}` : `Riga ${r.codice} aggiornata`);
    aggiorna();
  };
  const v = apriFinestra([
    el("h2", {}, nuovo ? "Nuovo articolo" : "Modifica articolo"),
    el("div", { class: "nota" }, nuovo ? "L'articolo viene aggiunto in fondo al foglio di lavoro." : "Per cambiare solo la quantità basta un doppio clic sul numero."),
    el("div", { class: "campi" },
      el("label", {}, el("span", { class: "etichetta" }, "Codice"), cod),
      el("label", {}, el("span", { class: "etichetta" }, "Descrizione"), desc),
      el("label", {}, el("span", { class: "etichetta" }, "Quantità"), qta)),
    piede(btnAnnulla(), el("button", { class: "btn btn-blu", type: "button", onclick: salva }, nuovo ? "AGGIUNGI" : "SALVA")),
  ]);
  (nuovo ? cod : qta).focus();
  if (!nuovo) qta.select();
  v.addEventListener("keydown", (e) => { if (e.key === "Enter") salva(); });
}

function finestraCorreggi(riga) {
  const t = el("input", { class: "campo", value: riga.codice, spellcheck: "false", style: "font-family: var(--mono)" });
  const salva = async () => {
    const r = await prova(() => api("correggi", { id: riga.id, testo: t.value }));
    if (r) { chiudiFinestra(); notifica(`Riga corretta: ${r.codice}`); aggiorna(); }
  };
  const v = apriFinestra([
    el("h2", {}, "Correggi la riga"),
    el("div", { class: "nota" }, "Scrivi codice, descrizione e quantità, ad esempio: 0100234 VITE TE M6X20 PZ 150"),
    el("div", { class: "campi" }, t),
    piede(btnAnnulla(), el("button", { class: "btn btn-blu", type: "button", onclick: salva }, "SALVA")),
  ], true);
  t.focus();
  v.addEventListener("keydown", (e) => { if (e.key === "Enter") salva(); });
}

function chiedi(titolo, testo, valore = "", pulsante = "SALVA") {
  return new Promise((risolvi) => {
    const inp = el("input", { class: "campo", value: valore, autocomplete: "off" });
    const fine = (v) => { chiudiFinestra(); risolvi(v); };
    const v = apriFinestra([el("h2", {}, titolo), testo ? el("div", { class: "nota" }, testo) : null,
      el("div", { class: "campi" }, inp),
      piede(btnAnnulla(() => fine(null)), el("button", { class: "btn btn-blu", type: "button", onclick: () => fine(inp.value) }, pulsante))]);
    inp.focus(); inp.select();
    v.addEventListener("keydown", (e) => { if (e.key === "Enter") fine(inp.value); });
  });
}

function conferma(titolo, testo, pulsante = "CONFERMA", rosso = false) {
  return new Promise((risolvi) => {
    const fine = (v) => { chiudiFinestra(); risolvi(v); };
    apriFinestra([el("h2", {}, titolo), el("div", { class: "nota" }, testo),
      piede(btnAnnulla(() => fine(false)), el("button", { class: "btn " + (rosso ? "btn-rosso" : "btn-blu"), type: "button", onclick: () => fine(true) }, pulsante))]);
  });
}

/** Codici doppi: una sola finestra di riepilogo.
 *  ELIMINA DOPPI o SOMMA LE QUANTITÀ per tutti; «Vedi i codici» apre l'elenco per scegliere codice per codice.
 *  Restituisce { elimina: [n], somma: [n] } oppure null se si annulla. */
function finestraDoppioni(doppioni) {
  // un gruppo per codice: la riga che resta + le righe in più
  const gruppi = [];
  const perCodice = new Map();
  doppioni.forEach((d) => {
    let g = perCodice.get(d.codice);
    if (!g) { g = { codice: d.codice, descrizione: d.originale.descrizione || d.descrizione, originale: d.originale, righe: [], scelta: "elimina" }; perCodice.set(d.codice, g); gruppi.push(g); }
    g.righe.push(d);
  });
  const extra = (g) => g.righe.reduce((t, d) => t + (d.quantita || 0), 0);
  const nRighe = doppioni.length;
  return new Promise((risolvi) => {
    const fine = (v) => { chiudiFinestra(); risolvi(v); };
    const tutti = (azione) => {
      const scelte = { elimina: [], somma: [] };
      gruppi.forEach((g) => g.righe.forEach((d) => scelte[azione || g.scelta].push(d.n)));
      fine(scelte);
    };
    const corpo = el("tbody", {}, gruppi.map((g) => {
      const tot = el("td", { class: "num doppi-tot" });
      const seg = el("div", { class: "scelta" });
      const bEl = el("button", { type: "button" }, "ELIMINA");
      const bSo = el("button", { type: "button" }, "SOMMA");
      const tr = el("tr", {});
      const applica = () => {
        bEl.classList.toggle("attiva", g.scelta === "elimina");
        bSo.classList.toggle("attiva", g.scelta === "somma");
        tr.classList.toggle("sommata", g.scelta === "somma");
        tot.textContent = numero((g.originale.quantita || 0) + (g.scelta === "somma" ? extra(g) : 0));
      };
      bEl.onclick = () => { g.scelta = "elimina"; applica(); };
      bSo.onclick = () => { g.scelta = "somma"; applica(); };
      seg.append(bEl, bSo);
      tr.append(
        el("td", { class: "codice" }, g.codice),
        el("td", { class: "doppi-desc", title: g.descrizione }, g.descrizione),
        el("td", { class: "num" }, numero(g.originale.quantita ?? 0)),
        el("td", { class: "num doppi-extra" }, g.righe.map((d) => "+" + numero(d.quantita)).join(" ")),
        tot,
        el("td", {}, seg));
      applica();
      return tr;
    }));
    const elenco = el("div", { class: "doppi-elenco", hidden: "" },
      el("div", { class: "tabella-box doppi-box" }, el("table", { class: "tabella tabella-doppi" },
        el("thead", {}, el("tr", {}, el("th", {}, "Codice"), el("th", {}, "Descrizione"), el("th", { class: "num" }, "C'è già"),
          el("th", { class: "num" }, "In più"), el("th", { class: "num" }, "Totale"), el("th", {}, "Scelta"))),
        corpo)));
    const btnScelte = el("button", { class: "btn btn-blu", type: "button", hidden: "", onclick: () => tutti(null) }, "IMPORTA CON QUESTE SCELTE");
    const apri = el("button", { class: "doppi-apri", type: "button", "aria-expanded": "false" },
      el("span", {}, "Vedi i codici e scegli uno per uno"), el("span", { class: "doppi-freccia", "aria-hidden": "true" }, "▾"));
    apri.onclick = () => {
      const aperto = elenco.hidden;
      elenco.hidden = !aperto;
      btnScelte.hidden = !aperto;
      apri.setAttribute("aria-expanded", aperto ? "true" : "false");
    };
    const testoCodici = gruppi.length === 1 ? "1 codice doppio" : `${gruppi.length} codici doppi`;
    const testoRighe = nRighe === gruppi.length ? "" : ` (${nRighe} righe in più)`;
    const velo = apriFinestra([
      el("div", { class: "doppi-testa" },
        el("div", { class: "doppi-icona", "aria-hidden": "true" }, "2×"),
        el("div", {}, el("h2", {}, testoCodici + testoRighe),
          el("div", { class: "nota" }, "Il primo codice resta com'è. Cosa faccio con le righe in più?"))),
      el("div", { class: "doppi-azioni" },
        el("button", { class: "doppi-scelta elimina", type: "button", onclick: () => tutti("elimina") },
          el("b", {}, "ELIMINA DOPPI"), el("span", {}, "tolgo le righe in più, le quantità restano quelle della prima")),
        el("button", { class: "doppi-scelta somma", type: "button", onclick: () => tutti("somma") },
          el("b", {}, "SOMMA LE QUANTITÀ"), el("span", {}, "una riga per codice, con la quantità totale"))),
      apri,
      elenco,
      el("div", { class: "finestra-piede doppi-piede" }, btnAnnulla(() => fine(null)), btnScelte),
    ], "finestra-doppi");
    velo.addEventListener("mousedown", (e) => { if (e.target === velo) risolvi(null); });
    velo.querySelector(".doppi-scelta.somma").focus();
  });
}

/** Il programma non è sicuro delle colonne: l'utente sceglie. */
function finestraColonne(r) {
  return new Promise((risolvi) => {
    const nomi = { "": "— ignora —", codice: "CODICE", descrizione: "DESCRIZIONE", quantita: "QUANTITÀ" };
    const scelta = {};
    for (const [campo, j] of Object.entries(r.proposta.mappa || {})) scelta[j] = campo;
    let intestazione = r.proposta.intestazione;
    const selects = [];
    for (let j = 0; j < r.colonne; j++) {
      const s = el("select", { class: "campo" }, Object.entries(nomi).map(([v, t]) => el("option", { value: v }, t)));
      s.value = scelta[j] || "";
      s.classList.toggle("scelto", !!s.value);
      s.onchange = () => {
        if (s.value) selects.forEach((x) => { if (x !== s && x.value === s.value) { x.value = ""; x.classList.remove("scelto"); } });
        s.classList.toggle("scelto", !!s.value);
      };
      selects.push(s);
    }
    const corpo = el("tbody", {});
    const disegna = () => {
      corpo.replaceChildren(...r.anteprima.map((riga, i) => el("tr", { class: i === intestazione ? "intestazione" : "" },
        riga.map((c) => el("td", { title: c }, c)))));
    };
    disegna();
    const selInt = el("select", { class: "campo" }, el("option", { value: "" }, "Nessuna: tutte le righe sono articoli"),
      r.anteprima.slice(0, 10).map((riga, i) => el("option", { value: i }, `Riga ${i + 1}: ${riga.filter(Boolean).join(" · ").slice(0, 60)}`)));
    selInt.value = intestazione == null ? "" : String(intestazione);
    selInt.onchange = () => { intestazione = selInt.value === "" ? null : Number(selInt.value); disegna(); };
    const fine = (ok) => {
      if (!ok) { chiudiFinestra(); return risolvi(null); }
      const mappa = {};
      selects.forEach((s, j) => { if (s.value) mappa[s.value] = j; });
      if (mappa.codice == null || mappa.quantita == null) return notifica("Indica almeno la colonna del CODICE e quella della QUANTITÀ.", "errore");
      chiudiFinestra();
      risolvi({ mappa, intestazione });
    };
    apriFinestra([
      el("h2", {}, "Quali sono le colonne?"),
      el("div", { class: "nota" }, `Ho letto ${r.righe_totali} righe ma non sono sicuro delle colonne: scegli sopra ogni colonna cosa contiene. Le prime righe del file:`),
      el("label", { style: "display:grid; gap:6px; margin-top:12px" }, el("span", { class: "etichetta" }, "Riga di intestazione"), selInt),
      el("div", { class: "colonne-tabella" }, el("table", {}, el("thead", {}, el("tr", {}, selects.map((s) => el("th", {}, s)))), corpo)),
      piede(btnAnnulla(() => fine(false)), el("button", { class: "btn btn-blu", type: "button", onclick: () => fine(true) }, "CONTINUA")),
    ], true);
  });
}

// -------------------------------------------------------- importazione ----
async function completaImportazione(r, origine) {
  if (!r) return false;
  if (r.serve_colonne) {
    const s = await finestraColonne(r);
    if (!s) { notifica("Importazione annullata.", "info"); return false; }
    r = await prova(() => api("applica_colonne", { token: r.token, mappa: s.mappa, intestazione: s.intestazione }));
    if (!r) return false;
  }
  if (!r.lette) { notifica("Nessuna riga da importare.", "info"); return false; }
  let decisioni = {};
  if (r.doppioni && r.doppioni.length) {
    decisioni = await finestraDoppioni(r.doppioni);
    if (!decisioni) { notifica("Importazione annullata.", "info"); return false; }
  }
  const prima = new Set(stato.righe.map((x) => x.id));
  const fatto = await prova(() => api("importa", { token: r.token, decisioni }));
  if (!fatto) return false;
  const piu = (n, uno, tanti) => `${n} ${n === 1 ? uno : tanti}`;
  let msg = `${origine}: ${fatto.aggiunte === 1 ? "aggiunta" : "aggiunte"} ${piu(fatto.aggiunte, "riga", "righe")}`;
  if (fatto.da_verificare) msg += ` · ${fatto.da_verificare} da verificare`;
  if (fatto.sommate) msg += ` · ${piu(fatto.sommate, "doppione sommato", "doppioni sommati")}`;
  if (fatto.scartate) msg += ` · ${piu(fatto.scartate, "doppione eliminato", "doppioni eliminati")}`;
  if (r.regola) msg += ` · formato nuovo letto con la regola generale: ${piu(r.saltate || 0, "riga saltata", "righe saltate")} (intestazioni, totali, prezzi), controlla che ci siano tutti gli articoli`;
  notifica(msg, fatto.da_verificare || r.regola ? "info" : "ok");
  const dati = await prova(() => api("stato", { ordine: ordine() }));
  if (dati) dati.righe.forEach((x) => { if (!prima.has(x.id)) stato.nuove.add(x.id); });
  if (stato.sezione !== "elenco") vaiA("elenco");
  await aggiorna();
  canale.postMessage("aggiorna");          // le altre finestre del programma si aggiornano
  return true;
}

async function importaTesto(testo) {
  if (!testo || !testo.trim()) { notifica("Non ci sono righe da importare.", "info"); return; }
  const r = await prova(() => api("prepara_testo", { testo }));
  const ok = await completaImportazione(r, "Testo");
  if (ok) { stato.bozza = ""; lasciaFoto(); }
  return ok;
}

function base64(file) {
  return new Promise((ok, ko) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).split(",")[1] || "");
    fr.onerror = () => ko(new Error("Il file non si legge"));
    fr.readAsDataURL(file);
  });
}

/** PDF del gestionale (DDT, ordine, proposta): codice, descrizione e quantità, poi come il testo incollato. */
async function importaPdf(file) {
  if (!file) return false;
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
    notifica("Scegli un PDF (DDT, ordine o proposta).", "errore");
    return false;
  }
  notifica(`Leggo ${file.name}… (se è una scansione ci vuole qualche secondo per pagina)`, "info");
  const contenuto = await prova(() => base64(file));
  if (contenuto == null) return false;
  document.body.classList.add("occupato");
  let r;
  try { r = await prova(() => api("prepara_pdf", { nome: file.name, contenuto })); }
  finally { document.body.classList.remove("occupato"); }
  if (!r) return false;
  if (r.scansione) {
    // PDF scansionato: come una foto, le righe vanno nella casella da ricontrollare
    lasciaFoto();
    stato.foto = { url: null, nome: file.name, letto: r.letto || "", dubbi: r.dubbi || [] };
    const prima = (stato.bozza || "").replace(/\s+$/, "");
    stato.bozza = (prima ? prima + "\n" : "") + r.testo;
    if ($("velo")) chiudiFinestra();
    finestraIncolla();
    avvisoFoto(r);
    return null;                  // finestra gia' aperta con le righe da controllare
  }
  return completaImportazione(r, `PDF «${file.name}»`);
}
function scegliPdf() {
  const inp = el("input", { type: "file", accept: ".pdf,application/pdf", hidden: "" });
  inp.onchange = async () => {
    const f = inp.files[0];
    inp.remove();
    if (!f) return;
    chiudiFinestra();
    const ok = await importaPdf(f);
    if (ok === false && stato.bozza) finestraIncolla();
  };
  document.body.append(inp);
  inp.click();
}

/* ============================================================ PDF SCANSIONATI (righe da controllare) */
const ICO_PDF = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 13h6M9 17h4"/></svg>';
/** Avviso dopo la lettura di un PDF scansionato: le righe vanno controllate. */
function avvisoFoto(r) {
  let m = `PDF scansionato: ${r.righe} ${r.righe === 1 ? "riga letta" : "righe lette"}. Controllale (0/O, 1/I, 5/S) prima di importare`;
  if (r.senza_quantita) m += ` · ${r.senza_quantita} senza quantità («?»)`;
  if (r.dubbi && r.dubbi.length) m += ` · ${r.dubbi.length} ${r.dubbi.length === 1 ? "codice dubbio" : "codici dubbi"}: ${r.dubbi.slice(0, 6).join(", ")}${r.dubbi.length > 6 ? "…" : ""}`;
  notifica(m + ".", r.senza_quantita ? "info" : "ok");
}
function lasciaFoto() {
  if (stato.foto && stato.foto.url) URL.revokeObjectURL(stato.foto.url);
  stato.foto = null;
}
function apriFotoGrande() {
  if (!stato.foto || !stato.foto.url) return;
  const v = el("div", { class: "foto-grande", role: "dialog", "aria-label": "Foto", onclick: () => v.remove() },
    el("img", { src: stato.foto.url, alt: "Foto del foglio" }), el("span", {}, "clic per chiudere"));
  document.body.append(v);
}

/** IMPORTA: finestra grande per incollare il testo. Se l'importazione si annulla
 *  (per esempio dai doppioni) la finestra si riapre con lo stesso testo. */
function finestraIncolla() {
  const area = el("textarea", { class: "incolla incolla-grande", id: "incolla", spellcheck: "false",
    placeholder: "Incolla qui le righe copiate dal gestionale (Ctrl+V o tasto destro › Incolla)…\n0100234 VITE TE M6X20 ZINCATA 8.8 PZ 150" });
  area.value = stato.bozza || "";
  const conta = el("span", { class: "nota incolla-conta" });
  const contaRighe = () => {
    const n = area.value.split(/\r?\n/).filter((x) => x.trim()).length;
    conta.textContent = n ? `${n} ${n === 1 ? "riga" : "righe"} pronte` : "Nessuna riga";
    btnOk.disabled = !n;
  };
  const vai = async () => {
    const testo = area.value;
    if (!testo.trim()) return;
    stato.bozza = testo;
    chiudiFinestra();
    const ok = await importaTesto(testo);
    if (!ok && stato.bozza) finestraIncolla();
  };
  const btnOk = el("button", { class: "btn btn-blu btn-grande btn-importa-conferma", type: "button", onclick: vai }, "IMPORTA");
  area.addEventListener("input", () => { stato.bozza = area.value; contaRighe(); });
  area.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); vai(); } });
  apriFinestra([
    el("div", { class: "incolla-testa" },
      el("div", {}, el("h2", {}, "Incolla il testo"),
        el("div", { class: "nota" }, "Copia le righe dal gestionale e incollale qui. Codice, descrizione e quantità si dividono da soli.")),
      el("div", { class: "incolla-sorgenti" },
        el("button", { class: "btn-pdf", type: "button", onclick: scegliPdf, title: "DDT, ordine o proposta in PDF: prende codice, descrizione e quantità" },
          el("span", { class: "ico-posto ico-pdf" }),
          el("span", {}, el("b", {}, "DA PDF"), el("small", {}, "DDT · ordine · proposta"))))),
    stato.foto && stato.foto.dubbi && stato.foto.dubbi.length
      ? el("div", { class: "avviso-dubbi" },
          el("b", {}, `Controlla questi ${stato.foto.dubbi.length === 1 ? "codice" : "codici"}:`),
          " ", stato.foto.dubbi.join(" · "),
          el("span", {}, " — il lettore può aver scambiato 0/O, 1/I, 5/S"))
      : null,
    stato.foto
      ? el("div", { class: "incolla-con-foto" }, area,
          el("figure", { class: "incolla-foto" },
            stato.foto.url
              ? el("img", { src: stato.foto.url, alt: "Foto del foglio", title: "Clic per ingrandire", onclick: apriFotoGrande })
              : el("div", { class: "foto-scansione" }, el("b", {}, "PDF scansionato"), el("span", {}, "Controlla le righe con il foglio di carta o con il PDF aperto")),
            el("figcaption", {}, el("span", {}, stato.foto.nome),
              el("button", { type: "button", class: "foto-togli", title: "Togli", onclick: () => { lasciaFoto(); chiudiFinestra(); finestraIncolla(); } }, "✕")),
            stato.foto.letto ? el("details", { class: "foto-letto" }, el("summary", {}, "Testo letto dalla scansione"), el("pre", {}, stato.foto.letto)) : null))
      : area,
    el("div", { class: "finestra-piede incolla-piede" },
      conta,
      el("button", { class: "btn btn-grigio", type: "button", onclick: () => { area.value = ""; stato.bozza = ""; contaRighe(); area.focus(); } }, "PULISCI"),
      btnAnnulla(() => chiudiFinestra()),
      btnOk),
  ], "finestra-incolla");
  document.querySelectorAll(".ico-posto.ico-pdf").forEach((x) => { x.outerHTML = ICO_PDF; });
  contaRighe();
  area.focus();
}
$("btn-apri-importa").onclick = finestraIncolla;
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "i" && !$("velo")) { e.preventDefault(); finestraIncolla(); }
});
// i file trascinati sulla finestra non si aprono (si incolla solo il testo)
const haFile = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
document.addEventListener("dragover", (e) => { if (haFile(e)) e.preventDefault(); });
document.addEventListener("drop", async (e) => {
  if (!haFile(e) || e.target.closest("[data-file-ok]")) return;
  e.preventDefault();
  const f = e.dataTransfer.files[0];
  if (f && stato.sezione === "elenco" && (/\.pdf$/i.test(f.name) || f.type === "application/pdf")) {
    if ($("velo")) chiudiFinestra();
    await importaPdf(f);
    return;
  }
  notifica(stato.sezione === "elenco" ? "Trascina un PDF, oppure incolla le righe con Ctrl+V." : "Qui non si possono trascinare file.", "info");
});
// Ctrl+V fuori dalle caselle: si importa subito
document.addEventListener("paste", (e) => {
  if (inCampo(e.target) || $("velo")) return;
  const testo = e.clipboardData && e.clipboardData.getData("text");
  if (testo) { e.preventDefault(); importaTesto(testo); }
});

// ------------------------------------------------------------- azioni ----
async function eliminaSelezionata() {
  if (stato.selezionata == null) return notifica("Seleziona prima una riga.", "info");
  const r = await prova(() => api("elimina", { id: stato.selezionata }));
  if (r) { notifica(`Eliminata la riga ${r.codice} · Ctrl+Z per annullare`); aggiorna(); }
}
async function annulla() {
  const r = await prova(() => api("annulla"));
  if (r) { notifica(r.annullato ? "Ultima operazione annullata" : "Niente da annullare", "info"); aggiorna(); }
}
$("btn-elimina").onclick = eliminaSelezionata;
$("btn-annulla").onclick = annulla;
$("btn-nuovo").onclick = () => finestraArticolo(null);
$("btn-modifica").onclick = () => {
  const r = stato.righe.find((x) => x.id === stato.selezionata);
  if (!r) return notifica("Seleziona prima una riga.", "info");
  r.verifica ? finestraCorreggi(r) : finestraArticolo(r);
};
$("btn-chiudi-foglio").onclick = async () => {
  if (await prova(() => api("chiudi_foglio"))) { notifica("Foglio chiuso: è salvato nell'archivio.", "info"); aggiorna(); }
};
$("cerca").addEventListener("input", disegnaTabella);
$("ordine").addEventListener("change", () => { $("ordine-stampa").value = ordine(); aggiorna(); });
$("ordine-stampa").addEventListener("change", () => { $("ordine").value = $("ordine-stampa").value; aggiorna(); });

// -------------------------------------------------------------- stampa ----
let timerAnteprima;
async function aggiornaStampa() {
  const r = stato.riepilogo;
  $("rs-articoli").textContent = numero(r.articoli);
  $("rs-pezzi").textContent = numero(r.pezzi);
  const box = $("avvisi-stampa");
  box.replaceChildren();
  if (stato.foglio) box.append(el("div", { class: "avviso avviso-info" }, `Stai modificando il foglio «${stato.foglio.titolo}»: la stampa aggiorna lo stesso file.`));
  if (stato.righe.length) {
    const avvisi = await prova(() => api("controlli", { ordine: ordine() }));
    if (avvisi && avvisi.length) box.append(el("div", { class: "avviso avviso-ambra" }, el("ul", {}, avvisi.map((a) => el("li", {}, a)))));
  }
  clearTimeout(timerAnteprima);
  timerAnteprima = setTimeout(disegnaAnteprima, 120);
}

async function disegnaAnteprima() {
  const ant = $("anteprima");
  if (!stato.righe.length) {
    $("rs-pagine").textContent = "0";
    ant.replaceChildren(el("div", { class: "vuoto" }, el("strong", {}, "Niente da stampare"), "Il foglio di lavoro è vuoto: incolla le righe o apri un foglio dall'archivio."));
    return;
  }
  const dati = await prova(() => api("anteprima", { titolo: $("titolo").value, ordine: ordine() }));
  if (!dati) return;
  $("rs-pagine").textContent = dati.totale_pagine;
  const fogli = dati.pagine.map((p, i) => {
    const s = svg("svg", { viewBox: "0 0 595.2756 841.8898" });
    const perColore = {};
    for (const [x, y, w, h, c] of p.r) (perColore[c] = perColore[c] || []).push(`M${x} ${y}h${w}v${h}h-${w}z`);
    for (const [c, d] of Object.entries(perColore).sort((a, b) => (a[0] === "#000000") - (b[0] === "#000000"))) s.append(svg("path", { d: d.join(""), fill: c }));
    for (const [x1, y1, x2, y2, w, c] of p.l) s.append(svg("line", { x1, y1, x2, y2, stroke: c, "stroke-width": w, "stroke-linecap": "square" }));
    for (const [x, y, t, size, bold, c] of p.t) {
      const tx = svg("text", { x, y: y + size * 0.35, "font-size": size, fill: c, "font-weight": bold ? 700 : 400 });
      tx.textContent = t;
      s.append(tx);
    }
    return [el("div", { class: "foglio" }, s), el("div", { class: "foglio-n" }, `Pagina ${i + 1} di ${dati.totale_pagine}`)];
  });
  if (dati.totale_pagine > dati.pagine.length) fogli.push(el("div", { class: "nota" }, `Anteprima delle prime ${dati.pagine.length} pagine: le altre vengono stampate normalmente.`));
  ant.replaceChildren(...fogli.flat());
}
$("titolo").addEventListener("input", () => { clearTimeout(timerAnteprima); timerAnteprima = setTimeout(disegnaAnteprima, 300); });

function pronto() {
  if (!stato.righe.length) { notifica("Il foglio di lavoro è vuoto: incolla prima le righe.", "info"); return false; }
  return true;
}
const NUOVA_CARTELLA = "::nuova::";   // i nomi di cartella non possono contenere ":"
const argomentiStampa = () => ({ titolo: $("titolo").value, ordine: ordine(), cartella: $("cartella-stampa").value || null });
function dopoArchiviazione(r, testo) {
  const f = r.archiviato;
  const dove = f ? (f.cartella ? `nella cartella «${f.cartella}»` : "nell'archivio") : "";
  notifica(`${testo} · «${f ? f.titolo : ""}» salvato ${dove} · foglio di lavoro pronto per il prossimo`);
  $("titolo").value = titoloOggi();
  caricaArchivio();
  vaiA("elenco");
  aggiorna();
}
async function stampa() {
  if (!pronto()) return;
  const r = await prova(() => api("stampa", argomentiStampa()));
  if (r) dopoArchiviazione(r, `Pronto per la stampa (${r.pagine} ${r.pagine === 1 ? "pagina" : "pagine"})`);
}
$("btn-stampa").onclick = stampa;
$("btn-apri-pdf").onclick = async () => {
  if (!pronto()) return;
  const r = await prova(() => api("apri_pdf", argomentiStampa()));
  if (r) dopoArchiviazione(r, "PDF aperto");
};
$("btn-salva-pdf").onclick = async () => {
  if (!pronto()) return;
  const r = await prova(() => api("salva_pdf", argomentiStampa()));
  if (!r || (!r.scarica && !r.salvato)) return;
    dopoArchiviazione(r, "PDF salvato");
};
$("btn-salva-archivio").onclick = async () => {
  if (!pronto()) return;
  const a = argomentiStampa();
  const r = await prova(() => api("salva_archivio", { titolo: a.titolo, cartella: a.cartella }));
  if (!r) return;
  const f = r.archiviato;
  notifica(`«${f.titolo}» salvato ${f.cartella ? "nella cartella «" + f.cartella + "»" : "nell'archivio"} · resta aperto: le modifiche si salvano da sole`);
  caricaArchivio();
  aggiorna();
};

// ------------------------------------------------------------ archivio ----
async function caricaArchivio() {
  const a = await prova(() => api("archivio_elenco"));
  if (!a) return;
  stato.arch = a;
  if (stato.filtroCartella !== "*" && stato.filtroCartella !== "" && !a.cartelle.some((c) => c.nome === stato.filtroCartella)) stato.filtroCartella = "*";
  // "Salva in" della sezione Stampa
  const sel = $("cartella-stampa"), val = sel.value;
  sel.replaceChildren(el("option", { value: "" }, "Archivio (nessuna cartella)"), ...a.cartelle.map((c) => el("option", { value: c.nome }, c.nome)),
    el("option", { value: NUOVA_CARTELLA }, "+ Nuova cartella…"));
  sel.value = stato.foglio ? (stato.foglio.cartella || "") : (a.cartelle.some((c) => c.nome === val) ? val : "");
  aggiornaBarraStampa();
  const cont = $("cont-archivio");
  cont.hidden = !a.fogli.length;
  cont.textContent = a.fogli.length;
  disegnaArchivio();
}

function voceCartella(chiave, nome, n, simbolo, conAzioni) {
  const b = el("div", { class: "cartella" + (stato.filtroCartella === chiave ? " attiva" : ""), "data-cartella": chiave, role: "button", tabindex: "0" },
    simbolo, el("span", { class: "nome", title: nome }, nome), el("span", { class: "n" }, n));
  if (conAzioni) {
    b.append(
      el("button", { class: "mini", type: "button", title: "Rinomina la cartella", "aria-label": "Rinomina la cartella", onclick: (e) => { e.stopPropagation(); rinominaCartella(nome); } }, icona(ICO.matita)),
      el("button", { class: "mini rosso", type: "button", title: "Elimina la cartella", "aria-label": "Elimina la cartella", onclick: (e) => { e.stopPropagation(); eliminaCartella(nome, n); } }, icona(ICO.cestino)));
  }
  b.onclick = () => { stato.filtroCartella = chiave; disegnaArchivio(); };
  b.onkeydown = (e) => { if (e.key === "Enter" && e.target === b) b.onclick(); };
  // destinazione per spostare i fogli trascinati
  if (chiave !== "*") {
    b.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("text/foglio")) { e.preventDefault(); b.classList.add("bersaglio"); } });
    b.addEventListener("dragleave", () => b.classList.remove("bersaglio"));
    b.addEventListener("drop", async (e) => {
      e.preventDefault();
      b.classList.remove("bersaglio");
      const id = e.dataTransfer.getData("text/foglio");
      if (id) spostaFoglio(id, chiave || null);
    });
  }
  return b;
}

function disegnaArchivio() {
  const a = stato.arch;
  const senza = a.fogli.filter((f) => !f.cartella).length;
  $("lista-cartelle").replaceChildren(
    voceCartella("*", "Tutti i fogli", a.fogli.length, icona(ICO.tutti), false),
    voceCartella("", "Senza cartella", senza, icona(ICO.cartella), false),
    ...a.cartelle.map((c) => voceCartella(c.nome, c.nome, c.fogli, icona(ICO.cartella), true)));
  const f = stato.filtroCartella;
  $("arch-titolo").textContent = f === "*" ? "Tutti i fogli" : f === "" ? "Senza cartella" : `Cartella ${f}`;
  const q = $("cerca-arch").value.trim().toUpperCase();
  const fogli = a.fogli.filter((x) => (f === "*" || (x.cartella || "") === f) && (!q || x.titolo.toUpperCase().includes(q)));
  const corpo = $("corpo-arch");
  corpo.replaceChildren(...fogli.map((x) => {
    const tr = el("tr", { draggable: "true", class: x.id === a.aperto ? "aperto" : "" },
      el("td", { class: "titolo-foglio" }, el("div", {}, x.titolo, x.id === a.aperto ? el("span", { class: "badge verifica", style: "margin-left:8px" }, "APERTO") : null),
        el("div", { class: "sotto-titolo" }, x.cartella ? `cartella ${x.cartella}` : "senza cartella")),
      el("td", { class: "num" }, numero(x.articoli)),
      el("td", { class: "num" }, numero(x.pezzi)),
      el("td", { class: "data" }, el("div", {}, "modificato ", data(x.modificato)), el("div", {}, "stampato ", data(x.stampato))),
      el("td", { class: "azioni" },
        el("button", { class: "btn btn-blu btn-piccolo", type: "button", onclick: () => apriFoglio(x) }, "APRI"), " ",
        el("button", { class: "mini", type: "button", title: "Ristampa", "aria-label": "Ristampa", onclick: () => ristampa(x) }, icona(ICO.stampa)),
        el("button", { class: "mini", type: "button", title: "Rinomina", "aria-label": "Rinomina", onclick: () => rinominaFoglio(x) }, icona(ICO.matita)),
        el("button", { class: "mini", type: "button", title: "Sposta in un'altra cartella", "aria-label": "Sposta", onclick: () => finestraSposta(x) }, icona(ICO.sposta)),
        el("button", { class: "mini rosso", type: "button", title: "Elimina", "aria-label": "Elimina", onclick: () => eliminaFoglio(x) }, icona(ICO.cestino))));
    tr.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/foglio", x.id); e.dataTransfer.effectAllowed = "move"; });
    tr.addEventListener("dblclick", (e) => { if (!e.target.closest("button")) apriFoglio(x); });
    return tr;
  }));
  const vuoto = $("vuoto-arch");
  vuoto.hidden = fogli.length > 0;
  vuoto.replaceChildren(el("strong", {}, q ? "Nessun foglio trovato" : "Nessun foglio qui"),
    q ? "Prova con un altro nome." : "Ogni stampa finisce nell'archivio. Puoi anche salvare dalla sezione Stampa senza stampare.");
  ARCHIVIO.etichetta();
}
$("cerca-arch").addEventListener("input", disegnaArchivio);

async function apriFoglio(x) {
  if (daSalvare()) {
    const s = await sceltaSalvataggio(`Prima di aprire «${x.titolo}».`);
    if (s === "annulla" || s === null) return;
    if (s === "salva" && !(await salvaFoglioAperto())) return;
  }
  if (stato.righe.length && !stato.foglio) {
    if (!(await conferma("Sostituire il foglio di lavoro?", `Nel foglio di lavoro ci sono ${stato.righe.length} righe non salvate nell'archivio: aprendo «${x.titolo}» verranno tolte.`, "APRI COMUNQUE"))) return;
  }
  const f = await prova(() => api("apri_foglio", { id: x.id }));
  if (!f) return;
  notifica(`Aperto «${f.titolo}»: le righe si salvano da sole`);
  vaiA("elenco");
  await aggiorna();
  caricaArchivio();
  await chiediCosaFareConFoglio(f);
}
async function ristampa(x) {
  const r = await prova(() => api("stampa_foglio", { id: x.id, ordine: ordine() }));
  if (r) { notifica(`«${x.titolo}» pronto per la stampa`); caricaArchivio(); }
}
async function rinominaFoglio(x) {
  const t = await chiedi("Rinomina il foglio", "Il nuovo nome compare anche in testa al foglio stampato.", x.titolo, "RINOMINA");
  if (t == null || !t.trim() || t.trim() === x.titolo) return;
  if (await prova(() => api("rinomina_foglio", { id: x.id, titolo: t }))) { notifica("Foglio rinominato"); await caricaArchivio(); aggiorna(); }
}
async function spostaFoglio(id, cartella) {
  const r = await prova(() => api("sposta_foglio", { id, cartella }));
  if (r) { notifica(cartella ? `Spostato nella cartella «${cartella}»` : "Spostato fuori dalle cartelle"); await caricaArchivio(); aggiorna(); }
}
function finestraSposta(x) {
  const sel = el("select", { class: "campo" }, el("option", { value: "" }, "Nessuna cartella"), stato.arch.cartelle.map((c) => el("option", { value: c.nome }, c.nome)));
  sel.value = x.cartella || "";
  apriFinestra([el("h2", {}, `Sposta «${x.titolo}»`), el("div", { class: "campi" }, el("label", {}, el("span", { class: "etichetta" }, "Cartella"), sel)),
    piede(btnAnnulla(), el("button", { class: "btn btn-blu", type: "button", onclick: () => { chiudiFinestra(); spostaFoglio(x.id, sel.value || null); } }, "SPOSTA"))]);
}
async function eliminaFoglio(x) {
  if (!(await conferma("Eliminare il foglio?", `«${x.titolo}» viene cancellato definitivamente dall'archivio.`, "ELIMINA", true))) return;
  if (await prova(() => api("elimina_foglio", { id: x.id }))) { notifica(`«${x.titolo}» eliminato`); await caricaArchivio(); aggiorna(); }
}
$("btn-nuova-cartella").onclick = async () => {
  const n = await chiedi("Nuova cartella", "Per esempio il nome della cassettiera: Beta, Punte…", "", "CREA");
  if (n == null || !n.trim()) return;
  const r = await prova(() => api("nuova_cartella", { nome: n }));
  if (r) { stato.filtroCartella = r.nome; notifica(`Cartella «${r.nome}» creata`); caricaArchivio(); }
};
async function rinominaCartella(nome) {
  const n = await chiedi("Rinomina la cartella", "", nome, "RINOMINA");
  if (n == null || !n.trim() || n.trim() === nome) return;
  const r = await prova(() => api("rinomina_cartella", { vecchio: nome, nuovo: n }));
  if (r) { if (stato.filtroCartella === nome) stato.filtroCartella = r.nome; notifica("Cartella rinominata"); await caricaArchivio(); aggiorna(); }
}
async function eliminaCartella(nome, n) {
  const testo = n ? `La cartella «${nome}» e i suoi ${n} fogli vengono cancellati definitivamente.` : `La cartella «${nome}» è vuota e viene cancellata.`;
  if (!(await conferma("Eliminare la cartella?", testo, "ELIMINA", true))) return;
  if (await prova(() => api("elimina_cartella", { nome }))) { notifica(`Cartella «${nome}» eliminata`); await caricaArchivio(); aggiorna(); }
}

// ------------------------------------------------------------- sezioni ----
const SEZIONI = {
  elenco: ["Elenco", "Incolla il testo o importa un file, controlla e stampa"],
  archivio: ["Archivio", "Fogli stampati e salvati: riaprili, modificali, ristampali"],
  stampa: ["Stampa", "Anteprima del foglio A4: una riga per articolo, barcode Code 128"],
  appunti: ["Correzione giacenze", "Confronta le giacenze del computer con i conteggi e stampa la correzione"],
};
function vaiA(sezione) {
  stato.sezione = sezione;
  document.body.classList.toggle("sez-elenco", sezione === "elenco");
  document.querySelectorAll(".scheda[data-sezione]").forEach((b) => b.classList.toggle("attiva", b.dataset.sezione === sezione));
  document.querySelectorAll(".sezione").forEach((s) => s.classList.toggle("attiva", s.id === "sezione-" + sezione));
  $("titolo-sezione").textContent = SEZIONI[sezione][0];
  $("sottotitolo-sezione").textContent = SEZIONI[sezione][1];
  $("btn-vai-stampa").hidden = sezione === "stampa" || sezione === "appunti";   // nelle giacenze si stampa dal pulsante accanto a SALVA PDF
  if (sezione === "stampa") aggiornaStampa();
  if (sezione === "archivio") caricaArchivio();
}
document.querySelectorAll(".scheda[data-sezione]").forEach((b) => (b.onclick = () => vaiA(b.dataset.sezione)));
$("btn-vai-stampa").onclick = () => vaiA("stampa");
$("btn-menu").onclick = () => document.body.classList.toggle("menu-chiuso");

// ----------------------------------------------------------- tastiera ----
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("velo")) return chiudiFinestra();
  if ($("velo")) return;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.key.toLowerCase() === "p") { e.preventDefault(); return stato.sezione === "appunti" ? stampaCorrezione() : stampa(); }
  if (ctrl && e.key.toLowerCase() === "f") { e.preventDefault(); if (stato.sezione === "archivio") $("cerca-arch").focus(); else { vaiA("elenco"); $("cerca").focus(); } return; }
  if (inCampo(e.target)) return;
  if (ctrl && e.key.toLowerCase() === "z") { e.preventDefault(); return annulla(); }
  if (e.key === "Delete" && stato.sezione === "elenco") { e.preventDefault(); return eliminaSelezionata(); }
});

// -------------------------------------------------------------- avvio ----
(async function avvio() {
  const info = await prova(() => api("info"));
  if (info) {
    stato.info = info;
    $("piede").textContent = `Versione ${info.versione}` + (info.build ? ` · build ${info.build}` : "");
    $("data-oggi").textContent = new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    $("titolo").value = titoloOggi();
    if (!info.finestra) setInterval(() => api("ping").catch(() => {}), 20000);   // modalità browser
  }
  await caricaArchivio();
  await aggiorna();
})();


/* ============================================================ CORREZIONE GIACENZE */

const appunti = { chiave: "codice", crescente: true, segno: "tutti", timer: null, righe: [], info: null, escludiZero: false };
try { appunti.escludiZero = localStorage.getItem("gb-escludi-zero") === "1"; } catch { /* niente memoria del browser */ }

/** Somma delle rettifiche (differenze) delle righe che vanno nel foglio. */
function totaliRettifiche(righe) {
  const t = { piu: 0, meno: 0, nPiu: 0, nMeno: 0, nZero: 0 };
  righe.forEach((r) => {
    if (r.differenza > 0) { t.piu += r.differenza; t.nPiu++; }
    else if (r.differenza < 0) { t.meno += r.differenza; t.nMeno++; }
    else t.nZero++;
  });
  t.totale = t.piu + t.meno;
  return t;
}
const escA = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Ordine della tabella: colonna scelta, poi eventuale «positivi/negativi prima». */
function righeOrdinate() {
  const dir = appunti.crescente ? 1 : -1;
  const k = appunti.chiave;
  const base = appunti.escludiZero ? appunti.righe.filter((r) => r.differenza !== 0) : appunti.righe;
  const out = [...base].sort((a, b) => {
    const va = a[k], vb = b[k];
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
    return String(va ?? "").localeCompare(String(vb ?? ""), "it", { numeric: true }) * dir;
  });
  if (appunti.segno === "positivi") out.sort((a, b) => (a.differenza > 0 ? 0 : 1) - (b.differenza > 0 ? 0 : 1));
  if (appunti.segno === "negativi") out.sort((a, b) => (a.differenza < 0 ? 0 : 1) - (b.differenza < 0 ? 0 : 1));
  return out;
}

function disegnaAppunti() {
  const info = appunti.info;
  if (!info || !info.file) {
    $("appunti-info").textContent = "Nessun file caricato. Carica il file Excel o CSV delle giacenze del computer.";
  } else {
    const parti = [`File ${info.file}`, `caricato il ${info.caricato}`];
    if (info.esportato) parti.push(`esportato il ${info.esportato}`);
    parti.push(`righe in tabella: ${appunti.righe.length}`, `scartati perché non nel file: ${info.fuori}`);
    $("appunti-info").textContent = parti.join(" · ");
  }
  document.querySelectorAll("#tabella-appunti thead th[data-chiave]").forEach((th) => {
    th.classList.remove("ord-asc", "ord-desc");
    if (th.dataset.chiave === appunti.chiave) th.classList.add(appunti.crescente ? "ord-asc" : "ord-desc");
  });
  const corpo = document.querySelector("#tabella-appunti tbody");
  const righe = righeOrdinate();
  corpo.innerHTML = righe.map((x) => {
    const colore = x.differenza < 0 ? "var(--rosso)" : x.differenza > 0 ? "var(--verde)" : "var(--testo-3)";
    return `<tr data-id="${x.id}">
      <td class="codice"><span class="pill-codice">${escA(x.codice)}</span></td>
      <td class="descrizione-fissa">${escA(x.descrizione)}</td>
      <td class="num">${numero(x.giacenza)}</td>
      <td class="num"><input class="cella-numero" type="number" step="1" data-campo="contata" value="${x.contata}"></td>
      <td class="num forte" style="color:${colore}">${x.differenza > 0 ? "+" : ""}${numero(x.differenza)}</td>
      <td class="azioni"><button class="btn btn-grigio btn-piccolo" type="button" data-elimina="${x.id}" title="Togli questa riga dal foglio">✕</button></td>
    </tr>`;
  }).join("") || `<tr><td colspan="6" class="nota" style="padding:16px">Nessuna riga da correggere.</td></tr>`;
  // righe a 0 e totale delle rettifiche
  const zeri = appunti.righe.filter((r) => r.differenza === 0).length;
  $("appunti-escludi-zero").checked = appunti.escludiZero;
  $("appunti-zero-conta").textContent = !zeri ? "nessuna riga a 0" : appunti.escludiZero ? `${zeri} ${zeri === 1 ? "riga tolta" : "righe tolte"}` : `${zeri} ${zeri === 1 ? "riga" : "righe"} a 0`;
  const box = $("appunti-totali");
  box.hidden = !righe.length;
  if (righe.length) {
    const t = totaliRettifiche(righe);
    const segno = t.totale > 0 ? "positivo" : t.totale < 0 ? "negativo" : "pari";
    box.className = "appunti-totali " + segno;
    box.innerHTML = `
      <div><span>Rettifiche in più</span><b class="piu">+${numero(t.piu)} pz</b><small>${t.piu === 1 ? "1 pezzo" : numero(t.piu) + " pezzi"} in più</small></div>
      <div><span>Rettifiche in meno</span><b class="meno">${t.meno ? "−" + numero(-t.meno) : "0"} pz</b><small>${t.meno === -1 ? "1 pezzo" : numero(-t.meno) + " pezzi"} in meno</small></div>
      <div class="totale"><span>Totale rettifiche</span><b>${t.totale > 0 ? "+" : t.totale < 0 ? "−" : ""}${numero(Math.abs(t.totale))} pz</b>
        <small>${segno === "positivo" ? "▲ movimento totale POSITIVO" : segno === "negativo" ? "▼ movimento totale NEGATIVO" : "= nessuna differenza in totale"}</small></div>`;
  }
}
$("appunti-escludi-zero").addEventListener("change", (e) => {
  appunti.escludiZero = e.target.checked;
  try { localStorage.setItem("gb-escludi-zero", appunti.escludiZero ? "1" : "0"); } catch { /* niente */ }
  disegnaAppunti();
});

function ricalcolaRiga(r) {
  r.differenza = Number(r.contata) - Number(r.giacenza);
}

async function aggiornaAppunti() {
  const r = await prova(() => api("appunti_risultato", {
    testo: $("appunti-testo").value, chiave: appunti.chiave, crescente: appunti.crescente, segno: appunti.segno,
  }));
  if (!r) return;
  appunti.info = { file: r.file, esportato: r.esportato, caricato: r.caricato, fuori: r.fuori };
  appunti.righe = r.righe.map((x, i) => ({ ...x, id: i + 1 }));
  disegnaAppunti();
}

document.querySelectorAll("#tabella-appunti thead th[data-chiave]").forEach((th) => {
  th.addEventListener("click", () => {
    const chiave = th.dataset.chiave;
    if (appunti.chiave === chiave) appunti.crescente = !appunti.crescente;
    else { appunti.chiave = chiave; appunti.crescente = true; }
    disegnaAppunti();
  });
});
const corpoAppunti = document.querySelector("#tabella-appunti tbody");
corpoAppunti.addEventListener("change", (e) => {
  const tr = e.target.closest("tr");
  const r = appunti.righe.find((x) => String(x.id) === tr.dataset.id);
  if (!r) return;
  if (e.target.dataset.campo === "contata") {
    const v = parseInt(e.target.value, 10);
    r.contata = Number.isFinite(v) ? v : 0;
    ricalcolaRiga(r);
  } else if (e.target.dataset.campo === "descrizione") {
    r.descrizione = e.target.value;
  }
  disegnaAppunti();
});
corpoAppunti.addEventListener("click", (e) => {
  const b = e.target.closest("[data-elimina]");
  if (!b) return;
  appunti.righe = appunti.righe.filter((x) => String(x.id) !== b.dataset.elimina);
  disegnaAppunti();
});
$("appunti-segno").addEventListener("change", (e) => { appunti.segno = e.target.value; disegnaAppunti(); });
$("appunti-testo").addEventListener("input", () => { clearTimeout(appunti.timer); appunti.timer = setTimeout(aggiornaAppunti, 300); });
$("btn-appunti-file").onclick = () => $("appunti-file").click();
$("appunti-file").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  const contenuto = await prova(() => base64(f));
  if (contenuto == null) return;
  notifica(`Leggo ${f.name}… (un .xls può richiedere qualche secondo)`, "info");
  document.body.classList.add("occupato");
  let r;
  try { r = await prova(() => api("appunti_carica", { nome: f.name, contenuto })); }
  finally { document.body.classList.remove("occupato"); }
  if (!r) return;
  notifica(`File caricato: ${r.righe} codici${r.scartate ? ` · ${r.scartate} righe senza codice o giacenza` : ""}${r.formato && r.formato !== "Excel .xlsx" ? ` · letto come ${r.formato}` : ""}.`);
  aggiornaAppunti();
};
async function stampaCorrezione() {
  const righe = righeOrdinate().map(({ codice, descrizione, giacenza, contata }) => ({ codice, descrizione, giacenza, contata }));
  if (!righe.length) { notifica("La tabella è vuota: carica il file e incolla i conteggi.", "errore"); return; }
  const b = $("btn-appunti-stampa");
  b.disabled = true;
  try {
    const r = await prova(() => api("appunti_stampa", { righe, titolo: $("appunti-titolo").value }));
    if (!r) return;
    const pag = `${r.pagine} ${r.pagine === 1 ? "pagina" : "pagine"}`;
    if (r.inviato) notifica(`Correzione inviata alla stampante · ${pag}.`);
    else notifica(`Correzione pronta per la stampa · ${pag}.`);
  } finally { b.disabled = false; }
}
$("btn-appunti-stampa").onclick = stampaCorrezione;
$("btn-appunti-pdf").onclick = async () => {
  const righe = righeOrdinate().map(({ codice, descrizione, giacenza, contata }) => ({ codice, descrizione, giacenza, contata }));
  if (!righe.length) { notifica("La tabella è vuota: non c'è nulla da stampare.", "errore"); return; }
  const r = await prova(() => api("appunti_pdf", { righe, titolo: $("appunti-titolo").value }));
  if (!r) return;
  if (r.salvato) notifica("PDF salvato.");
};
$("appunti-titolo").value = "Inventario " + new Date().toLocaleDateString("it-IT");


/* ============================================================ FOGLIO D'ARCHIVIO: SALVA, STAMPA, CHIUDI */

/** Titolo o cartella cambiati e non ancora salvati nell'archivio. */
function daSalvare() {
  const f = stato.foglio;
  if (!f) return false;
  return $("titolo").value.trim() !== f.titolo || ($("cartella-stampa").value || "") !== (f.cartella || "");
}

function aggiornaBannerStato() {
  const badge = $("banner-stato");
  if (!badge) return;
  if (daSalvare()) {
    badge.textContent = "Titolo o cartella non salvati";
    badge.className = "badge errore";
  } else {
    badge.textContent = "Tutto salvato nell'archivio";
    badge.className = "badge ok";
  }
}
$("titolo").addEventListener("input", aggiornaBannerStato);
$("cartella-stampa").addEventListener("change", async (e) => {
  const sel = e.target;
  if (sel.value === NUOVA_CARTELLA) {
    sel.value = sel.dataset.prima || "";
    const n = await chiedi("Nuova cartella", "La creo nell'archivio e ci salvo questo foglio. Per esempio: Beta, Punte…", "", "CREA");
    if (n != null && n.trim()) {
      const r = await prova(() => api("nuova_cartella", { nome: n }));
      if (r) {
        await caricaArchivio();
        sel.value = r.nome;
        notifica(`Cartella «${r.nome}» creata: il foglio si salverà lì.`);
      }
    }
  }
  sel.dataset.prima = sel.value;
  aggiornaBannerStato();
});
$("cartella-stampa").addEventListener("focus", (e) => { e.target.dataset.prima = e.target.value; });
$("btn-banner-salva").onclick = () => $("btn-salva-archivio").click();
$("btn-banner-stampa").onclick = () => $("btn-stampa").click();

/** Finestra con più scelte: restituisce il valore del pulsante premuto (o null). */
function scegli(titolo, testo, opzioni) {
  return new Promise((risolvi) => {
    const fine = (v) => { chiudiFinestra(); risolvi(v); };
    apriFinestra([
      el("h2", {}, titolo),
      el("div", { class: "nota", style: "margin:8px 0 14px" }, testo),
      piede(...opzioni.map((o) => el("button", { class: "btn " + (o.classe || "btn-grigio"), type: "button",
        onclick: () => fine(o.valore) }, o.testo))),
    ]);
  });
}

/** Foglio d'archivio con modifiche non salvate: SALVA E CHIUDI / NON SALVARE / ANNULLA. */
async function sceltaSalvataggio(prossimo) {
  return scegli("Modifiche non salvate",
    `Il titolo o la cartella di «${stato.foglio.titolo}» sono cambiati e non sono ancora nell'archivio. ${prossimo}`,
    [
      { testo: "SALVA NELL'ARCHIVIO", classe: "btn-blu", valore: "salva" },
      { testo: "NON SALVARE", classe: "btn-rosso", valore: "non_salvare" },
      { testo: "ANNULLA", classe: "btn-grigio", valore: "annulla" },
    ]);
}

async function salvaFoglioAperto() {
  const r = await prova(() => api("salva_archivio", { titolo: $("titolo").value, cartella: $("cartella-stampa").value || null }));
  if (r) { notifica(`«${r.archiviato.titolo}» salvato nell'archivio.`); await aggiorna(); caricaArchivio(); }
  return !!r;
}

$("btn-chiudi-foglio").onclick = async () => {
  if (daSalvare()) {
    const s = await sceltaSalvataggio("Vuoi salvarle prima di chiudere?");
    if (s === "annulla" || s === null) return;
    if (s === "salva" && !(await salvaFoglioAperto())) return;
  }
  if (await prova(() => api("chiudi_foglio"))) { notifica("Foglio chiuso.", "info"); aggiorna(); caricaArchivio(); }
};

/** Chiusura della finestra con modifiche non salvate: la blocca e chiede. */
window.addEventListener("beforeunload", (e) => {
  if (daSalvare()) { e.preventDefault(); e.returnValue = ""; }
});

/** Dopo l'apertura di un foglio d'archivio: SALVA, STAMPA oppure LAVORO. */
async function chiediCosaFareConFoglio(f) {
  const scelta = await scegli(`Foglio aperto: ${f.titolo}`,
    "Hai aperto un foglio dall'archivio. Vuoi salvarlo, stamparlo o lavorarci ancora?",
    [
      { testo: "SALVA NELL'ARCHIVIO", classe: "btn-blu", valore: "salva" },
      { testo: "STAMPA", classe: "btn-verde", valore: "stampa" },
      { testo: "LAVORO", classe: "btn-grigio", valore: "lavoro" },
    ]);
  if (scelta === "salva") $("btn-salva-archivio").click();
  if (scelta === "stampa") $("btn-stampa").click();
}

/* ============================================================ MENU: due programmi */

function mostraProgramma(gruppo) {
  document.querySelectorAll("[data-gruppo]").forEach((b) => { b.hidden = b.dataset.gruppo !== gruppo; });
  const p = $("programmi");
  p.dataset.attivo = gruppo;
  p.querySelectorAll(".programma").forEach((b) => b.setAttribute("aria-checked", b.dataset.programma === gruppo ? "true" : "false"));
  const attivo = document.querySelector(".scheda.attiva");
  if (!attivo || attivo.dataset.gruppo !== gruppo) {
    const primo = document.querySelector(`[data-gruppo="${gruppo}"]`);
    if (primo) primo.click();
  }
}
document.querySelectorAll(".programma").forEach((b) => {
  b.onclick = () => mostraProgramma(b.dataset.programma);
  b.onkeydown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const altro = document.querySelector(`.programma:not([data-programma="${b.dataset.programma}"])`);
      altro.focus(); mostraProgramma(altro.dataset.programma);
    }
  };
});
mostraProgramma("generatore");


/* ============================================================ FINESTRA IMPORTAZIONE */

/** Le finestre del programma si parlano: se importi in una, l'altra si aggiorna. */
const canale = ("BroadcastChannel" in window) ? new BroadcastChannel("generatore-barcode") : { postMessage() {} };
if (canale.addEventListener) canale.addEventListener("message", () => { aggiorna(); });


/* ============================================================ FILTRI DAI RIQUADRI (da verificare, codici doppi) */
function cambiaFiltroKpi(f) {
  if (f === "tutti") {
    // ARTICOLI: tutte le righe e giù alla tabella, dove c'è SVUOTA TUTTO
    stato.filtroKpi = null;
    disegnaTabella();
    $("corpo").closest(".pannello").scrollIntoView({ behavior: "smooth", block: "start" });
    const b = $("btn-svuota");
    if (!b.disabled) { b.classList.remove("lampeggia"); void b.offsetWidth; b.classList.add("lampeggia"); }
    return;
  }
  stato.filtroKpi = stato.filtroKpi === f ? null : f;
  disegnaTabella();
  if (stato.filtroKpi) $("corpo").closest(".pannello").scrollIntoView({ behavior: "smooth", block: "start" });
}
document.querySelectorAll(".kpi-filtro").forEach((k) => {
  k.onclick = () => cambiaFiltroKpi(k.dataset.filtro);
  k.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); cambiaFiltroKpi(k.dataset.filtro); } };
});
$("btn-togli-filtro").onclick = () => { stato.filtroKpi = null; disegnaTabella(); };

$("btn-svuota").onclick = async () => {
  if (!stato.righe.length) return;
  const aperto = stato.foglio ? ` Il foglio «${stato.foglio.titolo}» nell'archivio resta com'è.` : "";
  const ok = await conferma("Svuotare tutto?", `Tolgo tutte le ${stato.righe.length} righe dal foglio di lavoro. Se sbagli, ANNULLA (Ctrl+Z) le riporta.${aperto}`, "SVUOTA TUTTO", true);
  if (!ok) return;
  const r = await prova(() => api("svuota"));
  if (!r) return;
  stato.filtroKpi = null;
  notifica(`Foglio di lavoro svuotato: tolte ${r.tolte} righe.`);
  await aggiorna();
};

/* ============================================================ TASTO DESTRO: TAGLIA, COPIA, INCOLLA */
async function testoAppunti() {
  try { const r = await api("leggi_appunti"); return r.testo || ""; }
  catch (e) {
    try { return await navigator.clipboard.readText(); }
    catch { throw new Error("Non riesco a leggere gli appunti: usa Ctrl+V"); }
  }
}
function chiudiMenuTesto() { const m = $("menu-testo"); if (m) m.remove(); }
function apriMenuTesto(x, y, voci) {
  chiudiMenuTesto();
  const m = el("div", { class: "menu-testo", id: "menu-testo", role: "menu" },
    voci.map((v) => v === "-" ? el("div", { class: "menu-testo-sep" }) :
      el("button", { type: "button", role: "menuitem", disabled: v.spento ? "" : null,
        onmousedown: (e) => e.preventDefault(),                // il campo resta selezionato
        onclick: () => { chiudiMenuTesto(); v.fai(); } },
        el("span", {}, v.testo), el("kbd", {}, v.tasti || ""))));
  document.body.append(m);
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const w = m.offsetWidth, h = m.offsetHeight, W = innerWidth / z, H = innerHeight / z;
  m.style.left = Math.min(x / z, W - w - 6) + "px";
  m.style.top = Math.min(y / z, H - h - 6) + "px";
  const b = m.querySelector("button:not([disabled])");
  if (b) b.focus();
}
document.addEventListener("contextmenu", (e) => {
  const campo = e.target.closest && e.target.closest("textarea, input:not([type]), input[type=text], input[type=search], input[type=number]");
  if (campo) {
    e.preventDefault();
    const sola = campo.readOnly || campo.disabled;
    const sel = campo.selectionStart !== campo.selectionEnd;
    apriMenuTesto(e.clientX, e.clientY, [
      { testo: "Taglia", tasti: "Ctrl+X", spento: sola || !sel, fai: () => { campo.focus(); document.execCommand("cut"); } },
      { testo: "Copia", tasti: "Ctrl+C", spento: !sel, fai: () => { campo.focus(); document.execCommand("copy"); } },
      { testo: "Incolla", tasti: "Ctrl+V", spento: sola, fai: async () => {
        const t = await prova(testoAppunti);
        if (t == null) return;
        if (!t) { notifica("Gli appunti sono vuoti.", "info"); return; }
        campo.focus();
        const a = campo.selectionStart ?? campo.value.length, z = campo.selectionEnd ?? a;
        try { campo.setRangeText(t, a, z, "end"); } catch { campo.value += t; }
        campo.dispatchEvent(new Event("input", { bubbles: true }));
      } },
      "-",
      { testo: "Seleziona tutto", tasti: "Ctrl+A", fai: () => { campo.focus(); campo.select(); } },
    ]);
    return;
  }
  // fuori dai campi, nell'Elenco: incolla e importa subito (come Ctrl+V)
  if (stato.sezione === "elenco" && !$("velo") && !(e.target.closest && e.target.closest("a, button"))) {
    e.preventDefault();
    apriMenuTesto(e.clientX, e.clientY, [
      { testo: "Incolla e importa", tasti: "Ctrl+V", fai: async () => {
        const t = await prova(testoAppunti);
        if (t == null) return;
        if (!t.trim()) { notifica("Gli appunti sono vuoti.", "info"); return; }
        importaTesto(t);
      } },
    ]);
    return;
  }
  e.preventDefault();
  chiudiMenuTesto();
});
document.addEventListener("mousedown", (e) => { if (!(e.target.closest && e.target.closest("#menu-testo"))) chiudiMenuTesto(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") chiudiMenuTesto(); });
window.addEventListener("blur", chiudiMenuTesto);
window.addEventListener("scroll", chiudiMenuTesto, true);

/* correzione giacenze: conteggi presi da un PDF (DDT, ordine, proposta) */
async function pdfNeiConteggi(file) {
  if (!file) return;
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") { notifica("Scegli un PDF (DDT, ordine o proposta).", "errore"); return; }
  notifica(`Leggo ${file.name}…`, "info");
  const contenuto = await prova(() => base64(file));
  if (contenuto == null) return;
  document.body.classList.add("occupato");
  let r;
  try { r = await prova(() => api("pdf_in_testo", { nome: file.name, contenuto })); }
  finally { document.body.classList.remove("occupato"); }
  if (!r) return;
  const area = $("appunti-testo");
  const prima = area.value.replace(/\s+$/, "");
  area.value = (prima ? prima + "\n" : "") + r.testo;
  area.dispatchEvent(new Event("input", { bubbles: true }));
  if (r.scansione) avvisoFoto(r);
  else notifica(`PDF «${file.name}»: ${r.righe} ${r.righe === 1 ? "riga aggiunta" : "righe aggiunte"} ai conteggi.`);
}
$("btn-appunti-pdf-in").onclick = () => $("appunti-pdf-in").click();
$("appunti-pdf-in").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; await pdfNeiConteggi(f); };
$("appunti-testo").addEventListener("dragover", (e) => { if (haFile(e)) { e.preventDefault(); e.currentTarget.classList.add("sopra"); } });
$("appunti-testo").addEventListener("dragleave", (e) => e.currentTarget.classList.remove("sopra"));
$("appunti-testo").addEventListener("drop", async (e) => {
  if (!haFile(e)) return;
  e.preventDefault();
  e.currentTarget.classList.remove("sopra");
  await pdfNeiConteggi(e.dataTransfer.files[0]);
});

/* ============================================================ PASSO 3: STAMPA DALL'ELENCO */
function aggiornaBarraStampa() {
  const n = stato.righe.length;
  const r = stato.riepilogo || {};
  const da = r.da_verificare || 0;
  $("btn-stampa-rapida").disabled = !n;
  document.body.classList.toggle("ha-righe", !!n);
  $("barra-stampa").classList.toggle("vuota", !n);
  $("barra-stampa-info").textContent = !n ? "Importa le righe per poter stampare"
    : `${numero(r.articoli || 0)} ${r.articoli === 1 ? "articolo" : "articoli"} · ${numero(r.pezzi || 0)} pezzi` + (da ? ` · ${da} da verificare` : "");
  $("barra-stampa-info").classList.toggle("avviso-giallo", !!da);
}
// come prima: STAMPA porta all'anteprima del foglio, da li' si stampa
$("btn-stampa-rapida").onclick = () => { if (pronto()) vaiA("stampa"); };
