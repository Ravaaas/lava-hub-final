// Recettes « event » de Yokitup (table yokitup_events, remplie par l'Edge Function « yokitup ») et leurs allergènes
// (yokitup_allergenes, même id). Lecture seule : le Hub n'écrit jamais ces tables.
import { supabase } from '../lib/supabase';
import type { RecetteEvent } from '../domain/events';
import type { IngredientYk } from '../domain/yokitup';
import { objet, tableau, texte, textes } from './lecture';

function lireIngredient(v: unknown): IngredientYk {
  const o = objet(v);
  return { id: texte(o.id), nom: texte(o.nom), quantite: texte(o.quantite), unite: texte(o.unite), sousRecette: o.sous_recette === true, allergenes: textes(o.allergenes), traces: textes(o.traces) };
}

/** Table absente (SQL pas encore appliqué) ou illisible : liste vide, sans erreur. */
export async function chargerEvents(): Promise<RecetteEvent[]> {
  const { data, error } = await supabase.from('yokitup_events').select('id,nom,pour,ingredients').order('nom');
  if (error || !data.length) return [];
  const a = await supabase.from('yokitup_allergenes').select('id,allergenes,traces').in('id', data.map(x => x.id));
  const allerg = new Map((a.data ?? []).map(x => [texte(x.id), { allergenes: textes(x.allergenes), traces: textes(x.traces) }]));
  return data.map(x => ({
    id: texte(x.id), nom: texte(x.nom), pour: texte(x.pour), ingredients: tableau(x.ingredients).map(lireIngredient).filter(i => i.nom),
    ...(allerg.get(texte(x.id)) ?? { allergenes: [], traces: [] }),
  })).filter(r => r.id && r.nom);
}
