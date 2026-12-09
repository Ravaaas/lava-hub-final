// Événement extérieur : fiche de fonction (éléments à emporter), et même résultat dans la fonction du lundi (mêmes règles, lues dans le fichier partagé).
import { describe, expect, it } from 'vitest';
import { aEmporter, lignesMateriel, portionDuMenu, totalElement } from './evenement';
import { erreurGroupe, groupesEnConflit } from './groupes';
import type { Fiche, FicheRecette, Groupe, Niveau } from './types';
import * as srv from '../../../supabase/functions/recap-groupes/domaine';

const recettes = [{ id: 'v', nom: 'VOLAILLE', allergenes: '', sous_recettes: [{ id: 's', grammage: '20G', grammage_menu: '15G' }, { text: 'Cuisse', grammage: '100g' }, { text: 'Pain', grammage: '1PCE' }, { text: 'Herbes', grammage: '' }] }];
const fichesLignes = [{ id: 's', nom: 'SAUCE POULETTE', ingredients: [] }];
// lignes écrites comme en base (portion Menu : « grammage_menu ») et lues par le lecteur partagé ; l'app y ajoute le statut
const frs: FicheRecette[] = recettes.map(r => ({ ...srv.lireFicheRecette(r), statut: 'carte' }));
const fiches = fichesLignes.map(l => ({ ...l, categorie: '', quantite_nette: '', conditionnement: [], allergenes: [], process: [] })) as unknown as Fiche[];
const niveaux: Niveau[] = [
  { nom: 'Plat', plats: [{ frId: 'v', qte: null }] },
  { nom: 'Pièces', plats: [{ frId: 'v', qte: 20 }, { texte: 'Gougères', qte: 80 }] },
];

describe('fiche de fonction', () => {
  it('total d\'un élément : marge de 10 % arrondie au-dessus, unités converties, illisible ou vide signalé', () => {
    expect(totalElement('100G', 40)).toBe('4,4 kg');
    expect(totalElement('60G', 24)).toBe('1,59 kg');
    expect(totalElement('20 gr', 40)).toBe('880 g');
    expect(totalElement('100G', 10)).toBe('1,1 kg');
    expect(totalElement('0,5G', 3)).toBe('2 g');
    expect(totalElement('1PCE', 24)).toBe('27 pce');
    expect(totalElement('1PCE', 40)).toBe('44 pce');
    expect(totalElement('5 cl', 40)).toBe('2,2 L');
    expect(totalElement('0,2kg', 3)).toBe('0,66 kg');
    expect(totalElement('110', 4)).toBe('484');
    expect(totalElement('3 FEUILLES', 10)).toBe('33 FEUILLES');
    expect(totalElement('1PCE (60G)', 4)).toBe('5 × 1PCE (60G)');
    expect(totalElement('pm', 4)).toBe('pm');
    expect(totalElement('', 4)).toBe('à définir');
    expect(totalElement('10G', null)).toBe('—');
  });

  it('plats à emporter : un plat revenu deux fois est additionné, seul dans son temps = une portion par personne', () => {
    const [v, g] = aEmporter(niveaux, frs, fiches, 40, 'carte');
    expect(v).toMatchObject({ nom: 'VOLAILLE', portions: 60, fiche: true, portionMenu: false });
    expect(v?.elements).toEqual([
      { nom: 'SAUCE POULETTE', parPortion: '20G', total: '1,32 kg' },
      { nom: 'Cuisse', parPortion: '100g', total: '6,6 kg' },
      { nom: 'Pain', parPortion: '1PCE', total: '66 pce' },
      { nom: 'Herbes', parPortion: '', total: 'à définir' },
    ]);
    expect(g).toMatchObject({ nom: 'Gougères', portions: 80, fiche: false, elements: [] });
    expect(aEmporter(niveaux, frs, fiches, 40, 'menu')[0]).toMatchObject({ portionMenu: true, elements: expect.arrayContaining([{ nom: 'SAUCE POULETTE', parPortion: '15G', total: '990 g' }]) as unknown });
    expect([portionDuMenu(undefined), portionDuMenu({ nom: 'Carte du soir' }), portionDuMenu({ nom: '3 temps' })]).toEqual(['carte', 'carte', 'menu']);
    expect(lignesMateriel('- 2 plaques\n\n• 40 assiettes\n  Glacière ')).toEqual(['2 plaques', '40 assiettes', 'Glacière']);
  });

  it('plat adapté « sans anchois » : pas de tableau, ses portions s\'ajoutent au plat de base sauf pour la mayonnaise aux anchois', () => {
    const t = [{ id: 't', nom: 'TARTARE', allergenes: '', sous_recettes: [{ id: 'm', grammage: '15G' }, { text: 'Cebette', grammage: '10G' }] }];
    const fl = [{ id: 'm', nom: 'MAYO GARUM', ingredients: [{ nom: 'Anchois', quantite: '1', unite: 'g' }] }];
    const fr2 = t.map(r => ({ id: r.id, nom: r.nom, statut: 'carte', allergenes: [], elements: r.sous_recettes.map(({ id, text, ...g }: { id?: string; text?: string; grammage: string }) => (id ? { type: 'fiche', id, ...g } : { type: 'libre', texte: text, ...g })) })) as unknown as FicheRecette[];
    const f2 = fl.map(l => ({ ...l, categorie: '', quantite_nette: '', conditionnement: [], allergenes: [], process: [] })) as unknown as Fiche[];
    const n2: Niveau[] = [{ nom: 'Plat', plats: [{ frId: 't', qte: 23 }, { texte: 'Tartare de veau sans anchois', qte: 1, remplace: 't' }] }];
    const res = aEmporter(n2, fr2, f2, 24, 'carte');
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ nom: 'TARTARE', portions: 24, elements: [{ nom: 'MAYO GARUM', total: '380 g' }, { nom: 'Cebette', total: '264 g' }] });
    const bruts = n2.map(n => ({ nom: n.nom, plats: n.plats.map(p => ('texte' in p ? { text: p.texte, qte: p.qte, remplace: p.remplace } : p)) }));
    const g = srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-11', pax: 24, exterieur: true, niveaux: bruts });
    expect(srv.construireFiche(g, [], t.map(srv.lireFicheRecette), fl.map(srv.lireFiche)).emporter).toEqual(res);
  });

  it('plat adapté écrit dans le même temps sans lien ⇄ : reconnu par son nom, sinon il garde son tableau', () => {
    const t = [
      { id: 't', nom: 'TARTARE DE VEAU, GARUM ANCHOIS, CACAHUÈTE', allergenes: '', sous_recettes: [{ id: 'm', grammage: '15G' }, { text: 'Cebette', grammage: '10G' }] },
      { id: 'b', nom: 'BETTERAVE, OIGNON', allergenes: '', sous_recettes: [{ text: 'Betterave', grammage: '100G' }] },
    ];
    const fl = [{ id: 'm', nom: 'MAYONNAISE GARUM ANCHOIS', ingredients: [{ nom: 'Moutarde', quantite: '1', unite: 'g' }] }];
    const fr2 = t.map(r => ({ id: r.id, nom: r.nom, statut: 'carte', allergenes: [], elements: r.sous_recettes.map(({ id, text, ...g }: { id?: string; text?: string; grammage: string }) => (id ? { type: 'fiche', id, ...g } : { type: 'libre', texte: text, ...g })) })) as unknown as FicheRecette[];
    const f2 = fl.map(l => ({ ...l, categorie: '', quantite_nette: '', conditionnement: [], allergenes: [], process: [] })) as unknown as Fiche[];
    const n2: Niveau[] = [
      // comme saisi dans l'app : plat écrit à la main et relié à une personne, sans « à la place de »
      { nom: 'Salé 2', plats: [{ frId: 't', qte: 23 }, { texte: 'TARTARE DE VEAU SANS ANCHOIS', qte: 1, pour: ['x'] }] },
      { nom: 'Salé 3', plats: [{ texte: 'Risotto épeautre, champignons, siphon céleri café', qte: 23 }, { texte: 'RISOTTO SANS SIPHON CAFÉ', qte: 1 }] },
      // rien d'écrit avant « sans » : le seul autre plat du temps
      { nom: 'Dessert', plats: [{ texte: 'Baba au rhum', qte: 23 }, { texte: 'Sans alcool', qte: 1 }] },
      // autre plat (son nom n'est pas celui du plat du temps) : il garde son tableau
      { nom: 'Salé 4', plats: [{ frId: 'b', qte: 20 }, { texte: 'Assiette végétale sans oignon', qte: 4 }] },
      // deux plats possibles : pas de choix au hasard
      { nom: 'Tartes', plats: [{ texte: 'Tarte citron', qte: 10 }, { texte: 'Tarte chocolat', qte: 10 }, { texte: 'Tarte sans noisette', qte: 2 }, { texte: 'Sans gluten', qte: 2 }] },
    ];
    const res = aEmporter(n2, fr2, f2, 24, 'carte');
    expect(res.map(r => [r.nom, r.portions])).toEqual([
      ['TARTARE DE VEAU, GARUM ANCHOIS, CACAHUÈTE', 24], ['Risotto épeautre, champignons, siphon céleri café', 24], ['Baba au rhum', 24],
      ['BETTERAVE, OIGNON', 20], ['Assiette végétale sans oignon', 4],
      ['Tarte citron', 10], ['Tarte chocolat', 10], ['Tarte sans noisette', 2], ['Sans gluten', 2],
    ]);
    // la mayonnaise aux anchois n'est comptée que pour les 23 tartares servis tels quels
    expect(res[0]?.elements).toEqual([{ nom: 'MAYONNAISE GARUM ANCHOIS', parPortion: '15G', total: '380 g' }, { nom: 'Cebette', parPortion: '10G', total: '264 g' }]);
    const bruts = n2.map(n => ({ nom: n.nom, plats: n.plats.map(p => ('texte' in p ? { text: p.texte, qte: p.qte, pour: p.pour } : p)) }));
    const g = srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-11', pax: 24, exterieur: true, niveaux: bruts, profils: [{ id: 'x', nb: 1, allergenes: ['Anchois'], regimes: [] }] });
    expect(srv.construireFiche(g, [], t.map(srv.lireFicheRecette), fl.map(srv.lireFiche)).emporter).toEqual(res);
  });

  it('plat adapté : ce qu\'il exclut est retrouvé même si l\'élément porte un nom plus long (« sans siphon café » et SIPHON CÉLERI CAFÉ)', () => {
    const t = [{ id: 'r', nom: 'RISOTTO ÉPEAUTRE, CHAMPIGNONS', allergenes: '', sous_recettes: [{ text: 'Épeautre', grammage: '80G' }, { id: 's', grammage: '20G' }, { text: 'Huile olive', grammage: '5G' }] }];
    const fl = [{ id: 's', nom: 'SIPHON CÉLERI CAFÉ', ingredients: [{ nom: 'Céleri', quantite: '1', unite: 'kg' }, { nom: 'Café', quantite: '10', unite: 'g' }] }];
    const fr2 = t.map(r => ({ id: r.id, nom: r.nom, statut: 'carte', allergenes: [], elements: r.sous_recettes.map(({ id, text, ...g }: { id?: string; text?: string; grammage: string }) => (id ? { type: 'fiche', id, ...g } : { type: 'libre', texte: text, ...g })) })) as unknown as FicheRecette[];
    const f2 = fl.map(l => ({ ...l, categorie: '', quantite_nette: '', conditionnement: [], allergenes: [], process: [] })) as unknown as Fiche[];
    const n2: Niveau[] = [{ nom: 'Salé 3', plats: [{ frId: 'r', qte: 22 }, { texte: 'RISOTTO SANS SIPHON CAFÉ', qte: 1 }, { texte: 'Risotto sans huile d\'olive', qte: 1 }] }];
    const res = aEmporter(n2, fr2, f2, 24, 'carte');
    expect(res).toHaveLength(1);
    // épeautre pour 24, siphon pour 23 (22 + celui sans huile), huile pour 23 (22 + celui sans siphon)
    expect(res[0]).toMatchObject({ nom: 'RISOTTO ÉPEAUTRE, CHAMPIGNONS', portions: 24, elements: [{ nom: 'Épeautre', total: '2,12 kg' }, { nom: 'SIPHON CÉLERI CAFÉ', total: '506 g' }, { nom: 'Huile olive', total: '127 g' }] });
    const bruts = n2.map(n => ({ nom: n.nom, plats: n.plats.map(p => ('texte' in p ? { text: p.texte, qte: p.qte } : p)) }));
    const g = srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-11', pax: 24, exterieur: true, niveaux: bruts });
    expect(srv.construireFiche(g, [], t.map(srv.lireFicheRecette), fl.map(srv.lireFiche)).emporter).toEqual(res);
  });

  it('plats adaptés reliés à des personnes (sans « remplace », « ss » pour « sans ») : pas de tableau, quantités corrigées', () => {
    const event = { id: 'e1', pour: '1 pièce', allergenes: [], traces: [], elements: [{ nom: 'CONDIMENT PIMENT BIQUINOH', grammage: '7 g' }, { nom: 'BEURRE', grammage: '10 g' }, { nom: 'SIPHON CELERI CAFÉ', grammage: '30 g' }] };
    const n3: Niveau[] = [{ nom: 'Salé 3', plats: [{ texte: 'RISOTTO (EVENT)', qte: 22, event }, { texte: '1 RISOTTO SS BIQUINHO', qte: 1, pour: ['a'] }, { texte: 'RISOTTO SS BIQUINHO ET SIPHON CAFÉ', qte: 1, pour: ['b'] }] }];
    const res = aEmporter(n3, [], [], 24, 'carte');
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ portions: 24, elements: [{ total: '170 g' }, { total: '264 g' }, { total: '759 g' }] });
    const bruts = n3.map(n => ({ nom: n.nom, plats: n.plats.map(p => ('texte' in p ? { text: p.texte, qte: p.qte, pour: p.pour, event: p.event } : p)) }));
    const g = srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-11', pax: 24, exterieur: true, niveaux: bruts });
    expect(srv.construireFiche(g, [], [], []).emporter).toEqual(res);
  });

  it('pas de salle à réserver, et plusieurs portions par personne acceptées', () => {
    const o = { id: 'o', date: '2026-12-11', heure: '12:00', salle: '', exterieur: true } as Groupe;
    expect(groupesEnConflit({ date: '2026-12-11', heure: '12:30', salle: '', exterieur: true }, [o])).toEqual([]);
    expect(erreurGroupe({ nom: 'X', date: '2026-12-11', pax: 40, niveaux, exterieur: true })).toBeNull();
    expect(erreurGroupe({ nom: 'X', date: '2026-12-11', pax: 40, niveaux })).toContain('Nombre de plats');
  });

  it('email du lundi : même fiche de fonction que l\'app', () => {
    const bruts = niveaux.map(n => ({ nom: n.nom, plats: n.plats.map(p => ('texte' in p ? { text: p.texte, qte: p.qte } : p)) }));
    const g = srv.lireGroupe({ id: 'g', nom: 'Cocktail', date: '2026-12-11', pax: 40, exterieur: true, lieu: 'Mairie', materiel: '2 plaques\n40 assiettes', niveaux: bruts, reglement: 'acompte' });
    const f = srv.construireFiche(g, [], recettes.map(srv.lireFicheRecette), fichesLignes.map(srv.lireFiche));
    expect(f.emporter).toEqual(aEmporter(niveaux, frs, fiches, 40, 'carte'));
    expect(f).toMatchObject({ type: 'Fiche de fonction', materiel: ['2 plaques', '40 assiettes'], niveaux: [], vide: '', reglement: '' });
    expect(f.cles).toEqual(['vendredi 11 décembre 2026', '40 personnes', 'Événement extérieur', 'Mairie', 'Menu sur mesure']);
    // menu choisi : l'email prend les portions Menu, comme l'écran (il les ignorait : il lisait « grammageMenu » au lieu de « grammage_menu »)
    const menu = srv.construireFiche({ ...g, menu_id: 'm3' }, [{ id: 'm3', nom: '3 temps', services: [] }], recettes.map(srv.lireFicheRecette), fichesLignes.map(srv.lireFiche));
    expect(menu.emporter).toEqual(aEmporter(niveaux, frs, fiches, 40, 'menu'));
    expect(menu.emporter[0]).toMatchObject({ portionMenu: true, elements: expect.arrayContaining([{ nom: 'SAUCE POULETTE', parPortion: '15G', total: '990 g' }]) as unknown });
  });
});
