import { describe, expect, it } from 'vitest';
import { avecEffectifs, listeAllergenes, separerEffectifs, union } from './allergenes';
import { identifiantPour, profilsClasses, verifierMotDePasse, postesProposes, etatMembre } from './equipe';
import { diffFiche, lireConditionnement, quantiteAffichee, quantitePour } from './fiches';
import { aPortionMenu, allergenesDesElements, diffFicheRecette, elementsResolus, grammageDe } from './fichesRecette';
import { lignesJournal, libelleJour } from './journal';
import { alertesGroupe, alertesMenu, mangeursDe, restrictionsServies, libelleServis, reperes, estMenuEnfant, niveauxEnfant, propositionsPour, allergieSaisie, estAllergieLibre, libelleProfil, marquerNombresSaisis, repartirNombres, resteAAdapter, servirA, personnesDuPlat, platsCommandes, resumeAlertes, niveauxAEnregistrer, niveauxDuGroupe, niveauxDuMenu, platsDuMenu, servicesAffiches, servicesAEnregistrer, totalNiveau } from './menus';
import { deplacer, zoneCadree, dejaCadree, CADRAGE_CENTRE } from './photo';
import { contactsUniques, csvContacts, erreurGroupe, profilsAEnregistrer, profilsDepuisAnciens, resumeProfils, euros, groupesEnConflit, groupesFiltres, libelleMontant, libelleReglement, lireMontant, lireReglement, montantSaisi } from './groupes';
import { normNom } from './texte';
import { categorieProposee, chercherSuggestions, cleProduit, erreurPerte, nomCanonique, suggestionsPerte, uniteDeQuantite, produitDuNom, produitsDuCommentaire, propositionsDesCommentaires, joursSemaine, lireQuantite, lundi, parCategorie, peutSupprimerPerte, produitsFrequents, produitsPerteProposes, uniteProposee, joursAValider, quantiteFr, recapSemaine, type Perte, type ProduitPerso } from './pertesPerso';
import { scriptPrincipal } from './version';
import { comparer, grammageYk, libelleVersion, nbEcarts, normaliser, platsYokitup, portionDeVersion, proposerLiens, reprendreGrammages, ressemblance, trierRelies, compteRelies, versionDeReference, type RecetteYk } from './yokitup';
import type { Fiche, FicheRecette, Groupe, Membre, Menu, Niveau, Profil, ProfilConnexion, StatutFR } from './types';
import { fichesACompleter, groupesACompleter } from './aCompleter';

const fiche = (id: string, nom: string, allergenes: string[] = [], extra: Partial<Fiche> = {}): Fiche =>
  ({ id, nom, categorie: '', quantite_nette: '', conditionnement: [], allergenes, ingredients: [], process: [], ...extra });
const fr = (id: string, nom: string, extra: Partial<FicheRecette> = {}): FicheRecette =>
  ({ id, nom, statut: 'carte', allergenes: [], elements: [], ...extra });

describe('allergènes', () => {
  it('lit les deux formats de la base', () => {
    expect(listeAllergenes('Gluten, Lactose ')).toEqual(['Gluten', 'Lactose']);
    expect(listeAllergenes(['Lactose', ' Soja'])).toEqual(['Lactose', 'Soja']);
    expect(listeAllergenes(null)).toEqual([]);
    expect(listeAllergenes('')).toEqual([]);
  });
  it('union triée sans doublon', () => {
    expect(union([['Lactose', 'Céleri'], ['Céleri', 'Gluten']])).toEqual(['Céleri', 'Gluten', 'Lactose']);
  });
});

describe('équipe', () => {
  it('fabrique un identifiant sans accents, distinct des homonymes', () => {
    expect(identifiantPour('Zoé', 'Lefèvre', [])).toBe('zoe.lefevre@lava-hub.local');
    expect(identifiantPour('Julie', 'Martin', ['julie.martin@lava-hub.local'])).toBe('julie.martin2@lava-hub.local');
    expect(identifiantPour('Julie', 'Martin', ['julie.martin@lava-hub.local', 'julie.martin2@lava-hub.local'])).toBe('julie.martin3@lava-hub.local');
    expect(identifiantPour('!!', '', [])).toBe('');
  });
  it('classe les profils : Admin, puis hiérarchie, postes inconnus en dernier, puis par nom', () => {
    const p = (prenom: string, nom: string, poste: string): ProfilConnexion => ({ email: prenom, prenom, nom, poste, equipe: 'cuisine', premiereConnexion: false });
    const l = profilsClasses([p('Inès', 'Zola', 'Commis'), p('Hugo', 'Petit', 'Chef'), p('Marc', 'Blanc', 'Plongeur'), p('Alex', 'Ravasio', 'Admin'), p('Ana', 'Abel', 'Commis')], 'cuisine');
    expect(l.map(x => x.prenom)).toEqual(['Alex', 'Hugo', 'Ana', 'Inès', 'Marc']);
  });
  it('garde un ancien poste absent de la liste', () => {
    expect(postesProposes('salle', 'Sommelier')[0]).toBe('Sommelier');
    expect(postesProposes('salle', 'Directeur')).not.toContain('Chef');
  });
  it('mot de passe : 8 caractères et identiques', () => {
    expect(verifierMotDePasse('court', 'court')).toMatch(/8 caractères/);
    expect(verifierMotDePasse('assez-long', 'autre-chose')).toMatch(/différents/);
    expect(verifierMotDePasse('assez-long', 'assez-long')).toBeNull();
  });
  it('état affiché', () => {
    const m: Membre = { email: 'a', prenom: 'A', nom: 'B', poste: '', equipe: 'salle', role: 'salle', actif: true, compte_cree: false, code_activation: null };
    expect(etatMembre(m)).toBe('Pas encore connecté');
    // le code de première connexion se lit en deux groupes de 4, à donner à la personne
    expect(etatMembre({ ...m, code_activation: 'K7M29QXD' })).toBe('Pas encore connecté · code K7M2-9QXD');
    expect(etatMembre({ ...m, actif: false })).toBe('Désactivé');
    expect(etatMembre({ ...m, compte_cree: true })).toBe('');
  });
});

describe('fiches techniques', () => {
  it('multiplie les quantités au format français', () => {
    expect(quantitePour('500', 2)).toBe('1000');
    expect(quantitePour('1,5', 3)).toBe('4,5');
    expect(quantitePour('0.333', 1)).toBe('0,33');
    expect(quantitePour('une pincée', 2)).toBe('une pincée');
  });
  it('quantité brute ou nette', () => {
    const i = { nom: 'CAROTTE', quantite: '1000', unite: 'g', brut: true, quantite_net: '800' };
    expect(quantiteAffichee(i, 1, 'brut')).toBe('1000 g');
    expect(quantiteAffichee(i, 2, 'net')).toBe('1600 g');
    expect(quantiteAffichee({ ...i, unite: 'pm' }, 1, 'brut')).toBe('pm');
    expect(quantiteAffichee({ nom: 'SEL', quantite: '', unite: 'g' }, 1, 'brut')).toBe('—');
  });
  it('lit un conditionnement', () => {
    expect(lireConditionnement('Sac sous vide — 850 g')).toEqual({ type: 'Sac sous vide', quantite: '850 g' });
    expect(lireConditionnement('Bocal maison')).toEqual({ type: '', quantite: 'Bocal maison' });
  });
  it('décrit les changements pour le journal', () => {
    const avant = fiche('f1', 'VELOUTÉ', ['Lactose'], { quantite_nette: '2 kg', ingredients: [{ nom: 'CRÈME', quantite: '400', unite: 'g' }, { nom: 'SEL', quantite: '5', unite: 'g' }], process: ['a'] });
    const d = diffFiche(avant, { ...avant, quantite_nette: '3 kg', ingredients: [{ nom: 'Crème', quantite: '500', unite: 'g' }, { nom: 'POIVRE', quantite: '1', unite: 'g' }], process: ['a', 'b'] });
    expect(d).toEqual(['Quantité nette : 2 kg → 3 kg', 'Crème : 400 g → 500 g', '+ POIVRE', '− SEL', 'Process : 1 → 2 étape(s)']);
    expect(diffFiche(avant, { ...avant })).toEqual([]);
  });
  it('compare les noms sans accents ni casse', () => {
    expect(normNom('velouté curry ')).toBe(normNom('VELOUTE CURRY'));
  });
});

describe('fiches recette', () => {
  const fiches = [fiche('f1', 'VELOUTÉ', ['Lactose', 'Céleri']), fiche('f2', 'CROUSTILLANT', ['Gluten'])];
  it('calcule les allergènes depuis les fiches liées', () => {
    expect(allergenesDesElements([{ type: 'fiche', id: 'f1', grammage: '' }, { type: 'libre', texte: 'câpres', grammage: '' }, { type: 'fiche', id: 'f2', grammage: '' }], fiches))
      .toEqual(['Céleri', 'Gluten', 'Lactose']);
  });
  it('ajoute les allergènes des fiches liées dans les ingrédients, et ceux cochés sur un élément écrit à la main', () => {
    const jus = fiche('j', 'JUS', ['Soja']);
    const sauce = { ...fiche('s', 'SAUCE', ['Poisson']), ingredients: [{ nom: 'JUS', quantite: '1', unite: 'L', ficheId: 'j' }, { nom: 'SAUCE', quantite: '1', unite: 'L', ficheId: 's' }] };
    expect(allergenesDesElements([{ type: 'fiche', id: 's', grammage: '' }, { type: 'libre', texte: 'sésame noir', grammage: '', allergenes: ['Sésame'] }], [jus, sauce]))
      .toEqual(['Poisson', 'Sésame', 'Soja']);
  });
  it('écarte les liens cassés et les éléments vides', () => {
    const r = fr('r1', 'X', { elements: [{ type: 'fiche', id: 'supprimee', grammage: '' }, { type: 'libre', texte: ' ', grammage: '' }, { type: 'fiche', id: 'f2', grammage: '20g' }] });
    expect(elementsResolus(r, fiches).map(e => e.nom)).toEqual(['CROUSTILLANT']);
  });
  it('décrit les changements', () => {
    const avant = fr('r1', 'A', { elements: [{ type: 'fiche', id: 'f1', grammage: '80g' }] });
    expect(diffFicheRecette(avant, { nom: 'B', statut: 'partages', elements: [{ type: 'fiche', id: 'f1', grammage: '60g' }, { type: 'libre', texte: 'câpres', grammage: '' }] }, fiches))
      .toEqual(['Nom : A → B', 'Statut : Carte du soir → Partages', 'VELOUTÉ : 80g → 60g', '+ câpres']);
  });
});

describe('menus', () => {
  const frs = [fr('r1', 'CASSOLETTE', { allergenes: ['Gluten', 'Céleri'], elements: [{ type: 'libre', texte: 'Herbes', grammage: '' }] }), fr('r2', 'TARTE')];
  const noms = (m: Menu) => servicesAffiches(m).map(s => `${s.nom}:${s.plats.map(p => ('frId' in p ? p.frId : p.texte)).join('+')}`);
  it('Carte du soir d\'avant (Plat, Dessert) : chaque plat reste dans son temps', () => {
    expect(noms({ id: 'm', nom: 'Carte du soir', services: [{ nom: 'Plat', plats: [{ frId: 'r1' }] }, { nom: 'Dessert', plats: [{ frId: 'r2' }] }] }))
      .toEqual(['Partages:', 'Plat:r1', 'Dessert:r2']);
  });
  it('3 temps d\'avant (Entrée, Plat, Dessert) : repris dans l\'ordre en Temps 1, 2, 3', () => {
    expect(noms({ id: 'm', nom: '3 temps', services: [{ nom: 'Entrée', plats: [] }, { nom: 'Plat', plats: [{ frId: 'r1' }] }, { nom: 'Dessert', plats: [] }] }))
      .toEqual(['Temps 1:', 'Temps 2:r1', 'Temps 3:']);
  });
  it('menu libre inchangé', () => {
    const m = { id: 'm', nom: 'Lunch', services: [{ nom: 'Entrée', plats: [] }] };
    expect(servicesAffiches(m)).toBe(m.services);
  });
  it('plat : nom, allergènes, éléments ; plat supprimé signalé', () => {
    const p = platsDuMenu({ id: 'm', nom: 'X', services: [{ nom: '', plats: [{ frId: 'r1' }, { frId: 'disparu' }, { texte: 'Café' }] }] }, frs, []);
    expect(p).toEqual([{ nom: 'CASSOLETTE', allergenes: ['Gluten', 'Céleri'], elements: ['Herbes'] }, { nom: '(fiche supprimée)', allergenes: [], elements: [] }, { nom: 'Café', allergenes: [], elements: [] }]);
  });
  it('alerte un groupe allergique à un plat de son menu', () => {
    const menus: Menu[] = [{ id: 'm1', nom: 'Carte du soir', services: [{ nom: 'Plat', plats: [{ frId: 'r1' }, { frId: 'r2' }] }] }];
    const g = { profils: [{ nb: 2, allergenes: ['Gluten', 'Soja'], regimes: [] }], menu_id: 'm1', niveaux: [] } as unknown as Groupe;
    expect(alertesGroupe(g, menus, frs, [])).toEqual([{ plat: 'CASSOLETTE', allergenes: ['Gluten'], personnes: 2 }]);
    expect(alertesGroupe({ ...g, menu_id: null }, menus, frs, [])).toEqual([]);
  });
  it('nettoie avant enregistrement', () => {
    expect(servicesAEnregistrer([{ nom: ' Plat ', plats: [{ frId: 'r1' }, { frId: 'disparu' }, { texte: ' ' }] }, { nom: '', plats: [] }], frs))
      .toEqual([{ nom: 'Plat', plats: [{ frId: 'r1' }] }]);
  });
});

describe('journal', () => {
  it('fusionne les modifications rapprochées, garde l\'ordre', () => {
    const t = Date.UTC(2026, 8, 30, 12);
    const e = (ts: number, action = 'modification', ficheNom = 'VELOUTÉ', detail: string[] = []) => ({ ts, action, ficheNom, par: 'Alex', detail });
    const l = lignesJournal([{ date: '2026-09-01', titre: 'Maj', desc: '' }], [e(t, 'modification', 'VELOUTÉ', ['a']), e(t - 60e3, 'modification', 'VELOUTÉ', ['b']), e(t - 3600e3), e(t - 30e3, 'suppression')]);
    expect(l.map(x => (x.type === 'app' ? 'app' : `${x.action}×${x.nombre}`))).toEqual(['modification×1', 'suppression×1', 'modification×1', 'modification×1', 'app']);
    const l2 = lignesJournal([], [e(t, 'modification', 'V', ['a']), e(t - 60e3, 'modification', 'V', ['b'])]);
    expect(l2).toHaveLength(1);
    expect(l2[0]).toMatchObject({ nombre: 2, detail: ['a', 'b'] });
  });
  it('libellés des jours', () => {
    const now = new Date(2026, 8, 30, 10);
    expect(libelleJour(new Date(2026, 8, 30, 1), now)).toBe("Aujourd'hui");
    expect(libelleJour(new Date(2026, 8, 29, 23), now)).toBe('Hier');
  });
});

describe('photo', () => {
  it('portrait : garde la plus grande zone 16/10, centrée', () => {
    expect(zoneCadree(600, 900, CADRAGE_CENTRE)).toEqual([0, 262.5, 600, 375]);
  });
  it('zoom ×2 et cadrage en haut', () => {
    expect(zoneCadree(600, 900, { x: 50, y: 0, zoom: 2 })).toEqual([150, 0, 300, 187.5]);
  });
  it('glisser vers le haut descend le cadrage, borné', () => {
    expect(deplacer(CADRAGE_CENTRE, 0, -10000, 600, 900, 300).y).toBe(100);
    expect(deplacer(CADRAGE_CENTRE, 500, 0, 600, 900, 300).x).toBe(50);   // pas de marge horizontale
  });
  it('image déjà au format : pas recompressée', () => {
    expect(dejaCadree(1600, 1000, CADRAGE_CENTRE)).toBe(true);
    expect(dejaCadree(1600, 1000, { ...CADRAGE_CENTRE, zoom: 1.5 })).toBe(false);
  });
});

describe('groupes', () => {
  const g = (id: string, date: string) => ({ id, date } as Groupe);
  it('à venir (dont aujourd\'hui) puis passés du plus récent', () => {
    const l = [g('a', '2026-10-05'), g('b', '2026-09-30'), g('c', '2026-09-01'), g('d', '2026-09-20')];
    expect(groupesFiltres(l, 'avenir', '2026-09-30').map(x => x.id)).toEqual(['b', 'a']);
    expect(groupesFiltres(l, 'passes', '2026-09-30').map(x => x.id)).toEqual(['d', 'c']);
  });
  it('champs obligatoires', () => {
    expect(erreurGroupe({ nom: 'X', date: '2026-10-01', pax: 0 })).toMatch(/obligatoires/);
    expect(erreurGroupe({ nom: 'X', date: '2026-10-01', pax: 4 })).toBeNull();
    expect(erreurGroupe({ nom: 'X', date: '2026-10-01', pax: 12.5 })).toMatch(/entier/);
    expect(erreurGroupe({ nom: 'X', date: '2026-10-01', pax: 9999 })).toMatch(/entier/);
  });
  it('nombre de personnes par allergie : lu et réécrit sans perte', () => {
    const { noms, effectifs } = separerEffectifs(['Gluten (2)', 'Lactose']);
    expect(noms).toEqual(['Gluten', 'Lactose']);
    expect(effectifs).toEqual({ Gluten: 2 });
    expect(avecEffectifs(noms, effectifs)).toEqual(['Gluten (2)', 'Lactose']);
    expect(erreurGroupe({ nom: 'X', date: '2026-10-01', pax: 4, effectifs: { Gluten: 5 } })).toMatch(/entre 1 et 4/);
  });
  it('niveaux du groupe : les siens, sinon ceux du menu choisi ; ils alertent comme un menu', () => {
    const frs = [{ id: 'r1', nom: 'CASSOLETTE', allergenes: ['Gluten'], elements: [] }] as unknown as FicheRecette[];
    const menus: Menu[] = [{ id: 'm1', nom: 'Lunch', services: [{ nom: 'Entrée', plats: [{ frId: 'r1' }] }] }];
    const g = { menu_id: null, niveaux: [{ nom: 'Entrée', plats: [{ frId: 'r1', qte: 10 }, { texte: 'Pain maison', qte: null }] }], profils: [{ nb: 1, allergenes: ['Gluten'], regimes: [] }] } as unknown as Groupe;
    expect(niveauxDuGroupe(g, menus)).toBe(g.niveaux);
    expect(niveauxDuGroupe({ ...g, niveaux: [], menu_id: 'm1' }, menus)).toEqual([{ nom: 'Entrée', plats: [{ frId: 'r1', qte: null }] }]);
    expect(niveauxDuGroupe({ ...g, niveaux: [] }, menus)).toEqual([]);
    expect(alertesGroupe(g, [], frs, [])).toEqual([{ plat: 'CASSOLETTE', allergenes: ['Gluten'], personnes: 1 }]);
  });
  it('personnes servies avec un plat : lien par id, nettoyé si la ligne disparaît, plat gardé sur la fiche', () => {
    const profils = [{ id: 'a', nb: 1, allergenes: [], regimes: ['Végétalien'] }, { id: 'b', nb: 2, allergenes: ['Gluten'], regimes: [] }];
    const risotto = { texte: 'Risotto', qte: null, pour: ['a'] };
    const niveau = { nom: 'Plat', plats: [{ texte: 'Volaille', qte: 24 }, risotto, { texte: 'Autre', qte: null }] };
    expect(platsCommandes(niveau).map(p => ('texte' in p ? p.texte : ''))).toEqual(['Volaille', 'Risotto']);
    expect(personnesDuPlat(risotto, profils)).toEqual([profils[0]]);
    expect(libelleProfil(profils[1] as Profil)).toBe('Gluten');
    expect(personnesDuPlat({ texte: 'X', qte: null }, profils)).toEqual([]);
    expect(niveauxAEnregistrer([{ nom: 'P', plats: [{ texte: 'R', qte: 1, pour: ['a', 'zz'] }, { texte: 'S', qte: 1, pour: ['zz'] }] }], [], [profils[0] as Profil])).toEqual([{ nom: 'P', plats: [{ texte: 'R', qte: 1, pour: ['a'] }, { texte: 'S', qte: 1 }] }]);
  });
  it('nombres automatiques : plat seul = personnes sans conflit, plat adapté = personnes reliées, jamais sur un nombre tapé', () => {
    const profils = [{ id: 'v', nb: 1, allergenes: [], regimes: ['Sans viande'] }, { id: 'g', nb: 2, allergenes: ['Gluten'], regimes: [] }];
    const vide = { nom: 'Temps 1', plats: [{ texte: 'Tartare de veau', qte: null }] };
    const repartir = (n: Niveau, pax = 11) => repartirNombres([n], pax, profils, [], [])[0] as Niveau;
    expect(repartir(vide).plats[0]?.qte).toBe(10);
    expect(repartir(vide, 0).plats[0]?.qte).toBeNull();
    expect(repartir({ nom: '', plats: [{ texte: 'Tartare de veau', qte: 7, saisi: true }] }).plats[0]?.qte).toBe(7);
    // deux plats au choix : rien n'est deviné
    expect(repartir({ nom: '', plats: [{ texte: 'Tartare de veau', qte: null }, { texte: 'Salade', qte: null }] }).plats.map(p => p.qte)).toEqual([null, null]);
    expect(resteAAdapter(vide, vide.plats[0] as Niveau['plats'][number], profils, [], []).map(p => p.id)).toEqual(['v']);
    const servi = repartir(servirA(vide, 'Tartare de veau', ['v'], { texte: 'Betterave' }));
    expect(servi.plats).toEqual([{ texte: 'Tartare de veau', qte: 10 }, { texte: 'Betterave', qte: 1, remplace: 'Tartare de veau', pour: ['v'] }]);
    expect(totalNiveau(servi, 11)).toEqual({ total: 11, ecart: 0 });
    expect(resteAAdapter(servi, servi.plats[0] as Niveau['plats'][number], profils, [], [])).toEqual([]);
    // le même plat choisi pour d'autres personnes : une seule ligne
    expect(servirA(servi, 'Tartare de veau', ['g'], { texte: 'Betterave' }).plats.slice(1)).toMatchObject([{ pour: ['v', 'g'] }]);
    // groupe rouvert : seul un nombre différent du calcul est considéré comme tapé à la main
    expect(marquerNombresSaisis([servi], 11, profils, [], [])[0]?.plats.some(p => p.saisi)).toBe(false);
    expect(marquerNombresSaisis([{ nom: '', plats: [{ texte: 'Tartare de veau', qte: 6 }] }], 11, profils, [], [])[0]?.plats[0]?.saisi).toBe(true);
    expect(niveauxAEnregistrer([{ nom: 'P', plats: [{ texte: 'A', qte: 6, saisi: true }] }], [])).toEqual([{ nom: 'P', plats: [{ texte: 'A', qte: 6 }] }]);
  });
  it('brouillon : seuls nom et date exigés, plats sans nombre masqués sur la fiche', () => {
    const base = { nom: 'Cocktail', date: '2026-12-01', pax: 0 };
    expect(erreurGroupe(base)).toMatch(/obligatoires/);
    expect(erreurGroupe(base, true)).toBeNull();
    expect(erreurGroupe({ ...base, nom: ' ' }, true)).toMatch(/Nom et date/);
    expect(erreurGroupe({ ...base, pax: -2 }, true)).toMatch(/entier entre 1 et/);
    // sans nombre de personnes : aucune comparaison, mais les nombres restent des entiers
    expect(erreurGroupe({ ...base, profils: [{ nb: 30, allergenes: ['Gluten'], regimes: [] }], niveaux: [{ nom: 'P', plats: [{ texte: 'A', qte: 40 }] }] }, true)).toBeNull();
    expect(erreurGroupe({ ...base, niveaux: [{ nom: 'P', plats: [{ texte: 'A', qte: 1.5 }] }] }, true)).toMatch(/Nombre de plats/);
    expect(erreurGroupe({ ...base, pax: 10, niveaux: [{ nom: 'P', plats: [{ texte: 'A', qte: 40 }] }] }, true)).toMatch(/entre 1 et 10/);
    expect(totalNiveau({ nom: 'P', plats: [{ texte: 'A', qte: 5 }] }, 0)).toEqual({ total: 5, ecart: 0 });
    const n = { nom: 'Plat', plats: [{ texte: 'A', qte: 8 }, { texte: 'B', qte: null }, { texte: 'C', qte: null, remplace: 'A' }] };
    expect(platsCommandes(n).map(p => ('texte' in p ? p.texte : ''))).toEqual(['A', 'C']);
    expect(platsCommandes({ nom: 'Plat', plats: [{ texte: 'A', qte: null }, { texte: 'B', qte: null }] })).toHaveLength(2);
    // un plat sans nombre n'est pas servi : il ne déclenche aucune alerte
    const frs = [{ id: 'b', nom: 'BŒUF', allergenes: ['Gluten'], elements: [] }] as unknown as FicheRecette[];
    const profils = [{ nb: 1, allergenes: ['Gluten'], regimes: [] }];
    expect(alertesMenu([{ nom: 'P', plats: [{ frId: 'b', qte: null }, { texte: 'Riz', qte: 5 }] }], profils, frs, [])).toEqual([]);
    expect(alertesMenu([{ nom: 'P', plats: [{ frId: 'b', qte: null }, { texte: 'Riz', qte: null }] }], profils, frs, [])).toHaveLength(1);
    const g = (id: string, statut: string) => ({ id, statut, date: '2026-12-01', heure: '19:00', salle: 'S' }) as unknown as Groupe;
    expect(groupesEnConflit({ date: '2026-12-01', heure: '19:30', salle: 'S' }, [g('1', 'brouillon')])).toEqual([]);
    expect(groupesEnConflit({ date: '2026-12-01', heure: '19:30', salle: 'S' }, [g('2', 'confirme')])).toHaveLength(1);
  });
  it('plat de remplacement : conflit adapté si le remplaçant couvre les personnes concernées', () => {
    const frs = [{ id: 'b', nom: 'BŒUF AXURIA', allergenes: ['Gluten'], elements: [] }, { id: 'd', nom: 'TARTE', allergenes: ['Gluten'], elements: [] }] as unknown as FicheRecette[];
    const profils = [{ nb: 2, allergenes: ['Gluten'], regimes: [] }];
    const niveaux = (qte: number | null) => [
      { nom: 'Temps 4', plats: [{ frId: 'b', qte: 9 }, { texte: 'Bœuf sans tempura', qte, remplace: 'b' }] },
      { nom: 'Dessert', plats: [{ frId: 'd', qte: null }] },
    ];
    const a = alertesMenu(niveaux(2), profils, frs, []);
    expect(a).toEqual([
      { plat: 'BŒUF AXURIA', allergenes: ['Gluten'], personnes: 2, remplacants: ['Bœuf sans tempura'], adapte: true },
      { plat: 'TARTE', allergenes: ['Gluten'], personnes: 2 },
    ]);
    expect(resumeAlertes(a)).toBe('Conflit : TARTE (Gluten)');
    expect(alertesMenu(niveaux(null), profils, frs, [])[0]?.adapte).toBe(true);
    expect(alertesMenu(niveaux(1), profils, frs, [])[0]?.adapte).toBe(false);
    expect(resumeAlertes(alertesMenu(niveaux(1), profils, frs, []))).toBe('Conflit : BŒUF AXURIA (Gluten) +1');
    // lien vers un plat retiré du niveau, ou vers lui-même : effacé à l'enregistrement
    const propres = niveauxAEnregistrer([{ nom: 'T', plats: [{ texte: 'A', qte: null, remplace: 'b' }, { texte: 'B', qte: null, remplace: 'B' }, { texte: 'C', qte: 1, remplace: 'A' }] }], frs);
    expect(propres).toEqual([{ nom: 'T', plats: [{ texte: 'A', qte: null }, { texte: 'B', qte: null }, { texte: 'C', qte: 1, remplace: 'A' }] }]);
  });
  it('allergies libres : saisie, recherche dans les ingrédients (fiches liées comprises), mot entier', () => {
    expect(allergieSaisie('  gluten ')).toBe('Gluten');
    expect(allergieSaisie('fruit a coque')).toBe('Fruit à coque');
    expect(allergieSaisie('kiwi  jaune')).toBe('Kiwi jaune');
    expect(estAllergieLibre('Kiwi')).toBe(true);
    expect(estAllergieLibre('celeri')).toBe(false);
    const fiches = [
      fiche('s', 'SALADE DE FRUITS', [], { ingredients: [{ nom: 'KIWIS GOLD', quantite: '2', unite: 'pc' }, { nom: 'Base', quantite: '1', unite: 'kg', ficheId: 'b' }] }),
      fiche('b', 'SIROP', [], { ingredients: [{ nom: 'Ail noir', quantite: '1', unite: 'g' }, { nom: 'Base', quantite: '1', unite: 'kg', ficheId: 's' }] }),
      fiche('c', 'CAILLE RÔTIE', ['Céleri'], { ingredients: [{ nom: 'Céleri', quantite: '1', unite: 'g' }] }),
    ];
    const frs = [
      { id: 'd', nom: 'DESSERT', allergenes: [], elements: [{ type: 'fiche', id: 's', grammage: '' }] },
      { id: 'v', nom: 'VOLAILLE', allergenes: ['Céleri'], elements: [{ type: 'fiche', id: 'c', grammage: '' }, { type: 'libre', texte: 'Purée de pomme de terre', grammage: '' }] },
    ] as unknown as FicheRecette[];
    const niveaux = [{ nom: 'Plat', plats: [{ frId: 'v', qte: null }, { texte: 'Tarte au kiwi', qte: null }] }, { nom: 'Dessert', plats: [{ frId: 'd', qte: null }] }];
    const profils = [{ nb: 1, allergenes: ['Kiwi'], regimes: [] }, { nb: 2, allergenes: ['Ail', 'Pomme de terre'], regimes: [] }];
    expect(alertesMenu(niveaux, profils, frs, fiches)).toEqual([
      { plat: 'VOLAILLE', allergenes: ['Pomme de terre'], personnes: 2, indices: { 'Pomme de terre': 'Purée de pomme de terre' } },
      { plat: 'Tarte au kiwi', allergenes: ['Kiwi'], personnes: 1 },
      { plat: 'DESSERT', allergenes: ['Kiwi', 'Ail'], personnes: 3, indices: { Kiwi: 'KIWIS GOLD', Ail: 'Ail noir' } },
    ]);
  });
  it('personnes à plusieurs allergies : lignes séparées, résumé, conflits expliqués', () => {
    const profils = [{ nb: 1, allergenes: ['Œuf', 'Moutarde'], regimes: [] }, { nb: 1, allergenes: ['Œuf'], regimes: ['Végétarien'] }, { nb: 2, allergenes: [], regimes: ['Halal'] }];
    expect(resumeProfils(profils)).toEqual({ allergenes: ['Œuf', 'Moutarde'], regimes: ['Végétarien', 'Halal'], effectifs: { Œuf: 2, Moutarde: 1, Végétarien: 1, Halal: 2 } });
    expect(profilsDepuisAnciens(['Gluten', 'Lactose'], ['Végétarien'], { Gluten: 2 })).toEqual([
      { nb: 2, allergenes: ['Gluten'], regimes: [] }, { nb: 1, allergenes: ['Lactose'], regimes: [] }, { nb: 1, allergenes: [], regimes: ['Végétarien'] }]);
    expect(profilsAEnregistrer([{ nb: 1, allergenes: [], regimes: [] }, ...profils])).toEqual(profils);
    const frs = [{ id: 'm', nom: 'MAYONNAISE', allergenes: ['Moutarde', 'Œuf'], elements: [] }, { id: 'o', nom: 'OMELETTE', allergenes: ['Œuf'], elements: [] }, { id: 'p', nom: 'PAIN', allergenes: ['Gluten'], elements: [] }] as unknown as FicheRecette[];
    const niveaux = [{ nom: 'Entrée', plats: [{ frId: 'm', qte: 4 }, { frId: 'o', qte: 2 }, { frId: 'p', qte: null }] }, { nom: 'Plat', plats: [{ frId: 'm', qte: null }] }];
    const a = alertesMenu(niveaux, profils, frs, []);
    expect(a).toEqual([{ plat: 'MAYONNAISE', allergenes: ['Moutarde', 'Œuf'], personnes: 2 }, { plat: 'OMELETTE', allergenes: ['Œuf'], personnes: 2 }]);
    expect(resumeAlertes(a)).toBe('Conflit : MAYONNAISE (Moutarde, Œuf) +1');
    expect(alertesMenu(niveaux, [{ nb: 3, allergenes: [], regimes: ['Halal'] }], frs, [])).toEqual([]);
    const base = { nom: 'X', date: '2026-10-01', pax: 3 };
    expect(erreurGroupe({ ...base, profils })).toMatch(/4 personnes déclarées pour 3/);
    expect(erreurGroupe({ ...base, profils: [{ nb: 1.5, allergenes: ['Œuf'], regimes: [] }] })).toMatch(/chaque ligne/);
    expect(erreurGroupe({ ...base, profils: profils.slice(0, 2) })).toBeNull();
  });
  it('règlement : valeur inconnue ou absente = rien reçu', () => {
    expect(lireReglement('acompte')).toBe('acompte');
    expect(lireReglement('payé')).toBe('aucun');
    expect(lireReglement(null)).toBe('aucun');
    expect(libelleReglement('empreinte')).toBe('Empreinte bancaire');
  });
  it('montant : saisie souple, lecture prudente, contrôle', () => {
    expect(montantSaisi('1 250,50 €')).toBe(1250.5);
    expect(montantSaisi('300')).toBe(300);
    expect(montantSaisi(' ')).toBeNull();
    expect(montantSaisi('trois cents')).toBeNaN();
    expect(montantSaisi('12,345')).toBeNaN();
    expect(lireMontant('450.00')).toBe(450);
    expect(lireMontant(-3)).toBeNull();
    expect(lireMontant(null)).toBeNull();
    expect(euros(1250).replace(/\s/g, ' ')).toBe('1 250 €');
    expect(euros(300.5).replace(/\s/g, ' ')).toBe('300,50 €');
    expect(libelleMontant('acompte')).toBe("Montant de l'acompte (€)");
    const base = { nom: 'X', date: '2026-10-01', pax: 4 };
    expect(erreurGroupe({ ...base, montant: NaN })).toMatch(/Montant/);
    expect(erreurGroupe({ ...base, montant: 300 })).toBeNull();
    expect(erreurGroupe({ ...base, email: 'claire@' })).toMatch(/Email du référent/);
    expect(erreurGroupe({ ...base, email: 'claire@exemple.fr' })).toBeNull();
  });
  it('contacts : un par email (sinon téléphone), le plus récent, et CSV pour Excel', () => {
    const c = (nom: string, email: string, telephone: string, groupe: string, date: string) => ({ groupe_id: groupe, nom, email, telephone, groupe, date_groupe: date });
    const u = contactsUniques([
      c('Claire', 'Claire@Exemple.fr', '', 'Dîner 2025', '2025-12-01'),
      c('Claire Dupont', 'claire@exemple.fr', '06 12 34 56 78', 'Séminaire', '2026-10-01'),
      c('Marc', '', '07 00 00 00 00', 'Anniversaire', '2026-05-01'),
      c('Sans coordonnées', '', '', 'Vide', '2026-06-01'),
    ]);
    expect(u).toEqual([
      { nom: 'Claire Dupont', email: 'claire@exemple.fr', telephone: '06 12 34 56 78', groupe: 'Séminaire', date: '2026-10-01', groupes: 2 },
      { nom: 'Marc', email: '', telephone: '07 00 00 00 00', groupe: 'Anniversaire', date: '2026-05-01', groupes: 1 },
    ]);
    const csv = csvContacts([...u, { nom: '=HYPERLINK("x")', email: 'a;b@c.fr', telephone: '+33 6 12', groupe: 'G', date: '', groupes: 1 }]);
    expect(csv.startsWith('\ufeffNom;Email;Téléphone;')).toBe(true);
    expect(csv).toContain('\r\nClaire Dupont;claire@exemple.fr;06 12 34 56 78;Séminaire;2026-10-01;2\r\n');
    expect(csv).toContain(`"'=HYPERLINK(""x"")";"a;b@c.fr";+33 6 12;G;;1`);
  });
  it('niveaux : copiés du menu (temps fixes compris), totaux et nettoyage', () => {
    const frs = [fr('r1', 'CASSOLETTE')];
    expect(niveauxDuMenu({ id: 'm', nom: '3 temps', services: [{ nom: 'Plat', plats: [{ frId: 'r1' }] }] }).map(n => n.nom)).toEqual(['Temps 1', 'Temps 2', 'Temps 3']);
    const n = { nom: 'Entrée', plats: [{ frId: 'r1', qte: 10 }, { frId: 'r2', qte: 2 }, { texte: 'Velouté', qte: 4 }, { texte: 'Pain', qte: null }] };
    expect(totalNiveau(n, 16)).toEqual({ total: 16, ecart: 0 });
    expect(totalNiveau(n, 18)).toEqual({ total: 16, ecart: -2 });
    expect(niveauxAEnregistrer([{ nom: ' Entrée ', plats: [{ frId: 'r1', qte: 3 }, { frId: 'disparu', qte: 1 }, { texte: ' Pain ', qte: null }, { texte: ' ', qte: 2 }] }, { nom: 'Dessert', plats: [{ texte: ' ', qte: null }] }], frs))
      .toEqual([{ nom: 'Entrée', plats: [{ frId: 'r1', qte: 3 }, { texte: 'Pain', qte: null }] }]);
    const plats = (qte: number) => [{ nom: 'Entrée', plats: [{ frId: 'r1', qte }] }];
    expect(erreurGroupe({ nom: 'X', date: '2026-10-01', pax: 4, niveaux: plats(5) })).toMatch(/plats : un entier entre 1 et 4/);
    expect(erreurGroupe({ nom: 'X', date: '2026-10-01', pax: 4, niveaux: plats(1.5) })).toMatch(/plats/);
    expect(erreurGroupe({ nom: 'X', date: '2026-10-01', pax: 4, niveaux: plats(4) })).toBeNull();
  });
  it('même jour : trié par heure', () => {
    const l = [{ ...g('b', '2026-10-01'), heure: '20:00' }, { ...g('a', '2026-10-01'), heure: '12:00' }];
    expect(groupesFiltres(l, 'avenir', '2026-09-30').map(x => x.id)).toEqual(['a', 'b']);
  });
  it('conflit : même jour, même salle, à moins de 2 h', () => {
    const o = { id: 'o', date: '2026-10-01', heure: '12:00', salle: 'Terrasse' } as Groupe;
    expect(groupesEnConflit({ date: '2026-10-01', heure: '13:30', salle: 'Terrasse' }, [o])).toHaveLength(1);
    expect(groupesEnConflit({ date: '2026-10-01', heure: '14:00', salle: 'Terrasse' }, [o])).toHaveLength(0);
    expect(groupesEnConflit({ date: '2026-10-01', heure: '12:30', salle: 'Salon Basalte' }, [o])).toHaveLength(0);
    expect(groupesEnConflit({ id: 'o', date: '2026-10-01', heure: '12:30', salle: 'Terrasse' }, [o])).toHaveLength(0);
  });
});

describe('version publiée', () => {
  it('lit le fichier de code principal de la page compilée', () => {
    const html = '<link rel="modulepreload" href="./assets/react-1.js">\n  <script type="module" crossorigin src="./assets/index-ktgIBNVO.js"></script>';
    expect(scriptPrincipal(html)).toBe('./assets/index-ktgIBNVO.js');
    expect(scriptPrincipal('<html>page d\'erreur</html>')).toBeNull();
  });
});

describe('pertes & perso', () => {
  it('clé de produit identique à l\'ancien Google Sheet', () => {
    expect(cleProduit('SAUTÉ DE DINDE')).toBe('saute_de_dinde');
    expect(cleProduit('CHOU-FLEUR')).toBe('chou_fleur');
    expect(cleProduit('  ')).toBe('produit');
  });
  it('lit les quantités à la française', () => {
    expect(lireQuantite('1,5')).toBe(1.5);
    expect(lireQuantite(' ')).toBeNull();
    expect(lireQuantite('abc')).toBeNaN();
    expect(lireQuantite('-2')).toBeNaN();
    expect(lireQuantite('1000')).toBeNaN();
    expect(quantiteFr(0.1 + 0.2)).toBe('0,3');
  });
  it('semaine du lundi au dimanche', () => {
    expect(lundi('2026-11-22')).toBe('2026-11-16');   // dimanche
    expect(lundi('2026-11-16')).toBe('2026-11-16');
    expect(joursSemaine('2026-10-26')).toEqual(['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']);
  });
  it('récap : totaux par produit dans l\'ordre de la liste, produits retirés compris', () => {
    const produits: ProduitPerso[] = [
      { cle: 'riz', nom: 'RIZ', unite: 'kg', categorie: 'Épicerie', actif: true },
      { cle: 'lait', nom: 'LAIT', unite: 'L', categorie: 'Crèmerie', actif: true },
    ];
    const s = (date: string, cle: string, quantite: number) => ({ date, cle, quantite, par: 'Inès', email: 'i' });
    const r = recapSemaine('2026-11-16', [s('2026-11-17', 'lait', 1), s('2026-11-16', 'riz', 2), s('2026-11-22', 'riz', 0.5), s('2026-11-23', 'riz', 9), s('2026-11-18', 'vieux', 3), s('2026-11-18', 'lait', 0)], produits);
    expect(r.map(l => [l.cle, l.total])).toEqual([['riz', 2.5], ['lait', 1], ['vieux', 3]]);
    expect(r[0]?.parJour).toEqual([2, 0, 0, 0, 0, 0, 0.5]);
    expect(r[2]?.categorie).toBe('Produits retirés');
  });
  it('groupe par catégorie dans l\'ordre d\'apparition', () => {
    expect(parCategorie([{ categorie: 'B' }, { categorie: 'A' }, { categorie: 'B' }]).map(([c, l]) => [c, l.length])).toEqual([['B', 2], ['A', 1]]);
  });
  it('perte complète avant envoi', () => {
    const ok = { produit: 'SAUMON', quantite: 1, raison: 'DLC dépassée', precision: '' };
    expect(erreurPerte(ok)).toBe('');
    expect(erreurPerte({ ...ok, produit: ' ' })).toMatch(/produit/);
    expect(erreurPerte({ ...ok, quantite: null })).toMatch(/quantité/);
    expect(erreurPerte({ ...ok, quantite: 0 })).toMatch(/quantité/);
    expect(erreurPerte({ ...ok, raison: '' })).toMatch(/raison/);
    expect(erreurPerte({ ...ok, raison: 'Autre' })).toBe('Précise la raison.');
  });
  it('suppression d\'une perte : son auteur ou l\'admin', () => {
    const p = { email: 'ines@lava-hub.local' } as Perte;
    expect(peutSupprimerPerte(p, 'ines@lava-hub.local', false)).toBe(true);
    expect(peutSupprimerPerte(p, 'hugo@lava-hub.local', false)).toBe(false);
    expect(peutSupprimerPerte(p, 'hugo@lava-hub.local', true)).toBe(true);
  });
});

describe('à compléter', () => {
  const ficheC = (id: string, autre: Partial<Fiche> = {}): Fiche => ({ id, nom: id.toUpperCase(), categorie: '', quantite_nette: '', conditionnement: [], allergenes: ['Œuf'], ingredients: [{ nom: 'x', quantite: '1', unite: 'g' }], process: ['cuire'], ...autre });
  const frC = (nom: string, statut: StatutFR, ids: string[]): FicheRecette => ({ id: nom, nom, statut, allergenes: [], elements: ids.map(id => ({ type: 'fiche' as const, id, grammage: '' })) });
  it('fiches des plats actuels seulement, sous-fiches comprises, avec ce qui manque', () => {
    const fiches = [ficheC('a', { allergenes: [] }), ficheC('b', { process: [], ingredients: [{ nom: 'y', quantite: '', unite: '', ficheId: 'c' }] }), ficheC('c', { allergenes: [] }), ficheC('d', { allergenes: [] }), ficheC('e')];
    const r = fichesACompleter(fiches, [frC('PLAT 1', 'carte', ['a', 'b', 'e']), frC('PLAT 2', 'lunch', ['a']), frC('VIEUX', 'archive', ['d'])]);
    expect(r.map(x => [x.nom, x.manques.join('/'), x.detail])).toEqual([
      ['A', 'aucun allergène coché', 'PLAT 1 et 1 autre'], ['B', 'process', 'PLAT 1'], ['C', 'aucun allergène coché', 'PLAT 1'],
    ]);
  });
  it('groupes à venir : heure, menu, lieu, montant, référent', () => {
    const base = { id: 'g', statut: 'confirme', nom: 'G', date: '2026-12-10', heure: '19:00', pax: 10, enfants: 0, exterieur: false, lieu: '', materiel: '', salle: 'Salle', menu_id: 'm', menu_nom: 'Menu', niveaux: [], profils: [], allergenes: [], regimes: [], effectifs: {}, notes: '', boissons: '', reglement: 'aucun', montant: null, referent: 'Claire' } satisfies Groupe;
    const r = groupesACompleter([base, { ...base, id: 'h', heure: '', menu_id: null, menu_nom: null, reglement: 'acompte', referent: '', exterieur: true }, { ...base, id: 'passe', date: '2026-12-01', heure: '' }], '2026-12-05');
    expect(r.map(x => [x.id, x.manques])).toEqual([['h', ['heure', 'menu', 'lieu', 'montant de l\'acompte', 'référent']]]);
  });
});

describe('pertes en quelques touches', () => {
  const produits: ProduitPerso[] = [{ cle: 'riz', nom: 'RIZ', unite: 'kg', categorie: '', actif: true }, { cle: 'creme', nom: 'CRÈME', unite: 'L', categorie: '', actif: true }];
  const pertes = [{ produit: 'SAUMON', unite: 'kg' as const }, { produit: 'CRÈME', unite: 'kg' as const }, { produit: 'SAUMON', unite: 'pièce' as const }];
  it('les plus perdus d\'abord (dernière unité), puis les fréquents du repas perso, sans doublon', () => {
    expect(produitsPerteProposes(pertes, produits)).toEqual([{ nom: 'SAUMON', unite: 'pièce' }, { nom: 'CRÈME', unite: 'kg' }, { nom: 'RIZ', unite: 'kg' }]);
    expect(produitsPerteProposes(pertes, produits, 1)).toHaveLength(1);
  });
  it('unité : dernière perte, sinon produit du repas perso, sinon portion pour un plat', () => {
    expect(uniteProposee('saumon', pertes, produits, [])).toBe('pièce');
    expect(uniteProposee('Riz', pertes, produits, [])).toBe('kg');
    expect(uniteProposee('tarte au citron', pertes, produits, ['TARTE AU CITRON'])).toBe('portion');
    expect(uniteProposee('inconnu', pertes, produits, [])).toBeNull();
  });
  it('unité d\'une fiche technique : celle de sa quantité nette, après les autres règles', () => {
    const fiches = [{ nom: 'VELOUTÉ CURRY', quantite_nette: '2 kg' }, { nom: 'JUS DE VEAU', quantite_nette: '1,5 L' }, { nom: 'TUILE', quantite_nette: '30 pièces' }, { nom: 'GEL', quantite_nette: '' }, { nom: 'SAUMON', quantite_nette: '3 kg' }];
    expect(uniteProposee('velouté curry', pertes, produits, [], fiches)).toBe('kg');
    expect(uniteProposee('JUS DE VEAU', pertes, produits, [], fiches)).toBe('L');
    expect(uniteProposee('tuile', pertes, produits, [], fiches)).toBe('pièce');
    expect(uniteProposee('gel', pertes, produits, [], fiches)).toBeNull();
    expect(uniteProposee('saumon', pertes, produits, [], fiches)).toBe('pièce');   // la dernière perte l'emporte
    expect([uniteDeQuantite('500 g'), uniteDeQuantite('50 cl'), uniteDeQuantite('12 portions'), uniteDeQuantite('1 bac'), uniteDeQuantite('')]).toEqual(['kg', 'L', 'portion', null, null]);
  });
  it('recherche d\'une perte : produits, plats et toutes les fiches techniques, sans doublon, sans accents ni casse', () => {
    const liste = suggestionsPerte(['CRÈME', 'RIZ'], ['TARTE AU CITRON', 'Crème'], ['CRÈME HERBES', 'VELOUTÉ CURRY', 'CURRY VERT', ' ', 'RIZ']);
    expect(liste.map(s => `${s.nom}|${s.type}`)).toEqual(['CRÈME|Produit', 'RIZ|Produit', 'TARTE AU CITRON|Plat', 'CRÈME HERBES|Fiche technique', 'VELOUTÉ CURRY|Fiche technique', 'CURRY VERT|Fiche technique']);
    expect(chercherSuggestions(liste, '')).toEqual([]);
    expect(chercherSuggestions(liste, 'curry').map(s => s.nom)).toEqual(['CURRY VERT', 'VELOUTÉ CURRY']);   // commence par, puis contient
    expect(chercherSuggestions(liste, 'creme').map(s => s.nom)).toEqual(['CRÈME', 'CRÈME HERBES']);
    expect(chercherSuggestions(liste, 'veloute curry').map(s => s.nom)).toEqual(['VELOUTÉ CURRY']);   // accent oublié : toujours proposée
    expect(chercherSuggestions(liste, 'velouté curry')).toEqual([]);   // déjà écrite en entier
    expect(chercherSuggestions(liste, 'r', 2)).toHaveLength(2);
    expect(nomCanonique(' veloute curry ', liste)).toBe('VELOUTÉ CURRY');
    expect(nomCanonique(' saumon ', liste)).toBe('saumon');
  });
  it('journées à valider : saisies ou commentées, pas validées, sans doublon', () => {
    expect(joursAValider(['2026-12-02', '2026-11-30', '2026-12-02', '2026-12-03'], ['2026-12-03'])).toEqual(['2026-11-30', '2026-12-02']);
  });
});

describe('pertes & perso : produits fréquents', () => {
  const produits = [{ cle: 'riz' }, { cle: 'penne' }, { cle: 'creme' }, { cle: 'oeuf' }];
  const u = (cle: string, ...jours: number[]) => jours.map(j => ({ cle, date: `2026-11-${String(j).padStart(2, '0')}` }));
  it('au moins 2 jours, les plus utilisés d\'abord, ordre de la liste en cas d\'égalité', () => {
    const usages = [...u('creme', 1, 2), ...u('riz', 1, 2, 3), ...u('penne', 4), ...u('oeuf', 3, 5)];
    expect(produitsFrequents(usages, produits).map(p => p.cle)).toEqual(['riz', 'creme', 'oeuf']);
  });
  it('un même jour ne compte qu\'une fois ; limite du nombre', () => {
    expect(produitsFrequents([...u('penne', 1, 1, 1)], produits)).toEqual([]);
    expect(produitsFrequents([...u('riz', 1, 2), ...u('penne', 1, 2)], produits, 1).map(p => p.cle)).toEqual(['riz']);
  });
});

describe('pertes & perso : produits écrits dans les commentaires', () => {
  const lus = (t: string) => produitsDuCommentaire(t).produits.map(p => [p.nom, p.quantite, p.unite]);
  it('l\'exemple de Shi-kang donne 5 produits convertis en kg', () => {
    expect(lus('Poireau 260g Poitrine fumée 2.6kg Fond blanc 400g Cebette 93g Oignon frit 46g')).toEqual([
      ['POIREAU', 0.26, 'kg'], ['POITRINE FUMÉE', 2.6, 'kg'], ['FOND BLANC', 0.4, 'kg'], ['CEBETTE', 0.093, 'kg'], ['OIGNON FRIT', 0.046, 'kg'],
    ]);
  });
  it('formats : 2,6 kg, 400 g, 1L, 50cl, 3 pièces, 4 pcs, quantité avant le nom', () => {
    expect(lus('Poulet 2,6 kg, riz 400 g')).toEqual([['POULET', 2.6, 'kg'], ['RIZ', 0.4, 'kg']]);
    expect(lus('Lait 1L ; crème 50cl ; huile 20 ml')).toEqual([['LAIT', 1, 'L'], ['CRÈME', 0.5, 'L'], ['HUILE', 0.02, 'L']]);
    expect(lus('Oeufs 3 pièces et citron 4 pcs')).toEqual([['OEUFS', 3, 'pièce'], ['CITRON', 4, 'pièce']]);
    expect(lus('260 g de poireau')).toEqual([['POIREAU', 0.26, 'kg']]);
  });
  it('le texte sans quantité reste un commentaire', () => {
    const r = produitsDuCommentaire('Reste de la veille. Poireau 260g, merci');
    expect(r.produits.map(p => p.nom)).toEqual(['POIREAU']);
    expect(r.reste).toBe('Reste de la veille · merci');
    expect(produitsDuCommentaire('Produit abîmé, 3 caisses').produits).toEqual([]);
    expect(produitsDuCommentaire('Rien à signaler').reste).toBe('Rien à signaler');
  });
  const produits: ProduitPerso[] = [
    { cle: 'poireau', nom: 'POIREAU', unite: 'kg', categorie: 'Légumes', actif: true },
    { cle: 'creme', nom: 'CRÈME', unite: 'L', categorie: 'Fromages & crèmerie', actif: true },
    { cle: 'oignon_rouge', nom: 'OIGNON ROUGE', unite: 'kg', categorie: 'Légumes', actif: true },
    { cle: 'vieux', nom: 'VIEUX', unite: 'kg', categorie: 'Épicerie', actif: false },
  ];
  it('rapproche les noms sans casse, accents ni pluriel', () => {
    expect(produitDuNom('poireaux', produits)?.cle).toBe('poireau');
    expect(produitDuNom('Creme', produits)?.cle).toBe('creme');
    expect(produitDuNom('vieux', produits)?.actif).toBe(false);
    expect(produitDuNom('cebette', produits)).toBeNull();
  });
  it('propose une catégorie', () => {
    expect(categorieProposee('OIGNON FRIT', produits)).toBe('Légumes');
    expect(categorieProposee('POITRINE FUMÉE', [])).toBe('Charcuterie');
    expect(categorieProposee('FOND BLANC', [])).toBe('Épicerie');
    expect(categorieProposee('CEBETTE', [])).toBe('Légumes');
    expect(categorieProposee('TRUC', [])).toBe('Autres');
  });
  it('propositions : une par produit et par jour, sauf déjà saisi ou écarté ; unité différente signalée', () => {
    const c = (date: string, nom: string, texte: string) => ({ date, email: nom, nom, texte, heure: '' });
    const s = (date: string, cle: string, quantite: number) => ({ date, cle, quantite, par: 'Hugo', email: 'h' });
    const r = propositionsDesCommentaires([
      c('2026-11-24', 'Shi-kang', 'Poireau 260g Cebette 93g Crème 300 g'),
      c('2026-11-24', 'Hugo', 'cebette 50g'),
      c('2026-11-23', 'Hugo', 'Poireau 1kg Oignon frit 46g'),
    ], produits, [s('2026-11-23', 'poireau', 1)], new Set(['2026-11-23|oignon_frit']));
    expect(r.map(p => [p.id, p.quantite, p.auteur])).toEqual([['2026-11-24|poireau', 0.26, 'Shi-kang'], ['2026-11-24|cebette', 0.093, 'Shi-kang'], ['2026-11-24|creme', 0.3, 'Shi-kang']]);
    expect(r[0]?.produit?.cle).toBe('poireau');
    expect(r[1]).toMatchObject({ produit: null, nom: 'CEBETTE', categorie: 'Légumes', conflit: '' });
    expect(r[2]?.conflit).toMatch(/en L/);
  });
});

describe('yokitup', () => {
  const ing = (id: string, nom: string, quantite: string, unite = 'g') => ({ id, nom, quantite, unite, sousRecette: false, allergenes: [], traces: [] });
  const rec = (id: string, nom: string, ingredients: RecetteYk['ingredients']): RecetteYk => {
    const m = /^(.*?)\s*\(([^)]*)\)$/.exec(nom);
    return { id, nom, plat: m?.[1]?.trim() ?? nom, version: m?.[2] ?? '', etiquettes: [], ingredients };
  };
  const fiches = [fiche('jus', 'JUS DE BOEUF AU CURRY VERT'), fiche('cond', 'CONDIMENT CHAMPIGNON'), fiche('satay', 'RAGOÛT DE POIS CHICHE AU SATAY')];
  const boeuf = fr('b', 'BŒUF AXURIA, PLEUROTES, OIGNON NOIR, JUS CURRY VERT', { elements: [
    { type: 'libre', texte: 'FAUX FILET DE BŒUF AXURIA', grammage: '90G' }, { type: 'libre', texte: 'PLEUROTES', grammage: '100G' },
    { type: 'fiche', id: 'jus', grammage: '10G' }, { type: 'fiche', id: 'cond', grammage: '' }] });
  const carte = rec('y1', 'BŒUF/PLEUROTE/JUS CURRY VERT (CARTE)', [ing('a', 'FAUX FILET NET', '90'), ing('b', 'CHAMPIGNON - PLEUROTE', '100'),
    ing('c', 'JUS DE BŒUF AU CURRY VERT', '10'), ing('d', 'CONDIMENT CHAMPIGNON', '6'), ing('e', 'SAUCE TARTARE', '8'), ing('f', 'SEL FIN', '1')]);
  const menu = rec('y2', 'BŒUF/PLEUROTE/JUS CURRY VERT (MENU)', [ing('a', 'FAUX FILET NET', '60'), ing('b', 'CHAMPIGNON - PLEUROTE', '70'), ing('c', 'JUS DE BŒUF AU CURRY VERT', '10')]);

  it('regroupe Carte, Menu et Lunch sous un même plat, Carte en premier', () => {
    const p = platsYokitup([menu, carte, rec('y3', 'CHEESECAKE (LUNCH)', [])]);
    expect(p.map(x => x.plat)).toEqual(['BŒUF/PLEUROTE/JUS CURRY VERT', 'CHEESECAKE']);
    const boeufYk = p[0];
    expect(boeufYk?.versions.map(v => v.version)).toEqual(['CARTE', 'MENU']);
    if (boeufYk) expect(versionDeReference(boeufYk).version).toBe('CARTE');
    expect(libelleVersion('MENU ENFANT')).toBe('Menu enfant');
  });
  it('compare les noms sans accents, casse ni abréviations', () => {
    expect(normaliser('Bœuf, pleurotes')).toBe('BOEUF PLEUROTES');
    expect(ressemblance('JUS DE BOEUF AU CURRY VERT', 'JUS DE BŒUF AU CURRY VERT')).toBe(1);
    expect(ressemblance('ST JACK/CHOU FLEUR/ KUMQUAT', 'SAINT-JACQUES, CHOU-FLEUR, PONZU')).toBeGreaterThan(0.5);
    expect(ressemblance('CHEESECAKE', 'SAINT-JACQUES')).toBe(0);
  });
  it('propose une fiche par plat, une seule fois, sans les archives ni les liens existants', () => {
    const plats = platsYokitup([carte, menu, rec('c1', 'CANARD/PATATE DOUCE CURRY/POIS CHICHE/SATAY (CARTE)', [ing('s', 'RAGOÛT POIS CHICHES SATAY', '1', 'pièce')])]);
    const magret = fr('m', 'MAGRET DE CANARD, PURÉE PATATE DOUCE, POIS CHICHE AU SATAY', { elements: [{ type: 'fiche', id: 'satay', grammage: '50G' }] });
    const vieux = fr('v', 'BŒUF AXURIA ANCIEN', { statut: 'archive' });
    const p = proposerLiens(plats, [boeuf, magret, vieux], fiches, new Map());
    expect(p.map(x => [x.plat, x.fiche.id])).toEqual(expect.arrayContaining([['BŒUF/PLEUROTE/JUS CURRY VERT', 'b'], ['CANARD/PATATE DOUCE CURRY/POIS CHICHE/SATAY', 'm']]));
    expect(p).toHaveLength(2);
    expect(proposerLiens(plats, [boeuf, magret], fiches, new Map([['BŒUF/PLEUROTE/JUS CURRY VERT', 'b']])).map(x => x.plat)).toEqual(['CANARD/PATATE DOUCE CURRY/POIS CHICHE/SATAY']);
  });
  it('compare les grammages élément par élément', () => {
    const l = comparer(boeuf, carte, fiches);
    const etat = (nom: string) => l.find(x => x.nom === nom)?.etat;
    expect(etat('FAUX FILET DE BŒUF AXURIA')).toBe('identique');
    expect(etat('PLEUROTES')).toBe('identique');
    expect(etat('JUS DE BOEUF AU CURRY VERT')).toBe('identique');
    expect(etat('CONDIMENT CHAMPIGNON')).toBe('vide');
    expect(etat('SAUCE TARTARE')).toBe('seulementYokitup');
    expect(etat('SEL FIN')).toBe('assaisonnement');
    expect(nbEcarts(l)).toBe(2);
  });
  it('Yokitup Menu : comparé à la portion Menu et repris dans la portion Menu, la Carte ne change pas', () => {
    expect([portionDeVersion('MENU'), portionDeVersion('CARTE'), portionDeVersion('LUNCH'), portionDeVersion('MENU ENFANT')]).toEqual(['menu', 'carte', 'carte', null]);
    const l = comparer(boeuf, menu, fiches);
    expect(l.slice(0, 3).map(x => [x.grammageHub, x.etat])).toEqual([['90G', 'different'], ['100G', 'different'], ['10G', 'identique']]);
    const el = reprendreGrammages(boeuf, l, 'menu');
    expect(el.map(e => e.grammage)).toEqual(['90G', '100G', '10G', '']);
    expect(el.map(e => e.grammageMenu)).toEqual(['60G', '70G', undefined, undefined]);
    expect(el).toHaveLength(boeuf.elements.length);
    const deux = { ...boeuf, elements: el };
    expect(diffFicheRecette(boeuf, deux, fiches)).toEqual(['FAUX FILET DE BŒUF AXURIA (Menu) : — → 60G', 'PLEUROTES (Menu) : — → 70G']);
    expect(aPortionMenu(deux)).toBe(true);
    expect(el.map(e => grammageDe(e, 'menu'))).toEqual(['60G', '70G', '10G', '']);
    expect(nbEcarts(comparer(deux, menu, fiches).slice(0, 3))).toBe(0);
    expect(nbEcarts(comparer(deux, carte, fiches).slice(0, 3))).toBe(0);
    // Yokitup Menu redevenu égal à la Carte : la portion Menu de l'élément disparaît.
    const egal = rec('y4', 'BŒUF/PLEUROTE/JUS CURRY VERT (MENU)', [ing('a', 'FAUX FILET NET', '90')]);
    expect(reprendreGrammages(deux, comparer(deux, egal, fiches), 'menu')[0]).toEqual({ type: 'libre', texte: 'FAUX FILET DE BŒUF AXURIA', grammage: '90G' });
    expect(grammageYk({ quantite: '0.5', unite: 'g' })).toBe('0,5G');
    expect(grammageYk({ quantite: '3', unite: 'pièce' })).toBe('3PCE');
    expect(grammageYk({ quantite: '2', unite: 'mL' })).toBe('2ML');
  });
  it('nom seulement proche : signalé, jamais repris', () => {
    const riz = fr('r', 'RIZ AU LAIT COCO', { elements: [{ type: 'libre', texte: 'RIZ AU LAIT COCO', grammage: '70g' }, { type: 'libre', texte: 'NOUGATINE COCO', grammage: '10g' }] });
    const r = rec('x', 'RIZ AU LAIT COCO/SORBET (LUNCH)', [ing('a', 'RIZ AU LAIT COCO', '125'), ing('b', 'NOIX DE COCO RAPÉE', '3')]);
    const l = comparer(riz, r, []);
    expect(l[1]?.approx).toBe(true);
    expect(reprendreGrammages(riz, l, 'carte').map(e => e.grammage)).toEqual(['125G', '10g']);
  });
  it('unités différentes : signalées, jamais reprises', () => {
    const plat = fr('p', 'POIS', { elements: [{ type: 'fiche', id: 'satay', grammage: '50G' }] });
    const r = rec('x', 'POIS (CARTE)', [ing('s', 'RAGOÛT DE POIS CHICHE AU SATAY', '1', 'pièce')]);
    const l = comparer(plat, r, fiches);
    expect(l[0]?.etat).toBe('unites');
    expect(reprendreGrammages(plat, l, 'carte')[0]?.grammage).toBe('50G');
  });

  it('liste « Reliés » : tri par état (écarts d\'abord, identiques d\'abord) ou par nom', () => {
    const liste = [
      { nom: 'TARTE', ecarts: 1 }, { nom: 'ANCIENNE', ecarts: null }, { nom: 'CASSOLETTE', ecarts: 0 },
      { nom: 'BŒUF', ecarts: 4 }, { nom: 'AGNEAU', ecarts: 0 }, { nom: 'DAURADE', ecarts: 1 },
    ];
    const noms = (t: 'ecarts' | 'identiques' | 'nom') => trierRelies(liste, t).map(x => x.nom);
    expect(noms('ecarts')).toEqual(['BŒUF', 'DAURADE', 'TARTE', 'AGNEAU', 'CASSOLETTE', 'ANCIENNE']);
    expect(noms('identiques')).toEqual(['AGNEAU', 'CASSOLETTE', 'DAURADE', 'TARTE', 'BŒUF', 'ANCIENNE']);
    expect(noms('nom')).toEqual(['AGNEAU', 'ANCIENNE', 'BŒUF', 'CASSOLETTE', 'DAURADE', 'TARTE']);
    expect(liste[0]?.nom).toBe('TARTE');   // la liste d'origine n'est pas modifiée
    expect(compteRelies(liste)).toEqual({ ecarts: 3, identiques: 2 });
  });
});

describe('menu enfant', () => {
  const frs = [{ id: 'v', nom: 'VOLAILLE ENFANT', statut: 'enfant', allergenes: ['Céleri'], elements: [] },
    { id: 'c', nom: 'CHEESECAKE', statut: 'carte', allergenes: ['Gluten'], elements: [] },
    { id: 'r', nom: 'RIZ AU LAIT', statut: 'carte', allergenes: ['Lactose'], elements: [] }] as unknown as FicheRecette[];
  const kids: Niveau[] = [{ nom: 'Plat', enfant: true, plats: [{ frId: 'v', qte: null }] }, { nom: 'Dessert', enfant: true, plats: [{ frId: 'c', qte: null }, { frId: 'r', qte: null }] }];
  const adultes: Niveau = { nom: 'Plat', plats: [{ texte: 'Bœuf', qte: null }] };
  const nombres = (l: Niveau[]) => l.map(n => n.plats.map(p => p.qte));

  it('reconnaît le menu enfant et reprend ses temps', () => {
    expect(['Enfant', 'Menu enfant', 'ENFANTS'].map(estMenuEnfant)).toEqual([true, true, true]);
    expect(estMenuEnfant('Lunch')).toBe(false);
    expect(niveauxEnfant([]).map(n => [n.nom, n.enfant])).toEqual([['Plat', true], ['Dessert', true]]);
    expect(niveauxEnfant([{ id: 'm', nom: 'Menu enfant', services: [{ nom: 'Plat', plats: [{ frId: 'v' }] }] }])).toEqual([{ nom: 'Plat', enfant: true, plats: [{ frId: 'v', qte: null }] }]);
  });

  it('adultes et enfants se comptent à part ; le second dessert prend les enfants restants', () => {
    expect(nombres(repartirNombres([adultes, ...kids], 12, [], frs, [], 3))).toEqual([[9], [3], [null, null]]);
    const tape: Niveau = { ...kids[1] as Niveau, plats: [{ frId: 'c', qte: 2, saisi: true }, { frId: 'r', qte: null }] };
    expect(nombres(repartirNombres([tape], 12, [], frs, [], 3))).toEqual([[2, 1]]);
    // un enfant allergique au lactose, servi d'un autre plat : il ne compte pas dans le riz au lait
    const allergie: Profil[] = [{ id: 'e', nb: 1, allergenes: ['Lactose'], regimes: [], enfant: true }];
    expect(nombres(repartirNombres([tape], 12, allergie, frs, [], 3))).toEqual([[2, null]]);
    // tout le monde prend le premier : rien sur le second
    expect(nombres(repartirNombres([{ ...tape, plats: [{ frId: 'c', qte: 3, saisi: true }, { frId: 'r', qte: null }] }], 12, [], frs, [], 3))).toEqual([[3, null]]);
  });

  it('une allergie d\'adulte ne retire rien au menu enfant', () => {
    const adulte: Profil[] = [{ id: 'a', nb: 2, allergenes: ['Céleri'], regimes: [] }];
    expect(nombres(repartirNombres(kids.slice(0, 1), 12, adulte, frs, [], 3))).toEqual([[3]]);
  });

  it('groupe rouvert : le dessert complété redevient automatique', () => {
    const enregistre: Niveau[] = [{ nom: 'Dessert', enfant: true, plats: [{ frId: 'c', qte: 2 }, { frId: 'r', qte: 1 }] }];
    expect(marquerNombresSaisis(enregistre, 12, [], frs, [], 3)[0]?.plats.map(p => !!p.saisi)).toEqual([true, false]);
  });

  it('le plat enfant n\'est proposé qu\'au menu enfant', () => {
    const gluten: Profil[] = [{ id: 'a', nb: 1, allergenes: ['Gluten'], regimes: [] }];
    const pour = (enfant: boolean) => propositionsPour([{ nom: 'Dessert', enfant, plats: [{ frId: 'c', qte: null }] }], 0, { frId: 'c', qte: null }, gluten, frs, []).map(p => p.nom);
    expect(pour(false)).toEqual(['RIZ AU LAIT']);
    expect(pour(true)).toEqual(['RIZ AU LAIT', 'VOLAILLE ENFANT']);
  });

  it('contrôle de saisie : enfants, allergies et nombres de plats par public', () => {
    const base = { nom: 'X', date: '2026-12-01', pax: 12, enfants: 3 };
    expect(erreurGroupe(base)).toBeNull();
    expect(erreurGroupe({ ...base, enfants: 13 })).toBe('Nombre d\'enfants : un entier entre 0 et 12');
    expect(erreurGroupe({ ...base, profils: [{ nb: 4, allergenes: ['Gluten'], regimes: [], enfant: true }] })).toBe('Allergies et régimes : 4 enfants déclarés pour 3');
    expect(erreurGroupe({ ...base, profils: [{ nb: 10, allergenes: ['Gluten'], regimes: [] }] })).toBe('Allergies et régimes : 10 adultes déclarés pour 9');
    expect(erreurGroupe({ ...base, niveaux: [{ nom: 'Plat', enfant: true, plats: [{ frId: 'v', qte: 4 }] }] })).toBe('Nombre de plats enfant : un entier entre 1 et 3');
    expect(erreurGroupe({ ...base, niveaux: [{ nom: 'Plat', plats: [{ frId: 'v', qte: 10 }] }] })).toBe('Nombre de plats adultes : un entier entre 1 et 9');
  });
});

describe('personnes d\'une même ligne qui ne prennent pas le même plat', () => {
  const profils: Profil[] = [{ id: 'v', nb: 7, allergenes: [], regimes: ['Sans viande'] }];
  const depart: Niveau = { nom: 'Plat', plats: [{ texte: 'Volaille', qte: null }] };
  const calc = (n: Niveau) => repartirNombres([n], 15, profils, [], [])[0] as Niveau;
  const volaille = (n: Niveau) => n.plats[0] as Niveau['plats'][number];
  const noms = (n: Niveau) => n.plats.slice(1).map(p => restrictionsServies(volaille(n), mangeursDe(n, p, profils, [], []), [], []));

  it('2 risottos tapés : 5 restent à choisir, puis la truite les prend', () => {
    const risotto = calc(servirA(depart, 'Volaille', ['v'], { texte: 'Risotto' }));
    expect(risotto.plats.map(p => p.qte)).toEqual([8, 7]);
    const deux = calc({ ...risotto, plats: [volaille(risotto), { texte: 'Risotto', qte: 2, remplace: 'Volaille', pour: ['v'], saisi: true }] });
    expect(resteAAdapter(deux, volaille(deux), profils, [], []).map(p => [p.id, p.nb])).toEqual([['v', 5]]);
    const truite = calc(servirA(deux, 'Volaille', ['v'], { texte: 'Truite' }));
    expect(truite.plats.map(p => p.qte)).toEqual([8, 2, 5]);
    expect(resteAAdapter(truite, volaille(truite), profils, [], [])).toEqual([]);
    expect(noms(truite)).toEqual(['2 sans viande', '5 sans viande']);
    // 3 risottos finalement : la truite suit
    const trois = calc({ ...truite, plats: truite.plats.map(p => ('texte' in p && p.texte === 'Risotto' ? { ...p, qte: 3 } : p)) });
    expect(trois.plats.map(p => p.qte)).toEqual([8, 3, 4]);
  });

  it('groupe déjà enregistré : la truite reliée par « Pour qui » ne nomme que sa part', () => {
    const n: Niveau = { nom: 'Plat', plats: [{ texte: 'Volaille', qte: 8 }, { texte: 'Risotto', qte: 2, remplace: 'Volaille', pour: ['v'] }, { texte: 'Truite', qte: 5, pour: ['v'] }] };
    expect(noms(n).slice(0, 1)).toEqual(['2 sans viande']);
    expect(personnesDuPlat(n.plats[2] as Niveau['plats'][number], profils).map(p => p.nb)).toEqual([5]);
    const relie = calc(servirA({ ...n, plats: n.plats.map(p => ({ ...p, saisi: true })) }, 'Volaille', ['v'], { texte: 'Truite' }));
    expect(noms(relie)).toEqual(['2 sans viande', '5 sans viande']);
  });
});

describe('plat réservé à certaines personnes (« Pour qui »)', () => {
  const profils: Profil[] = [{ id: 'v', nb: 7, allergenes: [], regimes: ['Sans viande'] }, { id: 'f', nb: 1, allergenes: ['F enceinte'], regimes: [] }];
  const niveau = (cuite: Partial<Niveau['plats'][number]>): Niveau => ({ nom: 'Plat', plats: [
    { texte: 'Volaille bien cuite', qte: 1, pour: ['f'], ...cuite }, { texte: 'Volaille BBQ', qte: 7 },
    { texte: 'Risotto', qte: 2, remplace: 'Volaille BBQ', pour: ['v'] }, { texte: 'Truite', qte: 5, remplace: 'Volaille BBQ', pour: ['v'] },
  ] });
  const alertes = (n: Niveau, p = profils) => alertesMenu([n], p, [], []).map(a => [a.plat, a.personnes, a.adapte === true]);
  const reste = (n: Niveau) => resteAAdapter(n, n.plats[0] as Niveau['plats'][number], profils, [], []).map(p => p.id);

  it('les autres ne le mangent pas : ni alerte ni plat à choisir pour eux', () => {
    expect(alertes(niveau({}))).toEqual([['Volaille BBQ', 7, true]]);
    expect(reste(niveau({}))).toEqual([]);
    // sans nombre, à côté de plats qui en ont un : réservé aussi
    expect(alertes(niveau({ qte: null }))).toEqual([['Volaille BBQ', 7, true]]);
    expect(reste(niveau({ qte: null }))).toEqual([]);
  });
  it('plus de plats que de personnes reliées, ou aucun nombre dans le niveau : tout le monde reste vérifié', () => {
    expect(alertes(niveau({ qte: 3 }))[0]).toEqual(['Volaille bien cuite', 7, false]);
    expect(reste(niveau({ qte: 3 }))).toEqual(['v']);
    expect(alertes({ nom: 'Plat', plats: [{ texte: 'Volaille bien cuite', qte: null, pour: ['f'] }] })).toEqual([['Volaille bien cuite', 7, false]]);
  });
  it('la personne reliée est elle-même concernée : l\'alerte reste, pour elle seule', () => {
    const p: Profil[] = [profils[0] as Profil, { id: 'f', nb: 1, allergenes: [], regimes: ['Sans viande'] }];
    expect(alertes(niveau({}), p)[0]).toEqual(['Volaille bien cuite', 1, false]);
  });
});

describe('une personne qui a son propre plat à un temps', () => {
  const profils: Profil[] = [{ id: 'a', nb: 1, allergenes: ['Vinaigre'], regimes: [] }, { id: 'b', nb: 1, allergenes: [], regimes: ['Sans viande'] }];
  const niveau = (base: number): Niveau => ({ nom: 'Temps 1', plats: [
    { texte: 'Tartare de veau, vinaigre', qte: base }, { texte: 'Tartare maison', qte: 1, pour: ['a'] }, { texte: 'Betterave', qte: 1, pour: ['b'] },
  ] });
  const alertes = (n: Niveau, taille?: { pax: number; enfants: number }) => alertesMenu([n], profils, [], [], taille).map(a => [a.plat, a.personnes]);
  const reste = (n: Niveau, convives?: number) => resteAAdapter(n, n.plats[0] as Niveau['plats'][number], profils, [], [], convives).map(p => p.id);

  it('nombres justes : elle n\'est plus vérifiée contre les autres plats du temps', () => {
    expect(alertes(niveau(10), { pax: 12, enfants: 0 })).toEqual([]);
    expect(reste(niveau(10), 12)).toEqual([]);
  });
  it('nombres qui ne tombent pas juste, ou effectif inconnu : tout le monde reste vérifié', () => {
    expect(alertes(niveau(12), { pax: 12, enfants: 0 })).toEqual([['Tartare de veau, vinaigre', 2]]);
    expect(reste(niveau(12), 12)).toEqual(['a', 'b']);
    expect(alertes(niveau(10))).toEqual([['Tartare de veau, vinaigre', 2]]);
  });
  it('ligne de personnes servie en partie seulement : elle reste vérifiée', () => {
    const p: Profil[] = [{ id: 'a', nb: 2, allergenes: ['Vinaigre'], regimes: [] }];
    const n: Niveau = { nom: 'T', plats: [{ texte: 'Tartare, vinaigre', qte: 11 }, { texte: 'Tartare maison', qte: 1, pour: ['a'] }] };
    expect(alertesMenu([n], p, [], [], { pax: 12, enfants: 0 }).map(a => a.personnes)).toEqual([2]);
  });
  it('plat adapté d\'un autre plat : la personne n\'est comptée que là où elle est remplacée', () => {
    const n: Niveau = { nom: 'Temps 2', plats: [
      { texte: 'Magret de canard, vinaigre', qte: 10 }, { texte: 'Risotto', qte: 1, remplace: 'Magret de canard, vinaigre', pour: ['b'] }, { texte: 'Magret maison', qte: 1, pour: ['a'] },
    ] };
    expect(alertesMenu([n], profils, [], [], { pax: 12, enfants: 0 }).map(a => [a.plat, a.personnes, a.adapte])).toEqual([['Magret de canard, vinaigre', 1, true]]);
  });
});

describe('repère « A » des personnes à plus de deux restrictions', () => {
  const profils: Profil[] = [
    { id: 'x', nb: 2, allergenes: [], regimes: ['Sans viande', 'Sans alcool'] },
    { id: 'a', nb: 1, allergenes: ['Tomate', 'Vinaigre'], regimes: ['Sans viande'] },
    { id: 'e', nb: 1, allergenes: ['Kiwi', 'Ail', 'Curry'], regimes: [], enfant: true },
  ];
  const r = reperes(profils);
  it('une lettre par ligne longue, dans l\'ordre', () => {
    expect([...r]).toEqual([['a', 'A'], ['e', 'B']]);
    expect(libelleServis(profils, r)).toBe('2 sans viande · sans alcool, 1 pers. A, 1 enfant B');
  });
  it('à la suite d\'un plat adapté aussi, même pour un seul motif', () => {
    expect(restrictionsServies({ texte: 'Salade tomate' }, profils.slice(0, 2), [], [], r)).toBe('1 pers. A');
    expect(restrictionsServies({ texte: 'Salade tomate' }, profils.slice(0, 2), [], [])).toBe('1 tomate');
  });
});
