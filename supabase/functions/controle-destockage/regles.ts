// Règles du contrôle du déstockage caisse → Yokitup (fonction « controle-destockage »).
// Module pur, sans accès réseau ni base : importé par index.ts et testé par app/src/domain/controleDestockage.test.ts.
//
// Forme des réponses REST de Yokitup (en-tête Yokitup-Version 2026-06-01), relevée par la sonde le 7 déc. 2026 :
//   /pos_orders?date_from=J&date_to=J      une vente par jour : id, date, amount_including_tax, amount_excluding_tax, cost,
//                                          processing (true = import en cours). Montants en CENTIMES, en chaînes (« 1234150 »).
//   /pos_order_items?pos_order_ids=<id>    lignes reliées seulement : product_id, quantity, base_quantity, amount_*, cost (centimes).
//   /pos_products?pos_integration_ids=X    touches : id, type (item | combo | modifier), remote_name, product_id. Pas de mapping_type :
//                                          « reliée » = présente dans la même liste avec &mapped_only=true ; une touche « ignorée »
//                                          ne se distingue pas d'une touche sans lien.
//   /products                              noms des produits (name) : ni les lignes ni les touches ne les donnent.
//
// L'Addition (rapport « Activité > Analyse des ventes », relevé le 8 déc. 2026) : POST reporting-pos.laddition.com/api/
//   salesAnalysis/getSalesData (liste des produits du jour) puis getFilteredSalesData : une ligne par produit, vendeur et
//   semaine : id_product (= remote_id de la touche Yokitup), name, type_id (201 = menu, dont le prix est déjà réparti dans
//   ses plats ; 302 = commentaire à la demande), aggregates.quantity, aggregates.product_amount_ivat (euros TTC).
//   Les lignes portent aussi le nom du vendeur : jamais lu ni gardé.

export type LigneVente = { produitId: string; produit: string; quantite: number; quantiteBase: number; ht: number; ttc: number; cout: number };
export type VenteJour = { date: string; encaisseTtc: number; encaisseHt: number; enCours: boolean; lignes: LigneVente[] };
export type Touche = { id: string; nom: string; type: 'item' | 'combo' | 'modifier'; relie: boolean; produitId: string | null; remoteId: string };
export type ToucheVue = { id: string; relie: boolean };

type Brut = Record<string, unknown>;
const objet = (v: unknown): Brut | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Brut) : null);
const texte = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const nombre = (v: unknown): number => { const n = Number(texte(v)); return Number.isFinite(n) ? n : 0; };
/** Centimes (chaîne) → euros arrondis au centime. */
const euros = (v: unknown): number => arrondi(nombre(v) / 100);
export const arrondi = (n: number): number => Math.round(n * 100) / 100;

export function lireVente(vente: unknown, lignes: readonly unknown[], noms: ReadonlyMap<string, string>, date: string): VenteJour | null {
  const v = objet(vente);
  if (!v || texte(v.date) !== date) return null;
  const out: LigneVente[] = [];
  for (const brut of lignes) {
    const l = objet(brut);
    const produitId = l ? texte(l.product_id) : '';
    if (!l || !produitId) continue;
    out.push({ produitId, produit: noms.get(produitId) ?? '', quantite: nombre(l.quantity), quantiteBase: nombre(l.base_quantity),
      ht: euros(l.amount_excluding_tax), ttc: euros(l.amount_including_tax), cout: euros(l.cost) });
  }
  return { date, encaisseTtc: euros(v.amount_including_tax), encaisseHt: euros(v.amount_excluding_tax), enCours: v.processing === true, lignes: out };
}

export function lireTouches(brut: readonly unknown[], reliees: ReadonlySet<string>): Touche[] {
  const out: Touche[] = [];
  for (const b of brut) {
    const t = objet(b);
    const id = t ? texte(t.id) : '';
    if (!t || !id) continue;
    const type = t.type === 'combo' || t.type === 'modifier' ? t.type : 'item';
    const produitId = texte(t.product_id) || null;
    out.push({ id, nom: texte(t.remote_name), type, relie: reliees.has(id), produitId, remoteId: texte(t.remote_id) });
  }
  return out;
}

export function ecartDuJour(v: VenteJour): { relieTtc: number; ecartTtc: number } {
  const relieTtc = arrondi(v.lignes.reduce((s, l) => s + l.ttc, 0));
  return { relieTtc, ecartTtc: arrondi(v.encaisseTtc - relieTtc) };
}

export function mediane(valeurs: readonly number[]): number | null {
  if (!valeurs.length) return null;
  const t = [...valeurs].sort((a, b) => a - b), m = Math.floor(t.length / 2);
  return t.length % 2 ? t[m]! : arrondi((t[m - 1]! + t[m]!) / 2);
}

/** Plat vendu dans un menu ou une formule : la caisse y répartit le prix du menu, la comparaison coût/prix n'a pas de sens. */
export const estPlatDeMenu = (nomProduit: string): boolean => /\((MENU|LUNCH|1PAX)\)/i.test(nomProduit);

export function coutSuperieurPrix(v: VenteJour): { menu: LigneVente[]; seul: LigneVente[] } {
  const trop = v.lignes.filter(l => l.ht > 0 && l.cout > l.ht);
  return { menu: trop.filter(l => estPlatDeMenu(l.produit)), seul: trop.filter(l => !estPlatDeMenu(l.produit)) };
}

export const coutNul = (v: VenteJour): LigneVente[] => v.lignes.filter(l => l.ht > 0 && l.cout === 0);

/** Touches à signaler : items sans lien, nouvelles ou qui viennent de perdre leur lien. Rien au premier passage. */
export function nouvellesTouches(vues: readonly ToucheVue[], catalogue: readonly Touche[], premierPassage: boolean): Touche[] {
  if (premierPassage) return [];
  const avant = new Map(vues.map(t => [t.id, t.relie]));
  return catalogue.filter(t => t.type === 'item' && !t.relie && (!avant.has(t.id) || avant.get(t.id) === true));
}

// ── Ventes de L'Addition : le détail que Yokitup n'a pas (il ne reçoit que les ventes des touches reliées) ──
export type VenteCaisse = { id: string; nom: string; quantite: number; ttc: number; horsMenu: number };   // horsMenu : quantité vendue seule, pas dans un menu
const TYPES_HORS_STOCK = new Set([201, 302]);   // menus (prix réparti dans leurs plats), commentaires à la demande

/** Ventes du jour par produit (identifiant de la caisse), sans menus, commentaires ni nom du vendeur. */
export function lireVentesCaisse(lignes: readonly unknown[]): VenteCaisse[] {
  const m = new Map<string, VenteCaisse>();
  for (const brut of lignes) {
    const l = objet(brut), a = l ? objet(l.aggregates) : null;
    const id = l ? texte(l.id_product) : '';
    if (!l || !a || !id || id === '0' || TYPES_HORS_STOCK.has(Number(l.type_id))) continue;
    const prec = m.get(id);
    const q = nombre(a.quantity), quantite = (prec?.quantite ?? 0) + q, ttc = arrondi((prec?.ttc ?? 0) + nombre(a.product_amount_ivat));
    const horsMenu = (prec?.horsMenu ?? 0) + (texte(l.menu_name) ? 0 : q);
    m.set(id, { id, nom: prec?.nom || texte(l.name_wo_menu) || texte(l.name), quantite, ttc, horsMenu });
  }
  return [...m.values()];
}
/** Produits vendus dont la touche n'est reliée à aucun produit Yokitup (`reliees` : remote_id des touches reliées).
 *  Pas les touches à 0 € : carafe d'eau, messages pour la cuisine (« Stop dessert »), rien de stocké.
 *  Pas les touches masquées (`masques`, genre « masque » en base : Be water), retirées des emails et du total. */
export const venduesSansLien = (ventes: readonly VenteCaisse[], reliees: ReadonlySet<string>, masques: ReadonlySet<string> = new Set()): VenteCaisse[] =>
  ventes.filter(v => v.quantite > 0 && v.ttc > 0 && !reliees.has(v.id) && !masques.has(v.id)).sort((a, b) => b.ttc - a.ttc);

/** Produits Yokitup vendus ce jour-là uniquement dans des menus (d'après L'Addition) : la caisse leur donne une part du prix
 *  du menu, la comparer à leur coût n'a pas de sens (ex. : « Salé 4 - 75 », risotto du menu dégustation, 1,15 €). */
export function produitsEnMenuSeulement(ventes: readonly VenteCaisse[], touches: readonly Touche[]): Set<string> {
  const parTouche = new Map(ventes.map(v => [v.id, v]));
  const vendus = new Map<string, { quantite: number; horsMenu: number }>();
  for (const t of touches) {
    const v = t.relie && t.produitId ? parTouche.get(t.remoteId) : undefined;
    if (!v || !t.produitId) continue;
    const a = vendus.get(t.produitId) ?? { quantite: 0, horsMenu: 0 };
    vendus.set(t.produitId, { quantite: a.quantite + v.quantite, horsMenu: a.horsMenu + v.horsMenu });
  }
  return new Set([...vendus].filter(([, x]) => x.quantite > 0 && x.horsMenu === 0).map(([id]) => id));
}

// ── Urgences du matin ──
export const SEUIL_ECART_TTC = 5;
export type Urgence = { genre: 'touche' | 'ecart' | 'cout' | 'vendu'; empreinte: string; titre: string; detail: string; montant: number | null; lienYokitup: string | null };

const PRODUIT_URL = 'https://stock.yokitup.com/products/';
export const montant = (n: number): string => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const jourFr = (date: string): string => new Date(date + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** `sansLien` : produits vendus sans lien d'après L'Addition (une urgence chacun, une seule fois) ; null si L'Addition
 *  n'a pas pu être lue : alors le montant global d'après Yokitup, au-delà de 5 €.
 *  `enMenu` : produits vendus seulement dans des menus ce jour-là (pas d'alerte « coût supérieur au prix »). */
export function urgencesDuMatin(v: VenteJour, nouvelles: readonly Touche[], medianeEcart: number | null, sansLien: readonly VenteCaisse[] | null = null,
  enMenu: ReadonlySet<string> = new Set()): Urgence[] {
  const out: Urgence[] = [];
  const { ecartTtc } = ecartDuJour(v);
  for (const s of sansLien ?? []) out.push({
    genre: 'vendu', empreinte: 'vendu:' + s.id, montant: s.ttc, lienYokitup: null,
    titre: `Vendu sans déstockage : ${s.nom}`,
    detail: `${s.quantite} vendu${s.quantite > 1 ? 's' : ''} le ${jourFr(v.date)} pour ${montant(s.ttc)} TTC : la touche de la caisse n'est reliée à aucun produit Yokitup. La relier, ou la marquer ignorée si rien n'est stocké.`,
  });
  if (sansLien === null && ecartTtc > SEUIL_ECART_TTC) out.push({
    genre: 'ecart', empreinte: 'ecart:' + v.date, montant: ecartTtc, lienYokitup: null,
    titre: `${montant(ecartTtc)} vendus sans déstockage le ${jourFr(v.date)}`,
    detail: `Encaissé ${montant(v.encaisseTtc)} TTC, dont ${montant(arrondi(v.encaisseTtc - ecartTtc))} sortis du stock.`
      + (medianeEcart !== null ? ` Normale des 28 derniers jours : ${montant(medianeEcart)}.` : ''),
  });
  for (const t of nouvelles) out.push({
    genre: 'touche', empreinte: 'touche:' + t.id, montant: null, lienYokitup: null,
    titre: `Nouvelle touche à relier dans Yokitup : ${t.nom}`,
    detail: 'Touche de la caisse sans produit Yokitup : ses ventes ne sortent rien du stock. À relier à un produit (ou à marquer ignorée si elle ne vend rien de stocké).',
  });
  for (const l of coutSuperieurPrix(v).seul.filter(x => !enMenu.has(x.produitId))) out.push({
    genre: 'cout', empreinte: 'cout:' + l.produitId, montant: arrondi(l.cout - l.ht), lienYokitup: PRODUIT_URL + l.produitId,
    titre: `Coût supérieur au prix : ${l.produit || l.produitId}`,
    // Pas de quantité brute (« 1000 ») : Yokitup n'en donne pas l'unité (ml, g, pièce…), seul le coût sorti est parlant.
    detail: `${l.quantite} vendu${l.quantite > 1 ? 's' : ''} à ${montant(l.ht)} HT, mais ${montant(l.cout)} sortis du stock : vérifier la quantité associée à la touche dans Yokitup.`,
  });
  return out.sort((a, b) => (b.montant ?? 0) - (a.montant ?? 0));
}

export const aEnvoyer = (urgences: readonly Urgence[], dejaEnvoyees: ReadonlySet<string>): Urgence[] => urgences.filter(u => !dejaEnvoyees.has(u.empreinte));

/** 8 h UTC : la vente de la veille peut manquer ou être en cours d'import → attendre le rattrapage de 11 h UTC. */
export function decisionDuJour(vente: VenteJour | null, heureUtc: number): 'traiter' | 'attendre' | 'aucune-vente' {
  if (vente && !vente.enCours) return 'traiter';
  return heureUtc >= 11 ? 'aucune-vente' : 'attendre';
}

// ── Relecture : lecture complète d'une table, jour « non lu », touches récentes ──
/** Lit une table par pages de `taille` lignes (l'API Supabase s'arrête à 1 000 par requête) jusqu'à une page incomplète. */
export async function toutesLesPages<T>(page: (de: number, a: number) => Promise<T[]>, taille = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += taille) {
    const lot = await page(de, de + taille - 1);
    out.push(...lot);
    if (lot.length < taille) return out;
  }
}
/** Après une erreur : noter le jour « non lu » seulement au rattrapage, et s'il n'a été ni noté dans ce passage ni déjà traité. */
export const noterNonLu = (heureUtc: number, statutAvant: string | null, noteCePassage: boolean): boolean =>
  heureUtc >= 11 && !noteCePassage && statutAvant !== 'traite' && statutAvant !== 'aucune-vente';
/** Touches sans lien vues après le premier passage (plus de 10 min après la toute première vue), les plus récentes d'abord. */
export function touchesRecentes(sansLien: readonly Touche[], premieresVues: ReadonlyMap<string, string>, max = Infinity): Touche[] {
  const temps = [...premieresVues.values()].map(d => new Date(d).getTime()).filter(Number.isFinite);
  if (!temps.length) return [];
  const limite = Math.min(...temps) + 10 * 60 * 1000;
  const t = (id: string) => new Date(premieresVues.get(id) ?? '').getTime();
  return sansLien.filter(x => t(x.id) > limite).sort((a, b) => t(b.id) - t(a.id)).slice(0, max);
}

// ── Dates (jours calendaires AAAA-MM-JJ) ──
export const jourParis = (d: Date): string => d.toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
export function ajouterJours(date: string, n: number): string {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const lundi = (date: string): string => ajouterJours(date, -((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7));
export function numeroSemaine(date: string): number {
  const jeudi = new Date(ajouterJours(lundi(date), 3) + 'T12:00:00Z');
  const debut = new Date(Date.UTC(jeudi.getUTCFullYear(), 0, 1, 12));
  return 1 + Math.floor((jeudi.getTime() - debut.getTime()) / 86400000 / 7);
}

// ── Liste du lundi ──
export const MAX_TOUCHES_LISTEES = 30;
export type Hebdo = {
  semaine: number; du: string; au: string;
  jours: { date: string; encaisseTtc: number | null; ecartTtc: number | null }[];
  ecartTotal: number; partCa: number | null;
  touchesSansLien: Touche[]; autresTouches: number;
  coutNul: LigneVente[]; menuCoutSuperieur: LigneVente[]; urgencesOuvertes: Urgence[];
};

/** Lignes de plusieurs jours regroupées par produit (quantités, montants et coûts additionnés). */
function parProduit(lignes: readonly LigneVente[]): LigneVente[] {
  const m = new Map<string, LigneVente>();
  for (const l of lignes) {
    const a = m.get(l.produitId);
    m.set(l.produitId, a ? { ...a, quantite: a.quantite + l.quantite, quantiteBase: a.quantiteBase + l.quantiteBase, ht: arrondi(a.ht + l.ht), ttc: arrondi(a.ttc + l.ttc), cout: arrondi(a.cout + l.cout) } : { ...l });
  }
  return [...m.values()];
}

export function listeHebdo(jours: readonly { date: string; vente: VenteJour | null }[], recentes: readonly Touche[], anciennes: number, urgencesOuvertes: readonly Urgence[]): Hebdo {
  const ventes = jours.map(j => j.vente).filter((v): v is VenteJour => !!v);
  const lignes = jours.map(j => ({ date: j.date, encaisseTtc: j.vente?.encaisseTtc ?? null, ecartTtc: j.vente ? ecartDuJour(j.vente).ecartTtc : null }));
  const ecartTotal = arrondi(lignes.reduce((s, j) => s + (j.ecartTtc ?? 0), 0));
  const ca = ventes.reduce((s, v) => s + v.encaisseTtc, 0);
  const toutes = ventes.flatMap(v => v.lignes);
  const du = jours[0]?.date ?? '', au = jours[jours.length - 1]?.date ?? '';
  return {
    semaine: du ? numeroSemaine(du) : 0, du, au, jours: lignes, ecartTotal, partCa: ca > 0 ? ecartTotal / ca : null,
    touchesSansLien: recentes.slice(0, MAX_TOUCHES_LISTEES), autresTouches: Math.max(recentes.length - MAX_TOUCHES_LISTEES, 0) + anciennes,
    coutNul: parProduit(toutes).filter(l => l.ht > 0 && l.cout === 0),
    menuCoutSuperieur: parProduit(toutes.filter(l => estPlatDeMenu(l.produit))).filter(l => l.ht > 0 && l.cout > l.ht),
    urgencesOuvertes: [...urgencesOuvertes],
  };
}

// ── Emails ──
// Sujet court et SANS ACCENTS : un sujet accentué est mal découpé par l'envoi SMTP et casse l'email (voir docs/FONCTIONS.md).
export const sujetMatin = (n: number, date: string): string => `LAVA - Destockage : ${n} urgence${n > 1 ? 's' : ''} (${date.slice(8, 10)}/${date.slice(5, 7)})`;
export const sujetHebdo = (semaine: number): string => `LAVA - Destockage semaine ${semaine}`;

// Couleurs et police des emails du Hub (les mêmes que allergenes-menus)
const RED = '#B5433C', INK = '#221818', MUTE = '#6B5C5C';
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;";
const esc = (t: unknown): string => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const IGNOREES = 'Ce montant inclut les ventes des touches marquées ignorées dans Yokitup (Yokitup ne les distingue pas).';

function cadre(sur: string, titre: string, corps: string, essai: boolean): string {
  return `<div style="${FONT}background:#f5f5f7;padding:16px 6px"><div style="max-width:760px;margin:0 auto;background:#fff;border-radius:16px;padding:24px 22px;color:${INK}">`
    + `<div style="font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${RED}">${essai ? 'ESSAI · ' : ''}${esc(sur)}</div>`
    + `<div style="font-size:22px;font-weight:700;margin-top:4px">${esc(titre)}</div>`
    + `<div style="height:2px;background:${RED};margin:14px 0 4px"></div>${corps}`
    + `<div style="margin-top:18px;font-size:12px;color:${MUTE}">LAVA Hub Cuisine · contrôle du déstockage, chaque matin d'après Yokitup${essai ? ' · envoi d\'essai, rien n\'est retenu' : ''}</div></div></div>`;
}
const section = (titre: string, html: string): string =>
  `<div style="margin-top:16px"><div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:${RED}">${esc(titre)}</div>${html}</div>`;
const lien = (url: string | null): string => (url ? ` <a href="${esc(url)}" style="color:${RED}">Ouvrir dans Yokitup</a>` : '');

/** Jour sans vente reçue par Yokitup (fermeture, ou import pas arrivé) : seules les nouvelles touches peuvent être signalées. */
export const venteVide = (date: string): VenteJour => ({ date, encaisseTtc: 0, encaisseHt: 0, enCours: false, lignes: [] });
const estVide = (v: VenteJour): boolean => v.encaisseTtc === 0 && !v.lignes.length;

export type Caisse = { sansLien: readonly VenteCaisse[]; dejaSignales: readonly VenteCaisse[] };
const listeVentes = (ventes: readonly VenteCaisse[]): string =>
  `<ul style="margin:6px 0 0;padding-left:20px;font-size:14px;line-height:1.5;color:${MUTE}">${ventes.map(s =>
    `<li>${esc(s.nom)} : ${s.quantite} vendu${s.quantite > 1 ? 's' : ''}, ${montant(s.ttc)}</li>`).join('')}</ul>`;

/** Email du matin d'après L'Addition : total vendu sans lien en tête, une section par urgence, les produits déjà signalés en gris. */
function emailCaisseHtml(v: VenteJour, c: Caisse, urgences: readonly Urgence[], essai: boolean): string {
  const total = arrondi(c.sansLien.reduce((t, s) => t + s.ttc, 0));
  const tete = total > 0 ? `${montant(total)} vendus sans déstockage le ${jourFr(v.date)}` : `Tout ce qui a été vendu le ${jourFr(v.date)} est relié à Yokitup`;
  let corps = `<div style="font-size:14px;color:${MUTE};margin-top:8px">Détail des produits d'après L'Addition.</div>`;
  for (const u of urgences.filter(x => x.genre !== 'ecart')) {
    corps += `<div style="margin-top:14px;font-size:15px"><b>${esc(u.titre)}</b>${u.montant !== null ? ` — ${montant(u.montant)}` : ''}</div>`
      + `<div style="font-size:13px;color:${MUTE}">${esc(u.detail)}${lien(u.lienYokitup)}</div>`;
  }
  if (c.dejaSignales.length) corps += section('Déjà signalés, toujours sans lien', listeVentes(c.dejaSignales)
    + `<div style="font-size:13px;color:${MUTE};margin-top:4px">Normal pour une touche marquée ignorée dans Yokitup (thé…).</div>`);
  return cadre('Contrôle du déstockage', tete, corps, essai);
}

/** Email du matin. `caisse` : détail de L'Addition (null : L'Addition n'a pas pu être lue, montant d'après Yokitup seul).
 *  `pistes` (sans L'Addition) : touches sans lien les plus récentes, listées sous l'écart pour chercher la coupable. */
export function emailMatinHtml(v: VenteJour, medianeEcart: number | null, urgences: readonly Urgence[], essai: boolean, pistes: readonly Touche[] = [], caisse?: Caisse | null): string {
  if (caisse) return emailCaisseHtml(v, caisse, urgences, essai);
  const { ecartTtc } = ecartDuJour(v);
  const tete = estVide(v) ? `Aucune vente reçue par Yokitup le ${jourFr(v.date)}`
    : `${montant(ecartTtc)} vendus sans déstockage le ${jourFr(v.date)}${medianeEcart !== null ? ` (normale : ${montant(medianeEcart)})` : ''}`;
  let corps = estVide(v) ? '' : `<div style="font-size:14px;color:${MUTE};margin-top:8px">${IGNOREES}</div>`;
  if (caisse === null) corps += `<div style="font-size:13px;color:${MUTE};margin-top:6px">L'Addition n'a pas pu être lue : montant d'après Yokitup seul, sans le détail des produits.</div>`;
  if (pistes.length && urgences.some(x => x.genre === 'ecart')) {
    corps += section('Touches sans lien les plus récentes (piste pour l\'écart)',
      `<ul style="margin:6px 0 0;padding-left:20px;font-size:14px;line-height:1.5">${pistes.map(t => `<li>${esc(t.nom)}</li>`).join('')}</ul>`);
  }
  for (const u of urgences.filter(x => x.genre !== 'ecart')) {
    corps += `<div style="margin-top:14px;font-size:15px"><b>${esc(u.titre)}</b>${u.montant !== null ? ` — ${montant(u.montant)}` : ''}</div>`
      + `<div style="font-size:13px;color:${MUTE}">${esc(u.detail)}${lien(u.lienYokitup)}</div>`;
  }
  return cadre('Contrôle du déstockage', tete, corps, essai);
}

const tableau = (lignes: readonly LigneVente[]): string =>
  `<ul style="margin:6px 0 0;padding-left:20px;font-size:14px;line-height:1.5">${lignes.map(l =>
    `<li>${esc(l.produit || l.produitId)} : ${l.quantite} vendu(s), ${montant(l.ht)} HT, coût ${montant(l.cout)}${lien(PRODUIT_URL + l.produitId)}</li>`).join('')}</ul>`;

export function emailHebdoHtml(h: Hebdo, essai: boolean): string {
  const tete = `${montant(h.ecartTotal)} vendus sans déstockage du ${jourFr(h.du)} au ${jourFr(h.au)}`;
  let corps = `<div style="font-size:14px;color:${MUTE};margin-top:8px">${h.partCa !== null ? `Soit ${(h.partCa * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} % de l'encaissé. ` : ''}${IGNOREES}</div>`;
  corps += section('Jour par jour', `<ul style="margin:6px 0 0;padding-left:20px;font-size:14px;line-height:1.5">${h.jours.map(j =>
    `<li>${esc(jourFr(j.date))} : ${j.ecartTtc === null || j.encaisseTtc === null ? 'aucune vente reçue par Yokitup' : `${montant(j.ecartTtc)} sur ${montant(j.encaisseTtc)} encaissés`}</li>`).join('')}</ul>`);
  if (h.urgencesOuvertes.length) corps += section('Urgences toujours ouvertes', `<ul style="margin:6px 0 0;padding-left:20px;font-size:14px;line-height:1.5">${h.urgencesOuvertes.map(u => `<li>${esc(u.titre)}${lien(u.lienYokitup)}</li>`).join('')}</ul>`);
  if (h.touchesSansLien.length || h.autresTouches) corps += section('Touches sans lien', `<ul style="margin:6px 0 0;padding-left:20px;font-size:14px;line-height:1.5">${h.touchesSansLien.map(t => `<li>${esc(t.nom)}</li>`).join('')}</ul>`
    + (h.autresTouches ? `<div style="font-size:13px;color:${MUTE};margin-top:4px">et ${h.autresTouches} autres touches sans lien (plus anciennes, ou marquées ignorées).</div>` : ''));
  if (h.coutNul.length) corps += section('Sortis du stock à coût 0 €', tableau(h.coutNul));
  if (h.menuCoutSuperieur.length) corps += section('Plats de menu : coût supérieur à leur part du prix', tableau(h.menuCoutSuperieur));
  return cadre(`Contrôle du déstockage · semaine ${h.semaine}`, tete, corps, essai);
}
