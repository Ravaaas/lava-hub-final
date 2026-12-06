import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icone } from './Icone';

// Pile des fenêtres ouvertes : Échap ne ferme que celle du dessus.
const pile: symbol[] = [];
export const fenetreOuverte = (): boolean => pile.length > 0;

// Geste « retour » du téléphone (et bouton Précédent) : chaque fenêtre ou fiche plein écran ouverte
// a une étape dans l'historique du navigateur ; « retour » ferme celle du dessus au lieu de quitter l'app.
// Une fermeture par l'app (bouton, Échap) retire son étape. L'historique est remis d'accord après coup,
// une étape à la fois, pour qu'un rendu en double (mode développement) ne laisse rien derrière lui.
const calquesRetour: { id: symbol; fermer: () => void }[] = [];
let etapes = 0;          // étapes ajoutées par l'app, encore dans l'historique
let attenteRetour = 0;   // étapes que l'app est en train de retirer elle-même
let minuterie: ReturnType<typeof setTimeout> | undefined;

function accorderHistorique() {
  if (attenteRetour) return;
  while (etapes < calquesRetour.length) { history.pushState({ lavaCalque: etapes + 1 }, ''); etapes++; }
  if (etapes > calquesRetour.length) { attenteRetour = etapes - calquesRetour.length; history.go(-attenteRetour); }
}
function plusTard() {
  clearTimeout(minuterie);
  minuterie = setTimeout(accorderHistorique, 0);
}
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (attenteRetour) { etapes -= attenteRetour; attenteRetour = 0; plusTard(); return; }
    if (!etapes) return;
    etapes--;
    calquesRetour.at(-1)?.fermer();
    plusTard();   // calque qui refuse de se fermer (modifications non enregistrées) : son étape revient
  });
}

/** Échap (et le geste « retour » si `retour`) ferme le calque du dessus (fenêtre, sinon fiche plein écran) ; `actif` = false le désactive. */
export function useEchap(fermer: () => void, actif = true, retour = false) {
  const rappel = useRef(fermer);
  useEffect(() => { rappel.current = fermer; });
  useEffect(() => {
    if (!actif || !retour) return;
    const calque = { id: Symbol('retour'), fermer: () => { rappel.current(); } };
    calquesRetour.push(calque);
    plusTard();
    return () => { calquesRetour.splice(calquesRetour.indexOf(calque), 1); plusTard(); };
  }, [actif, retour]);
  useEffect(() => {
    if (!actif) return;
    const moi = Symbol('calque');
    pile.push(moi);
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || pile[pile.length - 1] !== moi) return;
      e.preventDefault();
      rappel.current();
    };
    document.addEventListener('keydown', surTouche);
    return () => { document.removeEventListener('keydown', surTouche); pile.splice(pile.indexOf(moi), 1); };
  }, [actif]);
}

interface Props {
  titre: string;
  /** Absent : la fenêtre ne peut pas être fermée (mot de passe imposé). */
  onFermer?: () => void;
  pied?: ReactNode;
  largeur?: number;
  children: ReactNode;
}

export function Fenetre({ titre, onFermer, pied, largeur, children }: Props) {
  const idTitre = useId();
  useEchap(() => onFermer?.(), !!onFermer, true);
  return (
    <div className="mo open">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={idTitre} style={largeur ? { maxWidth: largeur } : undefined}>
        <div className="m-head">
          <div className="m-title" id={idTitre}>{titre}</div>
          {onFermer && <button type="button" className="m-close" aria-label="Fermer" onClick={onFermer}><Icone nom="x" taille={18} /></button>}
        </div>
        <div className="m-body">{children}</div>
        {pied && <div className="m-foot">{pied}</div>}
      </div>
    </div>
  );
}

/** Page plein écran (fiche détaillée) : barre de navigation avec Retour, puis le document. */
export function PleinEcran({ titre, onRetour, actions, children }: { titre: string; onRetour: () => void; actions?: ReactNode; children: ReactNode }) {
  useEchap(onRetour, true, true);
  return (
    <div className="fd open" data-plein-ecran="">
      <div className="fd-nav">
        <button type="button" className="btn-back" onClick={onRetour}><Icone nom="chevron-left" />Retour</button>
        <div className="fd-crumb">{titre}</div>
        {actions}
      </div>
      <div className="fd-content">{children}</div>
    </div>
  );
}
