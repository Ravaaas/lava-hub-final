-- Contrôle du déstockage caisse → Yokitup (Edge Function « controle-destockage »). Rejouable.
-- À coller dans Supabase > SQL Editor, puis « Run ». Nécessite supabase/sql/pertes-perso.sql (table perso_cron, son jeton).
-- Ne change aucune règle d'accès existante : seules de nouvelles tables et deux tâches pg_cron sont créées.
--
--   controle_destockage_jours    une ligne par jour contrôlé (encaissé, sorti du stock, écart, statut, email envoyé) ;
--                                sert aussi à la normale (médiane) des 28 jours précédents.
--   controle_destockage_touches  touches de la caisse déjà vues (reliée ou non, première vue) : repère les nouvelles et
--                                celles qui perdent leur lien ; la liste du lundi détaille celles vues après le premier passage.
--   controle_destockage_envois   urgences déjà envoyées (empreinte « touche:… », « ecart:AAAA-MM-JJ », « cout:… ») et
--                                semaines déjà récapitulées (« hebdo:AAAA-NN ») : chaque urgence ne part qu'une fois.
--   pg_cron                      8 h UTC chaque jour (contrôle de la veille), 11 h UTC (rattrapage si la vente de la veille
--                                n'était pas encore arrivée dans Yokitup). Le lundi, le passage envoie aussi la liste de la semaine.
-- Les trois tables sont illisibles depuis l'app (RLS sans règle) : la fonction seule y accède (clé service_role).
-- La clé « anon » ci-dessous est publique par conception.

create extension if not exists pg_net;

create table if not exists public.controle_destockage_jours (
  date          date primary key,
  encaisse_ttc  numeric,
  encaisse_ht   numeric,
  relie_ttc     numeric,
  ecart_ttc     numeric,
  statut        text not null check (statut in ('traite', 'aucune-vente', 'non-lu')),
  urgences      int not null default 0,
  envoye        boolean not null default false,
  traite_le     timestamptz not null default now()
);
alter table public.controle_destockage_jours enable row level security;

create table if not exists public.controle_destockage_touches (
  id             text primary key,
  nom            text not null default '',
  type           text not null default 'item',
  relie          boolean not null default false,
  produit_id     text,
  premiere_vue   timestamptz not null default now(),
  vue_le         timestamptz not null default now()
);
alter table public.controle_destockage_touches enable row level security;

create table if not exists public.controle_destockage_envois (
  empreinte  text primary key,
  genre      text not null,
  titre      text not null default '',
  lien       text,
  envoye_le  timestamptz not null default now()
);
alter table public.controle_destockage_envois enable row level security;

select cron.unschedule(jobid) from cron.job where jobname in ('controle-destockage-matin', 'controle-destockage-rattrapage');
select cron.schedule('controle-destockage-matin', '0 8 * * *', $cron$
  select net.http_post(
    url := 'https://qmvxmxzsmpigvseuidcd.supabase.co/functions/v1/controle-destockage',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtdnhteHpzbXBpZ3ZzZXVpZGNkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3MTY1ODYsImV4cCI6MjA5NzI5MjU4Nn0._kDu_tyJbr9Hcckg_dC0OYsSqh23aPND96wMX_KLdAc', 'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtdnhteHpzbXBpZ3ZzZXVpZGNkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3MTY1ODYsImV4cCI6MjA5NzI5MjU4Nn0._kDu_tyJbr9Hcckg_dC0OYsSqh23aPND96wMX_KLdAc',
      'x-cron-token', (select jeton from public.perso_cron where id = 1)),
    body := '{"auto": true}'::jsonb,
    timeout_milliseconds := 150000)
$cron$);
select cron.schedule('controle-destockage-rattrapage', '0 11 * * *', $cron$
  select net.http_post(
    url := 'https://qmvxmxzsmpigvseuidcd.supabase.co/functions/v1/controle-destockage',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtdnhteHpzbXBpZ3ZzZXVpZGNkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3MTY1ODYsImV4cCI6MjA5NzI5MjU4Nn0._kDu_tyJbr9Hcckg_dC0OYsSqh23aPND96wMX_KLdAc', 'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtdnhteHpzbXBpZ3ZzZXVpZGNkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3MTY1ODYsImV4cCI6MjA5NzI5MjU4Nn0._kDu_tyJbr9Hcckg_dC0OYsSqh23aPND96wMX_KLdAc',
      'x-cron-token', (select jeton from public.perso_cron where id = 1)),
    body := '{"auto": true}'::jsonb,
    timeout_milliseconds := 150000)
$cron$);

-- Touches marquées « ignorées » dans Yokitup qui se vendent chaque jour (eau, thé) : notées comme déjà signalées, pour
-- qu'elles n'apparaissent qu'en gris dans l'email (« Déjà signalés ») et jamais en urgence. Identifiants L'Addition = remote_id.
insert into public.controle_destockage_envois (empreinte, genre, titre) values
  ('vendu:UDA4A-606012', 'vendu', 'Be water pétillante (ignorée dans Yokitup)'),
  ('vendu:UDA4A-606016', 'vendu', 'Be water plate (ignorée dans Yokitup)'),
  ('vendu:UDA4A-419925', 'vendu', 'Thé & infusions (ignorée dans Yokitup)')
on conflict (empreinte) do nothing;

-- Be water (pétillante et plate) : retirée des emails, même en gris (genre « masque », lu par la fonction). Pour la remettre :
-- update ... set genre = 'vendu'.
update public.controle_destockage_envois set genre = 'masque'
 where empreinte in ('vendu:UDA4A-606012', 'vendu:UDA4A-606016');
