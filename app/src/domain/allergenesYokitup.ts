// Allergènes des fiches techniques comparés à ceux de Yokitup (recette du même nom, sous-recettes comprises).
// Le Hub ne recopie rien : il signale l'écart, l'admin corrige la fiche (ou Yokitup).
import type { Fiche } from './types';
import { nomHub } from '../../../supabase/functions/yokitup/allergenes';
import { normaliser } from './yokitup';
import { compareFr } from './texte';

/** Recette Yokitup et ses allergènes (table yokitup_allergenes, remplie par la fonction « yokitup »). */
export interface AllergenesYk { id: string; nom: string; allergenes: string[]; traces: string[] }

export interface EcartAllergenes {
  fiche: Fiche;
  yokitup: AllergenesYk;
  /** Dans Yokitup, pas sur la fiche du Hub : le plus grave (allergène oublié sur la carte). */
  manquants: string[];
  /** Sur la fiche du Hub, ni allergène ni trace dans Yokitup (Yokitup incomplet, ou fiche à revoir). */
  enPlus: string[];
}

/** Fiches techniques dont les allergènes diffèrent de la recette Yokitup du même nom (sans accents ni casse).
 *  Fiches sans recette Yokitup du même nom : ignorées. Allergènes oubliés d'abord, puis par nom. */
export function ecartsAllergenes(fiches: readonly Fiche[], yokitup: readonly AllergenesYk[]): EcartAllergenes[] {
  const parNom = new Map<string, AllergenesYk>();
  for (const y of yokitup) if (!parNom.has(normaliser(y.nom))) parNom.set(normaliser(y.nom), y);
  const out: EcartAllergenes[] = [];
  for (const fiche of fiches) {
    const y = parNom.get(normaliser(fiche.nom));
    if (!y) continue;
    const hub = new Set(fiche.allergenes.map(nomHub));
    const yk = new Set(y.allergenes.map(nomHub)), traces = new Set(y.traces.map(nomHub));
    const manquants = [...yk].filter(a => !hub.has(a));
    const enPlus = [...hub].filter(a => !yk.has(a) && !traces.has(a));
    if (manquants.length || enPlus.length) out.push({ fiche, yokitup: y, manquants, enPlus });
  }
  return out.sort((a, b) => Number(!a.manquants.length) - Number(!b.manquants.length) || compareFr(a.fiche.nom, b.fiche.nom));
}
