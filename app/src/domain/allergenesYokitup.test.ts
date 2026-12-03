import { describe, expect, it } from 'vitest';
import { ALLERGENES } from './allergenes';
import { ALLERGENES_HUB, calculateurAllergenes, lirePresence, nomHub } from '../../../supabase/functions/yokitup/allergenes';
import { ecartsAllergenes } from './allergenesYokitup';
import type { Fiche } from './types';

describe('allergènes Yokitup (fonction « yokitup »)', () => {
  it('même liste que l\'app', () => { expect(ALLERGENES_HUB).toEqual([...ALLERGENES]); });

  it('noms Yokitup ramenés à ceux du Hub', () => {
    expect(['Lait', 'Œufs', 'Poissons', 'Crustacés', 'Mollusques', 'Fruits à coque', 'Arachides', 'Céréales contenant du gluten',
      'Anhydride sulfureux et sulfites', 'Graines de sésame', 'Soja', 'Céleri', 'Moutarde'].map(nomHub))
      .toEqual(['Lactose', 'Œuf', 'Poisson', 'Crustacé', 'Mollusque', 'Fruit à coque', 'Arachide', 'Gluten', 'Sulfites', 'Sésame', 'Soja', 'Céleri', 'Moutarde']);
    expect(nomHub('Lupin')).toBe('Lupin');
  });

  it('niveau « may_contain » = trace ; « contains », absent ou inconnu = allergène ; allergène inconnu ignoré', () => {
    const noms = new Map([['a1', 'Lait']]);
    expect(lirePresence({ product_id: 'p', allergen_id: 'a1', severity: 'contains' }, noms)).toEqual({ produit: 'p', allergene: 'Lactose', trace: false });
    expect(lirePresence({ product_id: 'p', allergen_id: 'a1', severity: 'may_contain' }, noms)?.trace).toBe(true);
    expect(lirePresence({ product_id: 'p', allergen_id: 'a1' }, noms)?.trace).toBe(false);
    expect(lirePresence({ product_id: 'p', allergen_id: 'a1', severity: 'present' }, noms)?.trace).toBe(false);
    expect(lirePresence({ product_id: 'p', allergen_id: 'zz', severity: 'contains' }, noms)).toBeNull();
  });

  it('recette = ses ingrédients, sous-recettes comprises (BROCAMOLE hérite du Philadelphia)', () => {
    const calcul = calculateurAllergenes(
      [{ produit: 'philadelphia', allergene: 'Lactose', trace: false }, { produit: 'sardine', allergene: 'Poisson', trace: false },
        { produit: 'pain', allergene: 'Gluten', trace: false }, { produit: 'pain', allergene: 'Sésame', trace: true },
        { produit: 'huile', allergene: 'Lactose', trace: true }],
      new Map([['flatbread', ['brocamole', 'sardine', 'pain']], ['brocamole', ['philadelphia', 'condiment']], ['condiment', ['huile', 'citron']]]));
    expect(calcul('brocamole')).toEqual({ allergenes: ['Lactose'], traces: [] });   // trace de Lactose déjà « contient »
    expect(calcul('condiment')).toEqual({ allergenes: [], traces: ['Lactose'] });
    expect(calcul('flatbread')).toEqual({ allergenes: ['Gluten', 'Poisson', 'Lactose'], traces: ['Sésame'] });
    expect(calcul('citron')).toEqual({ allergenes: [], traces: [] });
  });

  it('recette qui se contient elle-même : pas de boucle', () => {
    const calcul = calculateurAllergenes([{ produit: 'x', allergene: 'Œuf', trace: false }], new Map([['a', ['b', 'x']], ['b', ['a']]]));
    expect(calcul('a').allergenes).toEqual(['Œuf']);
  });
});

describe('fiches techniques comparées à Yokitup', () => {
  const fiche = (id: string, nom: string, allergenes: string[]): Fiche => ({ id, nom, categorie: '', quantite_nette: '', conditionnement: [], allergenes, ingredients: [], process: [] });
  const yk = (nom: string, allergenes: string[], traces: string[] = []) => ({ id: nom, nom, allergenes, traces });

  it('allergène de Yokitup absent de la fiche, allergène en plus, traces et fiches sans recette Yokitup', () => {
    const e = ecartsAllergenes(
      [fiche('1', 'BROCAMOLE', []), fiche('2', 'Crème herbes noire', ['Lactose']), fiche('3', 'PIZZA SOUFFLÉE', ['Gluten', 'Mollusque']),
        fiche('4', 'SANS YOKITUP', []), fiche('5', 'CONDIMENT', ['Sésame'])],
      [yk('BROCAMOLE', ['Lactose']), yk('CRÈME HERBES NOIRE', ['Lactose']), yk('PIZZA SOUFFLEE', ['Gluten']), yk('CONDIMENT', [], ['Sésame'])]);
    expect(e.map(x => [x.fiche.nom, x.manquants, x.enPlus])).toEqual([
      ['BROCAMOLE', ['Lactose'], []],
      ['PIZZA SOUFFLÉE', [], ['Mollusque']],
    ]);
  });
});
