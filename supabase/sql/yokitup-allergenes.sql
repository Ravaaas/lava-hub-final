-- LAVA Hub Cuisine — allergènes des recettes Yokitup (sous-recettes comprises), comparés aux fiches techniques du Hub.
-- Déjà appliqué ; rejouable sans risque. Ne change aucune règle d'accès existante : une nouvelle table seulement.
--
-- yokitup_allergenes : une ligne par recette active de Yokitup (plat ou sous-recette : BROCAMOLE, CONDIMENT CITRON VERT…),
-- avec ses allergènes recalculés à partir de ses ingrédients (Yokitup ne les donne que pour les produits achetés).
-- Remplie par l'Edge Function « yokitup » seulement (chaque nuit et bouton de Config > Yokitup) ; lecture : tout membre.
-- Config > Yokitup signale chaque fiche technique dont les allergènes diffèrent de la recette Yokitup du même nom.

create table if not exists public.yokitup_allergenes (
  id text primary key,                         -- identifiant du produit Yokitup (recette)
  nom text not null,                           -- « BROCAMOLE »
  allergenes text[] not null default '{}',     -- noms du Hub : « Lactose », « Œuf »…
  traces text[] not null default '{}',
  lu_le timestamptz not null default now()
);

alter table public.yokitup_allergenes enable row level security;
revoke all on public.yokitup_allergenes from anon;

drop policy if exists yokitup_allergenes_lecture on public.yokitup_allergenes;
create policy yokitup_allergenes_lecture on public.yokitup_allergenes for select to authenticated using ((select public.mon_role()) is not null);
