import { supabase } from '../lib/supabase';
import type { ContactGroupe, Groupe, Niveau, PlatCompte, PlatEvent, Profil, StatutGroupe } from '../domain/types';
import { avecEffectifs, joindre, listeAllergenes, separerEffectifs } from '../domain/allergenes';
import { lirePlat } from './config';
import { lireMontant, lireReglement, profilsDepuisAnciens, resumeProfils } from '../domain/groupes';
import { objet, tableau, texte, textes } from './lecture';
import { prudent, verifier, type Resultat } from './resultat';

// Recette event recopiée dans le plat (objet simple, enregistré tel quel en jsonb).
const versEvent = (e: PlatEvent) => ({ id: e.id, pour: e.pour, allergenes: [...e.allergenes], traces: [...e.traces], elements: e.elements.map(x => ({ nom: x.nom, grammage: x.grammage })) });

// Plat d'un niveau : {frId, qte, remplace?} ou {text, qte, remplace?} ; qte absente ou illisible = pas encore connue.
function lirePlatCompte(v: unknown): PlatCompte | null {
  const p = lirePlat(v);
  const { qte: q, remplace, pour } = objet(v);
  if (!p) return null;
  const lu: PlatCompte = { ...p, qte: typeof q === 'number' && Number.isFinite(q) ? q : null };
  if (texte(remplace)) lu.remplace = texte(remplace);
  const ids = textes(pour);
  if (ids.length) lu.pour = ids;
  return lu;
}
const lireNiveau = (v: unknown): Niveau => ({ nom: texte(objet(v).nom), plats: tableau(objet(v).plats).map(lirePlatCompte).filter(p => p !== null), ...(objet(v).enfant === true ? { enfant: true } : {}) });

/** Niveaux enregistrés ; à défaut, les anciens plats sur mesure en un seul niveau sans nom. */
function lireNiveaux(niveaux: unknown, platsSurMesure: unknown): Niveau[] {
  const n = tableau(niveaux).map(lireNiveau);
  if (n.length) return n;
  const plats = tableau(platsSurMesure).map(lirePlat).filter(p => p !== null).map(p => ({ ...p, qte: null }));
  return plats.length ? [{ nom: '', plats }] : [];
}

// Profil : {nb, allergenes, regimes} ; nombre illisible = 1 personne ; ligne sans allergie ni régime ignorée.
function lireProfil(v: unknown): Profil | null {
  const o = objet(v);
  const nb = typeof o.nb === 'number' && Number.isInteger(o.nb) && o.nb > 0 ? o.nb : 1;
  const p: Profil = { nb, allergenes: textes(o.allergenes), regimes: textes(o.regimes) };
  if (texte(o.id)) p.id = texte(o.id);
  if (o.enfant === true) p.enfant = true;
  return p.allergenes.length || p.regimes.length ? p : null;
}

export async function chargerGroupes(): Promise<Groupe[]> {
  const { data, error } = await supabase.from('groupes').select('*').order('date');
  if (error) throw new Error(error.message);
  return data.map(l => {
    // profils enregistrés ; à défaut (anciens groupes), une ligne par allergie et par régime des colonnes texte
    const lus = tableau(l.profils).map(lireProfil).filter(p => p !== null);
    const al = separerEffectifs(listeAllergenes(l.allergenes));
    const re = separerEffectifs(listeAllergenes(l.regimes));
    // chaque ligne a un id (pour la relier à un plat) : les lignes enregistrées avant gardent le même, d'une lecture à l'autre, grâce à leur rang
    const profils = (lus.length ? lus : profilsDepuisAnciens(al.noms, re.noms, { ...al.effectifs, ...re.effectifs })).map((p, i) => (p.id ? p : { ...p, id: `p${i + 1}` }));
    return {
    id: l.id,
    statut: l.statut === 'brouillon' ? 'brouillon' : 'confirme',
    nom: l.nom,
    date: l.date,
    heure: l.heure ?? '',
    pax: l.pax,
    enfants: typeof l.enfants === 'number' && l.enfants > 0 ? l.enfants : 0,
    exterieur: l.exterieur === true,
    lieu: texte(l.lieu),
    materiel: texte(l.materiel),
    salle: l.salle ?? '',
    menu_id: l.menu_id,
    menu_nom: l.menu_nom,
    niveaux: lireNiveaux(l.niveaux, l.plats_sur_mesure),
    profils,
    ...resumeProfils(profils),
    notes: l.notes ?? '',
    boissons: texte(l.boissons),
    reglement: lireReglement(l.reglement),
    montant: lireMontant(l.montant),
    referent: texte(l.referent),
    };
  });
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
