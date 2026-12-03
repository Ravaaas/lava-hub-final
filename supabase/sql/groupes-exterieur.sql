-- Groupes : événement extérieur (fiche de fonction des cuisiniers). Rejouable.
-- À appliquer AVANT de publier l'app (elle écrit `exterieur`, `lieu` et `materiel`).
--
-- exterieur = événement hors du restaurant (pas de salle) ; lieu = adresse ou nom du lieu ;
-- materiel = matériel à prévoir, texte libre, une ligne par objet.

alter table public.groupes add column if not exists exterieur boolean not null default false;
alter table public.groupes add column if not exists lieu text not null default '';
alter table public.groupes add column if not exists materiel text not null default '';
