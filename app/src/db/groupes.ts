import { supabase } from '../lib/supabase';
import type { ContactGroupe, Groupe, PlatCompte, PlatEvent, StatutGroupe } from '../domain/types';
import { avecEffectifs, joindre } from '../domain/allergenes';
import { texte } from './lecture';
import { prudent, verifier, type Resultat } from './resultat';
import { lireGroupe } from '../../../supabase/functions/recap-groupes/domaine';

// Recette event recopiée dans le plat (objet simple, enregistré tel quel en jsonb).
const versEvent = (e: PlatEvent) => ({ id: e.id, pour: e.pour, allergenes: [...e.allergenes], traces: [...e.traces], elements: e.elements.map(x => ({ nom: x.nom, grammage: x.grammage })) });

export async function chargerGroupes(): Promise<Groupe[]> {
  const { data, error } = await supabase.from('groupes').select('*').order('date');
  if (error) throw new Error(error.message);
  return data.map(lireGroupe);   // lecture partagée avec l'email du lundi
}

// Les colonnes texte gardent le résumé des profils, nombres compris (« Gluten (2), Lactose (1) ») : lisible par les versions d'avant.
const versPlat = (p: PlatCompte) => ({ ...('frId' in p ? { frId: p.frId } : { text: p.texte, ...(p.event ? { event: versEvent(p.event) } : {}) }), qte: p.qte, ...(p.remplace ? { remplace: p.remplace } : {}), ...(p.pour?.length ? { pour: p.pour } : {}) });
// plats_sur_mesure (liste plate, sans quantités) reste écrit pour un groupe sans menu choisi : lisible par les versions d'avant.
const versLigne = ({ effectifs, niveaux, profils, ...g }: Omit<Groupe, 'id'>) => ({
  ...g,
  profils: profils.map(p => ({ ...(p.id ? { id: p.id } : {}), nb: p.nb, allergenes: p.allergenes, regimes: p.regimes, ...(p.enfant ? { enfant: true } : {}) })),
  niveaux: niveaux.map(n => ({ nom: n.nom, plats: n.plats.map(versPlat), ...(n.enfant ? { enfant: true } : {}) })),
  plats_sur_mesure: g.menu_id ? [] : niveaux.flatMap(n => n.plats).map(p => ('frId' in p ? { frId: p.frId } : { text: p.texte })),
  allergenes: joindre(avecEffectifs(g.allergenes, effectifs)), regimes: joindre(avecEffectifs(g.regimes, effectifs)),
});

/** id choisi par l'app : les coordonnées du référent s'enregistrent juste après avec le même id. */
export const creerGroupe = (id: string, g: Omit<Groupe, 'id'>): Promise<Resultat> =>
  prudent(async () => verifier(await supabase.from('groupes').insert({ id, ...versLigne(g) }).select('id')));

export const modifierGroupe = (id: string, g: Omit<Groupe, 'id'>): Promise<Resultat> =>
  prudent(async () => verifier(await supabase.from('groupes').update(versLigne(g)).eq('id', id).select('id')));

/** Valide un brouillon (ou le repasse en brouillon). */
export const changerStatut = (id: string, statut: StatutGroupe): Promise<Resultat> =>
  prudent(async () => verifier(await supabase.from('groupes').update({ statut }).eq('id', id).select('id')));

export const supprimerGroupe = (id: string): Promise<Resultat> =>
  prudent(async () => verifier(await supabase.from('groupes').delete().eq('id', id).select('id')));

// ── Coordonnées des référents (table groupes_contacts : admin et salle ; la cuisine reçoit une liste vide) ──

export async function chargerContacts(): Promise<ContactGroupe[]> {
  const { data, error } = await supabase.from('groupes_contacts').select('groupe_id, nom, email, telephone, groupe, date_groupe');
  if (error) throw new Error(error.message);
  return data.map(l => ({ groupe_id: l.groupe_id ?? null, nom: texte(l.nom), email: texte(l.email), telephone: texte(l.telephone), groupe: texte(l.groupe), date_groupe: l.date_groupe ?? null }));
}

/** Une ligne par groupe (remplacée à chaque enregistrement) ; nom et date du groupe recopiés pour la base de contacts. */
export const enregistrerContact = (c: ContactGroupe & { groupe_id: string }): Promise<Resultat> =>
  prudent(async () => verifier(await supabase.from('groupes_contacts').upsert(c, { onConflict: 'groupe_id' }).select('groupe_id')));
