import type { RecetteEvent } from '../../domain/events';
import { grammageEvent, libellePour } from '../../domain/events';
import { PleinEcran } from '../../ui/Fenetre';
import { Icone } from '../../ui/Icone';
import { Etiquettes } from '../../ui/Puces';

/** Recette event de Yokitup (lecture seule) : ingrédients et quantités, allergènes calculés par Yokitup ; imprimable comme les autres fiches. */
export function EventDetail({ recette: r, onFermer }: { recette: RecetteEvent; onFermer: () => void }) {
  const pour = libellePour(r.pour);
  return (
    <PleinEcran titre={r.nom} onRetour={onFermer} actions={
      <button type="button" className="btn btn-g btn-sm" onClick={() => { window.print(); }}><Icone nom="printer" />Imprimer</button>
    }>
      <div className="fdoc fdoc-event">
        <div className="fdoc-hdr">
          <div className="fdoc-sur">Recette event</div>
          <div className="fdoc-nom">{r.nom}</div>
          <div className="fdoc-cles">{['Event', pour, 'Yokitup'].filter(Boolean).map(t => <span key={t}>{t}</span>)}</div>
          <div className="fr-allerg-sub"><span className="fr-allerg-sub-lbl">Allergènes</span>
            {r.allergenes.length ? <Etiquettes liste={r.allergenes} /> : <span className="ev-aucun">Aucun allergène déclaré dans Yokitup</span>}</div>
          {r.traces.length > 0 && <div className="fr-allerg-sub"><span className="fr-allerg-sub-lbl">Traces</span><Etiquettes liste={r.traces} /></div>}
        </div>
        <div className="fdoc-body">
          <hr className="fdoc-sep" />
          <div className="fdoc-ptitle">Ingrédients{pour ? <span className="ev-pour"> · {pour.toLowerCase()}</span> : null}</div>
          {!r.ingredients.length
            ? <div className="ci-label" style={{ color: 'var(--gt)' }}>Aucun ingrédient dans Yokitup</div>
            : <table className="fdoc-table ev-table">
              <thead><tr><th>Ingrédient</th><th>Allergènes</th><th>Quantité</th></tr></thead>
              <tbody>{r.ingredients.map((i, k) => (
                <tr key={k}>
                  <td>{i.nom.toUpperCase()}{i.sousRecette && <span className="ev-sr"> · sous-recette</span>}</td>
                  <td className="ev-allerg">{[...i.allergenes, ...i.traces.map(t => `traces de ${t.toLowerCase()}`)].join(', ')}</td>
                  <td>{grammageEvent(i) || '—'}</td>
                </tr>
              ))}</tbody>
            </table>}
          <p className="fdoc-ecran ev-note">Recette lue dans Yokitup chaque nuit : pour la modifier, la changer dans Yokitup.</p>
        </div>
      </div>
    </PleinEcran>
  );
}
