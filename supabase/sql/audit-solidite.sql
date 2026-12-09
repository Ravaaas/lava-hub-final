-- LAVA Hub Cuisine — corrections de l'audit de décembre 2026 (rejouable sans risque)
-- À appliquer AVANT de publier l'app et de déployer les fonctions (l'ancienne app continue de marcher avec).
-- Contenu : 1. allergènes complets  2. code de première connexion  3. journal ouvert à toute l'équipe
--           4. sauvegardes complètes + copie du lundi par email  5. fin du « mot de passe temporaire ».
-- Le ménage qui doit attendre le déploiement des fonctions est dans audit-solidite-apres.sql.
-- Vérification du calcul des allergènes : verif-allergenes.sql (jouée puis annulée).

-- ════════════════════════════════════════════════════════════════════════════
-- 1. ALLERGÈNES COMPLETS d'une fiche recette
--    Avant : seulement ceux des fiches techniques liées directement.
--    Maintenant : aussi ceux des fiches liées DANS LES INGRÉDIENTS de ces fiches (à tous les niveaux), et ceux cochés
--    sur un élément écrit à la main ({text, grammage, allergenes: [...]}).
--    Toujours : si un lien direct est cassé, la liste ne peut que grandir.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.fr_allergenes(sous jsonb, stocke text) returns text
language sql stable set search_path = public as $$
  with recursive elements as (
    select e from jsonb_array_elements(case when jsonb_typeof(sous) = 'array' then sous else '[]'::jsonb end) e
  ),
  ids as (
    select fid from (select case jsonb_typeof(e) when 'string' then e #>> '{}' else e ->> 'id' end as fid from elements) l
    where fid is not null
  ),
  toutes as (
    select fid from ids
    union   -- « union » et non « union all » : une fiche déjà vue n'est pas suivie deux fois (pas de boucle)
    select i ->> 'ficheId'
    from toutes t
    join public.fiches f on f.id::text = t.fid
    cross join lateral jsonb_array_elements(case when jsonb_typeof(f.ingredients) = 'array' then f.ingredients else '[]'::jsonb end) i
    where jsonb_typeof(i) = 'object' and i ->> 'ficheId' is not null
  ),
  calc as (
    select unnest(public.allerg_liste(f.allergenes)) as a from public.fiches f where f.id::text in (select fid from toutes)
    union
    select unnest(public.allerg_liste(e -> 'allergenes')) from elements where jsonb_typeof(e) = 'object'
  ),
  orphelin as (select exists (select 1 from ids where fid not in (select id::text from public.fiches)) as o),
  ancien as (select unnest(public.allerg_liste(to_jsonb(coalesce(stocke, '')))) as a)
  select coalesce(string_agg(a, ', ' order by a), '')
  from (select a from calc union select a from ancien where (select o from orphelin)) r
$$;

-- Fiche technique modifiée (allergènes OU ingrédients, donc ses fiches liées) : toutes les fiches recette dont le calcul
-- change sont mises à jour, même quand la fiche est utilisée à travers une autre. Fiche supprimée : comme avant.
create or replace function public.trg_fiche_apres() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    update public.fiches_recette fr
       set allergenes = public.fr_allergenes(fr.sous_recettes, fr.allergenes)
     where fr.allergenes is distinct from public.fr_allergenes(fr.sous_recettes, fr.allergenes);
    return new;
  else
    update public.fiches x
       set ingredients = (select coalesce(jsonb_agg(case when i ->> 'ficheId' = old.id::text then i - 'ficheId' else i end), '[]'::jsonb)
                          from jsonb_array_elements(x.ingredients) i)
     where jsonb_typeof(x.ingredients) = 'array'
       and exists (select 1 from jsonb_array_elements(x.ingredients) i where i ->> 'ficheId' = old.id::text);
    update public.fiches_recette fr
       set sous_recettes = (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(fr.sous_recettes) e
                            where (case jsonb_typeof(e) when 'string' then e #>> '{}' else e ->> 'id' end) is distinct from old.id::text)
     where jsonb_typeof(fr.sous_recettes) = 'array'
       and exists (select 1 from jsonb_array_elements(fr.sous_recettes) e
                   where (case jsonb_typeof(e) when 'string' then e #>> '{}' else e ->> 'id' end) = old.id::text);
    return old;
  end if;
end $$;
drop trigger if exists fiche_maj on public.fiches;
create trigger fiche_maj after update of allergenes, ingredients on public.fiches
  for each row when (old.allergenes is distinct from new.allergenes or old.ingredients is distinct from new.ingredients)
  execute function public.trg_fiche_apres();

-- Correction des fiches recette existantes (le jour de l'audit : Soja et Sulfites sur la TRUITE, Lactose sur les BOULES DE FEU).
update public.fiches_recette set allergenes = public.fr_allergenes(sous_recettes, allergenes)
 where allergenes is distinct from public.fr_allergenes(sous_recettes, allergenes);

-- ════════════════════════════════════════════════════════════════════════════
-- 2. CODE DE PREMIÈRE CONNEXION
--    Un profil sans mot de passe est « ouvert » sur l'écran de connexion (public). Sans code, n'importe qui pouvait choisir
--    son mot de passe à sa place. La base crée donc un code (8 caractères au hasard) pour tout profil sans compte ; l'admin
--    le lit dans Config > Équipe et le donne à la personne ; la fonction « equipe » l'exige. Il disparaît à l'activation.
--    Lisible par l'admin seulement (règles de « membres » : chacun sa ligne, l'admin toutes).
-- ════════════════════════════════════════════════════════════════════════════
alter table public.membres add column if not exists code_activation text;

create or replace function public.trg_code_activation() returns trigger
language plpgsql set search_path = public as $$
declare octets bytea;
begin
  if new.compte_cree then
    new.code_activation := null;
  elsif tg_op = 'INSERT' or old.compte_cree or new.code_activation is null then
    -- gen_random_uuid() tire au sort avec le générateur sûr de Postgres ; on ne garde que des octets entièrement aléatoires.
    -- 32 caractères possibles (ni 0, 1, I, O : le code se dicte) : 256 = 8 × 32, chaque caractère a la même chance.
    octets := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
    new.code_activation := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(octets, i) % 32 + 1, 1), '')
                            from unnest(array[0, 1, 2, 3, 16, 17, 18, 19]) i);
  end if;
  return new;
end $$;
drop trigger if exists code_activation on public.membres;
create trigger code_activation before insert or update on public.membres
  for each row execute function public.trg_code_activation();
revoke execute on function public.trg_code_activation() from public, anon, authenticated;
-- profils déjà ouverts : un code tout de suite
update public.membres set compte_cree = compte_cree where not compte_cree and code_activation is null;

-- ════════════════════════════════════════════════════════════════════════════
-- 3. JOURNAL : tout membre actif peut y écrire (la cuisine en était exclue : ses erreurs d'app n'étaient jamais notées).
--    La lecture reste réservée à l'admin.
-- ════════════════════════════════════════════════════════════════════════════
drop policy if exists "ecriture audit" on public.audit_log;
create policy "ecriture audit" on public.audit_log for insert to authenticated
  with check (public.mon_role() is not null);

-- ════════════════════════════════════════════════════════════════════════════
-- 4. SAUVEGARDES : prix du Ratio, liens Yokitup et fiche allergènes imprimée ajoutés à la copie de la nuit ;
--    chaque lundi à 5 h UTC, la fonction « sauvegarde » envoie la dernière copie (et les photos) par email.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.faire_sauvegarde() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.sauvegardes (contenu) select jsonb_build_object(
    'fiches',             (select coalesce(jsonb_agg(to_jsonb(f)), '[]'::jsonb) from public.fiches f),
    'fiches_recette',     (select coalesce(jsonb_agg(to_jsonb(r) - 'photo'), '[]'::jsonb) from public.fiches_recette r),
    'groupes',            (select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb) from public.groupes g),
    'groupes_contacts',   (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.groupes_contacts x),
    'config',             (select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from public.lava_config c where c.id <> 'audit_log'),
    'membres',            (select coalesce(jsonb_agg(to_jsonb(m) - 'code_activation'), '[]'::jsonb) from public.membres m),
    'perso_produits',     (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.perso_produits x),
    'perso_saisies',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.perso_saisies x),
    'perso_commentaires', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.perso_commentaires x),
    'perso_validations',  (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.perso_validations x),
    'pertes',             (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.pertes x),
    'ratio_carte',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.ratio_carte x),
    'ratio_menus',        (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.ratio_menus x),
    'ratio_regles',       (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.ratio_regles x),
    'yokitup_liens',      (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.yokitup_liens x),
    'allergenes_imprimes',(select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from public.allergenes_imprimes x));
  delete from public.sauvegardes where id not in (select id from public.sauvegardes order by cree_le desc limit 14);
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'sauvegarde-email-lundi';
select cron.schedule('sauvegarde-email-lundi', '0 5 * * 1', $cron$
  select net.http_post(
    url := 'https://qmvxmxzsmpigvseuidcd.supabase.co/functions/v1/sauvegarde',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtdnhteHpzbXBpZ3ZzZXVpZGNkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3MTY1ODYsImV4cCI6MjA5NzI5MjU4Nn0._kDu_tyJbr9Hcckg_dC0OYsSqh23aPND96wMX_KLdAc', 'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtdnhteHpzbXBpZ3ZzZXVpZGNkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3MTY1ODYsImV4cCI6MjA5NzI5MjU4Nn0._kDu_tyJbr9Hcckg_dC0OYsSqh23aPND96wMX_KLdAc',
      'x-cron-token', (select jeton from public.perso_cron where id = 1)),
    body := '{"auto": true}'::jsonb,
    timeout_milliseconds := 60000)
$cron$);

-- ════════════════════════════════════════════════════════════════════════════
-- 5. FIN DU « MOT DE PASSE TEMPORAIRE » : plus rien ne le posait depuis que chacun crée son mot de passe.
--    mon_role() ne le regarde plus ; la colonne et mdp_change() sont retirées dans audit-solidite-apres.sql.
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.mon_role() returns text
language sql stable security definer set search_path = public as $$
  select case
    when lower(coalesce(auth.jwt() ->> 'email', '')) = 'alexandre.ravasio@outlook.com' then 'admin'
    else (select m.role from public.membres m
          where m.email = lower(coalesce(auth.jwt() ->> 'email', ''))
            and m.actif)
  end
$$;
