import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { FicheRecette, Menu } from '../domain/types';
import { useSession, useMoi } from '../etat/Session';
import { useDonnees } from '../etat/Donnees';
import { groupesFiltres } from '../domain/groupes';
import { Icone, type NomIcone } from '../ui/Icone';
import { useEchap } from '../ui/Fenetre';
import { useNotifier } from '../ui/Notifications';
import { GardeErreur } from '../ui/GardeErreur';
import { contexteErreurs } from '../etat/erreurs';
import { MotDePasse } from './MotDePasse';
import { Journal } from './journal/Journal';
import { FichesTechniques } from './fiches/FichesTechniques';
import { FichesRecette } from './fichesRecette/FichesRecette';
import { Menus } from './menus/Menus';
import { Groupes } from './groupes/Groupes';
import { Config } from './config/Config';
import { PertesPerso } from './pertesPerso/PertesPerso';
import { Ratio } from './ratio/Ratio';
import { chargerRatio } from '../db/ratio';
import { nbHorsBudget } from '../domain/ratio';
import { etatFiche } from '../domain/allergenesMenus';
import { decaler } from '../domain/pertesPerso';
import { aujourdhui } from '../domain/groupes';
import { pluriel } from '../domain/texte';
import { chargerJoursAValider, surModificationPerso } from '../db/pertesPerso';

type Onglet = 'journal' | 'fiches' | 'recettes' | 'menus' | 'groupes' | 'pertes' | 'ratio' | 'config';
const ONGLETS: readonly Onglet[] = ['journal', 'fiches', 'recettes', 'menus', 'groupes', 'pertes', 'ratio', 'config'];

// Onglet ouvert gardé pour cette fenêtre et cette personne : un rechargement ramène au même onglet,
// une autre personne qui se connecte arrive sur Fiche Technique.
const CLE_ONGLET = 'lava_onglet';
function ongletGarde(email: string): Onglet {
  try {
    const [qui, v] = (sessionStorage.getItem(CLE_ONGLET) ?? '').split('|');
    return (qui === email && ONGLETS.find(o => o === v)) || 'fiches';
  } catch { return 'fiches'; }
}
function garderOnglet(email: string, o: Onglet) {
  try { sessionStorage.setItem(CLE_ONGLET, `${email}|${o}`); } catch { /* stockage indisponible */ }
}

function basculerTheme() {
  const sombre = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = sombre ? 'dark' : 'light';
  try { localStorage.setItem('lava_theme', sombre ? 'dark' : 'light'); } catch { /* stockage indisponible */ }
}

/** Cadre de l'app : en-tête (synchro, menu du profil), onglets, contenu de l'onglet. */
export function Coque() {
  const { moi, admin, role } = useMoi();
  const { deconnecter } = useSession();
  const { fiches, fichesRecette, groupes, menus, fichesImprimees, synchro } = useDonnees();
  const notifier = useNotifier();
  const [ongletVoulu, setOngletVoulu] = useState<Onglet>(() => ongletGarde(moi.email));
  const [menuOuvert, setMenuOuvert] = useState(false);
  const [plusOuvert, setPlusOuvert] = useState(false);
  const [mdp, setMdp] = useState(false);
  const horsBudget = useHorsBudget(admin, ongletVoulu, menus, fichesRecette);
  const aValider = useJoursAValider(admin, ongletVoulu);
  // fiche allergènes de la carte changée depuis la dernière impression : pastille sur Menus pour toute l'équipe
  const aReimprimer = !!etatFiche(fichesRecette, menus, fichesImprimees).ecart;

  const tous: { id: Onglet; icone: NomIcone; long: string; court: string; badge?: number; alerte?: string; pastille?: string; admin?: true; cuisine?: true; plus?: true }[] = [
    { id: 'journal', icone: 'clock', long: 'Journal', court: 'Journal', admin: true, plus: true },
    { id: 'fiches', icone: 'file', long: 'Fiche Technique', court: 'Fiches', badge: fiches.length },
    { id: 'recettes', icone: 'book', long: 'Fiche Recette', court: 'Recettes', badge: fichesRecette.length },
    { id: 'menus', icone: 'utensils', long: 'Menus', court: 'Menus', ...(aReimprimer ? { alerte: 'fiche allergènes à réimprimer', pastille: '!' } : {}) },
    { id: 'groupes', icone: 'users', long: 'Groupes', court: 'Groupes', badge: groupesFiltres(groupes, 'avenir').length },
    { id: 'pertes', icone: 'clipboard', long: 'Pertes & Perso', court: 'Pertes', cuisine: true, ...(aValider ? { alerte: `${pluriel(aValider, 'journée')} à valider` } : {}) },
    { id: 'ratio', icone: 'ratio', long: 'Ratio', court: 'Ratio', admin: true, plus: true, ...(horsBudget ? { alerte: `${horsBudget} hors budget` } : {}) },
    { id: 'config', icone: 'sliders', long: 'Config', court: 'Config', admin: true, plus: true },
  ];
  const onglets = tous.filter(o => (admin || !o.admin) && (!o.cuisine || admin || role === 'cuisine'));
  // Onglet gardé mais plus permis (autre personne connectée) : Fiche Technique.
  const onglet: Onglet = onglets.some(o => o.id === ongletVoulu) ? ongletVoulu : 'fiches';
  const setOnglet = (o: Onglet) => { setOngletVoulu(o); garderOnglet(moi.email, o); };
  // une erreur inattendue est notée au Journal avec la personne et l'onglet où elle s'est produite
  const nomOnglet = tous.find(o => o.id === onglet)?.long ?? '';
  useEffect(() => { contexteErreurs({ par: moi.prenom, ecran: nomOnglet }); return () => { contexteErreurs({ par: '', ecran: '' }); }; }, [moi.prenom, nomOnglet]);
  // Sur téléphone et tablette, Journal, Ratio et Config sont rangés dans « Plus » (admin).
  const dansPlus = onglets.filter(o => o.plus);
  const alertePlus = dansPlus.find(o => o.alerte)?.alerte;

  const contenu: Record<Onglet, ReactNode> = {
    journal: <Journal />, fiches: <FichesTechniques />, recettes: <FichesRecette />, menus: <Menus />, groupes: <Groupes />, pertes: <PertesPerso />, ratio: <Ratio />, config: <Config />,
  };

  return (
    <div id="app" style={{ display: 'flex' }}>
      <header>
        <div className="h-left"><div className="h-logo" role="img" aria-label="LAVA" /></div>
        <div className="h-right">
          <div className="sync-pill" title="Synchronisation"><div className={`sync-dot${synchro ? ' syncing' : ''}`} /><span>{synchro ? 'Sync…' : 'Sync'}</span></div>
          <MenuProfil prenom={moi.prenom} ouvert={menuOuvert} setOuvert={setMenuOuvert}
            onMotDePasse={() => { setMdp(true); }} onQuitter={() => void deconnecter()} />
        </div>
      </header>
      <nav className="tabs">
        {onglets.map(o => (
          <button key={o.id} type="button" className={`tb${onglet === o.id ? ' active' : ''}${o.plus ? ' tb-range' : ''}`} aria-current={onglet === o.id ? 'page' : undefined}
            aria-label={o.alerte ? `${o.long} — ${o.alerte}` : undefined} title={o.alerte}
            onClick={e => { setOnglet(o.id); e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }}>
            <Icone nom={o.icone} taille={22} className="tb-ic" />
            <span className="l-full">{o.long}</span><span className="l-short">{o.court}</span>
            {o.badge !== undefined && <span className="tbadge">{o.badge}</span>}
            {o.alerte && <span className="tb-alerte" aria-hidden="true">{o.pastille ?? o.alerte.split(' ')[0]}</span>}
          </button>
        ))}
        {dansPlus.length > 0 && (
          <MenuPlus actif={dansPlus.some(o => o.id === onglet)} alerte={alertePlus} ouvert={plusOuvert} setOuvert={setPlusOuvert}>
            {dansPlus.map(o => (
              <button key={o.id} type="button" role="menuitem" aria-current={onglet === o.id ? 'page' : undefined} className={onglet === o.id ? 'active' : undefined}
                onClick={() => { setPlusOuvert(false); setOnglet(o.id); }}>
                <Icone nom={o.icone} taille={20} />{o.long}
                {o.alerte && <span className="menu-alerte">{o.alerte}</span>}
              </button>
            ))}
          </MenuPlus>
        )}
      </nav>
      <main><div className="tc active"><GardeErreur key={onglet}>{contenu[onglet]}</GardeErreur></div></main>
      {mdp && <MotDePasse impose={false} onAnnuler={() => { setMdp(false); }} onFini={() => { setMdp(false); notifier('Mot de passe modifié', 'ok'); }} />}
    </div>
  );
}

/** Nombre de menus entiers et de plats de la carte hors budget (admin) : relu à l'ouverture, quand les menus ou les fiches changent, et en quittant l'onglet Ratio. */
function useHorsBudget(admin: boolean, onglet: Onglet, menus: Menu[], frs: FicheRecette[]): number {
  const [d, setD] = useState<Awaited<ReturnType<typeof chargerRatio>> | null>(null);
  const surRatio = onglet === 'ratio';
  // Lecture des prix et coûts (système externe), admin seulement : les données arrivent de façon asynchrone.
  useEffect(() => {
    if (!admin || surRatio) return;
    let actif = true;
    chargerRatio().then(x => { if (actif) setD(x); }, () => { /* tables absentes : pas d'alerte */ });
    return () => { actif = false; };
  }, [admin, surRatio]);
  if (!admin || !d) return 0;
  return nbHorsBudget(d.budgets, menus, frs, d.recettes, d.liens, d.prixCarte, d.regles);
}

/** Bouton « Plus » de la barre du bas (téléphone et tablette) : ouvre la liste des onglets rangés. */
/** Journées des 2 dernières semaines (aujourd'hui exclu) saisies mais pas validées (admin) : relues à l'ouverture,
 *  en quittant l'onglet Pertes & Perso et quand quelqu'un saisit. */
function useJoursAValider(admin: boolean, onglet: Onglet): number {
  const [n, setN] = useState(0);
  const surPertes = onglet === 'pertes';
  // Lecture de la base (système externe), admin seulement.
  useEffect(() => {
    if (!admin || surPertes) return;
    let actif = true;
    const lire = () => {
      const hier = decaler(aujourdhui(), -1);
      chargerJoursAValider(decaler(hier, -13), hier).then(j => { if (actif) setN(j.length); }, () => { /* lecture impossible : pas de pastille */ });
    };
    lire();
    let minuterie: number | undefined;
    const arreter = surModificationPerso(() => { window.clearTimeout(minuterie); minuterie = window.setTimeout(lire, 1500); }, 'lava-perso-a-valider');
    return () => { actif = false; window.clearTimeout(minuterie); arreter(); };
  }, [admin, surPertes]);
  return admin ? n : 0;
}

function MenuPlus({ actif, alerte, ouvert, setOuvert, children }: { actif: boolean; alerte: string | undefined; ouvert: boolean; setOuvert: (v: boolean) => void; children: ReactNode }) {
  const zone = useRef<HTMLDivElement>(null);
  useEchap(() => { setOuvert(false); }, ouvert);
  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: MouseEvent) => { if (!zone.current?.contains(e.target as Node)) setOuvert(false); };
    document.addEventListener('click', dehors);
    return () => { document.removeEventListener('click', dehors); };
  }, [ouvert, setOuvert]);
  return (
    <div ref={zone} className="tb-plus-zone">
      <button type="button" className={`tb tb-plus${actif ? ' active' : ''}`} aria-haspopup="menu" aria-expanded={ouvert}
        aria-label={alerte ? `Plus — ${alerte}` : 'Plus'} onClick={() => { setOuvert(!ouvert); }}>
        <Icone nom="more" taille={22} className="tb-ic" /><span className="l-short">Plus</span>
        {alerte && <span className="tb-alerte" aria-hidden="true">{alerte.split(' ')[0]}</span>}
      </button>
      <div className="menu menu-plus" role="menu" hidden={!ouvert}>{children}</div>
    </div>
  );
}

function MenuProfil({ prenom, ouvert, setOuvert, onMotDePasse, onQuitter }: { prenom: string; ouvert: boolean; setOuvert: (v: boolean) => void; onMotDePasse: () => void; onQuitter: () => void }) {
  const zone = useRef<HTMLDivElement>(null);
  useEchap(() => { setOuvert(false); }, ouvert);
  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: MouseEvent) => { if (!zone.current?.contains(e.target as Node)) setOuvert(false); };
    document.addEventListener('click', dehors);
    return () => { document.removeEventListener('click', dehors); };
  }, [ouvert, setOuvert]);
  const puis = (action: () => void) => () => { setOuvert(false); action(); };
  return (
    <div ref={zone} style={{ position: 'relative' }}>
      <button type="button" className="avatar" aria-haspopup="menu" aria-expanded={ouvert} aria-label="Menu du profil" onClick={() => { setOuvert(!ouvert); }}>
        <span>{prenom.charAt(0).toUpperCase()}</span>
      </button>
      <div className="menu" role="menu" hidden={!ouvert}>
        <div className="menu-head">{prenom}</div>
        <button type="button" role="menuitem" onClick={puis(onMotDePasse)}><Icone nom="key" taille={20} />Mot de passe</button>
        <button type="button" role="menuitem" onClick={puis(basculerTheme)}><Icone nom="moon" taille={20} className="ic-moon" /><Icone nom="sun" taille={20} className="ic-sun" />Thème clair ou sombre</button>
        <hr />
        <button type="button" role="menuitem" className="danger" onClick={puis(onQuitter)}><Icone nom="log-out" taille={20} />Quitter</button>
      </div>
    </div>
  );
}
