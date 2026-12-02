/* TRAÇApp — fitxes compartides al Drive de l'escola, entrant amb el compte de l'escola
   Cada mestra prem «Entra amb Google» amb el seu compte @escorialvic.cat. L'app fa servir l'API del Drive
   directament des del navegador (Google Identity Services) i desa cada fitxa en un fitxer JSON d'una
   carpeta compartida de l'escola (AT.config.google.carpeta). El Drive guarda l'historial de versions.
   L'app continua desant-ho tot al navegador (funciona sense connexió) i, a més:
   - envia al Drive cada canvi, uns segons després de fer-lo;
   - porta del Drive els canvis de les altres mestres (en obrir, cada minut i en tornar a la pestanya).
   Si dues mestres canvien la mateixa fitxa, es queda la versió més nova.
   El permís de Google dura una hora: en caducar, l'app ho renova sola si pot i, si no, demana tornar a entrar.
   Seguretat (verificador de l'escola): el permís (token) i l'hora en què caduca només són a la memòria de la
   pàgina, mai al localStorage ni al sessionStorage, perquè en un ordinador compartit ningú no el pugui fer servir
   després. Al localStorage només hi ha el correu, el nom i que la mestra havia entrat; en tornar a obrir l'app
   es renova el permís sense preguntar, i si el navegador no ho deixa, surt el botó d'entrar. */
window.AT = window.AT || {};

(function () {
  const G = () => AT.config.google || {};
  const API = 'https://www.googleapis.com/drive/v3';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  const ABAST = 'https://www.googleapis.com/auth/drive';
  const CLAU_SESSIO = 'artdeltrac.google';

  let estat = 'off', missatge = '', temporitzador = null, enCurs = false, tornaAFer = false, ultimaVegada = 0;
  let clientToken = null, esperantToken = null;
  const escoltes = new Set();

  /* Al localStorage només s'hi desa qui ha entrat: correu, nom i «entrat» (mai el permís) */
  const desaSessio = s => {
    try {
      if (s) localStorage.setItem(CLAU_SESSIO, JSON.stringify({ correu: s.correu, nom: s.nom, entrat: true }));
      else localStorage.removeItem(CLAU_SESSIO);
    } catch (e) { /* res */ }
  };
  const llegeixSessio = () => {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(CLAU_SESSIO) || 'null'); } catch (e) { s = null; }
    /* les versions d'abans hi desaven el permís: s'esborra en arrencar */
    if (s && ('token' in s || 'expira' in s)) desaSessio(s.correu ? s : null);
    return s && s.correu ? { correu: s.correu, nom: s.nom, entrat: true } : null;
  };
  let sessio = llegeixSessio(); // { correu, nom, entrat }
  let permis = null;            // { token, expira }: NOMÉS a la memòria
  const tokenValid = () => !!(permis && permis.token && permis.expira > Date.now() + 60000);
  const posaPermis = r => { permis = { token: r.access_token, expira: Date.now() + (Number(r.expires_in) || 3600) * 1000 }; };

  const posaEstat = (e, m = '') => { estat = e; missatge = m; escoltes.forEach(f => f(estat, missatge)); };
  const configurat = () => !!(G().clientId && G().carpeta);

  /* ---------- Inici de sessió (Google Identity Services) ---------- */
  function carregaGis() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    return new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => ok(); s.onerror = () => ko(new Error('No s’ha pogut carregar l’inici de sessió de Google. Comprova la connexió.'));
      document.head.append(s);
    });
  }
  async function demanaToken(prompt) {
    await carregaGis();
    if (!clientToken) {
      clientToken = google.accounts.oauth2.initTokenClient({
        client_id: G().clientId, scope: ABAST,
        callback: r => { const p = esperantToken; esperantToken = null; if (!p) return; if (r.error) p.ko(new Error(r.error_description || r.error)); else p.ok(r); },
        error_callback: e => { const p = esperantToken; esperantToken = null; if (p) p.ko(new Error(e && e.type === 'popup_closed' ? 'S’ha tancat la finestra de Google sense entrar.' : 'No s’ha pogut entrar amb Google.')); }
      });
    }
    return new Promise((ok, ko) => {
      esperantToken = { ok, ko };
      /* sense «hd»: el compte de Google de l'escola pertany a l'organització vedruna.cat; el domini es comprova després */
      clientToken.requestAccessToken({ prompt, login_hint: sessio && sessio.correu || undefined });
    });
  }

  /* ---------- API del Drive ---------- */
  async function api(metode, url, cos, capcaleres) {
    if (!tokenValid()) throw Object.assign(new Error('Cal tornar a entrar amb Google.'), { calEntrar: true });
    const r = await fetch(url, { method: metode, body: cos, headers: Object.assign({ Authorization: 'Bearer ' + permis.token }, capcaleres || {}) });
    if (r.status === 401) { permis = null; throw Object.assign(new Error('Cal tornar a entrar amb Google.'), { calEntrar: true }); }
    if (r.status === 403 || r.status === 404) throw new Error('No es pot obrir la carpeta de TRAÇApp al Drive. Demana que te la comparteixin.');
    if (!r.ok) throw new Error('El Drive ha respost amb un error (' + r.status + ').');
    return r.headers.get('content-type') && r.headers.get('content-type').includes('json') ? r.json() : r.text();
  }
  const ALL = 'supportsAllDrives=true&includeItemsFromAllDrives=true';
  const multipart = (meta, contingut) => {
    const limit = 'tracapp' + Math.random().toString(36).slice(2);
    const cos = `--${limit}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${limit}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${contingut}\r\n--${limit}--`;
    return { cos, tipus: 'multipart/related; boundary=' + limit };
  };
  const propietats = f => ({ tracapp: 'fitxa', fitxa: f.id, modificat: String(f.modificat || 0), esborrada: f.esborrada ? '1' : '0' });

  /* Llista els fitxers de fitxes de la carpeta canviats després d'una data (del rellotge del Drive) */
  async function llistaCanvis(desdeIso) {
    let q = `'${G().carpeta}' in parents and trashed = false and appProperties has { key='tracapp' and value='fitxa' }`;
    if (desdeIso) q += ` and modifiedTime > '${desdeIso}'`;
    const out = []; let pagina = '';
    do {
      const d = await api('GET', `${API}/files?${ALL}&corpora=allDrives&pageSize=1000&fields=nextPageToken,files(id,name,modifiedTime,appProperties)&q=${encodeURIComponent(q)}${pagina ? '&pageToken=' + pagina : ''}`);
      out.push(...(d.files || []));
      pagina = d.nextPageToken || '';
    } while (pagina);
    return out;
  }

  async function envia() {
    const pend = AT.store.pendents();
    if (!pend.length) return 0;
    /* fitxers que ja hi ha al Drive per a aquestes fitxes (per no duplicar-los i per no trepitjar una versió més nova) */
    const remots = new Map();
    (await llistaCanvis(null)).forEach(r => { if (r.appProperties && r.appProperties.fitxa) remots.set(r.appProperties.fitxa, r); });
    const fets = [];
    for (const f of pend) {
      const r = remots.get(f.id);
      if (r && Number(r.appProperties.modificat) > (f.modificat || 0)) { fets.push(Object.assign({}, f, { _saltat: true })); continue; } // n'hi ha una de més nova: la portarem
      const meta = { name: f.id + '.json', mimeType: 'application/json', appProperties: propietats(f) };
      const m = multipart(r ? { appProperties: meta.appProperties } : Object.assign(meta, { parents: [G().carpeta] }), JSON.stringify(f));
      if (r) await api('PATCH', `${UPLOAD}/files/${r.id}?uploadType=multipart&supportsAllDrives=true&fields=id`, m.cos, { 'Content-Type': m.tipus });
      else await api('POST', `${UPLOAD}/files?uploadType=multipart&supportsAllDrives=true&fields=id`, m.cos, { 'Content-Type': m.tipus });
      fets.push(f);
    }
    AT.store.marcaEnviats(fets.filter(f => !f._saltat));
    return fets.length;
  }

  async function porta() {
    const desde = AT.store.ultimaRecepcio();
    const desdeIso = desde ? new Date(desde - 10000).toISOString() : null;
    const canvis = await llistaCanvis(desdeIso);
    let maxT = desde;
    const nous = [];
    for (const r of canvis) {
      maxT = Math.max(maxT, Date.parse(r.modifiedTime) || 0);
      const p = r.appProperties || {}, mod = Number(p.modificat) || 0;
      const l = AT.store.fitxa(p.fitxa);
      if (p.esborrada === '1') { nous.push({ id: p.fitxa, esborrada: true, modificat: mod }); continue; }
      if (l && (l.modificat || 0) >= mod) { AT.store.marcaEnviats([l]); continue; } // ja la tenim igual o més nova
      const contingut = await api('GET', `${API}/files/${r.id}?alt=media&supportsAllDrives=true`);
      const f = typeof contingut === 'string' ? JSON.parse(contingut) : contingut;
      if (f && f.id) nous.push(f);
    }
    const n = AT.store.aplicaRemot(nous, maxT);
    if (n) window.dispatchEvent(new CustomEvent('tracapp:remot', { detail: { n } }));
    return n;
  }

  AT.nuvol = {
    configurat,
    connectat: () => configurat() && !!sessio,
    usuari: () => sessio && { correu: sessio.correu, nom: sessio.nom },
    estat: () => ({ estat, missatge, ultimaVegada }),
    escolta(f) { escoltes.add(f); f(estat, missatge); return () => escoltes.delete(f); },

    /* Entra amb el compte de l'escola (s'ha de cridar des d'un clic) */
    async entra() {
      if (!configurat()) throw new Error('El Drive de l’escola encara no està configurat.');
      const r = await demanaToken(sessio ? '' : 'select_account');
      const abans = sessio, permisAbans = permis;
      posaPermis(r);
      sessio = Object.assign({}, sessio || {});
      try {
        const qui = await api('GET', `${API}/about?fields=user(displayName,emailAddress)`);
        const correu = (qui.user && qui.user.emailAddress) || '';
        if (G().domini && !correu.toLowerCase().endsWith('@' + G().domini)) {
          throw new Error(`Cal entrar amb un compte @${G().domini}.`);
        }
        await api('GET', `${API}/files/${G().carpeta}?supportsAllDrives=true&fields=id`);
        const nouUsuari = !abans || abans.correu !== correu;
        sessio.correu = correu; sessio.nom = (qui.user && qui.user.displayName) || correu;
        desaSessio(sessio);
        if (nouUsuari) AT.store.reiniciaSync();
      } catch (e) { sessio = abans; permis = permisAbans; desaSessio(abans); throw e; }
      await AT.nuvol.sincronitza();
    },
    surt() {
      if (permis && permis.token && window.google && google.accounts && google.accounts.oauth2) { try { google.accounts.oauth2.revoke(permis.token, () => {}); } catch (e) { /* res */ } }
      /* «Surt» ho esborra tot: el permís de la memòria, qui havia entrat i les dades d'una connexió antiga */
      permis = null; sessio = null; desaSessio(null);
      try { localStorage.removeItem('artdeltrac.drive'); sessionStorage.removeItem('tracapp-ara-no'); } catch (e) { /* res */ }
      clearTimeout(temporitzador); posaEstat('off');
    },

    /* Sincronitza ara: primer envia el que falta i després porta el que han fet les altres */
    async sincronitza() {
      if (!AT.nuvol.connectat()) return;
      if (!tokenValid()) {
        /* intenta renovar el permís sense preguntar res; si el navegador no ho deixa, cal un clic */
        try { await Promise.race([demanaToken(''), new Promise((_, ko) => setTimeout(() => ko(new Error('temps')), 8000))]).then(r => { posaPermis(r); }); }
        catch (e) { posaEstat('cal-entrar', 'El permís de Google ha caducat. Torna a entrar per desar al Drive.'); return; }
      }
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
        if (e.calEntrar) posaEstat('cal-entrar', 'El permís de Google ha caducat. Torna a entrar per desar al Drive.');
        else posaEstat('error', navigator.onLine === false ? 'Sense connexió: es desarà al Drive quan tornis a tenir internet.' : e.message);
      } finally {
        enCurs = false;
        if (tornaAFer && estat === 'ok') { tornaAFer = false; AT.nuvol.programa(); }
      }
    },
    /* Després d'un canvi: s'espera uns segons per agrupar els canvis seguits (mentre s'escriu) */
    programa() {
      if (!AT.nuvol.connectat()) return;
      clearTimeout(temporitzador);
      temporitzador = setTimeout(() => AT.nuvol.sincronitza(), 3000);
    }
  };

  /* Sincronització automàtica */
  /* En obrir l'app no hi ha mai permís a la memòria: app.js crida sincronitza(), que el renova sense preguntar
     i, si no pot, passa a «cal-entrar» (i surt el botó d'entrar) */
  if (AT.nuvol.connectat()) posaEstat('desant');
  setInterval(() => { if (AT.nuvol.connectat() && document.visibilityState === 'visible' && estat !== 'cal-entrar') AT.nuvol.sincronitza(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (AT.nuvol.connectat() && document.visibilityState === 'visible') AT.nuvol.sincronitza(); });
  window.addEventListener('online', () => { if (AT.nuvol.connectat()) AT.nuvol.sincronitza(); });
})();
