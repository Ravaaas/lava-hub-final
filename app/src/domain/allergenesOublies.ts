// Allergènes peut-être oubliés : un ingrédient ou un élément écrit à la main évoque un allergène qui n'est pas coché.
// C'est une AIDE à la saisie, pas une garantie : seuls les noms sont lus. Les Sulfites ne sont pas cherchés
// (le vinaigre et le vin sont partout, l'alerte ne voudrait plus rien dire).
import { FAMILLES, norm, sansExclusions, trouverTerme } from '../../../supabase/functions/recap-groupes/aliments';
import { ALLERGENES } from './allergenes';
import type { Fiche, FicheRecette } from './types';

export interface Oubli { allergene: string; source: string }

interface Regle { termes: readonly string[]; /** ce qui ressemble sans en être : retiré avant la recherche */ sans?: readonly RegExp[] }

const VEGETAL = FAMILLES['laitage']?.sans;

const REGLES: Partial<Record<(typeof ALLERGENES)[number], Regle>> = {
  Gluten: {
    termes: ['farine', 'blé', 'froment', 'pain', 'panko', 'chapelure', 'panure', 'épeautre', 'orge', 'seigle', 'boulgour', 'couscous', 'semoule', 'pâte feuilletée', 'pâte filo', 'feuille de brick', 'biscuit', 'streusel', 'streussel', 'crumble', 'tempura', 'feuillantine', 'béchamel'],
    sans: [/\bfarines? (de |d )?(mais|riz|sarrasin|pois chiche|chataigne|coco|manioc|lupin)\b/g, /\bble noir\b/g, /\bsucre semoule\b/g],
  },
  'Crustacé': { termes: ['crevette', 'gamba', 'gambas', 'langoustine', 'homard', 'crabe', 'tourteau', 'langouste', 'écrevisse'] },
  'Œuf': {
    termes: ['œuf', 'mayonnaise', 'mayo', 'meringue', 'aïoli', 'hollandaise', 'sabayon', 'omelette'],
    sans: [/\boeufs? (de |d )(cabillaud|poisson|saumon|truite|lompe|hareng|brochet)\b/g],
  },
  Poisson: {
    termes: ['poisson', 'saumon', 'truite', 'thon', 'cabillaud', 'morue', 'dorade', 'daurade', 'lotte', 'merlu', 'maquereau', 'sardine', 'anchois', 'hareng', 'bonite', 'haddock', 'anguille', 'garum', 'nuoc mam', 'nuoc nam', 'dashi', 'katsuobushi', 'tarama', 'bottarga', 'poutargue', 'arêtes', 'arettes'],
  },
  Arachide: { termes: ['arachide', 'cacahuète', 'satay'] },
  Soja: { termes: ['soja', 'miso', 'tofu', 'edamame', 'tamari'] },
  Lactose: {
    termes: [...(FAMILLES['laitage']?.termes ?? []), 'béchamel', 'philadelphia', 'scamorza', 'scarmoza', 'chocolat blanc', 'chocolat ivoire', 'dulcey', 'jivara'],
    sans: [/\bcreme de noix de coco\b/g, ...(VEGETAL ? [VEGETAL] : []), /\bharicots? beurre\b/g, /\bchampignons? de paris creme\b/g],
  },
  'Fruit à coque': {
    termes: ['amande', 'noisette', 'noix', 'pistache', 'cajou', 'pécan', 'macadamia', 'praliné', 'gianduja'],
    sans: [/\bnoix (de )?(coco|muscade|saint jacques|st jacques|veau|joue)\b/g, /\bbeurre noisette\b/g, /\bnoisettes? de beurre\b/g],
  },
  'Céleri': { termes: ['céleri'] },
  Moutarde: { termes: ['moutarde'] },
  'Sésame': { termes: ['sésame', 'tahin', 'tahini', 'gomasio', 'zaatar'] },
  Lupin: { termes: ['lupin'] },
  Mollusque: { termes: ['huître', 'moule', 'saint jacques', 'palourde', 'bulot', 'bigorneau', 'poulpe', 'seiche', 'calamar', 'calmar', 'encornet', 'escargot'] },
};

function evoque(allergene: (typeof ALLERGENES)[number], texte: string): boolean {
  const r = REGLES[allergene];
  if (!r) return false;
  let t = norm(texte);
  // le beurre noisette est du beurre bruni : sans ce remplacement il passerait pour un beurre de noisette (végétal)
  if (allergene === 'Lactose') t = t.replace(/\bbeurre noisette\b/g, 'beurre');
  for (const re of r.sans ?? []) t = t.replace(re, ' ');
  return !!trouverTerme(r.termes, [t]);
}

/** Un oubli par allergène (la première source trouvée), dans l'ordre de la liste des allergènes. */
const rassembler = (trouves: readonly Oubli[], coches: readonly string[]): Oubli[] => ALLERGENES.flatMap(a => {
  const o = coches.includes(a) ? undefined : trouves.find(x => x.allergene === a);
  return o ? [o] : [];
});

const dansTexte = (texte: string, source = texte): Oubli[] => ALLERGENES.filter(a => evoque(a, texte)).map(allergene => ({ allergene, source }));

/** Fiche technique : allergènes évoqués par ses ingrédients (ou portés par une fiche liée) et non cochés. */
export function oublisFiche(f: Pick<Fiche, 'id' | 'allergenes' | 'ingredients'>, fiches: readonly Fiche[]): Oubli[] {
  return rassembler(f.ingredients.flatMap(i => {
    const liee = i.ficheId && i.ficheId !== f.id ? fiches.find(x => x.id === i.ficheId) : undefined;
    if (!liee) return dansTexte(i.nom);
    return liee.allergenes.map(allergene => ({ allergene, source: liee.nom }));
  }), f.allergenes);
}

/** Fiche recette : ce que ses éléments écrits à la main évoquent, et ce que ses fiches liées ont oublié, sauf allergène déjà affiché. */
export function oublisFicheRecette(fr: FicheRecette, fiches: readonly Fiche[]): Oubli[] {
  return rassembler(fr.elements.flatMap(e => {
    if (e.type === 'libre') return dansTexte(sansExclusions(e.texte), e.texte);
    const f = fiches.find(x => x.id === e.id);
    return f ? oublisFiche(f, fiches).map(o => ({ allergene: o.allergene, source: f.nom })) : [];
  }), fr.allergenes);
}
