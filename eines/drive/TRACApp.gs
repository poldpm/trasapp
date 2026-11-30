/* TRAÇApp · fitxes compartides al Drive de l'escola
   Desa les fitxes de l'app en un fitxer de la carpeta «TRAÇApp» del Drive d'aquest compte
   i en fa una còpia de seguretat cada dia a la mateixa carpeta.
   No canvieu la clau: és la que fa servir l'app per connectar-s'hi. */
const CLAU = 'POSEU-AQUI-LA-CLAU';

function doGet(e) {
  return respon(function () {
    comprova(e.parameter.clau);
    const desde = Number(e.parameter.desde) || 0;
    const d = llegeix();
    const fitxes = Object.keys(d.fitxes).map(function (k) { return d.fitxes[k]; })
      .filter(function (f) { return (f.rebut || 0) > desde; });
    return { ok: true, ara: Date.now(), fitxes: fitxes };
  });
}

function doPost(e) {
  return respon(function () {
    const cos = JSON.parse(e.postData.contents);
    comprova(cos.clau);
    const pany = LockService.getScriptLock();
    pany.waitLock(30000);
    try {
      const d = llegeix();
      const ara = Date.now();
      let n = 0;
      (cos.canvis || []).forEach(function (f) {
        if (!f || !f.id) return;
        const ara0 = d.fitxes[f.id];
        if (!ara0 || (f.modificat || 0) >= (ara0.modificat || 0)) { f.rebut = ara; d.fitxes[f.id] = f; n++; }
      });
      if (n) desa(d);
      return { ok: true, ara: ara, desades: n };
    } finally {
      pany.releaseLock();
    }
  });
}

function comprova(clau) {
  if (clau !== CLAU) throw new Error('Clau incorrecta');
}

function carpeta() {
  const totes = DriveApp.getFoldersByName('TRAÇApp');
  return totes.hasNext() ? totes.next() : DriveApp.createFolder('TRAÇApp');
}

function fitxer() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('fitxer');
  if (id) {
    try { return DriveApp.getFileById(id); } catch (err) { /* s'ha esborrat: se'n fa un de nou */ }
  }
  const f = carpeta().createFile('TRAÇApp - fitxes.json', JSON.stringify({ fitxes: {} }), 'application/json');
  props.setProperty('fitxer', f.getId());
  return f;
}

function llegeix() {
  const d = JSON.parse(fitxer().getBlob().getDataAsString('UTF-8') || '{}');
  d.fitxes = d.fitxes || {};
  return d;
}

function desa(d) {
  const f = fitxer();
  const props = PropertiesService.getScriptProperties();
  const avui = Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd');
  if (props.getProperty('copia') !== avui) {
    const pares = f.getParents();
    f.makeCopy('TRAÇApp - còpia ' + avui + '.json', pares.hasNext() ? pares.next() : carpeta());
    props.setProperty('copia', avui);
  }
  f.setContent(JSON.stringify(d));
}

function respon(fn) {
  let r;
  try { r = fn(); } catch (err) { r = { ok: false, error: String((err && err.message) || err) }; }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

/* Executeu aquesta funció una vegada des de l'editor per donar permís al Drive i crear la carpeta */
function prepara() {
  Logger.log('Fitxer de les fitxes: ' + fitxer().getUrl());
}
