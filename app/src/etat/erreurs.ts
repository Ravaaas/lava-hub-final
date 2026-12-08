import { journaliser } from '../db/journal';
import { aIgnorer, detailErreur, messageErreur } from '../domain/erreurs';

// Qui est connecté et sur quel onglet : tenu à jour par la Coque. Personne de connecté = rien n'est noté (la base refuserait).
let contexte = { par: '', ecran: '' };
export const contexteErreurs = (c: { par: string; ecran: string }): void => { contexte = c; };

const notees = new Set<string>();
const MAX = 5;   // par chargement de page : une panne qui se répète ne remplit pas le Journal

/** Note une erreur inattendue dans le Journal (lu par les admins) : une fois par message, 5 au plus par chargement de page. */
export function signalerErreur(e: unknown, moment: 'affichage' | 'action'): void {
  console.warn('Erreur inattendue', e);
  const message = messageErreur(e);
  if (!contexte.par || aIgnorer(message) || notees.has(message) || notees.size >= MAX) return;
  notees.add(message);
  const script = document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? '';
  void journaliser("erreur de l'app", contexte.ecran, contexte.par, detailErreur(e, moment, navigator.userAgent, script));
}

/** Erreurs hors affichage (un bouton, une réponse mal lue) : l'écran ne change pas, mais la panne est notée. */
export function ecouterErreurs(): void {
  window.addEventListener('error', e => { signalerErreur((e.error as unknown) ?? e.message, 'action'); });
  window.addEventListener('unhandledrejection', e => { signalerErreur(e.reason, 'action'); });
}
