// Modèle de l'application : les données telles que les écrans les utilisent (déjà normalisées par src/db/).
// Groupes, menus, plats et éléments de fiche recette sont définis avec leurs règles, dans le fichier partagé avec l'email du lundi.
import type { Equipe, Role } from '../db/database.types';
import type { Element } from '../../../supabase/functions/recap-groupes/domaine';
export type { Equipe, Role };
export type { Element, Groupe, Menu, Niveau, Plat, PlatCompte, PlatEvent, Portion, Profil, Reglement, Service, StatutGroupe } from '../../../supabase/functions/recap-groupes/domaine';

export interface Ingredient {
  nom: string;
  quantite: string;
  unite: string;
  /** Lien vers une autre fiche technique utilisée comme ingrédient. */
  ficheId?: string;
  /** Quantité brute (avec parure) ; `quantite_net` = quantité après épluchage. */
  brut?: boolean;
  quantite_net?: string;
}

export interface Fiche {
  id: string;
  nom: string;
  categorie: string;
  quantite_nette: string;
  conditionnement: string[];
  allergenes: string[];
  ingredients: Ingredient[];
  process: string[];
}

export type StatutFR = 'carte' | 'partages' | 'lunch' | 'enfant' | 'bestof' | 'archive';

export interface FicheRecette {
  id: string;
  nom: string;
  /** Élément principal du plat (BŒUF, BROCAMOLE…), écrit sur la fiche allergènes ; vide = premier élément du nom. */
  nomCourt?: string;
  statut: StatutFR;
  /** Calculés par la base : fiches liées (et celles liées dans leurs ingrédients) et allergènes cochés sur les éléments écrits à la main. */
  allergenes: string[];
  elements: Element[];
  /** undefined = pas encore chargée (chargée à la demande) ; null = pas de photo. */
  photo?: string | null;
}

/** Coordonnées du référent d'un groupe (table groupes_contacts : admin et salle seulement). groupe_id null = groupe supprimé. */
export interface ContactGroupe {
  groupe_id: string | null;
  nom: string;
  email: string;
  telephone: string;
  groupe: string;
  date_groupe: string | null;
}

export interface Membre {
  email: string;
  prenom: string;
  nom: string;
  poste: string;
  equipe: Equipe;
  role: Role;
  actif: boolean;
  compte_cree: boolean;
  /** Code de première connexion, créé par la base tant que la personne n'a pas de mot de passe ; lisible par l'admin seulement. */
  code_activation: string | null;
}

export interface ProfilConnexion {
  email: string;
  prenom: string;
  nom: string;
  poste: string;
  equipe: Equipe;
  /** « ouvert » = pas encore de mot de passe : première connexion. */
  premiereConnexion: boolean;
}

export interface EvenementJournal {
  ts: number;
  action: string;
  ficheNom: string;
  par: string;
  detail: string[];
}
