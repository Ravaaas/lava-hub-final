import { describe, expect, it } from 'vitest';
import { allergenesEvent, estUnitaire, eventsTries, grammageEvent, groupesAvecEvents, libellePour, niveauxAvecEvents, platEvent, type RecetteEvent } from './events';
import { platAffiche } from './menus';
import { aEmporter } from './evenement';
import type { Groupe, Niveau } from './types';

const ing = (nom: string, quantite: string, unite: string, allergenes: string[] = []) => ({ id: nom, nom, quantite, unite, sousRecette: false, allergenes, traces: [] });
const tacos: RecetteEvent = { id: 't', nom: 'TACOS PLEUROTES LYON', pour: '1 pièce', allergenes: ['Lactose'], traces: ['Gluten'],
  ingredients: [ing('PLEUROTE LYON', '50', 'g', ['Lactose']), ing('TORTILLAS LYON', '1', 'pièce'), ing('HUILE', '2.5', 'mL')] };
const broche: RecetteEvent = { id: 'b', nom: 'BROCHE LYON', pour: '95 kg', allergenes: ['Soja'], traces: [], ingredients: [ing('POULET', '60', 'kg')] };

describe('recettes event de Yokitup', () => {
  it('quantités, lot et tri', () => {
    expect(grammageEvent({ quantite: '2.5', unite: 'mL' })).toBe('2,5 mL');
    expect(grammageEvent({ quantite: '', unite: 'pm' })).toBe('pm');
    expect([estUnitaire('1 pièce'), estUnitaire('1.0 portion'), estUnitaire(''), estUnitaire('95 kg'), estUnitaire('10 pièce')]).toEqual([true, true, true, false, false]);
    expect(libellePour('95 kg')).toBe('Pour 95 kg');
    expect(libellePour('')).toBe('');
    expect(eventsTries([tacos, broche]).map(r => r.id)).toEqual(['b', 't']);
  });

  it('plat d\'un groupe : allergènes et traces suivent, ingrédients comme éléments', () => {
    const e = platEvent(tacos);
    expect(allergenesEvent(e)).toEqual(['Lactose', 'Gluten']);
    expect(platAffiche({ texte: tacos.nom, event: e }, [], [])).toEqual({ nom: 'TACOS PLEUROTES LYON', allergenes: ['Lactose', 'Gluten'], elements: ['PLEUROTE LYON', 'TORTILLAS LYON', 'HUILE'] });
    // plat libre ordinaire : rien de connu
    expect(platAffiche({ texte: 'Pain' }, [], []).allergenes).toEqual([]);
  });

  it('fiche de fonction : totaux à l\'unité, pas de totaux pour un lot', () => {
    const n: Niveau[] = [{ nom: 'Pièces', plats: [{ texte: tacos.nom, event: platEvent(tacos), qte: 100 }, { texte: broche.nom, event: platEvent(broche), qte: 1 }] }];
    const p = aEmporter(n, [], [], 100, 'carte');
    expect(p[0]).toMatchObject({ nom: 'TACOS PLEUROTES LYON', portions: 100, fiche: true, elements: [{ nom: 'PLEUROTE LYON', parPortion: '50 g', total: '5,5 kg' }, { parPortion: '1 pièce', total: '110 pce' }, { parPortion: '2,5 mL', total: '275 ml' }] });
    expect(p[0]?.lot).toBeUndefined();
    expect(p[1]).toMatchObject({ lot: '95 kg', elements: [{ nom: 'POULET', parPortion: '60 kg', total: '—' }] });
  });

  it('mise à jour d\'après Yokitup ; recette disparue gardée', () => {
    const ancien = { ...platEvent(tacos), allergenes: [], traces: [] };
    const g = { id: 'g', niveaux: [{ nom: 'A', plats: [{ texte: 'TACOS', event: ancien, qte: 2 }, { texte: 'X', event: { ...ancien, id: 'disparu' }, qte: null }, { frId: 'f', qte: 1 }] }] } as unknown as Groupe;
    const [maj] = groupesAvecEvents([g], [tacos]);
    const plats = maj?.niveaux[0]?.plats ?? [];
    expect(plats[0]).toMatchObject({ texte: 'TACOS', qte: 2, event: { allergenes: ['Lactose'], traces: ['Gluten'] } });
    expect(plats[1]).toBe(g.niveaux[0]?.plats[1]);
    expect(plats[2]).toEqual({ frId: 'f', qte: 1 });
    // aucune recette lue (table absente) : rien ne change
    expect(niveauxAvecEvents(g.niveaux, [])).toBe(g.niveaux);
  });
});
