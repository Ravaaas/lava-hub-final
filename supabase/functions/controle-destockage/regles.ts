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
