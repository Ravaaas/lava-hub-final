// Onglet Ratio (admin) : coût matière des plats, lu dans Yokitup, comparé aux budgets de la fiche « Budgets matière par menu ».
// Règles pures, sans accès à la base.
//   - prix HT = prix TTC ÷ (1 + TVA) ; plafond matière d'un menu = prix HT ÷ coefficient (4,5) ;
//   - perte de 5 % incluse : ce qu'on peut mettre dans l'assiette pour un temps = budget × 0,95 (« après perte ») ;
//   - un plat de menu est comparé (coût de sa version MENU, LUNCH pour le midi) au budget après perte de son temps (repère) ;
//   - un menu entier est HORS BUDGET quand son coût réel (plat le plus cher de chaque temps) dépasse le total des budgets après perte :
//     seuls un menu entier ou un plat de la carte sont inscrits « hors budget » (résumé et pastille de l'onglet) ;
//   - supplément payé par le client sur un plat de menu (« +5 € ») : il agrandit le budget du plat de ce qu'il rapporte au même
//     coefficient, après perte : supplément ÷ (1 + TVA) ÷ coefficient × (1 − perte) (5 € → 0,96 €) ; supplément conseillé = dépassement
//     du budget du temps × (1 + TVA) × coefficient ÷ (1 − perte), arrondi au demi-euro supérieur ;
//   - plat hors formule (vendu à part, ex. fromage à 14 €) : hors du budget du menu, vérifié comme un plat de la carte (prix ÷ coût) ;
//   - un plat de la carte : prix TTC conseillé = coût de sa version CARTE × coefficient × (1 + TVA), arrondi au demi-euro supérieur.
// Pastilles : vert = sous 90 % du plafond, ambre = entre 90 % et le plafond, rouge = au-dessus.
import type { FicheRecette, Menu } from './types';
import { clePlat, servicesAffiches, STATUTS_CARTE } from './menus';
import { nomSurFiche } from './allergenesMenus';
import { compareFr } from './texte';

export interface Regles {
  /** Prix de vente HT ÷ coût matière, au moins (4,5). */
  coefficient: number;
  /** TVA de la restauration (0,10). */
  tva: number;
  /** Perte incluse dans les budgets (0,05). */
  perte: number;
}
export const REGLES_DE_DEPART: Regles = { coefficient: 4.5, tva: 0.1, perte: 0.05 };

export interface TempsBudget { nom: string; budget: number }
/** Réglages d'un plat dans un menu (clé : id de la fiche recette, ou texte du plat libre). */
export interface OptionsPlat {
  /** Supplément TTC payé par le client (€). */
  supplement?: number;
  /** Plat vendu hors formule, à ce prix TTC (€) : il ne compte pas dans le budget du menu. */
  horsFormule?: number;
  /** Plat Yokitup choisi à la main (plat libre, ou fiche non reliée dans Config > Yokitup). */
  yokitup?: string;
}
export interface BudgetMenu {
  /** « soir5 », « soir3 », « midi ». */
  id: string;
  nom: string;
  /** Nom du menu du Hub d'où viennent les plats de chaque temps (« 5 temps », « 3 temps », « Lunch »). */
  menuHub: string;
  /** Version Yokitup comparée au budget : MENU le soir, LUNCH le midi. */
  version: string;
  prixTtc: number;
  temps: TempsBudget[];
  /** Suppléments, plats hors formule et recettes Yokitup choisies, par plat. */
  plats?: Record<string, OptionsPlat>;
}

/** Valeurs de la fiche « Budgets matière par menu » (modifiables dans l'onglet). */
export const BUDGETS_DE_DEPART: readonly BudgetMenu[] = [
  { id: 'soir5', nom: 'Menu soir 5 temps', menuHub: '5 temps', version: 'MENU', prixTtc: 75,
    temps: [{ nom: 'Temps 1', budget: 1.5 }, { nom: 'Temps 2', budget: 4 }, { nom: 'Temps 3', budget: 4 }, { nom: 'Temps 4', budget: 4 }, { nom: 'Temps 5', budget: 1.5 }] },
  { id: 'soir3', nom: 'Menu soir 3 temps', menuHub: '3 temps', version: 'MENU', prixTtc: 49,
    temps: [{ nom: 'Temps 1', budget: 2.5 }, { nom: 'Temps 2', budget: 5.5 }, { nom: 'Temps 3', budget: 1.5 }] },
  { id: 'midi', nom: 'Menu midi', menuHub: 'Lunch', version: 'LUNCH', prixTtc: 29,
    temps: [{ nom: 'Entrée', budget: 1.5 }, { nom: 'Plat', budget: 2.8 }, { nom: 'Dessert', budget: 1.5 }] },
];

/** Au-delà de cette part du plafond, la pastille passe à l'ambre (proche du plafond). */
export const SEUIL_PROCHE = 0.9;

const centimes = (n: number): number => Math.round(n * 100) / 100;
export const prixHt = (ttc: number, r: Regles): number => ttc / (1 + r.tva);
/** Coût matière maximal pour un prix de vente TTC. */
export const plafondMatiere = (ttc: number, r: Regles): number => prixHt(ttc, r) / r.coefficient;
export const apresPerte = (budget: number, r: Regles): number => budget * (1 - r.perte);
export const totalBudgets = (m: Pick<BudgetMenu, 'temps'>): number => m.temps.reduce((t, x) => t + x.budget, 0);
/** Coefficient obtenu : prix HT ÷ coût (null si le coût est nul). */
export const coefficient = (ttc: number, cout: number, r: Regles): number | null => (cout > 0 ? prixHt(ttc, r) / cout : null);

/** Budget matière qu'un supplément TTC ajoute à un plat, au même coefficient et après perte (5 € → 0,96 €). */
export const budgetSupplement = (supplement: number, r: Regles): number => apresPerte(supplement / (1 + r.tva) / r.coefficient, r);
/** Supplément TTC qui couvre un dépassement du budget (après perte), arrondi au demi-euro supérieur ; null sans dépassement. */
export function supplementConseille(depassement: number, r: Regles): number | null {
  if (depassement <= 0.004) return null;
  return Math.ceil(centimes(depassement / (1 - r.perte) * r.coefficient * (1 + r.tva)) * 2 - 1e-9) / 2;
}

/** Prix TTC conseillé d'un plat à la carte : coût × coefficient × (1 + TVA), arrondi au demi-euro supérieur. */
export function prixConseille(cout: number, r: Regles): { brut: number; arrondi: number } {
  const brut = cout * r.coefficient * (1 + r.tva);
  return { brut, arrondi: Math.ceil(centimes(brut) * 2 - 1e-9) / 2 };
}

export type Pastille = 'vert' | 'ambre' | 'rouge';
export function pastille(cout: number, plafond: number): Pastille {
  if (cout > plafond + 1e-9) return 'rouge';
  return cout > plafond * SEUIL_PROCHE + 1e-9 ? 'ambre' : 'vert';
}

// ── Recettes Yokitup avec leur coût ──
export interface RecetteRatio {
  id: string;
  nom: string;
  plat: string;
  version: string;
  etiquettes: string[];
  /** Coût en € HT d'une portion (null : pas encore lu ou rien de chiffrable). */
  cout: number | null;
  /** Ingrédients sans coût connu dans Yokitup (coût incomplet). */
  manquants: string[];
}

/** Ce qui empêche de vérifier un plat, et l'action à faire. */
export type Probleme = 'libre' | 'supprime' | 'nonRelie' | 'sansVersion' | 'sansCout';
export const ACTION: Record<Probleme, (version: string) => string> = {
  libre: () => 'Plat libre : le remplacer par sa fiche recette dans Menus',
  supprime: () => 'Fiche recette supprimée : corriger le menu dans Menus',
  nonRelie: () => 'Non relié à Yokitup : relier dans Config > Yokitup',
  sansVersion: v => `Pas de version ${v} dans Yokitup : la créer dans Yokitup`,
  sansCout: () => 'Coût introuvable dans Yokitup : vérifier les prix de ses produits',
};

/** Le même problème en quelques mots, écrit dans la ligne du plat (l'action complète est dans le résumé et au survol). */
export const PROBLEME_COURT: Record<Probleme, (version: string) => string> = {
  libre: () => 'plat libre', supprime: () => 'fiche supprimée', nonRelie: () => 'non relié à Yokitup',
  sansVersion: v => `pas de version ${v}`, sansCout: () => 'sans coût',
};

export interface PlatVerifie {
  /** Ancre de la ligne (liens du résumé). */
  ancre: string;
  /** Clé du plat dans le menu (id de fiche ou texte), pour ses réglages. */
  cle: string;
  nom: string;
  /** Nom court (fiche allergènes : nom court de la fiche, sinon jusqu'à la 1re virgule), pour la feuille imprimée. */
  court: string;
  /** Plat Yokitup relié (null : non relié). */
  plat: string | null;
  recette: RecetteRatio | null;
  probleme: Probleme | null;
  /** Coût Yokitup (null si inconnu). */
  cout: number | null;
  pastille: Pastille | null;
  /** Coût − budget du plat (négatif = marge). */
  ecart: number | null;
  /** Budget du plat après perte : celui du temps, plus ce que rapporte son supplément. */
  budget: number;
  /** Supplément TTC saisi (null : aucun). */
  supplement: number | null;
  /** Supplément conseillé pour couvrir le dépassement du budget du temps (null : pas de dépassement). */
  conseille: number | null;
  /** Prix hors formule (null : dans la formule). Le plat est alors vérifié comme à la carte. */
  horsFormule: number | null;
  /** Hors formule : prix HT ÷ coût. */
  coefficientHorsFormule: number | null;
}
export interface TempsVerifie extends TempsBudget { apresPerte: number; part: number; plats: PlatVerifie[] }
export interface MenuVerifie {
  budget: BudgetMenu;
  /** Menu du Hub trouvé (sinon aucun plat à vérifier). */
  menuTrouve: boolean;
  prixHt: number;
  plafond: number;
  total: number;
  /** Coefficient des budgets (prix HT ÷ total des budgets). */
  coefficient: number | null;
  /** Le total des budgets dépasse le plafond matière. */
  budgetsTropHauts: boolean;
  temps: TempsVerifie[];
  /** Coût réel du menu : le plat le plus cher de chaque temps (null si un temps n'a aucun coût). */
  coutReel: number | null;
  coefficientReel: number | null;
  /** Ancre de la section du menu (liens du résumé). */
  ancre: string;
  /** Total des budgets après perte : ce que le menu entier peut coûter. */
  totalApresPerte: number;
  /** Menu entier face à son budget (null si le coût réel est inconnu). */
  pastille: Pastille | null;
  /** Coût réel − total après perte (négatif = marge). */
  ecart: number | null;
}

const cle = (s: string): string => s.replace(/[Œœ]/g, 'oe').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
/** Recette d'un plat vendu à la carte ou hors formule : version CARTE, sinon sans version, sinon la première autre (AVEC PAIN…). */
const versionCarte = (recettes: readonly RecetteRatio[], plat: string): RecetteRatio | null =>
  recettes.filter(x => x.plat === plat && !HORS_CARTE.has(x.version)).sort((a, b) => rangCarte(a.version) - rangCarte(b.version) || a.version.localeCompare(b.version))[0] ?? null;
/** Version de recette d'un plat Yokitup (MENU, LUNCH…). */
const versionDe = (recettes: readonly RecetteRatio[], plat: string, version: string): RecetteRatio | null =>
  recettes.find(r => r.plat === plat && r.version === version) ?? null;

/** Vérifie un menu : ses temps (budget, après perte, part) et, sous chaque temps, les plats du menu du Hub avec leur coût Yokitup. */
export function verifierMenu(b: BudgetMenu, menus: readonly Menu[], frs: readonly FicheRecette[], recettes: readonly RecetteRatio[],
  liens: ReadonlyMap<string, string>, r: Regles): MenuVerifie {
  const menu = menus.find(m => cle(m.nom) === cle(b.menuHub));
  const services = menu ? servicesAffiches(menu) : [];
  const platDeFiche = new Map([...liens].map(([plat, fr]) => [fr, plat]));
  const total = totalBudgets(b);
  const temps: TempsVerifie[] = b.temps.map((t, i) => {
    const plafond = apresPerte(t.budget, r);
    const service = services.find(s => cle(s.nom) === cle(t.nom));
    const plats = (service?.plats ?? []).map((p, k): PlatVerifie => {
      const cleP = clePlat(p), o = b.plats?.[cleP] ?? {};
      const supplement = o.supplement && o.supplement > 0 ? o.supplement : null, horsFormule = o.horsFormule && o.horsFormule > 0 ? o.horsFormule : null;
      const budget = plafond + (supplement && !horsFormule ? budgetSupplement(supplement, r) : 0);
      const base = { ancre: `ratio-${b.id}-${i}-${k}`, cle: cleP, plat: null, recette: null, cout: null, pastille: null, ecart: null, budget, supplement, conseille: null, horsFormule, coefficientHorsFormule: null };
      const fr = 'frId' in p ? frs.find(f => f.id === p.frId) : undefined;
      const nom = 'texte' in p ? p.texte : fr?.nom ?? '(fiche supprimée)';
      const court = 'texte' in p ? nomSurFiche({ nom: p.texte }) : fr ? nomSurFiche(fr) : nom;
      const plat = o.yokitup ?? (fr ? platDeFiche.get(fr.id) ?? null : null);
      if (!plat) return { ...base, nom, court, probleme: 'texte' in p ? 'libre' : fr ? 'nonRelie' : 'supprime' };
      const recette = horsFormule ? versionDe(recettes, plat, b.version) ?? versionCarte(recettes, plat) : versionDe(recettes, plat, b.version);
      if (!recette) return { ...base, nom, court, plat, probleme: 'sansVersion' };
      if (recette.cout === null) return { ...base, nom, court, plat, recette, probleme: 'sansCout' };
      const cout = recette.cout;
      if (horsFormule) {
        return { ...base, nom, court, plat, recette, probleme: null, cout, pastille: pastille(cout, plafondMatiere(horsFormule, r)), coefficientHorsFormule: coefficient(horsFormule, cout, r) };
      }
      return { ...base, nom, court, plat, recette, probleme: null, cout, pastille: pastille(cout, budget), ecart: cout - budget, conseille: supplementConseille(cout - plafond, r) };
    });
    return { ...t, apresPerte: plafond, part: total > 0 ? t.budget / total : 0, plats };
  });
  // menu entier : le plat le plus cher de chaque temps, supplément déduit (ce que le client paie en plus couvre l'excédent), hors formule exclu
  const parTemps = temps.map(t => Math.max(...t.plats.filter(p => p.horsFormule === null).map(p => p.cout === null ? -Infinity : p.cout - (p.budget - t.apresPerte))));
  const coutReel = temps.length && parTemps.every(Number.isFinite) ? parTemps.reduce((a, c) => a + c, 0) : null;
  const plafond = plafondMatiere(b.prixTtc, r), totalApresPerte = apresPerte(total, r);
  return {
    budget: b, menuTrouve: !!menu, prixHt: prixHt(b.prixTtc, r), plafond, total,
    coefficient: coefficient(b.prixTtc, total, r), budgetsTropHauts: total > plafond + 0.005, temps,
    coutReel, coefficientReel: coutReel === null ? null : coefficient(b.prixTtc, coutReel, r),
    ancre: `ratio-${b.id}`, totalApresPerte,
    pastille: coutReel === null ? null : pastille(coutReel, totalApresPerte), ecart: coutReel === null ? null : coutReel - totalApresPerte,
  };
}

// ── Carte ──
const HORS_CARTE = new Set(['MENU', 'LUNCH', 'MENU ENFANT']);
const rangCarte = (v: string): number => (v === 'CARTE' ? 0 : v === '' ? 1 : 2);

/** Une recette par plat de la carte : étiquetée RECETTE CARTE (ou en version CARTE), hors versions Menu, Lunch et Menu enfant ;
 *  la version CARTE d'abord, puis sans version, puis la première des autres (1 PAX, AVEC PAIN…). */
export function recettesCarte(recettes: readonly RecetteRatio[]): RecetteRatio[] {
  const parPlat = new Map<string, RecetteRatio>();
  const candidates = recettes.filter(x => !HORS_CARTE.has(x.version) && (x.version === 'CARTE' || x.etiquettes.some(e => e.toUpperCase() === 'RECETTE CARTE')))
    .sort((a, b) => rangCarte(a.version) - rangCarte(b.version) || a.version.localeCompare(b.version));
  for (const x of candidates) if (!parPlat.has(x.plat)) parPlat.set(x.plat, x);
  return [...parPlat.values()].sort((a, b) => compareFr(a.plat, b.plat));
}

export interface LigneCarte {
  ancre: string;
  plat: string;
  recette: RecetteRatio;
  /** Fiche recette du Hub reliée, si elle existe. */
  fiche: string | null;
  /** Nom court affiché : nom court de la fiche reliée, sinon le nom Yokitup. */
  court: string;
  cout: number | null;
  conseille: { brut: number; arrondi: number } | null;
  prixReel: number | null;
  coefficientReel: number | null;
  pastille: Pastille | null;
  /** Prix réel − prix conseillé (négatif = vendu sous le prix conseillé). */
  ecartPrix: number | null;
}

/** Ancre d'un plat de la carte (lettres et chiffres seulement). */
export const ancreCarte = (plat: string): string => 'ratio-carte-' + cle(plat).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Fiche recette de la carte actuelle (statuts Carte, Partages, Lunch, comme la fiche allergènes) reliée à ce plat Yokitup, sinon null. */
const ficheALaCarte = (plat: string, liens: ReadonlyMap<string, string>, frs: readonly FicheRecette[]): FicheRecette | null => {
  const fr = frs.find(f => f.id === liens.get(plat));
  return fr && STATUTS_CARTE.includes(fr.statut) ? fr : null;
};

/** Carte : seulement les plats de la carte actuelle (plat Yokitup relié à une fiche Carte, Partages ou Lunch). */
export function verifierCarte(recettes: readonly RecetteRatio[], prix: ReadonlyMap<string, number>, liens: ReadonlyMap<string, string>,
  frs: readonly FicheRecette[], r: Regles): LigneCarte[] {
  return recettesCarte(recettes).filter(rec => ficheALaCarte(rec.plat, liens, frs)).map((rec): LigneCarte => {
    const cout = rec.cout, prixReel = prix.get(rec.plat) ?? null;
    const coef = cout !== null && prixReel !== null ? coefficient(prixReel, cout, r) : null;
    return {
      ancre: ancreCarte(rec.plat), plat: rec.plat, recette: rec,
      fiche: ficheALaCarte(rec.plat, liens, frs)?.nom ?? null,
      court: (f => (f ? nomSurFiche(f) : rec.plat))(ficheALaCarte(rec.plat, liens, frs)),
      cout, conseille: cout !== null ? prixConseille(cout, r) : null, prixReel, coefficientReel: coef,
      pastille: cout !== null && prixReel !== null ? pastille(cout, plafondMatiere(prixReel, r)) : null,
      ecartPrix: cout !== null && prixReel !== null ? prixReel - prixConseille(cout, r).arrondi : null,
    };
  }).sort((a, b) => compareFr(a.court, b.court));
}

/** Recettes CARTE de Yokitup reliées à aucune fiche recette : nouveau plat à relier (Config > Yokitup) s'il est à la carte.
 *  Celles reliées à une fiche hors carte (Best of, archive) sont des plats retirés : pas signalées. */
export const carteARelier = (recettes: readonly RecetteRatio[], liens: ReadonlyMap<string, string>): RecetteRatio[] =>
  recettesCarte(recettes).filter(rec => !liens.has(rec.plat));

/** Recettes MENU ou LUNCH de Yokitup qu'aucun temps des menus vérifiés n'utilise : à ranger (relier la fiche, l'ajouter au menu). */
export function recettesARanger(recettes: readonly RecetteRatio[], verifies: readonly MenuVerifie[], liens: ReadonlyMap<string, string>): { recette: RecetteRatio; relie: boolean }[] {
  const utilisees = new Set(verifies.flatMap(m => m.temps.flatMap(t => t.plats.map(p => p.recette?.id))).filter(Boolean));
  const versions = new Set(verifies.map(m => m.budget.version));
  return recettes.filter(x => versions.has(x.version) && !utilisees.has(x.id))
    .map(recette => ({ recette, relie: liens.has(recette.plat) }))
    .sort((a, b) => compareFr(a.recette.nom, b.recette.nom));
}

// ── Résumé des alertes ──
export interface Renvoi { ancre: string; nom: string; ou: string; menu?: true }
export interface Resume {
  /** Menus entiers, plats de la carte et plats hors formule au-dessus de leur budget (un plat de menu seul n'y figure pas). */
  horsBudget: Renvoi[];
  proches: Renvoi[];
  sansPrix: Renvoi[];
  aCorriger: Renvoi[];
  /** Menus dont le total des budgets dépasse le plafond matière. */
  budgetsTropHauts: string[];
}

export function resume(menus: readonly MenuVerifie[], carte: readonly LigneCarte[]): Resume {
  const r: Resume = { horsBudget: [], proches: [], sansPrix: [], aCorriger: [], budgetsTropHauts: menus.filter(m => m.budgetsTropHauts).map(m => m.budget.nom) };
  for (const m of menus) {
    if (m.pastille && m.coutReel !== null && m.pastille !== 'vert') {
      const renvoi = { ancre: m.ancre, nom: m.budget.nom, ou: ecartEuros(m.ecart ?? 0), menu: true as const };
      (m.pastille === 'rouge' ? r.horsBudget : r.proches).push(renvoi);
    }
    for (const t of m.temps) for (const p of t.plats) {
      if (p.probleme) r.aCorriger.push({ ancre: p.ancre, nom: p.court, ou: `${m.budget.nom} · ${t.nom}` });
      // plat hors formule : vérifié comme à la carte, il compte comme un plat
      if (p.horsFormule !== null && p.pastille && p.pastille !== 'vert' && p.coefficientHorsFormule !== null) {
        (p.pastille === 'rouge' ? r.horsBudget : r.proches).push({ ancre: p.ancre, nom: p.court, ou: `hors formule · coef. ${coef(p.coefficientHorsFormule)}` });
      }
    }
  }
  for (const l of carte) {
    const renvoi = { ancre: l.ancre, nom: l.court, ou: l.pastille && l.coefficientReel !== null ? `carte · coef. ${coef(l.coefficientReel)}` : 'carte' };
    if (l.pastille === 'rouge') r.horsBudget.push(renvoi);
    else if (l.pastille === 'ambre') r.proches.push(renvoi);
    if (l.cout === null) r.aCorriger.push(renvoi);
    else if (l.prixReel === null) r.sansPrix.push(renvoi);
  }
  return r;
}

/** Menus entiers et plats de la carte hors budget, pour la pastille rouge de l'onglet Ratio visible partout dans le Hub. */
export function nbHorsBudget(budgets: readonly BudgetMenu[], menus: readonly Menu[], frs: readonly FicheRecette[], recettes: readonly RecetteRatio[],
  liens: ReadonlyMap<string, string>, prix: ReadonlyMap<string, number>, r: Regles): number {
  return resume(budgets.map(b => verifierMenu(b, menus, frs, recettes, liens, r)), verifierCarte(recettes, prix, liens, frs, r)).horsBudget.length;
}

// ── Affichage ──
const fmt = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 15.1 → « 15,10 € » */
export const euros = (n: number): string => `${fmt.format(n)} €`.replace(/[\u202f\u00a0]/g, ' ');
/** Écart signé : « +0,42 € », « −0,30 € ». */
export const ecartEuros = (n: number): string => (n > 0.004 ? '+' : n < -0.004 ? '−' : '') + euros(Math.abs(n));
/** 4.545 → « 4,55 » */
export const coef = (n: number): string => fmt.format(n);
/** 0.2667 → « 27 % » */
export const pourcent = (n: number): string => `${Math.round(n * 100)} %`;

/** Saisie d'un montant (« 17,5 », « 17.50 € ») → nombre positif, ou null si invalide. */
export function lireMontant(s: string): number | null {
  const t = s.replace(/€|\s/g, '').replace(',', '.');
  if (!t || !/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n < 100000 ? Math.round(n * 100) / 100 : null;
}
