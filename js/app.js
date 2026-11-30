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
    if (r.startsWith('fitxa-')) return AT.vistes.editor(r.slice(6));
    const [curs, mes] = r.split('-');
    if (AT.config.cursos[curs] && !mes) return AT.vistes.curs(curs);
    if (AT.config.cursos[curs] && (mes === 'detrac' || AT.config.mesos.some(m => m[0] === mes))) return AT.vistes.dossier(curs, mes);
    if (AT.config.cursos[curs]) return AT.vistes.curs(curs); // adreces antigues (#primer-caligrafia…)
    return AT.vistes.noTrobat();
  }

  /* Indicador del Drive a la barra de dalt */
  const indicador = document.getElementById('estat-drive');
  if (indicador) indicador.addEventListener('click', e => {
    /* sense sessió o amb el permís caducat, l'indicador serveix per entrar */
    if (!AT.nuvol.connectat() || AT.nuvol.estat().estat === 'cal-entrar') {
      e.preventDefault();
      AT.nuvol.entra().then(() => AT.avis('Ja hi ets. Les fitxes es desen al Drive de l’escola.'), err => AT.avis(err.message, 'error'));
    }
  });
  AT.nuvol.escolta((estat, missatge) => {
    if (!indicador) return;
    if (!AT.nuvol.configurat()) { indicador.hidden = true; return; }
    if (estat === 'off') estat = 'entra';
    indicador.hidden = false;
    indicador.className = 'estat-drive estat-' + estat;
    const text = { ok: 'Desat al Drive', desant: 'Desant…', error: 'Drive: no s’ha pogut desar', 'cal-entrar': 'Torna a entrar a Google', entra: 'Entra amb Google' }[estat] || '';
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
