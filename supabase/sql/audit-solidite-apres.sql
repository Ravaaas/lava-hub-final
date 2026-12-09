-- LAVA Hub Cuisine — ménage de l'audit de décembre 2026 (rejouable sans risque)
-- À appliquer APRÈS avoir publié l'app et redéployé les 6 fonctions : leurs anciennes versions lisaient encore cette colonne.
drop function if exists public.mdp_change();
alter table public.membres drop column if exists doit_changer_mdp;
