# Contrôle du déstockage caisse → Yokitup — conception

7 décembre 2026. Approche retenue par le propriétaire : **A (Yokitup seul, fonction Supabase)**.

## Pourquoi

Chaque vente de la caisse L'Addition doit sortir le bon produit, dans la bonne quantité, du stock Yokitup. Quand une touche n'est reliée à rien, ou reliée au mauvais produit ou à la mauvaise quantité, le stock et le coût matière deviennent faux sans que personne ne le voie. Exemples relevés le 7 déc. 2026 :

- semaine du 30 nov. au 6 déc. : **1 467 € TTC encaissés sans aucun déstockage** (2,8 % de 53 174 €), de 93 € à 374 € par jour ;
- touches sans lien : « Salé 2 - Boeuf Mariage », « Fromage - Mariage », vins « … 2027 » du Nouvel An ;
- touche reliée au mauvais produit : « Salé 1 - Betterave Mariage » → recette *BETTERAVE… (LUNCH)* ;
- mauvaise quantité : « Liqueur Abricot - Roulot » vendue 17,50 € HT a sorti 1 L (coût 55 €) le 5 déc. ;
- produits sortis à coût 0 € (espresso *1895 KAFA FOREST 500G - ESPRESSO*, vin Santamaria).

Le but : que le propriétaire et l'équipe soient prévenus **le matin** et corrigent les associations dans Yokitup avant que l'écart ne s'accumule.

## Ce que le propriétaire a décidé

- **Email le matin** pour deux cas seulement : **touche vendue sans déstockage** et **coût > prix**.
- Le reste (moins urgent) dans une **liste hebdomadaire**.
- Destinataires : les trois adresses données par le propriétaire le 7 déc. 2026, à mettre dans le secret `CONTROLE_DESTINATAIRE` (séparées par des virgules), **pas dans le code ni dans le dépôt**.
- Approche A : lecture de Yokitup uniquement, dans une Edge Function, comme `allergenes-menus`.

## Objectifs, non-objectifs, anti-objectifs

Objectifs
- Un passage chaque matin sur la journée de la veille ; un email seulement s'il y a une urgence.
- Un email hebdomadaire (lundi) avec la liste du reste, même s'il n'y a pas eu d'urgence.
- Chiffrer chaque problème en euros pour qu'on sache par quoi commencer.

Non-objectifs (pour cette version)
- Nommer avec certitude la touche vendue la veille (il faudrait L'Addition : approche B, plus tard).
- Corriger quoi que ce soit dans Yokitup : **lecture seule**, comme la fonction `yokitup`.
- Écran dans le Hub. Les résultats restent dans l'email (et en base pour la mémoire de la fonction).
- Alerte pendant le service : Yokitup ne reçoit les ventes qu'en un bloc par jour.

Anti-objectifs (raté même si ça « marche »)
- **Un email illisible.** Avec le seuil de 5 € choisi par le propriétaire, un email part presque chaque matin. Il doit donc se lire en dix secondes : le montant de la veille et sa comparaison à la normale en tête, puis seulement ce qui est nouveau. Ce qui a déjà été signalé les jours précédents n'y revient pas en détail.
- Fausses alertes sur les plats de menu dont la caisse répartit le prix (St Jacques lunch à 3,46 € pour 4,36 € de coût, chaque jour).
- Fausses alertes sur les produits offerts à 0 € (pain, mignardises, anniversaire).

## Ce que Yokitup donne (vérifié le 7 déc. 2026)

- Une seule intégration de caisse : L'Addition, emplacement LAVA (`/pos_integrations`).
- **Une vente par jour** (`/pos_orders`, filtre de date) avec le total réel encaissé (TTC et HT) et le coût, et ses lignes (`pos_order_items`) : un produit Yokitup par ligne, quantité vendue, quantité de base sortie, montant TTC/HT, coût. **Seules les touches reliées ont une ligne** : total encaissé − somme des lignes = ventes sans déstockage (ou touches ignorées).
- Le catalogue de la caisse (`/pos_products`) : chaque touche avec son nom, son type (item, combo, modifier) et son association (`mapping_type`, produit relié). `mapping_type` vide = non reliée ; `ignored` = ignorée volontairement. Les combos (menus) n'ont normalement pas de lien : ce sont leurs plats qui sont reliés. Le catalogue semble trié des touches les plus récentes aux plus anciennes et compte de nombreuses pages.
- Invisible par l'API : associations propres à un mode de vente, associations qui dépendent du menu parent, plat du jour.
- Même API, même clé (`YOKITUP_API_KEY`), mêmes règles que la fonction `yokitup` (GET uniquement, en-tête `Yokitup-Version`, filtres à une seule valeur ; voir `docs/FONCTIONS.md`).

## Approches considérées

| | Principe | Pour | Contre |
|---|---|---|---|
| **A (retenue)** | Yokitup seul, Edge Function + pg_cron + Gmail | Tout existe déjà (clé, envoi, jeton cron) ; API officielle ; utile dès la 1re semaine | Ne sait pas laquelle des touches sans lien a été vendue hier, seulement le montant |
| B | A + ventes par touche lues dans L'Addition | Nomme la touche, le nombre de ventes, le montant | Pas d'API officielle L'Addition ; mot de passe à confier à Supabase ; casse si le site change ; adresse à trouver |
| C | Script Python sur le Mac, à côté du reporting de 7 h 30 | Réutilise la connexion L'Addition qui marche | Mac allumé obligatoire ; hors du Hub |

A choisie : elle couvre les deux urgences tout de suite, et B pourra s'ajouter dessus sans rien refaire.

## Règles

### Urgences (email le matin)

1. **Nouvelle touche sans déstockage, signalée dès son apparition** (décision du propriétaire, 7 déc. 2026), qu'elle ait été vendue ou non. Yokitup reçoit les touches dès leur création dans L'Addition (les vins « … 2027 » y sont avant toute vente) : on la relie avant la première vente. Email : « nouvelle touche à relier dans Yokitup ». Une touche de type item (pas les modificateurs) sans lien (`mapping_type` vide, pas `ignored`) apparaît dans le catalogue, ou une touche reliée perd son lien depuis le passage précédent. La fonction garde en mémoire les touches déjà vues : **le premier passage sert de point de départ** et n'envoie pas d'urgence pour les touches sans lien qui existent déjà. Celles-là vont dans la liste hebdomadaire.
2. **Montant sans déstockage anormal.** L'écart TTC de la veille (total encaissé − lignes reliées) dépasse **5 €** (seuil fixé par le propriétaire le 7 déc. 2026, réglable par constante ; plus de comparaison à la médiane). Appliqué à la semaine du 30 nov., il aurait donné une alerte **chaque jour** (écarts de 93 € à 374 €). L'écart contient aussi les touches marquées « ignorées » dans Yokitup : la sonde (première étape) doit dire lesquelles se vendent, pour que l'email les distingue des vraies touches sans lien. La médiane des 28 jours reste calculée et affichée dans l'email et la liste du lundi, pour situer le montant. L'email donne le montant et la liste des touches sans lien les plus récentes, pour qu'on cherche la coupable.
3. **Coût > prix sur un produit vendu seul.** Une ligne de la veille dont le coût dépasse le montant HT, prix > 0, et dont le produit n'est pas un plat de menu ou de lunch (voir plus bas). Exemple : la liqueur Roulot.

Un même problème ne part **qu'une fois en urgence**. Il revient dans la liste hebdomadaire tant qu'il n'est pas réglé.

### Liste hebdomadaire (lundi matin, semaine lundi → dimanche écoulée)

- Montant sans déstockage par jour et total de la semaine (TTC, et part du chiffre d'affaires).
- Toutes les touches item ou modifier sans lien encore présentes (les plus récentes d'abord ; les anciennes en nombre seulement au-delà de 30).
- Produits sortis à **coût 0 €** avec un prix > 0.
- Plats de menu ou de lunch dont le coût dépasse la part de prix, à titre d'information.
- Jours sans vente reçue par Yokitup. Ce n'est pas une urgence : un jour de fermeture est aussi un jour sans vente.
- Urgences de la semaine encore présentes.

### Modificateurs *(choix du concepteur)*

Beaucoup de modificateurs ne sortent légitimement rien du stock (cuisson, « sans sauce »). Ils ne déclenchent **jamais d'urgence**. La liste hebdomadaire donne seulement leur nombre s'ils n'ont pas de lien, sans les détailler.

### Exclusions

- Lignes à prix 0 € (offerts) : jamais en « coût > prix ».
- « Plat de menu ou de lunch » : le nom du produit Yokitup contient `(MENU)`, `(LUNCH)` ou `(1PAX)`. Ces plats vont seulement dans la liste hebdomadaire *(choix du concepteur : la caisse répartit le prix du menu, la comparaison ligne par ligne n'a pas de sens)*.
- Combos (menus) sans lien : normaux, jamais signalés.

## Fonctionnement

- Edge Function **`controle-destockage`** (`index.ts` + `regles.ts`, à déployer ensemble, à la main, « Verify JWT » activé), même modèle que `allergenes-menus` : appel `{ auto: true }` par pg_cron avec l'en-tête `x-cron-token` (jeton de `perso_cron`), `{ apercu: true }` (jeton ou admin) renvoie l'email sans l'envoyer ni rien retenir, `{ essai: true }` l'envoie tout de suite sans rien retenir, `{ hebdo: true }` force la liste hebdomadaire. Réponse toujours HTTP 200 `{ ok, ... }`.
- **`regles.ts` pur et testé** : calcul des écarts, des urgences, de la médiane, des exclusions, du texte de l'email. Testé par `app/src/domain/controleDestockage.test.ts`, qui l'importe, comme `allergenesMenus.test.ts` importe `allergenes-menus/regles.ts`.
- pg_cron (`supabase/sql/controle-destockage.sql`, rejouable) :
  - `controle-destockage-matin` chaque jour à **8 h UTC** (9 h Paris en hiver), puis à **11 h UTC** pour rattraper si la vente de la veille n'était pas encore arrivée dans Yokitup. Le second passage ne fait rien si le premier a déjà traité la veille.
  - le lundi, le passage du matin envoie aussi la liste hebdomadaire, une fois par semaine.
- Mémoire en base (tables lisibles par la fonction seule, RLS activée sans règle, comme `allergenes_alertes`) :
  - `controle_destockage_jours` : une ligne par jour traité (date, total encaissé TTC/HT, lignes reliées TTC/HT, écart, urgences trouvées, email envoyé ou non) ; sert aussi à la médiane des 28 jours ;
  - `controle_destockage_touches` : touches du catalogue déjà vues (identifiant Yokitup, nom, type, association, vue le) ; sert à repérer les nouvelles et celles qui perdent leur lien ;
  - `controle_destockage_envois` : urgences déjà envoyées (empreinte), et semaines déjà récapitulées.
- Email : Gmail (`GMAIL_USER`, `GMAIL_APP_PASSWORD`), Resend en secours, comme les autres fonctions. **Sujet court et sans accents** (sinon l'email casse : voir `docs/FONCTIONS.md`), par exemple `LAVA - Destockage : 2 urgences (05/12)` et `LAVA - Destockage semaine 49`. Corps en HTML simple : une section par urgence, chiffrée en euros, avec le lien Yokitup du produit (`https://stock.yokitup.com/products/{id}`) quand il existe. Pas de PDF.
- Secrets : `YOKITUP_API_KEY` (existe), `CONTROLE_DESTINATAIRE` (nouveau, collé par le propriétaire), secrets d'envoi existants.
- Échec d'envoi : rien n'est retenu, nouvel essai au passage suivant. Erreur Yokitup : pas d'email d'urgence, ligne du jour notée « non lue », signalée dans la liste hebdomadaire.

## Contraintes du projet

- Jamais d'écriture chez Yokitup. Jamais de clé `service_role` hors de la fonction.
- Déploiement des fonctions et SQL à coller : faits par le propriétaire (`docs/FONCTIONS.md`, `docs/BASE.md` à compléter).
- Rien de visible dans l'app : pas d'entrée « Mises à jour » ni de scénario de parcours.
- Commit et push seulement sur demande du propriétaire.

## Laissé au concepteur du plan

- **Première étape du plan : une sonde.** Les données ci-dessus ont été vues par le connecteur Yokitup de Claude, pas par l'API REST que lira la fonction. On déploie d'abord la fonction avec le seul mode `apercu`, qui renvoie les réponses brutes de `/pos_orders`, des lignes de vente et de `/pos_products` : chemins, filtres de date, champs, taille des pages. `regles.ts` s'écrit ensuite sur ces réponses réelles.
- Au premier passage, reprendre les 28 jours précédents pour que la médiane existe dès le départ.
- « Veille » = jour calendaire de Paris.

- Pagination du catalogue (tout lire chaque matin ou s'arrêter aux touches déjà vues) selon le nombre réel de pages.
- Forme exacte des tables et index, noms des constantes de seuil.
- Mise en page de l'email.
- Vérifier à quelle heure la vente de la veille arrive dans Yokitup et ajuster les deux horaires si besoin.
