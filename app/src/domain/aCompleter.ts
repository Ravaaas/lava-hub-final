// Liste « À compléter » : ce qui manque sur les fiches techniques des plats actuels et sur les groupes à venir.
// Règles pures : rien n'est corrigé, on signale seulement.
import type { Fiche, FicheRecette, Groupe, StatutFR } from './types';
import { aujourdhui, groupesFiltres } from './groupes';

export interface ACompleter { id: string; nom: string; detail: string; manques: string[] }

/** Plats servis en ce moment (la carte, les partages, le lunch, le menu enfant). */
export const STATUTS_ACTUELS: readonly StatutFR[] = ['carte', 'partages', 'lunch', 'enfant'];

/** Fiches techniques utilisées par un plat actuel (directement, ou comme ingrédient d'une telle fiche) auxquelles il manque
 *  des ingrédients, des allergènes cochés ou le process. Triées par nom. */
export function fichesACompleter(fiches: readonly Fiche[], fichesRecette: readonly FicheRecette[]): ACompleter[] {
  const parId = new Map(fiches.map(f => [f.id, f]));
  const plats = new Map<string, string[]>();   // id de fiche → plats qui l'utilisent
  const relier = (id: string, plat: string, vues: Set<string>) => {
    const f = parId.get(id);
    if (!f || vues.has(id)) return;
    vues.add(id);
    if (!(plats.get(id) ?? []).includes(plat)) plats.set(id, [...(plats.get(id) ?? []), plat]);
    for (const i of f.ingredients) if (i.ficheId) relier(i.ficheId, plat, vues);
  };
  for (const fr of fichesRecette.filter(x => STATUTS_ACTUELS.includes(x.statut))) {
    const vues = new Set<string>();
    for (const e of fr.elements) if (e.type === 'fiche') relier(e.id, fr.nom, vues);
  }
  const r: ACompleter[] = [];
  for (const [id, noms] of plats) {
    const f = parId.get(id);
    if (!f) continue;
    const manques = [
      ...(f.ingredients.some(i => i.nom.trim()) ? [] : ['ingrédients']),
      ...(f.allergenes.length ? [] : ['aucun allergène coché']),
      ...(f.process.some(p => p.trim()) ? [] : ['process']),
    ];
    if (manques.length) r.push({ id, nom: f.nom, detail: noms.length > 1 ? `${noms[0] ?? ''} et ${noms.length - 1} autre${noms.length > 2 ? 's' : ''}` : noms[0] ?? '', manques });
  }
  return r.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

const MONTANT: Record<string, string> = { empreinte: 'montant de l\'empreinte', acompte: 'montant de l\'acompte', regle: 'montant réglé' };

/** Groupes à venir auxquels il manque l'heure, le menu, le lieu (extérieur), le montant reçu ou le référent. Dans l'ordre des dates. */
export function groupesACompleter(groupes: readonly Groupe[], jour = aujourdhui()): ACompleter[] {
  return groupesFiltres(groupes, 'avenir', jour).flatMap(g => {
    const manques = [
      ...(g.heure ? [] : ['heure']),
      ...(g.menu_id || g.menu_nom || g.niveaux.some(n => n.plats.length) ? [] : ['menu']),
      ...(g.exterieur && !g.lieu.trim() ? ['lieu'] : []),
      ...(g.reglement in MONTANT && g.montant === null ? [MONTANT[g.reglement] ?? 'montant'] : []),
      ...(g.referent.trim() ? [] : ['référent']),
    ];
    return manques.length ? [{ id: g.id, nom: g.nom, detail: g.date, manques }] : [];
  });
}
