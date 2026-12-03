# TRAÇApp

**TRAÇ** + **TRAÇA** + **APP**.

App web per preparar les fitxes de cal·ligrafia i grafomotricitat de 1r i 2n de primària (Vedruna Escorial Vic), amb el format de la «Plantilla fitxes» oficial i a punt per imprimir en A4.

## Com s'obre
- Doble clic a `index.html` (cal connexió a internet per carregar les tipografies).
- En línia al web de l'escola: https://escorialvic.org/trasapp/ (des del 2026-12-02). Tot són fitxers estàtics, sense instal·lar res.
  Si s'obre amb «www», `js/adreca.js` porta a l'adreça sense «www» (la peça de l'escola només es carrega des d'allà) i hi passa les fitxes que la mestra tenia al navegador (`trasllat.html`).

## Com es publica una versió nova
GitHub ja no serveix l'app. Cada versió nova es prepara en un paquet `trasapp.zip` amb la carpeta `trasapp/` a dins
(index.html, trasllat.html, icona.svg, firestore-trasapp.rules, css/, js/, fonts/ i dades/imatges-escola.js), i en Pol el puja amb el FileZilla a l'arrel del web de l'escola.
Abans de penjar-la, es passa pel verificador de l'escola (escorialvic.org/verificador/), nivell baix.

Proves (amb `poldpm/escola-dades` al costat, amb `npm ci` fet), des de la carpeta escola-dades:

```bash
npx firebase emulators:exec --only firestore,auth --project demo-escola --config firebase/firebase.json "node ../trasapp/proves/prova-regles.js && node ../trasapp/proves/prova-app.js"
```

## Com funciona
1. **Inici**: tria el curs (1r o 2n).
2. **Curs**: tria el mes.
3. **Models**: al dossier, tria quin tipus de fitxa hi afegeixes.
4. **Dossier del mes**: cada curs té un dossier per mes (setembre–juny). S'hi afegeixen fitxes (portada del mes en versions Lligada, Pal, PI i ⭐; dita en lligada i pal; endevinalla; lletres; grafomotricitat; full lliure), s'ordenen i s'imprimeix el dossier sencer.
5. **De traç en traç**: a cada curs, un apartat de grafomotricitat fora dels dossiers del mes (al voltant de punts, patrons de colors en quadrícula, sanefes en quadrícula, còpia en quadrícula o en punts, camins que s'estrenyen, sanefes i dibuixos amb patrons). Les estrelles (☆ a ☆☆☆) indiquen la dificultat només com a referència.
6. **Dossiers de setembre a novembre**: els que l'escola va fer servir, refets amb l'app. La primera vegada que s'obre l'app en un navegador ja surten posats al dossier de cada mes, com fitxes normals.
7. **Dossier TRAÇApp**: a cada mes, al costat d'«Imprimeix el dossier», un dossier ja fet per l'app. De desembre a juny és una proposta amb el mateix format (portada amb la dita del mes, lletres o paraules, endevinalla, grafomotricitat, mandala). S'obre en una finestra per revisar-lo fitxa per fitxa, es pot imprimir o passar al dossier propi.
   Els dibuixos dels dossiers reals són a dades/imatges-escola.js (retallats dels PDF de l'escola amb eines/retalla-dossiers.py).
- **Tipografies**: les lletres de l'escola (dades/lletres.json, amb fletxes i punts verd i vermell) només surten com a exemple, a la mostra de dalt de les fitxes de lletres. Tots els exercicis (files de lletres, paraules, frases, dites, endevinalles i portades) i els textos van amb l'Escolar1, i el text per resseguir, amb l'Escolar4 Puntos (fonts/, js/escolar.js). Decisió de la direcció del 30-11-2026.
8. **Fitxes compartides a l'escola** (des de la versió 1.0.0, 3-12-2026): cada mestra entra amb el seu compte @escorialvic.cat amb la peça de l'escola, `escola.js` (només hi entren els mestres de la llista de l'escola). Google només dona a l'app el nom i el correu: **cap permís sobre el Drive** ni sobre res més. Les fitxes es desen, a més del navegador, al calaix de TRAÇApp dins de la base de l'escola (`apps/trasapp/fitxes/{id}`, un document per fitxa), amb les regles de `firestore-trasapp.rules`. Si dues mestres canvien la mateixa fitxa, es queda la més nova. La sessió només dura mentre l'app és oberta (norma de l'escola). Abans (fins a la 0.9.1) es desaven al Drive amb el permís de tot el Drive: es va treure per seguretat.
9. **Editor**: capçalera (títol, curs), **lletres de la fitxa** i **mostra** sota la capçalera, i blocs: files de pauta (cada columna pot ser model, model amb fletxes, gris, puntets, només punts o en blanc), paraules o frase, traç i espai per dibuixar. Les files poden fer referència a «1a lletra de la fitxa», «2a lletra»…, i així tota la fitxa canvia quan canvien les lletres. La fitxa es veu a mida real a la dreta, es desa sola i s'imprimeix o es desa en PDF amb el botó granat.

Les fitxes es desen al navegador de cada ordinador. A **Configuració** es fan còpies de seguretat (.json) per passar fitxes d'un ordinador a un altre. El logotip de l'escola ja va inclòs a la capçalera de totes les fitxes (`js/logo-escola.js`). La q és la de la lletra lligada amb cua (decisió de l'escola del 30-11-2026): s'uneix amb la u com qualsevol lletra.

## Estructura
| Fitxer | Què hi ha |
|---|---|
| `js/config.js` | Cursos, mides (mm) per curs, valors per defecte dels blocs i models de partida. **És el fitxer que cal tocar per ajustar l'app a l'escola.** |
| `js/motor.js` | Pautes, lletres, formes de grafomotricitat i paginació en A4. |
| `js/editor.js` | Editor de fitxes i impressió. |
| `js/vistes.js` | Pantalles d'inici, curs, models, fitxes desades i configuració. |
| `js/store.js` | Desament al navegador, exportació i importació. |
| `js/nuvol.js` | Entrar amb el compte de l'escola i compartir les fitxes a la base de l'escola. |
| `firestore-trasapp.rules` | Les regles del calaix de TRAÇApp a la base de l'escola. |
| `css/app.css` | Estils de l'app i del full imprès. |
| `construeix-artifact.js` | Genera una sola pàgina per a la previsualització a claude.ai. |

## Pendent (properes passes)
- Les lletres surten de `dades/lletres.json` (validades per la direcció de l’escola). Si es canvia el JSON, cal executar `node eines/genera-lletres.js`.
- Unions entre lletres a les paraules: pendent de decisió de l'escola (ara no es dibuixen).
- Botó «Obre a Canva»: pendent del pla de Canva de l'escola.
- Tipografia Escolar per als enunciats: pendent del fitxer de la font.
