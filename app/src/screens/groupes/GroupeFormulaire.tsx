import { Fragment, useId, useState, type ReactNode } from 'react';
import type { ContactGroupe, Groupe, Niveau, Plat, PlatCompte, Profil } from '../../domain/types';
import { ALLERGENES, REGIMES } from '../../domain/allergenes';
import { REGLEMENTS, SALLES, aujourdhui, dateCourte, erreurGroupe, groupesEnConflit, libelleMontant, libelleReglement, montantSaisi, profilsAEnregistrer, resumeProfils } from '../../domain/groupes';
import { allergieSaisie, clePlat, estAllergieLibre, estRemplacant, marquerNombresSaisis, niveauxAEnregistrer, personnesConcernees, propositionsPour, repartirNombres, resteAAdapter, restrictionsServies, effectif, estMenuEnfant, libelleNb, niveauxEnfant, profilsDe, statutsProposes, sansRemplace, servirA, mangeursDe, niveauxDuGroupe, niveauxDuMenu, platAffiche, totalNiveau } from '../../domain/menus';
import { creerGroupe, enregistrerContact, modifierGroupe } from '../../db/groupes';
import { useDonnees } from '../../etat/Donnees';
import { Fenetre } from '../../ui/Fenetre';
import { useNotifier } from '../../ui/Notifications';
import { heureFr, pluriel } from '../../domain/texte';
import { Icone } from '../../ui/Icone';
import { Puces } from '../../ui/Puces';
import { Choix } from '../../ui/Choix';
import { estUnitaire, eventsTries, platEvent, PREFIXE_EVENT } from '../../domain/events';
import { Selecteur } from '../../ui/Selecteur';
import { useConfirmer } from '../../ui/Confirmation';
import { useTelephone } from '../../ui/useTelephone';

/** contact : coordonnées déjà enregistrées du référent (admin et salle) ; onContact : relire la base de contacts après un enregistrement. */
export function GroupeFormulaire({ groupe: g, contact, onFermer, onContact }: { groupe: Groupe | null; contact?: ContactGroupe | undefined; onFermer: () => void; onContact: () => void }) {
  const { menus, groupes, fichesRecette, fiches, recharger, journal, setSynchro } = useDonnees();
  const confirmer = useConfirmer();
  const notifier = useNotifier();
  const id = { nom: useId(), date: useId(), heure: useId(), pax: useId(), enfants: useId(), menu: useId(), boissons: useId(), notes: useId(), referent: useId(), email: useId(), tel: useId(), montant: useId(), lieu: useId(), materiel: useId() };
  const [nom, setNom] = useState(g?.nom ?? '');
  const [date, setDate] = useState(g?.date ?? aujourdhui());
  const [heure, setHeure] = useState(g?.heure ?? '');
  const [pax, setPax] = useState(g ? String(g.pax) : '');
  const [enfants, setEnfants] = useState(g?.enfants ? String(g.enfants) : '');
  const nbEnfants = Math.max(0, Math.floor(Number(enfants) || 0));
  const [salle, setSalle] = useState(g?.salle || SALLES[0]);
  const [exterieur, setExterieur] = useState(g?.exterieur ?? false);
  const [lieu, setLieu] = useState(g?.lieu ?? '');
  const [materiel, setMateriel] = useState(g?.materiel ?? '');
  const [menuId, setMenuId] = useState(g?.menu_id ?? '');
  const [niveaux, setNiveaux] = useState<Niveau[]>(() => (g ? marquerNombresSaisis(niveauxDuGroupe(g, menus), g.pax, g.profils, fichesRecette, fiches, g.enfants) : NIVEAUX_DE_DEPART.map(nom => ({ nom, plats: [] }))));
  const [profils, setProfils] = useState<ProfilSaisi[]>(() => (g?.profils ?? []).map(p => ({ ...p, id: p.id ?? crypto.randomUUID(), nb: String(p.nb) })));
  const [notes, setNotes] = useState(g?.notes ?? '');
  const [boissons, setBoissons] = useState(g?.boissons ?? '');
  const [reglement, setReglement] = useState(g?.reglement ?? 'aucun');
  const [montant, setMontant] = useState(g?.montant != null ? String(g.montant).replace('.', ',') : '');
  const [referent, setReferent] = useState(g?.referent ?? '');
  const [email, setEmail] = useState(contact?.email ?? '');
  const [telephone, setTelephone] = useState(contact?.telephone ?? '');
  const [occupe, setOccupe] = useState(false);
  // ce qu'on voit et qu'on enregistre : les nombres qui se déduisent des personnes sont remplis tout seuls
  const personnes: Profil[] = profils.map(p => versProfil(p, Number(p.nb) || 1, nbEnfants > 0));
  const repartis = repartirNombres(niveaux, Number(pax) || 0, personnes, fichesRecette, fiches, nbEnfants);

  // des enfants annoncés : le menu enfant s'ajoute sous les niveaux des adultes
  const saisirEnfants = (v: string) => {
    setEnfants(v);
    if (Number(v) > 0 && !niveaux.some(n => n.enfant)) setNiveaux([...niveaux, ...niveauxEnfant(menus)]);
  };

  // brouillon : seuls le nom et la date sont exigés, la fiche reste à valider (aussi « Enregistrer » sur un brouillon la valide)
  const enregistrer = async (brouillon = false) => {
    const menu = menus.find(m => m.id === menuId);
    // une ligne par personne (ou personnes identiques) ; lignes sans rien de coché écartées ; nombre vide = 1
    const lignes = profilsAEnregistrer(profils.map(p => versProfil(p, p.nb.trim() ? Number(p.nb) : 1, nbEnfants > 0)));
    const personnes = { profils: lignes, ...resumeProfils(lignes) };
    const donnees: Omit<Groupe, 'id'> = {
      statut: brouillon ? 'brouillon' : 'confirme',
      nom: nom.trim(), date, heure, pax: pax.trim() ? Number(pax) : 0, enfants: enfants.trim() ? Number(enfants) : 0,
      exterieur, lieu: exterieur ? lieu.trim() : '', materiel: exterieur ? materiel.trim() : '', salle: exterieur ? '' : salle,
      menu_id: menu ? menu.id : null, menu_nom: menu ? menu.nom : null,
      // niveaux du groupe (copiés du menu ou composés) ; fiches supprimées et plats libres vides écartés
      niveaux: niveauxAEnregistrer(repartis.filter(n => nbEnfants > 0 || !n.enfant), fichesRecette, lignes),
      ...personnes, notes: notes.trim(), boissons: boissons.trim(), reglement,
      // pas de montant tant que rien n'est reçu
      montant: reglement === 'aucun' ? null : montantSaisi(montant), referent: referent.trim(),
    };
    const coord = { email: email.trim(), telephone: telephone.trim() };
    const erreur = erreurGroupe({ ...donnees, email: coord.email }, brouillon);
    if (erreur) { notifier(erreur, 'err'); return; }
    if (!brouillon && date < aujourdhui() && date !== g?.date && !await confirmer(`Cette date est passée (${dateCourte(date)}). Enregistrer quand même ?`, 'Enregistrer')) return;
    const conflit = brouillon ? undefined : groupesEnConflit({ id: g?.id, date, heure, salle, exterieur }, groupes)[0];
    if (conflit && !await confirmer(`« ${conflit.nom} » est déjà prévu dans cette salle à ${heureFr(conflit.heure)} le même jour. Enregistrer quand même ?`, 'Enregistrer')) return;
    setOccupe(true); setSynchro(true);
    try {
      const groupeId = g?.id ?? crypto.randomUUID();
      const r = g ? await modifierGroupe(groupeId, donnees) : await creerGroupe(groupeId, donnees);
      if (!r.ok) { notifier('Erreur : ' + r.message, 'err'); return; }
      // coordonnées du référent : table à part (base de contacts), écrite dès qu'il y a quelque chose à garder ou à effacer
      if (coord.email || coord.telephone || donnees.referent || contact) {
        const c = await enregistrerContact({ groupe_id: groupeId, nom: donnees.referent, ...coord, groupe: donnees.nom, date_groupe: date });
        if (!c.ok) notifier('Groupe enregistré, mais pas les coordonnées du référent : ' + c.message, 'err');
        onContact();
      }
      await journal(g ? 'modification groupe' : 'création groupe', brouillon ? `${donnees.nom} (brouillon)` : donnees.nom);
      notifier(brouillon ? 'Brouillon enregistré' : g ? 'Groupe modifié' : 'Groupe enregistré', 'ok');
      onFermer();
      await recharger();
    } finally { setOccupe(false); setSynchro(false); }
  };

  // Choisir un menu recopie ses niveaux et ses plats (quantités à saisir) ; « Sur mesure » garde les niveaux en cours.
  const choisirMenu = async (v: string) => {
    const menu = menus.find(m => m.id === v);
    if (menu && niveaux.some(n => !n.enfant && n.plats.length) && !await confirmer(`Remplacer les niveaux et les plats actuels par ceux du menu « ${menu.nom} » ?`, 'Remplacer')) return;
    setMenuId(v);
    // le menu enfant du groupe ne change pas avec le menu des adultes
    if (menu) setNiveaux(l => [...niveauxDuMenu(menu), ...l.filter(n => n.enfant)]);
  };

  const liste = (valeurs: readonly string[], actuelle: string) => (actuelle && !valeurs.includes(actuelle) ? [actuelle, ...valeurs] : valeurs);
  // Rubriques : toutes ouvertes sur ordinateur ; sur téléphone, seule la première, les autres résumées en une ligne.
  const surTelephone = useTelephone();
  const nbConcernes = personnes.reduce((t, p) => t + p.nb, 0);
  const nomMenu = menus.find(m => m.id === menuId)?.nom ?? (niveaux.some(n => !n.enfant && n.plats.length) ? 'Sur mesure' : 'À choisir');

  return (
    <Fenetre titre={g ? `Modifier — ${g.nom}` : 'Nouveau groupe'} onFermer={onFermer}
      pied={<>
        <button type="button" className="btn btn-g" onClick={onFermer}>Annuler</button>
        {(!g || g.statut === 'brouillon') && <button type="button" className="btn btn-brouillon" disabled={occupe} onClick={() => void enregistrer(true)}>Enregistrer en brouillon</button>}
        <button type="button" className="btn btn-p" disabled={occupe} onClick={() => void enregistrer()}>Enregistrer</button>
      </>}>
      <Rubrique titre="Le groupe" ouvertDabord resume={[nom.trim() || 'Sans nom', dateCourte(date), heure ? heureFr(heure) : 'sans heure', pax ? `${pax} pers.` : ''].filter(Boolean).join(' · ')} telephone={surTelephone}>
        <div className="fg2"><span className="fl">Type</span>
          <Choix libelle="Type" options={TYPES} valeur={exterieur ? 'exterieur' : 'restaurant'} onChange={v => { setExterieur(v === 'exterieur'); }} /></div>
        <div className="fg2"><label className="fl" htmlFor={id.nom}>Nom du groupe *</label>
          <input className="fi2" id={id.nom} type="text" placeholder="ex: Séminaire Dupont" value={nom} onChange={e => { setNom(e.target.value); }} /></div>
        <div className="fr">
          <div className="fg2"><label className="fl" htmlFor={id.date}>Date *</label><input className="fi2" id={id.date} type="date" value={date} onChange={e => { setDate(e.target.value); }} /></div>
          <div className="fg2"><label className="fl" htmlFor={id.heure}>{exterieur ? "Heure de l'événement" : "Heure d'arrivée des clients"}</label><input className="fi2" id={id.heure} type="time" value={heure} onChange={e => { setHeure(e.target.value); }} /></div>
        </div>
        <div className="fr">
          <div className="pax-duo">
            <div className="fg2"><label className="fl" htmlFor={id.pax}>Nombre de personnes *</label><input className="fi2" id={id.pax} type="number" min="1" step="1" value={pax} onChange={e => { setPax(e.target.value); }} /></div>
            <div className="fg2"><label className="fl" htmlFor={id.enfants}>Dont enfants</label><input className="fi2" id={id.enfants} type="number" min="0" step="1" placeholder="0" value={enfants} onChange={e => { saisirEnfants(e.target.value); }} /></div>
          </div>
          {exterieur
            ? <div className="fg2"><label className="fl" htmlFor={id.lieu}>Lieu</label><input className="fi2" id={id.lieu} type="text" autoComplete="off" placeholder="ex: 12 rue Mouffetard, Paris" value={lieu} onChange={e => { setLieu(e.target.value); }} /></div>
            : <div className="fg2"><span className="fl">Salle</span>
                <Choix libelle="Salle" options={liste(SALLES, salle).map(s => ({ valeur: s, libelle: s }))} valeur={salle} onChange={setSalle} /></div>}
        </div>
      </Rubrique>
      <Rubrique titre="Référent du groupe" resume={referent.trim() || 'À remplir'} telephone={surTelephone}>
        <div className="fg2"><label className="fl" htmlFor={id.referent}>Nom du référent</label>
          <input className="fi2" id={id.referent} type="text" autoComplete="off" placeholder="ex: Claire Dupont" value={referent} onChange={e => { setReferent(e.target.value); }} /></div>
        <div className="fr">
          <div className="fg2"><label className="fl" htmlFor={id.email}>Email du référent</label>
            <input className="fi2" id={id.email} type="email" autoComplete="off" placeholder="ex: claire.dupont@exemple.fr" value={email} onChange={e => { setEmail(e.target.value); }} /></div>
          <div className="fg2"><label className="fl" htmlFor={id.tel}>Téléphone du référent</label>
            <input className="fi2" id={id.tel} type="tel" autoComplete="off" placeholder="ex: 06 12 34 56 78" value={telephone} onChange={e => { setTelephone(e.target.value); }} /></div>
        </div>
        <p className="niv-aide" style={{ marginTop: '-0.25rem' }}>Email et téléphone ne sont visibles que par l'admin et la salle, et rejoignent la liste des contacts des groupes.</p>
      </Rubrique>
      <Rubrique titre="Allergies et régimes" resume={nbConcernes ? pluriel(nbConcernes, 'personne concernée', 'personnes concernées') : 'Aucune déclarée'} telephone={surTelephone}>
        <Profils profils={profils} avecEnfants={nbEnfants > 0} onChange={setProfils} />
      </Rubrique>
      <Rubrique titre={exterieur ? 'Menu et matériel' : 'Menu'} resume={nomMenu} telephone={surTelephone}>
        <div className="fg2"><label className="fl" htmlFor={id.menu}>Menu choisi</label>
          <Selecteur id={id.menu} options={[{ valeur: '', libelle: 'Sur mesure' }, ...menus.filter(m => !estMenuEnfant(m.nom) || m.id === menuId).map(m => ({ valeur: m.id, libelle: m.nom }))]} valeur={menuId} onChange={v => void choisirMenu(v)} /></div>
        <Niveaux niveaux={niveaux} affiches={repartis} pax={Number(pax) || 0} enfants={nbEnfants} personnes={personnes} exterieur={exterieur} onChange={setNiveaux} />
        {exterieur && <div className="fg2"><label className="fl" htmlFor={id.materiel}>Matériel à prévoir</label>
          <textarea className="fta" id={id.materiel} rows={6} placeholder={'Une ligne par objet, ex:\n2 plaques à induction\n40 assiettes'} value={materiel} onChange={e => { setMateriel(e.target.value); }} /></div>}
      </Rubrique>
      <Rubrique titre="Boissons et règlement" resume={[boissons.trim() ? 'Boissons notées' : 'Sans boissons', libelleReglement(reglement), notes.trim() ? 'Notes' : ''].filter(Boolean).join(' · ')} telephone={surTelephone}>
        <div className="fg2"><label className="fl" htmlFor={id.boissons}>Boissons précommandées</label>
          <textarea className="fta" id={id.boissons} placeholder="ex: 3 magnums de Chablis, 2 bouteilles de Saint-Joseph, eaux et cafés" value={boissons} onChange={e => { setBoissons(e.target.value); }} /></div>
        <div className="fg2" style={{ marginTop: '1.25rem' }}><span className="fl">Règlement</span>
          <Choix libelle="Règlement" options={REGLEMENTS} valeur={reglement} onChange={setReglement} /></div>
        {reglement !== 'aucun' && <div className="fg2"><label className="fl" htmlFor={id.montant}>{libelleMontant(reglement)}</label>
          <input className="fi2" id={id.montant} type="text" inputMode="decimal" autoComplete="off" placeholder="ex: 300" value={montant} onChange={e => { setMontant(e.target.value); }} /></div>}
        <div className="fg2"><label className="fl" htmlFor={id.notes}>Notes</label>
          <textarea className="fta" id={id.notes} placeholder="Précisions : nombre d'enfants, contraintes, heure de service…" value={notes} onChange={e => { setNotes(e.target.value); }} /></div>
      </Rubrique>
    </Fenetre>
  );
}

/** Rubrique repliable du formulaire : titre (bouton) et, repliée, le résumé de ce qu'elle contient. Repliée, son contenu reste en mémoire. */
function Rubrique({ titre, resume, telephone, ouvertDabord = false, children }: { titre: string; resume: string; telephone: boolean; ouvertDabord?: boolean; children: ReactNode }) {
  const [choix, setChoix] = useState<boolean | null>(null);
  const ouvert = choix ?? (ouvertDabord || !telephone);
  const idCorps = useId();
  return (
    <section className={`rub${ouvert ? ' rub-ouverte' : ''}`}>
      <button type="button" className="rub-tete" aria-expanded={ouvert} aria-controls={idCorps} onClick={() => { setChoix(!ouvert); }}>
        <span className="rub-titre">{titre}</span>
        {!ouvert && <span className="rub-resume">{resume}</span>}
        <Icone nom={ouvert ? 'chevron-up' : 'chevron-down'} />
      </button>
      <div className="rub-corps" id={idCorps} hidden={!ouvert}>{children}</div>
    </section>
  );
}

type ProfilSaisi = { id: string; nb: string; allergenes: string[]; regimes: string[]; enfant?: boolean };

/** Ligne saisie → ligne du groupe ; sans enfants dans le groupe, la marque « Enfant » ne compte pas. */
function versProfil({ id, allergenes, regimes, enfant }: ProfilSaisi, nb: number, avecEnfants: boolean): Profil {
  return { id, nb, allergenes, regimes, ...(avecEnfants && enfant ? { enfant: true } : {}) };
}

/**
 * Allergies et régimes : une ligne par personne, ou par personnes qui ont exactement les mêmes
 * (ex. 1 personne Œuf + Moutarde, 1 personne Œuf seul). Une seule ligne ouverte à la fois ; les autres sont résumées.
 */
function Profils({ profils, avecEnfants, onChange }: { profils: ProfilSaisi[]; avecEnfants: boolean; onChange: (p: ProfilSaisi[]) => void }) {
  const [ouvert, setOuvert] = useState<number | null>(null);
  const [autre, setAutre] = useState('');
  const ouvrir = (i: number | null) => { setOuvert(i); setAutre(''); };
  const modifier = (i: number, f: (p: ProfilSaisi) => ProfilSaisi) => { onChange(profils.map((p, k) => (k === i ? f(p) : p))); };
  // allergie libre (Kiwi…) : ajoutée comme une puce cochée ; « gluten » coche l'allergène Gluten
  const ajouterAutre = (i: number) => {
    const a = allergieSaisie(autre);
    if (a) modifier(i, x => (x.allergenes.includes(a) ? x : { ...x, allergenes: [...x.allergenes, a] }));
    setAutre('');
  };
  return (
    <>
      <p className="niv-aide">Une ligne par personne, ou par personnes qui ont exactement les mêmes allergies et régimes. Une allergie absente de la liste s'écrit à la main : elle est cherchée dans les ingrédients des plats.</p>
      {profils.length === 0 && <div className="ci-label" style={{ color: 'var(--gt)', marginBottom: '0.6rem' }}>Aucune allergie ni régime déclaré.</div>}
      {profils.map((p, i) => {
        const coches = [...p.allergenes, ...p.regimes];
        return (
          <div key={i} className="niv prof">
            <div className="niv-tete">
              <input className="fi2 niv-qte" type="number" min="1" step="1" placeholder="1" aria-label={`Nombre de personnes — ligne ${i + 1}`} value={p.nb}
                onChange={e => { modifier(i, x => ({ ...x, nb: e.target.value })); }} />
              <span className="prof-pers">pers.</span>
              {avecEnfants && <button type="button" className={`prof-enfant${p.enfant ? ' actif' : ''}`} aria-pressed={!!p.enfant} aria-label={`Enfant — ligne ${i + 1}`}
                onClick={() => { modifier(i, x => ({ ...x, enfant: !x.enfant })); }}>{p.enfant && <Icone nom="check" taille={12} />}Enfant</button>}
              <button type="button" className="prof-resume" aria-expanded={ouvert === i} onClick={() => { ouvrir(ouvert === i ? null : i); }}>
                {coches.length ? coches.join(' · ') : 'Choisir les allergies et régimes'}<Icone nom={ouvert === i ? 'chevron-up' : 'chevron-down'} taille={16} />
              </button>
              <button type="button" className="btn-rm" aria-label="Retirer cette ligne" onClick={() => { onChange(profils.filter((_, k) => k !== i)); ouvrir(null); }}><Icone nom="x" /></button>
            </div>
            {ouvert === i && <>
              <div className="prof-sous">Allergies</div>
              <Puces choix={[...ALLERGENES, ...p.allergenes.filter(estAllergieLibre)]} selection={p.allergenes} onChange={v => { modifier(i, x => ({ ...x, allergenes: v })); }} />
              <div className="prof-autre">
                <input className="fi2" aria-label={`Autre allergie ou intolérance — ligne ${i + 1}`} placeholder="Autre allergie (ex: Kiwi)" value={autre}
                  onChange={e => { setAutre(e.target.value); }}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ajouterAutre(i); } }} />
                <button type="button" className="btn-ar" disabled={!autre.trim()} onClick={() => { ajouterAutre(i); }}><Icone nom="plus" />Ajouter</button>
              </div>
              <div className="prof-sous">Régimes</div>
              <Puces choix={REGIMES} selection={p.regimes} onChange={v => { modifier(i, x => ({ ...x, regimes: v })); }} />
            </>}
          </div>
        );
      })}
      <button type="button" className="btn-ar" style={{ marginBottom: '1rem' }} onClick={() => { onChange([...profils, { id: crypto.randomUUID(), nb: '1', allergenes: [], regimes: [] }]); ouvrir(profils.length); }}>
        <Icone nom="plus" />Ajouter une personne</button>
    </>
  );
}

const TYPES = [{ valeur: 'restaurant', libelle: 'Au restaurant' }, { valeur: 'exterieur', libelle: 'Événement extérieur' }] as const;

const NIVEAUX_DE_DEPART = ['Entrée', 'Plat', 'Dessert'];

/**
 * Niveaux du menu du groupe (Entrée, Plat, Dessert… autant que nécessaire) et, pour chaque plat, le nombre commandé à l'avance.
 * Sous chaque plat qui contredit une allergie ou un régime : une ligne par personne à servir autrement, puis le plat qui la remplace.
 * `affiches` = les mêmes niveaux avec les nombres calculés ; les modifications s'écrivent dans `niveaux` (mêmes positions).
 * Avec des enfants, leurs niveaux (menu enfant) suivent ceux des adultes ; chaque public a ses nombres et ses allergies.
 */
function Niveaux({ niveaux, affiches, pax, enfants, personnes, exterieur, onChange }: { niveaux: Niveau[]; affiches: Niveau[]; pax: number; enfants: number; personnes: Profil[]; exterieur: boolean; onChange: (n: Niveau[]) => void }) {
  const { fichesRecette, fiches, events } = useDonnees();
  const [choix, setChoix] = useState<Record<number, string>>({});
  const [libres, setLibres] = useState<Record<number, string>>({});
  const [lien, setLien] = useState<string | null>(null);   // ligne « à la place de » ouverte : « niveau-plat »
  const [pour, setPour] = useState<string | null>(null);   // ligne « pour qui » ouverte : « niveau-plat »
  // lignes de personnes que l'on peut servir avec un plat (celles où quelque chose est coché)
  const choixPersonnes = (n: Niveau) => profilsDe(personnes, n.enfant).filter(p => p.allergenes.length + p.regimes.length > 0)
    .map(p => ({ id: p.id ?? '', libelle: `${libelleNb(p)} — ${[...p.allergenes, ...p.regimes].join(' · ')}` }));
  // sans enfants, les niveaux enfant restent en mémoire (le nombre peut être retapé) mais ne sont ni montrés ni enregistrés
  const visibles = affiches.map((n, i) => ({ n, i })).filter(x => enfants > 0 || !x.n.enfant);
  const premierEnfant = niveaux.findIndex(n => n.enfant);
  const ajouterNiveau = (enfant: boolean) => {
    const a = !enfant && premierEnfant >= 0 ? premierEnfant : niveaux.length;
    onChange([...niveaux.slice(0, a), { nom: '', plats: [], ...(enfant ? { enfant } : {}) }, ...niveaux.slice(a)]);
  };
  const recettes = fichesRecette.filter(f => f.statut !== 'archive').sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  // fiches recette du Hub, puis recettes event de Yokitup (Taste of Paris, Lyon…) : leurs allergènes suivent dans le groupe
  const aAjouter = [
    ...recettes.map(f => ({ valeur: f.id, libelle: f.nom, ...(events.length ? { groupe: 'Fiches recette' } : {}) })),
    ...eventsTries(events).map(r => ({ valeur: PREFIXE_EVENT + r.id, libelle: estUnitaire(r.pour) ? r.nom : `${r.nom} (${r.pour})`, groupe: 'Recettes event' })),
  ];
  const modifier = (i: number, f: (n: Niveau) => Niveau) => { onChange(niveaux.map((n, k) => (k === i ? f(n) : n))); };
  const modifierPlat = (i: number, j: number, f: (p: PlatCompte) => PlatCompte) => { modifier(i, x => ({ ...x, plats: x.plats.map((q, k) => (k === j ? f(q) : q)) })); };
  const echanger = <T,>(l: readonly T[], i: number, d: number): T[] => { const c = [...l]; const [x] = c.splice(i, 1); if (x !== undefined) c.splice(i + d, 0, x); return c; };
  const ajouterRecette = (i: number) => {
    const id = choix[i] || aAjouter[0]?.valeur;
    const ev = id?.startsWith(PREFIXE_EVENT) ? events.find(r => PREFIXE_EVENT + r.id === id) : undefined;
    if (ev) modifier(i, n => ({ ...n, plats: [...n.plats, { texte: ev.nom, event: platEvent(ev), qte: null }] }));
    else if (id && !id.startsWith(PREFIXE_EVENT)) modifier(i, n => ({ ...n, plats: [...n.plats, { frId: id, qte: null }] }));
  };
  const ajouterLibre = (i: number) => {
    const t = (libres[i] ?? '').trim();
    if (!t) return;
    modifier(i, n => ({ ...n, plats: [...n.plats, { texte: t, qte: null }] }));
    setLibres(l => ({ ...l, [i]: '' }));
  };
  const nomDe = (p: Plat) => platAffiche(p, fichesRecette, fiches).nom;
  // choix du plat adapté : alternatives compatibles avec ces personnes, puis les autres plats du niveau, puis toute la carte
  const options = (n: Niveau, i: number, b: PlatCompte, servis: readonly Profil[]) => {
    const cible = clePlat(b);
    const sugg = propositionsPour(affiches, i, b, servis, fichesRecette, fiches).map(pr => ({ valeur: clePlat(pr.plat), libelle: pr.nom, groupe: 'Suggestions' }));
    const vues = new Set([cible, ...sugg.map(o => o.valeur)]);
    const autres = n.plats.filter(p => !vues.has(clePlat(p))).map(p => ({ valeur: clePlat(p), libelle: nomDe(p), groupe: 'Dans ce niveau' }));
    for (const o of autres) vues.add(o.valeur);
    const carte = fichesRecette.filter(f => statutsProposes(n).includes(f.statut) && !vues.has(f.id))
      .sort((x, y) => x.nom.localeCompare(y.nom, 'fr')).map(f => ({ valeur: f.id, libelle: f.nom, groupe: 'Carte' }));
    return [...sugg, ...autres.filter((o, k) => autres.findIndex(x => x.valeur === o.valeur) === k), ...carte];
  };
  const platDe = (n: Niveau, v: string): Plat | undefined => {
    const la = n.plats.find(p => clePlat(p) === v);
    if (la) return 'frId' in la ? { frId: la.frId } : { texte: la.texte, ...(la.event ? { event: la.event } : {}) };
    return fichesRecette.some(f => f.id === v) ? { frId: v } : undefined;
  };
  // changer le plat adapté d'une ligne : les mêmes personnes passent sur le nouveau plat
  const changer = (i: number, j: number, v: string) => {
    const n = niveaux[i];
    const ligne = n?.plats[j];
    const plat = n && platDe(n, v);
    if (!n || !ligne?.remplace || !plat || v === clePlat(ligne)) return;
    const { qte, remplace, pour: ids, saisi } = ligne;
    const dejaLa = n.plats.some((p, k) => k !== j && clePlat(p) === v && (p.remplace === undefined || p.remplace === remplace));
    if (dejaLa && ids?.length) modifier(i, x => servirA({ ...x, plats: x.plats.filter((_, k) => k !== j) }, remplace, ids, plat));
    else modifierPlat(i, j, () => ({ ...plat, qte, remplace, ...(ids ? { pour: ids } : {}), ...(saisi ? { saisi } : {}) }));
  };
  // retirer un plat retire aussi les plats adaptés ajoutés sous lui
  const retirer = (i: number, j: number) => {
    modifier(i, x => {
      const p = x.plats[j];
      const cible = p && !estRemplacant(x, p) ? clePlat(p) : undefined;
      return { ...x, plats: x.plats.filter((q, k) => k !== j && !(cible !== undefined && q.remplace === cible && q.pour?.length)).map(q => (cible !== undefined && q.remplace === cible ? sansRemplace(q) : q)) };
    });
  };

  const attentes = affiches.map(n => n.plats.map(b => (enfants > 0 || !n.enfant ? resteAAdapter(n, b, profilsDe(personnes, n.enfant), fichesRecette, fiches, effectif(n, pax, enfants)) : [])));
  const aChoisir = attentes.flat().reduce((t, l) => t + l.length, 0);
  const concernes = visibles.some(({ n }) => n.plats.some(b => !estRemplacant(n, b) && personnesConcernees(b, profilsDe(personnes, n.enfant), fichesRecette, fiches).length > 0));

  const champNombre = (i: number, j: number, p: PlatCompte, libelle: string) => (
    <input className={`fi2 niv-qte${p.qte !== null && !niveaux[i]?.plats[j]?.saisi ? ' niv-auto' : ''}`} type="number" min="1" step="1" placeholder="—" aria-label={`Nombre — ${libelle}`} value={p.qte ?? ''}
      onChange={e => { const v = e.target.value.trim(); modifierPlat(i, j, q => ({ ...q, qte: v ? Number(v) : null, saisi: true })); }}
      // champ laissé vide : le nombre redevient automatique
      onBlur={e => { if (!e.target.value.trim()) modifierPlat(i, j, q => (q.saisi ? { ...q, saisi: false } : q)); }} />
  );
  const boutonPour = (i: number, j: number, p: PlatCompte, libelle: string, ouvert: boolean) => niveaux[i] && choixPersonnes(niveaux[i]).length > 0 && (
    <button type="button" className={`btn-rm${p.pour?.length || ouvert ? ' actif' : ''}`} aria-label={`Pour qui — ${libelle}`} aria-expanded={ouvert}
      onClick={() => { setPour(ouvert ? null : `${i}-${j}`); }}><Icone nom="users" taille={18} /></button>
  );
  const choixPour = (i: number, j: number, p: PlatCompte) => {
    const basculer = (id: string) => { modifierPlat(i, j, q => {
      const c = { ...q };
      const ids = q.pour ?? [];
      const nouveau = ids.includes(id) ? ids.filter(y => y !== id) : [...ids, id];
      if (nouveau.length) c.pour = nouveau; else delete c.pour;
      return c;
    }); };
    return (
      <div className="niv-remplace niv-pour">
        <span>pour</span>
        <div className="allerg-picker">{(niveaux[i] ? choixPersonnes(niveaux[i]) : []).map(x => {
          const coche = p.pour?.includes(x.id) ?? false;
          return (
            <div key={x.id} className={`allerg-chip${coche ? ' active' : ''}`} tabIndex={0} role="checkbox" aria-checked={coche}
              onClick={() => { basculer(x.id); }}
              onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); basculer(x.id); } }}>
              <span className="achk">{coche && <Icone nom="check" taille={12} />}</span>{x.libelle}
            </div>
          );
        })}</div>
      </div>
    );
  };

  return (
    <>
      <div className="fsect niv-section">{exterieur ? 'Plats à emporter' : 'Niveaux du menu'}
        {concernes && <span className={`niv-etat${aChoisir ? '' : ' niv-etat-ok'}`} role="status">
          <Icone nom={aChoisir ? 'alert' : 'check'} taille={14} />{aChoisir ? (aChoisir > 1 ? `${aChoisir} plats adaptés à choisir` : '1 plat adapté à choisir') : 'Tout est adapté'}</span>}</div>
      <p className="niv-aide">{exterieur
        ? 'Le nombre devant un plat est son nombre de portions : la fiche de fonction calcule les quantités à emporter. Un niveau à un seul plat se compte tout seul.'
        : 'Un temps à un seul plat se compte tout seul ; un nombre tapé à la main est gardé. Les plats à adapter se choisissent juste sous le plat concerné.'}</p>
      {visibles.map(({ n, i }) => {
        const convives = effectif(n, pax, enfants);
        const { total, ecart } = totalNiveau(n, convives);
        const public_ = profilsDe(personnes, n.enfant);
        const avecRestriction = choixPersonnes(n);
        // un plat servi aux adultes et aux enfants : les champs du menu enfant le précisent
        const aria = (t: string) => (n.enfant ? `${t} (enfant)` : t);
        const nom = aria(n.nom || `niveau ${i + 1}`);
        // les plats servis tels quels, dans l'ordre ; chacun suivi de ses plats adaptés
        const bases = n.plats.map((p, j) => ({ p, j })).filter(x => !estRemplacant(n, x.p));
        const deplacer = (rang: number, d: number) => {
          const a = bases[rang]?.j, b = bases[rang + d]?.j;
          if (a === undefined || b === undefined) return;
          modifier(i, x => ({ ...x, plats: x.plats.map((q, k) => x.plats[k === a ? b : k === b ? a : k] ?? q) }));
        };
        return (
          <Fragment key={i}>
          {i === premierEnfant && <>
            <button type="button" className="btn-ar niv-ajouter" onClick={() => { ajouterNiveau(false); }}><Icone nom="plus" />Ajouter un niveau</button>
            <div className="fsect niv-section">Menu enfant<span className="niv-enfants">{enfants} {enfants > 1 ? 'enfants' : 'enfant'}</span></div>
            <p className="niv-aide">Compté sur les enfants. Avec deux desserts au choix, tape le nombre de l'un : l'autre se complète.</p>
          </>}
          <div className="niv">
            <div className="niv-tete">
              <input className="fi2" style={{ flex: 1 }} placeholder="Nom du niveau (ex: Entrée)" aria-label="Nom du niveau" value={n.nom}
                onChange={e => { modifier(i, x => ({ ...x, nom: e.target.value })); }} />
              <button type="button" className="btn-rm" aria-label="Monter ce niveau" disabled={i === 0 || !!niveaux[i - 1]?.enfant !== !!n.enfant} onClick={() => { onChange(echanger(niveaux, i, -1)); }}>↑</button>
              <button type="button" className="btn-rm" aria-label="Descendre ce niveau" disabled={i === niveaux.length - 1 || !!niveaux[i + 1]?.enfant !== !!n.enfant} onClick={() => { onChange(echanger(niveaux, i, 1)); }}>↓</button>
              <button type="button" className="btn-rm" aria-label="Retirer ce niveau" onClick={() => { onChange(niveaux.filter((_, k) => k !== i)); }}><Icone nom="x" /></button>
            </div>
            {n.plats.length === 0 && <div className="ci-label" style={{ color: 'var(--gt)', marginBottom: '0.4rem' }}>Aucun plat pour le moment.</div>}
            {bases.map(({ p, j }, rang) => {
              const libelle = nomDe(p);
              const autres = n.plats.filter(q => clePlat(q) !== clePlat(p)).map(q => ({ valeur: clePlat(q), libelle: nomDe(q) }));
              const voirLien = autres.length > 0 && (p.remplace !== undefined || lien === `${i}-${j}`);
              const voirPour = avecRestriction.length > 0 && pour === `${i}-${j}`;
              const adaptes = n.plats.map((q, k) => ({ q, k })).filter(x => estRemplacant(n, x.q) && x.q.remplace === clePlat(p));
              const enAttente = attentes[i]?.[j] ?? [];
              return (
                <div key={j} className="niv-bloc">
                  <div className="ci niv-plat">
                    {champNombre(i, j, p, aria(libelle))}
                    <span className="ci-label">{libelle}</span>
                    <button type="button" className="btn-rm" aria-label="Monter" disabled={rang === 0} onClick={() => { deplacer(rang, -1); }}>↑</button>
                    <button type="button" className="btn-rm" aria-label="Descendre" disabled={rang === bases.length - 1} onClick={() => { deplacer(rang, 1); }}>↓</button>
                    {autres.length > 0 && adaptes.length === 0 && <button type="button" className={`btn-rm${voirLien ? ' actif' : ''}`} aria-label={`Remplace un plat — ${aria(libelle)}`} aria-expanded={voirLien}
                      onClick={() => { if (p.remplace !== undefined) modifierPlat(i, j, sansRemplace); setLien(voirLien ? null : `${i}-${j}`); }}>⇄</button>}
                    {boutonPour(i, j, p, aria(libelle), voirPour)}
                    <button type="button" className="btn-rm" aria-label="Retirer ce plat" onClick={() => { retirer(i, j); }}><Icone nom="x" /></button>
                  </div>
                  {voirPour && choixPour(i, j, p)}
                  {voirLien && <div className="niv-remplace">
                    <span>à la place de</span>
                    <Selecteur style={{ flex: 1 }} libelle={`Remplace — ${aria(libelle)}`} vide="Choisir le plat remplacé" options={autres} valeur={p.remplace ?? ''}
                      onChange={v => { modifierPlat(i, j, q => (v ? { ...q, remplace: v } : sansRemplace(q))); setLien(null); }} />
                  </div>}
                  {adaptes.map(({ q, k }) => {
                    const nomAdapte = nomDe(q);
                    const qui = restrictionsServies(p, mangeursDe(n, q, public_, fichesRecette, fiches), fichesRecette, fiches);
                    const liste = options(n, i, p, mangeursDe(n, q, public_, fichesRecette, fiches));
                    const voir = avecRestriction.length > 0 && pour === `${i}-${k}`;
                    return (
                      <Fragment key={k}>
                        <div className="niv-adapte niv-adapte-fait">
                          {champNombre(i, k, q, aria(nomAdapte))}
                          <div className="niv-adapte-corps">
                            <Selecteur className="niv-adapte-plat" libelle={`Plat adapté — ${aria(nomAdapte)}`} valeur={clePlat(q)} onChange={v => { changer(i, k, v); }}
                              options={liste.some(o => o.valeur === clePlat(q)) ? liste : [{ valeur: clePlat(q), libelle: nomAdapte }, ...liste]} />
                            <span className="niv-adapte-qui">{qui || `à la place de ${libelle}`}</span>
                          </div>
                          {boutonPour(i, k, q, aria(nomAdapte), voir)}
                          <button type="button" className="btn-rm" aria-label="Retirer ce plat" onClick={() => { retirer(i, k); }}><Icone nom="x" /></button>
                        </div>
                        {voir && choixPour(i, k, q)}
                      </Fragment>
                    );
                  })}
                  {enAttente.map(t => {
                    const qui = restrictionsServies(p, [t], fichesRecette, fiches);
                    return (
                      <div key={t.id} className="niv-adapte niv-adapte-attente">
                        <span className="niv-adapte-qui">{qui}</span>
                        <Selecteur className="niv-adapte-choix" libelle={`Adapté avec — ${aria(libelle)}${enAttente.length > 1 ? ` (${qui})` : ''}`} vide="Choisir le plat" valeur=""
                          options={options(n, i, p, [t]).filter(o => !adaptes.some(x => clePlat(x.q) === o.valeur && (!x.q.pour?.length || x.q.pour.includes(t.id ?? ''))))} onChange={v => { const plat = platDe(n, v); if (plat && t.id) modifier(i, x => servirA(x, clePlat(p), [t.id ?? ''], plat)); }} />
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {total > 0 && !exterieur && <div className={`niv-total${ecart ? ' niv-ecart' : ''}`} role="note">
              Total : {total}{convives > 0 ? ` / ${convives}` : ''} {n.enfant ? 'enfants' : 'pers.'}{ecart < 0 ? ` — il manque ${-ecart}` : ecart > 0 ? ` — ${ecart} de trop` : ''}</div>}
            <div className="niv-ajout">
              <Selecteur style={{ flex: 1 }} libelle={`Fiche recette à ajouter (${nom})`} vide={aAjouter.length ? undefined : 'Aucune fiche recette'}
                options={aAjouter} valeur={choix[i] || aAjouter[0]?.valeur || ''} onChange={v => { setChoix(c => ({ ...c, [i]: v })); }} />
              <button type="button" className="btn btn-o btn-sm" onClick={() => { ajouterRecette(i); }}><Icone nom="plus" />Recette</button>
            </div>
            <div className="niv-ajout">
              <input className="fi2" style={{ flex: 1 }} aria-label={`Plat libre (${nom})`} placeholder="Ou un plat libre" value={libres[i] ?? ''} onChange={e => { setLibres(l => ({ ...l, [i]: e.target.value })); }}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); ajouterLibre(i); } }} />
              <button type="button" className="btn btn-o btn-sm" onClick={() => { ajouterLibre(i); }}><Icone nom="plus" />Libre</button>
            </div>
          </div>
          </Fragment>
        );
      })}
      <button type="button" className="btn-ar" style={{ marginBottom: '1rem' }} onClick={() => { ajouterNiveau(enfants > 0 && premierEnfant >= 0); }}><Icone nom="plus" />{enfants > 0 && premierEnfant >= 0 ? 'Ajouter un niveau enfant' : 'Ajouter un niveau'}</button>
    </>
  );
}
