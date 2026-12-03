#!/usr/bin/env node
/* ============================================================
   PROVA DE TRAÇApp AMB LA BASE DE L'ESCOLA, al simulador
   L'app de debò, la peça de debò de l'escola (escola.js i limitador.js de
   poldpm/escola-dades, al costat d'aquest repositori), les regles de debò
   de la base amb el calaix de TRAÇApp, i els simuladors de Firestore i
   d'Authentication. Mestres inventades.
   Ús (des de la carpeta escola-dades):
     npx firebase emulators:exec --only firestore,auth --project demo-escola \
       --config firebase/firebase.json "node ../trasapp/proves/prova-app.js"
   ============================================================ */
const http = require('http');
const fs = require('fs');
const path = require('path');
const BASE = path.join(__dirname, '..', '..', 'escola-dades');
const APP = path.join(__dirname, '..');
const req = m => require(path.join(BASE, 'node_modules', m));
const { chromium } = require('playwright');
const { initializeTestEnvironment } = req('@firebase/rules-unit-testing');
const { doc, setDoc, getDocs, collection, Timestamp, setLogLevel } = req('firebase/firestore');
const { munta } = require(path.join(BASE, 'eines', 'munta-regles'));
setLogLevel('silent');

const PROJECTE = 'demo-escola';
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FB = path.join(BASE, 'node_modules', 'firebase');
const LAURA = 'laura.prova@escorialvic.cat', ANNA = 'anna.prova@escorialvic.cat', ROSER = 'roser.prova@escorialvic.cat';

let be = 0, mal = 0;
function cal(ok, t, detall) {
  if (ok) { be++; console.log('  ✔ ' + t); }
  else { mal++; console.log('  ✗ ' + t + (detall !== undefined ? '\n      ' + JSON.stringify(detall).slice(0, 400) : '')); }
}
const espera = ms => new Promise(r => setTimeout(r, ms));

function servidor() {
  return new Promise(ok => {
    const s = http.createServer((rq, res) => {
      let nom = decodeURIComponent(rq.url.split('?')[0]).replace(/^\/+/, '').replace(/^trasapp\//, '');
      if (!nom) nom = 'index.html';
      const f = path.join(APP, nom);
      if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
      const TIPUS = { '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.json': 'application/json' };
      res.writeHead(200, { 'Content-Type': TIPUS[path.extname(f)] || 'text/javascript' });
      fs.createReadStream(f).pipe(res);
    }).listen(0, '127.0.0.1', () => ok(s));
  });
}

(async () => {
  console.log('\nTRAÇApp AMB LA BASE DE L\'ESCOLA\n');
  const r = munta([{ nom: 'trasapp', text: fs.readFileSync(path.join(APP, 'firestore-trasapp.rules'), 'utf8') }]);
  if (r.errors) { console.log(r.errors.join('\n')); process.exit(1); }
  const [h, p] = FS_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: PROJECTE, firestore: { rules: r.text, host: h, port: Number(p) } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const [c, nom] of [[LAURA, 'Laura Prova'], [ANNA, 'Anna Prova'], [ROSER, 'Roser Prova']]) await setDoc(doc(db, 'mestres', c), { nom, rol: 'tutor' });
  });
  const aLaBase = async () => {
    const out = {};
    await env.withSecurityRulesDisabled(async ctx => {
      const s = await getDocs(collection(ctx.firestore(), 'apps', 'trasapp', 'fitxes'));
      s.forEach(d => { out[d.id] = d.data(); });
    });
    return out;
  };

  const srv = await servidor();
  const port = srv.address().port;
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP www.trasapp.test 127.0.0.1, MAP trasapp.test 127.0.0.1'] });
  const cors = { 'access-control-allow-origin': '*' };
  const peticionsGoogle = [];

  async function mestra(correu, opcions = {}) {
    const ctx = opcions.ctx || await browser.newContext();
    await ctx.route(/https:\/\/www\.gstatic\.com\/firebasejs\/10\.14\.1\/(.+)$/, route =>
      route.fulfill({ status: 200, contentType: 'text/javascript', headers: cors, body: fs.readFileSync(path.join(FB, route.request().url().split('/').pop())) }));
    await ctx.route('https://escorialvic.org/escola/*.js', route =>
      route.fulfill({ status: 200, contentType: 'text/javascript', headers: cors, body: fs.readFileSync(path.join(BASE, 'escola', route.request().url().split('/').pop())) }));
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await ctx.addInitScript(({ AUTH_HOST, FS_HOST, PROJECTE, credencial }) => {
      window.ESCOLA_PROVES = { auth: 'http://' + AUTH_HOST, firestore: FS_HOST.split(':').map((x, i) => i ? Number(x) : x), projecte: PROJECTE, credencial };
    }, { AUTH_HOST, FS_HOST, PROJECTE, credencial: JSON.stringify({ sub: 'u-' + correu, email: correu, email_verified: true, name: correu.split('.')[0] }) });
    const pg = await ctx.newPage();
    pg.errs = [];
    pg.on('pageerror', e => pg.errs.push(correu + ': ' + e.message));
    pg.on('request', q => { if (/googleapis\.com\/(drive|upload)|accounts\.google\.com\/gsi|auth\/drive/.test(q.url())) peticionsGoogle.push(q.url()); });
    if (opcions.abans) await pg.addInitScript(opcions.abans);
    await pg.goto(opcions.url || `http://127.0.0.1:${port}/trasapp/index.html#inici`);
    if (!opcions.senseEspera) await pg.waitForFunction(() => window.AT && AT.store && !document.documentElement.classList.contains('carregant'), null, { timeout: 15000 });
    return pg;
  }
  const entra = async pg => {
    await pg.waitForSelector('#entrada-google .entrada-boto', { timeout: 10000 });
    await pg.click('#entrada-google .entrada-boto');
    await pg.waitForFunction(() => !document.getElementById('entrada-google') || !document.querySelector('.entrada-error').hidden, null, { timeout: 15000 });
  };
  const fins = (pg, estat = 'ok') => pg.waitForFunction(e => AT.nuvol.estat().estat === e, estat, { timeout: 20000 }).then(() => true, () => false);
  const sincronitza = async pg => { await pg.evaluate(() => AT.nuvol.sincronitza()); return fins(pg); };

  /* 1. Una mestra que ja feia servir l'app amb el Drive: les fitxes del navegador passen a la base */
  const A = await mestra(LAURA, { abans: () => {
    if (sessionStorage.getItem('preparat')) return;
    sessionStorage.setItem('preparat', '1');
    localStorage.setItem('artdeltrac.google', JSON.stringify({ correu: 'laura.prova@escorialvic.cat', nom: 'Laura', token: 'TOKEN-VELL', expira: Date.now() + 3e6 }));
    localStorage.setItem('artdeltrac.drive', '{"url":"x"}');
    const f = { id: 'propia1', curs: 'primer', area: 'caligrafia', tipus: 'lletres', mes: 'desembre', titol: 'La meva fitxa del Drive', blocs: [], creat: Date.now() - 9e5, modificat: Date.now() - 6e5, esborrany: false };
    localStorage.setItem('artdeltrac.v1', JSON.stringify({ fitxes: [f], config: {}, tombes: { vella1: Date.now() - 7e5 }, sync: { enviats: { propia1: f.modificat, vella1: -1 }, ultim: Date.now() } }));
  } });
  cal(await A.isVisible('#entrada-google') && (await A.textContent('#entrada-titol')) === 'Torna a entrar', 'qui ja havia entrat, en obrir l\'app troba «Torna a entrar»');
  cal(await A.evaluate(() => !/TOKEN-VELL|token|expira/.test(localStorage.getItem('artdeltrac.google')) && !localStorage.getItem('artdeltrac.drive')), 'el permís del Drive que havia quedat desat s\'esborra');
  cal((await A.textContent('#entrada-google')).includes('no pot veure el teu Drive'), 'la finestra explica que l\'app no pot veure el Drive');
  await entra(A);
  cal(!(await A.isVisible('#entrada-google')), 'una mestra de la llista entra amb el compte de l\'escola', await A.textContent('#entrada-google').catch(() => ''));
  cal(await fins(A), 'desa a l\'escola', await A.evaluate(() => AT.nuvol.estat()));
  let base = await aLaBase();
  cal(base.propia1 && JSON.parse(base.propia1.dades).titol === 'La meva fitxa del Drive' && base.propia1.qui === LAURA, 'la fitxa que tenia al navegador ja és a la base, signada', Object.keys(base));
  cal(base.vella1 && base.vella1.esborrada === true && base.vella1.dades === '', 'i la que havia esborrat, marcada com a esborrada');
  cal(!Object.keys(base).some(id => /^e-/.test(id)), 'els dossiers de l\'escola que ningú no ha tocat no s\'envien (tots els navegadors els tenen)', Object.keys(base));
  cal(await A.evaluate(() => AT.nuvol.usuari().correu) === LAURA, 'sap qui ha entrat (només correu i nom)');

  /* A canvia una fitxa del dossier de l'escola, n'esborra una i en crea una de nova */
  const canvis = await A.evaluate(() => {
    const f = AT.store.dossier('primer', 'setembre')[0]; f.titol = 'Portada (canviada per la Laura)'; f.modificat = Date.now(); AT.store.desa(f);
    const g = AT.store.dossier('primer', 'octubre')[1]; AT.store.esborra(g.id);
    const n = AT.store.nova('primer', 'caligrafia', 'lletres', 'gener'); n.titol = 'Nova de la Laura'; n.esborrany = false; AT.store.desa(n);
    return { canviada: f.id, esborrada: g.id, nova: n.id };
  });
  await espera(3500); cal(await fins(A), 'els canvis s\'envien sols, uns segons després');
  base = await aLaBase();
  cal(base[canvis.canviada] && base[canvis.esborrada] && base[canvis.esborrada].esborrada && base[canvis.nova], 'a la base: la fitxa canviada, l\'esborrada i la nova', Object.keys(base));

  /* 2. Una altra mestra, en un altre ordinador, per primera vegada */
  const B = await mestra(ANNA);
  cal((await B.textContent('#entrada-titol')) === 'Benvinguda a TRAÇApp', 'una mestra nova troba «Benvinguda a TRAÇApp»');
  await entra(B); await fins(B);
  const vistB = await B.evaluate(c => ({
    titol: AT.store.fitxa(c.canviada) && AT.store.fitxa(c.canviada).titol, esborrada: !AT.store.fitxa(c.esborrada), nova: !!AT.store.fitxa(c.nova),
    propia: !!AT.store.fitxa('propia1'), ids: AT.store.fitxes().map(f => f.id)
  }), canvis);
  cal(vistB.titol === 'Portada (canviada per la Laura)', 'la mestra nova veu el canvi de la Laura', vistB.titol);
  cal(vistB.esborrada && vistB.nova && vistB.propia, 'i l\'esborrada no hi és, i la nova i la que venia del Drive, sí', vistB);
  cal(vistB.ids.length === new Set(vistB.ids).size, 'cap fitxa duplicada');

  /* B canvia la nova; A ho veu */
  await B.evaluate(id => { const f = AT.store.fitxa(id); f.titol = 'Nova (repassada per l\'Anna)'; f.modificat = Date.now(); AT.store.desa(f); }, canvis.nova);
  await espera(3500); await fins(B);
  await sincronitza(A);
  cal(await A.evaluate(id => AT.store.fitxa(id).titol, canvis.nova) === 'Nova (repassada per l\'Anna)', 'la Laura veu el canvi de l\'Anna');
  cal((await aLaBase())[canvis.nova].qui === ANNA, 'a la base, el canvi va signat per l\'Anna');

  /* Una versió vella (un ordinador que feia dies que no s'obria) no trepitja la nova */
  const C = await mestra(ROSER, { abans: `if (!sessionStorage.getItem('preparat')) { sessionStorage.setItem('preparat', '1');
    localStorage.setItem('artdeltrac.v1', JSON.stringify({ fitxes: [{ id: ${JSON.stringify(canvis.nova)}, curs: 'primer', area: 'caligrafia', tipus: 'lletres', mes: 'gener', titol: 'Versió vella', blocs: [], creat: 1000, modificat: 1000, esborrany: false }], config: {}, tombes: {}, sync: {} })); }` });
  await entra(C); await fins(C);
  cal((await aLaBase())[canvis.nova].dades.includes('repassada per l'), 'una versió vella d\'un altre ordinador no trepitja la nova');
  cal(await C.evaluate(id => AT.store.fitxa(id).titol, canvis.nova) === 'Nova (repassada per l\'Anna)', 'i aquell ordinador rep la nova');

  /* 3. Una fitxa amb imatges massa grans per a la base */
  await A.evaluate(() => { const n = AT.store.nova('primer', 'caligrafia', 'lletres', 'febrer'); n.titol = 'Fitxa amb fotos enormes'; n.esborrany = false; n.foto = 'x'.repeat(950000); AT.store.desa(n); });
  await espera(3500); await fins(A, 'error');
  const e3 = await A.evaluate(() => AT.nuvol.estat().missatge);
  cal(/Fitxa amb fotos enormes/.test(e3) && /massa grans/.test(e3), 'una fitxa massa gran no s\'envia i es diu quina és', e3);
  await A.evaluate(() => { const f = AT.store.fitxes().find(x => x.titol === 'Fitxa amb fotos enormes'); AT.store.esborra(f.id); });
  await espera(3500); cal(await fins(A), 'en treure-la, tot torna a anar bé');

  /* 4. El fre de l'escola: moltes fitxes alhora es desen per tandes, soles */
  await A.evaluate(() => { for (let i = 0; i < 25; i++) { const n = AT.store.nova('segon', 'caligrafia', 'lletres', 'marc'); n.titol = 'Tanda ' + i; n.esborrany = false; AT.store.desa(n); } });
  await espera(6000);
  const e4 = await A.evaluate(() => AT.nuvol.estat());
  cal(e4.estat === 'desant' && /Queden \d+ fitxes/.test(e4.missatge), 'quan arriba al fre de l\'escola, diu quantes en queden i continua sola', e4);
  cal(Object.values(await aLaBase()).filter(d => /Tanda/.test(d.dades)).length <= 20, 'no passa mai de 20 escriptures per minut');

  /* 5. Un compte de l'escola que no és a la llista de mestres */
  const D = await mestra('alumne.prova@escorialvic.cat');
  await entra(D);
  const e5 = await D.evaluate(() => { const e = document.querySelector('.entrada-error'); return e && !e.hidden ? e.textContent : ''; });
  cal(/no és a la llista de mestres/.test(e5), 'un compte que no és a la llista de mestres no hi entra', e5);
  cal(await D.evaluate(() => !AT.nuvol.usuari()), 'i no queda ningú dins');

  /* 6. En tornar a obrir l'app: s'ha de tornar a entrar (la sessió és a la memòria) */
  await B.reload(); await B.waitForFunction(() => !document.documentElement.classList.contains('carregant'));
  cal((await B.textContent('#entrada-titol')) === 'Torna a entrar' && await B.evaluate(() => AT.nuvol.estat().estat === 'cal-entrar'), 'en tornar a obrir l\'app cal tornar a entrar');
  const desat = await B.evaluate(() => { const o = Object.assign({}, localStorage, sessionStorage); delete o['artdeltrac.v1']; return JSON.stringify(o); });
  cal(!/token|expira|idToken|refreshToken/i.test(desat) && /entrat\\":true/.test(desat) && JSON.stringify(Object.keys(JSON.parse(JSON.parse(desat)['artdeltrac.google']))) === '["correu","nom","entrat"]', 'al navegador només hi ha el correu i el nom de qui havia entrat', desat.slice(0, 200));
  await entra(B); cal(await fins(B), 'torna a entrar i continua desant');

  /* 7. «Surt» */
  await B.goto(`http://127.0.0.1:${port}/trasapp/index.html#configuracio`); await B.waitForSelector('#drive button');
  await B.click('#drive button:has-text("Surt")'); await espera(500);
  cal(await B.evaluate(() => !AT.nuvol.usuari() && !localStorage.getItem('artdeltrac.google') && AT.store.fitxes().length > 0), '«Surt» ho esborra tot i les fitxes es queden al navegador');
  cal((await B.textContent('#drive')).includes('Entra amb el compte de l’escola'), 'i Configuració torna a oferir d\'entrar');

  /* Una mestra nova amb moltes fitxes a la base: les rep totes, per tandes */
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (let i = 0; i < 40; i++) {
      const id = 'massa' + i, f = { id, curs: 'segon', area: 'caligrafia', tipus: 'lletres', mes: 'abril', titol: 'Moltes ' + i, blocs: [], creat: 10, modificat: 10 + i, esborrany: false };
      await setDoc(doc(db, 'apps', 'trasapp', 'fitxes', id), { dades: JSON.stringify(f), modificat: f.modificat, esborrada: false, qui: LAURA, passat: Timestamp.fromMillis(Date.now() + i) });
    }
  });
  const E = await mestra(ROSER);
  await entra(E);
  const e6 = await E.evaluate(() => new Promise(r => setTimeout(() => r(AT.nuvol.estat()), 4000)));
  cal(e6.estat === 'desant' && /segons/.test(e6.missatge), 'si n\'hi ha moltes, el fre de l\'escola fa esperar i ho diu', e6);
  await E.waitForFunction(() => AT.nuvol.estat().estat === 'ok', null, { timeout: 90000 }).catch(() => {});
  const totes = Object.entries(await aLaBase()).filter(([, d]) => !d.esborrada).map(([id]) => id);
  const teE = await E.evaluate(ids => ids.filter(id => !AT.store.fitxa(id)), totes);
  cal(totes.length > 50 && teE.length === 0, 'una mestra nova rep totes les fitxes de la base (' + totes.length + ', en més d\'una consulta)', teE);

  /* 8. Res del Drive */
  cal(peticionsGoogle.length === 0, 'l\'app no fa cap petició al Drive ni demana cap permís de Google', peticionsGoogle.slice(0, 3));
  const errs = [...A.errs, ...B.errs, ...C.errs, ...D.errs, ...E.errs];
  cal(errs.length === 0, 'sense errors a la pàgina', errs);

  /* 9. L'adreça amb «www»: es passa a la de sense, amb les fitxes del navegador */
  const ctxW = await browser.newContext();
  const W = await ctxW.newPage();
  await W.goto(`http://www.trasapp.test:${port}/trasapp/trasllat.html`);
  await W.evaluate(() => localStorage.setItem('artdeltrac.v1', JSON.stringify({ fitxes: [{ id: 'dewww', curs: 'primer', area: 'caligrafia', tipus: 'lletres', mes: 'gener', titol: 'Feta amb www', blocs: [], creat: 5, modificat: 9, esborrany: false }], config: {}, tombes: {}, sync: {} })));
  const N = await ctxW.newPage(); await N.goto(`http://trasapp.test:${port}/trasapp/trasllat.html`);
  await N.evaluate(() => localStorage.setItem('artdeltrac.v1', JSON.stringify({ fitxes: [{ id: 'dewww', titol: 'Més vella', modificat: 2 }, { id: 'aqui', titol: 'Ja era aquí', modificat: 3 }], config: {}, tombes: {}, sync: {} })));
  await N.close();
  const WW = await mestra(LAURA, { ctx: ctxW, url: `http://www.trasapp.test:${port}/trasapp/index.html#fitxes`, senseEspera: true });
  await WW.waitForURL(u => /^http:\/\/trasapp\.test/.test(String(u)), { timeout: 15000 }).catch(() => {});
  cal(/^http:\/\/trasapp\.test:\d+\/trasapp\/index\.html#fitxes$/.test(WW.url()), 'l\'adreça amb «www» porta a la de sense «www», a la mateixa pantalla', WW.url());
  await WW.waitForFunction(() => window.AT && AT.store, null, { timeout: 10000 }).catch(() => {});
  const ww = await WW.evaluate(() => ({ dewww: AT.store.fitxa('dewww') && AT.store.fitxa('dewww').titol, aqui: !!AT.store.fitxa('aqui') }));
  cal(ww.dewww === 'Feta amb www' && ww.aqui, 'les fitxes que tenia amb «www» hi són (la més nova de cada una) i no se\'n perd cap', ww);

  await browser.close(); srv.close(); await env.cleanup();
  console.log(`\n${be}/${be + mal} proves bé`);
  process.exit(mal ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
