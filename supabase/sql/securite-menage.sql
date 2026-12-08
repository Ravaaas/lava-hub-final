-- Ménage de sécurité (8 déc. 2026), d'après les conseils de sécurité de Supabase. Rejouable.

-- 1. Les fonctions de déclencheur ne s'appellent pas à la main : plus d'exécution par l'API (visiteur ou membre connecté).
--    Les déclencheurs continuent de les lancer : c'est déjà le cas de trg_perso_auteur (pertes-perso.sql).
revoke execute on function public.trg_allergenes_imprimes(), public.trg_contact_modifie(), public.trg_fiche_apres(),
  public.trg_fr_allergenes(), public.trg_modifie() from public, anon, authenticated;

-- 2. Chemin de recherche figé pour la seule fonction qui ne l'avait pas.
alter function public.trg_contact_modifie() set search_path = public;

-- 3. membres : l'email du jeton et le rôle sont lus une fois par requête, pas une fois par ligne (même règle qu'avant).
alter policy "membre voit sa ligne" on public.membres
  using (email = lower(coalesce((select auth.jwt() ->> 'email'), '')) or (select public.is_admin()));

-- 4. Ancienne table « plats » (d'avant les fiches recette) : vide, lue par aucune version de l'app, pas même l'étiquette ancienne-version.
drop table if exists public.plats;
