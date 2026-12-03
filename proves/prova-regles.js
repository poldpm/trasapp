#!/usr/bin/env node
/* ============================================================
   PROVA DE LES REGLES DEL CALAIX DE TRAÇApp, al simulador
   Les regles de debò de la base (poldpm/escola-dades, al costat
   d'aquest repositori) + firestore-trasapp.rules, muntades amb
   l'eina de la base. Mestres inventades.
   Ús (des de la carpeta escola-dades):
     npx firebase emulators:exec --only firestore --project demo-escola \
       --config firebase/firebase.json "node ../trasapp/proves/prova-regles.js"
   ============================================================ */
const path = require('path');
const fs = require('fs');
const BASE = path.join(__dirname, '..', '..', 'escola-dades');
const req = m => require(path.join(BASE, 'node_modules', m));
const { initializeTestEnvironment, assertSucceeds, assertFails } = req('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, deleteDoc, collection, query, where, orderBy, limit, getDocs, serverTimestamp, Timestamp, setLogLevel } = req('firebase/firestore');
const { munta } = require(path.join(BASE, 'eines', 'munta-regles'));
setLogLevel('silent');

const LAURA = 'laura.prova@escorialvic.cat', ANNA = 'anna.prova@escorialvic.cat';
const carnet = c => ({ email: c, email_verified: true, firebase: { sign_in_provider: 'google.com' } });
const fitxa = (qui, extra) => Object.assign({ dades: JSON.stringify({ id: 'f1', titol: 'Prova' }), modificat: Date.now(), esborrada: false, qui, passat: serverTimestamp() }, extra || {});

(async () => {
  console.log('\nREGLES DEL CALAIX DE TRAÇApp\n');
  const r = munta([{ nom: 'trasapp', text: fs.readFileSync(path.join(__dirname, '..', 'firestore-trasapp.rules'), 'utf8') }]);
  if (r.errors) { console.log(r.errors.join('\n')); process.exit(1); }
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
  const env = await initializeTestEnvironment({ projectId: 'demo-escola', firestore: { rules: r.text, host, port: Number(port) } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'mestres', LAURA), { nom: 'Laura Prova', rol: 'tutor' });
    await setDoc(doc(db, 'mestres', ANNA), { nom: 'Anna Prova', rol: 'especialista' });
    await setDoc(doc(db, 'apps', 'trasapp', 'fitxes', 'vella'), { dades: '{}', modificat: 2000, esborrada: false, qui: ANNA, passat: Timestamp.now() });
    await setDoc(doc(db, 'apps', 'altra', 'coses', 'x'), { x: 1 });
  });
  const m = env.authenticatedContext('l', carnet(LAURA)).firestore();
  const alumne = env.authenticatedContext('a', carnet('alumne.prova@escorialvic.cat')).firestore();
  const fora = env.authenticatedContext('g', carnet(LAURA.replace('escorialvic.cat', 'gmail.com'))).firestore();
  const contrasenya = env.authenticatedContext('p', { email: LAURA, email_verified: true, firebase: { sign_in_provider: 'password' } }).firestore();
  const ningu = env.unauthenticatedContext().firestore();
  const F = (db, id) => doc(db, 'apps', 'trasapp', 'fitxes', id || 'f1');
  const consulta = (db, n) => query(collection(db, 'apps', 'trasapp', 'fitxes'), where('passat', '>', Timestamp.fromMillis(0)), orderBy('passat'), limit(n));

  let be = 0, mal = 0;
  async function prova(nom, fn) { try { await fn(); be++; console.log('  ✔ ' + nom); } catch (e) { mal++; console.log('  ✗ ' + nom + '\n      ' + e.message); } }

  await prova('una mestra desa una fitxa, signada i amb l\'hora del servidor', () => assertSucceeds(setDoc(F(m), fitxa(LAURA))));
  await prova('una mestra llegeix una fitxa', () => assertSucceeds(getDoc(F(m))));
  await prova('una mestra llista les fitxes (25 per consulta)', () => assertSucceeds(getDocs(consulta(m, 25))));
  await prova('cap consulta de més de 50 fitxes', () => assertFails(getDocs(consulta(m, 51))));
  await prova('una altra mestra canvia la fitxa (són compartides)', () => assertSucceeds(setDoc(F(env.authenticatedContext('n', carnet(ANNA)).firestore()), fitxa(ANNA, { modificat: Date.now() + 1000 }))));
  await prova('una versió més vella no trepitja la nova', () => assertFails(setDoc(F(m), fitxa(LAURA, { modificat: 3000 }))));
  await prova('una fitxa esborrada es marca, sense contingut', () => assertSucceeds(setDoc(F(m, 'f2'), fitxa(LAURA, { esborrada: true, dades: '' }))));
  await prova('una fitxa esborrada no porta contingut', () => assertFails(setDoc(F(m, 'f3'), fitxa(LAURA, { esborrada: true }))));
  await prova('no es pot esborrar cap document', () => assertFails(deleteDoc(F(m, 'vella'))));
  await prova('no es pot signar com una altra mestra', () => assertFails(setDoc(F(m, 'f4'), fitxa(ANNA))));
  await prova('l\'hora ha de ser la del servidor', () => assertFails(setDoc(F(m, 'f4'), fitxa(LAURA, { passat: Timestamp.fromMillis(1000) }))));
  await prova('cap camp de més', () => assertFails(setDoc(F(m, 'f4'), fitxa(LAURA, { alumne: 'a1' }))));
  await prova('cap camp de menys', () => assertFails(setDoc(F(m, 'f4'), { dades: '{}', modificat: 5, qui: LAURA, passat: serverTimestamp() })));
  await prova('una fitxa massa gran no hi cap', () => assertFails(setDoc(F(m, 'f4'), fitxa(LAURA, { dades: 'x'.repeat(900001) }))));
  await prova('una data del futur llunyà no hi entra (bloquejaria la fitxa)', () => assertFails(setDoc(F(m, 'f4'), fitxa(LAURA, { modificat: Date.now() + 3 * 86400000 }))));
  await prova('un identificador estrany no hi entra', () => assertFails(setDoc(F(m, 'a.b c'), fitxa(LAURA))));
  await prova('un compte de l\'escola que no és a la llista de mestres no llegeix', () => assertFails(getDoc(F(alumne))));
  await prova('un compte de l\'escola que no és a la llista de mestres no escriu', () => assertFails(setDoc(F(alumne, 'f5'), fitxa('alumne.prova@escorialvic.cat'))));
  await prova('un compte de fora de l\'escola no entra', () => assertFails(getDocs(consulta(fora, 25))));
  await prova('un compte amb contrasenya amb el correu d\'una mestra no entra', () => assertFails(getDoc(F(contrasenya))));
  await prova('sense entrar, res', () => assertFails(getDoc(F(ningu))));
  await prova('el calaix no obre el d\'una altra app', () => assertFails(getDoc(doc(m, 'apps', 'altra', 'coses', 'x'))));
  await prova('el calaix no obre la resta de la base', () => assertFails(setDoc(doc(m, 'mestres', LAURA), { nom: 'x', rol: 'direccio' })));
  await env.cleanup();
  console.log(`\n${be}/${be + mal} proves bé`);
  process.exit(mal ? 1 : 0);
})();
