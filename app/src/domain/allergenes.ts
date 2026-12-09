// Les 14 allergènes réglementaires (liste fixe) et les régimes des groupes.
// La liste et la lecture des deux formats en base sont partagées avec l'email du lundi.
export { ALLERGENES, listeAllergenes, separerEffectifs } from '../../../supabase/functions/recap-groupes/domaine';
export const REGIMES = ['Végétarien', 'Végétalien', 'Sans viande', 'Sans porc', 'Halal', 'Casher', 'Sans alcool'] as const;

/** Format d'enregistrement : « Céleri, Lactose ». */
export const joindre = (l: readonly string[]): string => l.join(', ');

export type Effectifs = Readonly<Record<string, number>>;

/** Inverse de `separerEffectifs` : « Gluten (2) » pour l'enregistrement en base. */
export const avecEffectifs = (noms: readonly string[], effectifs: Effectifs): string[] =>
  noms.map(n => (effectifs[n] ? `${n} (${effectifs[n]})` : n));

/** Texte affiché dans un groupe : « Gluten × 2 » ; sans nombre saisi, au moins une personne : « Gluten × 1 ». */
export const libelleEffectif = (nom: string, effectifs: Effectifs): string => `${nom} × ${effectifs[nom] ?? 1}`;

/** Union triée (ordre alphabétique français) de plusieurs listes. */
export function union(listes: readonly (readonly string[])[]): string[] {
  return [...new Set(listes.flat())].sort((a, b) => a.localeCompare(b, 'fr'));
}
