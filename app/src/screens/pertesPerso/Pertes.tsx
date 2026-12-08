import { useEffect, useId, useMemo, useState } from 'react';
import { RAISONS, UNITES_PERTE, chercherSuggestions, decaler, erreurPerte, lireQuantite, nomCanonique, peutSupprimerPerte, produitsFrequents, produitsPerteProposes, quantiteFr, suggestionsPerte, uniteProposee, type Raison, type UnitePerte } from '../../domain/pertesPerso';
import { ajouterPerte, chargerPertesRecentes, chargerUsages, supprimerPerte } from '../../db/pertesPerso';
import { useDonnees } from '../../etat/Donnees';
import { useMoi } from '../../etat/Session';
import { ChampSuggere } from '../../ui/ChampSuggere';
import { Choix } from '../../ui/Choix';
import { useConfirmer } from '../../ui/Confirmation';
import { Icone } from '../../ui/Icone';
import { useNotifier } from '../../ui/Notifications';
import { BarreJour, usePeriode } from './PertesPerso';

/** Pertes diverses du jour : jamais verrouillées ; chacun supprime les siennes, l'admin toutes. */
export function Pertes({ jour, setJour }: { jour: string; setJour: (d: string) => void }) {
  const { moi, admin } = useMoi();
  const { fiches, fichesRecette } = useDonnees();
  const notifier = useNotifier();
  const confirmer = useConfirmer();
  const id = { produit: useId(), quantite: useId(), precision: useId() };
  const [produit, setProduit] = useState('');
  const [quantite, setQuantite] = useState('');
  const [unite, setUnite] = useState<UnitePerte>('kg');
  const [raison, setRaison] = useState('');
  const [precision, setPrecision] = useState('');
  const [message, setMessage] = useState('');
  const [occupe, setOccupe] = useState(false);
  const { donnees: d, erreur, recharger } = usePeriode(jour, jour, () => occupe);
  // Produits proposés d'emblée et unité retenue : pertes des 2 derniers mois et produits fréquents du repas perso (4 semaines).
  const [recentes, setRecentes] = useState<{ produit: string; unite: UnitePerte }[]>([]);
  const [usages, setUsages] = useState<{ date: string; cle: string }[]>([]);
  const [relire, setRelire] = useState(0);
  useEffect(() => {
    let actif = true;
    chargerPertesRecentes(decaler(jour, -60), jour).then(p => { if (actif) setRecentes(p); }, () => { /* pas de propositions */ });
    chargerUsages(decaler(jour, -28), decaler(jour, -1)).then(u => { if (actif) setUsages(u); }, () => { /* pas de propositions */ });
    return () => { actif = false; };
  }, [jour, relire]);
  const proposes = produitsPerteProposes(recentes, produitsFrequents(usages, (d?.produits ?? []).filter(p => p.actif)));

  const pertes = (d?.pertes ?? []).filter(p => p.date === jour);
  // Ce qui se cherche dans « Produit ou recette » : produits du repas perso, plats hors archives et toutes les fiches techniques.
  const produitsPerso = d?.produits;
  const suggestions = useMemo(() => suggestionsPerte((produitsPerso ?? []).filter(p => p.actif).map(p => p.nom),
    fichesRecette.filter(f => f.statut !== 'archive').map(f => f.nom), fiches.map(f => f.nom)), [produitsPerso, fichesRecette, fiches]);

  // l'unité se remplit seule : dernière perte de ce produit, sinon produit du repas perso, sinon « portion » pour un plat, sinon celle de la fiche technique
  const choisirProduit = (v: string) => {
    setProduit(v);
    const u = uniteProposee(v, recentes, d?.produits ?? [], fichesRecette.map(f => f.nom), fiches);
    if (u) setUnite(u);
  };
  const choisirRaison = (r: string) => { setRaison(r); if (r !== 'Autre') setPrecision(''); };

  const ajouter = async () => {
    const q = lireQuantite(quantite, 10000);
    const err = erreurPerte({ produit, quantite: q, raison, precision });
    setMessage(err);
    if (err || q === null) return;
    setOccupe(true);
    try {
      const r = await ajouterPerte({ date: jour, produit: nomCanonique(produit, suggestions), quantite: q, unite, raison: raison as Raison, precision, par: moi.prenom, email: moi.email });
      if (!r.ok) { setMessage('Non enregistrée : ' + r.message); return; }
      notifier('Perte enregistrée', 'ok');
      setProduit(''); setQuantite(''); setRaison(''); setPrecision('');
      setRelire(n => n + 1);
      await recharger();
    } finally { setOccupe(false); }
  };

  const supprimer = async (pid: string, libelle: string) => {
    if (!await confirmer(`Supprimer cette perte ? ${libelle}`)) return;
    const r = await supprimerPerte(pid);
    if (!r.ok) { notifier('Suppression impossible : ' + r.message, 'err'); return; }
    notifier('Perte supprimée');
    await recharger();
  };

  return (
    <>
      <BarreJour jour={jour} setJour={setJour} />
      {erreur && <div className="pp-statut pp-err">Impossible de charger : {erreur}</div>}
      <div className="cs">
        <div className="cs-title">Déclarer une perte</div>
        <div className="cl pp-form">
          {proposes.length > 0 && <div className="fg2"><span className="fl">Souvent perdus</span>
            <div className="pp-proposes" role="group" aria-label="Souvent perdus">
              {proposes.map(p => (
                <button key={p.nom} type="button" className={`log-filter${produit.trim().toUpperCase() === p.nom ? ' active' : ''}`} aria-pressed={produit.trim().toUpperCase() === p.nom}
                  onClick={() => { choisirProduit(p.nom); }}>{p.nom}</button>
              ))}
            </div></div>}
          <div className="fg2"><label className="fl" htmlFor={id.produit}>Produit ou recette</label>
            <ChampSuggere id={id.produit} valeur={produit} onChange={choisirProduit} chercher={q => chercherSuggestions(suggestions, q)} maxLength={80}
              placeholder="Cherche une fiche technique, un plat, un produit…" /></div>
          <div className="fr">
            <div className="fg2"><label className="fl" htmlFor={id.quantite}>Quantité perdue</label>
              <input className="fi2" id={id.quantite} inputMode="decimal" autoComplete="off" placeholder="0" value={quantite} onChange={e => { setQuantite(e.target.value); }} /></div>
            <div className="fg2"><span className="fl">Unité</span>
              <Choix libelle="Unité" options={UNITES_PERTE.map(u => ({ valeur: u, libelle: u }))} valeur={unite} onChange={setUnite} /></div>
          </div>
          <div className="fg2"><span className="fl">Raison</span>
            <Choix<string> libelle="Raison" options={RAISONS.map(r => ({ valeur: r, libelle: r }))} valeur={raison} onChange={choisirRaison} /></div>
          {raison === 'Autre' && <div className="fg2"><label className="fl" htmlFor={id.precision}>Précision *</label>
            <input className="fi2" id={id.precision} maxLength={300} autoComplete="off" placeholder="Explique la raison" value={precision} onChange={e => { setPrecision(e.target.value); }} /></div>}
          {message && <div className="pp-message" role="alert">{message}</div>}
          <button type="button" className="btn btn-p" disabled={occupe} onClick={() => void ajouter()}><Icone nom="plus" />Ajouter la perte</button>
        </div>
      </div>
      <div className="cs">
        <div className="cs-title">Pertes du jour</div>
        <div className="cl">
          {!d && !erreur && <div className="ci-label">Chargement…</div>}
          {d && !pertes.length && <div className="ci-label">Aucune perte déclarée ce jour-là.</div>}
          {pertes.map(p => (
            <div key={p.id} className="ci pp-perte">
              <div className="pp-nom"><span className="ci-label"><strong>{p.produit}</strong></span>
                <span><span className="tag">{p.raison}</span>{p.precision && <span className="pp-precision">{p.precision}</span>}</span>
                <small>{p.par}{p.heure ? ' · ' + p.heure : ''}</small></div>
              <div className="pp-qte"><strong>{quantiteFr(p.quantite)} {p.unite}</strong>
                {peutSupprimerPerte(p, moi.email, admin) && <button type="button" className="btn-rm" aria-label={`Supprimer la perte ${p.produit}`}
                  onClick={() => void supprimer(p.id, `${p.produit} · ${quantiteFr(p.quantite)} ${p.unite} · ${p.raison}`)}><Icone nom="x" /></button>}</div>
            </div>
          ))}
        </div>
        <div className="ph-sub">Les pertes ne sont jamais verrouillées. Chacun peut supprimer celles qu'il a saisies.</div>
      </div>
    </>
  );
}
