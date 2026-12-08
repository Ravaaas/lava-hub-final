import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useEchap } from './Fenetre';

export interface Suggestion { nom: string; type: string }

/** Champ de texte libre avec des propositions de l'app sous le champ (à la place de la liste du navigateur) : `chercher` donne
 *  celles du texte tapé ; on en choisit une au doigt, à la souris ou aux flèches puis Entrée, ou on garde ce qu'on a écrit. */
export function ChampSuggere({ id, valeur, onChange, chercher, placeholder, maxLength }: {
  id: string; valeur: string; onChange: (v: string) => void; chercher: (q: string) => readonly Suggestion[]; placeholder?: string; maxLength?: number;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [actif, setActif] = useState(-1);
  const racine = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLInputElement>(null);
  const idListe = useId();
  const propositions = ouvert ? chercher(valeur) : [];
  const montre = propositions.length > 0;
  const idOption = (i: number) => `${idListe}-${i}`;

  useEchap(() => { setOuvert(false); }, montre);
  useEffect(() => {
    if (!montre) return;
    // sur téléphone, le champ monte en haut de l'écran : les propositions restent au-dessus du clavier
    if (matchMedia('(max-width: 600px)').matches) champ.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    const dehors = (e: Event) => { if (!racine.current?.contains(e.target as Node)) setOuvert(false); };
    document.addEventListener('pointerdown', dehors);
    return () => { document.removeEventListener('pointerdown', dehors); };
  }, [montre]);

  const choisir = (nom: string, garderFocus: boolean) => {
    onChange(nom);
    setOuvert(false); setActif(-1);
    if (!garderFocus) champ.current?.blur();   // au doigt : le clavier se referme, la suite du formulaire se voit
  };
  const touches = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!ouvert) { setOuvert(true); return; }
      if (!propositions.length) return;
      const i = Math.max(0, Math.min(propositions.length - 1, actif + (e.key === 'ArrowDown' ? 1 : -1)));
      setActif(i);
      document.getElementById(idOption(i))?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && montre && propositions[actif]) {
      e.preventDefault();
      choisir(propositions[actif].nom, true);
    }
  };

  return (
    <div className="sug" ref={racine}>
      <input ref={champ} className="fi2" id={id} role="combobox" aria-autocomplete="list" aria-expanded={montre} aria-controls={idListe}
        aria-activedescendant={montre && actif >= 0 ? idOption(actif) : undefined} autoComplete="off" maxLength={maxLength} placeholder={placeholder} value={valeur}
        onChange={e => { onChange(e.target.value); setOuvert(true); setActif(-1); }} onFocus={() => { setOuvert(true); }} onKeyDown={touches}
        // sortie au clavier (Tab) ; au doigt, le navigateur ne dit pas où va le focus : c'est le toucher hors du champ qui referme
        onBlur={e => { if (e.relatedTarget && !racine.current?.contains(e.relatedTarget)) setOuvert(false); }} />
      {montre && (
        // toucher la liste ne retire pas le curseur du champ
        <div className="sug-pop" id={idListe} role="listbox" aria-label="Propositions" onMouseDown={e => { e.preventDefault(); }}>
          {propositions.map((p, i) => (
            <button key={p.nom} type="button" role="option" id={idOption(i)} aria-selected={i === actif} tabIndex={-1} className="sug-opt"
              onClick={() => { choisir(p.nom, false); }}>
              <span className="sug-nom">{p.nom}</span><span className="sug-type">{p.type}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
