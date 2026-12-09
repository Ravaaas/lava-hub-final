// Mises à jour de l'application affichées dans le Journal (la plus récente en premier).
// Chaque ajout visible par l'équipe reçoit une entrée ici.
export const MISES_A_JOUR: readonly { date: string; titre: string; desc: string }[] = [
  {
    date: "2026-12-09",
    titre: "Allergènes : les fiches liées comptent à tous les niveaux",
    desc: "Les allergènes d'une fiche recette tiennent maintenant compte des fiches techniques utilisées à l'intérieur de ses éléments, à tous les niveaux : si une sauce contient une base au soja, le soja apparaît sur le plat. Deux plats ont été complétés : la truite des Pyrénées (soja, sulfites) et les boules de feu (lactose). Si l'app affiche « À réimprimer » sur la fiche allergènes, réimprime-la.",
  },
  {
    date: "2026-12-09",
    titre: "Allergènes sur un élément écrit à la main",
    desc: "Dans une fiche recette, un élément écrit à la main (sans fiche technique) peut maintenant porter ses allergènes : dans « Modifier », touche « Allergènes : aucun » sous l'élément et coche ce qu'il contient. Ils s'ajoutent à ceux du plat. Quand l'app repère un allergène peut-être oublié (« lieu jaune » sans Poisson), le bouton « Cocher » le met sur le bon élément.",
  },
  {
    date: "2026-12-09",
    titre: "Lupin ajouté aux allergènes",
    desc: "La liste compte maintenant les 14 allergènes réglementaires : le lupin a été ajouté partout (fiches techniques, fiches recette, groupes, fiche allergènes à imprimer).",
  },
  {
    date: "2026-12-09",
    titre: "Première connexion : un code à demander à un admin",
    desc: "Pour créer son mot de passe la première fois, il faut maintenant saisir un code de 8 caractères. L'admin le lit dans Config > Équipe, à côté du nom (« Pas encore connecté · code XXXX-XXXX »), et le donne à la personne. Après « Réinitialiser », un nouveau code remplace l'ancien. Sans ce code, personne ne peut prendre le profil d'un collègue.",
  },
  {
    date: "2026-12-09",
    titre: "Mot de passe redemandé après 30 minutes, même app fermée",
    desc: "Si personne n'a touché l'app depuis plus de 30 minutes, le mot de passe est redemandé, y compris quand l'app a été fermée puis rouverte. Avant, la rouvrir retrouvait la session du dernier connecté.",
  },
  {
    date: "2026-12-09",
    titre: "Menus : l'enregistrement ne touche plus que le menu modifié",
    desc: "Enregistrer ou supprimer un menu ne remplace plus toute la liste : un changement fait au même moment par un collègue sur un autre menu est gardé.",
  },
  {
    date: "2026-12-09",
    titre: "Journal : la cuisine y est notée",
    desc: "Les actions et les pannes de l'app des comptes Cuisine sont maintenant notées au Journal (elles étaient refusées sans message).",
  },
  {
    date: "2026-12-09",
    titre: "Sauvegarde complète, envoyée par email chaque lundi",
    desc: "La sauvegarde de la nuit contient maintenant aussi les prix du Ratio, les liens Yokitup et la dernière fiche allergènes imprimée. Chaque lundi matin, une copie (avec les photos) part par email à l'admin : il en existe ainsi une en dehors de la base.",
  },
  {
    date: "2026-12-08",
    titre: "Un message au lieu d'une page blanche",
    desc: "Si l'app rencontre un problème inattendu, elle n'affiche plus une page blanche : un message « Un problème est survenu » propose de recharger la page, et les autres onglets restent utilisables. Rien de ce qui est enregistré n'est perdu. La panne est notée dans le Journal (ligne rouge « Erreur », avec l'onglet, la personne et l'appareil) pour pouvoir être corrigée.",
  },
  {
    date: "2026-12-08",
    titre: "Pertes : recherche dans toutes les fiches techniques",
    desc: "Dans Pertes & Perso > Pertes, le champ « Produit ou recette » cherche maintenant dans toutes les fiches techniques, en plus des plats et des produits du repas perso. Tape quelques lettres, sans te soucier des accents : les propositions s'affichent sous le champ, avec leur type. Touche celle qui convient, ou garde ce que tu as écrit si le produit n'existe nulle part. Pour une fiche technique, l'unité se règle seule d'après sa quantité nette.",
  },
  {
    date: "2026-12-08",
    titre: "Fiche de fonction : un plat adapté n'a plus son propre tableau",
    desc: "Sur la fiche de fonction d'un événement extérieur, un plat adapté écrit à la main (par exemple « Tartare de veau sans anchois » dans le même temps que le tartare) ne fait plus de tableau à part : ses portions s'ajoutent à celles du plat de base, et les totaux de chaque élément sont corrigés, sauf pour l'élément qui contient ce qu'il exclut (la mayonnaise aux anchois ne compte pas cette portion). Il suffit de l'écrire avec le nom du plat suivi de « sans … » : pas besoin de le relier avec ⇄, ni d'écrire le nom entier de l'élément (« sans siphon café » retire le SIPHON CÉLERI CAFÉ). Même résultat dans l'email du lundi.",
  },
  {
    date: "2026-12-06",
    titre: "Recettes event",
    desc: "Fiches recette a un nouvel onglet « Event » : les recettes étiquetées RECETTE EVENT dans Yokitup (Taste of Paris, Lyon…), lues chaque nuit, avec leurs ingrédients, leurs quantités et leurs allergènes calculés par Yokitup (traces comprises). Chaque recette s'ouvre en fiche et s'imprime. Dans un groupe, elles se choisissent avec les fiches recette (« Recettes event ») : leurs allergènes sont vérifiés comme ceux des autres plats, et la fiche de fonction d'un événement extérieur reprend leurs ingrédients.",
  },
  {
    date: "2026-12-06",
    titre: "Ratio plus clair",
    desc: "L'onglet Ratio (admin) commence par une carte par menu qui donne la réponse tout de suite : « Bon ratio », « Ratio juste » ou « Ratio trop bas », la marge ou le dépassement par couvert, une jauge, et le coefficient obtenu face au minimum à tenir. Le détail plat par plat, la carte et les points à regarder dans Yokitup sont repliés et s'ouvrent d'un geste. L'impression reste la feuille complète.",
  },
  {
    date: "2026-12-06",
    titre: "Pertes en quelques touches",
    desc: "Dans Pertes, les produits les plus souvent perdus (puis les produits fréquents du repas perso) sont proposés en boutons. L'unité se remplit seule : celle de la dernière perte de ce produit, sinon celle du repas perso, sinon « portion » pour un plat. Les raisons sont des boutons et la précision n'est demandée que pour « Autre ». Un bouton « Déclarer une perte » est aussi dans Repas perso.",
  },
  {
    date: "2026-12-06",
    titre: "Pastilles « À réimprimer » et « journées à valider »",
    desc: "Quand la fiche allergènes de la carte a changé depuis sa dernière impression, une pastille rouge s'affiche sur l'onglet Menus, pour toute l'équipe. Pour les admins, l'onglet Pertes & Perso affiche le nombre de journées des deux dernières semaines saisies mais pas encore validées.",
  },
  {
    date: "2026-12-06",
    titre: "Formulaire de groupe en rubriques",
    desc: "Le formulaire d'un groupe est rangé en cinq rubriques : le groupe, le référent, les allergies et régimes, le menu, puis boissons et règlement (avec les notes). Sur téléphone, seule la première est ouverte ; les autres tiennent sur une ligne avec leur résumé et s'ouvrent d'un geste. Sur ordinateur, tout reste ouvert.",
  },
  {
    date: "2026-12-06",
    titre: "Liste « À compléter »",
    desc: "En tête des Fiches techniques (admin), la liste des fiches utilisées par un plat actuel (carte, partages, lunch, enfant) sans ingrédients, sans allergène coché ou sans process. En tête des Groupes (admin et salle), les groupes à venir sans heure, sans menu, sans lieu, sans montant reçu ou sans référent. Un clic ouvre la fiche ou le groupe.",
  },
  {
    date: "2026-12-06",
    titre: "Repas perso plus rapide sur téléphone",
    desc: "Les produits utilisés au moins deux jours sur les quatre dernières semaines sont proposés en tête, dans « Fréquents ». Sur téléphone, les catégories sont repliées : on y voit les cases déjà remplies et le nombre de produits, et le commentaire est tout de suite accessible. La recherche ouvre tout.",
  },
  {
    date: "2026-12-06",
    titre: "Geste « retour » et onglet gardé",
    desc: "Le geste « retour » du téléphone (ou le bouton Précédent du navigateur) ferme la fiche ou la fenêtre ouverte au lieu de quitter l'application. Après un rechargement, l'application rouvre l'onglet où l'on était.",
  },
  {
    date: "2026-12-06",
    titre: "Barre du bas allégée pour les admins",
    desc: "Sur téléphone et tablette, Journal, Ratio et Config sont rangés dans « Plus », au bout de la barre du bas : les autres onglets ont plus de place. La pastille rouge du Ratio s'affiche sur « Plus ».",
  },
  {
    date: "2026-12-06",
    titre: "Journal ouvert sur les modifications",
    desc: "Le Journal s'ouvre sur les modifications de l'équipe. Les nouveautés de l'application sont à part, dans « Mises à jour app ».",
  },
  {
    date: "2026-12-03",
    titre: "Allergènes peut-être oubliés, recherche sans accents, impression confirmée",
    desc: "Pour les admins, une fiche technique ou une fiche recette signale en ambre un allergène évoqué par un ingrédient ou un élément écrit à la main mais pas coché ; dans le formulaire d'une fiche technique, « Cocher » l'ajoute. C'est une aide d'après les noms, à vérifier (les sulfites ne sont pas cherchés). Les recherches ne tiennent plus compte des accents (« gelee » trouve « GELÉE », « oeuf » trouve « ŒUF »). Après l'impression de la fiche allergènes, l'application demande si la feuille est bien sortie avant de retirer « À réimprimer ».",
  },
  {
    date: "2026-12-03",
    titre: "Allergènes comparés à Yokitup",
    desc: "Config > Yokitup signale chaque fiche technique dont les allergènes diffèrent de la recette Yokitup du même nom, sous-recettes comprises (exemple : le Philadelphia de la BROCAMOLE). Le Hub ne corrige rien tout seul : la fiche se corrige dans Fiches techniques, puis la fiche allergènes se réimprime."
  },
  {
    date: "2026-12-03",
    titre: "Fiche de fonction : marge de 10 % et lignes à remplir",
    desc: "Les totaux à emporter sont majorés de 10 % et arrondis au-dessus (le grammage d'une portion ne change pas). Un plat sans éléments (écrit à la main ou sans liste dans sa fiche recette) a des lignes vides à remplir à la main sur la feuille ; d'autres lignes sont laissées sous le matériel à prévoir.",
  },
  {
    date: "2026-12-03",
    titre: "Événement extérieur : la fiche de fonction",
    desc: "Dans un groupe, le type « Événement extérieur » remplace la salle par le lieu et crée une fiche de fonction pour la cuisine : plat par plat, les éléments de la fiche recette à emporter, le grammage d'une portion, le total pour le nombre de portions et une case à cocher, puis le matériel à prévoir (une ligne par objet). Elle s'imprime et part avec l'email du lundi."
  },
  {
    date: "2026-12-02",
    titre: "Fiche groupe : repère « A » pour les longues listes d'allergies",
    desc: "Quand une personne a plus de deux restrictions, la fiche écrit « 1 pers. A » à la suite de ses plats, et la liste complète une seule fois dans « Restrictions », à la ligne « A ». Valable à l'écran, à l'impression et dans l'email du lundi."
  },
  {
    date: "2026-12-02",
    titre: "Fiche groupe : des plats adaptés différents pour une même ligne",
    desc: "Quand plusieurs personnes ont la même restriction mais ne prennent pas le même plat (7 sans viande : 2 risottos et 5 truites), choisir le premier plat, taper son nombre, puis choisir le plat des personnes restantes juste en dessous. La fiche et l'email du lundi indiquent le nombre pour chaque plat.",
  },
  {
    date: "2026-11-29",
    titre: "Menu enfant dans les fiches groupe",
    desc: "Dans un groupe, « Dont enfants » ajoute le menu enfant sous les niveaux des adultes. Les nombres des adultes sont comptés sans les enfants ; avec deux desserts au choix, il suffit de taper le nombre de l'un. Chaque ligne d'allergie peut être marquée « Enfant » : le plat à adapter est alors proposé dans le menu enfant. La fiche, l'impression et l'email du lundi montrent le menu enfant à part. Nouveau statut de fiche recette « Enfant » : le plat n'est pas proposé aux adultes et figure dans la section « Enfants » de la fiche allergènes.",
  },
  {
    date: "2026-11-29",
    titre: "Ratio : suppléments et plats hors formule des menus",
    desc: "Dans l'onglet Ratio, le bouton « Modifier » d'un menu permet maintenant de saisir, pour chaque plat, le supplément payé par le client (par exemple +5 € sur le veau au midi) et le prix d'un plat vendu hors formule (le fromage à 14 €). Un supplément agrandit le budget du plat de ce qu'il rapporte au coefficient 4,5, perte comprise (5 € ajoutent 0,96 €), et le menu entier compte chaque plat supplément déduit. Pour un plat qui dépasse le budget de son temps, l'onglet affiche le supplément conseillé, arrondi au demi-euro supérieur. Un plat hors formule n'entre pas dans le budget du menu : il est vérifié comme un plat de la carte (prix ÷ coût, coefficient 4,5). Un plat écrit en texte libre dans un menu, comme le fromage, peut être relié à sa recette Yokitup dans la même fenêtre."
  },
  {
    date: "2026-11-26",
    titre: "Fiche groupe : les nombres de plats se remplissent tout seuls",
    desc: "Quand un temps n'a qu'un plat, son nombre se calcule : personnes du groupe moins celles qu'il ne convient pas (11 personnes dont 1 sans viande : 10 tartares). Un nombre tapé à la main n'est jamais changé ; effacé, il redevient automatique. Le plat adapté se choisit directement sous le plat concerné : une ligne « 1 sans viande », « Choisir le plat », avec les suggestions compatibles en tête. Il est aussitôt compté et relié aux bonnes personnes, et le total du temps passe au vert. En haut des niveaux, un repère dit combien de plats adaptés restent à choisir."
  },
  {
    date: "2026-11-26",
    titre: "Onglet Ratio : coûts matière des menus et de la carte, lus dans Yokitup (admin)",
    desc: "Un nouvel onglet Ratio, réservé à l'admin (la cuisine et la salle ne voient ni les prix ni les coûts), applique la fiche « Budgets matière par menu » : coefficient 4,5, TVA 10 %, perte de 5 % incluse. Chaque nuit, et avec « Relire Yokitup », le Hub recalcule le coût de chaque recette Yokitup à partir des prix de ses produits, sous-recettes comprises, sans rien saisir à la main. Pour les menus soir 5 temps, soir 3 temps et midi, le tableau des temps reprend la fiche (budget, après perte, part) et, sous chaque temps, les plats du menu avec le coût de leur version MENU (LUNCH le midi), une pastille verte, ambre (proche du plafond) ou rouge (au-dessus) et l'écart en euros ; un même plat du 3 et du 5 temps est vérifié avec chaque budget. Pour la carte : coût de la version CARTE, prix TTC conseillé (coût × 4,5 × 1,10, arrondi au demi-euro supérieur), prix réel à saisir dans l'onglet et coefficient obtenu ; un nouveau plat de la carte dans Yokitup y apparaît d'office. Seuls un menu entier (son coût réel, le plat le plus cher de chaque temps, au-dessus du total de ses budgets après perte) ou un plat de la carte sont inscrits hors budget ; la pastille d'un plat de menu face à son temps reste un repère. En tête, le résumé des alertes (hors budget, proches du plafond, plats sans prix, plats impossibles à vérifier avec l'action à faire) mène directement à chaque ligne. Une pastille rouge sur l'onglet Ratio indique, depuis n'importe quel écran du Hub, le nombre de menus et de plats de la carte hors budget. Les prix des menus, les budgets et les règles se modifient dans l'onglet, et la feuille s'imprime sur une page A4."
  },
  {
    date: "2026-11-25",
    titre: "Repas perso : les produits écrits dans les commentaires deviennent des cases",
    desc: "Quand un commentaire du repas du personnel contient des produits avec une quantité (par exemple « Poireau 260g Poitrine fumée 2.6kg »), l'encadré « Produits trouvés dans les commentaires » les propose avec la quantité convertie dans l'unité de la liste (260 g → 0,26 kg, 50 cl → 0,5 L) et une catégorie. « Ajouter » reporte la quantité du jour, comptée dans le récap ; pour un produit absent de la liste, un admin choisit sa catégorie et le produit devient une case pour les jours suivants. « Ignorer » écarte la proposition. Rien n'est enregistré sans ce clic. L'admin voit d'office, en ouvrant Repas perso, les produits écrits dans les commentaires des 14 derniers jours (le jour affiché d'abord, puis les autres avec leur date), et les retrouve aussi dans « Produits »."
  },
  {
    date: "2026-11-25",
    titre: "Fiche groupe : allergies avant le menu, fiche plus nette à l'impression",
    desc: "Dans le formulaire d'un groupe, les allergies et régimes se renseignent maintenant avant le menu ; l'encadré « Plats à adapter » et les alternatives restent sous le menu. Sur la fiche, un plat adapté n'a plus de cadre : « 1 sans viande » s'écrit en gras sur la ligne du plat de remplacement, et seul le cadre des plats pas encore adaptés reste. À l'impression, la date et le titre que le navigateur ajoutait en haut de la page ont disparu."
  },
  {
    date: "2026-11-25",
    titre: "Fiche groupe : choisir le plat de remplacement dans toute la carte",
    desc: "Le choix « Adapté avec » d'un plat en conflit liste maintenant, après les plats du niveau, tous les plats de la carte actuelle (Carte, Partages, Lunch), avec une recherche. Choisir un plat qui n'est pas encore dans le niveau l'ajoute pour les personnes concernées, retire ce nombre du plat en conflit et les lie, comme une proposition."
  },
  {
    date: "2026-11-25",
    titre: "Fiche groupe : « 1 sans viande » en face du plat de remplacement",
    desc: "Sur la fiche d'un groupe, un plat de remplacement indique maintenant pour qui il est servi, par exemple « 1 sans viande » ou « 2 gluten · végétarien », au lieu de « à la place de » suivi du nom du plat remplacé. Même écriture sur la fiche imprimée et dans les PDF envoyés le lundi."
  },
  {
    date: "2026-11-25",
    titre: "Fiche allergènes de la carte et alerte « À réimprimer »",
    desc: "Une fiche allergènes unique réunit tous les plats actuellement à la carte (fiches recette Partages, Carte du soir et Lunch ; ni Best of ni archives), dans l'ordre du repas : Partages, Entrées, Plats, Desserts, d'après le temps où chaque plat est servi dans les menus (menu 5 temps : Temps 1 et 2 en entrée, 3 et 4 en plat, 5 en dessert ; un plat servi en entrée dans un autre menu est rangé en entrée), puis une section Lunch pour les plats servis seulement au Lunch : onglet Menus, bouton « Fiche allergènes ». La fiche est un tableau seul, sans titre ni légende, qui croise chaque plat et les 13 allergènes, calculés depuis les fiches techniques, et s'imprime toujours sur une page A4 en paysage. Chaque plat y porte son nom court, l'élément principal (BŒUF, BROCAMOLE, SAINT-JACQUES…) : nouveau champ « Nom court » de la fiche recette ; laissé vide, c'est le début du nom, jusqu'à la première virgule. Quand la fiche est imprimée (ou notée « imprimée »), le Hub retient son contenu. Si ensuite un plat entre ou sort de la carte, est renommé, ou si un allergène change sur une fiche technique d'un plat, la pastille « À réimprimer » apparaît avec le détail des changements, et un email part vers restaurant@lava-paris.com 30 minutes après le dernier changement, une seule fois par changement, avec la nouvelle fiche en PDF. L'alerte disparaît quand la fiche est réimprimée."
  },
  {
    date: "2026-11-25",
    titre: "Fiche groupe : les plats de remplacement viennent de la carte actuelle",
    desc: "Les plats proposés à la place d'un plat en conflit (allergie ou régime) sont désormais uniquement des fiches recette de la carte actuelle : statuts Carte, Partages et Lunch. Les plats libres, les fiches Best of et les fiches archivées ne sont plus proposés, et les menus ne sont plus consultés. Les autres plats du niveau passent en premier s'ils sont à la carte."
  },
  {
    date: "2026-11-24",
    titre: "Fiche groupe : l'app propose un plat de remplacement",
    desc: "Sous chaque plat en conflit de l'encadré « Plats à adapter » du formulaire, jusqu'à quatre plats compatibles avec toutes les restrictions des personnes concernées sont proposés : d'abord les autres plats du niveau, puis les plats du même temps dans vos menus (les autres entrées pour une entrée), puis toutes les fiches recette. Un clic sur une proposition l'ajoute au niveau pour le nombre de personnes concernées, retire ce nombre du plat en conflit (un tartare de veau à 8 passe à 7) et lie les deux plats : la ligne passe en gris « remplacé par… »."
  },
  {
    date: "2026-11-24",
    titre: "Fiche groupe : régimes et mots généraux détectés dans les plats",
    desc: "L'encadré « Plats à adapter » repère maintenant les plats qui contredisent un régime : Végétarien (viandes, volailles, poissons, fruits de mer), Végétalien (en plus lait, fromage, œuf, miel, beurre, crème), Sans viande (nouveau), Sans porc, Sans alcool et Halal (porc et alcool). Un mot général écrit à la main (fromage, viande, fruits de mer, alcool, fruits rouges…) trouve tous ses aliments : « Fromage » repère le comté, le brie, la feta… L'encadré indique ce qui a été trouvé, par exemple « Végétarien (saint-jacques) ». C'est une aide : seuls le nom du plat, ses éléments et les ingrédients de ses fiches techniques sont lus."
  },
  {
    date: "2026-11-23",
    titre: "Fiches des groupes de la semaine par email, chaque lundi",
    desc: "Chaque lundi matin, un email envoie les fiches des groupes validés de la semaine (lundi au dimanche), une fiche A4 en PDF par groupe, identique à la fiche imprimée depuis l'onglet Groupes. Les brouillons ne sont pas envoyés, et rien n'est envoyé s'il n'y a aucun groupe cette semaine."
  },
  {
    date: "2026-11-23",
    titre: "Fiche groupe : relier une personne à son plat",
    desc: "Dans le formulaire du groupe, le bouton « Pour qui » d'un plat permet de cocher les lignes de personnes (allergies et régimes) servies avec ce plat. La fiche écrit « Pour Végétalien · 1 pers. » en face du plat, par exemple en face du risotto. Un plat relié à une personne reste affiché même sans nombre."
  },
  {
    date: "2026-11-23",
    titre: "Fiche groupe : brouillon, et seulement les plats commandés",
    desc: "Un groupe peut s'enregistrer en brouillon (« Enregistrer en brouillon », seuls le nom et la date sont exigés) : sa carte est orange avec l'étiquette « Brouillon », la fiche porte le bandeau « Brouillon — fiche non validée », imprimé aussi, et le bouton « Valider la fiche » la confirme. Un brouillon ne bloque pas la salle. Sur la fiche, dès qu'un nombre est saisi dans un niveau, seuls les plats qui ont un nombre sont affichés (les plats de remplacement restent) ; le formulaire montre toujours tous les plats."
  },
  {
    date: "2026-11-23",
    titre: "Fiche groupe : plat de remplacement pour les allergies",
    desc: "Dans les niveaux du menu d'un groupe, le bouton ⇄ d'un plat indique qu'il est servi « à la place de » un autre plat du même niveau, par exemple un bœuf sans tempura à la place du BŒUF AXURIA pour les personnes sans gluten. Dans l'encadré « Plats à adapter », le plat remplacé passe en gris avec « remplacé par… » ; il reste rouge si le remplaçant est prévu pour moins de personnes que celles concernées. La fiche note « à la place de… » sous le plat de remplacement, et la carte du groupe ne signale plus que les plats non adaptés."
  },
  {
    date: "2026-11-23",
    titre: "Fiches recette : portions Carte et Menu",
    desc: "Un plat servi en plus petite portion dans les menus garde ses deux grammages sur la même fiche : dans Modifier, choisir « Carte et Menu » puis remplir la colonne Menu (vide = comme à la carte). La fiche affiche un choix Carte / Menu, à l'écran comme à l'impression. Dans Config > Yokitup, la version Menu de Yokitup se compare à la portion Menu et ses grammages repris vont dans la portion Menu, sans toucher à la Carte."
  },
  {
    date: "2026-11-23",
    titre: "Fiche groupe : allergies et intolérances hors liste",
    desc: "Sur chaque ligne de personne, une allergie absente de la liste (kiwi, ail, pomme de terre…) s'écrit dans « Autre allergie ou intolérance » puis Ajouter. Elle est cherchée dans le nom du plat, ses éléments et les ingrédients de ses fiches techniques : l'encadré « Plats à adapter » indique où elle a été trouvée, par exemple « Kiwi (KIWI GOLD) ». Un plat écrit librement, sans fiche, n'est vérifié que sur son nom."
  },
  {
    date: "2026-11-22",
    titre: "Fiche groupe : allergies par personne et plats à adapter",
    desc: "Les allergies et régimes d'un groupe se saisissent par personne : une ligne pour 1 personne allergique à l'œuf et à la moutarde, une autre pour 1 personne allergique à l'œuf seulement. La fiche liste chaque ligne, et un encadré « Plats à adapter » indique quel plat pose problème, pour quelle allergie et combien de personnes. La carte du groupe nomme le plat en conflit."
  },
  {
    date: "2026-11-22",
    titre: "Grammages depuis Yokitup",
    desc: "L'admin relit les recettes Yokitup (chaque nuit, ou avec un bouton dans Config > Yokitup), relie chaque plat à sa fiche recette, voit les écarts de grammage et choisit de les reprendre. Rien n'est jamais écrit dans Yokitup."
  },
  {
    date: "2026-11-22",
    titre: "Fiche groupe : montant, référent et contacts",
    desc: "Le montant de l'empreinte bancaire, de l'acompte ou du règlement se note sur la fiche groupe. On y inscrit aussi le référent du groupe : son nom figure sur la fiche imprimée, son email et son téléphone ne sont visibles que par l'admin et la salle. Le bouton « Contacts » de l'onglet Groupes réunit les référents de tous les groupes, un par personne, et les télécharge en fichier CSV pour Excel ou un outil d'emailing."
  },
  {
    date: "2026-11-22",
    titre: "Fiche groupe : règlement et boissons",
    desc: "La fiche groupe indique où en est le paiement (rien reçu, empreinte bancaire, acompte versé ou réglé en totalité) et les boissons précommandées, écrites librement. Les deux apparaissent sur la fiche imprimée."
  },
  {
    date: "2026-11-22",
    titre: "Fiche groupe : niveaux et nombre de plats",
    desc: "Le menu d'un groupe se range en niveaux (Entrée, Plat, Dessert… autant que nécessaire). Pour chaque plat, on indique combien les clients en ont choisi à l'avance, par exemple 10 betteraves, 2 veloutés et 4 tartares : la fiche imprimée montre ces nombres et signale un niveau qui ne fait pas le compte de personnes. Choisir un menu recopie ses plats, que l'on peut ensuite adapter pour le groupe. La salle et le menu apparaissent en tête de la fiche."
  },
  {
    date: "2026-11-22",
    titre: "Nouvel onglet Pertes & Perso",
    desc: "Le formulaire des repas du personnel et des pertes arrive dans l'application, pour la cuisine. Chacun saisit les quantités utilisées et déclare les pertes à son nom, sans retaper son prénom. L'admin valide les journées, gère la liste des produits et imprime le récap de la semaine, qui part aussi par email quand les 7 jours sont validés."
  },
  {
    date: "2026-10-02",
    titre: "Menus déroulants plus simples",
    desc: "Les choix courts (statut d'une fiche recette, salle d'un groupe, équipe et droits d'un membre) se font d'un seul toucher sur des boutons côte à côte. Les listes plus longues (catégorie, unité, fiche liée, menu, poste…) s'ouvrent en liste claire avec une coche sur le choix en cours, une recherche quand elles sont longues, et sur téléphone une feuille qui monte du bas de l'écran."
  },
  {
    date: "2026-09-30",
    titre: "Design inspiré d'iOS",
    desc: "Onglets et en-têtes en verre discret, boutons en capsules, listes groupées façon iPhone et fenêtres plus douces. Sur téléphone, la barre d'onglets flotte en bas de l'écran et les lignes d'ingrédients du formulaire sont mieux disposées. Mêmes couleurs, même organisation."
  },
  {
    date: "2026-09-30",
    titre: "Nouvelle version de l'application",
    desc: "L'application a été entièrement reconstruite sur des bases modernes et plus solides, avec le même fonctionnement et la même apparence. Chaque parcours de l'équipe est vérifié automatiquement avant toute mise en ligne."
  },
  {
    date: "2026-09-30",
    titre: "Onglet Partages",
    desc: "Les fiches recette ont un nouvel onglet Partages, à côté de Carte du soir et Lunch. La Carte du soir du menu se compose désormais de Partages, Plat et Dessert."
  },
  {
    date: "2026-09-30",
    titre: "Photos des fiches recette mieux cadrées",
    desc: "Toutes les photos sont enregistrées au même format (16/10). À l'ajout, on glisse la photo pour choisir le cadrage. Les anciennes photos s'affichent en entier, sans être coupées."
  },
  {
    date: "2026-09-30",
    titre: "Nouveau design",
    desc: "Interface entièrement refaite façon application : grands titres, cartes arrondies sans traits, en-tête réduit à une pastille de profil (mot de passe, thème et déconnexion s'y trouvent), navigation en barre du bas sur tablette et téléphone, et mode sombre (menu du profil, ou selon le réglage de l'appareil). Les allergènes ressortent sur chaque ligne, les textes sont plus grands et les boutons plus faciles à toucher."
  },
  {
    date: "2026-09-30",
    titre: "Un compte par personne",
    desc: "On choisit Cuisine ou Salle, puis son profil (nom, poste), puis on entre son mot de passe. À sa première connexion, la personne crée elle-même son mot de passe. L'admin gère l'équipe dans Config (rôle, accès actif ou coupé). Le bouton « Mot de passe » permet de le changer, la session se ferme après 30 minutes d'inactivité, et le journal indique qui a fait chaque modification."
  },
  {
    date: "2026-09-30",
    titre: "Menus et Fiches Groupe",
    desc: "Nouvel onglet Menus (Lunch, Carte du soir, 3 temps, 5 temps) : chaque plat est décrit par ses éléments et ses allergènes. Nouvel onglet Groupes : le responsable de salle saisit un groupe (date, personnes, menu, allergies, régimes) et la cuisine voit une fiche imprimable avec une alerte si un plat contient une allergie déclarée. Nouveau profil Salle."
  },
  {
    date: "2026-09-29",
    titre: "Sauvegarde complète en JSON",
    desc: "Dans Config, un bouton télécharge toutes les fiches techniques, fiches recette (photos comprises) et la configuration. L'export PDF garde son propre bouton."
  },
  {
    date: "2026-09-29",
    titre: "Sécurité renforcée",
    desc: "Seul l'admin connecté peut désormais créer, modifier ou supprimer des fiches. Le journal est stocké ligne par ligne. Les erreurs de suppression ou d'enregistrement sont maintenant affichées au lieu d'un faux succès."
  },
  {
    date: "2026-09-29",
    titre: "Chargement plus rapide, photos allégées",
    desc: "Les photos sont réduites à l'ajout (et un bouton dans Config allège les anciennes). Les fiches se chargent plus vite et les PDF ne sont préparés qu'à la demande."
  },
  {
    date: "2026-09-29",
    titre: "Confort d'utilisation",
    desc: "Échap ferme les fenêtres, la navigation au clavier fonctionne sur les cartes et les allergènes, les données se rafraîchissent au retour sur l'onglet, la session admin est conservée, et supprimer une fiche prévient si elle est utilisée dans une fiche recette."
  },
  {
    date: "2026-07-28",
    titre: "Allergènes élargis à 13",
    desc: "La liste fixe d'allergènes passe de 7 à 13 pour couvrir tous ceux réellement utilisés dans les fiches (ajout de Poisson, Soja, Céleri, Moutarde, Sésame, Sulfites)."
  },
  {
    date: "2026-07-28",
    titre: "Fiche Technique : nom toujours en majuscules",
    desc: "Le nom d'une fiche technique est automatiquement mis en majuscules à la saisie et à l'enregistrement, pour une cohérence d'affichage partout dans l'app."
  },
  {
    date: "2026-07-28",
    titre: "Journal : précision des modifications",
    desc: "Chaque modification de fiche affiche désormais le détail des changements (diff), une couleur selon le type d'action (création, modification, suppression), et les modifications rapprochées sont regroupées."
  },
  {
    date: "2026-07-28",
    titre: "Journal : mise en page épurée",
    desc: "Les événements sont présentés en lignes plates, regroupées par jour, avec un filtre par type."
  },
  {
    date: "2026-07-28",
    titre: "Nouvel onglet Journal",
    desc: "Un onglet Journal (réservé aux admins) liste les mises à jour de l'application et les modifications de fiches, dans l'ordre chronologique."
  },
  {
    date: "2026-07-24",
    titre: "Navigation au clavier dans les fiches techniques",
    desc: "Dans le détail d'une fiche technique, les flèches gauche/droite du clavier permettent de passer directement à la fiche précédente ou suivante."
  },
  {
    date: "2026-07-24",
    titre: "PDF Fiche Recette : mise en page nettoyée",
    desc: "Les cartes de recette (bandeau, pastilles d'allergènes, étapes de process) sont réalignées et les espaces vides inutiles ont été supprimés."
  },
  {
    date: "2026-07-24",
    titre: "Allergènes normalisés",
    desc: "Seuls 7 allergènes sont désormais disponibles (Gluten, Crustacé, Œuf, Arachide, Fruit à coque, Lactose, Mollusque), sélectionnables en un clic. Ils s'affichent en sous-titre et par recette liée, uniquement sur la Fiche Recette."
  },
  {
    date: "2026-07-23",
    titre: "\"Éléments\" à la place de \"Recettes (N)\"",
    desc: "Le titre de la liste des composants d'une Fiche Recette est simplifié, sans le compteur entre parenthèses."
  },
  {
    date: "2026-07-23",
    titre: "Ordre de dressage et éléments libres",
    desc: "Chaque recette liée dans une Fiche Recette est numérotée selon l'ordre de dressage, et on peut ajouter un élément libre (sans fiche technique liée, ex: une garniture simple)."
  },
  {
    date: "2026-07-23",
    titre: "PDF Fiche Recette en grille 2 colonnes",
    desc: "Le PDF tient toujours en 2 pages maximum, avec une mise en page en 2 colonnes propre et sans chevauchement."
  }
];
