import { describe, expect, it } from 'vitest';
import { lireElement, lireGroupe, lireMenu } from '../../../supabase/functions/recap-groupes/domaine';
import { lireFiche } from './fiches';
import { ecrireElement } from './fichesRecette';
import { tableauTexte } from './lecture';

// Formats historiques réellement présents dans la base : ils doivent être lus sans erreur.
describe('lecture des données de la base', () => {
  it('fiche : allergènes en tableau, conditionnement JSON, ingrédient lié et brut/net', () => {
    const f = lireFiche({
      id: 'f3', nom: 'GANACHE', categorie: null, quantite_nette: null, conditionnement: '["Sac sous vide — 850 g"]', allergenes: ['Lactose', 'Soja'],
      ingredients: [{ nom: 'CROUSTILLANT', quantite: '400', unite: 'g', ficheId: 'f2' }, { nom: 'CAROTTE', quantite: '1000', unite: 'g', brut: true, quantite_net: '800' }, 'déchet', null],
      process: ['Fondre', 3, null], modifie_par: null, modifie_le: null,
    });
    expect(f.allergenes).toEqual(['Lactose', 'Soja']);
    expect(f.conditionnement).toEqual(['Sac sous vide — 850 g']);
    expect(f.categorie).toBe('');
    expect(f.ingredients[0]).toEqual({ nom: 'CROUSTILLANT', quantite: '400', unite: 'g', ficheId: 'f2' });
    expect(f.ingredients[1]).toEqual({ nom: 'CAROTTE', quantite: '1000', unite: 'g', brut: true, quantite_net: '800' });
    expect(f.ingredients[2]).toEqual({ nom: '', quantite: '', unite: 'g' });
    expect(f.process).toEqual(['Fondre', '3']);
  });
  it('conditionnement en texte simple (ancien format)', () => {
    expect(tableauTexte('Bocal')).toEqual(['Bocal']);
    expect(tableauTexte(null)).toEqual([]);
  });
  it('éléments de fiche recette : identifiant seul, lien, élément libre', () => {
    expect(lireElement('f1')).toEqual({ type: 'fiche', id: 'f1', grammage: '' });
    expect(lireElement({ id: 'f2', grammage: '20g' })).toEqual({ type: 'fiche', id: 'f2', grammage: '20g' });
    expect(lireElement({ text: 'Herbes', grammage: '' })).toEqual({ type: 'libre', texte: 'Herbes', grammage: '' });
    expect(lireElement({ id: 'f3', grammage: '90G', grammage_menu: '60G' })).toEqual({ type: 'fiche', id: 'f3', grammage: '90G', grammageMenu: '60G' });
    expect(ecrireElement({ type: 'fiche', id: 'f3', grammage: '90G', grammageMenu: '60G' })).toEqual({ id: 'f3', grammage: '90G', grammage_menu: '60G' });
    expect(ecrireElement({ type: 'libre', texte: 'Herbes', grammage: '2G' })).toEqual({ text: 'Herbes', grammage: '2G' });
    // allergènes cochés sur un élément écrit à la main : gardés tels quels, absents s'il n'y en a pas
    expect(lireElement({ text: 'Lieu jaune', grammage: '90G', allergenes: ['Poisson'] })).toEqual({ type: 'libre', texte: 'Lieu jaune', grammage: '90G', allergenes: ['Poisson'] });
    expect(ecrireElement({ type: 'libre', texte: 'Lieu jaune', grammage: '90G', allergenes: ['Poisson'] })).toEqual({ text: 'Lieu jaune', grammage: '90G', allergenes: ['Poisson'] });
    expect(ecrireElement({ type: 'libre', texte: 'Herbes', grammage: '', allergenes: [] })).toEqual({ text: 'Herbes', grammage: '' });
  });
  it('ancien menu (liste plate de plats) : un seul temps sans nom', () => {
    expect(lireMenu({ id: 'm', nom: 'Vieux', plats: [{ frId: 'r1' }, { text: 'Café' }, {}] }))
      .toEqual({ id: 'm', nom: 'Vieux', services: [{ nom: '', plats: [{ frId: 'r1' }, { texte: 'Café' }] }] });
  });
  it('groupe : règlement inconnu = rien reçu, montant en texte ou illisible, heure et menu absents', () => {
    const g = lireGroupe({ id: 'g', nom: 'X', date: '2026-12-01', pax: 8, reglement: 'acompte', montant: '300.50', menu_id: 'm1' });
    expect([g.reglement, g.montant, g.menu_id, g.statut]).toEqual(['acompte', 300.5, 'm1', 'confirme']);
    const vide = lireGroupe({ id: 'g', nom: 'X', date: '2026-12-01', pax: 8, reglement: 'cheque', montant: -1, heure: null, menu_id: null });
    expect([vide.reglement, vide.montant, vide.menu_id, vide.heure, vide.niveaux, vide.profils]).toEqual(['aucun', null, null, '', [], []]);
  });
  it('menu actuel', () => {
    expect(lireMenu({ id: 'm', nom: '3 temps', services: [{ nom: 'Temps 1', plats: [{ frId: 'r1' }] }] }).services[0])
      .toEqual({ nom: 'Temps 1', plats: [{ frId: 'r1' }] });
  });
});
