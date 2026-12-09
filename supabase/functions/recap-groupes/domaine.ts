// Fiche d'un groupe, telle que l'app la montre (onglet Groupes) : plats commandés, plats à adapter, personnes, règlement.
// Copie autonome des règles de l'app (app/src/domain/menus.ts, groupes.ts, allergenes.ts et lecture des tables dans app/src/db/) :
// la fonction se déploie à la main, elle ne peut pas importer le code de l'app. Un test de l'app
// (app/src/domain/recapGroupes.test.ts) compare les deux sur les mêmes données : en changer une, changer l'autre.
// Seule dépendance : la liste d'aliments `aliments.ts`, partagée avec l'app (Deno et Vitest lisent ce fichier).

import { familleDuMot, norm, REGLES_REGIMES, trouverPourRegime, trouverTerme, chercherMot, sansExclusions, motsExclus, motsAvantSans, contientExclu } from "./aliments.ts";

// ── Lecture prudente des colonnes (valeur inattendue = valeur vide) ──
const texte = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const tableau = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const objet = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const textes = (v: unknown): string[] => tableau(v).map(texte).filter(Boolean);

export const ALLERGENES = ["Gluten", "Crustacé", "Œuf", "Poisson", "Arachide", "Soja", "Lactose", "Fruit à coque", "Céleri", "Moutarde", "Sésame", "Sulfites", "Mollusque", "Lupin"];

/** « Gluten, Lactose » ou ["Gluten","Lactose"] : les deux formats existent en base. */
export function listeAllergenes(v: unknown): string[] {
  const brut = Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(",") : [];
  return brut.map((s) => s.trim()).filter(Boolean);
}

/** « Gluten (2) » → nom « Gluten » et nombre de personnes (2). */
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

// ── Modèle ──
/** Recette event de Yokitup choisie pour le groupe (app/src/domain/events.ts) : recopiée dans le plat, rafraîchie par `niveauxAvecEvents`. */
export interface PlatEvent { id: string; pour: string; allergenes: string[]; traces: string[]; elements: { nom: string; grammage: string }[] }
export type Plat = { frId: string } | { texte: string; event?: PlatEvent };
export type PlatCompte = Plat & { qte: number | null; remplace?: string; pour?: string[] };
export interface Niveau { nom: string; plats: PlatCompte[]; enfant?: boolean }
export interface Profil { id?: string; nb: number; allergenes: string[]; regimes: string[]; enfant?: boolean }
export interface Ingredient { nom: string; ficheId?: string }
export interface Fiche { id: string; nom: string; ingredients: Ingredient[] }
export type Element = ({ type: "fiche"; id: string } | { type: "libre"; texte: string }) & { grammage: string; grammageMenu?: string };
export interface FicheRecette { id: string; nom: string; allergenes: string[]; elements: Element[] }
export interface Service { nom: string; plats: Plat[] }
export interface Menu { id: string; nom: string; services: Service[] }
export interface Groupe {
  id: string; statut: "confirme" | "brouillon"; nom: string; date: string; heure: string; pax: number; enfants: number; salle: string;
  exterieur: boolean; lieu: string; materiel: string;
  menu_id: string | null; menu_nom: string | null; niveaux: Niveau[]; profils: Profil[];
  allergenes: string[]; regimes: string[]; effectifs: Record<string, number>;
  notes: string; boissons: string; reglement: string; referent: string;
}

// ── Lecture des tables ──
const lirePlat = (v: unknown): Plat | null => {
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
    elements: tableau(l.ingredients).map((v) => { const o = objet(v); return { nom: texte(o.nom), grammage: grammageEvent(texte(o.quantite), texte(o.unite)) }; }).filter((e) => e.nom),
  };
}
/** « 10 » g → « 10 g » ; « 0.5 » kg → « 0,5 kg ». */
export function grammageEvent(quantite: string, unite: string): string {
  const q = quantite.trim(), n = Number(q);
  return [q && Number.isFinite(n) ? String(Math.round(n * 1000) / 1000).replace(".", ",") : q, unite.trim()].filter(Boolean).join(" ");
}
/** Une recette produite à l'unité (« 1 pièce ») : ses quantités sont celles d'une portion. */
export const estUnitaire = (pour: string): boolean => !pour.trim() || /^1(?:[.,]0+)?\s/.test(pour.trim());
/** Allergènes à vérifier pour un plat event : présents et traces. */
const allergenesEvent = (e: PlatEvent): string[] => [...new Set([...e.allergenes, ...e.traces])];
/** Niveaux dont les recettes event sont remises à jour d'après Yokitup ; recette disparue : le plat garde ce qui avait été recopié. */
export function niveauxAvecEvents(niveaux: readonly Niveau[], events: readonly PlatEvent[]): Niveau[] {
  const parId = new Map(events.map((e) => [e.id, e]));
  return niveaux.map((n) => ({ ...n, plats: n.plats.map((p) => {
    if (!("texte" in p) || !p.event) return p;
    const e = parId.get(p.event.id);
    return e ? { ...p, event: { id: e.id, pour: e.pour, allergenes: e.allergenes, traces: e.traces, elements: e.elements } } : p;
  }) }));
}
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
function lireNiveaux(niveaux: unknown, platsSurMesure: unknown): Niveau[] {
  const n = tableau(niveaux).map(lireNiveau);
  if (n.length) return n;
  const plats = tableau(platsSurMesure).map(lirePlat).filter((p) => p !== null).map((p) => ({ ...p, qte: null }));
  return plats.length ? [{ nom: "", plats }] : [];
}
function lireProfil(v: unknown): Profil | null {
  const o = objet(v);
  const nb = typeof o.nb === "number" && Number.isInteger(o.nb) && o.nb > 0 ? o.nb : 1;
  const p: Profil = { nb, allergenes: textes(o.allergenes), regimes: textes(o.regimes) };
  if (texte(o.id)) p.id = texte(o.id);
  if (o.enfant === true) p.enfant = true;
  return p.allergenes.length || p.regimes.length ? p : null;
}
const profilsDepuisAnciens = (allergenes: readonly string[], regimes: readonly string[], effectifs: Readonly<Record<string, number>>): Profil[] => [
  ...allergenes.map((a) => ({ nb: effectifs[a] ?? 1, allergenes: [a], regimes: [] })),
  ...regimes.map((r) => ({ nb: effectifs[r] ?? 1, allergenes: [], regimes: [r] })),
];
/** Allergies et régimes du groupe et nombre de personnes concernées par chacun. */
export function resumeProfils(profils: readonly Profil[]): { allergenes: string[]; regimes: string[]; effectifs: Record<string, number> } {
  const effectifs: Record<string, number> = {};
  const allergenes: string[] = [], regimes: string[] = [];
  for (const p of profils) {
    for (const a of p.allergenes) { if (!(a in effectifs)) allergenes.push(a); effectifs[a] = (effectifs[a] ?? 0) + p.nb; }
    for (const r of p.regimes) { if (!(r in effectifs)) regimes.push(r); effectifs[r] = (effectifs[r] ?? 0) + p.nb; }
  }
  return { allergenes, regimes, effectifs };
}

/** Ligne de la table `groupes` → groupe, comme l'app la lit. */
export function lireGroupe(l: Record<string, unknown>): Groupe {
  const lus = tableau(l.profils).map(lireProfil).filter((p) => p !== null);
  const al = separerEffectifs(listeAllergenes(l.allergenes));
  const re = separerEffectifs(listeAllergenes(l.regimes));
  const profils = (lus.length ? lus : profilsDepuisAnciens(al.noms, re.noms, { ...al.effectifs, ...re.effectifs })).map((p, i) => (p.id ? p : { ...p, id: `p${i + 1}` }));
  return {
    id: texte(l.id), statut: l.statut === "brouillon" ? "brouillon" : "confirme", nom: texte(l.nom), date: texte(l.date), heure: texte(l.heure),
    pax: typeof l.pax === "number" ? l.pax : Number(l.pax) || 0, enfants: typeof l.enfants === "number" && l.enfants > 0 ? l.enfants : 0, salle: texte(l.salle),
    exterieur: l.exterieur === true, lieu: texte(l.lieu), materiel: texte(l.materiel),
    menu_id: texte(l.menu_id) || null, menu_nom: texte(l.menu_nom) || null,
    niveaux: lireNiveaux(l.niveaux, l.plats_sur_mesure), profils, ...resumeProfils(profils),
    notes: texte(l.notes), boissons: texte(l.boissons), reglement: texte(l.reglement), referent: texte(l.referent),
  };
}
const lireIngredient = (v: unknown): Ingredient => {
  const o = objet(v);
  const i: Ingredient = { nom: texte(o.nom) };
  if (texte(o.ficheId)) i.ficheId = texte(o.ficheId);
  return i;
};
export const lireFiche = (l: Record<string, unknown>): Fiche => ({ id: texte(l.id), nom: texte(l.nom), ingredients: tableau(l.ingredients).map(lireIngredient) });
function lireElement(v: unknown): Element {
  if (typeof v === "string") return { type: "fiche", id: v, grammage: "" };
  const o = objet(v);
  const g = { grammage: texte(o.grammage), ...(texte(o.grammageMenu) ? { grammageMenu: texte(o.grammageMenu) } : {}) };
  return texte(o.id) ? { type: "fiche", id: texte(o.id), ...g } : { type: "libre", texte: texte(o.text), ...g };
}
export const lireFicheRecette = (l: Record<string, unknown>): FicheRecette => ({
  id: texte(l.id), nom: texte(l.nom), allergenes: listeAllergenes(l.allergenes), elements: tableau(l.sous_recettes).map(lireElement),
});
const lireService = (v: unknown): Service => ({ nom: texte(objet(v).nom), plats: tableau(objet(v).plats).map(lirePlat).filter((p) => p !== null) });
export function lireMenu(v: unknown): Menu {
  const o = objet(v);
  const services = Array.isArray(o.services) ? o.services.map(lireService) : [{ nom: "", plats: tableau(o.plats).map(lirePlat).filter((p) => p !== null) }];
  return { id: texte(o.id), nom: texte(o.nom), services };
}

// ── Menus et niveaux (app/src/domain/menus.ts) ──
const MENUS_FIXES: Record<string, readonly string[]> = {
  "carte du soir": ["Partages", "Plat", "Dessert"],
  "3 temps": ["Temps 1", "Temps 2", "Temps 3"],
  "5 temps": ["Temps 1", "Temps 2", "Temps 3", "Temps 4", "Temps 5"],
};
function servicesAffiches(m: Menu): Service[] {
  const noms = MENUS_FIXES[m.nom.trim().toLowerCase()];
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
const niveauxDuMenu = (m: Menu): Niveau[] => servicesAffiches(m).map((s) => ({ nom: s.nom, plats: s.plats.map((p) => ({ ...p, qte: null })) }));
/** Niveaux d'un groupe : les siens, ou à défaut ceux du menu choisi. */
export function niveauxDuGroupe(g: Groupe, menus: readonly Menu[]): Niveau[] {
  if (g.niveaux.length) return g.niveaux;
  const m = menus.find((x) => x.id === g.menu_id);
  return m ? niveauxDuMenu(m) : [];
}
export function totalNiveau(n: Niveau, pax: number): { total: number; ecart: number } {
  const total = n.plats.reduce((t, p) => t + (p.qte ?? 0), 0);
  return { total, ecart: pax > 0 ? total - pax : 0 };
}
export const clePlat = (p: Plat): string => ("frId" in p ? p.frId : p.texte);
/** Plats servis, tels que la fiche les montre : dès qu'un nombre est saisi dans le niveau, ceux qui ont un nombre, un remplacement ou des personnes. */
export const platsCommandes = (n: Niveau): PlatCompte[] =>
  n.plats.some((p) => p.qte !== null) ? n.plats.filter((p) => p.qte !== null || p.remplace !== undefined || (p.pour?.length ?? 0) > 0) : n.plats;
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
export const personnesDuPlat = (p: PlatCompte, profils: readonly Profil[]): Profil[] =>
  profils.filter((x) => x.id !== undefined && p.pour?.includes(x.id)).map((x) => (p.qte !== null && p.qte < x.nb ? { ...x, nb: p.qte } : x));   // ligne partagée entre plusieurs plats : la part de celui-ci

function elementsResolus(fr: FicheRecette, fiches: readonly Fiche[]): { element: Element; fiche: Fiche | null; nom: string }[] {
  const out: { element: Element; fiche: Fiche | null; nom: string }[] = [];
  for (const e of fr.elements) {
    if (e.type === "fiche") {
      const f = fiches.find((x) => x.id === e.id);
      if (f) out.push({ element: e, fiche: f, nom: f.nom });
    } else if (e.texte.trim()) out.push({ element: e, fiche: null, nom: e.texte });
  }
  return out;
}
export function platAffiche(p: Plat, frs: readonly FicheRecette[]): { nom: string; allergenes: string[] } {
  if ("texte" in p) return { nom: p.texte, allergenes: p.event ? allergenesEvent(p.event) : [] };
  const fr = frs.find((f) => f.id === p.frId);
  return fr ? { nom: fr.nom, allergenes: fr.allergenes } : { nom: "(fiche supprimée)", allergenes: [] };
}

// ── Allergies et plats à adapter ──
const sansAccents = norm;
export const estAllergieLibre = (a: string): boolean => !ALLERGENES.some((x) => sansAccents(x) === sansAccents(a));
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
export interface Alerte { plat: string; allergenes: string[]; personnes: number; indices?: Record<string, string>; remplacants?: string[]; adapte?: boolean; enfant?: boolean }

/** Allergies, mots libres et régimes que ce plat contredit, où ils ont été trouvés, et les lignes de personnes concernées. */
function contredit(p: Plat, allergenes: readonly string[], profils: readonly Profil[], regimes: readonly string[], libres: readonly string[], frs: readonly FicheRecette[], fiches: readonly Fiche[]) {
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
const exigences = (profils: readonly Profil[]) => ({
  regimes: [...new Set(profils.flatMap((p) => p.regimes))].filter((r) => r in REGLES_REGIMES),
  libres: [...new Set(profils.flatMap((p) => p.allergenes).filter(estAllergieLibre))],
});

export function alertesMenu(niveaux: readonly Niveau[], profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], taille?: { pax: number; enfants: number }): Alerte[] {
  // adultes et enfants séparés : un même dessert peut convenir aux uns et pas aux autres
  return [false, true].flatMap((enfant) => alertesPublic(niveaux.filter((n) => !!n.enfant === enfant), profilsDe(profils, enfant), frs, fiches, !taille ? 0 : enfant ? taille.enfants : Math.max(0, taille.pax - taille.enfants))
    .map((a) => (enfant ? { ...a, enfant } : a)));
}

/** Lignes de personnes d'un public : les enfants ou les adultes. */
const profilsDe = (profils: readonly Profil[], enfant: boolean | undefined): Profil[] => profils.filter((p) => !!p.enfant === !!enfant);
/** « 2 pers. », ou « 2 enfants » pour une ligne d'enfants. */
export const libelleNb = (p: { nb: number; enfant?: boolean }): string => (p.enfant ? `${p.nb} ${p.nb > 1 ? "enfants" : "enfant"}` : `${p.nb} pers.`);

/**
 * Personnes qui peuvent manger ce plat du niveau : tout le public, sauf s'il leur est réservé par « Pour qui » : relié à des personnes
 * et pas plus de plats qu'elles (sans nombre : réservé dès qu'un autre choix du niveau en a un). Dans le doute, tout le monde reste vérifié.
 */
function convivesDe(n: Niveau, p: PlatCompte, profils: readonly Profil[]): readonly Profil[] {
  const relies = profils.filter(x => x.id !== undefined && p.pour?.includes(x.id));
  const reserve = relies.length > 0 && (p.qte === null
    ? n.plats.some(q => q !== p && q.qte !== null && !n.plats.some(r => r !== q && r.remplace === undefined && clePlat(r) === q.remplace))
    : p.qte <= relies.reduce((t, x) => t + x.nb, 0));
  return reserve ? relies : profils;
}

/**
 * Personnes qui ne mangent pas le plat `b` parce qu'elles ont le leur à ce temps : toute leur ligne est servie par des plats qui leur sont
 * réservés (hors remplaçants de `b`), et le total du niveau tombe juste sur ses `convives`. Dans le doute, personne.
 */
function servisAPart(n: Niveau, b: PlatCompte, profils: readonly Profil[], convives: number): Set<Profil> {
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
  return platsEtConvives(niveaux, profils, p => platAffiche(p, frs).nom, convives).flatMap(({ p, siens }) => {
    const d = platAffiche(p, frs);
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
      ...(remplacants.length ? { remplacants: remplacants.map((q) => platAffiche(q, frs).nom), adapte } : {}),
    }];
  });
}

/** Pour qui est servi un plat de remplacement : « 1 sans viande », « 2 gluten · végétarien, 1 curry » ; vide si le plat remplacé ne contredit plus personne. */
export function restrictionsServies(remplace: Plat, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[], r = SANS_REPERE): string {
  const { regimes, libres } = exigences(profils);
  const { contenus, touches } = contredit(remplace, platAffiche(remplace, frs).allergenes, profils, regimes, libres, frs, fiches);
  return touches.map((x) => nommer(x, [...x.allergenes, ...x.regimes].filter((a) => contenus.includes(a)), r)).join(", ");
}

/** Personnes à nommer en face d'un plat de remplacement, avec leur nombre pour ce plat (voir mangeursDe, app/src/domain/menus.ts). */
export function mangeursDe(n: Niveau, p: PlatCompte, profils: readonly Profil[], frs: readonly FicheRecette[], fiches: readonly Fiche[]): readonly Profil[] {
  const relies = p.pour?.length ? profils.filter((x) => x.id !== undefined && p.pour?.includes(x.id)) : profils;
  const b = n.plats.find((q) => q !== p && q.remplace === undefined && clePlat(q) === p.remplace);
  if (!b) return relies;
  const { regimes, libres } = exigences(profils);
  const concernes = contredit(b, platAffiche(b, frs).allergenes, convivesDe(n, b, profils), regimes, libres, frs, fiches).touches;
  const libre = new Map<Profil, number>(concernes.map((x) => [x, x.nb]));
  const parts = new Map<PlatCompte, Profil[]>();
  // les plats qui ont un nombre se servent d'abord ; un plat sans nombre sert tous ceux qui restent
  for (const l of n.plats.filter((q) => q !== b && q.remplace === clePlat(b)).sort((x, y) => Number(x.qte === null) - Number(y.qte === null))) {
    let q = l.qte ?? Infinity;
    const part: Profil[] = [];
    for (const x of concernes) {
      if (l.pour?.length && !(x.id !== undefined && l.pour.includes(x.id))) continue;
      const dispo = libre.get(x) ?? 0;
      const pris = Math.min(q, dispo);
      if (l.qte === null) part.push({ ...x, nb: dispo || x.nb });
      else if (pris > 0) part.push({ ...x, nb: pris });
      libre.set(x, dispo - pris);
      q -= pris;
    }
    parts.set(l, part);
  }
  const part = parts.get(p);
  return part?.length ? part : relies;
}

// ── Événement extérieur : la fiche de fonction (app/src/domain/evenement.ts) ──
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
/** `portions` null = nombre pas encore saisi ; `fiche` faux = plat écrit à la main, sans liste d'éléments. */
/** `lot` : recette event qui produit autre chose qu'une portion (« 95 kg ») : ses quantités valent pour ce lot, sans totaux. */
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
      const base = platDeBase(p, servis, b => platAffiche(b, frs).nom);
      if (base && 'texte' in p) { adaptes.push({ cle: clePlat(base), part: { q, sans: motsExclus(p.texte) } }); continue; }
      const deja = plats.get(cle);
      if (!deja) plats.set(cle, { nom: platAffiche(p, frs).nom, parts: [{ q, sans: [] }], fr: 'frId' in p ? frs.find(f => f.id === p.frId) : undefined, event: 'texte' in p ? p.event : undefined });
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
      nom, portions, fiche: !!fr, portionMenu: portion === 'menu' && !!fr && fr.elements.some((e) => !!e.grammageMenu),
      elements: fr ? elementsResolus(fr, fiches).map(e => {
        const textes = textesElement(e, fiches);
        const g = portion === "menu" && e.element.grammageMenu ? e.element.grammageMenu : e.element.grammage;
        const n = sommePortions(parts.filter(x => !x.sans.some(m => contientExclu(m, textes))).map(x => x.q));
        return { nom: e.nom, parPortion: g, total: totalElement(g, n) };
      }) : [],
    };
  });
}

/** « Matériel à prévoir » : une ligne par objet, puces et lignes vides retirées. */
export const lignesMateriel = (texte: string): string[] => texte.split('\n').map(l => l.replace(/^\s*[-•*☐]\s*/, '').trim()).filter(Boolean);

// ── Fiche à dessiner (même contenu que la fiche de l'app) ──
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

const REGLEMENTS: Record<string, string> = { aucun: "Rien reçu", empreinte: "Empreinte bancaire", acompte: "Acompte versé", regle: "Réglé en totalité" };
const JOURS_LONGS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « lundi 1 décembre 2026 » (sans dépendre des données de langue du serveur). */
export function dateLongue(d: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return d;
  const x = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  return `${JOURS_LONGS[x.getUTCDay()]} ${Number(m[3])} ${MOIS[Number(m[2]) - 1]} ${m[1]}`;
}
export const heureFr = (s: string): string => s.replace(/\b(\d{1,2}):(\d{2})\b/g, "$1h$2");
const pluriel = (n: number, mot: string): string => `${n} ${n === 1 ? mot : mot + "s"}`;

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
    cles: [dateLongue(g.date), heureFr(g.heure), g.pax > 0 ? pluriel(g.pax, "personne") + (g.enfants > 0 ? ` dont ${pluriel(g.enfants, "enfant")}` : "") : "", ...(g.exterieur ? ["Événement extérieur", g.lieu] : [g.salle]), nomMenu ? `Menu ${nomMenu}` : niveaux.length ? "Menu sur mesure" : ""].filter(Boolean),
    alertes,
    niveaux: g.exterieur ? [] : niveaux.map((n, i) => {
      const convives = n.enfant ? g.enfants : Math.max(0, g.pax - g.enfants);
      const { total, ecart } = totalNiveau(n, convives);
      const profils = profilsDe(g.profils, n.enfant);
      const resume = resumeProfils(profils);
      return {
        nom: n.nom || "Menu",
        ...(n.enfant && !niveaux[i - 1]?.enfant ? { section: `Menu enfant${g.enfants > 0 ? ` · ${pluriel(g.enfants, "enfant")}` : ""}` } : {}),
        total: total > 0 ? `${total}${convives > 0 ? ` / ${convives}` : ""} ${n.enfant ? "enfants" : "pers."}${ecart < 0 ? ` · il manque ${-ecart}` : ecart > 0 ? ` · ${ecart} de trop` : ""}` : "",
        ecart: ecart !== 0,
        plats: platsCommandes(n).map((p, k) => {
          const d = platAffiche(p, frs);
          // qui le mange, à la suite du plat : « 1 sans viande », « 1 f enceinte » ; à défaut, le plat qu'il remplace
          const remplacePlat = p.remplace === undefined ? undefined : n.plats.find((q) => clePlat(q) === p.remplace);
          const qui = remplacePlat ? restrictionsServies(remplacePlat, mangeursDe(n, p, profils, frs, fiches), frs, fiches, lettres) : "";
          const servi = qui || libelleServis(personnesDuPlat(p, profils), lettres) || (remplacePlat ? `à la place de ${platAffiche(remplacePlat, frs).nom}` : "");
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
    reglement: g.exterieur ? "" : REGLEMENTS[g.reglement] ?? "",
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
