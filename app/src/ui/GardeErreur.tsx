import { Component, type ReactNode } from 'react';

/** Une erreur inattendue pendant l'affichage ne laisse plus une page blanche : ce qui est à l'intérieur est remplacé par un message
 *  et un bouton « Recharger ». `pleinEcran` = toute l'app ; sinon le contenu d'un onglet (les autres onglets restent utilisables).
 *  L'erreur elle-même est notée dans le Journal par `main.tsx` (onCaughtError). */
export class GardeErreur extends Component<{ children: ReactNode; pleinEcran?: boolean }, { panne: boolean }> {
  override state = { panne: false };
  static getDerivedStateFromError(): { panne: boolean } { return { panne: true }; }
  override render(): ReactNode {
    if (!this.state.panne) return this.props.children;
    const message = (
      <div className="panne" role="alert">
        <div className="panne-titre">Un problème est survenu</div>
        <p className="panne-texte">
          {this.props.pleinEcran ? "L'app n'a pas pu s'afficher." : "Cet écran n'a pas pu s'afficher."} Ce qui est enregistré n'est pas perdu.
          Recharge la page{this.props.pleinEcran ? '' : ', ou ouvre un autre onglet'} ; si ça recommence, préviens un admin.
        </p>
        <button type="button" className="btn btn-p" onClick={() => { location.reload(); }}>Recharger</button>
      </div>
    );
    return this.props.pleinEcran ? <div id="login-screen">{message}</div> : message;
  }
}
