import { describe, expect, it } from 'vitest';
import * as r from '../../../supabase/functions/controle-destockage/regles';

// Données fictives, à la forme des réponses REST de Yokitup (montants en centimes, en chaînes)
const ROULOT = 'p-roulot', STJACK = 'p-stjack', PAIN = 'p-pain', ESPRESSO = 'p-espresso', BOEUF = 'p-boeuf';
const noms = new Map([
  [ROULOT, 'Liqueur Abricot - Roulot'], [STJACK, 'ST JACK/CHOU FLEUR/ KUMQUAT (LUNCH)'], [PAIN, 'PAIN CAMPAGNE (1PAX)'],
  [ESPRESSO, '1895 KAFA FOREST 500G - ESPRESSO'], [BOEUF, 'BŒUF/PLEUROTE/JUS CURRY VERT (CARTE)'],
]);
const ligne = (product_id: string, ht: number, ttc: number, cout: number, q = 1) =>
  ({ id: 'l-' + product_id, product_id, quantity: String(q), base_quantity: String(q), amount_excluding_tax: String(ht), amount_including_tax: String(ttc), cost: String(cout) });
const venteBrute = { id: 'v1', date: '2026-12-05', amount_including_tax: '1234150', amount_excluding_tax: '1100734', cost: '228960.7', processing: false };
const lignesBrutes = [
  ligne(ROULOT, 1750, 2100, 5500), ligne(STJACK, 6576, 7232, 8275.34, 19), ligne(PAIN, 0, 0, 6620, 161),
  ligne(ESPRESSO, 4047, 4450, 0, 10), ligne(BOEUF, 1158500 - 1750 - 6576 - 4047 - 1, 1198750 - 2100 - 7232 - 4450, 35000, 65),
];
const def = <T,>(v: T | null | undefined): T => { if (v == null) throw new Error('valeur absente'); return v; };
const vente = () => def(r.lireVente(venteBrute, lignesBrutes, noms, '2026-12-05'));
const touche = (id: string, type: 'item' | 'combo' | 'modifier', relie: boolean, nom = 'Touche ' + id): r.Touche => ({ id, nom, type, relie, produitId: relie ? 'p-' + id : null, remoteId: 'R-' + id });

describe('lecture des ventes Yokitup', () => {
  it('convertit les centimes en euros et lit les lignes avec le nom du produit', () => {
    const v = vente();
    expect(v.encaisseTtc).toBe(12341.5);
    expect(v.encaisseHt).toBe(11007.34);
    expect(v.enCours).toBe(false);
    const roulot = def(v.lignes.find(l => l.produitId === ROULOT));
    expect(roulot).toMatchObject({ produit: 'Liqueur Abricot - Roulot', ht: 17.5, ttc: 21, cout: 55, quantite: 1 });
  });
  it('écart du jour = encaissé − lignes reliées, au centime', () => {
    expect(r.ecartDuJour(vente())).toEqual({ relieTtc: 11987.5, ecartTtc: 354 });
  });
  it('sans vente ce jour-là : null ; entrée inattendue : ignorée sans erreur', () => {
    expect(r.lireVente(null, [], noms, '2026-12-05')).toBeNull();
    expect(r.lireVente({ date: '2026-12-04', amount_including_tax: '10' }, [], noms, '2026-12-05')).toBeNull();
    const v = def(r.lireVente(venteBrute, [null, 'x', { product_id: '' }, ...lignesBrutes], noms, '2026-12-05'));
    expect(v.lignes).toHaveLength(5);
  });
  it('vente encore en cours d\'import (processing)', () => {
    expect(def(r.lireVente({ ...venteBrute, processing: true }, lignesBrutes, noms, '2026-12-05')).enCours).toBe(true);
  });
  it('produit inconnu : nom vide mais ligne gardée', () => {
    const v = def(r.lireVente(venteBrute, [ligne('inconnu', 100, 110, 10)], noms, '2026-12-05'));
    expect(v.lignes[0]?.produit).toBe('');
  });
});

describe('calculs', () => {
  it('médiane', () => {
    expect(r.mediane([93, 120, 138.96, 140.09, 247, 354, 374])).toBe(140.09);
    expect(r.mediane([1, 3])).toBe(2);
    expect(r.mediane([])).toBeNull();
  });
  it('plats de menu, de lunch et à la personne', () => {
    expect(r.estPlatDeMenu('ST JACK/CHOU FLEUR/ KUMQUAT (LUNCH)')).toBe(true);
    expect(r.estPlatDeMenu('PAIN CAMPAGNE (1PAX)')).toBe(true);
    expect(r.estPlatDeMenu('POISSON/BETTERAVE (MENU)')).toBe(true);
    expect(r.estPlatDeMenu('Liqueur Abricot - Roulot')).toBe(false);
    expect(r.estPlatDeMenu('CECINA (CARTE)')).toBe(false);
  });
  it('coût > prix : produits vendus seuls d\'un côté, plats de menu de l\'autre, offerts jamais', () => {
    const { seul, menu } = r.coutSuperieurPrix(vente());
    expect(seul.map(l => l.produitId)).toEqual([ROULOT]);
    expect(menu.map(l => l.produitId)).toEqual([STJACK]);
  });
  it('coût nul avec un prix', () => {
    expect(r.coutNul(vente()).map(l => l.produitId)).toEqual([ESPRESSO]);
  });
});

describe('touches', () => {
  it('lit le catalogue : reliée = présente dans la liste mapped_only', () => {
    const t = r.lireTouches([
      { id: 'a', type: 'item', remote_name: 'V. Boudes', remote_id: 'JU0BI-1922389', product_id: 'p1' },
      { id: 'b', type: 'item', remote_name: 'Fromage - Mariage', product_id: null },
      { id: 'c', type: 'combo', remote_name: 'Menu 49', product_id: null },
      { type: 'item', remote_name: 'sans id' }, null,
    ], new Set(['a']));
    expect(t).toEqual([
      { id: 'a', nom: 'V. Boudes', type: 'item', relie: true, produitId: 'p1', remoteId: 'JU0BI-1922389' },
      { id: 'b', nom: 'Fromage - Mariage', type: 'item', relie: false, produitId: null, remoteId: '' },
      { id: 'c', nom: 'Menu 49', type: 'combo', relie: false, produitId: null, remoteId: '' },
    ]);
  });
  it('premier passage : aucune nouvelle touche signalée', () => {
    expect(r.nouvellesTouches([], [touche('b', 'item', false)], true)).toEqual([]);
  });
  it('nouvelle touche sans lien, ou touche qui perd son lien', () => {
    const vues: r.ToucheVue[] = [{ id: 'a', relie: true }, { id: 'old', relie: false }];
    const cat = [touche('a', 'item', false), touche('old', 'item', false), touche('n', 'item', false), touche('ok', 'item', true), touche('m', 'modifier', false), touche('c', 'combo', false)];
    expect(r.nouvellesTouches(vues, cat, false).map(t => t.id)).toEqual(['a', 'n']);
  });
});

const jour = (date: string, encaisseTtc: number, relieTtc: number, lignes: r.LigneVente[] = []): r.VenteJour =>
  ({ date, encaisseTtc, encaisseHt: encaisseTtc, enCours: false, lignes: [...lignes, { produitId: 'p-x', produit: 'X', quantite: 1, quantiteBase: 1, ht: relieTtc, ttc: relieTtc, cout: 1 }] });

describe('urgences du matin', () => {
  it('écart : alerte au-delà de 5 €, une par jour, avec la normale', () => {
    expect(r.SEUIL_ECART_TTC).toBe(5);
    expect(r.urgencesDuMatin(jour('2026-12-05', 104.99, 100), [], 140.09)).toEqual([]);
    const u = r.urgencesDuMatin(jour('2026-12-05', 105.01, 100), [], 140.09);
    expect(u).toHaveLength(1);
    expect(u[0]).toMatchObject({ genre: 'ecart', empreinte: 'ecart:2026-12-05', montant: 5.01, lienYokitup: null });
    expect(u[0]?.detail).toContain('140,09');
  });
  it('nouvelle touche à relier, et coût > prix pour un produit vendu seul (pas les plats de menu)', () => {
    const u = r.urgencesDuMatin(vente(), [touche('n', 'item', false, 'Salé 2 - Boeuf Mariage')], null);
    const touches = u.filter(x => x.genre === 'touche'), couts = u.filter(x => x.genre === 'cout');
    expect(touches).toEqual([expect.objectContaining({ empreinte: 'touche:n', titre: 'Nouvelle touche à relier dans Yokitup : Salé 2 - Boeuf Mariage' })]);
    expect(couts).toEqual([expect.objectContaining({ empreinte: 'cout:' + ROULOT, montant: 37.5, lienYokitup: 'https://stock.yokitup.com/products/' + ROULOT })]);
    expect(u[0]?.genre).toBe('ecart');   // triées par montant décroissant : l'écart (354 €) d'abord
  });
  it('une urgence ne repart pas ; l\'écart d\'un autre jour, si', () => {
    const a = r.urgencesDuMatin(jour('2026-12-05', 200, 100), [], null), b = r.urgencesDuMatin(jour('2026-12-06', 200, 100), [], null);
    const deja = new Set(a.map(u => u.empreinte));
    expect(r.aEnvoyer(a, deja)).toEqual([]);
    expect(r.aEnvoyer(b, deja).map(u => u.empreinte)).toEqual(['ecart:2026-12-06']);
  });
  it('vente pas encore arrivée : attendre jusqu\'au rattrapage de 11 h UTC', () => {
    expect(r.decisionDuJour(null, 8)).toBe('attendre');
    expect(r.decisionDuJour({ ...vente(), enCours: true }, 8)).toBe('attendre');
    expect(r.decisionDuJour(null, 11)).toBe('aucune-vente');
    expect(r.decisionDuJour({ ...vente(), enCours: true }, 11)).toBe('aucune-vente');
    expect(r.decisionDuJour(vente(), 8)).toBe('traiter');
  });
});

describe('dates', () => {
  it('jour à Paris, veille, semaine ISO', () => {
    expect(r.jourParis(new Date('2026-12-07T08:00:00Z'))).toBe('2026-12-07');
    expect(r.jourParis(new Date('2026-12-06T23:30:00Z'))).toBe('2026-12-07');
    expect(r.ajouterJours('2026-12-01', -1)).toBe('2026-11-30');
    expect(r.numeroSemaine('2026-12-07')).toBe(50);
    expect(r.numeroSemaine('2026-12-06')).toBe(49);
    expect(r.lundi('2026-12-06')).toBe('2026-11-30');
  });
});

describe('liste du lundi', () => {
  it('jours, total de l\'écart et part du chiffre d\'affaires, touches récentes (30 au plus), coûts', () => {
    const jours = [{ date: '2026-11-30', vente: jour('2026-11-30', 1000, 900) }, { date: '2026-12-01', vente: null }, { date: '2026-12-05', vente: vente() }];
    const recentes = Array.from({ length: 35 }, (_, i) => touche(`t${String(i)}`, 'item', false));
    const h = r.listeHebdo(jours, recentes, 900, []);
    expect(h.semaine).toBe(49);
    expect(h.jours.map(j => [j.date, j.encaisseTtc, j.ecartTtc])).toEqual([['2026-11-30', 1000, 100], ['2026-12-01', null, null], ['2026-12-05', 12341.5, 354]]);
    expect(h.ecartTotal).toBe(454);
    expect(h.partCa).toBeCloseTo(454 / 13341.5, 6);
    expect(h.touchesSansLien).toHaveLength(30);
    expect(h.autresTouches).toBe(905);
    expect(h.coutNul.map(l => l.produitId)).toEqual([ESPRESSO]);
    expect(h.menuCoutSuperieur.map(l => l.produitId)).toEqual([STJACK]);
  });
});

const espaces = (t: string) => t.replace(/[\u00a0\u202f]/gu, ' ');
const texteSeul = (html: string) => espaces(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));

describe('emails', () => {
  it('sujets courts, sans accents', () => {
    expect(r.sujetMatin(2, '2026-12-05')).toBe('LAVA - Destockage : 2 urgences (05/12)');
    expect(r.sujetMatin(1, '2026-12-05')).toBe('LAVA - Destockage : 1 urgence (05/12)');
    expect(r.sujetHebdo(49)).toBe('LAVA - Destockage semaine 49');
    for (const s of [r.sujetMatin(3, '2026-01-09'), r.sujetHebdo(1)]) expect(s).toMatch(/^[\x20-\x7E]+$/);
  });
  it('email du matin : le montant de la veille et la normale en tête, puis une section par urgence', () => {
    const v = vente(), u = r.urgencesDuMatin(v, [touche('n', 'item', false, 'Salé 2 - Boeuf Mariage')], 140.09);
    const html = r.emailMatinHtml(v, 140.09, u, false), t = texteSeul(html);
    expect(t).toContain('354,00 € vendus sans déstockage le 5 décembre (normale : 140,09 €)');
    expect(t).toContain('touches marquées ignorées');
    expect(t.indexOf('354,00 €')).toBeLessThan(t.indexOf('Nouvelle touche à relier dans Yokitup : Salé 2 - Boeuf Mariage'));
    expect(t).toContain('Coût supérieur au prix : Liqueur Abricot - Roulot');
    expect(t).toContain('1 vendu à 17,50 € HT, mais 55,00 € sortis du stock : vérifier la quantité associée à la touche dans Yokitup.');
    expect(t).not.toContain('sorti du stock)');
    expect(html).toContain('href="https://stock.yokitup.com/products/' + ROULOT + '"');
    expect(html).not.toMatch(/ESSAI/);
    expect(r.emailMatinHtml(v, null, u, true)).toMatch(/ESSAI/);
  });
  it('échappe les noms', () => {
    const html = r.emailMatinHtml(vente(), null, r.urgencesDuMatin(vente(), [touche('x', 'item', false, '<b>Vin</b>')], null), false);
    expect(html).toContain('&lt;b&gt;Vin&lt;/b&gt;');
    expect(html).not.toContain('<b>Vin</b>');
  });
  it('liste du lundi : total, jours sans vente, touches, coûts', () => {
    const h = r.listeHebdo([{ date: '2026-11-30', vente: jour('2026-11-30', 1000, 900) }, { date: '2026-12-01', vente: null }, { date: '2026-12-05', vente: vente() }],
      [touche('n', 'item', false, 'Fromage - Mariage')], 3, []);
    const t = texteSeul(r.emailHebdoHtml(h, false));
    expect(t).toContain('454,00 € vendus sans déstockage');
    expect(t).toContain('aucune vente reçue');
    expect(t).toContain('Fromage - Mariage');
    expect(t).toContain('3 autres touches sans lien');
    expect(t).toContain('1895 KAFA FOREST 500G - ESPRESSO');
    expect(t).toContain('ST JACK/CHOU FLEUR/ KUMQUAT (LUNCH)');
  });
});

describe('email du matin sans vente', () => {
  it('jour sans vente reçue : le dit en tête, et liste quand même les nouvelles touches', () => {
    const vide = r.venteVide('2026-12-06');
    const u = r.urgencesDuMatin(vide, [touche('n', 'item', false, 'V. Cornas Barret 2027')], null);
    expect(u.map(x => x.genre)).toEqual(['touche']);
    const t = texteSeul(r.emailMatinHtml(vide, null, u, false));
    expect(t).toContain('Aucune vente reçue par Yokitup le 6 décembre');
    expect(t).toContain('V. Cornas Barret 2027');
  });
});

describe('relecture finale', () => {
  it('lit une table page par page au-delà de 1 000 lignes', async () => {
    const table = Array.from({ length: 2345 }, (_, i) => i);
    const appels: [number, number][] = [];
    const tout = await r.toutesLesPages((de, a) => { appels.push([de, a]); return Promise.resolve(table.slice(de, Math.min(a + 1, de + 1000))); });
    expect(tout).toHaveLength(2345);
    expect(appels).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    expect(await r.toutesLesPages(() => Promise.resolve([]))).toEqual([]);
  });
  it('« non lu » seulement pour un jour pas encore noté, au rattrapage de 11 h', () => {
    expect(r.noterNonLu(11, null, false)).toBe(true);
    expect(r.noterNonLu(11, 'non-lu', false)).toBe(true);
    expect(r.noterNonLu(8, null, false)).toBe(false);
    expect(r.noterNonLu(11, 'traite', false)).toBe(false);
    expect(r.noterNonLu(11, 'aucune-vente', false)).toBe(false);
    expect(r.noterNonLu(11, null, true)).toBe(false);
  });
  it('touches sans lien récentes : vues après le premier passage, les plus récentes d\'abord', () => {
    const vues = new Map([['a', '2026-12-08T08:00:01Z'], ['b', '2026-12-08T08:00:05Z'], ['c', '2026-12-09T08:00:00Z'], ['d', '2026-12-11T08:00:00Z'], ['e', '2026-12-10T08:00:00Z']]);
    const sansLien = ['a', 'b', 'c', 'd', 'e', 'z'].map(id => touche(id, 'item', false));
    expect(r.touchesRecentes(sansLien, vues).map(t => t.id)).toEqual(['d', 'e', 'c']);
    expect(r.touchesRecentes(sansLien, vues, 2).map(t => t.id)).toEqual(['d', 'e']);
    expect(r.touchesRecentes(sansLien, new Map())).toEqual([]);
  });
  it('email du matin : sous l\'écart, les touches sans lien les plus récentes comme piste', () => {
    const v = vente(), u = r.urgencesDuMatin(v, [], null);
    const t = texteSeul(r.emailMatinHtml(v, null, u, false, [touche('d', 'item', false, 'V. Saint-Joseph 2025')]));
    expect(t).toContain('Touches sans lien les plus récentes');
    expect(t).toContain('V. Saint-Joseph 2025');
    const sansEcart = texteSeul(r.emailMatinHtml(r.venteVide('2026-12-06'), null, [], false, [touche('d', 'item', false, 'V. Saint-Joseph 2025')]));
    expect(sansEcart).not.toContain('V. Saint-Joseph 2025');
  });
});

// Lignes fictives à la forme du rapport « Analyse des ventes » de L'Addition (salesAnalysis/getFilteredSalesData)
const ligneCaisse = (id_product: string, name: string, type_id: number, quantity: number, ttc: number, menu_name = '') =>
  ({ key: id_product + '__x', id_product, name, name_wo_menu: name, menu_name, type_id, user_id: 'u1', user_name: 'Prénom Serveur',
    aggregates: { quantity, product_amount_ivat: ttc, product_amount_evat: ttc / 1.1, offered_ivat: 0 } });
const caisseBrute = [
  ligneCaisse('UDA4A-606012', 'Be water pétillante', 105, 12, 36), ligneCaisse('UDA4A-606012', 'Be water pétillante', 105, 8, 24),
  ligneCaisse('UDA4A-561824', 'Menu Embrasement', 201, 22, 1078), ligneCaisse('UDA4A-51937', 'Salé 1 - 49', 1, 22, 489.94, 'Menu Embrasement'),
  ligneCaisse('0', 'BIEN CUIT', 302, 1, 0), ligneCaisse('JU0BI-1', 'V. Saint-Joseph 2025', 103, 3, 129.0000019), null, { name: 'sans id' },
];

describe('ventes de L\'Addition', () => {
  it('additionne par produit, sans les menus (prix réparti dans leurs plats), les commentaires ni le nom du serveur', () => {
    const v = r.lireVentesCaisse(caisseBrute);
    expect(v).toEqual([
      { id: 'UDA4A-606012', nom: 'Be water pétillante', quantite: 20, ttc: 60, horsMenu: 20 },
      { id: 'UDA4A-51937', nom: 'Salé 1 - 49', quantite: 22, ttc: 489.94, horsMenu: 0 },
      { id: 'JU0BI-1', nom: 'V. Saint-Joseph 2025', quantite: 3, ttc: 129, horsMenu: 3 },
    ]);
    expect(JSON.stringify(v)).not.toContain('Serveur');
  });
  it('vendus sans lien : produits dont la touche n\'est reliée à aucun produit Yokitup, les plus chers d\'abord', () => {
    const s = r.venduesSansLien(r.lireVentesCaisse(caisseBrute), new Set(['UDA4A-51937']));
    expect(s.map(x => x.id)).toEqual(['JU0BI-1', 'UDA4A-606012']);
  });
  it('vendus sans lien : rien pour une touche à 0 € (carafe d\'eau, message « Stop dessert » pour la cuisine)', () => {
    const lignes = [...caisseBrute, ligneCaisse('UDA4A-606014', 'Carafe d’eau', 105, 24, 0), ligneCaisse('A710E-66101', 'Stop dessert', 1, 1, 0)];
    const s = r.venduesSansLien(r.lireVentesCaisse(lignes), new Set(['UDA4A-51937']));
    expect(s.map(x => x.id)).toEqual(['JU0BI-1', 'UDA4A-606012']);
  });
  it('plat vendu seulement dans un menu ce jour-là (part du prix du menu) : pas d\'alerte « coût supérieur au prix »', () => {
    const t = (id: string, remoteId: string, produitId: string): r.Touche => ({ id, nom: id, type: 'item', relie: true, produitId, remoteId });
    const touches = [t('t1', 'A8FI3-862584', ROULOT), t('t2', 'A8FI3-863826', ROULOT), t('t3', 'JU0BI-1', STJACK), t('t4', 'X-sans', 'p-x')];
    const enMenu = r.lireVentesCaisse([ligneCaisse('A8FI3-862584', 'Salé 4 - 75', 4, 1, 1.15, 'Menu 75 - sans viande'), ...caisseBrute]);
    expect([...r.produitsEnMenuSeulement(enMenu, touches)]).toEqual([ROULOT]);   // STJACK vendu à la carte, p-x pas vendu
    expect(r.urgencesDuMatin(vente(), [], null, [], r.produitsEnMenuSeulement(enMenu, touches)).map(x => x.genre)).toEqual([]);
    const aussiCarte = r.lireVentesCaisse([ligneCaisse('A8FI3-862584', 'Salé 4 - 75', 4, 1, 1.15, 'Menu 75'), ligneCaisse('A8FI3-863826', 'Risotto', 4, 1, 22)]);
    expect([...r.produitsEnMenuSeulement(aussiCarte, touches)]).toEqual([]);
    expect(r.urgencesDuMatin(vente(), [], null, []).map(x => x.genre)).toEqual(['cout']);   // sans L'Addition : inchangé
  });
  it('vendus sans lien : rien pour une touche masquée (Be water, retirée des emails), ni dans le total', () => {
    const s = r.venduesSansLien(r.lireVentesCaisse(caisseBrute), new Set(['UDA4A-51937']), new Set(['UDA4A-606012']));
    expect(s.map(x => x.id)).toEqual(['JU0BI-1']);
  });
  it('email du matin : pas le montant encaissé de la veille', () => {
    const s = r.venduesSansLien(r.lireVentesCaisse(caisseBrute), new Set(['UDA4A-51937']));
    expect(texteSeul(r.emailMatinHtml(vente(), null, [], false, [], { sansLien: s, dejaSignales: [] }))).not.toMatch(/encaiss/i);
    expect(texteSeul(r.emailMatinHtml(vente(), null, r.urgencesDuMatin(vente(), [], null), false, [], null))).not.toMatch(/encaiss/i);
  });
  it('urgences : une par produit vendu sans lien (au lieu du montant global), une seule fois chacune', () => {
    const s = r.venduesSansLien(r.lireVentesCaisse(caisseBrute), new Set(['UDA4A-51937']));
    const u = r.urgencesDuMatin(vente(), [], null, s);
    expect(u.map(x => x.empreinte)).toEqual(['vendu:JU0BI-1', 'vendu:UDA4A-606012', 'cout:' + ROULOT]);
    expect(u[0]).toMatchObject({ genre: 'vendu', titre: 'Vendu sans déstockage : V. Saint-Joseph 2025', montant: 129 });
    expect(espaces(u[0]?.detail ?? '')).toContain('3 vendus le 5 décembre pour 129,00 € TTC');
    expect(r.aEnvoyer(u, new Set(['vendu:UDA4A-606012'])).map(x => x.empreinte)).not.toContain('vendu:UDA4A-606012');
    expect(r.urgencesDuMatin(vente(), [], null, []).map(x => x.genre)).toEqual(['cout']);
  });
  it('email : le total et chaque produit en clair, les produits déjà signalés en gris', () => {
    const s = r.venduesSansLien(r.lireVentesCaisse(caisseBrute), new Set(['UDA4A-51937']));
    const u = r.aEnvoyer(r.urgencesDuMatin(vente(), [], null, s), new Set(['vendu:UDA4A-606012']));
    const t = texteSeul(r.emailMatinHtml(vente(), null, u, false, [], { sansLien: s, dejaSignales: s.filter(x => x.id === 'UDA4A-606012') }));
    expect(t).toContain('189,00 € vendus sans déstockage le 5 décembre');
    expect(t).toContain('Vendu sans déstockage : V. Saint-Joseph 2025');
    expect(t).toContain('Déjà signalés, toujours sans lien');
    expect(t).toContain('Be water pétillante : 20 vendus, 60,00 €');
    expect(t).not.toContain('touches marquées ignorées dans Yokitup (Yokitup ne les distingue pas)');
    const rien = texteSeul(r.emailMatinHtml(vente(), null, [], false, [], { sansLien: [], dejaSignales: [] }));
    expect(rien).toContain('Tout ce qui a été vendu le 5 décembre est relié à Yokitup');
  });
  it('L\'Addition illisible : montant d\'après Yokitup seul, et le dit', () => {
    const t = texteSeul(r.emailMatinHtml(vente(), null, r.urgencesDuMatin(vente(), [], null), false, [], null));
    expect(t).toContain('354,00 € vendus sans déstockage le 5 décembre');
    expect(t).toContain('L\'Addition n\'a pas pu être lue');
  });
});
