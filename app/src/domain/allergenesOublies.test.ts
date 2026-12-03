import { describe, expect, it } from 'vitest';
import { oublisFiche, oublisFicheRecette } from './allergenesOublies';
import { contient } from './texte';
import type { Fiche, FicheRecette } from './types';

const fiche = (id: string, nom: string, ingredients: string[], allergenes: string[] = []): Fiche =>
  ({ id, nom, categorie: '', quantite_nette: '', conditionnement: [], allergenes, ingredients: ingredients.map(n => ({ nom: n, quantite: '1', unite: 'g' })), process: [] });
const trouves = (...ingredients: string[]) => oublisFiche(fiche('f', 'X', ingredients), []).map(o => o.allergene);

describe('recherche', () => {
  it('ne tient compte ni des accents, ni de la casse, ni de œ, ni du type d\'apostrophe', () => {
    expect(contient('GELÉE DASHI', 'gelee')).toBe(true);
    expect(contient('CREME BRULEE', 'crème brûlée')).toBe(true);
    expect(contient('ŒUF PARFAIT', 'oeuf')).toBe(true);
    expect(contient('JAUNE D’OEUF', "d'œuf")).toBe(true);
    expect(contient('HUILE CURRY', ' curry ')).toBe(true);
    expect(contient('HUILE CURRY', 'miel')).toBe(false);
  });
});

describe('allergènes peut-être oubliés', () => {
  it('lit les ingrédients et dit d\'où vient chaque allergène, dans l\'ordre de la liste', () => {
    expect(oublisFiche(fiche('f', 'MOELLEUX', ['PURÉE PATATE DOUCE', 'BEURRE NOISETTE', 'POUDRE AMANDE', 'OEUFS ENTIER (16P)']), [])).toEqual([
      { allergene: 'Œuf', source: 'OEUFS ENTIER (16P)' },
      { allergene: 'Lactose', source: 'BEURRE NOISETTE' },
      { allergene: 'Fruit à coque', source: 'POUDRE AMANDE' },
    ]);
  });
  it('ne signale pas un allergène déjà coché', () => {
    expect(oublisFiche(fiche('f', 'X', ['LAIT', 'OEUF'], ['Lactose']), []).map(o => o.allergene)).toEqual(['Œuf']);
  });
  it('reconnaît les principaux allergènes', () => {
    expect(trouves('FARINE T55')).toEqual(['Gluten']);
    expect(trouves('PANKO')).toEqual(['Gluten']);
    expect(trouves('HUILE LANGOUSTINE')).toEqual(['Crustacé']);
    expect(trouves('NUOC NAM')).toEqual(['Poisson']);
    expect(trouves('OEUF DE CABILLAUD FUME')).toEqual(['Poisson']);
    expect(trouves('SATAY')).toEqual(['Arachide']);
    expect(trouves('BEURRE MISO')).toEqual(['Soja', 'Lactose']);
    expect(trouves('NOIX DE PÉCAN')).toEqual(['Fruit à coque']);
    expect(trouves('CÉLERI RAVE')).toEqual(['Céleri']);
    expect(trouves('MOUTARDE DE DIJON')).toEqual(['Moutarde']);
    expect(trouves('HUILE DE SESAME')).toEqual(['Sésame']);
    expect(trouves('NOIX DE SAINT-JACQUES (NETTES)')).toEqual(['Mollusque']);
  });
  it('ne se trompe pas sur les faux amis', () => {
    for (const n of ['LAIT DE COCO', 'LAIT COCO', 'CRÈME DE NOIX DE COCO', 'CHAMPIGNON DE PARIS CRÈME', 'HARICOTS BEURRE CUIT', 'PÂTE DE CACAO', 'NOIX COCO RÂPÉ',
      'NOIX DE MUSCADE RAPE', 'FARINE MAÏS', 'FARINE DE RIZ', 'FARINE DE SARRASIN', 'SUCRE SEMOULE', 'CITRON CAVIAR', 'RÉDUCTION BÉARNAISE', 'PIMENT OEIL OISEAU',
      'VINAIGRE CIDRE', 'LAITUE', 'RIZ', 'MAÏZENA']) expect(trouves(n), n).toEqual([]);
    // le beurre noisette est du beurre bruni, pas de la noisette
    expect(trouves('BEURRE NOISETTE')).toEqual(['Lactose']);
  });
  it('reprend les allergènes d\'une fiche liée comme ingrédient', () => {
    const base = fiche('b', 'CROUSTILLANT', [], ['Gluten']);
    const f = fiche('f', 'GANACHE', []);
    f.ingredients = [{ nom: 'CROUSTILLANT', quantite: '1', unite: 'g', ficheId: 'b' }];
    expect(oublisFiche(f, [base, f])).toEqual([{ allergene: 'Gluten', source: 'CROUSTILLANT' }]);
  });
  it('fiche recette : éléments écrits à la main et fiches liées incomplètes, sauf allergène déjà affiché', () => {
    const cremeux = fiche('c', 'CRÉMEUX', ['LAIT', 'OEUFS']);
    const fr: FicheRecette = { id: 'r', nom: 'VANILLE', statut: 'carte', allergenes: ['Lactose'], elements: [
      { type: 'fiche', id: 'c', grammage: '' }, { type: 'libre', texte: 'Amandes torréfiées', grammage: '' }, { type: 'libre', texte: 'Magret sans moutarde', grammage: '' },
    ] };
    expect(oublisFicheRecette(fr, [cremeux])).toEqual([
      { allergene: 'Œuf', source: 'CRÉMEUX' },
      { allergene: 'Fruit à coque', source: 'Amandes torréfiées' },
    ]);
  });
});
