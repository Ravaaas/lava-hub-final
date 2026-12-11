// Lecture prudente des colonnes jsonb : la base contient des formats historiques (anciens menus, allergènes
// en texte ou en tableau…). Tout passe par ces fonctions : une valeur inattendue devient une valeur vide,
// jamais une erreur au milieu d'un écran.
import type { Json } from './database.types';

// Un seul exemplaire, dans le fichier partagé avec l'email du lundi.
import { objet, tableau, texte, textes } from '../../../supabase/functions/recap-groupes/domaine';
export { objet, tableau, texte, textes };

/** Tableau JSON stocké dans une colonne texte ('["a","b"]'). Un texte non JSON devient une seule ligne. */
export function tableauTexte(v: string | null): string[] {
  if (!v) return [];
  try { return textes(JSON.parse(v)); } catch { return [v]; }
}

/** Pour enregistrer un objet de l'app dans une colonne jsonb. */
export const versJson = (v: unknown): Json => JSON.parse(JSON.stringify(v)) as Json;
