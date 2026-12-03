/* TRAÇApp — fitxes compartides a la base de l'escola, entrant amb el compte de l'escola
   L'app fa servir la peça comuna de l'escola, escola.js (https://escorialvic.org/escola/), com totes les
   apps de l'escola: entrar amb Google només serveix per saber qui és la mestra (nom i correu). L'app NO té
   cap permís sobre el Drive ni sobre res més del compte de ningú.
   Les fitxes es desen al calaix de TRAÇApp dins de la base de l'escola: apps/trasapp/fitxes/{id}, un document
   per fitxa. Les regles del calaix són a firestore-trasapp.rules: només hi entren els mestres de la llista de
   l'escola, cada canvi va signat i amb l'hora del servidor, i res no s'esborra (una fitxa esborrada es marca).
   L'app continua desant-ho tot al navegador (funciona sense connexió) i, a més:
   - envia a la base cada canvi, uns segons després de fer-lo;
   - porta els canvis de les altres mestres (en entrar, cada minut i en tornar a la pestanya).
   Si dues mestres canvien la mateixa fitxa, es queda la versió més nova.
   Normes de l'escola: la sessió és només a la memòria (escola.js, S14): cada vegada que s'obre l'app s'ha de
   tornar a entrar. Abans de cada lectura i escriptura, el fre de peticions de l'escola (limitador.js, S20), i
   com a molt 25 fitxes per consulta. Al localStorage només hi ha el correu i el nom de qui havia entrat. */
window.AT = window.AT || {};

(function () {
  const CLAU_SESSIO = 'artdeltrac.google';
  const PER_CONSULTA = 25;     // fitxes per consulta (l'escola en permet 50 com a molt)
  const PER_LOT = 10;          // fitxes per escriptura (l'escola en permet 20 per minut)
  const MAX_BYTES = 900000;    // un document de la base no pot passar d'1 MB

  let estat = 'off', missatge = '', temporitzador = null, enCurs = false, tornaAFer = false, ultimaVegada = 0;
  let ultimaPortada = 0, totCal = false; // portar costa lectures: com a molt un cop cada 45 segons, si no es demana
  const escoltes = new Set();

  /* ---------- Qui ha entrat: només el correu i el nom, mai cap permís ---------- */
  const desaSessio = s => {
    try {
      if (s) localStorage.setItem(CLAU_SESSIO, JSON.stringify({ correu: s.correu, nom: s.nom, entrat: true }));
      else localStorage.removeItem(CLAU_SESSIO);
    } catch (e) { /* res */ }
  };
  const llegeixSessio = () => {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(CLAU_SESSIO) || 'null'); } catch (e) { s = null; }
    /* les versions d'abans hi desaven el permís del Drive: s'esborra en arrencar */
    if (s && ('token' in s || 'expira' in s)) desaSessio(s.correu ? s : null);
    try { localStorage.removeItem('artdeltrac.drive'); } catch (e) { /* res */ }
    return s && s.correu ? { correu: s.correu, nom: s.nom, entrat: true } : null;
  };
  let sessio = llegeixSessio(); // { correu, nom, entrat }: qui havia entrat en aquest navegador

  const posaEstat = (e, m = '') => { estat = e; missatge = m; escoltes.forEach(f => f(estat, missatge)); };

  /* ---------- La peça de l'escola i les funcions de la base ---------- */
  /* Es carrega en obrir l'app: la finestra de Google s'ha de poder obrir a l'instant de clicar «Entra» */
  let peces = null;
  function carrega() {
    if (!peces) {
      peces = Promise.all([
        import('https://escorialvic.org/escola/escola.js'),
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js')
      ]).then(([e, fs]) => ({ Escola: e.Escola, fs }))
        .catch(err => { peces = null; throw Object.assign(new Error('No s’ha pogut connectar amb l’escola. Comprova la connexió i torna-ho a provar.'), { causa: err }); });
    }
    return peces;
  }
  const dins = async () => { const { Escola } = await carrega(); return !!Escola.jo(); };
  const calaix = (Escola, fs) => fs.collection(Escola.firestore(), 'apps', 'trasapp', 'fitxes');

  /* Missatges entenedors (escola.js i limitador.js ja els donen en català) */
  function explica(e) {
    if (!e) return 'No s’ha pogut desar a l’escola.';
    if (e.codi === 'escola' || e.codi === 'limitador') return e.message;
    if (e.code === 'permission-denied') return 'L’escola no ha deixat desar la fitxa. Torna a entrar i, si continua, avisa l’equip de gestió d’IA.';
    if (e.code === 'unavailable' || navigator.onLine === false) return 'Sense connexió: es desarà a l’escola quan tornis a tenir internet.';
    return e.message || 'No s’ha pogut desar a l’escola.';
  }

  /* ---------- Portar el que han fet les altres mestres ---------- */
  /* Per ordre d'arribada a la base (l'hora del servidor), a partir de l'última fitxa que ja tenim.
     Una consulta cada vegada (25 fitxes com a molt): si n'hi ha més, sincronitza() torna a cridar. */
  let canvisRebuts = 0;
  async function porta() {
    const { Escola, fs } = await carrega();
    const col = calaix(Escola, fs);
    const c = AT.store.ultimaRecepcio();
    const q = c && c.s !== undefined
      ? fs.query(col, fs.orderBy('passat'), fs.orderBy(fs.documentId()), fs.startAfter(new fs.Timestamp(c.s, c.n), c.id), fs.limit(25))
      : fs.query(col, fs.orderBy('passat'), fs.orderBy(fs.documentId()), fs.limit(25));
    limitador.lectura(PER_CONSULTA);
    const s = await fs.getDocs(q);
    const nous = [];
    let cursor = null;
    s.forEach(d => {
      const r = d.data();
      if (r.passat) cursor = { s: r.passat.seconds, n: r.passat.nanoseconds, id: d.id };
      if (r.esborrada) { nous.push({ id: d.id, esborrada: true, modificat: r.modificat }); return; }
      try { const f = JSON.parse(r.dades); if (f && f.id === d.id) nous.push(f); } catch (e) { /* una fitxa malmesa no atura les altres */ }
    });
    if (cursor) canvisRebuts += AT.store.aplicaRemot(nous, cursor);
    const ple = s.size >= PER_CONSULTA;
    if (!ple && canvisRebuts) { window.dispatchEvent(new CustomEvent('tracapp:remot', { detail: { n: canvisRebuts } })); canvisRebuts = 0; }
    return ple;
  }

  /* ---------- Enviar el que falta ---------- */
  /* Un lot cada vegada; si en queden, es torna a cridar. Les fitxes massa grans no s'envien i s'avisa. */
  let massaGrans = [];
  async function envia() {
    const { Escola, fs } = await carrega();
    const col = calaix(Escola, fs);
    const pend = AT.store.pendents();
    massaGrans = [];
    const lot = [];
    for (const f of pend) {
      const dades = f.esborrada ? '' : JSON.stringify(f);
      if (new Blob([dades]).size > MAX_BYTES) { massaGrans.push(f.titol || 'Sense títol'); continue; }
      lot.push({ f, dades });
      if (lot.length >= PER_LOT) break;
    }
    if (!lot.length) return 0;
    const b = fs.writeBatch(Escola.firestore());
    lot.forEach(({ f, dades }) => b.set(fs.doc(col, f.id), {
      dades, modificat: f.modificat || 1, esborrada: !!f.esborrada, qui: Escola.jo().correu, passat: fs.serverTimestamp()
    }));
    limitador.escriptura(lot.length);
    await b.commit();
    AT.store.marcaEnviats(lot.map(x => x.f));
    return lot.length;
  }
  const queden = () => AT.store.pendents().length - massaGrans.length;

  AT.nuvol = {
    configurat: () => true,
    connectat: () => !!sessio,
    usuari: () => sessio && { correu: sessio.correu, nom: sessio.nom },
    estat: () => ({ estat, missatge, ultimaVegada, massaGrans: massaGrans.slice() }),
    escolta(f) { escoltes.add(f); f(estat, missatge); return () => escoltes.delete(f); },
    prepara: () => carrega().catch(() => {}),

    /* Entra amb el compte de l'escola (s'ha de cridar des d'un clic: obre la finestra de Google) */
    async entra() {
      const { Escola } = await carrega();
      const jo = await Escola.entra();   // només mestres de la llista de l'escola; si no, un missatge en català
      sessio = { correu: jo.correu, nom: jo.nom || jo.correu, entrat: true };
      desaSessio(sessio);
      try { sessionStorage.removeItem('tracapp-ara-no'); } catch (e) { /* res */ }
      await AT.nuvol.sincronitza();
    },
    /* «Surt» ho esborra tot: la sessió de la memòria i qui havia entrat */
    async surt() {
      clearTimeout(temporitzador);
      sessio = null; desaSessio(null);
      try { localStorage.removeItem('artdeltrac.drive'); sessionStorage.removeItem('tracapp-ara-no'); } catch (e) { /* res */ }
      posaEstat('off');
      try { const { Escola } = await carrega(); await Escola.surt(); } catch (e) { /* res */ }
    },

    /* Sincronitza ara: primer porta el que han fet les altres i després envia el que falta */
    async sincronitza(tot = true) {
      if (!sessio) return;
      if (tot) totCal = true;
      let hiEs = false;
      try { hiEs = await dins(); } catch (e) { posaEstat('error', explica(e)); return; }
      if (!hiEs) { posaEstat('cal-entrar', 'Entra amb el compte de l’escola perquè les fitxes es desin a l’escola.'); return; }
      if (enCurs) { tornaAFer = true; return; }
      enCurs = true;
      posaEstat('desant');
      let espera = 0;
      try {
        if (totCal || Date.now() - ultimaPortada > 45000) { totCal = false; if (await porta()) { totCal = true; tornaAFer = true; } ultimaPortada = Date.now(); }
        await envia();
        if (queden() > 0) tornaAFer = true;
        ultimaVegada = Date.now();
        if (massaGrans.length) posaEstat('error', 'Aquestes fitxes tenen imatges massa grans per desar-les a l’escola: ' + massaGrans.join(', ') + '. Fes-les més petites o treu alguna imatge.');
        else posaEstat(tornaAFer ? 'desant' : 'ok', !tornaAFer ? '' : queden() > 0 ? 'Queden ' + queden() + ' fitxes per desar.' : 'Portant les fitxes de les altres mestres…');
      } catch (e) {
        if (e && e.codi === 'limitador') {
          /* el fre de l'escola: es continua sol quan toca */
          const s = Number((/(\d+) segons/.exec(e.message) || [])[1]) || 30;
          espera = (s + 1) * 1000; tornaAFer = true;
          posaEstat('desant', queden() > 0 ? 'Queden ' + queden() + ' fitxes per desar. Es continua soles d’aquí a ' + s + ' segons.' : 'Es continua d’aquí a ' + s + ' segons.');
        } else if (e && e.codi === 'escola' && /entrar/i.test(e.message)) {
          posaEstat('cal-entrar', e.message);
        } else {
          posaEstat('error', explica(e));
        }
      } finally {
        enCurs = false;
        if (tornaAFer && estat !== 'error' && estat !== 'cal-entrar') { tornaAFer = false; AT.nuvol.programa(espera || 1500); }
        else tornaAFer = false;
      }
    },
    /* Després d'un canvi: s'espera uns segons per agrupar els canvis seguits (mentre s'escriu) */
    programa(ms) {
      if (!sessio) return;
      clearTimeout(temporitzador);
      temporitzador = setTimeout(() => AT.nuvol.sincronitza(false), ms || 3000);
    }
  };

  /* En obrir l'app no hi ha mai ningú dins (la sessió és a la memòria): si la mestra havia entrat,
     app.js li ensenya la finestra per tornar a entrar */
  if (AT.trasllat) return;   // l'adreça amb «www»: js/adreca.js porta a la bona i aquí no s'arrenca res
  if (sessio) posaEstat('cal-entrar', 'Entra amb el compte de l’escola perquè les fitxes es desin a l’escola.');
  carrega().catch(() => { /* l'error sortirà en clicar «Entra» */ });
  setInterval(() => { if (sessio && document.visibilityState === 'visible' && estat !== 'cal-entrar' && estat !== 'off') AT.nuvol.sincronitza(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (sessio && document.visibilityState === 'visible' && estat !== 'cal-entrar') AT.nuvol.sincronitza(); });
  window.addEventListener('online', () => { if (sessio && estat !== 'cal-entrar') AT.nuvol.sincronitza(); });
})();
