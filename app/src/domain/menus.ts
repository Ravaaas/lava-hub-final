// Menus et composition des groupes. Les règles que l'email du lundi applique aussi (plats servis, plats à adapter, personnes en face
// d'un plat…) n'existent qu'une fois, dans supabase/functions/recap-groupes/domaine.ts : elles sont réexportées ici.
// Ce fichier garde ce qui ne sert qu'à l'app : le formulaire (nombres calculés, propositions) et l'enregistrement.
import type { Fiche, FicheRecette, Groupe, Menu, Niveau, Plat, PlatCompte, Profil, Service } from './types';
import { ALLERGENES } from './allergenes';
import { norm } from '../../../supabase/functions/recap-groupes/aliments';
import {
  alertesMenu, clePlat, contredit, convivesDe, effectif, estRemplacant, exigences, niveauxDuGroupe, niveauxDuMenu, partager, partsAdaptees,
  personnesConcernees, platAffiche, profilsDe, servicesAffiches, servisAPart, type Alerte, type PlatAffiche,
} from '../../../supabase/functions/recap-groupes/domaine';

export {
  alertesMenu, clePlat, effectif, estAllergieLibre, estRemplacant, libelleNb, libelleProfil, libelleServis, mangeursDe, niveauxDuGroupe, niveauxDuMenu,
  partsAdaptees, personnesConcernees, personnesDuPlat, platAffiche, platsCommandes, profilsDe, reperes, restrictionsServies, servicesAffiches, servisPar,
  tempsFixes, totalNiveau,
} from '../../../supabase/functions/recap-groupes/domaine';
export type { Alerte, PlatAffiche, Taille } from '../../../supabase/functions/recap-groupes/domaine';

/** Menus créés en un clic quand il n'y en a aucun. */
export const MENUS_DE_DEPART: readonly { nom: string; temps: readonly string[] }[] = [
  { nom: 'Lunch', temps: ['Entrée', 'Plat', 'Dessert'] },
  { nom: 'Carte du soir', temps: ['Partages', 'Plat', 'Dessert'] },
  { nom: '3 temps', temps: ['Temps 1', 'Temps 2', 'Temps 3'] },
  { nom: '5 temps', temps: ['Temps 1', 'Temps 2', 'Temps 3', 'Temps 4', 'Temps 5'] },
];

/** Plat sans lien « remplace » (lien vers un plat qui n'est plus dans le niveau). */
export const sansRemplace = (p: PlatCompte): PlatCompte => { const c = { ...p }; delete c.remplace; return c; };

export const platsDuMenu = (m: Menu, frs: readonly FicheRecette[], fiches: readonly Fiche[]): PlatAffiche[] =>
  servicesAffiches(m).flatMap(s => s.plats).map(p => platAffiche(p, frs, fiches));

/** Le menu enfant de l'onglet Menus, reconnu à son nom (« Enfant », « Menu enfant »). */
export const estMenuEnfant = (nom: string): boolean => /^(menu )?enfants?$/.test(norm(nom).trim());

/** Niveaux enfant d'un groupe qui a des enfants : ceux du menu enfant, sinon un plat et un dessert à composer. */
export function niveauxEnfant(menus: readonly Menu[]): Niveau[] {
  const m = menus.find(x => estMenuEnfant(x.nom));
  return (m ? niveauxDuMenu(m) : ['Plat', 'Dessert'].map(nom => ({ nom, plats: [] }))).map(n => ({ ...n, enfant: true }));
}

/** Allergie saisie à la main : l'allergène réglementaire s'il est écrit autrement (« gluten » → « Gluten »), sinon le texte nettoyé. */
export function allergieSaisie(t: string): string {
  const propre = t.replace(/\s+/g, ' ').trim();
  return ALLERGENES.find(x => norm(x) === norm(propre)) ?? (propre.charAt(0).toUpperCase() + propre.slice(1));
}

const sommeNb = (l: readonly Profil[]) => l.reduce((t, x) => t + x.nb, 0);

/**
 * Nombres calculés tout seuls (jamais sur un nombre tapé à la main, `saisi`) :
 * le seul plat d'un niveau = ses convives moins ceux qu'il contredit ; un plat de remplacement relié à des personnes = leur nombre.
 * Un niveau à plusieurs plats au choix reste à remplir : la répartition n'est pas connue. Exception, menu enfant :
 * quand tous les autres choix ont un nombre tapé, le dernier prend les enfants qui restent.
 */
export function repartirNombres(niveaux: readonly Niveau[], pax: number, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], enfants = 0): Niveau[] {
  return niveaux.map(n => {
    const convives = effectif(n, pax, enfants);
    const concernes = profilsDe(profils, n.enfant);
    const bases = n.plats.filter(p => !estRemplacant(n, p));
    const adaptes = nombresAdaptes(n, concernes, frs, fiches);
    return { ...n, plats: n.plats.map(p => {
      if (p.saisi) return p;
      if (estRemplacant(n, p)) return adaptes.has(p) ? { ...p, qte: adaptes.get(p) ?? null } : p;
      const autres = bases.filter(q => q !== p);
      const complement = !!n.enfant && autres.length > 0 && autres.every(q => q.saisi && q.qte !== null);
      if ((autres.length > 0 && !complement) || convives <= 0) return p;
      // déjà servis : les autres choix, et les plats adaptés rangés sous eux
      const ailleurs = autres.reduce((t, q) => t + (q.qte ?? 0), 0)
        + n.plats.filter(q => estRemplacant(n, q) && q.remplace !== clePlat(p)).reduce((t, q) => t + (q.qte ?? 0), 0);
      const reste = convives - (complement ? ailleurs : 0) - sommeNb(personnesConcernees(p, concernes, frs, fiches));
      return { ...p, qte: reste > 0 ? reste : null };
    }) };
  });
}

/**
 * Nombre automatique de chaque plat adapté relié à des personnes : ce qui reste d'elles après les nombres tapés sur les autres plats adaptés
 * du même plat (7 sans viande dont 2 risottos tapés : 5 pour le plat suivant).
 */
function nombresAdaptes(n: Niveau, concernes: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[]): Map<PlatCompte, number | null> {
  const out = new Map<PlatCompte, number | null>();
  for (const b of n.plats.filter(p => !estRemplacant(n, p))) {
    const lignes = n.plats.filter(p => estRemplacant(n, p) && p.remplace === clePlat(b));
    if (!lignes.length) continue;
    const auto = lignes.filter(p => !p.saisi && p.pour?.length);
    const { reste } = partager(lignes.filter(p => p.saisi && p.qte !== null), personnesConcernees(b, convivesDe(n, b, concernes), frs, fiches));
    let libres = reste;
    for (const p of auto) {
      const servis = libres.filter(x => x.id !== undefined && p.pour?.includes(x.id));
      out.set(p, sommeNb(servis) || null);
      libres = libres.filter(x => !servis.includes(x));
    }
  }
  return out;
}

/** Groupe rouvert : un nombre enregistré qui n'est pas celui du calcul a été tapé à la main, on le garde. */
export function marquerNombresSaisis(niveaux: readonly Niveau[], pax: number, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], enfants = 0): Niveau[] {
  const calcules = repartirNombres(niveaux.map(n => ({ ...n, plats: n.plats.map(p => ({ ...p, qte: null })) })), pax, profils, frs, fiches, enfants);
  return niveaux.map((n, i) => {
    const marque: Niveau = { ...n, plats: n.plats.map((p, j) => (p.qte !== null && p.qte !== calcules[i]?.plats[j]?.qte ? { ...p, saisi: true } : p)) };
    if (!n.enfant) return marque;
    // menu enfant : le dernier choix, s'il est le complément des autres, redevient automatique
    for (let j = marque.plats.length - 1; j >= 0; j--) {
      const p = marque.plats[j];
      if (!p?.saisi || estRemplacant(marque, p)) continue;
      const essai = { ...marque, plats: marque.plats.map((q, k) => (k === j ? { ...q, qte: null, saisi: false } : q)) };
      const calcule = repartirNombres([essai], pax, profils, frs, fiches, enfants)[0]?.plats[j]?.qte;
      return calcule === p.qte ? { ...marque, plats: marque.plats.map((q, k) => (k === j ? { ...n.plats[j] ?? q } : q)) } : marque;
    }
    return marque;
  });
}

/**
 * Personnes pour qui il reste un plat adapté à choisir sous le plat `b` du niveau, avec leur nombre : celles qu'il contredit moins celles
 * que les plats de remplacement servent déjà. Rien si `b` n'est servi à personne au choix (d'autres plats ont un nombre, pas lui).
 */
export function resteAAdapter(n: Niveau, b: PlatCompte, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], convives = 0): Profil[] {
  if (estRemplacant(n, b)) return [];
  const bases = n.plats.filter(p => !estRemplacant(n, p));
  if (b.qte === null && bases.length > 1 && bases.some(p => p.qte !== null)) return [];
  const aPart = new Set([...servisAPart(n, b, profils, convives)].map(x => x.id));
  return partsAdaptees(n, b, profils, frs, fiches).reste.filter(x => !aPart.has(x.id));
}

/** Sert `plat` aux personnes `ids` à la place du plat de clé `cible` : complète le remplaçant déjà là, relie un plat du niveau, ou l'ajoute. */
export function servirA(n: Niveau, cible: string, ids: readonly string[], plat: Plat): Niveau {
  const cle = clePlat(plat);
  if (cle === cible) return n;
  const deja = n.plats.find(p => p.remplace === cible && clePlat(p) === cle) ?? n.plats.find(p => p.remplace === undefined && clePlat(p) === cle);
  if (!deja) return { ...n, plats: [...n.plats, { ...plat, qte: null, remplace: cible, pour: [...ids] }] };
  return { ...n, plats: n.plats.map(p => {
    if (p !== deja) return p;
    const relie: PlatCompte = { ...p, remplace: cible, pour: [...new Set([...(p.pour ?? []), ...ids])] };
    // déjà adapté et servi à de nouvelles personnes : son nombre se recalcule
    return p.remplace === cible ? { ...sansSaisi(relie), qte: null } : relie;
  }) };
}

/** Plat proposé à la place d'un plat en conflit, et d'où il vient : autre plat du niveau ou fiche recette de la carte. */
export interface Proposition { plat: Plat; nom: string; origine: 'niveau' | 'fiches' }

/** Statuts des fiches recette qui forment la carte actuelle (Best of et archivées n'en font pas partie). */
export const STATUTS_CARTE: readonly string[] = ['carte', 'partages', 'lunch'];

/** Statuts proposés pour adapter un niveau : la carte, et les plats enfant pour le menu enfant. */
export const statutsProposes = (n: Pick<Niveau, 'enfant'>): readonly string[] => (n.enfant ? [...STATUTS_CARTE, 'enfant'] : STATUTS_CARTE);

/**
 * Alternatives au plat en conflit du niveau `iNiveau` : des plats de la CARTE ACTUELLE (fiches recette Carte, Partages et Lunch)
 * qui ne contredisent AUCUNE restriction des personnes concernées (régimes, allergies, mots libres), au plus `max`.
 * On cherche d'abord les autres plats du niveau qui sont à la carte (jamais un plat libre), puis toutes les autres fiches de la carte.
 */
export function propositionsPour(
  niveaux: readonly Niveau[], iNiveau: number, conflit: PlatCompte, profils: readonly Profil[],
  frs: readonly FicheRecette[], fiches: readonly Fiche[], max = 4,
): Proposition[] {
  const niveau = niveaux[iNiveau];
  if (!niveau) return [];
  const tous = exigences(profils);
  const concernes = contredit(conflit, platAffiche(conflit, frs, fiches).allergenes, profils, tous.regimes, tous.libres, frs, fiches).touches;
  if (!concernes.length) return [];
  const ex = exigences(concernes);
  const compatible = (p: Plat) => contredit(p, platAffiche(p, frs, fiches).allergenes, concernes, ex.regimes, ex.libres, frs, fiches).touches.length === 0;
  const alaCarte = new Set(frs.filter(f => statutsProposes(niveau).includes(f.statut)).map(f => f.id));
  const vues = new Set<string>([clePlat(conflit)]);
  const out: Proposition[] = [];
  const essayer = (p: Plat, origine: Proposition['origine']) => {
    if (out.length >= max || !('frId' in p) || !alaCarte.has(p.frId)) return;
    if (vues.has(p.frId)) return;
    vues.add(p.frId);
    if (compatible(p)) out.push({ plat: p, nom: platAffiche(p, frs, fiches).nom, origine });
  };
  for (const q of niveau.plats) if (q.remplace === undefined && 'frId' in q) essayer({ frId: q.frId }, 'niveau');
  for (const f of frs.filter(x => alaCarte.has(x.id)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))) essayer({ frId: f.id }, 'fiches');
  return out;
}

/** Plats du menu d'un groupe qui contiennent une allergie déclarée par le groupe. */
export const alertesGroupe = (g: Groupe, menus: readonly Menu[], frs: readonly FicheRecette[], fiches: readonly Fiche[]): Alerte[] =>
  alertesMenu(niveauxDuGroupe(g, menus), g.profils, frs, fiches, g);

/** « Conflit : CASSOLETTE (Moutarde) +1 » pour la carte d'un groupe ; les plats déjà adaptés n'y figurent pas. */
export const resumeAlertes = (toutes: readonly Alerte[]): string => {
  const a = toutes.filter(x => !x.adapte);
  return a[0] ? `Conflit : ${a[0].plat} (${a[0].allergenes.join(', ')})${a.length > 1 ? ` +${a.length - 1}` : ''}` : '';
};

/** Personnes liées au plat : celles qui n'existent plus (`profils` connus) sont retirées. */
function pourNettoye(p: PlatCompte, profils: readonly Profil[]): PlatCompte {
  if (!p.pour) return p;
  const c = { ...p };
  const ids = p.pour.filter(i => profils.some(x => x.id === i));
  if (ids.length) c.pour = ids; else delete c.pour;
  return c;
}

function sansSaisi(p: PlatCompte): PlatCompte {
  if (p.saisi === undefined) return p;
  const c = { ...p };
  delete c.saisi;
  return c;
}

/**
 * Niveaux nettoyés avant enregistrement : plats vers des fiches supprimées et plats libres vides retirés, puis niveaux sans plat retirés ;
 * lien « remplace » retiré s'il ne désigne plus un autre plat du niveau ; personnes liées retirées si leur ligne n'existe plus (`profils` donnés).
 */
export function niveauxAEnregistrer(niveaux: readonly Niveau[], frs: readonly FicheRecette[], profils?: readonly Profil[]): Niveau[] {
  return niveaux
    .map(n => ({ ...n, nom: n.nom.trim(), plats: n.plats.filter(p => ('frId' in p ? frs.some(f => f.id === p.frId) : p.texte.trim() !== '')).map(p => ('texte' in p ? { ...p, texte: p.texte.trim() } : p)).map(sansSaisi) }))
    .map(n => ({ ...n, plats: n.plats.map(p => (p.remplace === undefined || (p.remplace !== clePlat(p) && n.plats.some(q => clePlat(q) === p.remplace)) ? p : sansRemplace(p))) }))
    .map(n => (profils ? { ...n, plats: n.plats.map(p => pourNettoye(p, profilsDe(profils, n.enfant))) } : n))
    .filter(n => n.plats.length);
}

/** Temps nettoyés avant enregistrement : noms rognés, plats vers des fiches supprimées retirés, temps vides sans nom retirés. */
export function servicesAEnregistrer(services: readonly Service[], frs: readonly FicheRecette[]): Service[] {
  return services
    .map(s => ({ nom: s.nom.trim(), plats: s.plats.filter(p => ('frId' in p ? frs.some(f => f.id === p.frId) : p.texte.trim() !== '')) }))
    .filter(s => s.nom || s.plats.length);
}
