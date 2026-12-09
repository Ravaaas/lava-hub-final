// Événement extérieur : la fiche de fonction des cuisiniers. Pour chaque plat, les éléments de sa fiche recette à emporter,
// avec le grammage d'une portion et le total pour le nombre de portions.
// Ces règles servent aussi à l'email du lundi : elles n'existent qu'une fois, dans supabase/functions/recap-groupes/domaine.ts.
export { LIGNES_MATERIEL, LIGNES_VIERGES, aEmporter, lignesMateriel, portionDuMenu, totalElement } from '../../../supabase/functions/recap-groupes/domaine';
export type { ElementAEmporter, PlatAEmporter } from '../../../supabase/functions/recap-groupes/domaine';
