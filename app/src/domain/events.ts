// Recettes « event » de Yokitup (étiquette RECETTE EVENT : Taste of Paris, Lyon…), copiées par l'Edge Function « yokitup »
// dans yokitup_events. Consultées dans Fiches recette > Event et choisies dans la composition des groupes.
// Règles pures : rien n'est écrit ici.
import type { Groupe, Niveau, PlatEvent } from './types';
import type { IngredientYk } from './yokitup';
import { compareFr } from './texte';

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

/** « 10 » g → « 10 g » ; « 0.5 » kg → « 0,5 kg » ; sans quantité : l'unité seule. */
export function grammageEvent(i: Pick<IngredientYk, 'quantite' | 'unite'>): string {
  const q = i.quantite.trim();
  const n = Number(q);
  const nombre = q && Number.isFinite(n) ? String(Math.round(n * 1000) / 1000).replace('.', ',') : q;
  return [nombre, i.unite.trim()].filter(Boolean).join(' ');
}

/** Une recette produite à l'unité (« 1 pièce », « 1 portion ») : ses quantités sont celles d'une portion. */
export const estUnitaire = (pour: string): boolean => !pour.trim() || /^1(?:[.,]0+)?\s/.test(pour.trim());

/** « Pour 1 pièce », « Pour 95 kg » ; vide si inconnu. */
export const libellePour = (pour: string): string => (pour.trim() ? `Pour ${pour.trim()}` : '');

/** Recettes event, par nom. */
export const eventsTries = (events: readonly RecetteEvent[]): RecetteEvent[] => [...events].sort((a, b) => compareFr(a.nom, b.nom));

/** Ce qu'un groupe garde de la recette : de quoi afficher ses allergènes, chercher les allergies libres et préparer la fiche de fonction. */
export const platEvent = (r: RecetteEvent): PlatEvent => ({
  id: r.id, pour: r.pour, allergenes: [...r.allergenes], traces: [...r.traces],
  elements: r.ingredients.map(i => ({ nom: i.nom, grammage: grammageEvent(i) })),
});

/** Allergènes à vérifier pour un plat event : présents et traces (une trace suffit à écarter une personne allergique). */
export const allergenesEvent = (e: PlatEvent): string[] => [...new Set([...e.allergenes, ...e.traces])];

/**
 * Niveaux dont les recettes event sont remises à jour d'après Yokitup (nom, ingrédients, allergènes).
 * Recette disparue de Yokitup (étiquette retirée) : le plat garde ce qui avait été recopié.
 */
export function niveauxAvecEvents(niveaux: readonly Niveau[], events: readonly RecetteEvent[]): Niveau[] {
  if (!events.length || !niveaux.some(n => n.plats.some(p => 'texte' in p && p.event))) return niveaux as Niveau[];
  const parId = new Map(events.map(r => [r.id, r]));
  return niveaux.map(n => ({
    ...n,
    plats: n.plats.map(p => {
      if (!('texte' in p) || !p.event) return p;
      const r = parId.get(p.event.id);
      return r ? { ...p, event: platEvent(r) } : p;
    }),
  }));
}

/** Groupes dont les recettes event sont à jour (voir `niveauxAvecEvents`). */
export const groupesAvecEvents = (groupes: readonly Groupe[], events: readonly RecetteEvent[]): Groupe[] =>
  events.length ? groupes.map(g => ({ ...g, niveaux: niveauxAvecEvents(g.niveaux, events) })) : [...groupes];
