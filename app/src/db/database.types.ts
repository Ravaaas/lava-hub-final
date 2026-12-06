// Types des tables Supabase (projet « LAVA HUB »), au format attendu par supabase-js.
// Écrits d'après la base et les fichiers supabase-*.sql. Les colonnes jsonb restent en `Json` ici :
// leur forme réelle (deux formats d'allergènes, anciens menus…) est lue et normalisée par src/db/ (étape 3).
// Pour les régénérer depuis la base : npx supabase gen types typescript --project-id qmvxmxzsmpigvseuidcd
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Table<Row, Required extends keyof Row = never> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

export type Role = 'admin' | 'salle' | 'cuisine';
export type Equipe = 'cuisine' | 'salle';

export interface Database {
  public: {
    Tables: {
      fiches: Table<{
        id: string;
        nom: string;
        categorie: string | null;
        quantite_nette: string | null;
        conditionnement: string | null;   // tableau JSON sérialisé en texte : '["Sac sous vide — 850 g"]'
        allergenes: Json;                 // « Gluten, Lactose » OU ["Gluten","Lactose"]
        ingredients: Json;
        process: Json;
        modifie_par: string | null;
        modifie_le: string | null;
      }, 'nom'>;
      fiches_recette: Table<{
        id: string;
        nom: string;
        nom_court: string | null;         // élément principal du plat, pour la fiche allergènes
        statut: string | null;
        photo: string | null;             // image en base64 (data:image/jpeg…), chargée à la demande
        allergenes: string | null;        // calculé par la base
        sous_recettes: Json;
        modifie_par: string | null;
        modifie_le: string | null;
      }, 'nom'>;
      groupes: Table<{
        id: string;
        nom: string;
        date: string;
        heure: string | null;
        pax: number;
        enfants: number;
        exterieur: boolean | null;
        lieu: string;
        materiel: string;
        salle: string | null;
        source: string | null;
        menu_id: string | null;
        menu_nom: string | null;
        plats_sur_mesure: Json | null;
        niveaux: Json;
        profils: Json;
        statut: string;
        reglement: string;
        boissons: string;
        montant: number | null;
        referent: string;
        allergenes: string | null;
        regimes: string | null;
        notes: string | null;
        modifie_par: string | null;
        modifie_le: string | null;
      }, 'nom' | 'date' | 'pax'>;
      // Coordonnées des référents (supabase/sql/groupes-contacts.sql) : admin et salle seulement.
      groupes_contacts: Table<{
        id: string;
        groupe_id: string | null;
        nom: string;
        email: string;
        telephone: string;
        groupe: string;
        date_groupe: string | null;
        modifie_le: string;
      }>;
      lava_config: Table<{ id: string; data: Json }, 'id' | 'data'>;
      membres: Table<{
        email: string;
        prenom: string;
        nom: string;
        poste: string;
        equipe: Equipe;
        role: Role;
        actif: boolean;
        compte_cree: boolean;
        doit_changer_mdp: boolean;
      }, 'email' | 'prenom' | 'role'>;
      audit_log: Table<{
        ts: number;
        action: string;
        fiche_nom: string | null;
        profil: string | null;
        detail: Json;
      }, 'ts' | 'action'>;
      sauvegardes: Table<{ id: number; cree_le: string; contenu: Json }>;
      // Pertes & Perso (supabase/sql/pertes-perso.sql). Auteurs et dates de modification remplis par la base.
      // quantite est un numeric : selon le client, il arrive en nombre ou en texte (« 0.2 »).
      perso_produits: Table<{ cle: string; nom: string; unite: string; categorie: string; actif: boolean; cree_le: string }, 'cle' | 'nom'>;
      perso_saisies: Table<{ date: string; produit_cle: string; quantite: number | string; saisi_par: string; saisi_email: string; modifie_le: string }, 'date' | 'produit_cle' | 'quantite'>;
      perso_commentaires: Table<{ date: string; email: string; nom: string; texte: string; modifie_le: string }, 'date' | 'texte'>;
      perso_validations: Table<{ date: string; valide_le: string; valide_par: string }, 'date'>;
      pertes: Table<{ id: string; date: string; produit: string; quantite: number | string; unite: string; raison: string; precision: string; saisi_par: string; saisi_email: string; cree_le: string }, 'date' | 'produit' | 'quantite' | 'unite' | 'raison'>;
      perso_recaps: Table<{ semaine: string; envoye_le: string; destinataire: string }, 'semaine'>;
      // Yokitup (supabase/sql/yokitup.sql) : copie des recettes remplie par la fonction « yokitup », liens posés par l'admin.
      yokitup_recettes: Table<{ id: string; nom: string; plat: string; version: string; etiquettes: string[]; ingredients: Json; lu_le: string }, 'id' | 'nom' | 'plat'>;
      // Allergènes des recettes Yokitup, sous-recettes comprises (supabase/sql/yokitup-allergenes.sql) : remplie par la fonction « yokitup ».
      yokitup_allergenes: Table<{ id: string; nom: string; allergenes: string[]; traces: string[]; lu_le: string }, 'id' | 'nom'>;
      // Recettes event de Yokitup (supabase/sql/yokitup-events.sql) : remplie par la fonction « yokitup », lecture pour tout membre.
      yokitup_events: Table<{ id: string; nom: string; pour: string; ingredients: Json; lu_le: string }, 'id' | 'nom'>;
      yokitup_liens: Table<{ plat: string; fiche_recette_id: string; relie_par: string | null; relie_le: string }, 'plat' | 'fiche_recette_id'>;
      // Ratio (supabase/sql/ratio.sql) : admin seulement, lecture comprise. Coûts calculés par la fonction « yokitup ».
      yokitup_couts: Table<{ recette_id: string; cout: number | null; manquants: string[]; lu_le: string }, 'recette_id'>;
      ratio_regles: Table<{ id: number; coefficient: number; tva: number; perte: number; modifie_par: string | null; modifie_le: string }>;
      ratio_menus: Table<{ id: string; nom: string; menu_hub: string; version: string; prix_ttc: number; temps: Json; plats: Json; ordre: number; modifie_par: string | null; modifie_le: string }, 'id' | 'nom' | 'menu_hub' | 'version' | 'prix_ttc'>;
      ratio_carte: Table<{ plat: string; prix_ttc: number; modifie_par: string | null; modifie_le: string }, 'plat' | 'prix_ttc'>;
      yokitup_synchros: Table<{ id: number; le: string; par: string | null; recettes: number; ok: boolean; message: string | null }>;
      // Fiche allergènes imprimée de chaque menu (supabase/sql/allergenes-menus.sql) ; imprime_le et imprime_par remplis par la base.
      allergenes_imprimes: Table<{ menu_id: string; menu_nom: string; lignes: Json; imprime_le: string; imprime_par: string }, 'menu_id'>;
    };
    Views: { [_ in never]: never };
    Functions: {
      profils_connexion: { Args: { [_ in never]: never }; Returns: { email: string; prenom: string; nom: string; poste: string; equipe: Equipe; statut: 'actif' | 'ouvert' }[] };
      mdp_change: { Args: { [_ in never]: never }; Returns: undefined };
      sauvegarder_maintenant: { Args: { [_ in never]: never }; Returns: undefined };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
}
