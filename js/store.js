/* TRAÇApp — desament local (al navegador d'aquest ordinador)
   Les fitxes es guarden a localStorage. Si el navegador no ho permet
   (finestra privada, dades bloquejades) l'app continua funcionant en memòria.
   Quan la mestra ha entrat amb el compte de l'escola (js/nuvol.js), cada canvi també s'envia a la base de l'escola:
   - «tombes»: fitxes esborrades (id → data), perquè l'esborrat arribi als altres ordinadors;
   - «sync.enviats»: la data de cada fitxa que la base ja té, per saber què falta enviar. */
window.AT = window.AT || {};

(function () {
  const CLAU = 'artdeltrac.v1';
  let dades = { fitxes: [], config: { logo: null, titolDefecte: 'Art del traç' }, tombes: {}, sync: { enviats: {}, ultim: 0, desti: 'base' } };
  let persistent = true;

  function llegeix() {
    try {
      const t = localStorage.getItem(CLAU);
      if (t) {
        const d = JSON.parse(t);
        dades = { fitxes: Array.isArray(d.fitxes) ? d.fitxes : [], config: Object.assign(dades.config, d.config || {}),
          tombes: d.tombes || {}, sync: Object.assign({ enviats: {}, ultim: 0 }, d.sync || {}) };
        /* Abans les fitxes es desaven al Drive; ara, a la base de l'escola: tot el que hi ha en aquest
           navegador s'hi ha d'enviar (el que la base ja té igual no es torna a enviar) */
        if (dades.sync.desti !== 'base') dades.sync = { enviats: {}, ultim: 0, desti: 'base' };
      }
    } catch (e) { persistent = false; }
  }

  function escriu() {
    try {
      localStorage.setItem(CLAU, JSON.stringify(dades));
      if (AT.nuvol) AT.nuvol.programa();
      return true;
    } catch (e) {
      if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
        AT.avis('La memòria del navegador és plena. Treu alguna imatge o esborra fitxes antigues.', 'error');
      } else {
        persistent = false;
      }
      return false;
    }
  }

  /* Els dossiers de l'escola (setembre a novembre) que ningú no ha tocat: tots els navegadors els tenen
     iguals, o sigui que no cal enviar-los a la base */
  const intacta = f => /^e-/.test(f.id) && !(f.modificat > f.creat);

  /* Desa sense avisar la base (per als canvis que ja venen de la base) */
  function escriuSenseEnviar() {
    try { localStorage.setItem(CLAU, JSON.stringify(dades)); } catch (e) { /* ja s'avisa a escriu() */ }
  }

  llegeix();
  /* Fitxes de la primera versió (amb text lliure): passen a fer servir una lletra de l'escola */
  dades.fitxes.forEach(f => {
    (f.blocs || []).forEach(b => {
      if (b.tipus !== 'caligrafia') return;
      let c = b.lletra || (b.text || 'a').trim().charAt(0).toLowerCase();
      if (!'abcçdefghijklmnopqrstuvwxyz'.includes(c) || !c) c = 'a';
      b.tipus = 'fila'; b.lletra = c;
      b.columnes = b.ajuda === 'model' ? ['model', 'punts'] : b.ajuda === 'escola' ? ['model', 'gris', 'punts'] : ['model', b.estil === 'gris' ? 'gris' : 'puntets'];
      if (b.fletxes) b.columnes[0] = 'fletxes';
    });
    if (!f.mes) {
      const ids = ['gener', 'febrer', 'marc', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
      const m = ids[new Date(f.creat || Date.now()).getMonth()];
      f.mes = (m === 'juliol' || m === 'agost') ? 'setembre' : m;
    }
    if (!f.ordre) f.ordre = f.creat || 1;
    if (f.area === 'caligrafia' && !f.lletres) {
      f.lletres = [...new Set(f.blocs.filter(b => b.tipus === 'fila').map(b => b.lletra))].slice(0, 6);
      if (!f.lletres.length) f.lletres = ['a'];
      f.mostra = { visible: false, estil: 'fletxes', mida: 'gran' };
    }
  });

  AT.mesActual = () => {
    const ids = ['gener', 'febrer', 'marc', 'abril', 'maig', 'juny', 'setembre', 'setembre', 'setembre', 'octubre', 'novembre', 'desembre'];
    return ids[new Date().getMonth()];
  };
  AT.nomMes = id => id === 'detrac' ? 'De traç en traç' : (AT.config.mesos.find(m => m[0] === id) || [id, id])[1];

  AT.titolLletres = ll => (ll.length === 1 ? 'La lletra ' : 'Lletres ') + ll.join(' - ');

  AT.store = {
    persistent: () => persistent,
    fitxes: () => dades.fitxes.filter(f => !f.proposta).sort((a, b) => b.modificat - a.modificat),
    fitxa: id => dades.fitxes.find(f => f.id === id) || null,
    config: () => dades.config,
    desaConfig(canvis) { Object.assign(dades.config, canvis); return escriu(); },

    desa(fitxa) {
      fitxa.modificat = Date.now();
      const i = dades.fitxes.findIndex(f => f.id === fitxa.id);
      if (i >= 0) dades.fitxes[i] = fitxa; else dades.fitxes.push(fitxa);
      return escriu();
    },
    esborra(id) {
      const f = this.fitxa(id);
      dades.fitxes = dades.fitxes.filter(x => x.id !== id);
      if (f && !f.esborrany) dades.tombes[id] = Date.now();
      escriu();
    },
    esborraTot() {
      dades.fitxes.forEach(f => { if (!f.esborrany) dades.tombes[f.id] = Date.now(); });
      dades.fitxes = [];
      escriu();
    },

    /* Crea una fitxa nova a partir d'un model */
    nova(curs, area, modelId, mes) {
      const c = AT.config.cursos[curs];
      const mesId = mes || AT.mesActual();
      const nomMes = (AT.config.mesos.find(m => m[0] === mesId) || ['', 'Setembre'])[1];
      const model = (AT.models[area] || []).find(m => m.id === modelId) || AT.models[area][0];
      const base = model.crea(c, nomMes);
      const lletres = base.lletres || null;
      const ordre = Math.max(0, ...dades.fitxes.filter(f => f.curs === curs && f.mes === mesId && !f.esborrany).map(f => f.ordre || 0)) + 1;
      const fitxa = {
        id: AT.uid(), curs, area, mes: mesId, ordre,
        coleccio: area === 'detrac' ? 'detrac' : undefined,
        nivell: model.nivell || undefined,
        titol: base.titol || (lletres ? AT.titolLletres(lletres) : 'Art del traç'),
        titolAuto: !base.titol && !!lletres,
        lletres: lletres || undefined,
        mostra: lletres ? Object.assign({ visible: true, estil: 'fletxes', mida: 'gran' }, base.mostra || {}) : undefined,
        compost: base.compost || undefined,
        sincronitza: base.sincronitza === false ? false : undefined, // false: les lletres no creen files
        dades: base.dades ? AT.clona(base.dades) : undefined,
        capcalera: true,
        blocs: (base.blocs || []).map(b => Object.assign(AT.clona(AT.config.blocs[b.tipus]), b, { id: AT.uid() })),
        creat: Date.now(), modificat: Date.now(),
        esborrany: true // passa a false amb el primer canvi
      };
      dades.fitxes.push(fitxa);
      escriu();
      return fitxa;
    },

    /* Fitxes d'un dossier (curs + mes), en l'ordre del dossier */
    dossier(curs, mes) {
      return dades.fitxes.filter(f => f.curs === curs && f.mes === mes && !f.esborrany && !f.proposta).sort((a, b) => (a.ordre || 0) - (b.ordre || 0) || a.creat - b.creat);
    },
    mouEnDossier(id, d) {
      const f = this.fitxa(id); if (!f) return;
      const llista = this.dossier(f.curs, f.mes);
      llista.forEach((x, i) => { x.ordre = i + 1; });
      const i = llista.indexOf(f), j = i + d;
      if (j < 0 || j >= llista.length) return;
      [llista[i].ordre, llista[j].ordre] = [llista[j].ordre, llista[i].ordre];
      llista[i].modificat = llista[j].modificat = Date.now();
      escriu();
    },

    /* Dossiers de setembre a novembre de l'escola: es posen una sola vegada a cada navegador, al dossier
       normal del mes, si encara és buit. Si després s'esborren fitxes, no tornen a aparèixer. */
    sembraDossiersEscola() {
      const fets = dades.config.dossiersEscola || {};
      let canvi = this.fixaIdentificadors();
      /* fitxes d'una versió anterior, quan aquests mesos eren «Dossier TRAÇApp» */
      const abans = dades.fitxes.length;
      dades.fitxes = dades.fitxes.filter(f => !(f.proposta && AT.dossiersEscola[f.curs] && AT.dossiersEscola[f.curs][f.mes]));
      if (dades.fitxes.length !== abans) canvi = true;
      Object.keys(AT.dossiersEscola).forEach(curs => Object.keys(AT.dossiersEscola[curs]).forEach(mes => {
        const k = curs + '-' + mes;
        if (fets[k]) return;
        if (!this.dossier(curs, mes).length) { dades.fitxes.push(...AT.dossierEscola(curs, mes)); dades.config.dossiersEscolaVersio = AT.dossiersEscolaVersio; }
        fets[k] = true; canvi = true;
      }));
      dades.config.dossiersEscola = fets;
      /* Versió nova d'aquests dossiers: s'actualitzen les fitxes que encara són tal com es van posar
         (mai editades: «modificat» no és posterior a «creat»). Les que s'han tocat es respecten. */
      if ((dades.config.dossiersEscolaVersio || 1) < AT.dossiersEscolaVersio) {
        Object.keys(AT.dossiersEscola).forEach(curs => Object.keys(AT.dossiersEscola[curs]).forEach(mes => {
          const noves = AT.dossierEscola(curs, mes);
          this.dossier(curs, mes).forEach(f => {
            if (f.modificat > f.creat) return;
            const n = noves.find(x => x.titol === f.titol);
            if (!n) return;
            ['area', 'lletres', 'mostra', 'sincronitza', 'compost', 'dades', 'capcalera', 'blocs'].forEach(k => {
              if (n[k] === undefined) delete f[k]; else f[k] = n[k];
            });
          });
        }));
        dades.config.dossiersEscolaVersio = AT.dossiersEscolaVersio;
        canvi = true;
      }
      if (canvi) escriu();
    },

    /* Les fitxes que fa l'app passen a tenir identificador fix (el mateix a tots els ordinadors), perquè
       en compartir-les no es dupliquin. Només les que ningú no ha tocat; la resta es respecten. */
    fixaIdentificadors() {
      if (dades.config.idsFixos) return false;
      const fixa = (locals, noves) => locals.forEach(f => {
        if (f.modificat > f.creat || /^[ep]-/.test(f.id)) return;
        const n = noves.find(x => x.titol === f.titol);
        if (!n || this.fitxa(n.id)) return;
        f.id = n.id; f.creat = n.creat; f.modificat = n.modificat;
      });
      Object.keys(AT.dossiersEscola).forEach(curs => Object.keys(AT.dossiersEscola[curs]).forEach(mes =>
        fixa(this.dossier(curs, mes), AT.dossierEscola(curs, mes))));
      Object.keys(AT.dossiersApp).forEach(curs => Object.keys(AT.dossiersApp[curs]).forEach(mes =>
        fixa(this.proposta(curs, mes), AT.dossierApp(curs, mes))));
      dades.config.idsFixos = true;
      return true;
    },

    /* «Dossier TRAÇApp»: el dossier ja fet de cada mes. Es crea la primera vegada que s'obre
       i després es desa com qualsevol fitxa, amb els canvis que hi facin les mestres. */
    proposta(curs, mes) {
      return dades.fitxes.filter(f => f.proposta && f.curs === curs && f.mes === mes).sort((a, b) => (a.ordre || 0) - (b.ordre || 0));
    },
    generaProposta(curs, mes, refer) {
      /* la primera vegada no es tornen a fer les fitxes que una mestra ja havia esborrat */
      const noves = AT.dossierApp(curs, mes, refer).filter(n => refer || !dades.tombes[n.id]);
      /* les fitxes que ja no hi seran s'esborren també dels altres ordinadors */
      dades.fitxes.filter(f => f.proposta && f.curs === curs && f.mes === mes && !noves.some(n => n.id === f.id)).forEach(f => { dades.tombes[f.id] = Date.now(); });
      dades.fitxes = dades.fitxes.filter(f => !(f.proposta && f.curs === curs && f.mes === mes));
      noves.forEach(n => { delete dades.tombes[n.id]; });
      dades.fitxes.push(...noves);
      escriu();
      return noves;
    },
    /* Copia les fitxes del dossier TRAÇApp al dossier propi del mes, al final */
    copiaProposta(curs, mes, ids) {
      let ordre = Math.max(0, ...this.dossier(curs, mes).map(f => f.ordre || 0));
      const fets = this.proposta(curs, mes).filter(f => !ids || ids.includes(f.id)).map(o => {
        const c = AT.clona(o);
        c.id = AT.uid(); delete c.proposta;
        c.creat = c.modificat = Date.now(); c.ordre = ++ordre;
        c.blocs.forEach(b => { b.id = AT.uid(); });
        return c;
      });
      dades.fitxes.push(...fets);
      escriu();
      return fets.length;
    },
    mouProposta(id, d) {
      const f = this.fitxa(id); if (!f) return;
      const llista = this.proposta(f.curs, f.mes);
      llista.forEach((x, i) => { x.ordre = i + 1; });
      const i = llista.indexOf(f), j = i + d;
      if (j < 0 || j >= llista.length) return;
      [llista[i].ordre, llista[j].ordre] = [llista[j].ordre, llista[i].ordre];
      llista[i].modificat = llista[j].modificat = Date.now();
      escriu();
    },

    duplica(id) {
      const o = this.fitxa(id);
      if (!o) return null;
      const c = AT.clona(o);
      c.id = AT.uid();
      c.titol = o.titol + ' (còpia)';
      c.creat = c.modificat = Date.now();
      c.esborrany = false;
      c.blocs.forEach(b => { b.id = AT.uid(); });
      c.ordre = Math.max(0, ...dades.fitxes.filter(f => f.curs === c.curs && f.mes === c.mes).map(f => f.ordre || 0)) + 1;
      dades.fitxes.push(c);
      escriu();
      return c;
    },

    /* Treu les fitxes creades i mai tocades */
    netejaEsborranys(exceptuant) {
      const abans = dades.fitxes.length;
      dades.fitxes = dades.fitxes.filter(f => !f.esborrany || f.id === exceptuant);
      if (dades.fitxes.length !== abans) escriu();
    },

    /* ---------- Base de l'escola (ho fa servir js/nuvol.js) ---------- */
    /* El que la base encara no té: fitxes noves o canviades i fitxes esborrades */
    pendents() {
      const env = dades.sync.enviats, out = [];
      dades.fitxes.forEach(f => { if (!f.esborrany && env[f.id] !== f.modificat && !intacta(f)) out.push(f); });
      Object.keys(dades.tombes).forEach(id => { if (env[id] !== -dades.tombes[id]) out.push({ id, esborrada: true, modificat: dades.tombes[id] }); });
      return out;
    },
    marcaEnviats(llista) {
      llista.forEach(f => { dades.sync.enviats[f.id] = f.esborrada ? -f.modificat : f.modificat; });
      escriuSenseEnviar();
    },
    ultimaRecepcio: () => dades.sync.ultim || 0,
    /* Aplica el que arriba de la base: guanya sempre la versió més nova. Torna quantes fitxes han canviat. */
    aplicaRemot(llista, ara) {
      let n = 0;
      llista.forEach(r => {
        if (!r || !r.id) return;
        delete r.rebut;
        const l = this.fitxa(r.id), tomba = dades.tombes[r.id];
        if (r.esborrada) {
          dades.sync.enviats[r.id] = -r.modificat;
          if (l && (l.modificat || 0) > r.modificat) return;          // aquí s'ha tornat a canviar després
          if (l) { dades.fitxes = dades.fitxes.filter(x => x.id !== r.id); n++; }
          dades.tombes[r.id] = Math.max(tomba || 0, r.modificat);
          return;
        }
        dades.sync.enviats[r.id] = r.modificat;
        if (tomba && tomba >= r.modificat) return;                      // aquí s'ha esborrat després
        if (!l || r.modificat > (l.modificat || 0)) {
          if (l) dades.fitxes[dades.fitxes.indexOf(l)] = r; else dades.fitxes.push(r);
          delete dades.tombes[r.id];
          n++;
        }
      });
      if (ara) dades.sync.ultim = ara;
      escriuSenseEnviar();
      return n;
    },
    /* Tot s'ha d'enviar de nou */
    reiniciaSync() { dades.sync = { enviats: {}, ultim: 0, desti: 'base' }; escriuSenseEnviar(); },

    exporta() {
      return JSON.stringify({ app: 'tracapp', versio: AT.config.versio, exportat: new Date().toISOString(), fitxes: dades.fitxes }, null, 1);
    },
    importa(text) {
      const d = JSON.parse(text);
      if (!d || !Array.isArray(d.fitxes)) throw new Error('Aquest fitxer no conté fitxes de TRAÇApp.');
      let n = 0;
      d.fitxes.forEach(f => {
        if (!f || !f.id || !Array.isArray(f.blocs)) return;
        if (!this.fitxa(f.id)) { f.esborrany = false; f.modificat = Math.max(f.modificat || 0, 1); dades.fitxes.push(f); delete dades.tombes[f.id]; n++; }
      });
      escriu();
      return n;
    }
  };
})();
