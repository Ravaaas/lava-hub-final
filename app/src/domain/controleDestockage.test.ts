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
const vente = () => r.lireVente(venteBrute, lignesBrutes, noms, '2026-12-05')!;
const touche = (id: string, type: 'item' | 'combo' | 'modifier', relie: boolean, nom = 'Touche ' + id): r.Touche => ({ id, nom, type, relie, produitId: relie ? 'p-' + id : null });
const espaces = (t: string) => t.replace(/[  ]/g, ' ');

describe('lecture des ventes Yokitup', () => {
  it('convertit les centimes en euros et lit les lignes avec le nom du produit', () => {
    const v = vente();
    expect(v.encaisseTtc).toBe(12341.5);
    expect(v.encaisseHt).toBe(11007.34);
    expect(v.enCours).toBe(false);
    const roulot = v.lignes.find(l => l.produitId === ROULOT)!;
    expect(roulot).toMatchObject({ produit: 'Liqueur Abricot - Roulot', ht: 17.5, ttc: 21, cout: 55, quantite: 1 });
  });
  it('écart du jour = encaissé − lignes reliées, au centime', () => {
    expect(r.ecartDuJour(vente())).toEqual({ relieTtc: 11987.5, ecartTtc: 354 });
  });
  it('sans vente ce jour-là : null ; entrée inattendue : ignorée sans erreur', () => {
    expect(r.lireVente(null, [], noms, '2026-12-05')).toBeNull();
    expect(r.lireVente({ date: '2026-12-04', amount_including_tax: '10' }, [], noms, '2026-12-05')).toBeNull();
    const v = r.lireVente(venteBrute, [null, 'x', { product_id: '' }, ...lignesBrutes], noms, '2026-12-05')!;
    expect(v.lignes).toHaveLength(5);
  });
  it('vente encore en cours d\'import (processing)', () => {
    expect(r.lireVente({ ...venteBrute, processing: true }, lignesBrutes, noms, '2026-12-05')!.enCours).toBe(true);
  });
  it('produit inconnu : nom vide mais ligne gardée', () => {
    const v = r.lireVente(venteBrute, [ligne('inconnu', 100, 110, 10)], noms, '2026-12-05')!;
    expect(v.lignes[0]!.produit).toBe('');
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
      { id: 'a', type: 'item', remote_name: 'V. Boudes', product_id: 'p1' },
      { id: 'b', type: 'item', remote_name: 'Fromage - Mariage', product_id: null },
      { id: 'c', type: 'combo', remote_name: 'Menu 49', product_id: null },
      { type: 'item', remote_name: 'sans id' }, null,
    ], new Set(['a']));
    expect(t).toEqual([
      { id: 'a', nom: 'V. Boudes', type: 'item', relie: true, produitId: 'p1' },
      { id: 'b', nom: 'Fromage - Mariage', type: 'item', relie: false, produitId: null },
      { id: 'c', nom: 'Menu 49', type: 'combo', relie: false, produitId: null },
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
