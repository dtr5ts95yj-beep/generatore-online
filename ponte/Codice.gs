/**
 * PONTE per "Generatore Barcode" online — da incollare in script.google.com (un progetto nuovo).
 * Gira con il TUO account Google e tiene l'archivio dei fogli in un file del tuo Drive:
 * "Generatore_Barcode_archivio.json" (lo crea da solo la prima volta).
 *
 * Chi ha il link con la chiave (lo dà la pagina del Generatore Barcode) può soltanto
 * leggere e salvare quel file. Nient'altro del tuo Drive.
 *
 * Non scrivere niente qui dentro: incolla, salva e distribuisci come "App web"
 * (Esegui come: Io · Chi ha accesso: Chiunque).
 * Per cambiare la chiave (link nuovo): esegui una volta la funzione azzeraChiave, poi ricollega dalla pagina.
 */

const NOME_FILE = 'Generatore_Barcode_archivio.json';

function doGet() {
  return risposta_({ ok: true, ponte: 'generatore-barcode', versione: 1 });
}

function doPost(e) {
  try {
    const r = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (r.azione === 'imposta') return risposta_(imposta_(r.chiave));
    if (!chiaveGiusta_(r.k)) return risposta_({ errore: 'Link non valido o cambiato: ricollega Google Drive o chiedi il link nuovo.', chiave: true });
    switch (r.azione) {
      case 'prova': return risposta_({ ok: true });
      case 'versione': return risposta_({ versione: versione_() });
      case 'leggi': return risposta_(leggi_());
      case 'salva': return risposta_(salva_(r.dati, r.base));
      default: return risposta_({ errore: 'Azione sconosciuta.' });
    }
  } catch (err) {
    return risposta_({ errore: String(err && err.message || err) });
  }
}

// La chiave si imposta una volta sola dalla pagina, subito dopo il deployment.
function imposta_(chiave) {
  if (!/^[A-Za-z0-9]{24,80}$/.test(chiave || '')) return { errore: 'Chiave non valida.' };
  const p = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (p.getProperty('CHIAVE')) return { errore: 'Questo ponte è già collegato. Per un link nuovo esegui azzeraChiave nello script, poi ricollega.' };
    p.setProperty('CHIAVE', chiave);
    file_();
    return { ok: true };
  } finally { lock.releaseLock(); }
}

function azzeraChiave() { PropertiesService.getScriptProperties().deleteProperty('CHIAVE'); Logger.log('Chiave tolta: ricollega dalla pagina.'); }

function chiaveGiusta_(k) {
  const giusta = PropertiesService.getScriptProperties().getProperty('CHIAVE');
  return !!(k && giusta && k === giusta);
}
function risposta_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function file_() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('FILE');
  if (id) {
    try { const f = DriveApp.getFileById(id); if (!f.isTrashed()) return f; } catch (e) { /* rifatto sotto */ }
  }
  const f = DriveApp.createFile(NOME_FILE, '', 'application/json');
  p.setProperty('FILE', f.getId());
  return f;
}
function versione_() { return file_().getLastUpdated().toISOString(); }
function leggi_() { const f = file_(); return { versione: f.getLastUpdated().toISOString(), dati: f.getBlob().getDataAsString('UTF-8') }; }

function salva_(dati, base) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = file_();
    if (base && f.getLastUpdated().toISOString() !== base) return { conflitto: true, versione: f.getLastUpdated().toISOString() };
    JSON.parse(dati);   // mai salvare roba rotta
    f.setContent(dati);
    Utilities.sleep(300);
    return { ok: true, versione: DriveApp.getFileById(f.getId()).getLastUpdated().toISOString() };
  } finally { lock.releaseLock(); }
}

// serve solo perché Google chieda il permesso di Drive quando autorizzi lo script
function autorizza() { DriveApp.getRootFolder(); Logger.log(Session.getEffectiveUser().getEmail()); }
