/* TRAÇApp — l'adreça de l'app és sense «www»: https://escorialvic.org/trasapp/
   La peça de l'escola (escola.js) només es pot carregar des de la mateixa adreça on és, escorialvic.org, i la
   base de l'escola només té autoritzada aquesta adreça. Si algú obre l'app amb «www», se'l porta a l'adreça bona.
   El navegador guarda les dades de cada adreça per separat: abans de canviar d'adreça, les fitxes que la
   mestra tenia en aquest navegador amb «www» es passen a l'adreça sense «www» (trasllat.html, a la mateixa
   carpeta), perquè no en perdi cap. Es carrega abans que res, al <head>. */
(function () {
  if (!/^www\./.test(location.hostname)) return;
  window.AT = window.AT || {};
  AT.trasllat = true;   // l'app no arrenca en aquesta adreça
  const origen = location.protocol + '//' + location.host.replace(/^www\./, '');
  const desti = origen + location.pathname + location.search + location.hash;
  const ves = () => location.replace(desti);

  let dades = null, fet = null;
  try { dades = localStorage.getItem('artdeltrac.v1'); fet = localStorage.getItem('artdeltrac.traslladat'); } catch (e) { /* res */ }
  if (!dades || fet) { ves(); return; }

  const carpeta = location.pathname.replace(/[^/]*$/, '');
  const marc = document.createElement('iframe');
  marc.src = origen + carpeta + 'trasllat.html';
  marc.title = 'Trasllat de les fitxes';
  marc.hidden = true;
  const espera = setTimeout(ves, 10000);   // si no respon, es va igualment (les fitxes es queden aquí, i es tornarà a provar)
  window.addEventListener('message', e => {
    if (e.origin !== origen || !e.data || e.data.tipus !== 'tracapp-trasllat-fet') return;
    clearTimeout(espera);
    if (e.data.ok) { try { localStorage.setItem('artdeltrac.traslladat', String(Date.now())); } catch (err) { /* res */ } }
    ves();
  });
  marc.addEventListener('load', () => marc.contentWindow.postMessage({ tipus: 'tracapp-trasllat', dades }, origen));
  const posa = () => document.body.append(marc);
  if (document.body) posa(); else document.addEventListener('DOMContentLoaded', posa);
})();
