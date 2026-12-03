/* TRAÇApp — arrencada i navegació
   Cada pantalla té una adreça pròpia (#inici, #primer, #primer-caligrafia,
   #fitxa-…), així es pot fer servir el botó «enrere» del navegador. */
(function () {
  const AT = window.AT;
  if (AT.trasllat) return;   // l'adreça amb «www»: js/adreca.js porta a l'adreça bona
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

  /* Finestra d'entrada: en obrir l'app, la mestra entra amb el compte de l'escola (per seguretat, la sessió
     només dura mentre l'app és oberta). Apareix al mig de la pantalla. «Ara no» l'amaga fins a la
     propera vegada que s'obri l'app. */
  let llesta = false; // la finestra espera que les tipografies siguin a punt
  function mostraEntrada(motiu) {
    if (document.getElementById('entrada-google') || !AT.nuvol.configurat()) return;
    try { if (sessionStorage.getItem('tracapp-ara-no')) return; } catch (e) { /* res */ }
    const tornar = motiu === 'cal-entrar';
    const error = AT.h('p', { class: 'entrada-error', hidden: true, 'aria-live': 'polite' });
    const tanca = () => { capa.remove(); document.removeEventListener('keydown', tecla); };
    const araNo = () => { try { sessionStorage.setItem('tracapp-ara-no', '1'); } catch (e) { /* res */ } tanca(); };
    const tecla = e => { if (e.key === 'Escape') araNo(); };
    const boto = AT.h('button', { type: 'button', class: 'boto boto-primari entrada-boto', onclick: async () => {
      error.hidden = true; boto.disabled = true; boto.textContent = 'Obrint Google…';
      try { await AT.nuvol.entra(); tanca(); AT.avis('Ja hi ets. Les fitxes es desen a l’escola.'); }
      catch (e) { error.textContent = e.message; error.hidden = false; boto.disabled = false; boto.replaceChildren(logoG(), 'Entra amb el compte de l’escola'); }
    } }, logoG(), tornar ? 'Torna a entrar' : 'Entra amb el compte de l’escola');
    const logo = AT.marca.logo({ u: 22 });
    const capa = AT.h('div', { id: 'entrada-google', class: 'entrada-capa', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'entrada-titol' },
      AT.h('div', { class: 'entrada-targeta' },
        AT.h('div', { class: 'entrada-logo' }, logo),
        AT.h('h2', { id: 'entrada-titol', class: 'entrada-titol' }, tornar ? 'Torna a entrar' : 'Benvinguda a TRAÇApp'),
        AT.h('p', { class: 'entrada-text' }, tornar
          ? 'Per seguretat, cada vegada que obres TRAÇApp has d’entrar amb el compte de l’escola. Així les fitxes es continuen desant a l’escola.'
          : 'Entra amb el teu compte @' + AT.config.google.domini + '. Així les fitxes es desen a l’escola i hi tens les de totes les mestres.'),
        AT.h('p', { class: 'entrada-nota' }, 'Google només li diu a TRAÇApp el teu nom i el teu correu. L’app no pot veure el teu Drive ni res més del teu compte.'),
        boto, error,
        AT.h('button', { type: 'button', class: 'entrada-ara-no', onclick: araNo }, 'Ara no')));
    document.body.append(capa);
    document.addEventListener('keydown', tecla);
    boto.focus();
  }
  function logoG() {
    const svg = AT.s('svg', { width: 20, height: 20, viewBox: '0 0 48 48', 'aria-hidden': 'true', class: 'logo-g' });
    [['#EA4335', 'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z'],
     ['#4285F4', 'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z'],
     ['#FBBC05', 'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z'],
     ['#34A853', 'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z']]
      .forEach(([c, d]) => svg.append(AT.s('path', { fill: c, d })));
    return svg;
  }
  AT.mostraEntrada = mostraEntrada;

  /* Indicador de l'escola a la barra de dalt (les fitxes desades a la base de l'escola) */
  const indicador = document.getElementById('estat-drive');
  if (indicador) indicador.addEventListener('click', e => {
    /* sense sessió o amb el permís caducat, l'indicador serveix per entrar */
    if (!AT.nuvol.connectat() || AT.nuvol.estat().estat === 'cal-entrar') {
      e.preventDefault();
      AT.nuvol.entra().then(() => AT.avis('Ja hi ets. Les fitxes es desen a l’escola.'), err => AT.avis(err.message, 'error'));
    }
  });
  AT.nuvol.escolta((estat, missatge) => {
    if (estat === 'cal-entrar' && llesta) mostraEntrada('cal-entrar');
    if (!indicador) return;
    if (!AT.nuvol.configurat()) { indicador.hidden = true; return; }
    if (estat === 'off') estat = 'entra';
    indicador.hidden = false;
    indicador.className = 'estat-drive estat-' + estat;
    const text = { ok: 'Desat a l’escola', desant: 'Desant…', error: 'No s’ha pogut desar', 'cal-entrar': 'Entra', entra: 'Entra' }[estat] || '';
    indicador.title = estat === 'error' || (estat === 'desant' && missatge) ? missatge : estat === 'ok' ? 'Les fitxes es desen a la base de l’escola' : estat === 'desant' ? text : 'Entra amb el compte de l’escola';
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
    llesta = true;
    if (AT.nuvol.connectat() && AT.nuvol.estat().estat === 'cal-entrar') mostraEntrada('cal-entrar');
    else if (AT.nuvol.connectat()) AT.nuvol.sincronitza();
    else if (AT.nuvol.configurat()) mostraEntrada('entra');
    document.documentElement.classList.remove('carregant');
    if (!carregada) AT.avis('No s’han pogut carregar les tipografies. Comprova la connexió a internet.', 'error');
    navega();
  });
})();
