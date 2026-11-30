/* TRAÇApp — arrencada i navegació
   Cada pantalla té una adreça pròpia (#inici, #primer, #primer-caligrafia,
   #fitxa-…), així es pot fer servir el botó «enrere» del navegador. */
(function () {
  const AT = window.AT;
  const vista = document.getElementById('vista');

  function ruta() {
    const r = (location.hash || '#inici').slice(1);
    if (r === 'inici' || r === '') return AT.vistes.inici();
    if (r === 'fitxes') return AT.vistes.fitxes();
    if (r === 'configuracio') return AT.vistes.configuracio();
    if (r.startsWith('connecta=')) { connectaAmbEnllac(r.slice(9)); return AT.vistes.configuracio(); }
    if (r.startsWith('fitxa-')) return AT.vistes.editor(r.slice(6));
    const [curs, mes] = r.split('-');
    if (AT.config.cursos[curs] && !mes) return AT.vistes.curs(curs);
    if (AT.config.cursos[curs] && (mes === 'detrac' || AT.config.mesos.some(m => m[0] === mes))) return AT.vistes.dossier(curs, mes);
    if (AT.config.cursos[curs]) return AT.vistes.curs(curs); // adreces antigues (#primer-caligrafia…)
    return AT.vistes.noTrobat();
  }

  /* Enllaç de connexió al Drive que passa una mestra a una altra */
  async function connectaAmbEnllac(codi) {
    try {
      const d = AT.nuvol.llegeixEnllac(codi);
      await AT.nuvol.connecta(d.url, d.clau);
      AT.avis('Connectat al Drive de l’escola. Ja veus les fitxes de totes.');
    } catch (e) { AT.avis(e.message || 'L’enllaç de connexió no és vàlid.', 'error'); }
    history.replaceState(null, '', '#configuracio');
    navega();
  }

  /* Indicador del Drive a la barra de dalt */
  const indicador = document.getElementById('estat-drive');
  AT.nuvol.escolta((estat, missatge) => {
    if (!indicador) return;
    indicador.hidden = estat === 'off';
    indicador.className = 'estat-drive estat-' + estat;
    const text = { ok: 'Desat al Drive', desant: 'Desant…', error: 'Drive: no s’ha pogut desar' }[estat] || '';
    indicador.title = estat === 'error' ? missatge : text;
    indicador.replaceChildren(AT.s('svg', { class: 'icona', width: 18, height: 18, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
      AT.s('path', { d: 'M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 9.5 4.25 4.25 0 0 0 7 18z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linejoin': 'round' })),
      document.createTextNode(text));
  });

  /* Quan arriben canvis d'altres mestres, es refà la pantalla (excepte si s'està editant) */
  window.addEventListener('tracapp:remot', () => {
    const r = location.hash.slice(1);
    if (r.startsWith('fitxa-') || document.getElementById('dossier-app')) return;
    vista.replaceChildren(ruta());
  });

  let anterior = null;
  function navega() {
    const r = location.hash.slice(1);
    if (!r.startsWith('fitxa-')) AT.store.netejaEsborranys();
    AT.tancaDossierApp();
    vista.replaceChildren(ruta());
    const [curs, mes, extra] = r.split('-');
    if (extra === 'app' && AT.config.cursos[curs]) AT.obreDossierApp(curs, mes);
    document.querySelectorAll('.nav-principal a').forEach(a => {
      const actiu = a.getAttribute('href') === '#' + (r || 'inici');
      if (actiu) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (anterior !== r) window.scrollTo(0, 0);
    anterior = r;
    vista.focus({ preventScroll: true });
  }

  window.addEventListener('hashchange', navega);

  AT.lletra.carrega().then(carregada => {
    AT.posaMarca();
    try { AT.store.sembraDossiersEscola(); } catch (e) { console.error(e); }
    if (AT.nuvol.connectat()) AT.nuvol.sincronitza();
    document.documentElement.classList.remove('carregant');
    if (!carregada) AT.avis('No s’han pogut carregar les tipografies. Comprova la connexió a internet.', 'error');
    navega();
  });
})();
