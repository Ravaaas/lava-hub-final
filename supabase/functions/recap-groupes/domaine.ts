// Règles des groupes : lecture des tables, menus et niveaux, plats à adapter, fiche de fonction, puis la fiche du lundi à dessiner.
// Fichier PARTAGÉ, comme `aliments.ts` : l'app l'importe (app/src/domain/types.ts, menus.ts, evenement.ts, events.ts, groupes.ts,
// allergenes.ts, fichesRecette.ts, texte.ts et app/src/db/) et la fonction « recap-groupes » se déploie avec lui. Il n'y a donc qu'un
// exemplaire de chaque règle : changée ici, elle vaut pour l'écran dès la mise en ligne de l'app, et pour l'email du lundi une fois la
// fonction redéployée. Aucun import hors de ce dossier, rien de propre à Deno ni au navigateur.
// Seules la mise en page de l'email (`construireFiche`, à tenir comme l'écran Groupes) et la semaine ne servent qu'à la fonction.

import { familleDuMot, norm, REGLES_REGIMES, trouverPourRegime, trouverTerme, chercherMot, sansExclusions, motsExclus, motsAvantSans, contientExclu } from "./aliments.ts";

// ── Lecture prudente des colonnes (valeur inattendue = valeur vide) ; l'app les reprend dans app/src/db/lecture.ts ──
export const texte = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
export const tableau = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const objet = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
export const textes = (v: unknown): string[] => tableau(v).map(texte).filter(Boolean);

/** Les 14 allergènes réglementaires (liste fixe). */
export const ALLERGENES = ["Gluten", "Crustacé", "Œuf", "Poisson", "Arachide", "Soja", "Lactose", "Fruit à coque", "Céleri", "Moutarde", "Sésame", "Sulfites", "Mollusque", "Lupin"] as const;

/** « Gluten, Lactose » ou ["Gluten","Lactose"] : les deux formats existent en base. Toute autre valeur (null, nombre…) donne une liste vide. */
export function listeAllergenes(v: unknown): string[] {
  const brut = Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(",") : [];
  return brut.map((s) => s.trim()).filter(Boolean);
}

/** « Gluten (2) » → nom « Gluten » et nombre de personnes concernées (2). Sans nombre : pas d'effectif. */
export function separerEffectifs(liste: readonly string[]): { noms: string[]; effectifs: Record<string, number> } {
  const noms: string[] = [];
  const effectifs: Record<string, number> = {};
  for (const s of liste) {
    const m = /^(.+?)\s*\((\d+)\)$/.exec(s);
    const nom = m?.[1] ?? s;
    noms.push(nom);
    if (m?.[2]) effectifs[nom] = Number(m[2]);
  }
  return { noms, effectifs };
}

// ── Modèle (les types de l'app, app/src/domain/types.ts, viennent d'ici) ──
/**
 * Recette « event » de Yokitup choisie pour un groupe, recopiée dans le plat : nom des ingrédients avec leur quantité,
 * allergènes et traces, quantité produite (« 1 pièce », « 95 kg »). Rafraîchie depuis Yokitup à chaque chargement (`niveauxAvecEvents`).
 */
export interface PlatEvent { id: string; pour: string; allergenes: string[]; traces: string[]; elements: { nom: string; grammage: string }[] }
/** Plat : fiche recette du Hub, ou plat écrit (plat libre, ou recette event de Yokitup quand `event` est là). */
export type Plat = { frId: string } | { texte: string; event?: PlatEvent };
export interface Service { nom: string; plats: Plat[] }
export interface Menu { id: string; nom: string; services: Service[] }
/** Plat d'un groupe : le nombre commandé à l'avance (null = pas encore connu). */
export type PlatCompte = Plat & {
  qte: number | null;
  /** Plat du même niveau qu'il remplace pour les personnes allergiques (clé : id de la fiche recette ou texte du plat libre). */
  remplace?: string;
  /** Personnes (id des lignes d'allergies et régimes) servies avec ce plat : écrites en face du plat sur la fiche. */
  pour?: string[];
  /** Formulaire de l'app seulement, jamais enregistré : nombre tapé à la main, que le calcul automatique ne touche plus. */
  saisi?: boolean;
};
/**
 * Niveau du menu d'un groupe (Entrée, Plat, Dessert…), copié du menu choisi ou composé pour le groupe.
 * `enfant` : niveau du menu enfant, compté sur le nombre d'enfants et non sur les adultes.
 */
export interface Niveau { nom: string; plats: PlatCompte[]; enfant?: boolean }
/**
 * nb personnes qui ont toutes ces allergies et ces régimes (ex. 1 personne Œuf + Moutarde).
 * `id` : identifie la ligne pour la relier à un plat (absent sur les profils tirés des anciennes colonnes texte avant enregistrement) ;
 * `enfant` : ligne qui concerne des enfants (menu enfant).
 */
export interface Profil { id?: string; nb: number; allergenes: string[]; regimes: string[]; enfant?: boolean }
/**
 * Élément d'une fiche recette, dans l'ordre de dressage : une fiche technique liée ou un élément libre.
 * `allergenes` : cochés à la main sur un élément sans fiche technique (« LIEU JAUNE » : Poisson) ; la base les ajoute au plat.
 */
export type Element =
  | { type: "fiche"; id: string; grammage: string; grammageMenu?: string }
  | { type: "libre"; texte: string; grammage: string; grammageMenu?: string; allergenes?: string[] };
/** Ce que les règles lisent d'une fiche technique et d'une fiche recette : l'app leur passe ses fiches complètes (app/src/domain/types.ts). */
export interface Ingredient { nom: string; ficheId?: string }
export interface Fiche { id: string; nom: string; ingredients: Ingredient[] }
export interface FicheRecette { id: string; nom: string; allergenes: string[]; elements: Element[] }
/** Brouillon : fiche pas encore validée (à finir), d'une autre couleur dans la liste et marquée sur la fiche imprimée. */
export type StatutGroupe = "confirme" | "brouillon";
/** Où en est le paiement du groupe. */
export type Reglement = "aucun" | "empreinte" | "acompte" | "regle";
export interface Groupe {
  id: string;
  statut: StatutGroupe;
  nom: string;
  date: string;
  heure: string;
  pax: number;
  /** Enfants compris dans `pax` ; ils mangent le menu enfant. */
  enfants: number;
  /** Événement hors du restaurant : la fiche devient la fiche de fonction des cuisiniers (pas de salle). */
  exterieur: boolean;
  lieu: string;
  /** Matériel à prévoir pour un événement extérieur (texte libre, une ligne par objet). */
  materiel: string;
  salle: string;
  menu_id: string | null;
  menu_nom: string | null;
  /** Niveaux du menu du groupe, avec le nombre de chaque plat. Vide = pas encore composé (on reprend alors le menu choisi). */
  niveaux: Niveau[];
  /** Personnes avec allergies ou régimes : une ligne par personne (ou par personnes qui ont exactement les mêmes). */
  profils: Profil[];
  /** Résumé des profils (calculé) : allergies et régimes du groupe, et nombre de personnes concernées par chacun. */
  allergenes: string[];
  regimes: string[];
  effectifs: Record<string, number>;
  notes: string;
  /** Boissons précommandées (texte libre). */
  boissons: string;
  reglement: Reglement;
  /** Montant de l'empreinte, de l'acompte ou du règlement, en euros ; null = non précisé (toujours null si rien reçu). */
  montant: number | null;
  /** Nom de la personne référente du groupe (imprimé sur la fiche). */
  referent: string;
}

// ── Lecture des tables ──
// Plats : {frId} ou {text} ; recette event de Yokitup (groupes) : ce qui en a été recopié, relu sans erreur.
export const lirePlat = (v: unknown): Plat | null => {
  const o = objet(v);
  if (texte(o.frId)) return { frId: texte(o.frId) };
  if (!texte(o.text)) return null;
  const ev = objet(o.event);
  return texte(ev.id) ? { texte: texte(o.text), event: {
    id: texte(ev.id), pour: texte(ev.pour), allergenes: textes(ev.allergenes), traces: textes(ev.traces),
    elements: tableau(ev.elements).map((e) => ({ nom: texte(objet(e).nom), grammage: texte(objet(e).grammage) })).filter((e) => e.nom),
  } } : { texte: texte(o.text) };
};

// ── Recettes event de Yokitup (tables yokitup_events et yokitup_allergenes) ──
/** Recette event lue en base, avec ses allergènes ; null si illisible. */
export function lireEvent(l: Record<string, unknown>, allerg: ReadonlyMap<string, { allergenes: string[]; traces: string[] }>): (PlatEvent & { nom: string }) | null {
  const id = texte(l.id), nom = texte(l.nom);
  if (!id || !nom) return null;
  const a = allerg.get(id) ?? { allergenes: [], traces: [] };
  return {
    id, nom, pour: texte(l.pour), allergenes: a.allergenes, traces: a.traces,
    elements: tableau(l.ingredients).map((v) => { const o = objet(v); return { nom: texte(o.nom), grammage: grammageEvent({ quantite: texte(o.quantite), unite: texte(o.unite) }) }; }).filter((e) => e.nom),
  };
}
/** « 10 » g → « 10 g » ; « 0.5 » kg → « 0,5 kg » ; sans quantité : l'unité seule. */
export function grammageEvent(i: { quantite: string; unite: string }): string {
  const q = i.quantite.trim(), n = Number(q);
  return [q && Number.isFinite(n) ? String(Math.round(n * 1000) / 1000).replace(".", ",") : q, i.unite.trim()].filter(Boolean).join(" ");
}
/** Une recette produite à l'unité (« 1 pièce », « 1 portion ») : ses quantités sont celles d'une portion. */
export const estUnitaire = (pour: string): boolean => !pour.trim() || /^1(?:[.,]0+)?\s/.test(pour.trim());
/** Allergènes à vérifier pour un plat event : présents et traces (une trace suffit à écarter une personne allergique). */
export const allergenesEvent = (e: PlatEvent): string[] => [...new Set([...e.allergenes, ...e.traces])];
/** Niveaux dont les recettes event sont remises à jour d'après Yokitup ; recette disparue : le plat garde ce qui avait été recopié. */
export function niveauxAvecEvents(niveaux: readonly Niveau[], events: readonly PlatEvent[]): Niveau[] {
  if (!events.length || !niveaux.some((n) => n.plats.some((p) => "texte" in p && p.event))) return niveaux as Niveau[];
  const parId = new Map(events.map((e) => [e.id, e]));
  return niveaux.map((n) => ({ ...n, plats: n.plats.map((p) => {
    if (!("texte" in p) || !p.event) return p;
    const e = parId.get(p.event.id);
    return e ? { ...p, event: { id: e.id, pour: e.pour, allergenes: e.allergenes, traces: e.traces, elements: e.elements } } : p;
  }) }));
}
// Plat d'un niveau : {frId, qte, remplace?} ou {text, qte, remplace?} ; qte absente ou illisible = pas encore connue.
function lirePlatCompte(v: unknown): PlatCompte | null {
  const p = lirePlat(v);
  const { qte: q, remplace, pour } = objet(v);
  if (!p) return null;
  const lu: PlatCompte = { ...p, qte: typeof q === "number" && Number.isFinite(q) ? q : null };
  if (texte(remplace)) lu.remplace = texte(remplace);
  const ids = textes(pour);
  if (ids.length) lu.pour = ids;
  return lu;
}
const lireNiveau = (v: unknown): Niveau => ({ nom: texte(objet(v).nom), plats: tableau(objet(v).plats).map(lirePlatCompte).filter((p) => p !== null), ...(objet(v).enfant === true ? { enfant: true } : {}) });
/** Niveaux enregistrés ; à défaut, les anciens plats sur mesure en un seul niveau sans nom. */
function lireNiveaux(niveaux: unknown, platsSurMesure: unknown): Niveau[] {
  const n = tableau(niveaux).map(lireNiveau);
  if (n.length) return n;
  const plats = tableau(platsSurMesure).map(lirePlat).filter((p) => p !== null).map((p) => ({ ...p, qte: null }));
  return plats.length ? [{ nom: "", plats }] : [];
}
// Profil : {nb, allergenes, regimes} ; nombre illisible = 1 personne ; ligne sans allergie ni régime ignorée.
function lireProfil(v: unknown): Profil | null {
  const o = objet(v);
  const nb = typeof o.nb === "number" && Number.isInteger(o.nb) && o.nb > 0 ? o.nb : 1;
  const p: Profil = { nb, allergenes: textes(o.allergenes), regimes: textes(o.regimes) };
  if (texte(o.id)) p.id = texte(o.id);
  if (o.enfant === true) p.enfant = true;
  return p.allergenes.length || p.regimes.length ? p : null;
}
/** Anciens groupes (sans profils) : une ligne par allergie et par régime, avec son nombre de personnes (1 par défaut). */
export const profilsDepuisAnciens = (allergenes: readonly string[], regimes: readonly string[], effectifs: Readonly<Record<string, number>>): Profil[] => [
  ...allergenes.map((a) => ({ nb: effectifs[a] ?? 1, allergenes: [a], regimes: [] })),
  ...regimes.map((r) => ({ nb: effectifs[r] ?? 1, allergenes: [], regimes: [r] })),
];
/** Résumé : allergies et régimes du groupe (ordre d'apparition) et nombre total de personnes concernées par chacun. */
export function resumeProfils(profils: readonly Profil[]): { allergenes: string[]; regimes: string[]; effectifs: Record<string, number> } {
  const effectifs: Record<string, number> = {};
  const allergenes: string[] = [], regimes: string[] = [];
  for (const p of profils) {
    for (const a of p.allergenes) { if (!(a in effectifs)) allergenes.push(a); effectifs[a] = (effectifs[a] ?? 0) + p.nb; }
    for (const r of p.regimes) { if (!(r in effectifs)) regimes.push(r); effectifs[r] = (effectifs[r] ?? 0) + p.nb; }
  }
  return { allergenes, regimes, effectifs };
}

/** États du paiement, du moins au plus avancé. */
export const REGLEMENTS: readonly { valeur: Reglement; libelle: string }[] = [
  { valeur: "aucun", libelle: "Rien reçu" },
  { valeur: "empreinte", libelle: "Empreinte bancaire" },
  { valeur: "acompte", libelle: "Acompte versé" },
  { valeur: "regle", libelle: "Réglé en totalité" },
];
/** Valeur lue en base ; inconnue ou absente = rien reçu. */
export const lireReglement = (v: unknown): Reglement => REGLEMENTS.find((r) => r.valeur === v)?.valeur ?? "aucun";
export const libelleReglement = (r: Reglement): string => REGLEMENTS.find((x) => x.valeur === r)?.libelle ?? "";
/** Montant lu en base (nombre, ou texte pour une colonne numeric) ; illisible ou négatif = non précisé. */
export function lireMontant(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Ligne de la table `groupes` → groupe : la seule lecture, pour l'app comme pour l'email. */
export function lireGroupe(l: Record<string, unknown>): Groupe {
  // profils enregistrés ; à défaut (anciens groupes), une ligne par allergie et par régime des colonnes texte
  const lus = tableau(l.profils).map(lireProfil).filter((p) => p !== null);
  const al = separerEffectifs(listeAllergenes(l.allergenes));
  const re = separerEffectifs(listeAllergenes(l.regimes));
  // chaque ligne a un id (pour la relier à un plat) : les lignes enregistrées avant gardent le même, d'une lecture à l'autre, grâce à leur rang
  const profils = (lus.length ? lus : profilsDepuisAnciens(al.noms, re.noms, { ...al.effectifs, ...re.effectifs })).map((p, i) => (p.id ? p : { ...p, id: `p${i + 1}` }));
  return {
    id: texte(l.id), statut: l.statut === "brouillon" ? "brouillon" : "confirme", nom: texte(l.nom), date: texte(l.date), heure: texte(l.heure),
    pax: typeof l.pax === "number" ? l.pax : Number(l.pax) || 0, enfants: typeof l.enfants === "number" && l.enfants > 0 ? l.enfants : 0, salle: texte(l.salle),
    exterieur: l.exterieur === true, lieu: texte(l.lieu), materiel: texte(l.materiel),
    menu_id: texte(l.menu_id) || null, menu_nom: texte(l.menu_nom) || null,
    niveaux: lireNiveaux(l.niveaux, l.plats_sur_mesure), profils, ...resumeProfils(profils),
    notes: texte(l.notes), boissons: texte(l.boissons), reglement: lireReglement(l.reglement), montant: lireMontant(l.montant), referent: texte(l.referent),
  };
}
const lireIngredient = (v: unknown): Ingredient => {
  const o = objet(v);
  const i: Ingredient = { nom: texte(o.nom) };
  if (texte(o.ficheId)) i.ficheId = texte(o.ficheId);
  return i;
};
export const lireFiche = (l: Record<string, unknown>): Fiche => ({ id: texte(l.id), nom: texte(l.nom), ingredients: tableau(l.ingredients).map(lireIngredient) });
// Éléments en base : "id" (très ancien), {id, grammage} ou {text, grammage, allergenes}, avec grammage_menu si la portion Menu diffère.
export function lireElement(v: unknown): Element {
  if (typeof v === "string") return { type: "fiche", id: v, grammage: "" };
  const o = objet(v);
  const grammage = texte(o.grammage), menu = texte(o.grammage_menu);
  const allergenes = listeAllergenes(o.allergenes);
  const e: Element = texte(o.id) ? { type: "fiche", id: texte(o.id), grammage }
    : { type: "libre", texte: texte(o.text), grammage, ...(allergenes.length ? { allergenes } : {}) };
  return menu ? { ...e, grammageMenu: menu } : e;
}
export const lireFicheRecette = (l: Record<string, unknown>): FicheRecette => ({
  id: texte(l.id), nom: texte(l.nom), allergenes: listeAllergenes(l.allergenes), elements: tableau(l.sous_recettes).map(lireElement),
});
const lireService = (v: unknown): Service => ({ nom: texte(objet(v).nom), plats: tableau(objet(v).plats).map(lirePlat).filter((p) => p !== null) });
// Anciens menus : liste plate de plats {plats:[...]} → un seul temps sans nom.
export function lireMenu(v: unknown): Menu {
  const o = objet(v);
  const services = Array.isArray(o.services) ? o.services.map(lireService) : [{ nom: "", plats: tableau(o.plats).map(lirePlat).filter((p) => p !== null) }];
  return { id: texte(o.id), nom: texte(o.nom), services };
}

// ── Menus et niveaux ──
/** Menus à temps fixes : leurs temps sont imposés et ne se modifient pas. */
const MENUS_FIXES: Record<string, readonly string[]> = {
  "carte du soir": ["Partages", "Plat", "Dessert"],
  "3 temps": ["Temps 1", "Temps 2", "Temps 3"],
  "5 temps": ["Temps 1", "Temps 2", "Temps 3", "Temps 4", "Temps 5"],
};
export const tempsFixes = (nom: string): readonly string[] | undefined => MENUS_FIXES[nom.trim().toLowerCase()];

/**
 * Temps d'un menu tels qu'affichés. Pour un menu à temps fixes enregistré avant :
 * un ancien temps qui porte déjà le bon nom garde sa place (« Plat » reste « Plat ») ;
 * les temps imposés sans correspondance reprennent les anciens temps restants, dans l'ordre (« Entrée » → « Temps 1 »).
 */
export function servicesAffiches(m: Menu): Service[] {
  const noms = tempsFixes(m.nom);
  if (!noms) return m.services;
  const reste = [...m.services];
  const cle = (s: Service) => s.nom.trim().toLowerCase();
  const trouves = noms.map((n) => {
    const i = reste.findIndex((s) => cle(s) === n.toLowerCase());
    return i < 0 ? null : (reste.splice(i, 1)[0] ?? null);
  });
  const fixes = trouves.map((s, i) => ({ plats: (s ?? reste.shift())?.plats ?? [], nom: noms[i] ?? "" }));
  return [...fixes, ...reste];
}
/** Niveaux tirés d'un menu : ses temps et ses plats, sans quantités. */
export const niveauxDuMenu = (m: Menu): Niveau[] => servicesAffiches(m).map((s) => ({ nom: s.nom, plats: s.plats.map((p) => ({ ...p, qte: null })) }));
/** Niveaux d'un groupe : les siens, ou à défaut ceux du menu choisi (groupes enregistrés avant les niveaux). */
export function niveauxDuGroupe(g: Groupe, menus: readonly Menu[]): Niveau[] {
  if (g.niveaux.length) return g.niveaux;
  const m = menus.find((x) => x.id === g.menu_id);
  return m ? niveauxDuMenu(m) : [];
}
/** Nombre de convives d'un niveau : les enfants pour le menu enfant, les autres personnes pour le reste. */
export const effectif = (n: Pick<Niveau, "enfant">, pax: number, enfants: number): number => (n.enfant ? enfants : Math.max(0, pax - enfants));
/** Total commandé dans un niveau et écart avec le nombre de personnes (0 = juste ; positif = plats en trop). */
export function totalNiveau(n: Niveau, pax: number): { total: number; ecart: number } {
  const total = n.plats.reduce((t, p) => t + (p.qte ?? 0), 0);
  return { total, ecart: pax > 0 ? total - pax : 0 };   // brouillon sans nombre de personnes : pas d'écart
}
/** Clé d'un plat dans son niveau (lien « remplace ») : id de la fiche recette, ou texte du plat libre. */
export const clePlat = (p: Plat): string => ("frId" in p ? p.frId : p.texte);
/** Plats servis, tels que la fiche les montre : dès qu'un nombre est saisi dans le niveau, ceux qui ont un nombre, un remplacement ou des personnes. */
export const platsCommandes = (n: Niveau): PlatCompte[] =>
  n.plats.some((p) => p.qte !== null) ? n.plats.filter((p) => p.qte !== null || p.remplace !== undefined || (p.pour?.length ?? 0) > 0) : n.plats;
/** « Gluten · Moutarde » : les allergies puis les régimes d'une ligne de personnes. */
export const libelleProfil = (p: Profil): string => [...p.allergenes, ...p.regimes].join(" · ");
/** Repères « A », « B »… des lignes à plus de deux restrictions : « 1 pers. A » à la suite d'un plat, la liste complète dans les restrictions. */
export function reperes(profils: readonly Profil[]): ReadonlyMap<string, string> {
  const longues = profils.filter((p) => p.id !== undefined && p.allergenes.length + p.regimes.length > 2);
  return new Map(longues.map((p, i) => [p.id as string, String.fromCharCode(65 + i)]));
}
const SANS_REPERE: ReadonlyMap<string, string> = new Map();
const nommer = (x: Profil, restrictions: readonly string[], r: ReadonlyMap<string, string>): string => {
  const lettre = x.id === undefined ? undefined : r.get(x.id);
  return lettre ? `${libelleNb(x)} ${lettre}` : `${x.nb} ${restrictions.join(" · ").toLowerCase()}`;
};
/** « 1 f enceinte, 2 gluten · végétarien » : les personnes nommées à la suite d'un plat. */
export const libelleServis = (profils: readonly Profil[], r = SANS_REPERE): string => profils.map((x) => nommer(x, [...x.allergenes, ...x.regimes], r)).join(", ");
/** Lignes de personnes servies avec ce plat (écrites en face du plat sur la fiche). */
export const personnesDuPlat = (p: PlatCompte, profils: readonly Profil[]): Profil[] =>
  profils.filter((x) => x.id !== undefined && p.pour?.includes(x.id)).map((x) => (p.qte !== null && p.qte < x.nb ? { ...x, nb: p.qte } : x));   // ligne partagée entre plusieurs plats : la part de celui-ci

/** Éléments à afficher, avec la fiche technique liée ou le texte libre : ceux qui pointent vers une fiche supprimée ou un texte vide sont écartés. */
export function elementsResolus<E extends Element, F extends Fiche>(fr: { elements: readonly E[] }, fiches: readonly F[]): { element: E; fiche: F | null; nom: string }[] {
  const out: { element: E; fiche: F | null; nom: string }[] = [];
  for (const e of fr.elements) {
    if (e.type === "fiche") {
      const f = fiches.find((x) => x.id === e.id);
      if (f) out.push({ element: e, fiche: f, nom: f.nom });
    } else if (e.texte.trim()) out.push({ element: e, fiche: null, nom: e.texte });
  }
  return out;
}
/** La fiche a une portion Menu différente de la Carte (au moins un grammage Menu). */
export const aPortionMenu = (fr: Pick<FicheRecette, "elements">): boolean => fr.elements.some((e) => !!e.grammageMenu);
/** Grammage d'un élément pour une portion : Menu = grammage Menu s'il existe, sinon celui de la Carte. */
export const grammageDe = (e: Element, portion: Portion): string => (portion === "menu" && e.grammageMenu ? e.grammageMenu : e.grammage);

export interface PlatAffiche {
  nom: string;
  allergenes: string[];
  /** Descriptif : les éléments de la fiche recette (fiches liées et éléments libres). */
  elements: string[];
}
export function platAffiche(p: Plat, frs: readonly FicheRecette[], fiches: readonly Fiche[]): PlatAffiche {
  // recette event de Yokitup : ses allergènes (traces comprises) et ses ingrédients, recopiés dans le plat
  if ("texte" in p) return p.event ? { nom: p.texte, allergenes: allergenesEvent(p.event), elements: p.event.elements.map((e) => e.nom) } : { nom: p.texte, allergenes: [], elements: [] };
  const fr = frs.find((f) => f.id === p.frId);
  if (!fr) return { nom: "(fiche supprimée)", allergenes: [], elements: [] };
  return { nom: fr.nom, allergenes: fr.allergenes, elements: elementsResolus(fr, fiches).map((e) => e.nom) };
}

// ── Allergies et plats à adapter ──
/** Texte comparé sans accents ni majuscules (« Céleri » = « celeri », « œuf » = « oeuf »). */
const sansAccents = norm;
/** Allergie déclarée qui n'est pas un des allergènes réglementaires (Kiwi, Ail…), écrite à la main. */
export const estAllergieLibre = (a: string): boolean => !ALLERGENES.some((x) => sansAccents(x) === sansAccents(a));
/** Ce qu'on sait d'un plat pour y chercher une allergie libre : son nom, ses éléments, et les ingrédients de ses fiches techniques (fiches liées comprises). */
function textesDuPlat(p: Plat, frs: readonly FicheRecette[], fiches: readonly Fiche[]): string[] {
  if ("texte" in p) return p.event ? [p.texte, ...p.event.elements.map((e) => e.nom)] : [sansExclusions(p.texte)];
  const fr = frs.find((f) => f.id === p.frId);
  if (!fr) return [];
  const out = [fr.nom];
  const vues = new Set<string>();
  const parcourir = (f: Fiche) => {
    if (vues.has(f.id)) return;
    vues.add(f.id);
    out.push(f.nom);
    for (const i of f.ingredients) {
      const liee = i.ficheId ? fiches.find((x) => x.id === i.ficheId) : undefined;
      if (liee) parcourir(liee); else out.push(i.nom);
    }
  };
  for (const e of elementsResolus(fr, fiches)) { if (e.fiche) parcourir(e.fiche); else out.push(e.nom); }
  return out;
}
/**
 * Plat à adapter : allergies déclarées qu'il contient et nombre de personnes concernées (au moins une de leurs allergies).
 * `indices` : pour une allergie libre, où elle a été trouvée (ingrédient ou élément), quand ce n'est pas le nom du plat.
 * `remplacants` : plats du même niveau prévus à sa place ; `adapte` : ils couvrent les personnes concernées
 * (nombre non précisé = couvert ; sinon leur total doit atteindre le nombre de personnes concernées).
 */
export interface Alerte { plat: string; allergenes: string[]; personnes: number; indices?: Record<string, string>; remplacants?: string[]; adapte?: boolean; enfant?: boolean }

/** Allergies, mots libres et régimes que ce plat contredit, où ils ont été trouvés, et les lignes de personnes concernées. */
export function contredit(p: Plat, allergenes: readonly string[], profils: readonly Profil[], regimes: readonly string[], libres: readonly string[], frs: readonly FicheRecette[], fiches: readonly Fiche[]) {
  const indices: Record<string, string> = {};
  if (libres.length || regimes.length) {
    const textes = textesDuPlat(p, frs, fiches);
    for (const a of libres) {
      const famille = familleDuMot(a);
      if (famille) { const t = trouverTerme(famille.termes, textes, famille.sans); if (t) indices[a] = t.terme; }
      else { const t = chercherMot(a, textes); if (t !== undefined) indices[a] = "texte" in p ? p.texte : t; }
    }
    for (const r of regimes) { const t = trouverPourRegime(r, textes, allergenes); if (t) indices[r] = t.terme; }
  }
  const contenus = [...allergenes, ...Object.keys(indices)];
  const touches = profils.filter((x) => [...x.allergenes, ...x.regimes].some((a) => contenus.includes(a)));
  return { indices, contenus, touches };
}

/** Régimes suivis (avec une règle) et allergies libres (hors des 13 allergènes) de ces personnes. */
export const exigences = (profils: readonly Profil[]) => ({
  regimes: [...new Set(profils.flatMap((p) => p.regimes))].filter((r) => r in REGLES_REGIMES),
  libres: [...new Set(profils.flatMap((p) => p.allergenes).filter(estAllergieLibre))],
});

/** Nombre de personnes d'un groupe, enfants compris : sans lui, personne n'est considéré comme servi à part. */
export interface Taille { pax: number; enfants: number }
const convivesDuPublic = (enfant: boolean, t: Taille | undefined): number => (t ? effectif({ enfant }, t.pax, t.enfants) : 0);

/**
 * Plats qui contiennent une allergie déclarée ou un aliment exclu par un régime, chacun une fois, avec les personnes concernées.
 * Allergènes réglementaires : ceux du plat. Allergies libres (Kiwi, Fromage…) : cherchées dans le nom, les éléments et les ingrédients du plat,
 * un mot général (viande, fromage, fruits de mer…) trouvant tous ses aliments. Régimes : voir `REGLES_REGIMES` (aliments.ts).
 */
export function alertesMenu(niveaux: readonly Niveau[], profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], taille?: Taille): Alerte[] {
  // adultes et enfants séparés : un même dessert peut convenir aux uns et pas aux autres
  return [false, true].flatMap((enfant) => alertesPublic(niveaux.filter((n) => !!n.enfant === enfant), profilsDe(profils, enfant), frs, fiches, convivesDuPublic(enfant, taille))
    .map((a) => (enfant ? { ...a, enfant } : a)));
}

/** Lignes de personnes d'un public : les enfants ou les adultes. */
export const profilsDe = (profils: readonly Profil[], enfant: boolean | undefined): Profil[] => profils.filter((p) => !!p.enfant === !!enfant);
/** « 2 pers. », ou « 2 enfants » pour une ligne d'enfants. */
export const libelleNb = (p: Pick<Profil, "nb" | "enfant">): string => (p.enfant ? `${p.nb} ${p.nb > 1 ? "enfants" : "enfant"}` : `${p.nb} pers.`);

/**
 * Personnes qui peuvent manger ce plat du niveau : tout le public, sauf s'il leur est réservé par « Pour qui » : relié à des personnes
 * et pas plus de plats qu'elles (sans nombre : réservé dès qu'un autre choix du niveau en a un). Dans le doute, tout le monde reste vérifié.
 */
export function convivesDe(n: Niveau, p: PlatCompte, profils: readonly Profil[]): readonly Profil[] {
  const relies = profils.filter(x => x.id !== undefined && p.pour?.includes(x.id));
  const reserve = relies.length > 0 && (p.qte === null
    ? n.plats.some(q => q !== p && q.qte !== null && !estRemplacant(n, q))
    : p.qte <= relies.reduce((t, x) => t + x.nb, 0));
  return reserve ? relies : profils;
}

/**
 * Personnes qui ne mangent pas le plat `b` parce qu'elles ont le leur à ce temps : toute leur ligne est servie par des plats qui leur sont
 * réservés (hors remplaçants de `b`), et le total du niveau tombe juste sur ses `convives`. Dans le doute, personne.
 */
export function servisAPart(n: Niveau, b: PlatCompte, profils: readonly Profil[], convives: number): Set<Profil> {
  if (convives <= 0 || totalNiveau(n, convives).ecart !== 0) return new Set();
  const couverts = new Map<Profil, number>();
  for (const q of n.plats) {
    if (q === b || q.qte === null || q.remplace === clePlat(b)) continue;
    const relies = profils.filter((x) => x.id !== undefined && q.pour?.includes(x.id));
    const total = relies.reduce((t, x) => t + x.nb, 0);
    // un nombre pour plusieurs lignes à la fois, sans les servir toutes : on ne sait pas qui, donc personne
    if (!relies.length || q.qte > total || (relies.length > 1 && q.qte < total)) continue;
    for (const x of relies) couverts.set(x, (couverts.get(x) ?? 0) + (relies.length > 1 ? x.nb : q.qte));
  }
  return new Set(profils.filter((x) => (couverts.get(x) ?? 0) >= x.nb && !(x.id !== undefined && b.pour?.includes(x.id))));
}

/** Plats servis des niveaux, chacun une fois (par son nom), avec les personnes qui peuvent le manger. */
function platsEtConvives(niveaux: readonly Niveau[], profils: readonly Profil[], nomDe: (p: PlatCompte) => string, convives: number) {
  const vus = new Map<string, { p: PlatCompte; eux: Set<Profil> }>();
  for (const n of niveaux) for (const p of platsCommandes(n)) {
    const nom = nomDe(p);
    const vu = vus.get(nom) ?? { p, eux: new Set<Profil>() };
    const aPart = servisAPart(n, p, profils, convives);
    for (const x of convivesDe(n, p, profils)) if (!aPart.has(x)) vu.eux.add(x);
    vus.set(nom, vu);
  }
  return [...vus.values()].map(v => ({ p: v.p, siens: profils.filter(x => v.eux.has(x)) }));
}

function alertesPublic(niveaux: readonly Niveau[], profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], convives: number): Alerte[] {
  const { regimes, libres } = exigences(profils);
  if (!profils.some((p) => p.allergenes.length) && !regimes.length) return [];
  return platsEtConvives(niveaux, profils, p => platAffiche(p, frs, fiches).nom, convives).flatMap(({ p, siens }) => {
    const d = platAffiche(p, frs, fiches);
    const { indices, contenus, touches } = contredit(p, d.allergenes, siens, regimes, libres, frs, fiches);
    if (!touches.length) return [];
    const allergenes = contenus.filter((a) => touches.some((x) => x.allergenes.includes(a) || x.regimes.includes(a)));
    const visibles = Object.fromEntries(Object.entries(indices).filter(([a, t]) => allergenes.includes(a) && sansAccents(t) !== sansAccents(d.nom)));
    const personnes = touches.reduce((t, x) => t + x.nb, 0);
    const cle = clePlat(p);
    const remplacants = niveaux.flatMap((n) => (n.plats.some((q) => clePlat(q) === cle) ? n.plats.filter((q) => q.remplace === cle && clePlat(q) !== cle) : []));
    const comptes = remplacants.map((q) => q.qte);
    const adapte = remplacants.length > 0 && (comptes.includes(null) || comptes.reduce<number>((t, q) => t + (q ?? 0), 0) >= personnes);
    return [{
      plat: d.nom, allergenes, personnes,
      ...(Object.keys(visibles).length ? { indices: visibles } : {}),
      ...(remplacants.length ? { remplacants: remplacants.map((q) => platAffiche(q, frs, fiches).nom), adapte } : {}),
    }];
  });
}

/**
 * Pour qui est servi un plat de remplacement : les personnes concernées par le plat remplacé et ce qui y est contredit pour elles,
 * par exemple « 1 sans viande » ou « 2 gluten · végétarien, 1 curry » ; vide si le plat remplacé ne contredit plus personne.
 */
export function restrictionsServies(remplace: Plat, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], r = SANS_REPERE): string {
  const { regimes, libres } = exigences(profils);
  const { contenus, touches } = contredit(remplace, platAffiche(remplace, frs, fiches).allergenes, profils, regimes, libres, frs, fiches);
  return touches.map((x) => nommer(x, [...x.allergenes, ...x.regimes].filter((a) => contenus.includes(a)), r)).join(", ");
}

/** Lignes de personnes dont une allergie ou un régime est contredit par ce plat. */
export function personnesConcernees(plat: Plat, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[]): Profil[] {
  const { regimes, libres } = exigences(profils);
  return contredit(plat, platAffiche(plat, frs, fiches).allergenes, profils, regimes, libres, frs, fiches).touches;
}

/** Plat de remplacement rangé sous un autre plat du niveau (celui qu'il remplace est un plat servi tel quel). */
export const estRemplacant = (n: Niveau, p: PlatCompte): boolean =>
  p.remplace !== undefined && n.plats.some((q) => q !== p && q.remplace === undefined && clePlat(q) === p.remplace);

/**
 * Répartit les personnes concernées entre des plats adaptés : un plat avec un nombre en sert autant (parmi ses personnes reliées, ou toutes
 * s'il n'en a pas) ; un plat sans nombre les sert toutes. `parts` : qui mange chaque plat ; `reste` : personnes encore sans plat.
 */
export function partager(lignes: readonly PlatCompte[], concernes: readonly Profil[]): { parts: Map<PlatCompte, Profil[]>; reste: Profil[] } {
  const libre = new Map<Profil, number>(concernes.map((x) => [x, x.nb]));
  const parts = new Map<PlatCompte, Profil[]>();
  // les plats qui ont un nombre se servent d'abord
  for (const p of [...lignes].sort((a, b) => Number(a.qte === null) - Number(b.qte === null))) {
    let q = p.qte ?? Infinity;
    const part: Profil[] = [];
    for (const x of concernes) {
      if (p.pour?.length && !(x.id !== undefined && p.pour.includes(x.id))) continue;
      const dispo = libre.get(x) ?? 0;
      const pris = Math.min(q, dispo);
      if (p.qte === null) part.push({ ...x, nb: dispo || x.nb });
      else if (pris > 0) part.push({ ...x, nb: pris });
      libre.set(x, dispo - pris);
      q -= pris;
    }
    parts.set(p, part);
  }
  return { parts, reste: concernes.filter((x) => (libre.get(x) ?? 0) > 0).map((x) => ({ ...x, nb: libre.get(x) ?? 0 })) };
}

/** Plats adaptés rangés sous le plat `b` : qui mange chacun (nombre de personnes de chaque ligne), et qui reste à servir. */
export function partsAdaptees(n: Niveau, b: PlatCompte, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[]) {
  return partager(n.plats.filter((p) => estRemplacant(n, p) && p.remplace === clePlat(b)), personnesConcernees(b, convivesDe(n, b, profils), frs, fiches));
}

/** Personnes à nommer en face d'un plat de remplacement : celles qui lui sont reliées, sinon toutes (le texte ne garde que les concernées). */
export const servisPar = (p: PlatCompte, profils: readonly Profil[]): readonly Profil[] =>
  (p.pour?.length ? profils.filter((x) => x.id !== undefined && p.pour?.includes(x.id)) : profils);

/**
 * Personnes à nommer en face d'un plat de remplacement, avec leur nombre pour ce plat (« 2 sans viande » quand les autres en prennent un autre) ;
 * à défaut (plat rangé ailleurs, aucune part), celles qui lui sont reliées.
 */
export function mangeursDe(n: Niveau, p: PlatCompte, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[]): readonly Profil[] {
  const b = estRemplacant(n, p) ? n.plats.find((q) => q.remplace === undefined && clePlat(q) === p.remplace) : undefined;
  const part = b ? partsAdaptees(n, b, profils, frs, fiches).parts.get(p) : undefined;
  return part?.length ? part : servisPar(p, profils);
}

// ── Événement extérieur : la fiche de fonction des cuisiniers ──
// Pour chaque plat, les éléments de sa fiche recette à emporter, avec le grammage d'une portion et le total pour le nombre de portions.
/** Portion d'un plat : à la carte (grammage) ou dans les menus (grammageMenu, sinon le grammage carte). */
export type Portion = "carte" | "menu";
const nombre = (v: number): string => String(Math.round(v * 100) / 100).replace('.', ',');
/** Marge emportée : les totaux sont majorés de 10 % et toujours arrondis au-dessus (`pas` : 1 = à l'unité, 100 = au centième). */
const majore = (v: number, pas = 1): number => Math.ceil((v * 11 * pas) / 10 - 1e-9) / pas;
/** Lignes laissées à remplir à la main sous un plat sans éléments. */
export const LIGNES_VIERGES = 6;
/** Lignes laissées sous le matériel saisi, pour en ajouter à la main (sur deux colonnes). */
export const LIGNES_MATERIEL = 10;

/** Total à emporter pour `n` portions, marge de 10 % comprise : « 100G » × 40 = « 4,4 kg ». Grammage vide = « à définir » ; illisible = « 44 × … ». */
export function totalElement(grammage: string, n: number | null): string {
  const g = grammage.trim();
  if (!g) return 'à définir';
  if (/^pm$/i.test(g)) return 'pm';
  if (n === null) return '—';
  const m = /^(\d+(?:[.,]\d+)?)\s*(\p{L}*)\.?$/u.exec(g);
  if (!m) return `${majore(n)} × ${g}`;
  const v = Number((m[1] ?? '').replace(',', '.')) * n;
  const unite = m[2] ?? '';
  const u = unite.toLowerCase();
  const entier = majore(v);
  // à partir de 1 000 g ou ml (100 cl) : en kg ou en litres, arrondi au centième supérieur
  const gros = (seuil: number, grande: string, petite: string) => (entier >= seuil ? `${nombre(majore(v / seuil, 100))} ${grande}` : `${entier} ${petite}`);
  if (!u) return String(entier);
  if (u === 'g' || u === 'gr') return gros(1000, 'kg', 'g');
  if (u === 'kg') return `${nombre(majore(v, 100))} kg`;
  if (u === 'ml') return gros(1000, 'L', 'ml');
  if (u === 'cl') return gros(100, 'L', 'cl');
  if (u === 'l') return `${nombre(majore(v, 100))} L`;
  if (['p', 'pce', 'pcs', 'pièce', 'pièces', 'piece', 'pieces'].includes(u)) return `${entier} pce`;
  return `${entier} ${unite}`;
}

export interface ElementAEmporter { nom: string; parPortion: string; total: string }
/**
 * `portions` null = nombre pas encore saisi ; `fiche` faux = plat écrit à la main, sans liste d'éléments.
 * Recette event de Yokitup : ses ingrédients ; `lot` = ce que produit la recette quand ce n'est pas une portion (« 95 kg ») :
 * ses quantités valent pour ce lot, les totaux ne sont alors pas calculés.
 */
export interface PlatAEmporter { nom: string; portions: number | null; portionMenu: boolean; fiche: boolean; elements: ElementAEmporter[]; lot?: string }

/** Un menu choisi (hors Carte du soir) se sert en portions Menu ; sur mesure ou à la carte, en portions Carte. */
export const portionDuMenu = (menu: Pick<Menu, "nom"> | undefined): Portion => (menu && menu.nom.trim().toLowerCase() !== 'carte du soir' ? 'menu' : 'carte');

/** Part d'un plat : nombre de portions, et ce que ces portions n'ont pas (« anchois » pour « Tartare de veau sans anchois »). */
interface Part { q: number | null; sans: string[] }
const sommePortions = (qs: readonly (number | null)[]): number | null => (qs.some(q => q === null) ? null : qs.reduce<number>((t, q) => t + (q ?? 0), 0));

/** Où chercher un aliment dans un élément : son nom et les ingrédients de sa fiche technique (fiches liées comprises). */
function textesElement(e: { fiche: Fiche | null; nom: string }, fiches: readonly Fiche[]): string[] {
  const out = [e.nom];
  const vues = new Set<string>();
  const parcourir = (f: Fiche) => {
    if (vues.has(f.id)) return;
    vues.add(f.id);
    for (const i of f.ingredients) {
      const liee = i.ficheId ? fiches.find(x => x.id === i.ficheId) : undefined;
      if (liee) parcourir(liee); else out.push(i.nom);
    }
  };
  if (e.fiche) parcourir(e.fiche);
  return out;
}

/**
 * Plat servi tel quel qu'adapte un plat écrit à la main (« Tartare de veau sans anchois ») : celui qu'il remplace (lien ⇄) ; sans lien,
 * le seul plat du même temps dont le nom contient ce qui est écrit avant « sans » (rien d'écrit avant : le seul autre plat du temps).
 * Aucun ou plusieurs plats possibles : pas de plat de base, le plat garde son tableau.
 */
function platDeBase(p: PlatCompte, servis: readonly PlatCompte[], nomDe: (b: PlatCompte) => string): PlatCompte | undefined {
  if (!('texte' in p) || p.event || !motsExclus(p.texte).length) return undefined;
  const tels = servis.filter(b => b !== p && b.remplace === undefined);
  if (p.remplace !== undefined) return tels.find(b => clePlat(b) === p.remplace);
  const mots = motsAvantSans(p.texte);
  // un autre plat « … sans … » écrit à la main n'est pas un plat de base
  const bases = tels.filter(b => !('texte' in b && !b.event && motsExclus(b.texte).length > 0) && mots.every(m => chercherMot(m, [nomDe(b)]) !== undefined));
  return bases.length === 1 ? bases[0] : undefined;
}

/**
 * Plats de l'événement, chacun une fois (portions additionnées s'il revient), avec ses éléments à emporter.
 * Un plat adapté écrit à la main (« Tartare de veau sans anchois », dans le même temps que le tartare) n'a pas de tableau : ses portions
 * s'ajoutent à celles du plat de base, sauf pour les éléments qui contiennent ce qu'il exclut (la mayonnaise aux anchois).
 */
export function aEmporter(niveaux: readonly Niveau[], frs: readonly FicheRecette[], fiches: readonly Fiche[], pax: number, portion: Portion): PlatAEmporter[] {
  const plats = new Map<string, { nom: string; parts: Part[]; fr: FicheRecette | undefined; event: PlatEvent | undefined }>();
  const adaptes: { cle: string; part: Part }[] = [];
  for (const n of niveaux) {
    const servis = platsCommandes(n);
    for (const p of servis) {
      const cle = clePlat(p);
      // seul plat de son temps et sans nombre : une portion par personne
      const q = p.qte ?? (servis.length === 1 && pax > 0 ? pax : null);
      const base = platDeBase(p, servis, b => platAffiche(b, frs, fiches).nom);
      if (base && 'texte' in p) { adaptes.push({ cle: clePlat(base), part: { q, sans: motsExclus(p.texte) } }); continue; }
      const deja = plats.get(cle);
      if (!deja) plats.set(cle, { nom: platAffiche(p, frs, fiches).nom, parts: [{ q, sans: [] }], fr: 'frId' in p ? frs.find(f => f.id === p.frId) : undefined, event: 'texte' in p ? p.event : undefined });
      else deja.parts.push({ q, sans: [] });
    }
  }
  for (const a of adaptes) plats.get(a.cle)?.parts.push(a.part);
  return [...plats.values()].map(({ nom, parts, fr, event }) => {
    const portions = sommePortions(parts.map(x => x.q));
    if (event) return {
      nom, portions, fiche: true, portionMenu: false, ...(estUnitaire(event.pour) ? {} : { lot: event.pour }),
      elements: event.elements.map(e => ({ nom: e.nom, parPortion: e.grammage, total: estUnitaire(event.pour) ? totalElement(e.grammage, sommePortions(parts.filter(x => !x.sans.some(m => contientExclu(m, [e.nom]))).map(x => x.q))) : '—' })),
    };
    return {
      nom, portions, fiche: !!fr, portionMenu: portion === 'menu' && !!fr && aPortionMenu(fr),
      elements: fr ? elementsResolus(fr, fiches).map(e => {
        const textes = textesElement(e, fiches);
        const g = grammageDe(e.element, portion);
        const n = sommePortions(parts.filter(x => !x.sans.some(m => contientExclu(m, textes))).map(x => x.q));
        return { nom: e.nom, parPortion: g, total: totalElement(g, n) };
      }) : [],
    };
  });
}

/** « Matériel à prévoir » : une ligne par objet, puces et lignes vides retirées. */
export const lignesMateriel = (texte: string): string[] => texte.split('\n').map(l => l.replace(/^\s*[-•*☐]\s*/, '').trim()).filter(Boolean);

// ── Fiche à dessiner pour l'email du lundi (même contenu que la fiche de l'écran Groupes : la tenir comme lui) ──
/** `servi` : à la suite du plat, qui le mange (« 1 sans viande ») ou le plat qu'il remplace. */
export interface PlatFiche { numero: string; nom: string; servi: string; risques: string[] }
/** `section` : titre « Menu enfant · 3 enfants », porté par le premier niveau du menu enfant. */
export interface NiveauFiche { nom: string; total: string; ecart: boolean; section?: string; plats: PlatFiche[] }
export interface FicheGroupe {
  /** « Fiche groupe », ou « Fiche de fonction » pour un événement extérieur : plats et éléments à emporter, puis matériel. */
  type: "Fiche groupe" | "Fiche de fonction"; emporter: PlatAEmporter[]; materiel: string[];
  nom: string; cles: string[];
  alertes: { plat: string; texte: string; adapte: boolean }[];
  niveaux: NiveauFiche[]; vide: string;
  boissons: string;
  restrictions: { qui: string; allergenes: string[]; regimes: string[] }[];
  referent: string; reglement: string; notes: string;
}

const JOURS_LONGS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « mardi 1 décembre 2026 » (écrit à la main, pour ne pas dépendre des données de langue du serveur). */
export function dateLongue(d: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return d;
  const x = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  return `${JOURS_LONGS[x.getUTCDay()]} ${Number(m[3])} ${MOIS[Number(m[2]) - 1]} ${m[1]}`;
}
/** « 14:05 » → « 14h05 » (toute heure au milieu d'un texte). */
export const heureFr = (s: string): string => s.replace(/\b(\d{1,2}):(\d{2})\b/g, "$1h$2");
export const pluriel = (n: number, mot: string, motPluriel = mot + "s"): string => `${n} ${n === 1 ? mot : motPluriel}`;
/** « 12 personnes dont 3 enfants » ; vide tant que le nombre de personnes n'est pas connu. */
export const libellePax = (pax: number, enfants: number): string => (pax > 0 ? pluriel(pax, "personne") + (enfants > 0 ? ` dont ${pluriel(enfants, "enfant")}` : "") : "");

/** Ce que montre la fiche imprimée d'un groupe : mêmes règles que l'écran Groupes de l'app. */
export function construireFiche(g: Groupe, menus: readonly Menu[], frs: readonly FicheRecette[], fiches: readonly Fiche[]): FicheGroupe {
  const m = menus.find((x) => x.id === g.menu_id);
  const nomMenu = m?.nom ?? g.menu_nom ?? "";
  const niveaux = niveauxDuGroupe(g, menus).filter((n) => n.plats.length);
  const avecQte = niveaux.some((n) => n.plats.some((p) => p.qte !== null));
  const debuts = niveaux.map((_, i) => niveaux.slice(0, i).reduce((t, n) => t + n.plats.length, 0));
  // seuls les plats pas encore adaptés : un plat adapté est signalé sur sa ligne (« 1 sans viande »)
  const alertes = alertesMenu(niveauxDuGroupe(g, menus), g.profils, frs, fiches, g).filter((a) => !a.adapte).map((a) => ({
    plat: a.plat,
    texte: `${a.enfant ? " (menu enfant)" : ""} — ${a.allergenes.map((x) => (a.indices?.[x] ? `${x} (${a.indices[x]})` : x)).join(", ")} · ${a.personnes} pers.` +
      (a.remplacants ? (a.adapte ? ` → remplacé par ${a.remplacants.join(", ")}` : ` → ${a.remplacants.join(", ")} : pas assez pour ${a.personnes} pers.`) : ""),
    adapte: a.adapte === true,
  }));
  const lettres = reperes(g.profils);
  return {
    type: g.exterieur ? "Fiche de fonction" : "Fiche groupe",
    emporter: g.exterieur ? aEmporter(niveaux, frs, fiches, g.pax, portionDuMenu(m)) : [],
    materiel: g.exterieur ? lignesMateriel(g.materiel) : [],
    nom: g.nom,
    cles: [dateLongue(g.date), heureFr(g.heure), libellePax(g.pax, g.enfants), ...(g.exterieur ? ["Événement extérieur", g.lieu] : [g.salle]), nomMenu ? `Menu ${nomMenu}` : niveaux.length ? "Menu sur mesure" : ""].filter(Boolean),
    alertes,
    niveaux: g.exterieur ? [] : niveaux.map((n, i) => {
      const convives = effectif(n, g.pax, g.enfants);
      const { total, ecart } = totalNiveau(n, convives);
      const profils = profilsDe(g.profils, n.enfant);
      const resume = resumeProfils(profils);
      return {
        nom: n.nom || "Menu",
        ...(n.enfant && !niveaux[i - 1]?.enfant ? { section: `Menu enfant${g.enfants > 0 ? ` · ${pluriel(g.enfants, "enfant")}` : ""}` } : {}),
        total: total > 0 ? `${total}${convives > 0 ? ` / ${convives}` : ""} ${n.enfant ? "enfants" : "pers."}${ecart < 0 ? ` · il manque ${-ecart}` : ecart > 0 ? ` · ${ecart} de trop` : ""}` : "",
        ecart: ecart !== 0,
        plats: platsCommandes(n).map((p, k) => {
          const d = platAffiche(p, frs, fiches);
          // qui le mange, à la suite du plat : « 1 sans viande », « 1 f enceinte » ; à défaut, le plat qu'il remplace
          const remplacePlat = p.remplace === undefined ? undefined : n.plats.find((q) => clePlat(q) === p.remplace);
          const qui = remplacePlat ? restrictionsServies(remplacePlat, mangeursDe(n, p, profils, frs, fiches), frs, fiches, lettres) : "";
          const servi = qui || libelleServis(personnesDuPlat(p, profils), lettres) || (remplacePlat ? `à la place de ${platAffiche(remplacePlat, frs, fiches).nom}` : "");
          return {
            numero: avecQte ? (p.qte === null ? "–" : String(p.qte)) : String((debuts[i] ?? 0) + k + 1),
            nom: d.nom, servi,
            risques: d.allergenes.filter((a) => resume.allergenes.includes(a)).map((a) => `${a} × ${resume.effectifs[a] ?? 1}`),
          };
        }),
      };
    }),
    vide: g.exterieur || niveaux.length ? "" : m ? "Ce menu n'a pas encore de plats." : "Menu sur mesure — voir les notes.",
    boissons: g.boissons,
    restrictions: g.profils.map((p) => ({ qui: [p.id && lettres.get(p.id), libelleNb(p)].filter(Boolean).join(" · "), allergenes: p.allergenes, regimes: p.regimes })),
    referent: g.referent,
    reglement: g.exterieur ? "" : libelleReglement(g.reglement),
    notes: g.notes,
  };
}

// ── Semaine ──
export const addDays = (d: string, n: number): string => {
  const [a, m, j] = d.split("-").map(Number);
  return new Date(Date.UTC(a ?? 0, (m ?? 1) - 1, (j ?? 1) + n, 12)).toISOString().slice(0, 10);
};
/** 0 = dimanche … 6 = samedi */
export const jourDeSemaine = (d: string): number => new Date(d + "T12:00:00Z").getUTCDay();
/** Lundi de la semaine qui contient ce jour. */
export const lundiDe = (d: string): string => addDays(d, -((jourDeSemaine(d) + 6) % 7));
