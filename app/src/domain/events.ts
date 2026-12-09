// Recettes « event » de Yokitup (étiquette RECETTE EVENT : Taste of Paris, Lyon…), copiées par l'Edge Function « yokitup »
// dans yokitup_events. Consultées dans Fiches recette > Event et choisies dans la composition des groupes.
// Règles pures : rien n'est écrit ici.
import type { Groupe, Niveau, PlatEvent } from './types';
import type { IngredientYk } from './yokitup';
import { compareFr } from './texte';
import { grammageEvent, niveauxAvecEvents as rafraichir } from '../../../supabase/functions/recap-groupes/domaine';

// Règles partagées avec l'email du lundi : un seul exemplaire, dans le fichier partagé.
export { allergenesEvent, estUnitaire, grammageEvent } from '../../../supabase/functions/recap-groupes/domaine';

export interface RecetteEvent {
  id: string;
  nom: string;
  /** Ce que produit la recette, et donc pour quoi valent ses quantités : « 1 pièce », « 95 kg » (vide si Yokitup ne le dit pas). */
  pour: string;
  ingredients: IngredientYk[];
  /** Calculés par Yokitup à partir des ingrédients, sous-recettes comprises (yokitup_allergenes). */
  allergenes: string[];
  traces: string[];
}

/** Valeur d'une recette event dans une liste de choix (à côté des id de fiches recette). */
export const PREFIXE_EVENT = 'event:';

/** « Pour 1 pièce », « Pour 95 kg » ; vide si inconnu. */
export const libellePour = (pour: string): string => (pour.trim() ? `Pour ${pour.trim()}` : '');

/** Recettes event, par nom. */
export const eventsTries = (events: readonly RecetteEvent[]): RecetteEvent[] => [...events].sort((a, b) => compareFr(a.nom, b.nom));

/** Ce qu'un groupe garde de la recette : de quoi afficher ses allergènes, chercher les allergies libres et préparer la fiche de fonction. */
export const platEvent = (r: RecetteEvent): PlatEvent => ({
  id: r.id, pour: r.pour, allergenes: [...r.allergenes], traces: [...r.traces],
  elements: r.ingredients.map(i => ({ nom: i.nom, grammage: grammageEvent(i) })),
});

/**
 * Niveaux dont les recettes event sont remises à jour d'après Yokitup (ingrédients, allergènes).
 * Recette disparue de Yokitup (étiquette retirée) : le plat garde ce qui avait été recopié.
 */
export const niveauxAvecEvents = (niveaux: readonly Niveau[], events: readonly RecetteEvent[]): Niveau[] => rafraichir(niveaux, events.map(platEvent));

/** Groupes dont les recettes event sont à jour (voir `niveauxAvecEvents`). */
export function groupesAvecEvents(groupes: readonly Groupe[], events: readonly RecetteEvent[]): Groupe[] {
  if (!events.length) return [...groupes];
  const plats = events.map(platEvent);
  return groupes.map(g => ({ ...g, niveaux: rafraichir(g.niveaux, plats) }));
}
