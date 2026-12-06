-- LAVA Hub Cuisine — recettes « event » de Yokitup (étiquette RECETTE EVENT : Taste of Paris, Lyon…).
-- À coller UNE FOIS dans Supabase > SQL Editor, puis « Run ». Rejouable sans risque.
-- Ne change aucune règle d'accès existante : une nouvelle table seulement.
--
-- yokitup_events : une ligne par recette active de Yokitup étiquetée RECETTE EVENT, avec ses ingrédients et la quantité
-- que la recette produit (« 1 pièce », « 95 kg »). Remplie par l'Edge Function « yokitup » seulement (chaque nuit et
-- bouton de Config > Yokitup) ; lecture : tout membre actif. Les allergènes viennent de yokitup_allergenes (même id).
-- Affichées dans Fiches recette > Event, et proposées dans la composition des groupes.

create table if not exists public.yokitup_events (
  id text primary key,                         -- identifiant du produit Yokitup (recette)
  nom text not null,                           -- « LANGOUSTINE TASTE OF PARIS 2026 »
  pour text not null default '',               -- quantité produite par la recette : « 1 pièce », « 95 kg »
  -- [{ id, nom, quantite, unite, sous_recette, allergenes: [..], traces: [..] }]
  ingredients jsonb not null default '[]'::jsonb,
  lu_le timestamptz not null default now()
);

alter table public.yokitup_events enable row level security;
revoke all on public.yokitup_events from anon;

drop policy if exists yokitup_events_lecture on public.yokitup_events;
create policy yokitup_events_lecture on public.yokitup_events for select to authenticated using ((select public.mon_role()) is not null);

