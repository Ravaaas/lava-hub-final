// Événement extérieur : la fiche de fonction des cuisiniers. Pour chaque plat, les éléments de sa fiche recette à emporter,
// avec le grammage d'une portion et le total pour le nombre de portions.
// Copiée dans supabase/functions/recap-groupes/domaine.ts (email du lundi) : en changer une, changer l'autre.
import type { Fiche, FicheRecette, Menu, Niveau, PlatCompte, PlatEvent, Portion } from './types';
import { estUnitaire } from './events';
import { aPortionMenu, elementsResolus, grammageDe } from './fichesRecette';
import { clePlat, platAffiche, platsCommandes } from './menus';
import { chercherMot, contientExclu, motsAvantSans, motsExclus } from '../../../supabase/functions/recap-groupes/aliments';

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
export const portionDuMenu = (menu: Pick<Menu, 'nom'> | undefined): Portion => (menu && menu.nom.trim().toLowerCase() !== 'carte du soir' ? 'menu' : 'carte');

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
