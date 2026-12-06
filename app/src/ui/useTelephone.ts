import { useSyncExternalStore } from 'react';

const REQUETE = '(max-width: 600px)';
const ecouter = (rappel: () => void) => {
  const m = matchMedia(REQUETE);
  m.addEventListener('change', rappel);
  return () => { m.removeEventListener('change', rappel); };
};

/** Écran de téléphone (600 px de large au plus), suivi en direct (rotation, fenêtre redimensionnée). */
export const useTelephone = (): boolean => useSyncExternalStore(ecouter, () => matchMedia(REQUETE).matches, () => false);
