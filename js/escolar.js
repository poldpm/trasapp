/* TRAÇApp — l'Escolar1 als exercicis
   Decisió de la direcció (30-11-2026): les lletres de l'escola (dades/lletres.json, amb fletxes i punts
   verd i vermell) només surten com a exemple, a la mostra de dalt de les fitxes de lletres. Tots els
   exercicis (files de cada lletra, paraules, frases, dites, endevinalles i portades) es fan amb la
   tipografia Escolar1.
   L'Escolar1 encaixa exactament a la pauta Montessori: la «x» fa 0,336 de l'eme, les astes pugen fins
   a 0,67 (el doble) i els descendents baixen 0,33. Amb una mida de 1/0,336 la «x» ocupa una franja,
   les astes arriben a la línia de dalt i els descendents, a la de baix.
   Estats: model (gris fosc), gris (gris clar), puntets (Escolar4 Puntos, la de puntets de l'escola),
   buit. A l'Escolar no hi ha fletxes ni punts verd i vermell: «fletxes» es veu com el model i
   «punts» queda en blanc, per escriure-hi. */
window.AT = window.AT || {};

(function () {
  const { s } = AT;
  const COL = AT.LLETRES.colors;
  const MIDA = 100 / 0.336;        // mida de lletra en unitats de dibuix (100 = una franja de la pauta)
  const ctx = document.createElement('canvas').getContext('2d');

  AT.escolar = {
    /* Geometria d'un text: amplada en franges de pauta (la mateixa unitat que les lletres de l'escola) */
    construeix(text) {
      const t = String(text || '');
      ctx.font = `${MIDA}px Escolar`;
      const m = ctx.measureText(t);
      const esq = Math.min(0, -(m.actualBoundingBoxLeft || 0)) / 100;
      const dre = Math.max(m.width, m.actualBoundingBoxRight || 0) / 100;
      return { escolar: true, text: t, esq: esq - 0.04, dre: dre + 0.04, buida: !t.trim(), noDisponibles: [] };
    },
    /* Dibuixa el text en coordenades de pauta ×100: línia de base a Y = 200 (com les lletres de l'escola) */
    dibuixa(un, estat) {
      const g = s('g');
      if (!un.text || estat === 'buit' || estat === 'punts') return g;
      const base = { x: 0, y: 200, 'font-size': AT.n(MIDA, 2), 'font-family': 'Escolar, sans-serif' };
      if (estat === 'puntets') {
        g.append(s('text', Object.assign(base, { 'font-family': '"Escolar Puntets", Escolar, sans-serif', fill: COL.model }), un.text));
        return g;
      }
      g.append(s('text', Object.assign(base, { fill: estat === 'gris' ? COL.repas : COL.model }), un.text));
      return g;
    }
  };
})();
