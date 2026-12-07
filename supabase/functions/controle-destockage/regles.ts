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

export type LigneVente = { produitId: string; produit: string; quantite: number; quantiteBase: number; ht: number; ttc: number; cout: number };
export type VenteJour = { date: string; encaisseTtc: number; encaisseHt: number; enCours: boolean; lignes: LigneVente[] };
export type Touche = { id: string; nom: string; type: 'item' | 'combo' | 'modifier'; relie: boolean; produitId: string | null };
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
    out.push({ id, nom: texte(t.remote_name), type, relie: reliees.has(id), produitId });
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

// ── Urgences du matin ──
export const SEUIL_ECART_TTC = 5;
export type Urgence = { genre: 'touche' | 'ecart' | 'cout'; empreinte: string; titre: string; detail: string; montant: number | null; lienYokitup: string | null };

const PRODUIT_URL = 'https://stock.yokitup.com/products/';
export const montant = (n: number): string => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const jourFr = (date: string): string => new Date(date + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

export function urgencesDuMatin(v: VenteJour, nouvelles: readonly Touche[], medianeEcart: number | null): Urgence[] {
  const out: Urgence[] = [];
  const { ecartTtc } = ecartDuJour(v);
  if (ecartTtc > SEUIL_ECART_TTC) out.push({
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
  for (const l of coutSuperieurPrix(v).seul) out.push({
    genre: 'cout', empreinte: 'cout:' + l.produitId, montant: arrondi(l.cout - l.ht), lienYokitup: PRODUIT_URL + l.produitId,
    titre: `Coût supérieur au prix : ${l.produit || l.produitId}`,
    detail: `${l.quantite} vendu(s) ${montant(l.ht)} HT pour ${montant(l.cout)} de coût (${l.quantiteBase} sorti du stock) : vérifier la quantité associée à la touche.`,
  });
  return out.sort((a, b) => (b.montant ?? 0) - (a.montant ?? 0));
}

export const aEnvoyer = (urgences: readonly Urgence[], dejaEnvoyees: ReadonlySet<string>): Urgence[] => urgences.filter(u => !dejaEnvoyees.has(u.empreinte));

/** 8 h UTC : la vente de la veille peut manquer ou être en cours d'import → attendre le rattrapage de 11 h UTC. */
export function decisionDuJour(vente: VenteJour | null, heureUtc: number): 'traiter' | 'attendre' | 'aucune-vente' {
  if (vente && !vente.enCours) return 'traiter';
  return heureUtc >= 11 ? 'aucune-vente' : 'attendre';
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
