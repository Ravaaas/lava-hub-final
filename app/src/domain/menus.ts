import type { Fiche, FicheRecette, Groupe, Menu, Niveau, Plat, PlatCompte, Profil, Service } from './types';
import { elementsResolus } from './fichesRecette';
import { ALLERGENES } from './allergenes';
import { allergenesEvent } from './events';
import { familleDuMot, norm, REGLES_REGIMES, trouverPourRegime, trouverTerme, chercherMot, sansExclusions } from '../../../supabase/functions/recap-groupes/aliments';

/** Menus à temps fixes : leurs temps sont imposés et ne se modifient pas. */
const MENUS_FIXES: Record<string, readonly string[]> = {
  'carte du soir': ['Partages', 'Plat', 'Dessert'],
  '3 temps': ['Temps 1', 'Temps 2', 'Temps 3'],
  '5 temps': ['Temps 1', 'Temps 2', 'Temps 3', 'Temps 4', 'Temps 5'],
};
export const tempsFixes = (nom: string): readonly string[] | undefined => MENUS_FIXES[nom.trim().toLowerCase()];

/** Menus créés en un clic quand il n'y en a aucun. */
export const MENUS_DE_DEPART: readonly { nom: string; temps: readonly string[] }[] = [
  { nom: 'Lunch', temps: ['Entrée', 'Plat', 'Dessert'] },
  { nom: 'Carte du soir', temps: ['Partages', 'Plat', 'Dessert'] },
  { nom: '3 temps', temps: ['Temps 1', 'Temps 2', 'Temps 3'] },
  { nom: '5 temps', temps: ['Temps 1', 'Temps 2', 'Temps 3', 'Temps 4', 'Temps 5'] },
];

/**
 * Temps d'un menu tels qu'affichés. Pour un menu à temps fixes enregistré avant :
 * un ancien temps qui porte déjà le bon nom garde sa place (« Plat » reste « Plat ») ;
 * les temps imposés sans correspondance reprennent les anciens temps restants, dans l'ordre (« Entrée » → « Temps 1 »).
 */
export function servicesAffiches(m: Menu): Service[] {
  const noms = tempsFixes(m.nom);
  if (!noms) return m.services;
  const reste = [...m.services];
  const cle = (s: Service) => s.nom.trim().toLowerCase();
  const trouves = noms.map(n => {
    const i = reste.findIndex(s => cle(s) === n.toLowerCase());
    return i < 0 ? null : (reste.splice(i, 1)[0] ?? null);
  });
  const fixes = trouves.map((s, i) => ({ plats: (s ?? reste.shift())?.plats ?? [], nom: noms[i] ?? '' }));
  return [...fixes, ...reste];
}

export interface PlatAffiche {
  nom: string;
  allergenes: string[];
  /** Descriptif : les éléments de la fiche recette (fiches liées et éléments libres). */
  elements: string[];
}

export function platAffiche(p: Plat, frs: readonly FicheRecette[], fiches: readonly Fiche[]): PlatAffiche {
  // recette event de Yokitup : ses allergènes (traces comprises) et ses ingrédients, recopiés dans le plat
  if ('texte' in p) return p.event ? { nom: p.texte, allergenes: allergenesEvent(p.event), elements: p.event.elements.map(e => e.nom) } : { nom: p.texte, allergenes: [], elements: [] };
  const fr = frs.find(f => f.id === p.frId);
  if (!fr) return { nom: '(fiche supprimée)', allergenes: [], elements: [] };
  return { nom: fr.nom, allergenes: fr.allergenes, elements: elementsResolus(fr, fiches).map(e => e.nom) };
}

/** Clé d'un plat dans son niveau (lien « remplace ») : id de la fiche recette, ou texte du plat libre. */
export const clePlat = (p: Plat): string => ('frId' in p ? p.frId : p.texte);

/** Plat sans lien « remplace » (lien vers un plat qui n'est plus dans le niveau). */
export const sansRemplace = (p: PlatCompte): PlatCompte => { const c = { ...p }; delete c.remplace; return c; };

export const platsDuMenu = (m: Menu, frs: readonly FicheRecette[], fiches: readonly Fiche[]): PlatAffiche[] =>
  servicesAffiches(m).flatMap(s => s.plats).map(p => platAffiche(p, frs, fiches));

/** Niveaux tirés d'un menu : ses temps et ses plats, sans quantités. */
export const niveauxDuMenu = (m: Menu): Niveau[] => servicesAffiches(m).map(s => ({ nom: s.nom, plats: s.plats.map(p => ({ ...p, qte: null })) }));

/** Le menu enfant de l'onglet Menus, reconnu à son nom (« Enfant », « Menu enfant »). */
export const estMenuEnfant = (nom: string): boolean => /^(menu )?enfants?$/.test(norm(nom).trim());

/** Niveaux enfant d'un groupe qui a des enfants : ceux du menu enfant, sinon un plat et un dessert à composer. */
export function niveauxEnfant(menus: readonly Menu[]): Niveau[] {
  const m = menus.find(x => estMenuEnfant(x.nom));
  return (m ? niveauxDuMenu(m) : ['Plat', 'Dessert'].map(nom => ({ nom, plats: [] }))).map(n => ({ ...n, enfant: true }));
}

/** Nombre de convives d'un niveau : les enfants pour le menu enfant, les autres personnes pour le reste. */
export const effectif = (n: Niveau, pax: number, enfants: number): number => (n.enfant ? enfants : Math.max(0, pax - enfants));

/** Lignes de personnes d'un public : les enfants ou les adultes. */
export const profilsDe = (profils: readonly Profil[], enfant: boolean | undefined): Profil[] => profils.filter(p => !!p.enfant === !!enfant);

/** « 2 pers. », ou « 2 enfants » pour une ligne d'enfants. */
export const libelleNb = (p: Pick<Profil, 'nb' | 'enfant'>): string => (p.enfant ? `${p.nb} ${p.nb > 1 ? 'enfants' : 'enfant'}` : `${p.nb} pers.`);

/** Niveaux d'un groupe : les siens, ou à défaut ceux du menu choisi (groupes enregistrés avant les niveaux). */
export function niveauxDuGroupe(g: Groupe, menus: readonly Menu[]): Niveau[] {
  if (g.niveaux.length) return g.niveaux;
  const m = menus.find(x => x.id === g.menu_id);
  return m ? niveauxDuMenu(m) : [];
}

/** Total commandé dans un niveau et écart avec le nombre de personnes (0 = juste ; positif = plats en trop). */
export function totalNiveau(n: Niveau, pax: number): { total: number; ecart: number } {
  const total = n.plats.reduce((t, p) => t + (p.qte ?? 0), 0);
  return { total, ecart: pax > 0 ? total - pax : 0 };   // brouillon sans nombre de personnes : pas d'écart
}

/**
 * Plats d'un niveau servis au groupe, tels que la fiche les montre : dès qu'un nombre est saisi dans le niveau, seuls les plats qui ont un nombre
 * (et les plats de remplacement, même sans nombre) ; un niveau sans aucun nombre montre tous ses plats.
 */
export const platsCommandes = (n: Niveau): PlatCompte[] =>
  n.plats.some(p => p.qte !== null) ? n.plats.filter(p => p.qte !== null || p.remplace !== undefined || (p.pour?.length ?? 0) > 0) : n.plats;

/** « Gluten · Moutarde » : les allergies puis les régimes d'une ligne de personnes. */
export const libelleProfil = (p: Profil): string => [...p.allergenes, ...p.regimes].join(' · ');

/** Lignes de personnes servies avec ce plat (écrites en face du plat sur la fiche). */
export const personnesDuPlat = (p: PlatCompte, profils: readonly Profil[]): Profil[] =>
  profils.filter(x => x.id !== undefined && p.pour?.includes(x.id)).map(x => (p.qte !== null && p.qte < x.nb ? { ...x, nb: p.qte } : x));   // ligne partagée entre plusieurs plats : la part de celui-ci

/**
 * Repères « A », « B »… des lignes de personnes qui ont plus de deux restrictions : à la suite d'un plat on écrit « 1 pers. A », et la liste
 * complète n'est écrite qu'une fois, dans les restrictions de la fiche. Clé : l'identifiant de la ligne.
 */
export function reperes(profils: readonly Profil[]): ReadonlyMap<string, string> {
  const longues = profils.filter(p => p.id !== undefined && p.allergenes.length + p.regimes.length > 2);
  return new Map(longues.map((p, i) => [p.id as string, String.fromCharCode(65 + i)]));
}
const SANS_REPERE: ReadonlyMap<string, string> = new Map();
/** « 1 pers. A » pour une ligne qui a un repère, sinon « 2 sans viande ». */
const nommer = (x: Profil, restrictions: readonly string[], r: ReadonlyMap<string, string>): string => {
  const lettre = x.id === undefined ? undefined : r.get(x.id);
  return lettre ? `${libelleNb(x)} ${lettre}` : `${x.nb} ${restrictions.join(' · ').toLowerCase()}`;
};

/** « 1 f enceinte, 2 gluten · végétarien » : les personnes nommées à la suite d'un plat, comme pour un plat adapté (« 2 sans viande »). */
export const libelleServis = (profils: readonly Profil[], r = SANS_REPERE): string => profils.map(x => nommer(x, [...x.allergenes, ...x.regimes], r)).join(', ');

/** Texte comparé sans accents ni majuscules (« Céleri » = « celeri », « œuf » = « oeuf »). */
const sansAccents = norm;

/** Allergie déclarée qui n'est pas un des allergènes réglementaires (Kiwi, Ail…), écrite à la main. */
export const estAllergieLibre = (a: string): boolean => !ALLERGENES.some(x => sansAccents(x) === sansAccents(a));

/** Allergie saisie à la main : l'allergène réglementaire s'il est écrit autrement (« gluten » → « Gluten »), sinon le texte nettoyé. */
export function allergieSaisie(t: string): string {
  const propre = t.replace(/\s+/g, ' ').trim();
  return ALLERGENES.find(x => sansAccents(x) === sansAccents(propre)) ?? (propre.charAt(0).toUpperCase() + propre.slice(1));
}

/** Ce qu'on sait d'un plat pour y chercher une allergie libre : son nom, ses éléments, et les ingrédients de ses fiches techniques (fiches liées comprises). */
function textesDuPlat(p: Plat, frs: readonly FicheRecette[], fiches: readonly Fiche[]): string[] {
  if ('texte' in p) return p.event ? [p.texte, ...p.event.elements.map(e => e.nom)] : [sansExclusions(p.texte)];
  const fr = frs.find(f => f.id === p.frId);
  if (!fr) return [];
  const out = [fr.nom];
  const vues = new Set<string>();
  const parcourir = (f: Fiche) => {
    if (vues.has(f.id)) return;
    vues.add(f.id);
    out.push(f.nom);
    for (const i of f.ingredients) {
      const liee = i.ficheId ? fiches.find(x => x.id === i.ficheId) : undefined;
      if (liee) parcourir(liee); else out.push(i.nom);
    }
  };
  for (const e of elementsResolus(fr, fiches)) { if (e.fiche) parcourir(e.fiche); else out.push(e.nom); }
  return out;
}

/**
 * Plat à adapter : allergies déclarées qu'il contient et nombre de personnes concernées (au moins une de leurs allergies).
 * `indices` : pour une allergie libre, où elle a été trouvée (ingrédient ou élément), quand ce n'est pas le nom du plat.
 * `remplacants` : plats du même niveau prévus à sa place ; `adapte` : ils couvrent les personnes concernées
 * (nombre non précisé = couvert ; sinon leur total doit atteindre le nombre de personnes concernées).
 */
export interface Alerte { plat: string; allergenes: string[]; personnes: number; indices?: Record<string, string>; remplacants?: string[]; adapte?: boolean; enfant?: boolean }

/** Allergies, mots libres et régimes que ce plat contredit, où ils ont été trouvés, et les lignes de personnes concernées. */
function contredit(p: Plat, allergenes: readonly string[], profils: readonly Profil[], regimes: readonly string[], libres: readonly string[], frs: readonly FicheRecette[], fiches: readonly Fiche[]) {
  const indices: Record<string, string> = {};
  if (libres.length || regimes.length) {
    const textes = textesDuPlat(p, frs, fiches);
    for (const a of libres) {
      const famille = familleDuMot(a);
      if (famille) { const t = trouverTerme(famille.termes, textes, famille.sans); if (t) indices[a] = t.terme; }
      else { const t = chercherMot(a, textes); if (t !== undefined) indices[a] = 'texte' in p ? p.texte : t; }
    }
    for (const r of regimes) { const t = trouverPourRegime(r, textes, allergenes); if (t) indices[r] = t.terme; }
  }
  const contenus = [...allergenes, ...Object.keys(indices)];
  const touches = profils.filter(x => [...x.allergenes, ...x.regimes].some(a => contenus.includes(a)));
  return { indices, contenus, touches };
}

/** Régimes suivis (avec une règle) et allergies libres (hors des 13 allergènes) de ces personnes. */
const exigences = (profils: readonly Profil[]) => ({
  regimes: [...new Set(profils.flatMap(p => p.regimes))].filter(r => r in REGLES_REGIMES),
  libres: [...new Set(profils.flatMap(p => p.allergenes).filter(estAllergieLibre))],
});

/** Nombre de personnes d'un groupe, enfants compris : sans lui, personne n'est considéré comme servi à part. */
export interface Taille { pax: number; enfants: number }
const convivesDuPublic = (enfant: boolean, t: Taille | undefined): number => (t ? effectif({ nom: '', plats: [], enfant }, t.pax, t.enfants) : 0);

/**
 * Plats qui contiennent une allergie déclarée ou un aliment exclu par un régime, chacun une fois, avec les personnes concernées.
 * Allergènes réglementaires : ceux du plat. Allergies libres (Kiwi, Fromage…) : cherchées dans le nom, les éléments et les ingrédients du plat,
 * un mot général (viande, fromage, fruits de mer…) trouvant tous ses aliments. Régimes : voir `REGLES_REGIMES` (supabase/functions/recap-groupes/aliments.ts).
 */
export function alertesMenu(niveaux: readonly Niveau[], profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], taille?: Taille): Alerte[] {
  // adultes et enfants séparés : un même dessert peut convenir aux uns et pas aux autres
  return [false, true].flatMap(enfant => alertesPublic(niveaux.filter(n => !!n.enfant === enfant), profilsDe(profils, enfant), frs, fiches, convivesDuPublic(enfant, taille))
    .map(a => (enfant ? { ...a, enfant } : a)));
}

/**
 * Personnes qui peuvent manger ce plat du niveau : tout le public, sauf s'il leur est réservé par « Pour qui » : relié à des personnes
 * et pas plus de plats qu'elles (sans nombre : réservé dès qu'un autre choix du niveau en a un). Dans le doute, tout le monde reste vérifié.
 */
function convivesDe(n: Niveau, p: PlatCompte, profils: readonly Profil[]): readonly Profil[] {
  const relies = profils.filter(x => x.id !== undefined && p.pour?.includes(x.id));
  const reserve = relies.length > 0 && (p.qte === null
    ? n.plats.some(q => q !== p && q.qte !== null && !estRemplacant(n, q))
    : p.qte <= relies.reduce((t, x) => t + x.nb, 0));
  return reserve ? relies : profils;
}

/**
 * Personnes qui ne mangent pas le plat `b` parce qu'elles ont le leur à ce temps : toute leur ligne est servie par des plats qui leur sont
 * réservés (hors remplaçants de `b`), et le total du niveau tombe juste sur ses `convives`. Dans le doute, personne.
 */
function servisAPart(n: Niveau, b: PlatCompte, profils: readonly Profil[], convives: number): Set<Profil> {
  if (convives <= 0 || totalNiveau(n, convives).ecart !== 0) return new Set();
  const couverts = new Map<Profil, number>();
  for (const q of n.plats) {
    if (q === b || q.qte === null || q.remplace === clePlat(b)) continue;
    const relies = profils.filter((x) => x.id !== undefined && q.pour?.includes(x.id));
    const total = relies.reduce((t, x) => t + x.nb, 0);
    // un nombre pour plusieurs lignes à la fois, sans les servir toutes : on ne sait pas qui, donc personne
    if (!relies.length || q.qte > total || (relies.length > 1 && q.qte < total)) continue;
    for (const x of relies) couverts.set(x, (couverts.get(x) ?? 0) + (relies.length > 1 ? x.nb : q.qte));
  }
  return new Set(profils.filter((x) => (couverts.get(x) ?? 0) >= x.nb && !(x.id !== undefined && b.pour?.includes(x.id))));
}

/** Plats servis des niveaux, chacun une fois (par son nom), avec les personnes qui peuvent le manger. */
function platsEtConvives(niveaux: readonly Niveau[], profils: readonly Profil[], nomDe: (p: PlatCompte) => string, convives: number) {
  const vus = new Map<string, { p: PlatCompte; eux: Set<Profil> }>();
  for (const n of niveaux) for (const p of platsCommandes(n)) {
    const nom = nomDe(p);
    const vu = vus.get(nom) ?? { p, eux: new Set<Profil>() };
    const aPart = servisAPart(n, p, profils, convives);
    for (const x of convivesDe(n, p, profils)) if (!aPart.has(x)) vu.eux.add(x);
    vus.set(nom, vu);
  }
  return [...vus.values()].map(v => ({ p: v.p, siens: profils.filter(x => v.eux.has(x)) }));
}

function alertesPublic(niveaux: readonly Niveau[], profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], convives: number): Alerte[] {
  const { regimes, libres } = exigences(profils);
  if (!profils.some(p => p.allergenes.length) && !regimes.length) return [];
  return platsEtConvives(niveaux, profils, p => platAffiche(p, frs, fiches).nom, convives).flatMap(({ p, siens }) => {
    const d = platAffiche(p, frs, fiches);
    const { indices, contenus, touches } = contredit(p, d.allergenes, siens, regimes, libres, frs, fiches);
    if (!touches.length) return [];
    const allergenes = contenus.filter(a => touches.some(x => x.allergenes.includes(a) || x.regimes.includes(a)));
    const visibles = Object.fromEntries(Object.entries(indices).filter(([a, t]) => allergenes.includes(a) && sansAccents(t) !== sansAccents(d.nom)));
    const personnes = touches.reduce((t, x) => t + x.nb, 0);
    const cle = clePlat(p);
    const remplacants = niveaux.flatMap(n => (n.plats.some(q => clePlat(q) === cle) ? n.plats.filter(q => q.remplace === cle && clePlat(q) !== cle) : []));
    const comptes = remplacants.map(q => q.qte);
    const adapte = remplacants.length > 0 && (comptes.includes(null) || comptes.reduce<number>((t, q) => t + (q ?? 0), 0) >= personnes);
    return [{
      plat: d.nom, allergenes, personnes,
      ...(Object.keys(visibles).length ? { indices: visibles } : {}),
      ...(remplacants.length ? { remplacants: remplacants.map(q => platAffiche(q, frs, fiches).nom), adapte } : {}),
    }];
  });
}

/**
 * Pour qui est servi un plat de remplacement : les personnes concernées par le plat remplacé et ce qui y est contredit pour elles,
 * par exemple « 1 sans viande » ou « 2 gluten · végétarien, 1 curry » ; vide si le plat remplacé ne contredit plus personne.
 */
export function restrictionsServies(remplace: Plat, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], r = SANS_REPERE): string {
  const { regimes, libres } = exigences(profils);
  const { contenus, touches } = contredit(remplace, platAffiche(remplace, frs, fiches).allergenes, profils, regimes, libres, frs, fiches);
  return touches.map(x => nommer(x, [...x.allergenes, ...x.regimes].filter(a => contenus.includes(a)), r)).join(', ');
}

/** Lignes de personnes dont une allergie ou un régime est contredit par ce plat. */
export function personnesConcernees(plat: Plat, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[]): Profil[] {
  const { regimes, libres } = exigences(profils);
  return contredit(plat, platAffiche(plat, frs, fiches).allergenes, profils, regimes, libres, frs, fiches).touches;
}

/** Plat de remplacement rangé sous un autre plat du niveau (celui qu'il remplace est un plat servi tel quel). */
export const estRemplacant = (n: Niveau, p: PlatCompte): boolean =>
  p.remplace !== undefined && n.plats.some(q => q !== p && q.remplace === undefined && clePlat(q) === p.remplace);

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

/**
 * Répartit les personnes concernées entre des plats adaptés : un plat avec un nombre en sert autant (parmi ses personnes reliées, ou toutes
 * s'il n'en a pas) ; un plat sans nombre les sert toutes. `parts` : qui mange chaque plat ; `reste` : personnes encore sans plat.
 */
function partager(lignes: readonly PlatCompte[], concernes: readonly Profil[]): { parts: Map<PlatCompte, Profil[]>; reste: Profil[] } {
  const libre = new Map<Profil, number>(concernes.map(x => [x, x.nb]));
  const parts = new Map<PlatCompte, Profil[]>();
  // les plats qui ont un nombre se servent d'abord
  for (const p of [...lignes].sort((a, b) => Number(a.qte === null) - Number(b.qte === null))) {
    let q = p.qte ?? Infinity;
    const part: Profil[] = [];
    for (const x of concernes) {
      if (p.pour?.length && !(x.id !== undefined && p.pour.includes(x.id))) continue;
      const dispo = libre.get(x) ?? 0;
      const pris = Math.min(q, dispo);
      if (p.qte === null) part.push({ ...x, nb: dispo || x.nb });
      else if (pris > 0) part.push({ ...x, nb: pris });
      libre.set(x, dispo - pris);
      q -= pris;
    }
    parts.set(p, part);
  }
  return { parts, reste: concernes.filter(x => (libre.get(x) ?? 0) > 0).map(x => ({ ...x, nb: libre.get(x) ?? 0 })) };
}

/** Plats adaptés rangés sous le plat `b` : qui mange chacun (nombre de personnes de chaque ligne), et qui reste à servir. */
export function partsAdaptees(n: Niveau, b: PlatCompte, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[]) {
  return partager(n.plats.filter(p => estRemplacant(n, p) && p.remplace === clePlat(b)), personnesConcernees(b, convivesDe(n, b, profils), frs, fiches));
}

/**
 * Personnes à nommer en face d'un plat de remplacement, avec leur nombre pour ce plat (« 2 sans viande » quand les autres en prennent un autre) ;
 * à défaut (plat rangé ailleurs, aucune part), celles qui lui sont reliées.
 */
export function mangeursDe(n: Niveau, p: PlatCompte, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[]): readonly Profil[] {
  const b = estRemplacant(n, p) ? n.plats.find(q => q.remplace === undefined && clePlat(q) === p.remplace) : undefined;
  const part = b ? partsAdaptees(n, b, profils, frs, fiches).parts.get(p) : undefined;
  return part?.length ? part : servisPar(p, profils);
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

/** Personnes à nommer en face d'un plat de remplacement : celles qui lui sont reliées, sinon toutes (le texte ne garde que les concernées). */
export const servisPar = (p: PlatCompte, profils: readonly Profil[]): readonly Profil[] =>
  (p.pour?.length ? profils.filter(x => x.id !== undefined && p.pour?.includes(x.id)) : profils);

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
