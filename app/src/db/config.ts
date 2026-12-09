// Table lava_config : ligne « main » (catégories des fiches techniques) et ligne « menus » ({ items: [...] }).
import { supabase } from '../lib/supabase';
import type { Menu } from '../domain/types';
import { objet, tableau, textes, versJson } from './lecture';
import { prudent, verifier, type Resultat } from './resultat';
import { lireMenu } from '../../../supabase/functions/recap-groupes/domaine';

export const CATEGORIES_PAR_DEFAUT = ['Base', 'Sauce', 'Garniture', 'Dessert', 'Autre'];

/** Contenu de la ligne « main », gardé tel quel pour ne rien perdre des autres réglages en enregistrant. */
export interface Reglages { categories: string[]; autres: Record<string, unknown> }

export async function chargerReglages(): Promise<Reglages> {
  const { data } = await supabase.from('lava_config').select('data').eq('id', 'main').maybeSingle();
  const { cats, ...autres } = objet(data?.data);
  const categories = textes(cats);
  return { categories: categories.length ? categories : CATEGORIES_PAR_DEFAUT, autres };
}

export const enregistrerReglages = (r: Reglages): Promise<Resultat> =>
  prudent(async () => verifier(await supabase.from('lava_config').upsert({ id: 'main', data: versJson({ ...r.autres, cats: r.categories }) }).select('id')));

const ecrireMenu = (m: Menu) => ({ id: m.id, nom: m.nom, services: m.services.map(s => ({ nom: s.nom, plats: s.plats.map(p => ('frId' in p ? { frId: p.frId } : { text: p.texte })) })) });

export async function chargerMenus(): Promise<Menu[]> {
  const { data, error } = await supabase.from('lava_config').select('data').eq('id', 'menus').maybeSingle();
  if (error) throw new Error(error.message);
  return tableau(objet(data?.data).items).map(lireMenu).filter(m => m.id);
}

/**
 * Tous les menus tiennent dans une seule ligne : elle est relue juste avant d'écrire et seul le changement demandé y est appliqué,
 * pour ne pas effacer ce qu'un autre admin a enregistré pendant qu'un formulaire restait ouvert.
 */
// raccourci: lecture puis écriture en deux appels (quelques millisecondes d'écart), à passer en fonction SQL si deux admins enregistrent encore au même instant
export const modifierMenus = (changer: (menus: Menu[]) => readonly Menu[]): Promise<Resultat> =>
  prudent(async () => {
    const menus = changer(await chargerMenus());
    return verifier(await supabase.from('lava_config').upsert({ id: 'menus', data: versJson({ items: menus.map(ecrireMenu) }) }).select('id'));
  });
