// Événement extérieur : la fiche de fonction des cuisiniers. Pour chaque plat, les éléments de sa fiche recette à emporter,
// avec le grammage d'une portion et le total pour le nombre de portions.
// Copiée dans supabase/functions/recap-groupes/domaine.ts (email du lundi) : en changer une, changer l'autre.
import type { Fiche, FicheRecette, Menu, Niveau, PlatEvent, Portion } from './types';
import { estUnitaire } from './events';
import { aPortionMenu, elementsResolus, grammageDe } from './fichesRecette';
import { clePlat, platAffiche, platsCommandes } from './menus';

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

/** Plats de l'événement, chacun une fois (portions additionnées s'il revient), avec ses éléments à emporter. */
export function aEmporter(niveaux: readonly Niveau[], frs: readonly FicheRecette[], fiches: readonly Fiche[], pax: number, portion: Portion): PlatAEmporter[] {
  const plats = new Map<string, { nom: string; portions: number | null; fr: FicheRecette | undefined; event: PlatEvent | undefined }>();
  for (const n of niveaux) {
    const servis = platsCommandes(n);
    for (const p of servis) {
      const cle = clePlat(p);
      // seul plat de son temps et sans nombre : une portion par personne
      const q = p.qte ?? (servis.length === 1 && pax > 0 ? pax : null);
      const deja = plats.get(cle);
      if (!deja) plats.set(cle, { nom: platAffiche(p, frs, fiches).nom, portions: q, fr: 'frId' in p ? frs.find(f => f.id === p.frId) : undefined, event: 'texte' in p ? p.event : undefined });
      else deja.portions = deja.portions === null || q === null ? null : deja.portions + q;
    }
  }
  return [...plats.values()].map(({ nom, portions, fr, event }) => (event ? {
    nom, portions, fiche: true, portionMenu: false, ...(estUnitaire(event.pour) ? {} : { lot: event.pour }),
    elements: event.elements.map(e => ({ nom: e.nom, parPortion: e.grammage, total: estUnitaire(event.pour) ? totalElement(e.grammage, portions) : '—' })),
  } : {
    nom, portions, fiche: !!fr, portionMenu: portion === 'menu' && !!fr && aPortionMenu(fr),
    elements: fr ? elementsResolus(fr, fiches).map(e => {
      const g = grammageDe(e.element, portion);
      return { nom: e.nom, parPortion: g, total: totalElement(g, portions) };
    }) : [],
  }));
}

/** « Matériel à prévoir » : une ligne par objet, puces et lignes vides retirées. */
export const lignesMateriel = (texte: string): string[] => texte.split('\n').map(l => l.replace(/^\s*[-•*☐]\s*/, '').trim()).filter(Boolean);
