import { useState } from 'react';
import type { FicheRecette, StatutFR } from '../../domain/types';
import { STATUTS } from '../../domain/fichesRecette';
import { contient, pluriel } from '../../domain/texte';
import { useDonnees } from '../../etat/Donnees';
import { useMoi } from '../../etat/Session';
import { Icone } from '../../ui/Icone';
import { EtiquettesCompactes, Vide } from '../../ui/Puces';
import { FRDetail } from './FRDetail';
import { FRFormulaire } from './FRFormulaire';
import { EventDetail } from './EventDetail';
import { eventsTries, libellePour } from '../../domain/events';

export function FichesRecette() {
  const { fichesRecette, events, pret } = useDonnees();
  const { admin } = useMoi();
  // « event » : recettes event de Yokitup (lecture seule), à côté des catégories des fiches recette
  const [statut, setStatut] = useState<StatutFR | 'event'>('carte');
  const [q, setQ] = useState('');
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [edition, setEdition] = useState<{ fr: FicheRecette | null } | null>(null);

  const enEvent = statut === 'event';
  const duStatut = fichesRecette.filter(f => f.statut === statut);
  const liste = duStatut.filter(f => !q || contient(f.nom, q));
  const lesEvents = eventsTries(events).filter(r => !q || contient(r.nom, q));
  const tot = enEvent ? events.length : duStatut.length;
  const nb = enEvent ? lesEvents.length : liste.length;
  const detail = ouverte ? fichesRecette.find(f => f.id === ouverte) : undefined;
  const event = ouverte ? events.find(r => r.id === ouverte) : undefined;

  return (
    <>
      <div className="ph">
        <div><div className="ph-title">Fiche Recette</div>
          <div className="ph-sub">{!pret ? 'Chargement…' : tot === 0 ? (enEvent ? 'Aucune recette event' : 'Aucune fiche') : (enEvent ? pluriel(tot, 'recette event', 'recettes event') : pluriel(tot, 'fiche')) + (nb !== tot ? ` · ${pluriel(nb, 'résultat')}` : '')}</div></div>
        <div className="ph-actions">
          {admin && !enEvent && <button type="button" className="btn btn-p" onClick={() => { setEdition({ fr: null }); }}><Icone nom="plus" />Nouvelle fiche recette</button>}
        </div>
      </div>
      <div className="log-filters" role="tablist">
        {STATUTS.filter(s => admin || !s.adminSeulement).map(s => (
          <button key={s.valeur} type="button" role="tab" aria-selected={statut === s.valeur} className={`log-filter${statut === s.valeur ? ' active' : ''}`} onClick={() => { setStatut(s.valeur); }}>{s.libelle}</button>
        ))}
        <button type="button" role="tab" aria-selected={enEvent} className={`log-filter${enEvent ? ' active' : ''}`} onClick={() => { setStatut('event'); }}>Event</button>
      </div>
      <div className="sb">
        <div className="si-wrap"><Icone nom="search" />
          <input className="si" type="text" placeholder="Rechercher…" value={q} onChange={e => { setQ(e.target.value); }} /></div>
      </div>
      <div className="fg">
        {!pret ? <div className="es" style={{ gridColumn: '1/-1' }}><div className="spinner" /></div>
          : enEvent ? (tot === 0 ? <Vide icone="book" titre="Aucune recette event" texte="Les recettes étiquetées RECETTE EVENT dans Yokitup apparaissent ici après la lecture de la nuit" />
            : !nb ? <Vide icone="search" titre="Aucun résultat" texte="Essaie un autre terme" />
            : lesEvents.map(r => (
              <div key={r.id} className="fc" role="button" tabIndex={0} onClick={() => { setOuverte(r.id); }}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOuverte(r.id); } }}>
                <div className="fc-top"><div className="fc-name">{r.nom}</div><div className="fc-cat">{[pluriel(r.ingredients.length, 'ingrédient'), libellePour(r.pour)].filter(Boolean).join(' · ')}</div></div>
                <EtiquettesCompactes liste={r.allergenes} />
              </div>
            )))
          : tot === 0 ? <Vide icone="book" titre="Aucune fiche recette" texte="Aucune fiche dans cette catégorie" />
          : liste.length === 0 ? <Vide icone="search" titre="Aucun résultat" texte="Essaie un autre terme" />
          : liste.map(f => (
            <div key={f.id} className="fc" role="button" tabIndex={0} onClick={() => { setOuverte(f.id); }}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOuverte(f.id); } }}>
              <div className="fc-top"><div className="fc-name">{f.nom}</div><div className="fc-cat">{pluriel(f.elements.length, 'élément')}</div></div>
              <EtiquettesCompactes liste={f.allergenes} />
            </div>
          ))}
      </div>
      {event && <EventDetail recette={event} onFermer={() => { setOuverte(null); }} />}
      {detail && <FRDetail fr={detail} onFermer={() => { setOuverte(null); }} onModifier={() => { setEdition({ fr: detail }); }} />}
      {edition && <FRFormulaire fr={edition.fr} statutParDefaut={statut === 'event' ? 'carte' : statut} onFermer={() => { setEdition(null); }} />}
    </>
  );
}
