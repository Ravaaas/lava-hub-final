import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Membre, ProfilConnexion, Role } from '../domain/types';
import { ADMIN_SECOURS } from '../domain/equipe';
import { membreParEmail, profilsConnexion } from '../db/equipe';
import { emailConnecte, seDeconnecter } from '../db/session';
import { useNotifier } from '../ui/Notifications';

type Etat =
  | { ecran: 'chargement' }
  | { ecran: 'accueil'; erreur: string }
  | { ecran: 'connecte'; moi: Membre };

interface Session {
  etat: Etat;
  profils: ProfilConnexion[] | null;
  rechargerProfils: () => Promise<void>;
  /** Après une connexion réussie : vérifie que la personne est un membre actif. */
  entrer: () => Promise<void>;
  deconnecter: () => Promise<void>;
}

const Contexte = createContext<Session | null>(null);
export function useSession(): Session {
  const s = useContext(Contexte);
  if (!s) throw new Error('useSession hors de <SessionProvider>');
  return s;
}

/** Personne connectée (écrans de l'app uniquement). */
export function useMoi(): { moi: Membre; role: Role; admin: boolean; peutGererGroupes: boolean } {
  const { etat } = useSession();
  if (etat.ecran !== 'connecte') throw new Error('useMoi sans personne connectée');
  const role = etat.moi.role;
  return { moi: etat.moi, role, admin: role === 'admin', peutGererGroupes: role === 'admin' || role === 'salle' };
}

const INACTIVITE_MAX = 30 * 60 * 1000;   // tablette partagée : déconnexion après 30 min sans activité
// L'heure de la dernière activité est gardée dans le navigateur : elle vaut aussi quand l'app a été fermée puis rouverte, et pour tous les onglets.
const CLE_ACTIVITE = 'lava-activite';
const noterActivite = () => { try { localStorage.setItem(CLE_ACTIVITE, String(Date.now())); } catch { /* stockage refusé : pas de déconnexion automatique */ } };
/** Durée depuis la dernière activité ; 0 si elle n'a jamais été notée (session ouverte avant cette règle). */
function inactifDepuis(): number {
  try {
    const t = Number(localStorage.getItem(CLE_ACTIVITE));
    return t > 0 ? Date.now() - t : 0;
  } catch { return 0; }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [etat, setEtat] = useState<Etat>({ ecran: 'chargement' });
  const [profils, setProfils] = useState<ProfilConnexion[] | null>(null);
  const notifier = useNotifier();

  const rechargerProfils = useCallback(async () => { setProfils(await profilsConnexion()); }, []);

  const entrer = useCallback(async () => {
    const email = await emailConnecte();
    if (!email) { setEtat({ ecran: 'accueil', erreur: '' }); return; }
    let m = await membreParEmail(email);
    if (!m && email === ADMIN_SECOURS) m = { email, prenom: 'Admin', nom: '', poste: 'Admin', equipe: 'cuisine', role: 'admin', actif: true, compte_cree: true, code_activation: null };
    if (!m?.actif) {
      await seDeconnecter();
      setEtat({ ecran: 'accueil', erreur: "Accès désactivé ou inconnu. Contacte l'administrateur." });
      return;
    }
    noterActivite();
    setEtat({ ecran: 'connecte', moi: m });
  }, []);

  const deconnecter = useCallback(async () => {
    await seDeconnecter();
    setEtat({ ecran: 'accueil', erreur: '' });
    void rechargerProfils();
  }, [rechargerProfils]);

  // Au démarrage : liste des profils et session conservée par le navigateur. Si personne n'a touché l'app depuis plus de
  // 30 minutes (app fermée puis rouverte sur la tablette partagée), la session est coupée : il faut le mot de passe.
  const reprendre = useCallback(async () => {
    if (inactifDepuis() > INACTIVITE_MAX) await seDeconnecter();
    await entrer();
  }, [entrer]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture asynchrone de la base et de la session
  useEffect(() => { void rechargerProfils(); void reprendre(); }, [rechargerProfils, reprendre]);

  // Chaque clic ou touche compte comme une activité, écran de connexion compris.
  useEffect(() => {
    const evts = ['pointerdown', 'keydown'] as const;
    evts.forEach(e => { document.addEventListener(e, noterActivite, { passive: true }); });
    return () => { evts.forEach(e => { document.removeEventListener(e, noterActivite); }); };
  }, []);

  // Déconnexion automatique après 30 minutes d'inactivité.
  const connecte = etat.ecran === 'connecte';
  useEffect(() => {
    if (!connecte) return;
    const minuterie = window.setInterval(() => {
      if (inactifDepuis() > INACTIVITE_MAX) {
        void deconnecter();
        notifier("Déconnecté après 30 minutes d'inactivité");
      }
    }, 60000);
    return () => { window.clearInterval(minuterie); };
  }, [connecte, deconnecter, notifier]);

  return <Contexte.Provider value={{ etat, profils, rechargerProfils, entrer, deconnecter }}>{children}</Contexte.Provider>;
}
