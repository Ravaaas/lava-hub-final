// Modèle de l'application : les données telles que les écrans les utilisent (déjà normalisées par src/db/).
import type { Equipe, Role } from '../db/database.types';
export type { Equipe, Role };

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

/** Élément d'une fiche recette, dans l'ordre de dressage : une fiche technique liée ou un élément libre. */
export type Element =
  | { type: 'fiche'; id: string; grammage: string; grammageMenu?: string }
  /** `allergenes` : cochés à la main sur un élément sans fiche technique (« LIEU JAUNE » : Poisson) ; la base les ajoute au plat. */
  | { type: 'libre'; texte: string; grammage: string; grammageMenu?: string; allergenes?: string[] };
/** Portion d'un plat : à la carte (grammage) ou dans les menus (grammageMenu, sinon le grammage carte). */
export type Portion = 'carte' | 'menu';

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

/**
 * Recette « event » de Yokitup choisie pour un groupe, recopiée dans le plat : nom des ingrédients avec leur quantité,
 * allergènes et traces, quantité produite (« 1 pièce », « 95 kg »). Rafraîchie depuis Yokitup à chaque chargement.
 */
export interface PlatEvent { id: string; pour: string; allergenes: string[]; traces: string[]; elements: { nom: string; grammage: string }[] }
/** Plat : fiche recette du Hub, ou plat écrit (plat libre, ou recette event de Yokitup quand `event` est là). */
export type Plat = { frId: string } | { texte: string; event?: PlatEvent };
export interface Service { nom: string; plats: Plat[] }
export interface Menu { id: string; nom: string; services: Service[] }
/** Plat d'un groupe : le nombre commandé à l'avance (null = pas encore connu). */
export type PlatCompte = Plat & {
  qte: number | null;
  /** Plat du même niveau qu'il remplace pour les personnes allergiques (clé : id de la fiche recette ou texte du plat libre). */
  remplace?: string;
  /** Personnes (id des lignes d'allergies et régimes) servies avec ce plat : écrites en face du plat sur la fiche. */
  pour?: string[];
  /** Formulaire seulement, jamais enregistré : nombre tapé à la main, que le calcul automatique ne touche plus. */
  saisi?: boolean;
};
/** Niveau du menu d'un groupe (Entrée, Plat, Dessert…), copié du menu choisi ou composé pour le groupe. */
/** `enfant` : niveau du menu enfant, compté sur le nombre d'enfants et non sur les adultes. */
export interface Niveau { nom: string; plats: PlatCompte[]; enfant?: boolean }

/** Brouillon : fiche pas encore validée (à finir), d'une autre couleur dans la liste et marquée sur la fiche imprimée. */
export type StatutGroupe = 'confirme' | 'brouillon';

export interface Groupe {
  id: string;
  statut: StatutGroupe;
  nom: string;
  date: string;
  heure: string;
  pax: number;
  /** Enfants compris dans `pax` ; ils mangent le menu enfant. */
  enfants: number;
  /** Événement hors du restaurant : la fiche devient la fiche de fonction des cuisiniers (pas de salle). */
  exterieur: boolean;
  lieu: string;
  /** Matériel à prévoir pour un événement extérieur (texte libre, une ligne par objet). */
  materiel: string;
  salle: string;
  menu_id: string | null;
  menu_nom: string | null;
  /** Niveaux du menu du groupe, avec le nombre de chaque plat. Vide = pas encore composé (on reprend alors le menu choisi). */
  niveaux: Niveau[];
  /** Personnes avec allergies ou régimes : une ligne par personne (ou par personnes qui ont exactement les mêmes). */
  profils: Profil[];
  /** Résumé des profils (calculé) : allergies et régimes du groupe, et nombre de personnes concernées par chacun. */
  allergenes: string[];
  regimes: string[];
  effectifs: Record<string, number>;
  notes: string;
  /** Boissons précommandées (texte libre). */
  boissons: string;
  reglement: Reglement;
  /** Montant de l'empreinte, de l'acompte ou du règlement, en euros ; null = non précisé (toujours null si rien reçu). */
  montant: number | null;
  /** Nom de la personne référente du groupe (imprimé sur la fiche). */
  referent: string;
}

/** nb personnes qui ont toutes ces allergies et ces régimes (ex. 1 personne Œuf + Moutarde). */
/** `id` : identifie la ligne pour la relier à un plat (absent sur les profils tirés des anciennes colonnes texte avant enregistrement). */
export interface Profil { id?: string; nb: number; allergenes: string[]; regimes: string[]; /** ligne qui concerne des enfants (menu enfant) */ enfant?: boolean }

/** Coordonnées du référent d'un groupe (table groupes_contacts : admin et salle seulement). groupe_id null = groupe supprimé. */
export interface ContactGroupe {
  groupe_id: string | null;
  nom: string;
  email: string;
  telephone: string;
  groupe: string;
  date_groupe: string | null;
}

/** Où en est le paiement du groupe. */
export type Reglement = 'aucun' | 'empreinte' | 'acompte' | 'regle';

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
