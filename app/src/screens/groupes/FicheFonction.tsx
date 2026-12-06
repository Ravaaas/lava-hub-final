import { Fragment } from 'react';
import type { Groupe, Niveau } from '../../domain/types';
import { aEmporter, LIGNES_MATERIEL, LIGNES_VIERGES, lignesMateriel, portionDuMenu } from '../../domain/evenement';
import { useDonnees } from '../../etat/Donnees';

/** Fiche de fonction d'un événement extérieur : plat par plat, les éléments à emporter à cocher (lignes à remplir s'il n'y en a pas), puis le matériel et des lignes pour en ajouter. */
export function FicheFonction({ groupe: g, niveaux }: { groupe: Groupe; niveaux: readonly Niveau[] }) {
  const { menus, fichesRecette, fiches } = useDonnees();
  const plats = aEmporter(niveaux, fichesRecette, fiches, g.pax, portionDuMenu(menus.find(m => m.id === g.menu_id)));
  const materiel = lignesMateriel(g.materiel);
  const caseVide = <span className="fdoc-case" aria-hidden="true" />;
  return (
    <>
      {!plats.length && <><div className="fdoc-ptitle">À emporter</div><div className="ci-label" style={{ color: 'var(--gt)' }}>Aucun plat pour le moment.</div></>}
      {plats.map((p, i) => (
        <Fragment key={i}>
          <div className="fdoc-ptitle fdoc-niv fdoc-plat"><span>{p.portions === null ? p.nom : `${p.portions} × ${p.nom}`}</span>
            <span className="fdoc-total">{[p.portions === null ? 'portions à préciser' : p.portions > 1 ? 'portions' : 'portion', p.portionMenu ? 'portion menu' : '', p.lot ? `recette pour ${p.lot}` : ''].filter(Boolean).join(' · ')}</span></div>
          <table className={p.elements.length ? 'fdoc-table fdoc-emporter' : 'fdoc-table fdoc-emporter fdoc-vierge'}>
            <thead><tr><th>À emporter</th><th>Par portion</th><th>Total</th><th><span className="sr-only">Chargé</span></th></tr></thead>
            <tbody>{p.elements.length
              ? p.elements.map((e, k) => <tr key={k}><td>{e.nom}</td><td>{e.parPortion || '—'}</td><td>{e.total}</td><td>{caseVide}</td></tr>)
              // plat sans éléments : lignes vides, remplies à la main sur la feuille imprimée
              : Array.from({ length: LIGNES_VIERGES }, (_, k) => <tr key={k}><td /><td /><td /><td>{caseVide}</td></tr>)}</tbody>
          </table>
        </Fragment>
      ))}
      <div className="fdoc-ptitle">Matériel à prévoir</div>
      <ul className="fdoc-materiel">
        {materiel.map((m, i) => <li key={i}>{caseVide}<span>{m}</span></li>)}
        {Array.from({ length: LIGNES_MATERIEL }, (_, i) => <li key={`v${i}`} className="fdoc-ligne">{caseVide}<span /></li>)}
      </ul>
    </>
  );
}
