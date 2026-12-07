# Contrôle du déstockage caisse → Yokitup — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** chaque matin, comparer les ventes de la veille reçues par Yokitup à ce qui est sorti du stock, envoyer un email s'il y a une urgence, et une liste chaque lundi.

**Architecture:** une Edge Function `controle-destockage` (même modèle que `allergenes-menus`) lit Yokitup en GET. Les règles vivent dans `regles.ts`, un module pur testé par Vitest depuis `app/src/domain/`. Trois tables (RLS sans règle) gardent la mémoire de la fonction, et pg_cron l'appelle à 8 h et 11 h UTC.

**Tech Stack:** Deno (Edge Functions Supabase), supabase-js 2, denomailer (Gmail), Postgres + pg_cron + pg_net, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-controle-destockage-design.md`

## Global Constraints

- Yokitup : **requêtes GET uniquement**, en-tête `Yokitup-Version: 2026-06-01`, filtres à **une seule valeur**, pages suivies par `links.next` (reprendre `lire()` de `supabase/functions/yokitup/index.ts`).
- Sujets d'email **courts et sans accents** : `LAVA - Destockage : N urgence(s) (JJ/MM)`, `LAVA - Destockage semaine NN`.
- Destinataires : secret `CONTROLE_DESTINATAIRE` (adresses séparées par des virgules). **Aucune adresse dans le code ni dans le dépôt.**
- Seuil d'écart : **5 €** TTC (constante `SEUIL_ECART_TTC = 5`). La médiane des 28 jours est affichée, mais ne décide rien.
- Plats de menu : nom contenant `(MENU)`, `(LUNCH)` ou `(1PAX)`. Ils ne déclenchent jamais d'urgence « coût > prix ».
- Lignes à prix 0 € : jamais « coût > prix ». Combos : jamais signalés. Modificateurs : jamais d'urgence, seulement comptés le lundi.
- Une urgence ne part **qu'une fois** (empreinte retenue). Si l'envoi échoue, rien n'est retenu.
- « Veille » = jour calendaire Europe/Paris. Semaine = lundi → dimanche.
- Réponse de la fonction : toujours HTTP 200 `{ ok, ... }`. Appels : `{auto:true}` + `x-cron-token`, `{apercu:true}`, `{essai:true}`, `{hebdo:true}` (jeton ou admin).
- Aucune donnée de vente réelle dans le dépôt : les réponses brutes de la sonde restent dans le dossier temporaire. Les tests utilisent des données fictives.
- Travail sur la branche `prochaine-version`. Commit autorisé sur cette branche ; **jamais de push sur `main`** sans le mot « publie » du propriétaire.
- Déploiement de la fonction et du SQL : **fait par le propriétaire** (ou via le connecteur Supabase s'il l'accepte), tous les fichiers de la fonction ensemble.

## Review Focus

1. **Premier passage** (tables vides) : aucune urgence « nouvelle touche » ne part pour les touches déjà existantes ; elles vont dans la liste du lundi. Test : `nouvellesTouches([], catalogue)` → `[]` quand `premierPassage = true`.
2. **Vente de la veille pas encore arrivée** à 8 h : pas d'email, rien de retenu, nouvel essai à 11 h. Après le passage de 11 h, si rien n'est arrivé : jour noté « aucune vente reçue », pas d'urgence. Test dans `decisionDuJour`.
3. **Touche qui perd son lien** (reliée hier, sans lien aujourd'hui) : urgence, comme une nouvelle touche. Test dans `nouvellesTouches`.
4. **Même urgence deux jours de suite** (écart > 5 € tous les jours) : l'urgence « écart » a une empreinte par date, donc un email par jour. Une touche sans lien ou un « coût > prix » d'un même produit ne repart pas. Test dans `aEnvoyer`.
5. **Arrondis et montants en centimes** : l'API REST peut donner des centimes, alors que le connecteur donne des euros. La normalisation de la tâche 2 convertit selon la sonde, et le test vérifie un écart de 4,99 € (pas d'alerte) contre 5,01 € (alerte).

---

### Task 1 : Sonde Yokitup (réponses réelles avant les règles)

**Files:**
- Create: `supabase/functions/controle-destockage/index.ts` (version sonde)

**Interfaces:**
- Produces: les noms réels des champs REST, notés en tête de `regles.ts` (tâche 2), pour `/pos_integrations`, `/pos_orders` (filtre de date), les lignes d'une vente (champ inclus ou route séparée), `/pos_products` (type, association, produit relié, statut « ignoré »), la taille des pages et les unités (euros ou centimes).

- [ ] **Step 1 : Écrire la sonde.** En-tête de commentaire comme `allergenes-menus/index.ts` (déploiement, secrets). Vérification d'accès identique (jeton `perso_cron` ou admin). `{apercu:true, date?:"AAAA-MM-JJ"}` renvoie `{ ok, brut: { integrations, ventes, lignes, touches_page1, touches_pages } }` : une page de chaque, et le nombre de pages du catalogue. Rien n'est écrit, aucun email n'est envoyé. Reprendre `lire()` du fichier `yokitup/index.ts` en ajoutant une option `maxPages`.
- [ ] **Step 2 : Faire déployer la sonde par le propriétaire** (Supabase > Edge Functions > Deploy > Via Editor, nom `controle-destockage`, Verify JWT activé). Demander l'accord avant tout déploiement par le connecteur.
- [ ] **Step 3 : Appeler la sonde** pour la date `2026-12-05`, avec le jeton de `perso_cron` lu par le connecteur Supabase, sans jamais l'afficher. Ranger la réponse dans le dossier temporaire de la session, pas dans le dépôt.
- [ ] **Step 4 : Vérifier les chiffres** contre ceux du connecteur pour le 5 déc. : 12 341,50 € TTC encaissés, 11 987,50 € TTC de lignes reliées, écart 354 €, ligne « Liqueur Abricot - Roulot » à 17,50 € HT pour 55 € de coût. Écart de lecture → corriger avant la tâche 2. Noter aussi si l'API permet de séparer les ventes des touches « ignorées » de l'écart (champ sur la vente, ou rien) : la tâche 4 en dépend.
- [ ] **Step 5 : Commit** `controle-destockage : sonde Yokitup (lecture seule)`.

### Task 2 : Lecture et calculs purs

**Files:**
- Create: `supabase/functions/controle-destockage/regles.ts`
- Test: `app/src/domain/controleDestockage.test.ts` (importe `../../../supabase/functions/controle-destockage/regles`, comme `allergenesMenus.test.ts`)

**Interfaces:**
- Produces (types exportés) :
  - `type LigneVente = { produitId: string; produit: string; quantite: number; quantiteBase: number; ht: number; ttc: number; cout: number }` (euros)
  - `type VenteJour = { date: string; encaisseTtc: number; encaisseHt: number; lignes: LigneVente[] }`
  - `type Touche = { id: string; nom: string; type: "item" | "combo" | "modifier"; association: string | null; produitId: string | null }` (`association` : `null` = sans lien, `"ignored"` = ignorée)
- Produces (fonctions) :
  - `lireVente(brut: unknown, date: string): VenteJour | null` : `null` si aucune vente ce jour-là
  - `lireTouches(brut: unknown[]): Touche[]`
  - `ecartDuJour(v: VenteJour): { relieTtc: number; ecartTtc: number }`, arrondi au centime
  - `mediane(valeurs: number[]): number | null`
  - `estPlatDeMenu(nomProduit: string): boolean`
  - `coutSuperieurPrix(v: VenteJour): { menu: LigneVente[]; seul: LigneVente[] }` : lignes à prix > 0 dont le coût dépasse le HT, réparties selon `estPlatDeMenu`
  - `coutNul(v: VenteJour): LigneVente[]` : prix > 0, coût = 0

- [ ] **Step 1 : Tests (en échec).**
  - `ecartDuJour` sur 12 341,50 € encaissés, avec des lignes dont la somme fait 11 987,50 € → `ecartTtc === 354`.
  - `lireVente` lit des montants en centimes si la sonde l'a montré : `1234150` → `12341.5`.
  - `mediane([93,120,138.96,140.09,247,354,374]) === 140.09` ; `mediane([]) === null`.
  - `estPlatDeMenu` vrai pour `ST JACK/CHOU FLEUR/ KUMQUAT (LUNCH)`, `PAIN CAMPAGNE (1PAX)`, `POISSON/BETTERAVE (MENU)` ; faux pour `Liqueur Abricot - Roulot` et `CECINA (CARTE)`.
  - `coutSuperieurPrix` : Roulot (HT 17,50, coût 55) dans `seul` ; St Jack lunch (HT 65,76, coût 82,75) dans `menu` ; pain (HT 0, coût 66,20) absent.
  - `coutNul` : un espresso à HT 40,47 et coût 0 est listé ; une ligne à HT 0 ne l'est pas.
  - `lireTouches` ignore une entrée sans identifiant ; `lireVente(brut vide)` renvoie `null`.
- [ ] **Step 2 : Lancer** `npm test -- controleDestockage` → les tests échouent (module absent).
- [ ] **Step 3 : Écrire `regles.ts`**. Lecture tolérante comme `app/src/db/lecture.ts` : une valeur inattendue donne une valeur vide, jamais d'erreur. Les noms de champs viennent de la sonde (tâche 1) et sont notés en commentaire en tête.
- [ ] **Step 4 : Lancer** `npm test -- controleDestockage` → PASS.
- [ ] **Step 5 : Commit** `controle-destockage : lecture des ventes et calculs`.

### Task 3 : Urgences et liste du lundi

**Files:**
- Modify: `supabase/functions/controle-destockage/regles.ts`
- Test: `app/src/domain/controleDestockage.test.ts`

**Interfaces:**
- Consumes : les types et fonctions de la tâche 2.
- Produces :
  - `const SEUIL_ECART_TTC = 5`
  - `type ToucheVue = { id: string; association: string | null }`
  - `nouvellesTouches(vues: ToucheVue[], catalogue: Touche[], premierPassage: boolean): Touche[]` : type `item` seulement, sans lien (`association === null`), absente de `vues` ou dont l'`association` vue n'était pas `null`
  - `type Urgence = { genre: "touche" | "ecart" | "cout"; empreinte: string; titre: string; detail: string; montant: number | null; lienYokitup: string | null }`. Empreintes : `touche:<id>`, `ecart:<date>`, `cout:<produitId>`. Lien : `https://stock.yokitup.com/products/{produitId}`
  - `urgencesDuMatin(v: VenteJour, nouvelles: Touche[], medianeEcart: number | null): Urgence[]`, triées par montant décroissant
  - `aEnvoyer(urgences: Urgence[], dejaEnvoyees: ReadonlySet<string>): Urgence[]`
  - `type Hebdo = { semaine: string; jours: { date: string; encaisseTtc: number | null; ecartTtc: number | null }[]; ecartTotal: number; partCa: number | null; touchesSansLien: Touche[]; touchesAnciennes: number; modificateursSansLien: number; coutNul: LigneVente[]; menuCoutSuperieur: LigneVente[]; urgencesOuvertes: Urgence[] }`
  - `listeHebdo(semaine: string, ventes: (VenteJour | null)[], catalogue: Touche[], urgencesOuvertes: Urgence[]): Hebdo`. Touches sans lien, les plus récentes d'abord ; au-delà de 30, `touchesAnciennes` compte le reste.
  - `decisionDuJour(vente: VenteJour | null, heureUtc: number): "traiter" | "attendre" | "aucune-vente"` : `attendre` avant 11 h UTC sans vente, `aucune-vente` à partir de 11 h.
  - `numeroSemaine(date: string): number` (ISO)

- [ ] **Step 1 : Tests (en échec).**
  - Écart 4,99 € → pas d'urgence `ecart` ; écart 5,01 € → une urgence `ecart`, `empreinte === "ecart:2026-12-05"`, et le détail cite la médiane.
  - `nouvellesTouches([], catalogue, true)` → `[]`.
  - Touche vue `{id:"a", association:"add_product"}` et catalogue `{id:"a", association:null, type:"item"}` → renvoyée (lien perdu).
  - Touche `modifier` ou `combo` sans lien, nouvelle → non renvoyée ; touche `ignored` → non renvoyée.
  - `urgencesDuMatin` avec Roulot → une urgence `cout` avec `empreinte === "cout:15d1edae-…"` et le lien Yokitup ; St Jack lunch → aucune urgence.
  - `aEnvoyer` retire les empreintes déjà envoyées ; deux dates différentes donnent deux urgences `ecart`.
  - `decisionDuJour(null, 8) === "attendre"` ; `decisionDuJour(null, 11) === "aucune-vente"`.
  - `listeHebdo` sur 35 touches sans lien → 30 listées, `touchesAnciennes === 5` ; `partCa` = écart total ÷ encaissé total ; jour `null` → `encaisseTtc: null`.
  - `numeroSemaine("2026-12-07") === 50`.
- [ ] **Step 2 : Lancer** `npm test -- controleDestockage` → FAIL.
- [ ] **Step 3 : Implémenter** dans `regles.ts`.
- [ ] **Step 4 : Lancer** `npm test -- controleDestockage` → PASS.
- [ ] **Step 5 : Commit** `controle-destockage : urgences et liste du lundi`.

### Task 4 : Emails (texte et mise en page)

**Files:**
- Modify: `supabase/functions/controle-destockage/regles.ts`
- Test: `app/src/domain/controleDestockage.test.ts`

**Interfaces:**
- Produces :
  - `sujetMatin(n: number, date: string): string` → `LAVA - Destockage : 2 urgences (05/12)` (sans accents, singulier pour 1)
  - `sujetHebdo(semaine: number): string` → `LAVA - Destockage semaine 49`
  - `emailMatinHtml(date: string, v: VenteJour, medianeEcart: number | null, urgences: Urgence[], essai: boolean): string`
  - `emailHebdoHtml(h: Hebdo, essai: boolean): string`

- [ ] **Step 1 : Tests (en échec).**
  - Les sujets ne contiennent que de l'ASCII (`/^[\x20-\x7E]+$/`).
  - `emailMatinHtml` commence par la ligne « 354,00 € vendus sans déstockage le 5 décembre (normale : 140,09 €) », puis donne une section par urgence et le lien Yokitup quand il existe.
  - Un nom de produit contenant `<b>` est échappé (`&lt;b&gt;`).
  - Une urgence « touche » se lit « Nouvelle touche à relier dans Yokitup : … ».
  - Si la sonde montre que les ventes des touches « ignorées » ne sont pas séparables, l'email l'indique sous le montant : « inclut les touches marquées ignorées dans Yokitup ». Sinon, il donne les deux montants séparément.
- [ ] **Step 2 : Lancer** → FAIL.
- [ ] **Step 3 : Implémenter.** Reprendre les couleurs et la police de `emailHtml` dans `allergenes-menus/index.ts` (`RED`, `INK`, `MUTE`, `FONT`), ainsi que `esc`. Montants en `fr-FR` avec 2 décimales. L'email doit se lire en dix secondes : le montant de la veille en tête, puis seulement le nouveau. Pied de page : « LAVA Hub Cuisine · contrôle du déstockage, chaque matin ».
- [ ] **Step 4 : Lancer** → PASS, puis `npm run lint`.
- [ ] **Step 5 : Commit** `controle-destockage : emails du matin et du lundi`.

### Task 5 : Tables et horaires (SQL)

**Files:**
- Create: `supabase/sql/controle-destockage.sql` (rejouable, même forme que `allergenes-menus.sql`)

**Interfaces:**
- Produces :
  - `controle_destockage_jours(date date primary key, encaisse_ttc numeric, encaisse_ht numeric, relie_ttc numeric, ecart_ttc numeric, statut text not null, urgences int not null default 0, envoye boolean not null default false, traite_le timestamptz not null default now())`, où `statut` vaut `traite`, `aucune-vente` ou `non-lu`
  - `controle_destockage_touches(id text primary key, nom text not null, type text not null, association text, produit_id text, vue_le timestamptz not null default now())`
  - `controle_destockage_envois(empreinte text primary key, genre text not null, envoye_le timestamptz not null default now())`. Les semaines récapitulées y sont notées `hebdo:<AAAA>-<NN>`.
  - RLS activée **sans règle** sur les trois tables.
  - pg_cron `controle-destockage-matin` `0 8 * * *` et `controle-destockage-rattrapage` `0 11 * * *`, tous deux `{"auto": true}` avec `x-cron-token` lu dans `perso_cron` (copier le bloc `net.http_post` de `allergenes-menus.sql`, en faisant `cron.unschedule` d'abord pour que le fichier soit rejouable).

- [ ] **Step 1 : Écrire le fichier.** En-tête en commentaire : à coller dans Supabase > SQL Editor ; nécessite `pertes-perso.sql`.
- [ ] **Step 2 : Faire appliquer le SQL** par le propriétaire (ou par le connecteur, s'il l'accepte), puis vérifier avec le connecteur : `select jobname, schedule from cron.job where jobname like 'controle-destockage%'` → 2 lignes ; les 3 tables existent avec `rowsecurity = true`.
- [ ] **Step 3 : Commit** `controle-destockage : tables et horaires`.

### Task 6 : Fonction complète

**Files:**
- Modify: `supabase/functions/controle-destockage/index.ts` (remplace la sonde)

**Interfaces:**
- Consumes : tout `regles.ts` ; les tables de la tâche 5.

- [ ] **Step 1 : Écrire le déroulé de `{auto:true}`.**
  1. Calculer la veille (Paris). Si `controle_destockage_jours` a déjà `statut = traite` ou `aucune-vente` pour ce jour, s'arrêter.
  2. Lire la vente de la veille et le catalogue complet. En cas d'erreur Yokitup, noter `non-lu`, ne rien envoyer, et le signaler le lundi.
  3. Appliquer `decisionDuJour`.
  4. Au premier passage (table `jours` vide), relire les 28 jours précédents pour la médiane.
  5. Calculer `nouvellesTouches` (premier passage si la table `touches` est vide), puis `urgencesDuMatin`, puis `aEnvoyer`.
  6. S'il reste des urgences, envoyer à `CONTROLE_DESTINATAIRE`. Si l'envoi réussit, insérer les empreintes et marquer le jour `traite` avec `envoye`. S'il échoue, ne rien retenir.
  7. Remplacer le contenu de `controle_destockage_touches` par le catalogue lu.
  8. Urgences encore ouvertes pour le lundi : touches des empreintes `touche:` toujours sans lien dans le catalogue, et produits des empreintes `cout:` dont le coût dépasse encore le prix dans les ventes de la semaine.
  9. Le lundi, si `hebdo:<semaine écoulée>` n'est pas dans `envois`, construire `listeHebdo` sur la semaine écoulée, l'envoyer, puis noter l'empreinte.
- [ ] **Step 2 : `{apercu:true, date?}`** renvoie `{ sujet, html, urgences, hebdo? }` sans rien écrire ni envoyer. **`{essai:true}`** envoie l'email de la veille sans rien retenir (sujet préfixé `ESSAI - `). **`{hebdo:true}`** envoie la liste de la semaine écoulée sans rien retenir.
- [ ] **Step 3 : Contrôles locaux.** `npm run check` → tout vert. Le type de `index.ts` est vérifié par le déploiement : relire les imports en `.ts`.
- [ ] **Step 4 : Faire redéployer** `controle-destockage` (`index.ts` + `regles.ts` ensemble), puis faire coller le secret `CONTROLE_DESTINATAIRE` par le propriétaire.
- [ ] **Step 5 : Vérifier en vrai.**
  - `{apercu:true, date:"2026-12-05"}` → écart 354 € et une urgence « coût » pour la liqueur Roulot.
  - `{essai:true}` → l'email arrive aux trois adresses ; le propriétaire le confirme.
  - `{hebdo:true}` → la liste de la semaine 49 arrive.
- [ ] **Step 6 : Commit** `controle-destockage : contrôle du matin et liste du lundi`.

### Task 7 : Documentation

**Files:**
- Modify: `docs/FONCTIONS.md` (nouvelle section `controle-destockage`, même forme que `allergenes-menus`), `docs/BASE.md` (les 3 tables), `CLAUDE.md` (ajouter `controle-destockage` à la liste des Edge Functions)

- [ ] **Step 1 : Rédiger.** Principe, horaires, seuil de 5 €, exclusions, secrets (`CONTROLE_DESTINATAIRE`, sans les adresses), appels `apercu` / `essai` / `hebdo`, et limite connue : la touche vendue n'est pas nommée (approche B possible plus tard).
- [ ] **Step 2 : Lancer** `npm run check` → vert.
- [ ] **Step 3 : Commit** `controle-destockage : documentation`.
