// Allergènes des produits Yokitup, sous-recettes comprises. Règles pures, importées aussi par l'app
// (app/src/domain/allergenesYokitup.test.ts) : rien n'est lu ni écrit ici.
//
// Yokitup ne donne les allergènes (/product_allergens) que des produits achetés : ceux d'une recette se calculent à
// partir de ses ingrédients, comme Yokitup le fait à l'écran (« calculés à partir de ses ingrédients »).
// Les noms Yokitup (« Lait », « Œufs », « Fruits à coque »…) sont ramenés aux 13 allergènes du Hub.

type Ligne = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** Même liste et même ordre que ALLERGENES de l'app (app/src/domain/allergenes.ts, comparée par le test). */
export const ALLERGENES_HUB = ["Gluten", "Crustacé", "Œuf", "Poisson", "Arachide", "Soja", "Lactose", "Fruit à coque", "Céleri", "Moutarde", "Sésame", "Sulfites", "Mollusque", "Lupin"];

const cle = (x: string) => x.toUpperCase().replace(/Œ/g, "OE").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^A-Z ]+/g, " ").replace(/\s+/g, " ").trim().split(" ").map(m => (m.length > 3 ? m.replace(/[SX]$/, "") : m)).join(" ");
const SYNONYMES = new Map(Object.entries({
  "Lait": "Lactose", "Produits laitiers": "Lactose", "Céréales contenant du gluten": "Gluten", "Blé": "Gluten",
  "Anhydride sulfureux et sulfites": "Sulfites", "Anhydride sulfureux": "Sulfites", "Cacahuète": "Arachide", "Graines de sésame": "Sésame",
}).map(([k, v]) => [cle(k), v]));
/** Nom Yokitup → nom du Hub (« Lait » → « Lactose », « Œufs » → « Œuf ») ; un allergène inconnu du Hub garde son nom. */
export function nomHub(nom: string): string {
  const k = cle(nom);
  return SYNONYMES.get(k) ?? ALLERGENES_HUB.find(a => cle(a) === k) ?? nom.trim();
}

export interface Presence { produit: string; allergene: string; trace: boolean }
/** Ligne de /product_allergens → présence (nom de l'allergène du Hub). Seul un niveau qui dit clairement « trace »
 *  (« may_contain », « trace »…) compte comme trace ; tout autre niveau, absent ou inconnu compris, compte comme présent :
 *  dans le doute, un allergène n'est jamais minimisé. */
export function lirePresence(x: Ligne, nomAllergene: ReadonlyMap<string, string>): Presence | null {
  const nom = nomAllergene.get(s(x.allergen_id));
  if (!nom) return null;
  return { produit: s(x.product_id), allergene: nomHub(nom), trace: /may|trace|cross/i.test(s(x.severity)) };
}

export interface AllergenesProduit { allergenes: string[]; traces: string[] }
const ranger = (l: Iterable<string>) => [...new Set(l)].sort((a, b) => {
  const i = ALLERGENES_HUB.indexOf(a), j = ALLERGENES_HUB.indexOf(b);
  return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || a.localeCompare(b, "fr");
});

/** Allergènes d'un produit : ceux déclarés pour lui, plus ceux de tous ses ingrédients s'il s'agit d'une recette
 *  (sous-recettes comprises, à toute profondeur). Une trace déjà présente en « contient » n'est pas répétée. */
export function calculateurAllergenes(presences: readonly Presence[], ingredientsDe: ReadonlyMap<string, readonly string[]>):
  (produit: string) => AllergenesProduit {
  const propres = new Map<string, Presence[]>();
  for (const p of presences) propres.set(p.produit, [...(propres.get(p.produit) ?? []), p]);
  const memo = new Map<string, AllergenesProduit>();
  const enCours = new Set<string>();
  const calcul = (id: string): AllergenesProduit => {
    const m = memo.get(id);
    if (m) return m;
    if (enCours.has(id)) return { allergenes: [], traces: [] };   // recette qui se contient elle-même : on coupe
    enCours.add(id);
    const a = new Set<string>(), t = new Set<string>();
    for (const p of propres.get(id) ?? []) (p.trace ? t : a).add(p.allergene);
    for (const i of ingredientsDe.get(id) ?? []) {
      const r = calcul(i);
      r.allergenes.forEach(x => a.add(x));
      r.traces.forEach(x => t.add(x));
    }
    enCours.delete(id);
    const res = { allergenes: ranger(a), traces: ranger([...t].filter(x => !a.has(x))) };
    memo.set(id, res);
    return res;
  };
  return calcul;
}
