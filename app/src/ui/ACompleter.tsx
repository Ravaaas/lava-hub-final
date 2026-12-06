import { useState } from 'react';
import type { ACompleter as Ligne } from '../domain/aCompleter';
import { Icone } from './Icone';

/** Encadré repliable « À compléter · N » : une ligne par fiche ou groupe, avec ce qui manque ; un clic ouvre l'élément. Jamais imprimé. */
export function ACompleter({ lignes, aide, detail, onOuvrir }: { lignes: readonly Ligne[]; aide: string; detail?: (l: Ligne) => string; onOuvrir: (id: string) => void }) {
  const [ouvert, setOuvert] = useState(false);
  if (!lignes.length) return null;
  return (
    <div className="acomp">
      <button type="button" className="acomp-tete" aria-expanded={ouvert} onClick={() => { setOuvert(!ouvert); }}>
        <Icone nom="clipboard" taille={18} /><span>À compléter · {lignes.length}</span>
        <Icone nom={ouvert ? 'chevron-up' : 'chevron-down'} />
      </button>
      {ouvert && <>
        <div className="acomp-aide">{aide}</div>
        <ul>{lignes.map(l => (
          <li key={l.id}>
            <button type="button" className="acomp-ligne" onClick={() => { onOuvrir(l.id); }}>
              <span className="acomp-nom">{l.nom}<small>{detail ? detail(l) : l.detail}</small></span>
              <span className="acomp-manque">Manque : {l.manques.join(', ')}</span>
            </button>
          </li>
        ))}</ul>
      </>}
    </div>
  );
}
