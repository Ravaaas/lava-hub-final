-- Groupes : nombre d'enfants (menu enfant). Rejouable. À appliquer AVANT de publier l'app (elle écrit `enfants`).
--
-- enfants = enfants compris dans pax ; 0 par défaut (tous les groupes existants). Un brouillon sans nombre de personnes (pax = 0) peut déjà en avoir.
-- Les niveaux du menu enfant et les lignes d'allergies d'enfants portent "enfant": true dans niveaux et profils (jsonb).

alter table public.groupes add column if not exists enfants integer not null default 0;
alter table public.groupes drop constraint if exists groupes_enfants_check;
alter table public.groupes add constraint groupes_enfants_check check (enfants >= 0 and (enfants <= pax or pax = 0));
