/* TRAÇApp — fitxes compartides al Drive de l'escola
   L'escola publica un script de Google (Apps Script) amb un compte de l'escola. El script desa totes les
   fitxes en un fitxer de la carpeta «TRAÇApp» del seu Drive i en fa una còpia de seguretat cada dia.
   L'app continua desant-ho tot al navegador (funciona sense connexió) i, a més:
   - envia al Drive cada canvi, uns segons després de fer-lo;
   - porta del Drive els canvis de les altres mestres (en obrir l'app, cada minut i en tornar a la pestanya).
   Si dues mestres canvien la mateixa fitxa, es queda la versió més nova. */
window.AT = window.AT || {};

(function () {
  const CLAU_CONFIG = 'artdeltrac.drive';
  let estat = 'off', missatge = '', temporitzador = null, enCurs = false, tornaAFer = false, ultimaVegada = 0;
  const escoltes = new Set();

  const llegeixConfig = () => { try { return JSON.parse(localStorage.getItem(CLAU_CONFIG) || 'null'); } catch (e) { return null; } };
  const desaConfig = c => { try { if (c) localStorage.setItem(CLAU_CONFIG, JSON.stringify(c)); else localStorage.removeItem(CLAU_CONFIG); } catch (e) { /* res */ } };
  let config = llegeixConfig();

  const posaEstat = (e, m = '') => { estat = e; missatge = m; escoltes.forEach(f => f(estat, missatge)); };

  /* Crides al script. El POST va com a text pla perquè el navegador no demani permisos previs (CORS). */
  async function crida(metode, params, cos) {
    if (!config) throw new Error('El Drive no està connectat.');
    const url = new URL(config.url);
    url.searchParams.set('clau', config.clau);
    Object.entries(params || {}).forEach(([k, v]) => url.searchParams.set(k, v));
    const r = await fetch(url.toString(), metode === 'POST'
      ? { method: 'POST', body: JSON.stringify(Object.assign({ clau: config.clau }, cos)), redirect: 'follow' }
      : { method: 'GET', redirect: 'follow' });
    if (!r.ok) throw new Error('El Drive ha respost amb un error (' + r.status + ').');
    let d;
    try { d = await r.json(); } catch (e) { throw new Error('El Drive no ha respost bé. Comprova que l’adreça és la de l’aplicació web.'); }
    if (!d.ok) throw new Error(d.error === 'Clau incorrecta' ? 'La clau no coincideix amb la del script.' : (d.error || 'Error del Drive.'));
    return d;
  }

  /* Envia en tandes petites (les fitxes amb dibuixos pujats poden ser grans) */
  async function envia() {
    const pend = AT.store.pendents();
    let tanda = [], mida = 0;
    const buida = async () => {
      if (!tanda.length) return;
      await crida('POST', null, { canvis: tanda });
      AT.store.marcaEnviats(tanda);
      tanda = []; mida = 0;
    };
    for (const f of pend) {
      const m = JSON.stringify(f).length;
      if (mida + m > 3e6) await buida();
      tanda.push(f); mida += m;
    }
    await buida();
    return pend.length;
  }

  async function porta() {
    const desde = Math.max(0, AT.store.ultimaRecepcio() - 5000);
    const d = await crida('GET', { desde });
    const n = AT.store.aplicaRemot(d.fitxes || [], d.ara);
    if (n) window.dispatchEvent(new CustomEvent('tracapp:remot', { detail: { n } }));
    return n;
  }

  AT.nuvol = {
    connectat: () => !!config,
    adreca: () => config && config.url,
    estat: () => ({ estat, missatge, ultimaVegada }),
    escolta(f) { escoltes.add(f); f(estat, missatge); return () => escoltes.delete(f); },

    /* Sincronitza ara: primer envia el que falta i després porta el que han fet les altres */
    async sincronitza() {
      if (!config) return;
      if (enCurs) { tornaAFer = true; return; }
      enCurs = true;
      posaEstat('desant');
      try {
        await envia();
        await porta();
        if (AT.store.pendents().length) tornaAFer = true;
        ultimaVegada = Date.now();
        posaEstat('ok');
      } catch (e) {
        posaEstat('error', navigator.onLine === false ? 'Sense connexió: es desarà al Drive quan tornis a tenir internet.' : e.message);
      } finally {
        enCurs = false;
        if (tornaAFer) { tornaAFer = false; AT.nuvol.programa(); }
      }
    },
    /* Després d'un canvi: s'espera uns segons per agrupar els canvis seguits (mentre s'escriu) */
    programa() {
      if (!config) return;
      clearTimeout(temporitzador);
      temporitzador = setTimeout(() => AT.nuvol.sincronitza(), 3000);
    },

    /* Connecta amb l'adreça i la clau del script; comprova que responen abans de desar-les */
    async connecta(url, clau) {
      url = String(url || '').trim(); clau = String(clau || '').trim();
      if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(url)) throw new Error('L’adreça ha de ser la de l’aplicació web del script (comença per https://script.google.com/).');
      if (!clau) throw new Error('Falta la clau.');
      const abans = config;
      config = { url, clau };
      try { await crida('GET', { desde: Date.now() }); }
      catch (e) { config = abans; throw e; }
      desaConfig(config);
      AT.store.reiniciaSync();
      await AT.nuvol.sincronitza();
    },
    desconnecta() { config = null; desaConfig(null); clearTimeout(temporitzador); posaEstat('off'); },

    /* Enllaç per connectar un altre ordinador d'un sol clic */
    enllac() {
      if (!config) return '';
      const codi = btoa(unescape(encodeURIComponent(JSON.stringify({ u: config.url, c: config.clau })))).replace(/=+$/, '');
      return location.origin + location.pathname + '#connecta=' + codi;
    },
    llegeixEnllac(codi) {
      const d = JSON.parse(decodeURIComponent(escape(atob(codi))));
      return { url: d.u, clau: d.c };
    },

    /* Clau nova i codi del script amb la clau a dins */
    novaClau() {
      const a = new Uint8Array(18); crypto.getRandomValues(a);
      return Array.from(a, b => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
    },
    codiScript: clau => CODI_SCRIPT.replace('__CLAU__', clau)
  };

  /* Sincronització automàtica */
  if (config) posaEstat('ok');
  setInterval(() => { if (config && document.visibilityState === 'visible') AT.nuvol.sincronitza(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (config && document.visibilityState === 'visible') AT.nuvol.sincronitza(); });
  window.addEventListener('online', () => { if (config) AT.nuvol.sincronitza(); });

  /* Codi del script de Google. L'escola el publica com a «Aplicació web» des d'un compte de l'escola. */
  const CODI_SCRIPT = `/* TRAÇApp · fitxes compartides al Drive de l'escola
   Desa les fitxes de l'app en un fitxer de la carpeta «TRAÇApp» del Drive d'aquest compte
   i en fa una còpia de seguretat cada dia a la mateixa carpeta.
   No canvieu la clau: és la que fa servir l'app per connectar-s'hi. */
const CLAU = '__CLAU__';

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
`;
})();
