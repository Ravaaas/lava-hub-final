// Plats à adapter : régimes (végétarien, végétalien, sans viande, sans porc, sans alcool, halal) et mots généraux écrits à la main (fromage, viande…).
import { describe, expect, it } from 'vitest';
import { alertesMenu, propositionsPour, restrictionsServies } from './menus';
import { chercherMot, contientExclu, familleDuMot, motsAvantSans, motsExclus, sansExclusions, trouverPourRegime, trouverTerme, FAMILLES } from '../../../supabase/functions/recap-groupes/aliments';
import * as srv from '../../../supabase/functions/recap-groupes/domaine';
import type { Fiche, FicheRecette, Niveau, Profil } from './types';

const regime = (r: string, ...textes: string[]) => trouverPourRegime(r, textes)?.terme;

describe('régimes : aliments exclus repérés dans le nom, les éléments et les ingrédients', () => {
  it('végétarien : viandes, volailles, poissons, fruits de mer', () => {
    expect(regime('Végétarien', 'TARTARE DE VEAU, GARUM ANCHOIS, CACAHUÈTE')).toBe('veau');
    expect(regime('Végétarien', 'Magret de canard laqué')).toBe('canard');
    expect(regime('Végétarien', 'TRUITE DES PYRÉNÉES, BETTERAVE JAUNE')).toBe('truite');
    expect(regime('Végétarien', 'HUÎTRE, YUZUKOSHO, AIL DES OURS, SOBACHA')).toBe('huître');
    expect(regime('Végétarien', 'Saint-Jacques snackées')).toBe('saint-jacques');
    expect(regime('Végétarien', 'Cassolette de Saint Jacques')).toBe('saint-jacques');
    expect(regime('Végétarien', 'BŒUF AXURIA, PLEUROTES, OIGNON NOIR')).toBe('bœuf');
    expect(regime('Végétarien', 'Risotto de céleri, champignons, parmesan')).toBeUndefined();   // fromage et œuf permis
    expect(regime('Végétarien', 'Œuf parfait, velouté butternut')).toBeUndefined();
  });

  it('végétalien : en plus lait, fromage, œuf, miel, beurre, crème', () => {
    expect(regime('Végétalien', 'Œuf parfait')).toBe('œuf');
    expect(regime('Végétalien', 'Tarte au miel')).toBe('miel');
    expect(regime('Végétalien', 'CRÈME', 'CURRY')).toBe('crème');
    expect(regime('Végétalien', 'Fondue de comté')).toBe('comté');
    expect(regime('Végétalien', 'Mayonnaise maison')).toBe('mayonnaise');
    expect(regime('Végétalien', 'Veau')).toBe('veau');
    // lait et crème végétaux : pas du laitage
    expect(regime('Végétalien', 'RIZ AU LAIT COCO, SORBET ANANAS GINGEMBRE')).toBeUndefined();
    expect(regime('Végétalien', 'Lait d\'amande', 'Crème de coco', 'Beurre de cacahuète', 'Crème de marron')).toBeUndefined();
    expect(regime('Végétalien', 'Riz au lait')).toBe('lait');
  });

  it('sans viande, sans porc, sans alcool, halal', () => {
    expect(regime('Sans viande', 'Poulet rôti')).toBe('poulet');
    expect(regime('Sans viande', 'Saumon mi-cuit')).toBeUndefined();   // le poisson est permis
    expect(regime('Sans porc', 'Salade, lardons et jambon cru')).toBe('jambon');
    expect(regime('Sans porc', 'Poulet rôti')).toBeUndefined();
    expect(regime('Sans alcool', 'Sauce au vin blanc')).toBe('vin');
    expect(regime('Sans alcool', 'Vinaigrette au vinaigre de cidre')).toBeUndefined();   // cidre est un alcool, vinaigre de cidre non
    expect(regime('Sans alcool', 'Vinaigre balsamique')).toBeUndefined();
    expect(regime('Halal', 'Pâtes au chorizo')).toBe('chorizo');
    expect(regime('Halal', 'Poulet au rhum')).toBe('rhum');
    expect(regime('Halal', 'Poulet rôti')).toBeUndefined();
    expect(regime('Casher', 'Jambon')).toBeUndefined();   // aucune détection pour le casher
  });

  it('allergènes déclarés sur la fiche du plat : végétarien et végétalien', () => {
    expect(trouverPourRegime('Végétarien', ['PLAT SANS DÉTAIL'], ['Poisson'])?.terme).toBe('Poisson');
    expect(trouverPourRegime('Végétarien', ['PLAT SANS DÉTAIL'], ['Lactose'])).toBeUndefined();
    expect(trouverPourRegime('Végétalien', ['PLAT SANS DÉTAIL'], ['Lactose'])?.terme).toBe('Lactose');
  });
});

describe('mots généraux écrits à la main', () => {
  it('la famille désignée par un mot, au singulier ou au pluriel', () => {
    expect(familleDuMot('Fromages')).toBe(FAMILLES.fromage);
    expect(familleDuMot(' fruits de mer ')).toBe(FAMILLES['fruits de mer']);
    expect(familleDuMot('Viande')).toBe(FAMILLES.viande);
    expect(familleDuMot('Produits laitiers')).toBe(FAMILLES.laitage);
    expect(familleDuMot('Kiwi')).toBeUndefined();
  });
  it('un mot général trouve ses aliments', () => {
    const cherche = (mot: string, ...t: string[]) => { const f = familleDuMot(mot); return f && trouverTerme(f.termes, t, f.sans)?.terme; };
    expect(cherche('Fromage', 'Tarte fine au Brie et noix')).toBe('brie');
    expect(cherche('Fromage', 'Crème de coco')).toBeUndefined();
    expect(cherche('Fruits de mer', 'Linguine, palourdes, ail')).toBe('palourde');
    expect(cherche('Viande', 'Daube de joue')).toBe('daube');
    expect(cherche('Alcool', 'Poires pochées au vin')).toBe('vin');
    expect(cherche('Fruits rouges', 'Pavlova fraises et framboises')).toBe('fraise');
    expect(cherche('Champignons', 'Fricassée de girolles')).toBe('girolle');
    expect(cherche('Viande', 'Champignons pied de mouton')).toBeUndefined();
  });
});

describe('plats à adapter avec régimes et mots généraux', () => {
  const frs = [
    { id: 'a', nom: 'TARTARE DE VEAU, GARUM ANCHOIS, CACAHUÈTE', allergenes: ['Poisson', 'Arachide'], elements: [] },
    { id: 'b', nom: 'BETTERAVE, OIGNON, CACAHUÈTE, CAFÉ, ORANGE', allergenes: [], elements: [] },
    { id: 'c', nom: 'VANILLE, COCO, MANGUE, PATATE DOUCE, MACIS', allergenes: ['Lactose'], elements: [{ type: 'fiche', id: 'g' }] },
  ] as unknown as FicheRecette[];
  const fiches = [{ id: 'g', nom: 'CHOCOLAT IVOIRE', ingredients: [{ nom: 'CRÈME' }, { nom: 'Fromage frais' }] }] as unknown as Fiche[];
  const niveaux: Niveau[] = [{ nom: 'Entrée', plats: [{ frId: 'a', qte: 5 }, { frId: 'b', qte: 5 }] }, { nom: 'Dessert', plats: [{ frId: 'c', qte: 10 }] }];
  const profils: Profil[] = [
    { id: '1', nb: 1, allergenes: [], regimes: ['Végétarien'] },
    { id: '2', nb: 2, allergenes: ['Fromage'], regimes: ['Sans porc'] },
    { id: '3', nb: 1, allergenes: ['Cacahuète'], regimes: [] },
  ];
  const brutes = [
    { id: 'a', nom: frs[0]?.nom, allergenes: 'Poisson, Arachide', sous_recettes: [] },
    { id: 'b', nom: frs[1]?.nom, allergenes: '', sous_recettes: [] },
    { id: 'c', nom: frs[2]?.nom, allergenes: 'Lactose', sous_recettes: [{ id: 'g' }] },
  ];

  it('une personne qui ne mange pas de viande : les plats avec viande ou poisson sont à adapter', () => {
    const a = alertesMenu(niveaux, profils, frs, fiches);
    expect(a.map(x => x.plat)).toEqual(['TARTARE DE VEAU, GARUM ANCHOIS, CACAHUÈTE', 'BETTERAVE, OIGNON, CACAHUÈTE, CAFÉ, ORANGE', 'VANILLE, COCO, MANGUE, PATATE DOUCE, MACIS']);
    expect(a[0]).toMatchObject({ allergenes: ['Cacahuète', 'Végétarien'], personnes: 2 });
    expect(a[0]?.indices).toMatchObject({ Végétarien: 'Poisson' });   // allergène déclaré sur la fiche du plat
    expect(a[1]).toMatchObject({ allergenes: ['Cacahuète'], personnes: 1 });   // « Cacahuète » écrit à la main
    expect(a[2]).toMatchObject({ allergenes: ['Fromage'], personnes: 2, indices: { Fromage: 'fromage' } });   // fromage frais dans un élément du plat
  });

  it('un seul régime sans allergie : les plats concernés sont signalés', () => {
    const solo = alertesMenu([{ nom: 'Plat', plats: [{ texte: 'Magret de canard', qte: 4 }, { texte: 'Risotto aux cèpes', qte: 6 }] }], [{ nb: 1, allergenes: [], regimes: ['Végétalien'] }], [], []);
    expect(solo).toEqual([{ plat: 'Magret de canard', allergenes: ['Végétalien'], personnes: 1, indices: { Végétalien: 'canard' } }]);
    expect(alertesMenu(niveaux, [{ nb: 1, allergenes: [], regimes: ['Casher'] }], frs, fiches)).toEqual([]);
  });

  it('plat de remplacement : pour qui il est servi (« 1 sans viande »)', () => {
    const qui = (plat: { frId: string } | { texte: string }, p: Profil[]) => restrictionsServies(plat, p, frs, fiches);
    expect(qui({ texte: 'Tartare de veau' }, [{ nb: 1, allergenes: [], regimes: ['Sans viande'] }])).toBe('1 sans viande');
    // seule la restriction contredite est écrite, pour chaque ligne de personnes concernée
    expect(qui({ texte: 'Tartare de veau' }, [{ nb: 2, allergenes: ['Gluten'], regimes: ['Végétarien', 'Halal'] }, { nb: 1, allergenes: [], regimes: ['Sans viande'] }, { nb: 3, allergenes: [], regimes: ['Sans porc'] }]))
      .toBe('2 végétarien, 1 sans viande');
    expect(qui({ frId: 'a' }, [{ nb: 1, allergenes: ['Fromage'], regimes: [] }])).toBe('');   // plus personne n'est concerné
    expect(srv.restrictionsServies({ texte: 'Tartare de veau' }, [{ nb: 1, allergenes: [], regimes: ['Sans viande'] }], [], [])).toBe('1 sans viande');
  });

  it('même résultat dans la fonction d\'envoi du lundi', () => {
    const srvFrs = brutes.map(l => srv.lireFicheRecette(l as Record<string, unknown>));
    const srvFiches = [srv.lireFiche({ id: 'g', nom: 'CHOCOLAT IVOIRE', ingredients: [{ nom: 'CRÈME' }, { nom: 'Fromage frais' }] })];
    expect(srv.alertesMenu(niveaux as never, profils, srvFrs, srvFiches)).toEqual(alertesMenu(niveaux, profils, frs, fiches));
  });
});

describe('alternatives proposées à la place d\'un plat en conflit : la carte actuelle seulement', () => {
  const frs = [
    { id: 't', nom: 'TARTARE DE VEAU, GARUM ANCHOIS', statut: 'carte', allergenes: [], elements: [] },
    { id: 'r', nom: 'RISOTTO DE CÈPES', statut: 'carte', allergenes: [], elements: [] },
    { id: 'h', nom: 'HOUMOUS BETTERAVE', statut: 'partages', allergenes: ['Sésame'], elements: [] },
    { id: 'p', nom: 'POULET RÔTI', statut: 'carte', allergenes: [], elements: [] },
    { id: 'c', nom: 'COURGE RÔTIE, CHÈVRE', statut: 'carte', allergenes: ['Lactose'], elements: [] },
    { id: 'a', nom: 'ANCIEN PLAT VÉGÉTAL', statut: 'archive', allergenes: [], elements: [] },
    { id: 'b', nom: 'BEST OF VÉGÉTAL', statut: 'bestof', allergenes: [], elements: [] },
    { id: 'l', nom: 'LENTILLES DU LUNCH', statut: 'lunch', allergenes: [], elements: [] },
    { id: 'z', nom: 'ZUCCHINI GRILLÉ', statut: 'partages', allergenes: [], elements: [] },
  ] as unknown as FicheRecette[];
  // « Velouté de potimarron » est un plat libre du niveau, « BEST OF VÉGÉTAL » est hors carte : ni l'un ni l'autre n'est proposé
  const niveaux: Niveau[] = [{ nom: 'Entrée', plats: [{ frId: 't', qte: 8 }, { frId: 'r', qte: null }, { texte: 'Velouté de potimarron', qte: null }, { frId: 'b', qte: null }] }];
  const noms = (l: ReturnType<typeof propositionsPour>) => l.map(x => `${x.origine}:${x.nom}`);
  const conflit = niveaux[0]?.plats[0];

  it('autres plats du niveau à la carte, puis toutes les fiches de la carte (Carte, Partages, Lunch)', () => {
    if (!conflit) throw new Error('plat absent');
    const profils: Profil[] = [{ nb: 1, allergenes: [], regimes: ['Sans viande'] }];
    expect(noms(propositionsPour(niveaux, 0, conflit, profils, frs, [], 10))).toEqual([
      'niveau:RISOTTO DE CÈPES', 'fiches:COURGE RÔTIE, CHÈVRE', 'fiches:HOUMOUS BETTERAVE', 'fiches:LENTILLES DU LUNCH', 'fiches:ZUCCHINI GRILLÉ']);
    // jamais : le plat en conflit, une viande, une fiche archivée, un Best of, un plat libre
    expect(noms(propositionsPour(niveaux, 0, conflit, profils, frs, [], 10)).join('|')).not.toMatch(/TARTARE|POULET|ANCIEN|BEST OF|potimarron/);
    expect(propositionsPour(niveaux, 0, conflit, profils, frs, [], 2)).toHaveLength(2);
  });

  it('compatible avec TOUTES les restrictions des personnes concernées', () => {
    if (!conflit) throw new Error('plat absent');
    const profils: Profil[] = [{ nb: 1, allergenes: [], regimes: ['Sans viande'] }, { nb: 1, allergenes: ['Sésame'], regimes: ['Végétalien'] }];
    // sésame (houmous), lactose déclaré (courge au chèvre : végétalien) exclus
    expect(noms(propositionsPour(niveaux, 0, conflit, profils, frs, [], 10))).toEqual(['niveau:RISOTTO DE CÈPES', 'fiches:LENTILLES DU LUNCH', 'fiches:ZUCCHINI GRILLÉ']);
  });

  it('aucune proposition quand rien n\'est contredit, ou quand rien ne convient à la carte', () => {
    if (!conflit) throw new Error('plat absent');
    expect(propositionsPour(niveaux, 0, conflit, [{ nb: 1, allergenes: ['Gluten'], regimes: [] }], frs, [])).toEqual([]);
    expect(propositionsPour(niveaux, 5, conflit, [{ nb: 1, allergenes: [], regimes: ['Sans viande'] }], frs, [])).toEqual([]);
    const horsCarte = frs.map(f => ({ ...f, statut: f.id === 't' ? 'carte' : 'archive' })) as unknown as FicheRecette[];
    expect(propositionsPour(niveaux, 0, conflit, [{ nb: 1, allergenes: [], regimes: ['Sans viande'] }], horsCarte, [])).toEqual([]);
  });
});

describe('allergie écrite à la main, vinaigres, « sans » dans un plat écrit à la main', () => {
  it('au pluriel ou au singulier : l\'ingrédient est trouvé', () => {
    expect(chercherMot('Oignons', ['FOND BLANC', 'OIGNON'])).toBe('OIGNON');
    expect(chercherMot('Oignons rouges', ['OIGNON ROUGE'])).toBe('OIGNON ROUGE');
    expect(chercherMot('Noisette', ['NOISETTES TORRÉFIÉES'])).toBe('NOISETTES TORRÉFIÉES');
    expect(chercherMot('Anchois', ['GARUM ANCHOIS'])).toBe('GARUM ANCHOIS');
    expect(chercherMot('Ail', ['Caille rôtie'])).toBeUndefined();
    expect(chercherMot('Ails', ['AIL'])).toBe('AIL');
  });
  it('un vinaigre de cidre ou de vin n\'est pas de l\'alcool', () => {
    for (const v of ['VINAIGRE CIDRE', 'VINAIGRE DE CIDRE', 'Vinaigre de vin rouge', 'Vinaigre de vin de Xérès', 'vinaigre de xérès', 'Vinaigre de vieux vin']) expect(regime('Sans alcool', v), v).toBeUndefined();
    expect(regime('Halal', 'VINAIGRE CIDRE')).toBeUndefined();
    expect(regime('Sans alcool', 'CIDRE BRUT')).toBe('cidre');
    expect(regime('Sans alcool', 'Vinaigre blanc, vin blanc')).toBe('vin');
    expect(regime('Sans alcool', 'VINAIGRE CIDRE', 'Sauce au cidre')).toBe('cidre');
  });
  it('les mots qui suivent « sans », jusqu\'à la ponctuation ou « avec », ne comptent pas', () => {
    expect(sansExclusions('Magret sans vinaigre agrume').trim()).toBe('Magret');
    expect(sansExclusions('Tartare sans vinaigre, gel citron')).toContain('gel citron');
    expect(sansExclusions('Salade sans noix avec citron')).toContain('avec citron');
    expect(sansExclusions('Sauce sansho')).toBe('Sauce sansho');
    // plat adapté : ce qu'il exclut, et le nom du plat de base écrit avant « sans »
    expect(motsExclus('TARTARE DE VEAU SANS ANCHOIS')).toEqual(['anchois']);
    expect(motsExclus('Tartare sans oignon ni ail')).toEqual(['oignon', 'ail']);
    expect(motsAvantSans('TARTARE DE VEAU SANS ANCHOIS')).toEqual(['tartare', 'veau']);
    expect(motsAvantSans('Bœuf à l\'ail, sans tempura')).toEqual(['boeuf', 'ail']);
    expect(motsAvantSans('Sans gluten')).toEqual([]);
    expect(motsAvantSans('Sauce sansho')).toEqual(['sauce', 'sansho']);
    // ce qu'un plat adapté exclut se retrouve même si les mots sont séparés ou si un petit mot manque, mais dans un seul texte
    expect(contientExclu('siphon cafe', ['RISOTTO ÉPEAUTRE', 'SIPHON CÉLERI CAFÉ'])).toBe(true);
    expect(contientExclu('huile d olive', ['HUILE OLIVE'])).toBe(true);
    expect(contientExclu('anchois', ['MAYONNAISE GARUM ANCHOIS'])).toBe(true);
    expect(contientExclu('noisettes', ['NOISETTE TORRÉFIÉE'])).toBe(true);
    expect(contientExclu('siphon cafe', ['SIPHON CÉLERI', 'CAFÉ MOULU'])).toBe(false);
    expect(contientExclu('ail', ['Caille rôtie'])).toBe(false);
    expect(contientExclu('de', ['Jus de veau'])).toBe(false);
    const libre = (texte: string, ...allergenes: string[]) => alertesMenu([{ nom: 'P', plats: [{ texte, qte: 1 }] }], [{ nb: 1, allergenes, regimes: [] }], [], []);
    expect(libre('Magret sans vinaigre agrume', 'Vinaigre', 'Agrume')).toEqual([]);
    expect(libre('Tartare sans vinaigre, gel citron', 'Vinaigre', 'Agrume').map(a => [a.allergenes, a.indices?.['Agrume']])).toEqual([[['Agrume'], 'citron']]);
    expect(libre('Poulet sans peau, oignons confits', 'Oignon').map(a => [a.allergenes, a.indices])).toEqual([[['Oignon'], undefined]]);
  });
});
