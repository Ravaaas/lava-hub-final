// Fiches des groupes envoyées chaque lundi par la fonction « recap-groupes ». Ses règles sont celles de l'app : un seul exemplaire,
// dans supabase/functions/recap-groupes/domaine.ts. Ces tests vérifient que des lignes écrites comme en base, lues par les lecteurs de la
// fonction, donnent les mêmes réponses que les objets de l'app, et ce que montre la fiche à dessiner (`construireFiche`).
import { describe, expect, it } from 'vitest';
import { alertesMenu, libelleServis, reperes, niveauxDuGroupe, platsCommandes } from './menus';
import { dateLongue, resumeProfils } from './groupes';
import type { Fiche, FicheRecette, Groupe, Menu, Niveau, Profil } from './types';
import * as srv from '../../../supabase/functions/recap-groupes/domaine';

const frsLignes = [
  { id: 'b', nom: 'BŒUF AXURIA', allergenes: 'Gluten', sous_recettes: [{ id: 'f1', grammage: '' }, { text: 'Purée de pomme de terre', grammage: '' }] },
  { id: 'd', nom: 'DESSERT', allergenes: ['Lactose'], sous_recettes: [{ id: 's', grammage: '' }] },
  { id: 'v', nom: 'VOLAILLE', allergenes: 'Céleri, Gluten', sous_recettes: [] },
];
const fichesLignes = [
  { id: 'f1', nom: 'JUS CURRY', ingredients: [{ nom: 'CURRY VERT' }, { nom: 'Base', ficheId: 's' }] },
  { id: 's', nom: 'SIROP', ingredients: [{ nom: 'Kiwis gold' }, { nom: 'Ail noir' }] },
];
const appFrs = frsLignes.map(l => ({ id: l.id, nom: l.nom, statut: 'carte', allergenes: srv.listeAllergenes(l.allergenes), elements: l.sous_recettes.map(e => ('id' in e ? { type: 'fiche', id: e.id, grammage: '' } : { type: 'libre', texte: e.text, grammage: '' })) })) as unknown as FicheRecette[];
const appFiches = fichesLignes.map(l => ({ ...l, categorie: '', quantite_nette: '', conditionnement: [], allergenes: [], process: [] })) as unknown as Fiche[];
const srvFrs = frsLignes.map(srv.lireFicheRecette);
const srvFiches = fichesLignes.map(srv.lireFiche);

const niveaux: Niveau[] = [
  { nom: 'Plat', plats: [{ frId: 'b', qte: 9 }, { texte: 'Bœuf sans tempura', qte: 2, remplace: 'b', pour: ['a'] }, { frId: 'v', qte: null }, { texte: 'Tarte kiwi', qte: null }] },
  { nom: 'Dessert', plats: [{ frId: 'd', qte: 11 }] },
];
// les mêmes niveaux tels qu'écrits en base : un plat libre s'y appelle « text »
const niveauxBruts = niveaux.map(n => ({ nom: n.nom, plats: n.plats.map(({ texte, ...p }: Record<string, unknown>) => (texte === undefined ? p : { ...p, text: texte })) }));
const profils: Profil[] = [
  { id: 'a', nb: 1, allergenes: ['Gluten'], regimes: ['Végétalien'] },
  { id: 'b', nb: 2, allergenes: ['Kiwi', 'Ail', 'Pomme de terre'], regimes: [] },
  { id: 'c', nb: 1, allergenes: ['curry'], regimes: [] },
];

describe('fiche groupe du lundi : mêmes règles que l\'app', () => {
  it('plats à adapter : allergènes, allergies libres cherchées dans les ingrédients, remplaçants', () => {
    expect(srv.alertesMenu(niveaux as never, profils, srvFrs, srvFiches)).toEqual(alertesMenu(niveaux, profils, appFrs, appFiches));
    expect(srv.alertesMenu(niveaux as never, profils, srvFrs, srvFiches).length).toBeGreaterThanOrEqual(2);   // le test compare bien quelque chose
    expect(srv.alertesMenu(niveaux as never, [{ nb: 1, allergenes: [], regimes: ['Halal'] }], srvFrs, srvFiches)).toEqual([]);
  });

  it('menu enfant : alertes, totaux, titre et personnes séparés des adultes', () => {
    const kids: Niveau[] = [{ nom: 'Plat', enfant: true, plats: [{ frId: 'v', qte: 2 }] }, { nom: 'Dessert', enfant: true, plats: [{ frId: 'd', qte: 3 }] }];
    const tous = [...niveaux, ...kids];
    const lignes: Profil[] = [...profils, { id: 'e', nb: 1, allergenes: ['Lactose'], regimes: [], enfant: true }];
    const app = alertesMenu(tous, lignes, appFrs, appFiches);
    expect(srv.alertesMenu(tous as never, lignes, srvFrs, srvFiches)).toEqual(app);
    // le dessert au lactose ne concerne que l'enfant : côté adultes, personne n'est allergique au lactose
    expect(app.filter(a => a.plat === 'DESSERT').map(a => [!!a.enfant, a.personnes, a.allergenes.includes('Lactose')])).toEqual([[false, 3, false], [true, 1, true]]);
    const g = srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-01', pax: 14, enfants: 3, profils: lignes, niveaux: [...niveauxBruts, ...kids] });
    const f = srv.construireFiche(g, [], srvFrs, srvFiches);
    expect(f.cles).toContain('14 personnes dont 3 enfants');
    expect(f.niveaux.map(n => n.section)).toEqual([undefined, undefined, 'Menu enfant · 3 enfants', undefined]);
    expect(f.niveaux.map(n => n.total)).toEqual(['11 / 11 pers.', '11 / 11 pers.', '2 / 3 enfants · il manque 1', '3 / 3 enfants']);
    expect(f.niveaux[3]?.plats[0]?.risques).toEqual(['Lactose × 1']);
    expect(f.niveaux[1]?.plats[0]?.risques).toEqual([]);
    expect(f.restrictions.map(r => r.qui)).toEqual(['1 pers.', 'A · 2 pers.', '1 pers.', '1 enfant']);
    expect(f.alertes.filter(a => a.plat === 'DESSERT')[1]?.texte).toMatch(/^ \(menu enfant\) — Lactose/);
  });

  it('une ligne de personnes partagée entre deux plats adaptés : chacun son nombre', () => {
    const partage: Niveau[] = [{ nom: 'Plat', plats: [{ frId: 'b', qte: 8 }, { texte: 'Risotto', qte: 2, remplace: 'b', pour: ['x'] }, { texte: 'Truite', qte: 5, remplace: 'b', pour: ['x'] }] }];
    const lignes: Profil[] = [{ id: 'x', nb: 7, allergenes: ['Gluten'], regimes: [] }];
    const f = srv.construireFiche(srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-01', pax: 15, profils: lignes, niveaux: partage.map(n => ({ nom: n.nom, plats: n.plats.map(({ texte, ...p }: Record<string, unknown>) => (texte === undefined ? p : { ...p, text: texte })) })) }), [], srvFrs, srvFiches);
    expect(f.niveaux[0]?.plats.map(p => p.servi)).toEqual(['', '2 gluten', '5 gluten']);
  });

  it('plat réservé par « Pour qui » : les autres personnes ne sont pas à adapter dessus', () => {
    const reserve: Niveau[] = [{ nom: 'Plat', plats: [{ texte: 'Volaille bien cuite', qte: 1, pour: ['f'] }, { texte: 'Volaille BBQ', qte: 7 }, { texte: 'Truite', qte: 7, remplace: 'Volaille BBQ', pour: ['x'] }] }];
    const lignes: Profil[] = [{ id: 'x', nb: 7, allergenes: [], regimes: ['Sans viande'] }, { id: 'f', nb: 1, allergenes: ['F enceinte'], regimes: [] }];
    const bruts = reserve.map(n => ({ nom: n.nom, plats: n.plats.map(({ texte, ...p }: Record<string, unknown>) => ({ ...p, text: texte })) }));
    const app = alertesMenu(reserve, lignes, appFrs, appFiches);
    expect(app.map(a => [a.plat, a.adapte])).toEqual([['Volaille BBQ', true]]);
    const g = srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-01', pax: 15, profils: lignes, niveaux: bruts });
    expect(srv.alertesMenu(g.niveaux, g.profils, srvFrs, srvFiches)).toEqual(app);
    expect(srv.construireFiche(g, [], srvFrs, srvFiches).alertes).toEqual([]);
    // même écriture pour le plat réservé et pour le plat adapté
    expect(srv.construireFiche(g, [], srvFrs, srvFiches).niveaux[0]?.plats.map(p => p.servi)).toEqual(['1 f enceinte', '', '7 sans viande']);
  });

  it('personne avec son propre plat, allergie au pluriel, vinaigre de cidre : mêmes réponses des deux côtés', () => {
    const t: Niveau[] = [{ nom: 'T', plats: [{ frId: 'b', qte: 10 }, { texte: 'Bœuf sans curry', qte: 1, pour: ['a'] }, { texte: 'Salade, vinaigre de cidre', qte: 1, pour: ['x'] }] }];
    const lignes: Profil[] = [{ id: 'a', nb: 1, allergenes: ['Kiwis', 'Curry'], regimes: [] }, { id: 'x', nb: 1, allergenes: [], regimes: ['Sans alcool'] }];
    const bruts = t.map(n => ({ nom: n.nom, plats: n.plats.map(({ texte, ...p }: Record<string, unknown>) => (texte === undefined ? p : { ...p, text: texte })) }));
    const g = srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-01', pax: 12, profils: lignes, niveaux: bruts });
    const app = alertesMenu(t, lignes, appFrs, appFiches, { pax: 12, enfants: 0 });
    expect(app).toEqual([]);
    expect(srv.alertesMenu(g.niveaux, g.profils, srvFrs, srvFiches, { pax: 12, enfants: 0 })).toEqual(app);
    expect(srv.construireFiche(g, [], srvFrs, srvFiches).alertes).toEqual([]);
    // sans effectif : le bœuf (kiwi au pluriel, curry) reste signalé, des deux côtés
    expect(srv.alertesMenu(g.niveaux, g.profils, srvFrs, srvFiches)).toEqual(alertesMenu(t, lignes, appFrs, appFiches));
    expect(alertesMenu(t, lignes, appFrs, appFiches)[0]?.allergenes).toEqual(['Kiwis', 'Curry']);
  });

  it('personne à plus de deux restrictions : « 1 pers. A » à la suite du plat, « A · 1 pers. » dans les restrictions', () => {
    const g = srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-01', pax: 12, profils: [{ id: 'a', nb: 1, allergenes: ['Tomate', 'Vinaigre', 'Agrume'], regimes: [] }],
      niveaux: [{ nom: 'T', plats: [{ text: 'Bœuf', qte: 11 }, { text: 'Assiette maison', qte: 1, pour: ['a'] }] }] });
    const f = srv.construireFiche(g, [], srvFrs, srvFiches);
    expect(f.niveaux[0]?.plats.map(p => p.servi)).toEqual(['', libelleServis(g.profils, reperes(g.profils))]);
    expect(f.niveaux[0]?.plats[1]?.servi).toBe('1 pers. A');
    expect(f.restrictions).toEqual([{ qui: 'A · 1 pers.', allergenes: ['Tomate', 'Vinaigre', 'Agrume'], regimes: [] }]);
  });

  it('plats servis : seuls les plats avec un nombre dès qu\'un nombre est saisi', () => {
    for (const n of niveaux) expect(srv.platsCommandes(n as never)).toEqual(platsCommandes(n));
    expect(srv.platsCommandes(niveaux[0] as never).map(p => ('texte' in p ? p.texte : p.frId))).toEqual(['b', 'Bœuf sans tempura']);
  });

  it('date longue en français, sans dépendre de la langue du serveur', () => {
    const jours = ['2026-12-01', '2026-11-29', '2027-01-04', '2026-08-15'];
    expect(jours.map(dateLongue)).toEqual(['mardi 1 décembre 2026', 'dimanche 29 novembre 2026', 'lundi 4 janvier 2027', 'samedi 15 août 2026']);
    // même écriture que celle du navigateur
    for (const d of jours) expect(dateLongue(d)).toBe(new Date(d + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    expect(dateLongue('bientôt')).toBe('bientôt');
    expect(srv.heureFr('19:15')).toBe('19h15');
  });

  it('niveaux d\'un groupe sans niveaux : ceux du menu choisi, temps fixes remis dans l\'ordre', () => {
    const brut = { id: 'm5', nom: '5 temps', services: [{ nom: 'Entrée', plats: [{ frId: 'b' }] }, { nom: 'Temps 3', plats: [{ text: 'X' }] }, { nom: 'Plat', plats: [{ frId: 'v' }] }] };
    const appMenu: Menu = { id: 'm5', nom: '5 temps', services: [{ nom: 'Entrée', plats: [{ frId: 'b' }] }, { nom: 'Temps 3', plats: [{ texte: 'X' }] }, { nom: 'Plat', plats: [{ frId: 'v' }] }] };
    const attendu = niveauxDuGroupe({ menu_id: 'm5', niveaux: [] } as unknown as Groupe, [appMenu]);
    const recu = srv.niveauxDuGroupe({ menu_id: 'm5', niveaux: [] } as never, [srv.lireMenu(brut)]);
    expect(attendu).toHaveLength(5);
    expect(recu.map(n => n.nom)).toEqual(attendu.map(n => n.nom));
    expect(recu.map(n => n.plats.length)).toEqual(attendu.map(n => n.plats.length));
  });

  it('lecture d\'une ligne de la table groupes : profils, anciennes colonnes texte, niveaux', () => {
    const neuf = srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-01', pax: 11, statut: 'brouillon', profils, niveaux: niveauxBruts, reglement: 'acompte' });
    expect(neuf.statut).toBe('brouillon');
    expect(neuf.profils.map(p => p.id)).toEqual(['a', 'b', 'c']);
    expect(neuf.niveaux).toEqual(niveaux);
    expect(srv.resumeProfils(profils)).toEqual(resumeProfils(profils));
    const ancien = srv.lireGroupe({ id: 'g', nom: 'X', date: '2026-12-01', pax: 8, allergenes: 'Gluten (2), Lactose', regimes: 'Végétarien', plats_sur_mesure: [{ frId: 'b' }, { text: 'Pain' }] });
    expect(ancien.statut).toBe('confirme');
    expect(ancien.profils).toEqual([
      { id: 'p1', nb: 2, allergenes: ['Gluten'], regimes: [] }, { id: 'p2', nb: 1, allergenes: ['Lactose'], regimes: [] }, { id: 'p3', nb: 1, allergenes: [], regimes: ['Végétarien'] }]);
    expect(ancien.niveaux).toEqual([{ nom: '', plats: [{ frId: 'b', qte: null }, { texte: 'Pain', qte: null }] }]);
  });

  it('fiche à dessiner : en-tête, plats numérotés, quantités, remplacement, personnes, restrictions, règlement', () => {
    const g = srv.lireGroupe({ id: 'g', nom: 'Élitiste', date: '2026-12-01', heure: '19:15', pax: 11, salle: 'Salon Basalte', menu_nom: '5 temps', profils, niveaux: niveauxBruts,
      referent: 'Elodie', reglement: 'empreinte', boissons: 'Eau', notes: 'RAS' });
    const f = srv.construireFiche(g, [], srvFrs, srvFiches);
    expect(f.cles).toEqual(['mardi 1 décembre 2026', '19h15', '11 personnes', 'Salon Basalte', 'Menu 5 temps']);
    expect(f.niveaux.map(n => n.nom)).toEqual(['Plat', 'Dessert']);
    expect(f.niveaux[0]?.total).toBe('11 / 11 pers.');
    expect(f.niveaux[0]?.plats.map(p => p.nom)).toEqual(['BŒUF AXURIA', 'Bœuf sans tempura']);
    expect(f.niveaux[0]?.plats.map(p => p.numero)).toEqual(['9', '2']);
    expect(f.niveaux[0]?.plats[1]).toMatchObject({ servi: '1 gluten · végétalien' });
    expect(f.niveaux[0]?.plats[0]?.risques).toEqual(['Gluten × 1']);
    // 4 personnes concernées (gluten, pomme de terre, curry) : le remplaçant prévu pour 2 ne suffit pas
    expect(f.alertes.find(a => a.plat === 'BŒUF AXURIA')).toMatchObject({ adapte: false, texte: expect.stringContaining('Bœuf sans tempura : pas assez pour 4 pers.') as unknown });
    // une seule personne concernée : adapté
    const adapte = srv.construireFiche({ ...g, profils: [profils[0] as Profil] }, [], srvFrs, srvFiches);
    // plat adapté : plus dans l'encadré (il est signalé sur sa ligne : « 1 gluten · végétalien »)
    expect(adapte.alertes.find(a => a.plat === 'BŒUF AXURIA')).toBeUndefined();
    expect(adapte.niveaux[0]?.plats[1]?.servi).toBe('1 gluten · végétalien');
    expect(f.restrictions).toHaveLength(3);
    expect(f).toMatchObject({ referent: 'Elodie', reglement: 'Empreinte bancaire', boissons: 'Eau', notes: 'RAS' });
    // sans nombres : plats numérotés d'un niveau à l'autre ; sans plats : message
    const sans = srv.construireFiche(srv.lireGroupe({ id: 'g', nom: 'Y', date: '2026-12-02', pax: 4, niveaux: [{ nom: 'A', plats: [{ text: 'P1' }, { text: 'P2' }] }, { nom: 'B', plats: [{ text: 'P3' }] }] }), [], srvFrs, srvFiches);
    expect(sans.niveaux.flatMap(n => n.plats.map(p => p.numero))).toEqual(['1', '2', '3']);
    expect(srv.construireFiche(srv.lireGroupe({ id: 'g', nom: 'Z', date: '2026-12-02', pax: 4 }), [], srvFrs, srvFiches).vide).toBe('Menu sur mesure — voir les notes.');
  });

  it('recette event de Yokitup : allergènes et traces, allergies libres dans ses ingrédients, fiche de fonction, mise à jour', () => {
    const langoustine = { id: 'yk1', pour: '1 pièce', allergenes: ['Crustacé'], traces: ['Gluten'], elements: [{ nom: 'LANGOUSTINE', grammage: '1 pièce' }, { nom: 'CRÈME HERBES', grammage: '15 g' }] };
    const broche = { id: 'yk2', pour: '95 kg', allergenes: ['Soja'], traces: [], elements: [{ nom: 'POULET', grammage: '60 kg' }] };
    const ev: Niveau[] = [{ nom: 'Pièces', plats: [{ texte: 'LANGOUSTINE TASTE OF PARIS', qte: 40, event: langoustine }, { texte: 'BROCHE LYON', qte: 1, event: broche }] }];
    const lignes: Profil[] = [{ id: 'a', nb: 2, allergenes: ['Gluten'], regimes: [] }, { id: 'b', nb: 1, allergenes: ['Herbes'], regimes: [] }];
    const bruts = ev.map(n => ({ nom: n.nom, plats: n.plats.map(({ texte, ...p }: Record<string, unknown>) => ({ ...p, text: texte })) }));
    const g = srv.lireGroupe({ id: 'g', nom: 'Taste', date: '2026-12-01', pax: 40, exterieur: true, profils: lignes, niveaux: bruts });
    expect(g.niveaux).toEqual(ev);
    const app = alertesMenu(ev, lignes, appFrs, appFiches);
    expect(srv.alertesMenu(g.niveaux, g.profils, srvFrs, srvFiches)).toEqual(app);
    // une trace de gluten écarte les personnes allergiques ; « herbes » trouvé dans ses ingrédients
    expect(app.map(a => [a.plat, a.allergenes, a.personnes])).toEqual([['LANGOUSTINE TASTE OF PARIS', ['Gluten', 'Herbes'], 3]]);
    const f = srv.construireFiche(g, [], srvFrs, srvFiches);
    expect(f.emporter.map(p => [p.nom, p.lot, p.elements.map(e => e.total)])).toEqual([['LANGOUSTINE TASTE OF PARIS', undefined, ['44 pce', '660 g']], ['BROCHE LYON', '95 kg', ['—']]]);
    // allergènes relus dans Yokitup : la recette a changé depuis qu'elle a été choisie
    const lu = srv.lireEvent({ id: 'yk1', nom: 'LANGOUSTINE TASTE OF PARIS', pour: '1 pièce', ingredients: [{ nom: 'LANGOUSTINE', quantite: '1', unite: 'pièce' }] }, new Map([['yk1', { allergenes: ['Crustacé', 'Lactose'], traces: [] }]]));
    expect(lu).toEqual({ id: 'yk1', nom: 'LANGOUSTINE TASTE OF PARIS', pour: '1 pièce', allergenes: ['Crustacé', 'Lactose'], traces: [], elements: [{ nom: 'LANGOUSTINE', grammage: '1 pièce' }] });
    const neufs = srv.niveauxAvecEvents(g.niveaux, lu ? [lu] : []);
    expect(srv.platAffiche(neufs[0]?.plats[0] as never, srvFrs, srvFiches).allergenes).toEqual(['Crustacé', 'Lactose']);
    expect(neufs[0]?.plats[1]).toEqual(g.niveaux[0]?.plats[1]);   // recette disparue de Yokitup : gardée telle quelle
  });

  it('semaine : lundi → dimanche', () => {
    expect(srv.lundiDe('2026-11-23')).toBe('2026-11-23');   // lundi
    expect(srv.lundiDe('2026-11-25')).toBe('2026-11-23');
    expect(srv.lundiDe('2026-11-29')).toBe('2026-11-23');   // dimanche
    expect(srv.lundiDe('2026-11-30')).toBe('2026-11-30');
    expect(srv.addDays('2026-11-23', 6)).toBe('2026-11-29');
    expect(srv.addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(srv.jourDeSemaine('2026-11-23')).toBe(1);
  });
});
