// Petites règles de texte partagées.
import { norm } from '../../../supabase/functions/recap-groupes/aliments';

/** « Crème Brûlée » → « CREME BRULEE » : comparaison sans accents ni casse (doublons de fiches). */
export function normNom(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
}

/** « Zoé Lefèvre » → « zoe.lefevre » */
export function slug(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
}

// Partagés avec l'email du lundi.
export { heureFr, pluriel } from '../../../supabase/functions/recap-groupes/domaine';

/** Comparaison alphabétique française, sans tenir compte de la casse ni des accents. */
export const compareFr = (a: string, b: string): number => a.localeCompare(b, 'fr', { sensitivity: 'base' });

/** Contient, pour les recherches : sans tenir compte des accents, de la casse, de œ, des tirets ni du type d'apostrophe. */
export const contient = (texte: string, q: string): boolean => norm(texte).includes(norm(q));

/** Commence par, avec les mêmes tolérances que `contient`. */
export const commencePar = (texte: string, q: string): boolean => norm(texte).startsWith(norm(q));

