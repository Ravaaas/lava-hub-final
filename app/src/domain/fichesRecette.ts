import type { Element, Fiche, FicheRecette, Portion, StatutFR } from './types';
import { union } from './allergenes';

export const STATUTS: readonly { valeur: StatutFR; libelle: string; adminSeulement?: true }[] = [
  { valeur: 'carte', libelle: 'Carte du soir' },
  { valeur: 'partages', libelle: 'Partages' },
  { valeur: 'lunch', libelle: 'Lunch' },
  { valeur: 'enfant', libelle: 'Enfant' },
  { valeur: 'bestof', libelle: 'Best of', adminSeulement: true },
  { valeur: 'archive', libelle: 'Archive', adminSeulement: true },
];
export const libelleStatut = (s: StatutFR): string => STATUTS.find(x => x.valeur === s)?.libelle ?? s;
export const estStatut = (s: unknown): s is StatutFR => STATUTS.some(x => x.valeur === s);

/** Élément résolu : la fiche technique liée (si elle existe encore) ou le texte libre. */
export type ElementResolu = { element: Element; fiche: Fiche | null; nom: string };

/** Éléments à afficher : ceux qui pointent vers une fiche supprimée ou un texte vide sont écartés. */
export function elementsResolus(fr: FicheRecette, fiches: readonly Fiche[]): ElementResolu[] {
  const out: ElementResolu[] = [];
  for (const e of fr.elements) {
    if (e.type === 'fiche') {
      const f = fiches.find(x => x.id === e.id);
      if (f) out.push({ element: e, fiche: f, nom: f.nom });
    } else if (e.texte.trim()) out.push({ element: e, fiche: null, nom: e.texte });
  }
  return out;
}

/** Une fiche technique et toutes celles liées dans ses ingrédients, à tous les niveaux (chacune une fois). */
function avecFichesLiees(f: Fiche, fiches: readonly Fiche[], vues = new Set<string>()): Fiche[] {
  if (vues.has(f.id)) return [];
  vues.add(f.id);
  return [f, ...f.ingredients.flatMap(i => {
    const liee = i.ficheId ? fiches.find(x => x.id === i.ficheId) : undefined;
    return liee ? avecFichesLiees(liee, fiches, vues) : [];
  })];
}

/**
 * Allergènes d'une fiche recette en cours d'édition : ceux des fiches liées, des fiches liées dans leurs ingrédients, et ceux
 * cochés sur les éléments écrits à la main. La base fait le même calcul (fr_allergenes) : c'est elle qui fait foi.
 */
export function allergenesDesElements(elements: readonly Element[], fiches: readonly Fiche[]): string[] {
  return union(elements.flatMap(e => {
    if (e.type === 'libre') return [e.allergenes ?? []];
    const f = fiches.find(x => x.id === e.id);
    return f ? avecFichesLiees(f, fiches).map(x => x.allergenes) : [];
  }));
}

/** Fiches recette qui utilisent la fiche technique `id`. */
export const fichesRecetteUtilisant = (frs: readonly FicheRecette[], id: string): FicheRecette[] =>
  frs.filter(fr => fr.elements.some(e => e.type === 'fiche' && e.id === id));

/** La fiche a une portion Menu différente de la Carte (au moins un grammage Menu). */
export const aPortionMenu = (fr: Pick<FicheRecette, 'elements'>): boolean => fr.elements.some(e => !!e.grammageMenu);
/** Grammage d'un élément pour une portion : Menu = grammage Menu s'il existe, sinon celui de la Carte. */
export const grammageDe = (e: Element, portion: Portion): string => (portion === 'menu' && e.grammageMenu ? e.grammageMenu : e.grammage);
/** Élément avec un nouveau grammage pour une portion. Un grammage Menu égal à la Carte (ou vide) n'est pas gardé. */
export function avecGrammage(e: Element, portion: Portion, g: string): Element {
  if (portion === 'carte') return { ...e, grammage: g };
  if (g && g !== e.grammage) return { ...e, grammageMenu: g };
  const reste = { ...e };
  delete reste.grammageMenu;
  return reste;
}

export function diffFicheRecette(avant: FicheRecette, apres: Pick<FicheRecette, 'nom' | 'nomCourt' | 'statut' | 'elements'>, fiches: readonly Fiche[]): string[] {
  const c: string[] = [];
  if (avant.nom !== apres.nom) c.push(`Nom : ${avant.nom || '—'} → ${apres.nom || '—'}`);
  if ((avant.nomCourt ?? '') !== (apres.nomCourt ?? '')) c.push(`Nom court : ${avant.nomCourt || '—'} → ${apres.nomCourt || '—'}`);
  if (avant.statut !== apres.statut) c.push(`Statut : ${libelleStatut(avant.statut)} → ${libelleStatut(apres.statut)}`);
  const cle = (e: Element) => (e.type === 'fiche' ? e.id : e.texte);
  const nom = (e: Element) => (e.type === 'fiche' ? fiches.find(f => f.id === e.id)?.nom ?? 'élément lié' : e.texte);
  const anciens = new Map(avant.elements.map(e => [cle(e), e]));
  const nouveaux = new Map(apres.elements.map(e => [cle(e), e]));
  for (const [k, n] of nouveaux) {
    const a = anciens.get(k);
    if (!a) c.push(`+ ${nom(n)}`);
    else {
      if (a.grammage !== n.grammage) c.push(`${nom(n)} : ${a.grammage || '—'} → ${n.grammage || '—'}`);
      if ((a.grammageMenu ?? '') !== (n.grammageMenu ?? '')) c.push(`${nom(n)} (Menu) : ${a.grammageMenu || '—'} → ${n.grammageMenu || '—'}`);
      const al = (e: Element) => (e.type === 'libre' ? [...(e.allergenes ?? [])].sort().join(', ') : '');
      if (al(a) !== al(n)) c.push(`${nom(n)} (allergènes) : ${al(a) || '—'} → ${al(n) || '—'}`);
    }
  }
  for (const [k, a] of anciens) if (!nouveaux.has(k)) c.push(`− ${nom(a)}`);
  return c;
}
