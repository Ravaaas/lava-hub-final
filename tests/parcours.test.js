// Contrat de l'application : les parcours de l'équipe, joués dans un vrai navigateur comme un utilisateur
// (on clique sur des textes visibles, on remplit des champs par leur libellé), avec une base Supabase SIMULÉE.
// Ce test ne connaît rien du code : la nouvelle version de l'app doit le réussir tel quel.
//
// Lancer : npm run parcours (compile l'app puis joue les parcours sur dist/, servi en local)
//   CHROME_PATH = navigateur ; APP_URL = autre adresse à tester (par défaut dist/ servi sur le port 4173) ; SCREENSHOTS = dossier de captures ;
//   SEUL = « mot » pour ne jouer que les scénarios dont le nom le contient.
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
let creerBase, MOT_DE_PASSE, HOST;   // chargés au début du déroulé (module ES)

const CHEMINS = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium-browser', '/usr/bin/chromium',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe'].filter(Boolean);
const NAVIGATEUR = CHEMINS.find(p => fs.existsSync(p));
if (!NAVIGATEUR) { console.error('Aucun navigateur trouvé : définis CHROME_PATH'); process.exit(2); }
let APP_URL = process.env.APP_URL;
const SHOTS = process.env.SCREENSHOTS;
const SEUL = (process.env.SEUL || '').toLowerCase();

// ── Outils injectés dans la page : trouver ce qu'un utilisateur voit ──
const OUTILS = () => {
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const visible = el => { if (!el || !el.getClientRects().length) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden'; };
  // Couche active : fenêtre (modale) ouverte, sinon fiche détaillée plein écran, sinon la page.
  const couche = () => {
    const d = [...document.querySelectorAll('[role=dialog],[aria-modal=true],.mo.open')].filter(visible);
    if (d.length) return d[d.length - 1];
    const f = [...document.querySelectorAll('.fd.open,[data-plein-ecran]')].filter(visible);
    return f.length ? f[f.length - 1] : document.body;
  };
  const CLIQUABLES = 'button,a[href],[role=button],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=link],[role=option]';
  const libelle = el => norm(el.getAttribute('aria-label') || el.innerText || el.value);
  const cliquables = () => [...couche().querySelectorAll(CLIQUABLES)].filter(e => visible(e) && !e.disabled);
  // Tous les éléments cliquables dont le texte vaut `txt` (sinon commence par, sinon contient).
  function tous(txt) {
    const c = norm(txt), els = cliquables();
    for (const test of [l => l === c, l => l.startsWith(c), l => l.includes(c)]) {
      const r = els.filter(e => test(libelle(e)) || test(norm(e.innerText)));
      if (r.length) return r;
    }
    return [];
  }
  // Bouton `txt` situé dans la même ligne (ou carte) qu'un texte `ligne`.
  function dansLigne(ligne, txt) {
    const l = norm(ligne);
    for (const b of tous(txt)) {
      let p = b.parentElement;
      for (let i = 0; p && i < 5; i++, p = p.parentElement) {
        if (tous(txt).filter(x => p.contains(x)).length > 1) break;   // on a dépassé la ligne
        if (norm(p.innerText).includes(l)) return b;
      }
    }
    return null;
  }
  // Champs dont le libellé, le texte d'aide ou l'aria-label vaut `txt`.
  function champs(txt) {
    const c = norm(txt), racine = couche();
    const saisies = [...racine.querySelectorAll('input:not([type=file]),select,textarea,[aria-haspopup=listbox]')].filter(visible);
    const sansEtoile = s => norm(s).replace(/\s*\*$/, '');
    const trouves = [];
    const ajoute = e => { if (e && visible(e) && !trouves.includes(e)) trouves.push(e); };
    for (const exact of [true, false]) {
      const ok = s => exact ? sansEtoile(s) === c : sansEtoile(s).startsWith(c);
      saisies.filter(i => ok(i.getAttribute('aria-label')) || ok(i.placeholder)).forEach(ajoute);
      for (const l of [...racine.querySelectorAll('label,.fl')].filter(visible)) {
        if (!ok(l.innerText)) continue;
        ajoute(l.htmlFor ? document.getElementById(l.htmlFor) : (l.querySelector('input,select,textarea') || l.parentElement.querySelector('input,select,textarea,[aria-haspopup=listbox]')));
      }
      saisies.filter(s => s.matches('[aria-haspopup=listbox]') && sansEtoile(s.innerText) === c).forEach(ajoute);   // liste de choix : par sa valeur affichée
      saisies.filter(s => s.tagName === 'SELECT' && [...s.options].some(o => sansEtoile(o.textContent) === c && o.index === 0)).forEach(ajoute);
      if (trouves.length) return trouves;
    }
    return trouves;
  }
  // Liste de choix (bouton + liste) : on l'ouvre puis on clique l'option, comme un utilisateur.
  async function choisir(el, v) {
    el.click(); await new Promise(r => setTimeout(r, 80));
    const o = [...el.closest('.sel').querySelectorAll('[role=option]')].find(o => norm(o.innerText) === norm(v));
    if (!o) throw new Error(`option « ${v} » absente`);
    o.click(); await new Promise(r => setTimeout(r, 80));
  }
  function remplir(el, v) {
    if (el.matches('[aria-haspopup=listbox]')) return choisir(el, v);
    el.focus();
    if (el.type === 'checkbox') { if (el.checked !== !!v) el.click(); return; }
    if (el.tagName === 'SELECT') {
      const o = [...el.options].find(o => norm(o.textContent) === norm(v)) || [...el.options].find(o => o.value === v);
      if (!o) throw new Error(`option « ${v} » absente`);
      v = o.value;
    }
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  // Notifications affichées ([role=status], [role=alert]) : enregistrées au fil de l'eau.
  const notifs = [];
  new MutationObserver(recs => {
    for (const r of recs) {
      const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      const n = el && el.closest && el.closest('[role=status],[role=alert],.toast');
      if (n && n.textContent.trim()) notifs.push(n.textContent.trim());
    }
  }).observe(document, { subtree: true, childList: true, characterData: true });
  window.__t = { norm, visible, couche, tous, dansLigne, champs, remplir, notifs,
    texte: () => norm(document.body.innerText), texteCouche: () => norm(couche().innerText) };
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const resultats = [];
let scenarioCourant = '';
const check = (nom, ok, detail = '') => {
  resultats.push(!!ok);
  console.log((ok ? 'OK    ' : 'ECHEC ') + `[${scenarioCourant}] ${nom}` + (!ok && detail ? '  → ' + String(detail).slice(0, 300) : ''));
};

// ── Actions d'un utilisateur ──
function actions(page, base) {
  const a = {
    async clic(txt, n = 0) {
      // le défilement est fini avant le clic : sinon son évènement scroll refermerait aussitôt une liste qui vient de s'ouvrir
      const ok = await page.evaluate(async (t, n) => { const e = __t.tous(t)[n]; if (!e) return false; e.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); e.click(); return true; }, txt, n);
      if (!ok) throw new Error(`bouton « ${txt} » introuvable`);
      await sleep(350);
    },
    async clicLigne(ligne, txt) {
      const ok = await page.evaluate((l, t) => { const e = __t.dansLigne(l, t); if (!e) return false; e.scrollIntoView({ block: 'center', behavior: 'instant' }); e.click(); return true; }, ligne, txt);
      if (!ok) throw new Error(`bouton « ${txt} » introuvable dans la ligne « ${ligne} »`);
      await sleep(350);
    },
    // Option d'une liste de choix ouverte (la même chose peut aussi s'écrire ailleurs dans la page)
    async option(txt) {
      const ok = await page.evaluate(t => { const e = [...document.querySelectorAll('[role=option]')].find(o => __t.norm(o.textContent).includes(__t.norm(t))); if (!e) return false; e.click(); return true; }, txt);
      if (!ok) throw new Error(`option « ${txt} » introuvable`);
      await sleep(350);
    },
    existe: txt => page.evaluate(t => __t.tous(t).length > 0, txt),
    // Bouton d'un choix (boutons côte à côte) actuellement retenu
    estActif: txt => page.evaluate(t => __t.tous(t).some(e => e.getAttribute('aria-pressed') === 'true'), txt),
    async remplir(champ, v, n = 0) {
      const ok = await page.evaluate(async (c, v, n) => { const e = __t.champs(c)[n]; if (!e) return false; await __t.remplir(e, v); return true; }, champ, v, n);
      if (!ok) throw new Error(`champ « ${champ} » introuvable`);
      await sleep(150);
    },
    async touche(champ, t) {
      const ok = await page.evaluate(c => { const e = __t.champs(c)[0]; if (e) e.focus(); return !!e; }, champ);
      if (!ok) throw new Error(`champ « ${champ} » introuvable`);
      await page.keyboard.press(t); await sleep(350);
    },
    champ: (c, n = 0) => page.evaluate((c, n) => { const e = __t.champs(c)[n]; return e ? { valeur: e.value, lectureSeule: e.readOnly, desactive: e.disabled, coche: e.checked } : null; }, c, n),
    voit: txt => page.evaluate(t => __t.texte().includes(__t.norm(t)), txt),
    async attend(txt, ms = 6000) {
      try { await page.waitForFunction(t => __t.texte().includes(__t.norm(t)), { timeout: ms, polling: 100 }, txt); return true; } catch (e) { return false; }
    },
    async attendPlus(txt, ms = 6000) {
      try { await page.waitForFunction(t => !__t.texte().includes(__t.norm(t)), { timeout: ms, polling: 100 }, txt); return true; } catch (e) { return false; }
    },
    texte: () => page.evaluate(() => __t.texte()),
    // Les textes apparaissent-ils dans cet ordre ?
    enOrdre: async liste => { const t = await a.texte(); let i = 0; for (const x of liste) { i = t.indexOf(x.toLowerCase(), i); if (i < 0) return false; i += x.length; } return true; },
    marque: () => page.evaluate(() => __t.notifs.length),
    notifsDepuis: m => page.evaluate(m => __t.notifs.slice(m).join(' | '), m),
    async notif(m, re, ms = 5000) {
      const fin = Date.now() + ms;
      while (Date.now() < fin) { const t = await a.notifsDepuis(m); if (re.test(t)) return true; await sleep(100); }
      return false;
    },
    ecritures: (table, methode) => base.etat.ecritures.filter(e => e.table === table && (!methode || e.methode === methode)),
    async attendEcriture(table, methode, ms = 5000) {
      const fin = Date.now() + ms;
      while (Date.now() < fin) { const e = a.ecritures(table, methode); if (e.length) return e[e.length - 1]; await sleep(100); }
      return null;
    },
    // Ouvre un PDF : un nouvel onglet doit afficher un fichier généré (blob:).
    async ouvrePDF(bouton) {
      const nav = page.browser(), avant = new Set(nav.targets());
      await a.clic(bouton);
      const fin = Date.now() + 20000;
      while (Date.now() < fin) {
        const t = nav.targets().find(x => !avant.has(x) && x.url().startsWith('blob:'));
        if (t) { const p = await t.page().catch(() => null); if (p) await p.close().catch(() => {}); return true; }
        await sleep(200);
      }
      return false;
    },
    /** Clique « Imprimer » (impression du navigateur, interceptée) et renvoie ce qui serait imprimé. */
    async imprime(bouton) {
      await page.evaluate(() => { window.__impressions = 0; window.print = () => { window.__impressions++; }; });
      await a.clic(bouton);
      await page.emulateMediaType('print');
      const r = await page.evaluate(() => ({ n: window.__impressions, texte: __t.norm(document.body.innerText) }));
      await page.emulateMediaType(null);
      return r;
    },
    /** Feuille imprimée sur A4 (PDF de Chrome) : nombre de pages et marge haute de la page imprimée (règle @page). */
    async feuilleA4() {
      const pdf = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
      const margeHaute = await page.evaluate(() => {
        const regles = l => [...l].flatMap(r => [r, ...(r.cssRules ? regles(r.cssRules) : [])]);
        const p = [...document.styleSheets].flatMap(f => { try { return regles(f.cssRules); } catch (e) { return []; } }).find(r => r instanceof CSSPageRule);
        return p ? p.style.marginTop : '';
      });
      const taille = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(pdf);
      return { pages: (pdf.match(/\/Type\s*\/Page(?![s\w])/g) || []).length, margeHaute, paysage: !!taille && Number(taille[1]) > Number(taille[2]) };
    },
    async onglet(nom) { await a.clic(nom); await sleep(300); },
    async connexion(equipe, profil, mdp = MOT_DE_PASSE) {
      await a.clic(equipe); await a.clic(profil);
      await a.remplir('Mot de passe', mdp); await a.clic('Se connecter');
      return a.attendClic('Menu du profil');
    },
    async attendClic(txt, ms = 8000) {
      try { await page.waitForFunction(t => __t.tous(t).length > 0, { timeout: ms, polling: 100 }, txt); return true; } catch (e) { return false; }
    },
    async deconnexion() { await a.clic('Menu du profil'); await a.clic('Quitter'); return a.attendClic('Cuisine'); },
  };
  return a;
}

// ── Scénarios ──
const SCENARIOS = [];
const scenario = (nom, options, fn) => SCENARIOS.push({ nom, options, fn });

scenario('Connexion', {}, async (a) => {
  check('écran d\'accueil : Cuisine et Salle', await a.existe('Cuisine') && await a.existe('Salle'));
  await a.clic('Cuisine');
  check('profils Cuisine classés par hiérarchie (Admin, Chef, Chef de partie)', await a.enOrdre(['Alexandre RAVASIO', 'Hugo PETIT', 'Julie MARTIN']));
  check('profil sans compte : « Première connexion »', /julie martin.*première connexion/.test(await a.texte()));
  await a.clic('Retour'); await a.clic('Salle');
  check('profils Salle : actifs seulement', await a.voit('Paul BERNARD') && !(await a.voit('Léa')));
  await a.clic('Retour'); await a.clic('Cuisine'); await a.clic('Alexandre RAVASIO');
  await a.remplir('Mot de passe', 'faux'); await a.clic('Se connecter');
  check('mauvais mot de passe : message clair', await a.attend('Mot de passe incorrect'));
  await a.remplir('Mot de passe', MOT_DE_PASSE); await a.clic('Se connecter');
  check('connexion admin', await a.attendClic('Menu du profil'));
  check('admin : Journal, Config, Nouvelle fiche', await a.existe('Journal') && await a.existe('Config') && await a.existe('Nouvelle fiche'));
  // changement de mot de passe
  await a.clic('Menu du profil'); await a.clic('Mot de passe');
  await a.remplir('Nouveau mot de passe', 'court'); await a.remplir('Répète-le', 'court');
  await a.clic('Enregistrer');
  check('nouveau mot de passe trop court refusé', await a.attend('8 caractères minimum'));
  let m = await a.marque();
  await a.remplir('Nouveau mot de passe', 'nouveau-mdp-2026'); await a.remplir('Répète-le', 'nouveau-mdp-2026');
  await a.clic('Enregistrer');
  check('mot de passe changé', await a.notif(m, /mot de passe modifié/i) && a.ecritures('auth', 'PUT').length === 1);
  check('déconnexion : retour à l\'accueil', await a.deconnexion());
});

scenario('Première connexion', {}, async (a) => {
  await a.clic('Cuisine'); await a.clic('Julie MARTIN');
  check('code, deux champs et « Créer mon mot de passe »', await a.existe('Créer mon mot de passe') && !!(await a.champ('Répète le mot de passe')) && !!(await a.champ('Code donné par un admin')));
  await a.remplir('Mot de passe', 'mon-mot-de-passe'); await a.remplir('Répète le mot de passe', 'mon-mot-de-passe'); await a.clic('Créer mon mot de passe');
  check('sans code : refusé avant tout envoi', await a.attend('Saisis le code donné par un admin'));
  await a.remplir('Code donné par un admin', 'faux-code');
  await a.remplir('Mot de passe', 'abc'); await a.remplir('Répète le mot de passe', 'abc'); await a.clic('Créer mon mot de passe');
  check('moins de 8 caractères refusé', await a.attend('8 caractères minimum'));
  await a.remplir('Mot de passe', 'mon-mot-de-passe'); await a.remplir('Répète le mot de passe', 'autre-chose'); await a.clic('Créer mon mot de passe');
  check('mots de passe différents refusés', await a.attend('différents'));
  check('rien envoyé tant que c\'est invalide', a.ecritures('fonction equipe').length === 0);
  await a.remplir('Mot de passe', 'mon-mot-de-passe'); await a.remplir('Répète le mot de passe', 'mon-mot-de-passe'); await a.clic('Créer mon mot de passe');
  check('mauvais code : compte non créé', await a.attend('Code incorrect') && !(await a.existe('Menu du profil')));
  // le code se saisit comme il est dicté : minuscules et tiret acceptés
  await a.remplir('Code donné par un admin', 'k7m2-9qxd'); await a.clic('Créer mon mot de passe');
  check('compte activé puis connecté', await a.attendClic('Menu du profil') && a.ecritures('fonction equipe').some(e => e.corps.action === 'activer' && e.corps.email === 'julie.martin@lava-hub.local'));
  check('rôle cuisine : lecture seule (ni Nouvelle fiche, ni Journal, ni Config)', !(await a.existe('Nouvelle fiche')) && !(await a.existe('Journal')) && !(await a.existe('Config')));
  await a.onglet('Fiche Recette');
  check('rôle cuisine : ni Best of ni Archive', !(await a.existe('Archive')) && !(await a.existe('Best of')) && await a.existe('Partages'));
  await a.onglet('Groupes');
  check('rôle cuisine : pas de Nouveau groupe ni de Contacts', !(await a.existe('Nouveau groupe')) && !(await a.existe('Contacts')));
  await a.clic('Séminaire Dupont');
  check('rôle cuisine : nom du référent, sans email ni téléphone', await a.attend('Claire Dupont') && await a.enOrdre(['Référent et règlement', 'Référent', 'Claire Dupont', 'Règlement', 'Rien reçu']) && !(await a.voit('Coordonnées du référent')) && !(await a.voit('claire.dupont@exemple.fr')) && !(await a.voit('06 12 34 56 78')));
  await a.clic('Retour');
  await a.deconnexion(); await a.clic('Cuisine');
  check('après activation : plus de « Première connexion »', !/julie martin.{0,40}première connexion/.test(await a.texte()));
});

scenario('Rôle salle', {}, async (a) => {
  check('connexion salle', await a.connexion('Salle', 'Paul BERNARD'));
  check('salle : pas de Nouvelle fiche', !(await a.existe('Nouvelle fiche')));
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Déjeuner Martin'); await a.remplir('Nombre de personnes', '6');
  await a.clic('Enregistrer');
  check('salle : peut créer un groupe', !!(await a.attendEcriture('groupes', 'POST')) && await a.attend('Déjeuner Martin'));
  check('salle : pas d\'onglet Pertes & Perso', !(await a.existe('Pertes & Perso')));
});

scenario('Fiches techniques', {}, async (a, page) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  check('3 fiches listées', await a.voit('VELOUTÉ CURRY') && await a.voit('CROUSTILLANT SARRASIN') && await a.voit('GANACHE CHOCOLAT'));
  await a.remplir('Rechercher…', 'curry');
  check('recherche par nom', await a.attendPlus('GANACHE CHOCOLAT') && await a.voit('VELOUTÉ CURRY'));
  await a.remplir('Rechercher…', 'veloute');
  check('recherche sans les accents', await a.attend('VELOUTÉ CURRY') && await a.attendPlus('GANACHE CHOCOLAT'));
  await a.remplir('Rechercher…', 'sarrasin');
  check('recherche par ingrédient', await a.attend('GANACHE CHOCOLAT') && !(await a.voit('VELOUTÉ CURRY')));
  await a.remplir('Rechercher…', '');
  await a.remplir('Catégorie', 'Dessert');
  check('filtre par catégorie', await a.attendPlus('VELOUTÉ CURRY') && await a.voit('GANACHE CHOCOLAT'));
  await a.remplir('Catégorie', 'Toutes les catégories');
  // détail
  await a.clic('VELOUTÉ CURRY');
  check('détail : ingrédients, quantités, process, conditionnement', await a.attend('CRÈME') && await a.voit('500 g') && await a.voit('Chauffer la crème') && await a.voit('Sac sous vide'));
  await a.remplir('Nombre de portions', '2');
  check('portions ×2 : quantités doublées', await a.attend('1000 g'));
  const impFT = await a.imprime('Imprimer');
  check('fiche technique : impression de la fiche seule, portions comprises', impFT.n === 1 && impFT.texte.includes('fiche technique') && impFT.texte.includes('1000 g')
    && !impFT.texte.includes('retour') && !impFT.texte.includes('croustillant sarrasin'), impFT.texte.slice(0, 200));
  const a4 = await a.feuilleA4();
  check('impression A4 : 1 page, commencée à 4 cm du haut de chaque page', a4.pages === 1 && a4.margeHaute === '40mm', JSON.stringify(a4));
  await a.clic('Retour');
  // création
  await a.clic('Nouvelle fiche');
  await page.keyboard.press('Escape'); await sleep(300);
  check('Échap ferme la fenêtre', !(await a.existe('Enregistrer')));
  await a.clic('Nouvelle fiche');
  await a.remplir('Nom', 'jus de veau'); await a.remplir('Catégorie', 'Sauce'); await a.remplir('Quantité nette', '3 L');
  await a.remplir('Ingrédient', 'os de veau'); await a.remplir('Qté', '2');
  await a.remplir('Étape 1', 'Rôtir les os');
  await a.clic('Céleri');
  let m = await a.marque();
  await a.clic('Enregistrer');
  const cree = await a.attendEcriture('fiches', 'POST');
  check('création enregistrée (nom en majuscules, ingrédient, process, allergène)', cree && cree.corps.nom === 'JUS DE VEAU' && cree.corps.categorie === 'Sauce' && cree.corps.allergenes === 'Céleri'
    && cree.corps.ingredients[0].nom === 'OS DE VEAU' && cree.corps.ingredients[0].quantite === '2' && cree.corps.process[0] === 'Rôtir les os', JSON.stringify(cree && cree.corps));
  check('création : confirmée, listée et journalisée', await a.notif(m, /enregistrée/i) && await a.attend('JUS DE VEAU') && a.ecritures('audit_log', 'POST').some(e => /création/.test(e.corps.action) && e.corps.fiche_nom === 'JUS DE VEAU'));
  // doublon
  await a.clic('Nouvelle fiche'); await a.remplir('Nom', 'velouté curry');
  m = await a.marque(); await a.clic('Enregistrer');
  check('doublon refusé', await a.notif(m, /existe déjà/i) && a.ecritures('fiches', 'POST').length === 1);
  await a.clic('Annuler');
  // modification
  await a.clic('VELOUTÉ CURRY'); await a.clic('Modifier');
  await a.remplir('Quantité nette', '3 kg');
  await a.clic('Enregistrer');
  const modif = await a.attendEcriture('fiches', 'PATCH');
  check('modification enregistrée sur la bonne fiche', modif && modif.filtre.id === 'eq.f1' && modif.corps.quantite_nette === '3 kg', JSON.stringify(modif));
  await sleep(500);
  check('détail à jour après la modification', await a.attend('3 kg'));
  await a.clic('Retour');
  check('modification journalisée avec le détail', a.ecritures('audit_log', 'POST').some(e => (e.corps.detail || []).some(d => /Quantité nette : 2 kg → 3 kg/.test(d))));
  // copie
  await a.clic('GANACHE CHOCOLAT'); await a.clic('Copier');
  check('copie d\'une fiche', await a.attend('COPIE DE GANACHE CHOCOLAT'));
  // suppression avec avertissement
  await a.clic('CROUSTILLANT SARRASIN'); await a.clic('Supprimer');
  const avert = await a.texte();
  check('suppression : prévient des fiches qui l\'utilisent', /ganache chocolat/.test(avert) && /cassolette de saint-jacques/.test(avert));
  await a.clic('Supprimer');
  const sup = await a.attendEcriture('fiches', 'DELETE');
  check('suppression enregistrée', sup && sup.filtre.id === 'eq.f2' && await a.attendPlus('CROUSTILLANT SARRASIN'));
});

scenario('Refus des droits', { refuserEcritures: true }, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.clic('Nouvelle fiche'); await a.remplir('Nom', 'fiche refusée');
  let m = await a.marque(); await a.clic('Enregistrer');
  check('création refusée par la base : erreur affichée, pas de faux succès', await a.notif(m, /impossible|erreur|droits/i) && !/enregistrée/i.test(await a.notifsDepuis(m)));
  await a.clic('Annuler');
  check('fiche refusée absente de la liste', !(await a.voit('FICHE REFUSÉE')));
  await a.clic('VELOUTÉ CURRY'); await a.clic('Modifier'); await a.remplir('Quantité nette', '9 kg');
  m = await a.marque(); await a.clic('Enregistrer');
  check('modification refusée (0 ligne) : erreur affichée', await a.notif(m, /impossible|erreur|droits/i) && !/modifiée/i.test(await a.notifsDepuis(m)));
});

scenario('Fiches recette', {}, async (a, page) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Fiche Recette');
  check('onglets de statut (admin)', await a.existe('Carte du soir') && await a.existe('Partages') && await a.existe('Lunch') && await a.existe('Best of') && await a.existe('Archive'));
  check('Carte du soir : ses plats et leurs allergènes', await a.attend('CASSOLETTE DE SAINT-JACQUES') && await a.voit('TARTE AU CITRON') && await a.voit('Céleri') && !(await a.voit('HOUMOUS BETTERAVE')));
  await a.clic('Partages');
  check('Partages', await a.attend('HOUMOUS BETTERAVE') && !(await a.voit('TARTE AU CITRON')));
  await a.clic('Archive');
  check('Archive', await a.attend('ANCIEN PLAT'));
  await a.clic('Carte du soir');
  await a.clic('CASSOLETTE DE SAINT-JACQUES');
  check('détail : éléments, grammages, élément libre, allergènes', await a.attend('VELOUTÉ CURRY') && await a.voit('80g') && await a.voit('Herbes fraîches') && await a.voit('Allergènes'));
  check('détail : pas de « modifié par »', !(await a.voit('modifié par')));
  await a.clic('Retour');
  // création avec photo portrait
  await a.clic('Nouvelle fiche recette');
  await a.remplir('Nom du plat', 'Tartare de boeuf'); await a.clic('Partages');
  await a.remplir('Rechercher une fiche technique…', 'velo');
  await a.clicLigne('VELOUTÉ CURRY', 'Ajouter');
  await a.remplir('Grammage', '60g');
  await a.remplir('Élément libre', 'câpres'); await a.touche('Élément libre', 'Enter');
  check('allergènes calculés depuis les fiches liées', /céleri, lactose/.test(await a.texte()));
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 900; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 600, 900); return c.toDataURL('image/png').split(',')[1]; });
  const fichier = path.join(os.tmpdir(), 'lava-portrait.png'); fs.writeFileSync(fichier, Buffer.from(png, 'base64'));
  const entree = await page.evaluateHandle(() => [...__t.couche().querySelectorAll('input[type=file]')][0]);
  await entree.asElement().uploadFile(fichier); await sleep(800);
  await a.clic('Enregistrer');
  const cree = await a.attendEcriture('fiches_recette', 'POST');
  const sr = cree && cree.corps.sous_recettes;
  check('création : statut, allergènes, éléments dans l\'ordre', cree && cree.corps.nom === 'Tartare de boeuf' && cree.corps.statut === 'partages' && cree.corps.allergenes === 'Céleri, Lactose'
    && sr.length === 2 && sr[0].id === 'f1' && sr[0].grammage === '60g' && sr[1].text === 'câpres', JSON.stringify(cree && { ...cree.corps, photo: undefined }));
  const ratio = cree && cree.corps.photo ? await page.evaluate(src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i.width / i.height); i.src = src; }), cree.corps.photo) : 0;
  check('photo portrait enregistrée recadrée en 16/10 (JPEG)', Math.abs(ratio - 1.6) < 0.02 && /^data:image\/jpeg/.test(cree.corps.photo), ratio);
  // modification depuis la fiche ouverte
  await a.clic('CASSOLETTE DE SAINT-JACQUES'); await a.clic('Modifier');
  await a.remplir('Nom du plat', 'CASSOLETTE DE ST-JACQUES'); await a.remplir('Nom court', 'saint-jacques'); await a.clic('Enregistrer');
  const modif = await a.attendEcriture('fiches_recette', 'PATCH');
  check('modification enregistrée (nom court en capitales), fiche ouverte à jour', modif && modif.filtre.id === 'eq.r1' && modif.corps.nom_court === 'SAINT-JACQUES' && await page.waitForFunction(() => /cassolette de st-jacques/.test(__t.texteCouche()), { timeout: 5000 }).then(() => true, () => false));
  await a.clic('Retour');
  // impression puis suppression
  await a.clic('Carte du soir'); await a.clic('TARTE AU CITRON');
  const impFR = await a.imprime('Imprimer');
  check('fiche recette : impression de la fiche seule', impFR.n === 1 && impFR.texte.includes('fiche recette') && impFR.texte.includes('tarte au citron')
    && !impFR.texte.includes('retour') && !impFR.texte.includes('cassolette'), impFR.texte.slice(0, 200));
  await a.clic('Supprimer'); await a.clic('Supprimer');
  const sup = await a.attendEcriture('fiches_recette', 'DELETE');
  check('suppression', sup && sup.filtre.id === 'eq.r2');
});

scenario('Fiches recette — Event', {}, async (a, page) => {
  check('connexion cuisine', await a.connexion('Cuisine', 'Hugo PETIT'));
  await a.onglet('Fiche Recette');
  await a.clic('Event');
  check('onglet Event : recettes event de Yokitup, par nom, avec leur lot et leurs allergènes', await a.attend('2 recettes event') && await a.enOrdre(['BROCHE LYON', '2 ingrédients · Pour 95 kg', 'Soja', 'LANGOUSTINE TASTE OF PARIS 2026', '3 ingrédients · Pour 1 pièce', 'Crustacé'])
    && !(await a.voit('CASSOLETTE DE SAINT-JACQUES')), (await a.texte()).slice(0, 400));
  check('onglet Event : pas de création de fiche', !(await a.existe('Nouvelle fiche recette')));
  await a.remplir('Rechercher…', 'langou');
  check('recherche', await a.attendPlus('BROCHE LYON') && await a.voit('LANGOUSTINE TASTE OF PARIS 2026'));
  await a.clic('LANGOUSTINE TASTE OF PARIS 2026');
  check('fiche : allergènes et traces calculés par Yokitup', await a.attend('Recette event') && await a.enOrdre(['Allergènes', 'Crustacé', 'Lactose', 'Traces', 'Gluten']));
  check('fiche : ingrédients, allergènes et quantités, sous-recette signalée', await a.enOrdre(['Ingrédients', 'pour 1 pièce', 'LANGOUSTINE', 'Crustacé', '1 pièce', 'CREME HERBE TASTE OF PARIS · sous-recette', 'Lactose', '15 g', 'PAIN PANKO', 'traces de gluten', '5 g']), (await a.texte()).slice(0, 600));
  check('fiche : modifiable seulement dans Yokitup', await a.voit('pour la modifier, la changer dans Yokitup') && !(await a.existe('Modifier')) && !(await a.existe('Supprimer')));
  const imp = await a.imprime('Imprimer');
  check('impression : la fiche seule, sans la note écran', imp.n === 1 && imp.texte.includes('recette event') && imp.texte.includes('langoustine taste of paris 2026') && imp.texte.includes('15 g')
    && !imp.texte.includes('retour') && !imp.texte.includes('broche lyon') && !imp.texte.includes('changer dans yokitup'), imp.texte.slice(0, 300));
  await page.emulateMediaType('print');
  const a4 = await a.feuilleA4();
  await page.emulateMediaType(null);
  check('impression : une page A4, 4 cm en haut', a4.pages === 1 && a4.margeHaute === '40mm' && !a4.paysage, JSON.stringify(a4));
});

scenario('Menus', {}, async (a, page, base) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Menus');
  await a.clic('Créer les 4 menus');
  check('4 menus créés', !!(await a.attendEcriture('lava_config', 'POST')) && await a.existe('Lunch') && await a.existe('3 temps') && await a.existe('5 temps'));
  await a.clic('Carte du soir');
  check('Carte du soir = Partages, Plat, Dessert', await a.enOrdre(['Partages', 'Plat', 'Dessert']));
  await a.clic('3 temps');
  check('3 temps = Temps 1, 2, 3', await a.enOrdre(['Temps 1', 'Temps 2', 'Temps 3']));
  await a.clic('5 temps');
  check('5 temps = Temps 1 à 5', await a.enOrdre(['Temps 1', 'Temps 2', 'Temps 3', 'Temps 4', 'Temps 5']));
  await a.clic('3 temps'); await a.clic('Modifier');
  const nom = await a.champ('Nom');
  check('menu à temps fixes verrouillé', nom && nom.lectureSeule && !(await a.existe('Ajouter un temps')) && !(await a.existe('Retirer ce temps')));
  await a.clic('Annuler');
  await a.clic('Carte du soir'); await a.clic('Modifier');
  // chaque temps a sa liste des fiches recette (la 1re option est la 1re fiche par ordre alphabétique)
  await a.remplir('ANCIEN PLAT', 'CASSOLETTE DE SAINT-JACQUES', 1); await a.clic('Recette', 1);   // dans « Plat »
  await a.remplir('Ou un plat libre', 'Mignardises maison', 2); await a.clic('Libre', 2);   // dans « Dessert »
  // pendant que ce formulaire est ouvert, un collègue enregistre un autre menu
  base.db.lava_config.find(c => c.id === 'menus').data.items.find(m => m.nom === 'Lunch').services[0].plats.push({ text: 'Plat du collègue' });
  await a.clic('Enregistrer');
  check('menu enregistré : plat, ses éléments, allergènes, plat libre', await a.attend('CASSOLETTE DE SAINT-JACQUES') && await a.voit('VELOUTÉ CURRY · CROUSTILLANT SARRASIN') && await a.voit('Céleri') && await a.voit('Mignardises maison'));
  const ecrit = a.ecritures('lava_config', 'POST').at(-1).corps.data.items;
  check('le menu enregistré entre-temps par un collègue n\'est pas écrasé', ecrit.some(m => m.services.some(s => s.plats.some(p => p.text === 'Mignardises maison')))
    && ecrit.find(m => m.nom === 'Lunch').services[0].plats.some(p => p.text === 'Plat du collègue'), JSON.stringify(ecrit));
  check('plats rangés dans le bon temps', await a.enOrdre(['Partages', 'Plat', 'CASSOLETTE DE SAINT-JACQUES', 'Dessert', 'Mignardises maison']));
  const impM = await a.imprime('Imprimer');
  check('menu : impression de la feuille seule', impM.n === 1 && impM.texte.includes('carte du soir') && impM.texte.includes('mignardises maison')
    && !impM.texte.includes('nouveau menu') && !impM.texte.includes('5 temps'), impM.texte.slice(0, 200));
  const a4M = await a.feuilleA4();
  check('menu imprimé : 1 page A4, allergènes sur la ligne du plat', a4M.pages === 1 && a4M.margeHaute === '40mm', JSON.stringify(a4M));
});

scenario('Anciens menus', { anciensMenus: true }, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Menus'); await a.clic('Carte du soir');
  check('Carte du soir d\'avant : chaque plat reste dans son temps', await a.enOrdre(['Partages', 'Plat', 'CASSOLETTE DE SAINT-JACQUES', 'Dessert', 'TARTE AU CITRON']));
  await a.clic('3 temps');
  check('3 temps d\'avant : affiché en Temps 1, 2, 3', await a.enOrdre(['Temps 1', 'Temps 2', 'CASSOLETTE DE SAINT-JACQUES', 'Temps 3']) && !(await a.voit('Entrée')));
});

scenario('Allergènes peut-être oubliés', {}, async (a, page, base) => {
  base.db.fiches.push({ id: 'f9', nom: 'MOELLEUX TEST', categorie: 'Dessert', quantite_nette: '', conditionnement: '[]', allergenes: '', ingredients: [{ nom: 'OEUFS ENTIERS', quantite: '4', unite: 'pièce' }, { nom: 'LAIT DE COCO', quantite: '100', unite: 'g' }], process: [] });
  base.db.fiches_recette.push({ id: 'r9', nom: 'DESSERT TEST', statut: 'carte', allergenes: '', sous_recettes: [{ id: 'f9', grammage: '' }, { text: 'Amandes torréfiées', grammage: '' }], photo: null });
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.clic('MOELLEUX TEST');
  check('fiche technique : œuf signalé avec son ingrédient, pas le lait de coco', await a.attend('Allergène peut-être oublié') && await a.voit('d\'après « OEUFS ENTIERS »') && !(await a.voit('d\'après « LAIT DE COCO »')));
  const imp = await a.imprime('Imprimer');
  check('l\'alerte ne s\'imprime pas', !imp.texte.includes('peut-être oublié'), imp.texte.slice(0, 200));
  await a.clic('Modifier'); await a.clic('Cocher Œuf');
  // la fiche reste affichée derrière la fenêtre : on ne regarde que le formulaire
  const formulaire = await page.evaluate(() => ({ texte: __t.texteCouche(), oeuf: [...__t.couche().querySelectorAll('[role=checkbox][aria-checked=true]')].some(b => b.innerText.trim() === 'Œuf') }));
  check('formulaire : « Cocher » ajoute l\'allergène et retire l\'alerte', formulaire.oeuf && !formulaire.texte.includes('peut-être oublié'), JSON.stringify(formulaire));
  await a.clic('Annuler'); await a.clic('Retour');
  await a.onglet('Fiche Recette'); await a.clic('DESSERT TEST');
  check('fiche recette : fiche liée incomplète et élément écrit à la main', await a.attend('Allergènes peut-être oubliés') && await a.voit('d\'après « MOELLEUX TEST »') && await a.voit('d\'après « Amandes torréfiées »'));
  await a.clic('Modifier');
  check('formulaire fiche recette : l\'élément écrit à la main est signalé, sans allergène coché', await a.attendClic('Cocher Fruit à coque') && (await page.evaluate(() => __t.texteCouche())).includes('allergènes : aucun'));
  await a.clic('Cocher Fruit à coque');
  const frForm = await page.evaluate(() => __t.texteCouche());
  check('« Cocher » met l\'allergène sur l\'élément et dans les allergènes du plat', frForm.includes('allergènes : fruit à coque') && !frForm.includes('peut-être oublié'), frForm.slice(0, 300));
  await a.clic('Allergènes — Amandes torréfiées'); await a.clic('Sésame'); await a.clic('Enregistrer');
  const frAl = await a.attendEcriture('fiches_recette', 'PATCH');
  check('allergènes de l\'élément enregistrés avec lui, dans l\'ordre de la liste', frAl && JSON.stringify(frAl.corps.sous_recettes[1]) === JSON.stringify({ text: 'Amandes torréfiées', allergenes: ['Fruit à coque', 'Sésame'], grammage: '' })
    && frAl.corps.allergenes === 'Fruit à coque, Sésame', JSON.stringify(frAl && frAl.corps));
  await a.clic('Retour'); await a.deconnexion();
  await a.connexion('Cuisine', 'Hugo PETIT');
  await a.onglet('Fiche Technique'); await a.clic('MOELLEUX TEST');
  check('cuisine : pas d\'alerte (réservée aux admins)', await a.attend('OEUFS ENTIERS') && !(await a.voit('peut-être oublié')));
});

scenario('Fiche allergènes', { anciensMenus: true, ficheImprimee: true }, async (a, page, base) => {
  // un plat servi seulement au Lunch, au nom long sans nom court : section Lunch, premier élément du nom ; la tarte a un nom court
  base.db.fiches_recette.push({ id: 'r5', nom: 'SOUPE DU JOUR, CROÛTONS, HERBES', statut: 'lunch', allergenes: 'Gluten', sous_recettes: [], photo: null });
  base.db.fiches_recette.find(f => f.id === 'r2').nom_court = 'TARTE AU CITRON';
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Menus');
  // fiche de la carte imprimée quand la tarte n'avait que du Gluten : la base lui compte maintenant aussi le Lactose
  check('carte changée depuis l\'impression : pastille « À réimprimer » et détail', await a.attend('À réimprimer') && await a.voit('Fiche allergènes à réimprimer')
    && await a.voit('TARTE AU CITRON : + Lactose') && await a.voit('par Alexandre'));
  await a.clic('Voir la fiche allergènes');
  check('une seule fiche : le tableau seul, tous les plats de la carte dans l\'ordre du repas, Lunch à la fin, sans les menus ni les archives', await a.attend('Mollusque')
    && await a.enOrdre(['Plat', 'Gluten', 'Mollusque', 'Partages', 'HOUMOUS BETTERAVE', 'Plats', 'CASSOLETTE DE SAINT-JACQUES', 'Desserts', 'TARTE AU CITRON', 'Lunch', 'SOUPE DU JOUR'])
    && !(await a.voit('CROÛTONS')) && !(await a.voit('Édition du')) && !(await a.voit('présent dans le plat'))
    && !(await a.voit('ANCIEN PLAT')) && !(await a.existe('3 temps')));
  const ronds = await page.evaluate(() => [...document.querySelectorAll('.alg-table tbody tr')].filter(r => r.querySelector('.alg-plat'))
    .map(r => r.querySelector('.alg-plat').innerText.trim().split('\n')[0] + ':' + [...r.querySelectorAll('.alg-x')].map(x => x.getAttribute('aria-label')).join(',')));
  check('fiche allergènes : un rond par allergène du plat', JSON.stringify(ronds) === JSON.stringify(['HOUMOUS BETTERAVE:Sésame', 'CASSOLETTE DE SAINT-JACQUES:Gluten,Lactose,Céleri', 'TARTE AU CITRON:Gluten,Lactose', 'SOUPE DU JOUR:Gluten']), JSON.stringify(ronds));
  const imp = await a.imprime('Imprimer');
  check('fiche allergènes : impression de la feuille seule', imp.n === 1 && imp.texte.includes('mollusque') && imp.texte.includes('tarte au citron') && !imp.texte.includes('fiche allergènes') && !imp.texte.includes('à réimprimer') && !imp.texte.includes('les menus'), imp.texte.slice(0, 200));
  const a4 = await a.feuilleA4();
  check('fiche allergènes : 1 page A4 en paysage, marge haute de 4 cm', a4.pages === 1 && a4.paysage && a4.margeHaute === '40mm', JSON.stringify(a4));
  check('après l\'impression : « bien sortie ? »', await a.attend('bien sortie de l\'imprimante'));
  await a.clic('Pas encore'); await sleep(300);
  check('impression annulée : rien de noté, l\'alerte reste', a.ecritures('allergenes_imprimes', 'POST').length === 0 && await a.voit('À réimprimer'));
  await a.imprime('Imprimer'); await a.clic('Oui, elle est imprimée');
  const ecrit = await a.attendEcriture('allergenes_imprimes', 'POST');
  check('impression retenue : plats et allergènes tels qu\'imprimés', ecrit && ecrit.corps.menu_id === 'carte' && JSON.stringify(ecrit.corps.lignes.map(l => [l.nom, l.allergenes]))
    === JSON.stringify([['HOUMOUS BETTERAVE', ['Sésame']], ['CASSOLETTE DE SAINT-JACQUES', ['Céleri', 'Gluten', 'Lactose']], ['TARTE AU CITRON', ['Gluten', 'Lactose']], ['SOUPE DU JOUR', ['Gluten']]]), JSON.stringify(ecrit && ecrit.corps));
  check('réimprimée : plus d\'alerte, fiche à jour', await a.attendPlus('À réimprimer') && await a.attend('Fiche allergènes à jour'));
  // un allergène ajouté sur une fiche technique d'un plat de la carte → la fiche recette suit (base) → la fiche est à réimprimer
  await a.onglet('Fiche Technique'); await a.clic('VELOUTÉ CURRY'); await a.clic('Modifier');
  await a.clic('Moutarde'); await a.clic('Enregistrer');
  await a.attendEcriture('fiches', 'PATCH'); await sleep(500);
  await a.clic('Retour'); await a.onglet('Menus');
  check('allergène ajouté sur une fiche technique : « À réimprimer » revient avec le détail', await a.attend('À réimprimer') && await a.voit('CASSOLETTE DE SAINT-JACQUES : + Moutarde'));
  // les menus restent consultables à côté
  await a.clic('Les menus');
  check('les menus restent affichés', await a.attend('Carte du soir') && await a.existe('3 temps'));
});

scenario('Fiche allergènes — jamais imprimée', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Menus'); await a.clic('Fiche allergènes');
  check('jamais imprimée : pas d\'alerte, explication', await a.attend('jamais imprimée depuis le Hub') && !(await a.voit('À réimprimer')));
  await a.clic('Marquer comme imprimée'); await a.clic('Marquer comme imprimée');
  const note = a.ecritures('allergenes_imprimes', 'POST').find(e => e.corps.menu_id === 'carte');
  check('marquée comme imprimée sans impression', !!note && await a.attend('Fiche allergènes à jour'));
});

// La vraie carte (15 plats aux noms longs, 4 sections) et une carte deux fois plus longue : toujours une seule page A4 paysage.
const NOMS_CARTE = ['BOULES DE FEU', 'PAIN SOUFFLE, BROCAMOLE, SARDINES FUMÉS', 'BETTERAVE, OIGNON, CACAHUÈTE, CAFÉ, ORANGE', 'HUÎTRE, YUZUKOSHO, AIL DES OURS, SOBACHA',
  'OEUF PARFAIT, VELOUTE BUTTERNUT', 'SAINT-JACQUES, CHOU-FLEUR, PONZU, GOCHUGARU', 'TARTARE DE VEAU, GARUM ANCHOIS, CACAHUÈTE', 'BŒUF AXURIA, PLEUROTES, OIGNON NOIR, JUS CURRY VERT',
  'MAGRET DE CANARD, PURÉE PATATE DOUCE, POIS CHICHE AU SATAY, JUS CARAMEL AUX EPICES', 'RISOTTO ÉPEAUTRE, CHAMPIGNONS, CHOU KALE, CÉLERI CAFÉ',
  'TRUITE DES PYRÉNÉES, BETTERAVE JAUNE, CITRON CAVIAR, JUS D\'ARÊTES ANANAS', 'VOLAILLE BBQ, POIS CHICHES SATAY, PATATE DOUCE CURRY, SAUCE POULETTE',
  'CHEESECAKE COING VERVEINE', 'RIZ AU LAIT COCO, SORBET ANANAS GINGEMBRE', 'VANILLE, COCO, MANGUE, PATATE DOUCE, MACIS'];
const carteLongue = (base, fois) => {
  base.db.fiches_recette = base.db.fiches_recette.filter(f => f.statut === 'archive');
  for (let k = 0; k < fois; k++) NOMS_CARTE.forEach((nom, i) => base.db.fiches_recette.push({ id: `c${k}-${i}`, nom: k ? `${nom} ${k + 1}` : nom, statut: i < 2 ? 'partages' : [2, 4, 11].includes(i) ? 'lunch' : 'carte', allergenes: 'Céleri, Gluten, Lactose', sous_recettes: [], photo: null }));
  base.db.lava_config.push({ id: 'menus', data: { items: [{ id: 'm5', nom: '5 temps', services: [1, 2, 3, 4, 5].map(n => ({ nom: `Temps ${n}`, plats: NOMS_CARTE.map((_, i) => i).filter(i => i >= 2 && Math.min(4, Math.floor((i - 2) / 3)) === n - 1).flatMap(i => Array.from({ length: fois }, (_, k) => ({ frId: `c${k}-${i}` }))) })) }] } });
};
for (const [nom, fois] of [['vraie carte (15 plats)', 1], ['carte de 30 plats', 2]]) {
  scenario(`Fiche allergènes — ${nom}`, {}, async (a, page, base) => {
    carteLongue(base, fois);
    await a.connexion('Cuisine', 'Alexandre RAVASIO');
    await a.onglet('Menus'); await a.clic('Fiche allergènes');
    check(`${nom} : tous les plats affichés, Lunch compris`, await a.attend('Lunch')
      && await page.evaluate(() => document.querySelectorAll('.alg-table .alg-plat').length) === 15 * fois);
    await a.imprime('Imprimer');
    const a4 = await a.feuilleA4();
    check(`${nom} : une seule page A4 paysage, marge haute de 4 cm`, a4.pages === 1 && a4.paysage && a4.margeHaute === '40mm', JSON.stringify(a4));
  });
}

scenario('Fiche allergènes — cuisine', { ficheImprimee: true }, async (a) => {
  await a.connexion('Cuisine', 'Hugo PETIT');
  check('pastille sur l\'onglet Menus, visible de partout', await a.existe('Menus — fiche allergènes à réimprimer'));
  await a.onglet('Menus');
  check('cuisine : voit « À réimprimer »', await a.attend('À réimprimer'));
  await a.clic('Voir la fiche allergènes');
  await a.imprime('Imprimer'); await a.clic('Oui, elle est imprimée');
  check('cuisine : sa réimpression solde l\'alerte', !!(await a.attendEcriture('allergenes_imprimes', 'POST')) && await a.attendPlus('À réimprimer'));
  check('… et la pastille de l\'onglet Menus', !(await a.existe('Menus — fiche allergènes à réimprimer')));
});

scenario('Groupes', { anciensMenus: true }, async (a, page) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  check('à venir seulement', await a.attend('Séminaire Dupont') && !(await a.voit('Mariage Garnier')));
  check('allergie sans nombre saisi : × 1', await a.voit('Gluten × 1'));
  await a.clic('Passés');
  check('passés', await a.attend('Mariage Garnier') && !(await a.voit('Séminaire Dupont')));
  await a.clic('À venir');
  await a.clic('Nouveau groupe');
  check('formulaire : allergies et régimes avant le menu', await a.enOrdre(['Référent du groupe', 'Allergies et régimes', 'Menu choisi', 'Niveaux du menu', 'Boissons précommandées']));
  await a.remplir('Nom du groupe', 'Anniversaire Leroy');
  let m = await a.marque(); await a.clic('Enregistrer');
  check('champs obligatoires vérifiés', await a.notif(m, /obligatoires/i) && a.ecritures('groupes', 'POST').length === 0);
  await a.remplir('Nombre de personnes', '8.5');
  m = await a.marque(); await a.clic('Enregistrer');
  check('nombre de personnes : entier exigé', await a.notif(m, /entier/i) && a.ecritures('groupes', 'POST').length === 0);
  await a.remplir('Nombre de personnes', '8'); await a.remplir('Menu', 'Carte du soir');
  // une ligne par personne : 1 personne Gluten + Moutarde, à part de 2 personnes Gluten et végétariennes
  check('allergies : aucune ligne au départ', await a.voit('Aucune allergie ni régime déclaré'));
  await a.clic('Ajouter une personne'); await a.clic('Gluten'); await a.clic('Moutarde');
  await a.clic('Ajouter une personne'); await a.clic('Gluten'); await a.clic('Végétarien');
  check('ligne précédente refermée et résumée', await a.voit('Gluten · Moutarde') && await a.voit('Gluten · Végétarien'));
  await a.remplir('Nombre de personnes — ligne 2', '9');
  m = await a.marque(); await a.clic('Enregistrer');
  check('allergies : pas plus de personnes que le groupe', await a.notif(m, /10 personnes déclarées pour 8/i) && a.ecritures('groupes', 'POST').length === 0);
  await a.remplir('Nombre de personnes — ligne 2', '2');
  // allergie hors liste écrite à la main : cherchée dans les ingrédients des fiches techniques du plat (fiche VELOUTÉ CURRY de la cassolette)
  await a.clic('Ajouter une personne');
  await a.remplir('Autre allergie ou intolérance — ligne 3', '  curry ');
  await a.clic('Ajouter');
  const puce = t => page.evaluate(t => [...document.querySelectorAll('[role=checkbox]')].filter(e => e.textContent.trim() === t).map(e => e.getAttribute('aria-checked')), t);
  check('allergie libre : ajoutée comme puce cochée', (await a.champ('Autre allergie ou intolérance — ligne 3'))?.valeur === '' && JSON.stringify(await puce('Curry')) === '["true"]');
  await a.remplir('Autre allergie ou intolérance — ligne 3', 'gluten'); await a.clic('Ajouter');
  check('allergie libre : « gluten » coche l\'allergène Gluten, sans doublon', await a.voit('Curry · Gluten') && JSON.stringify(await puce('Gluten')) === '["true"]');
  await a.clic('Gluten');
  await a.remplir('Notes', '2 enfants');
  await a.remplir('Boissons précommandées', '3 magnums de Chablis\nEaux et cafés');
  check('règlement : rien reçu par défaut', await a.estActif('Rien reçu'));
  await a.clic('Acompte versé');
  // Niveaux recopiés du menu choisi ; nombre de chaque plat commandé à l'avance, total comparé au nombre de personnes
  check('niveaux du menu recopiés', await a.enOrdre(['Niveaux du menu', 'Aucun plat', 'CASSOLETTE DE SAINT-JACQUES', 'TARTE AU CITRON', 'Ajouter un niveau']) && !!(await a.champ('Nombre — TARTE AU CITRON'))
    && JSON.stringify(await Promise.all([0, 1, 2].map(async n => (await a.champ('Nom du niveau', n))?.valeur))) === JSON.stringify(['Partages', 'Plat', 'Dessert']));
  // un temps à un seul plat se compte tout seul : 8 personnes moins les 4 que la cassolette contredit ; une ligne par personne à servir autrement, sous le plat
  check('nombre calculé tout seul', (await a.champ('Nombre — CASSOLETTE DE SAINT-JACQUES'))?.valeur === '4' && (await a.champ('Nombre — TARTE AU CITRON'))?.valeur === '5' && await a.voit('Total : 4 / 8 pers. — il manque 4'));
  check('plats à adapter choisis sous chaque plat', await a.enOrdre(['Niveaux du menu', '5 plats adaptés à choisir', 'CASSOLETTE DE SAINT-JACQUES', '1 gluten', 'Choisir le plat', '2 gluten · végétarien', '1 curry', 'Total : 4 / 8', 'TARTE AU CITRON', '1 gluten', '2 gluten', 'Boissons précommandées']), (await a.texte()).replace(/^[\s\S]*niveaux du menu/, '').slice(0, 500));
  await a.remplir('Nombre — CASSOLETTE DE SAINT-JACQUES', '5');
  check('total d\'un niveau : écart signalé', await a.attend('Total : 5 / 8 pers. — il manque 3'));
  await a.remplir('Nombre — CASSOLETTE DE SAINT-JACQUES', '9');
  m = await a.marque(); await a.clic('Enregistrer');
  check('nombre de plats : pas plus que le groupe', await a.notif(m, /plats : un entier entre 1 et 8/i) && a.ecritures('groupes', 'POST').length === 0);
  await a.remplir('Nombre — CASSOLETTE DE SAINT-JACQUES', '8');
  check('total d\'un niveau juste', await a.attend('Total : 8 / 8 pers.'));
  await a.remplir('Nombre — TARTE AU CITRON', '6');
  // autant de niveaux que nécessaire
  await a.clic('Ajouter un niveau');
  await a.remplir('Nom du niveau', 'Mignardises', 3);
  await a.remplir('Plat libre (Mignardises)', 'Café gourmand'); await a.clic('Libre', 3);
  await a.remplir('Nombre — Café gourmand', '2');
  // un plat sans nombre reste dans le formulaire mais n'est pas servi : absent de la fiche
  await a.remplir('Plat libre (Dessert)', 'Sorbet maison'); await a.clic('Libre', 2);
  // plat de remplacement : la cassolette sans gluten à la place de la cassolette, pour les personnes allergiques
  await a.remplir('Plat libre (Plat)', 'Cassolette sans gluten'); await a.clic('Libre', 1);
  await a.clic('Remplace un plat — Cassolette sans gluten');
  await a.remplir('Remplace — Cassolette sans gluten', 'CASSOLETTE DE SAINT-JACQUES');
  // personne servie avec ce plat : la personne allergique au curry mange la cassolette sans gluten
  await a.clic('Pour qui — Cassolette sans gluten');
  await a.clic('1 pers. — Curry');
  check('pour qui : personne reliée au plat', JSON.stringify(await puce('1 pers. — Curry')) === '["true"]' && !(await puce('2 pers. — Gluten · Végétarien')).includes('true'));
  check('plat adapté : rangé sous son plat, compté pour les personnes reliées', await a.voit('4 plats adaptés à choisir') && (await a.champ('Nombre — Cassolette sans gluten'))?.valeur === '1'
    && await a.enOrdre(['CASSOLETTE DE SAINT-JACQUES', 'Cassolette sans gluten', '1 curry', '1 gluten', 'Choisir le plat', '2 gluten · végétarien']));
  // les autres personnes : le même plat choisi sur leur ligne (une seule ligne, nombre additionné)
  await a.clic('Adapté avec — CASSOLETTE DE SAINT-JACQUES (1 gluten)'); await a.option('Cassolette sans gluten');
  await a.clic('Adapté avec — CASSOLETTE DE SAINT-JACQUES'); await a.option('Cassolette sans gluten');
  // nombre effacé : il redevient automatique
  await a.remplir('Nombre — CASSOLETTE DE SAINT-JACQUES', '');
  await page.evaluate(() => { const e = document.querySelector('input[aria-label="Nombre — CASSOLETTE DE SAINT-JACQUES"]'); e.focus(); e.blur(); });
  check('niveau couvert : nombres automatiques, total juste', await a.attend('Total : 8 / 8 pers.') && (await a.champ('Nombre — CASSOLETTE DE SAINT-JACQUES'))?.valeur === '4'
    && (await a.champ('Nombre — Cassolette sans gluten'))?.valeur === '4' && await a.voit('2 plats adaptés à choisir'));
  // montant de l'acompte (champ affiché dès que quelque chose est reçu) et référent du groupe
  await a.remplir("Montant de l'acompte (€)", 'trois cents');
  m = await a.marque(); await a.clic('Enregistrer');
  check('montant illisible refusé', await a.notif(m, /Montant/) && a.ecritures('groupes', 'POST').length === 0);
  await a.remplir("Montant de l'acompte (€)", '250,50');
  await a.remplir('Nom du référent', 'Sophie Leroy'); await a.remplir('Email du référent', 'sophie@'); await a.remplir('Téléphone du référent', '06 11 22 33 44');
  m = await a.marque(); await a.clic('Enregistrer');
  check('email du référent invalide refusé', await a.notif(m, /Email du référent/) && a.ecritures('groupes', 'POST').length === 0);
  await a.remplir('Email du référent', 'sophie.leroy@exemple.fr');
  await a.clic('Enregistrer');
  const cree = await a.attendEcriture('groupes', 'POST');
  const contact = await a.attendEcriture('groupes_contacts', 'POST');
  check('montant et référent enregistrés', cree && cree.corps.montant === 250.5 && cree.corps.referent === 'Sophie Leroy' && !('email' in cree.corps), JSON.stringify(cree && cree.corps));
  check('coordonnées du référent dans la base de contacts', contact && cree && contact.corps.groupe_id === cree.corps.id && contact.corps.nom === 'Sophie Leroy'
    && contact.corps.email === 'sophie.leroy@exemple.fr' && contact.corps.telephone === '06 11 22 33 44' && contact.corps.groupe === 'Anniversaire Leroy', JSON.stringify(contact && contact.corps));
  check('groupe enregistré', cree && cree.corps.nom === 'Anniversaire Leroy' && cree.corps.pax === 8 && cree.corps.menu_id === 'm1' && cree.corps.menu_nom === 'Carte du soir'
    && cree.corps.allergenes === 'Gluten (3), Moutarde (1), Curry (1)' && cree.corps.regimes === 'Végétarien (2)' && cree.corps.notes === '2 enfants'
    && JSON.stringify(cree.corps.profils.map(({ id, ...p }) => p)) === JSON.stringify([{ nb: 1, allergenes: ['Gluten', 'Moutarde'], regimes: [] }, { nb: 2, allergenes: ['Gluten'], regimes: ['Végétarien'] }, { nb: 1, allergenes: ['Curry'], regimes: [] }])
    && cree.corps.boissons === '3 magnums de Chablis\nEaux et cafés' && cree.corps.reglement === 'acompte', JSON.stringify(cree && cree.corps));
  check('niveaux et quantités enregistrés', cree && JSON.stringify(cree.corps.niveaux) === JSON.stringify([
    { nom: 'Plat', plats: [{ frId: 'r1', qte: 4 }, { text: 'Cassolette sans gluten', qte: 4, remplace: 'r1', pour: [2, 0, 1].map(i => cree.corps.profils[i].id) }] }, { nom: 'Dessert', plats: [{ frId: 'r2', qte: 6 }, { text: 'Sorbet maison', qte: null }] }, { nom: 'Mignardises', plats: [{ text: 'Café gourmand', qte: 2 }] },
  ]), JSON.stringify(cree && cree.corps.niveaux));
  check('alerte de conflit sur la carte du groupe', await a.attend('Anniversaire Leroy') && await a.voit('Conflit : TARTE AU CITRON (Gluten)') && !(await a.voit('Conflit : CASSOLETTE')));
  await a.clic('Anniversaire Leroy');
  check('fiche groupe : plat en conflit avec l\'allergie', /cassolette de saint-jacques[\s\S]*gluten/.test(await a.texte()));
  check('fiche groupe : encadré des plats à adapter avant le menu', await a.enOrdre(['Plats à adapter', 'TARTE AU CITRON — Gluten · 3 pers.', 'Plat', '8 / 8 pers.', 'CASSOLETTE DE SAINT-JACQUES', 'Cassolette sans gluten · 1 gluten, 2 gluten · végétarien, 1 curry', 'Dessert'])
    && !(await a.voit('remplacé par')) && !(await a.voit('Tout est adapté')));
  check('fiche groupe : « 1 gluten, … » en gras sur la ligne du plat de remplacement', await page.evaluate(() => { const e = document.querySelector('.fdoc-remplace'); return !!e && Number(getComputedStyle(e).fontWeight) >= 700; }));
  check('fiche groupe : une ligne par personne', await a.enOrdre(['Restrictions', '1 pers.', 'Gluten', 'Moutarde', '2 pers.', 'Gluten', 'Végétarien', '1 pers.', 'Curry', 'Référent et règlement']));
  check('fiche groupe : boissons précommandées et règlement', await a.enOrdre(['Boissons précommandées', '3 magnums de Chablis', 'Eaux et cafés', 'Restrictions', 'Règlement', 'Acompte versé']));
  check('fiche groupe : référent, coordonnées et montant à l\'écran', await a.enOrdre(['Référent et règlement', 'Référent', 'Sophie Leroy', 'Règlement', 'Acompte versé · 250,50 €', 'Coordonnées du référent', 'sophie.leroy@exemple.fr', '06 11 22 33 44', 'Notes']));
  check('fiche groupe : salle et menu en tête', await a.voit('Menu Carte du soir') && await a.voit('Salle principale'));
  check('fiche groupe : niveaux, quantités et totaux', await a.enOrdre(['Plat', '8 / 8 pers.', '4', 'CASSOLETTE DE SAINT-JACQUES', '4', 'Cassolette sans gluten', 'Dessert', '6 / 8 pers. · il manque 2', '6', 'TARTE AU CITRON', 'Mignardises', '2', 'Café gourmand']), (await a.texte()).slice(0, 600));
  check('fiche groupe : personnes servies écrites en face du plat, sans répétition', await a.enOrdre(['Cassolette sans gluten', '1 gluten, 2 gluten · végétarien, 1 curry', 'Dessert']) && !(await a.voit('Curry · 1 pers.')) && !(await a.voit('à la place de CASSOLETTE')));
  check('fiche groupe : plat sans nombre non affiché', !(await a.voit('Sorbet maison')));
  check('fiche groupe : pas de « modifié par »', !(await a.voit('modifié par')));
  // Impression : la fiche telle qu'à l'écran, sans les boutons ni le reste de l'app
  const imprime = await a.imprime('Imprimer');
  check('groupe : impression de la fiche seule', imprime.n === 1 && imprime.texte.includes('fiche groupe') && imprime.texte.includes('anniversaire leroy')
    && !imprime.texte.includes('retour') && !imprime.texte.includes('séminaire dupont'), imprime.texte.slice(0, 200));
  check('impression : nom du référent, sans email, téléphone ni montant', imprime.texte.includes('référent et règlement') && imprime.texte.includes('sophie leroy') && !imprime.texte.includes('coordonnées') && !imprime.texte.includes('sophie.leroy@') && !imprime.texte.includes('06 11 22') && !imprime.texte.includes('250'), imprime.texte);
  await a.clic('Modifier');
  check('modification : plat sans nombre toujours dans le formulaire, pas de brouillon sur un groupe validé', await a.voit('Sorbet maison') && !(await a.voit('Enregistrer en brouillon')));
  check('modification : lignes d\'allergies reprises', await a.voit('Gluten · Moutarde') && await a.voit('Gluten · Végétarien') && (await a.champ('Nombre de personnes — ligne 2'))?.valeur === '2');
  check('modification : coordonnées et montant repris', (await a.champ('Email du référent'))?.valeur === 'sophie.leroy@exemple.fr' && (await a.champ("Montant de l'acompte (€)"))?.valeur === '250,5');
  await a.remplir('Nombre de personnes', '10');
  check('modification : niveaux repris, nombres automatiques à jour, nombre tapé gardé', await a.attend('Total : 10 / 10 pers.') && (await a.champ('Nombre — CASSOLETTE DE SAINT-JACQUES'))?.valeur === '6'
    && (await a.champ('Nombre — TARTE AU CITRON'))?.valeur === '6' && await a.voit('Café gourmand'), (await a.texte()).replace(/^[\s\S]*niveaux du menu/, '').slice(0, 800));
  await a.remplir('Menu', '3 temps');
  check('changer de menu : confirmation avant de remplacer les niveaux', await a.voit('Remplacer les niveaux'));
  await a.clic('Annuler');
  check('remplacement refusé : niveaux gardés', await a.attendPlus('Remplacer les niveaux') && await a.voit('Café gourmand'));
  await a.clic('Enregistrer');
  const modif = await a.attendEcriture('groupes', 'PATCH');
  check('groupe modifié', modif && modif.corps.pax === 10 && modif.corps.menu_id === 'm1' && modif.corps.niveaux.length === 3, JSON.stringify(modif && modif.corps));
  const modifContact = await (async () => { for (let i = 0; i < 50; i++) { const e = a.ecritures('groupes_contacts', 'POST'); if (e.length > 1) return e[e.length - 1]; await new Promise(r => setTimeout(r, 100)); } return null; })();
  check('modification : coordonnées réenregistrées sur la même ligne', modifContact && modifContact.corps.groupe_id === cree.corps.id && modifContact.corps.email === 'sophie.leroy@exemple.fr', JSON.stringify(modifContact && modifContact.corps));
  await a.clic('Séminaire Dupont'); await a.clic('Supprimer'); await a.clic('Supprimer');
  const sup = await a.attendEcriture('groupes', 'DELETE');
  check('groupe supprimé', sup && sup.filtre.id === 'eq.g1' && await a.attendPlus('Séminaire Dupont'));
  // Base de contacts : un par email, groupes supprimés compris, et export CSV
  await page.evaluate(() => { URL.createObjectURL = b => { b.text().then(t => { window.__csv = t; }); return 'data:text/plain,'; }; });
  await a.clic('Contacts');
  check('contacts des groupes : référents par date de groupe, groupe supprimé compris', await a.attend('Contacts des groupes') && await a.enOrdre(['3 contacts', 'Claire Dupont', 'Sophie Leroy', 'sophie.leroy@exemple.fr · 06 11 22 33 44', 'Anniversaire Leroy', 'Marc Ancien', 'Pot de départ']), (await a.texte()).slice(0, 600));
  await a.clic('Télécharger (CSV)');
  const csv = await page.waitForFunction(() => window.__csv, { timeout: 3000 }).then(h => h.jsonValue()).catch(() => '');
  check('contacts : fichier CSV pour Excel', csv.replace(/^\ufeff/, '').startsWith('Nom;Email;Téléphone;') && csv.includes('Sophie Leroy;sophie.leroy@exemple.fr;06 11 22 33 44;Anniversaire Leroy;') && csv.includes('Marc Ancien;marc@exemple.fr;;Pot de départ;2025-06-01;1'), csv);
  await a.clic('Fermer');
  // Menu sur mesure : pas de menu choisi → on compose les plats (fiche recette ou plat libre)
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Cocktail Petit'); await a.remplir('Nombre de personnes', '15');
  check('sur mesure : niveaux Entrée, Plat, Dessert proposés', await a.enOrdre(['Niveaux du menu', 'Aucun plat', 'Aucun plat', 'Aucun plat', 'Ajouter un niveau']));
  await a.remplir('Fiche recette à ajouter (Entrée)', 'CASSOLETTE DE SAINT-JACQUES'); await a.clic('Recette');
  await a.remplir('Plat libre (Plat)', 'Pain maison'); await a.clic('Libre', 1);
  await a.clic('Retirer ce niveau', 2);
  await a.remplir('Nombre — CASSOLETTE DE SAINT-JACQUES', '15');
  await a.clic('Ajouter une personne'); await a.clic('Gluten'); await a.clic('Enregistrer');
  const sm = await a.attendEcriture('groupes', 'POST');
  check('menu sur mesure enregistré', sm && sm.corps.menu_id === null && JSON.stringify(sm.corps.niveaux) === JSON.stringify([{ nom: 'Entrée', plats: [{ frId: 'r1', qte: 14 }] }, { nom: 'Plat', plats: [{ text: 'Pain maison', qte: 15 }] }])
    && JSON.stringify(sm.corps.plats_sur_mesure) === JSON.stringify([{ frId: 'r1' }, { text: 'Pain maison' }]), JSON.stringify(sm && sm.corps));
  check("sur mesure : conflit avec l'allergie", await a.attend('Cocktail Petit') && await a.voit('Conflit : CASSOLETTE DE SAINT-JACQUES (Gluten)'));
  await a.clic('Cocktail Petit');
  check('sur mesure : niveaux et nombres sur la fiche', await a.attend('Pain maison') && await a.voit('Menu sur mesure') && !(await a.voit('Menu choisi'))
    && await a.enOrdre(['Entrée', '14 / 15 pers. · il manque 1', '14', 'CASSOLETTE DE SAINT-JACQUES', 'Plat', '15 / 15 pers.', '15', 'Pain maison']));
});

scenario('Équipe', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Config');
  check('équipe par équipe et par nom', await a.attend('Cuisine (3)') && await a.voit('Salle (2)') && await a.enOrdre(['MARTIN Julie', 'PETIT Hugo', 'RAVASIO Alexandre']));
  check('membre désactivé signalé', /roux léa.{0,40}désactivé/.test(await a.texte()));
  check('profil pas encore connecté : son code de première connexion dans la liste', /martin julie.{0,60}pas encore connecté · code k7m2-9qxd/.test(await a.texte()));
  await a.clic('MARTIN Julie');
  check('fiche membre : jamais d\'identifiant technique, code à donner', !(await a.voit('lava-hub.local')) && await a.voit('Pas encore connecté') && await a.voit('K7M2-9QXD'));
  await a.clic('Annuler');
  // ajout
  await a.clic('Ajouter un membre');
  await a.remplir('Prénom', 'Zoé'); await a.remplir('Nom', 'Lefèvre'); await a.clic('Salle');
  await a.remplir('Poste', 'Chef de rang'); await a.clic('Salle (groupes)');
  await a.clic('Enregistrer');
  const ajout = await a.attendEcriture('membres', 'POST');
  check('membre ajouté (identifiant fabriqué, compte à créer)', ajout && ajout.corps.email === 'zoe.lefevre@lava-hub.local' && ajout.corps.compte_cree === false && ajout.corps.role === 'salle' && ajout.corps.poste === 'Chef de rang', JSON.stringify(ajout && ajout.corps));
  check('membre ajouté listé avec son code', await a.attend('LEFÈVRE Zoé') && await a.attend('code AJ2U-T3ZZ'));
  await a.clic('Ajouter un membre');
  await a.remplir('Prénom', 'Julie'); await a.remplir('Nom', 'Martin'); await a.clic('Enregistrer');
  await sleep(800);
  check('homonyme : identifiant distinct', a.ecritures('membres', 'POST').some(e => e.corps.email === 'julie.martin2@lava-hub.local'));
  // couper l'accès
  await a.clic('BERNARD Paul'); await a.remplir('Accès actif', false); await a.clic('Enregistrer');
  const coupe = await a.attendEcriture('membres', 'PATCH');
  check('accès coupé', coupe && coupe.filtre.email === 'eq.paul.bernard@lava-hub.local' && coupe.corps.actif === false);
  // réinitialiser
  await a.clic('PETIT Hugo'); await a.clic('Réinitialiser le mot de passe'); await a.clic('Réinitialiser');
  await sleep(800);
  check('compte réinitialisé : nouveau code à donner', a.ecritures('fonction equipe').some(e => e.corps.action === 'reinitialiser' && e.corps.email === 'hugo.petit@lava-hub.local') && await a.attend('code NVEA-U234'));
  // soi-même
  await a.clic('RAVASIO Alexandre');
  const actif = await a.champ('Accès actif');
  check('l\'admin ne peut ni se couper l\'accès ni se supprimer', (!actif || actif.desactive) && !(await a.existe('Supprimer')));
  await a.clic('Annuler');
});

scenario('Catégories et sauvegardes', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Config'); await a.clic('Catégories');
  await a.remplir('Nouvelle catégorie…', 'Boulangerie'); await a.clic('Ajouter');
  const cfg = await a.attendEcriture('lava_config', 'POST');
  check('catégorie ajoutée', cfg && cfg.corps.data.cats.includes('Boulangerie') && await a.attend('Boulangerie'));
  const m = await a.marque();
  await a.clicLigne('Sauce', 'Supprimer');
  check('catégorie utilisée : suppression refusée', await a.notif(m, /utilisée/i) && await a.voit('Sauce'));
  await a.clic('Sauvegarde');
  check('sauvegardes automatiques listées', await a.attendClic('Télécharger'));
  const m2 = await a.marque(); await a.clic('Sauvegarder maintenant');
  check('sauvegarde immédiate', await a.notif(m2, /sauvegarde faite/i) && a.ecritures('sauvegardes').length === 1);
});

scenario('Yokitup', {}, async (a, page, base) => {
  // tarte : un élément absent de Yokitup en plus du grammage vide → 2 écarts (pour le tri de la liste « Reliés »)
  base.db.fiches_recette[1].sous_recettes.push({ text: 'Zeste de citron', grammage: '5g' });
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Config'); await a.clic('Yokitup');
  check('avant toute lecture : rien à relier', await a.attend('Aucune lecture pour le moment') && await a.voit('Aucun plat relié'));
  let m = await a.marque();
  await a.clic('Mettre à jour depuis Yokitup');
  check('lecture Yokitup : recettes lues, aucune fiche modifiée', await a.notif(m, /3 recettes lues dans yokitup/i) && a.ecritures('fonction yokitup').length === 1 && !a.ecritures('fiches_recette').length);
  check('allergènes : seule la fiche technique qui diffère de Yokitup est signalée, rien n\'est modifié', await a.attend('Allergènes différents de Yokitup (1)')
    && await a.voit('Manque dans le Hub : Gluten') && await a.voit('Absent de Yokitup : Céleri') && await a.voit('Hub : Lactose, Céleri · Yokitup : Gluten, Lactose')
    && !(await a.voit('CROUSTILLANT SARRASIN')) && !a.ecritures('fiches').length);
  check('plats regroupés (Carte, Menu) et fiches proposées', await a.attend('CASSOLETTE ST JACQUES') && await a.voit('Carte, Menu')
    && await a.voit('Proposé : CASSOLETTE DE SAINT-JACQUES') && await a.voit('Proposé : TARTE AU CITRON'));
  await a.clicLigne('CASSOLETTE ST JACQUES', 'Relier');
  const lien = await a.attendEcriture('yokitup_liens', 'POST');
  check('lien plat Yokitup ↔ fiche recette enregistré', lien && lien.corps.plat === 'CASSOLETTE ST JACQUES' && lien.corps.fiche_recette_id === 'r1', JSON.stringify(lien && lien.corps));
  check('écarts comptés sur la version Carte', await a.attend('2 écarts'));
  await a.clicLigne('CASSOLETTE DE SAINT-JACQUES', 'Comparer');
  check('comparaison Carte : différent, absent, assaisonnement', await a.attend('Différent') && await a.voit('Hub Carte') && await a.voit('90G') && await a.voit('Absent de Yokitup') && await a.voit('Assaisonnement'));
  await a.clic('Reprendre 1 grammage Carte de Yokitup'); await a.clic('Remplacer');
  let p = await a.attendEcriture('fiches_recette', 'PATCH');
  let sr = p && p.corps.sous_recettes;
  check('grammage Carte repris de Yokitup : seuls les éléments changent (ni nom, ni photo)', p && p.filtre.id === 'eq.r1' && sr[0].grammage === '90G' && sr[1].grammage === '20g'
    && !sr.some(e => 'grammage_menu' in e) && sr[2].text === 'Herbes fraîches' && !('photo' in p.corps) && !('nom' in p.corps), JSON.stringify(p && p.corps));
  check('reprise inscrite au journal', a.ecritures('audit_log', 'POST').some(e => e.corps.action === 'grammages repris de Yokitup' && JSON.stringify(e.corps.detail).includes('80g → 90G')));
  check('Carte : plus rien à reprendre', await a.attend('Rien à reprendre'));
  await a.clic('Menu');
  check('comparaison Menu : portion Menu de la fiche (la Carte tant qu\'elle n\'est pas précisée)', await a.attend('Hub Menu') && await a.voit('CASSOLETTE ST JACQUES (MENU)') && await a.voit('60G') && await a.voit('15G'));
  const n = a.ecritures('fiches_recette', 'PATCH').length;
  const patch = async k => { for (let i = 0; i < 60; i++) { const e = a.ecritures('fiches_recette', 'PATCH'); if (e.length > k) return e[k]; await sleep(100); } return null; };
  await a.clic('Reprendre 2 grammages Menu de Yokitup'); await a.clic('Remplacer');
  p = await patch(n);
  sr = p && p.corps.sous_recettes;
  check('grammages Menu repris dans la portion Menu, la Carte ne change pas', sr && sr[0].grammage === '90G' && sr[0].grammage_menu === '60G' && sr[1].grammage === '20g' && sr[1].grammage_menu === '15G'
    && !('grammage_menu' in sr[2]), JSON.stringify(p && p.corps));
  check('reprise Menu inscrite au journal', a.ecritures('audit_log', 'POST').some(e => JSON.stringify(e.corps.detail).includes('(Menu) : — → 60G')));
  check('Menu : plus rien à reprendre', await a.attend('Rien à reprendre'));
  await a.clic('Fermer');
  // Tri de la liste « Reliés » : la cassolette garde 1 écart (herbes absentes de Yokitup), la tarte en a 2
  await a.clicLigne('TARTE CITRON', 'Relier');
  check('deux plats reliés, nombre de fiches par état', await a.attend('Reliés (2)') && await a.voit('2 fiches avec écarts · 0 identique'));
  check('« Écarts d\'abord » par défaut : le plus d\'écarts en premier', await a.estActif('Écarts d\'abord')
    && await a.enOrdre(['Reliés (2)', 'TARTE AU CITRON', '2 écarts', 'CASSOLETTE DE SAINT-JACQUES', '1 écart']));
  await a.clic('Identiques d\'abord');
  check('« Identiques d\'abord » : le moins d\'écarts en premier', await a.estActif('Identiques d\'abord')
    && await a.enOrdre(['Reliés (2)', 'CASSOLETTE DE SAINT-JACQUES', '1 écart', 'TARTE AU CITRON', '2 écarts']));
  await a.clic('Écarts d\'abord');
  check('retour à « Écarts d\'abord »', await a.enOrdre(['Reliés (2)', 'TARTE AU CITRON', 'CASSOLETTE DE SAINT-JACQUES']));
  await a.clic('Par nom');
  check('« Par nom » : ordre alphabétique', await a.estActif('Par nom') && await a.enOrdre(['Reliés (2)', 'CASSOLETTE DE SAINT-JACQUES', 'TARTE AU CITRON']));
  await a.onglet('Fiche Recette'); await a.clic('CASSOLETTE DE SAINT-JACQUES');
  check('fiche recette : choix Carte / Menu, Carte d\'abord', await a.attendClic('Menu') && await a.existe('Carte') && await a.voit('Portion Carte') && await a.voit('90G') && !(await a.voit('60G')));
  await a.clic('Menu');
  check('fiche recette : portion Menu', await a.attend('Portion Menu') && await a.voit('60G') && await a.voit('15G') && !(await a.voit('90G')));
  const imp = await a.imprime('Imprimer');
  check('impression : portion Menu, sans les boutons de choix', imp.texte.includes('60g') && imp.texte.includes('portion menu') && !/carte\s*menu/.test(imp.texte), imp.texte.slice(0, 300));
  // Formulaire : deux grammages par élément quand le plat a deux portions
  await a.clic('Modifier');
  check('formulaire : portions Carte et Menu reprises', (await a.champ('Grammage Menu — VELOUTÉ CURRY'))?.valeur === '60G' && (await a.champ('Grammage Carte — VELOUTÉ CURRY'))?.valeur === '90G');
  await a.remplir('Grammage Menu — VELOUTÉ CURRY', '50G');
  await a.remplir('Grammage Menu — CROUSTILLANT SARRASIN', '20g');
  await a.clic('Enregistrer');
  p = await patch(n + 1);
  sr = p && p.corps.sous_recettes;
  check('formulaire : grammage Menu modifié ; Menu égal à la Carte non gardé', sr && sr[0].grammage_menu === '50G' && sr[0].grammage === '90G' && !('grammage_menu' in sr[1]), JSON.stringify(p && p.corps));
  await a.attendPlus('Grammage Menu — VELOUTÉ CURRY');
  await a.attendClic('Modifier'); await a.clic('Modifier');
  await a.attendClic('Une portion'); await a.clic('Une portion');
  check('une seule portion : un seul grammage par élément', await a.attendPlus('Grammage Menu — VELOUTÉ CURRY') && !!(await a.champ('Grammage — VELOUTÉ CURRY')));
  await a.clic('Enregistrer');
  p = await patch(n + 2);
  sr = p && p.corps.sous_recettes;
  check('une seule portion : grammages Menu retirés', sr && sr[0].grammage === '90G' && !sr.some(e => 'grammage_menu' in e), JSON.stringify(p && p.corps));
  check('fiche sans portion Menu : pas de choix', await a.attendPlus('Portion Carte'));
  await a.clic('Retour');
  await a.deconnexion();
  base.db.fiches_recette[0].sous_recettes[0].grammage_menu = '60G';
  check('connexion cuisine', await a.connexion('Cuisine', 'Hugo PETIT'));
  await a.onglet('Fiche Recette'); await a.clic('CASSOLETTE DE SAINT-JACQUES');
  check('cuisine : choix Carte / Menu', await a.attendClic('Menu'));
  await a.clic('Menu');
  check('cuisine : voit la portion Menu', await a.attend('60G'));
  check('cuisine : pas de Config', !(await a.existe('Config')));
});

scenario('Yokitup sans clé', { yokitupSansCle: true }, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Config'); await a.clic('Yokitup');
  const m = await a.marque();
  await a.clic('Mettre à jour depuis Yokitup');
  check('clé absente : message clair, rien de lu', await a.notif(m, /clé yokitup absente/i) && await a.attend('échec') && !a.ecritures('yokitup_liens').length);
});

scenario('Ratio', { ratio: true }, async (a, page, base) => {
  check('connexion admin', await a.connexion('Cuisine', 'Alexandre RAVASIO'));
  check('alerte sur l\'onglet Ratio, visible depuis tout le Hub', await a.attendClic('Ratio — 1 hors budget') && await a.voit('Fiche Technique'));
  await a.onglet('Ratio');
  check('une carte par menu, la réponse d\'abord : bon ratio ou non, marge ou dépassement par couvert', await a.attend('Menu soir 5 temps')
    && await a.enOrdre(['Menu soir 5 temps', '75 €', 'Ratio trop bas', '5,25 € de trop par couvert', 'Coût matière maximum 19,50 € sur 14,25 €'])
    && await a.enOrdre(['Menu soir 3 temps', '49 €', 'À compléter', 'un plat à vérifier']) && await a.enOrdre(['Menu midi', '29 €', 'À compléter']));
  check('détail des menus et de la carte replié à l\'écran', !(await a.voit('Menu entier, coût matière maximum')) && !(await a.voit('Coefficient 4,5'))
    && await a.enOrdre(['Carte', '1 plat', '1 à revoir']));
  check('résumé : seul le menu entier est hors budget (pas chaque plat), sans prix, à vérifier', await a.voit('1 menu hors budget') && await a.voit('1 prix de la carte à saisir')
    && await a.voit('1 plat impossible à vérifier') && await a.existe('Menu soir 5 temps +5,25 €')
    && !(await a.existe('CASSOLETTE DE SAINT-JACQUES · Menu soir 5 temps')));
  await a.clic('Voir le détail — Menu soir 5 temps');
  check('détail du 5 temps : menu entier au coût matière maximum face à ses budgets après perte', await a.enOrdre(['Menu soir 5 temps', 'Menu entier, coût matière maximum', 'budget 14,25 €', '19,50 €', '+5,25 €']));
  check('menu 5 temps : une ligne par plat (temps et son budget, nom court, coût, écart)', await a.enOrdre(['Temps', 'Plat', 'Coût', 'Écart'])
    && await a.enOrdre(['Temps 3', '3,80 €', 'CASSOLETTE DE SAINT-JACQUES', '3,90 €', '+0,10 €']) && !(await a.voit('CASSOLETTE ST JACQUES (MENU)')));
  check('les autres menus restent repliés', (await a.texte()).split('menu entier, coût matière maximum').length === 2);
  await a.clic('Voir le détail — Menu soir 3 temps');
  check('même plat dans le 3 temps : vérifié avec son propre budget', await a.enOrdre(['Menu soir 3 temps', 'Temps 2', 'CASSOLETTE DE SAINT-JACQUES', '3,90 €', '−1,3']));
  await a.clic('Voir le détail — Menu midi');
  await a.clic('À regarder dans Yokitup');
  check('midi : version LUNCH, plat libre signalé avec l\'action à faire ; produits sans prix réunis en une note', await a.enOrdre(['Menu midi', 'Plat du jour', 'plat libre'])
    && await a.enOrdre(['Dessert', 'TARTE AU CITRON', '1,10 €', '−0,32 €'])
    && await a.enOrdre(['Sans prix, comptés 0 €', 'ZESTE DE CITRON']));
  await a.clic('Masquer le détail — Menu soir 5 temps');
  check('détail replié à nouveau', !(await a.voit('Menu entier, coût matière maximum budget 14,25 €')));
  await a.clic('Menu soir 5 temps +5,25 €');
  check('lien du résumé : le menu est déplié et visé', await page.evaluate(() => document.querySelector('.rt-vise')?.id === 'ratio-soir5') && await a.voit('Menu entier, coût matière maximum budget 14,25 €'));
  await a.clic('Carte');
  check('carte : coût, prix conseillé (coût × 4,5 × 1,10 arrondi au demi-euro)', await a.enOrdre(['conseillé = coût × 4,95', 'CASSOLETTE DE SAINT-JACQUES', '4,20 €', '21,00 €']));
  // Prix réel de la carte saisi dans l'onglet
  await a.remplir('Prix réel — CASSOLETTE ST JACQUES', '19');
  await a.touche('Prix réel — CASSOLETTE ST JACQUES', 'Enter');
  const prix = await a.attendEcriture('ratio_carte', 'POST');
  check('prix réel enregistré', prix && prix.corps.plat === 'CASSOLETTE ST JACQUES' && prix.corps.prix_ttc === 19, JSON.stringify(prix && prix.corps));
  check('coefficient réel et pastille rouge sous 4,5 ; alerte mise à jour', await a.attend('4,11') && await a.attend('1 menu hors budget · 1 plat hors budget') && !(await a.voit('prix de la carte à saisir')));
  check('prix inscrit au journal', a.ecritures('audit_log', 'POST').some(e => e.corps.action === 'prix carte (Ratio)' && JSON.stringify(e.corps.detail).includes('19,00 €')));
  // Budgets modifiables depuis la carte du menu, prix de vente compris
  await a.clic('Modifier', 0);
  check('formulaire des budgets du 5 temps', (await a.champ('Prix de vente TTC (€)'))?.valeur === '75' && (await a.champ('Budget Temps 3 (€)'))?.valeur === '4');
  await a.remplir('Budget Temps 3 (€)', '4,50');
  await a.clic('Enregistrer');
  const menu = await a.attendEcriture('ratio_menus', 'POST');
  check('les autres menus restent affichés après l\'enregistrement', await a.attend('Menu soir 3 temps') && await a.voit('Menu midi'));
  check('budget enregistré', menu && menu.corps.id === 'soir5' && menu.corps.prix_ttc === 75 && menu.corps.temps[2].budget === 4.5 && menu.corps.temps.length === 5, JSON.stringify(menu && menu.corps));
  check('nouveau budget appliqué au temps et au menu entier', await a.attend('sur 14,73 €') && await a.enOrdre(['Temps 3', '4,27 €', 'CASSOLETTE DE SAINT-JACQUES', '3,90 €', '−0,37 €']) && await a.enOrdre(['Menu entier, coût matière maximum', 'budget 14,73 €', '19,50 €']));
  const imp = await a.imprime('Imprimer');
  check('impression : la feuille entière dépliée, sans cartes, boutons ni résumé', imp.n === 1 && imp.texte.includes('menu soir 5 temps') && imp.texte.includes('19,00 €')
    && imp.texte.includes('coefficient 4,5') && imp.texte.includes('tarte au citron') && !imp.texte.includes('relire yokitup') && !imp.texte.includes('plat hors budget')
    && !imp.texte.includes('voir le détail') && !imp.texte.includes('de trop par couvert'), imp.texte.slice(0, 300));
  const a4 = await a.feuilleA4();
  check('feuille Ratio : 1 page A4, 4 cm en haut', a4.pages === 1 && a4.margeHaute === '40mm', JSON.stringify(a4));
  await a.onglet('Fiche Technique');
  check('alerte de l\'onglet mise à jour en le quittant (menu entier et plat de la carte)', await a.attendClic('Ratio — 2 hors budget'));
  base.db.ratio_carte = [];
  base.db.yokitup_couts.find(c => c.recette_id === 'yk2').cout = 0.5;   // cassolette Menu à 0,50 € : le 5 temps revient dans son budget
  await a.onglet('Ratio'); await a.onglet('Menus');
  check('plus rien hors budget : plus d\'alerte', await a.attendClic('Menus') && !(await a.existe('plat hors budget')) && await a.existe('Ratio'));
});

scenario('Ratio — suppléments et hors formule', { ratio: true }, async (a) => {
  check('connexion admin', await a.connexion('Cuisine', 'Alexandre RAVASIO'));
  await a.onglet('Ratio');
  await a.clic('Voir le détail — Menu soir 5 temps');
  check('pas de conseil de supplément dans le tableau (il est dans la fenêtre du menu)', !(await a.voit('conseillé +13')));
  await a.clic('Modifier', 0);
  check('fenêtre du menu : supplément conseillé pour un plat qui dépasse son temps (3,90 € pour 1,42 € → +13 €)', await a.attend('conseillé +13,00 €'));
  await a.clic('Annuler');
  await a.clic('Modifier', 2);
  check('fenêtre du menu midi : un réglage par plat', !!(await a.champ('Supplément — TARTE AU CITRON')) && !!(await a.champ('Prix hors formule — Plat du jour')));
  await a.remplir('Supplément — TARTE AU CITRON', '2');
  await a.remplir('Prix hors formule — Plat du jour', '20');
  await a.remplir('Recette Yokitup — Plat du jour', 'CASSOLETTE ST JACQUES');
  await a.clic('Enregistrer');
  const e = await a.attendEcriture('ratio_menus', 'POST');
  const pl = e && e.corps.plats;
  check('réglages des plats enregistrés avec le menu', e && e.corps.id === 'midi' && pl.r2.supplement === 2 && pl['Plat du jour'].horsFormule === 20 && pl['Plat du jour'].yokitup === 'CASSOLETTE ST JACQUES', JSON.stringify(pl));
  await a.clic('Voir le détail — Menu midi');
  check('supplément : écrit simplement, budget du plat agrandi (1,42 € + 0,38 € → écart −0,71 €)', await a.enOrdre(['TARTE AU CITRON', '+2 €', '1,10 €', '−0,71 €']) && !(await a.voit('+2 € · conseillé')));
  check('hors formule : vérifié comme à la carte (prix ÷ coût, recette CARTE)', await a.enOrdre(['Plat du jour', 'hors formule 20 €', '4,20 €', 'coef. 4,33']));
  const ok = await a.attend('1 menu hors budget · 1 plat hors budget') && await a.existe('Plat du jour hors formule · coef. 4,33');
  check('hors formule compté comme un plat hors budget', ok, ok ? '' : (await a.texte()).slice(0, 400));
  check('réglages inscrits au journal', a.ecritures('audit_log', 'POST').some(x => x.corps.action === 'budgets (Ratio)' && JSON.stringify(x.corps.detail).includes('hors formule 20,00 €')));
});

scenario('Ratio — réservé à l\'admin', { ratio: true }, async (a, page, base) => {
  check('connexion cuisine', await a.connexion('Cuisine', 'Hugo PETIT'));
  check('cuisine : pas d\'onglet Ratio', !(await a.existe('Ratio')));
  await a.deconnexion();
  check('connexion salle', await a.connexion('Salle', 'Paul BERNARD'));
  check('salle : pas d\'onglet Ratio ni d\'alerte', !(await a.existe('Ratio')) && !(await a.existe('plat hors budget')));
  check('ni prix ni coûts demandés à la base par la cuisine ou la salle', !base.etat.ratioLuParAutre);
});

scenario('Groupes brouillon', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Cocktail Martin');
  await a.clic('Enregistrer en brouillon');
  const brouillon = await a.attendEcriture('groupes', 'POST');
  check('brouillon : enregistré avec le seul nom', brouillon && brouillon.corps.statut === 'brouillon' && brouillon.corps.pax === 0 && brouillon.corps.nom === 'Cocktail Martin', JSON.stringify(brouillon && brouillon.corps));
  check('brouillon : étiquette sur la carte', await a.attend('Cocktail Martin') && await a.voit('Brouillon'));
  await a.clic('Cocktail Martin');
  check('brouillon : bandeau sur la fiche, bouton Valider', await a.attend('Brouillon — fiche non validée') && await a.voit('Valider la fiche'));
  const imprime = await a.imprime('Imprimer');
  check('brouillon : mention dans l\'impression', imprime.texte.includes('brouillon — fiche non validée'), imprime.texte.slice(0, 200));
  let m = await a.marque(); await a.clic('Valider la fiche');
  check('brouillon incomplet : validation refusée, formulaire ouvert', await a.notif(m, /obligatoires|à compléter/i) && await a.attend('Modifier — Cocktail Martin'));
  await a.remplir('Nombre de personnes', '10');
  await a.clic('Enregistrer');
  const valide = await a.attendEcriture('groupes', 'PATCH');
  check('brouillon complété : groupe validé', valide && valide.corps.statut === 'confirme' && valide.corps.pax === 10, JSON.stringify(valide && valide.corps));
  check('groupe validé : plus de brouillon', await a.attend('Cocktail Martin') && !(await a.voit('Brouillon')));
  // un autre brouillon complet se valide d'un clic
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Dîner Petit'); await a.remplir('Nombre de personnes', '6');
  await a.clic('Enregistrer en brouillon');
  check('brouillon avec nombre de personnes', await a.attend('Dîner Petit') && await a.voit('6 pers.'));
  await a.clic('Dîner Petit');
  await a.attend('Valider la fiche');
  const avant = a.ecritures('groupes', 'PATCH').length;
  await a.clic('Valider la fiche'); await sleep(800);
  const v2 = a.ecritures('groupes', 'PATCH').slice(avant)[0];
  check('validation directe du brouillon', v2 && v2.corps.statut === 'confirme' && Object.keys(v2.corps).length === 1, JSON.stringify(v2 && v2.corps));
});

scenario('Groupes alternatives', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Déjeuner Roux'); await a.remplir('Nombre de personnes', '8');
  await a.remplir('Plat libre (Entrée)', 'Tartare de veau'); await a.clic('Libre', 0);
  check('seul plat du temps : tout le groupe', (await a.champ('Nombre — Tartare de veau'))?.valeur === '8');
  await a.clic('Ajouter une personne'); await a.clic('Sans viande');
  check('plat à adapter : le régime sans viande trouve le veau', await a.attend('1 plat adapté à choisir') && await a.enOrdre(['Tartare de veau', '1 sans viande', 'Choisir le plat', 'Total : 7 / 8'])
    && (await a.champ('Nombre — Tartare de veau'))?.valeur === '7');
  await a.clic('Adapté avec — Tartare de veau');
  check('alternatives proposées automatiquement, en tête de la liste', await a.voit('Suggestions') && await a.enOrdre(['Suggestions', 'CASSOLETTE DE SAINT-JACQUES']) && !(await a.existe('ANCIEN PLAT')));
  await a.option('CASSOLETTE DE SAINT-JACQUES');
  check('un clic : plat ajouté sous le plat, nombres et total justes', await a.attend('Tout est adapté') && (await a.champ('Nombre — Tartare de veau'))?.valeur === '7'
    && (await a.champ('Nombre — CASSOLETTE DE SAINT-JACQUES'))?.valeur === '1' && await a.voit('Total : 8 / 8 pers.'));
  check('conflit réglé : l\'alternative s\'écrit sous le plat', await a.enOrdre(['Tartare de veau', 'CASSOLETTE DE SAINT-JACQUES', '1 sans viande', 'Total : 8 / 8']));
  await a.clic('Enregistrer');
  const cree = await a.attendEcriture('groupes', 'POST');
  await a.clic('Déjeuner Roux');
  check('fiche : « 1 sans viande » en face du plat de remplacement', await a.enOrdre(['CASSOLETTE DE SAINT-JACQUES', '1 sans viande']) && !(await a.voit('à la place de')), (await a.texte()).slice(0, 400));
  check('alternative enregistrée, liée au plat remplacé', cree && JSON.stringify(cree.corps.niveaux[0]) === JSON.stringify({ nom: 'Entrée', plats: [{ text: 'Tartare de veau', qte: 7 }, { frId: 'r1', qte: 1, remplace: 'Tartare de veau', pour: [cree.corps.profils[0].id] }] }), JSON.stringify(cree && cree.corps.niveaux));
});

scenario('Groupes choix dans la carte', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Dîner Blanc'); await a.remplir('Nombre de personnes', '8');
  await a.remplir('Plat libre (Entrée)', 'Tartare de veau'); await a.clic('Libre', 0);
  await a.remplir('Nombre — Tartare de veau', '6');
  await a.clic('Ajouter une personne'); await a.clic('Sans viande');
  await a.attend('1 plat adapté à choisir');
  check('nombre tapé à la main : jamais écrasé', (await a.champ('Nombre — Tartare de veau'))?.valeur === '6');
  // la liste « Adapté avec » propose tous les plats de la carte actuelle (Carte, Partages), jamais les fiches archivées
  await a.clic('Adapté avec — Tartare de veau');
  check('liste complète : plats de la carte, sans les archivés', await a.existe('HOUMOUS BETTERAVE') && await a.existe('TARTE AU CITRON') && await a.existe('CASSOLETTE DE SAINT-JACQUES')
    && !(await a.existe('ANCIEN PLAT')));
  await a.option('HOUMOUS BETTERAVE');
  check('plat choisi dans la liste : ajouté, lié, nombre retiré du plat en conflit', await a.attend('Tout est adapté') && await a.voit('HOUMOUS BETTERAVE')
    && (await a.champ('Nombre — Tartare de veau'))?.valeur === '6' && (await a.champ('Nombre — HOUMOUS BETTERAVE'))?.valeur === '1' && await a.voit('Total : 7 / 8 pers. — il manque 1'));
  await a.clic('Enregistrer');
  const cree = await a.attendEcriture('groupes', 'POST');
  check('choix enregistré, lié au plat remplacé', cree && JSON.stringify(cree.corps.niveaux[0]) === JSON.stringify({ nom: 'Entrée', plats: [{ text: 'Tartare de veau', qte: 6 }, { frId: 'r3', qte: 1, remplace: 'Tartare de veau', pour: [cree.corps.profils[0].id] }] }), JSON.stringify(cree && cree.corps.niveaux));
});

scenario('Groupes menu enfant', { menuEnfant: true }, async (a, page) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Baptême Morel'); await a.remplir('Nombre de personnes', '12');
  await a.remplir('Plat libre (Plat)', 'Bœuf maison'); await a.clic('Libre', 1);
  check('sans enfant : pas de menu enfant', !(await a.voit('Menu enfant')) && (await a.champ('Nombre — Bœuf maison'))?.valeur === '12');
  await a.remplir('Dont enfants', '3');
  check('enfants : le menu enfant s\'ajoute, les adultes sont comptés sans eux', await a.enOrdre(['Bœuf maison', 'Total : 9 / 9 pers.', 'Menu enfant', '3 enfants', 'VOLAILLE ENFANT', 'Total : 3 / 3 enfants'])
    && (await a.champ('Nombre — Bœuf maison'))?.valeur === '9' && (await a.champ('Nombre — VOLAILLE ENFANT (enfant)'))?.valeur === '3', (await a.texte()).replace(/^[\s\S]*niveaux du menu/, '').slice(0, 600));
  await a.remplir('Nombre — TARTE AU CITRON (enfant)', '2');
  check('dessert au choix : l\'autre se complète tout seul', (await a.champ('Nombre — HOUMOUS BETTERAVE (enfant)'))?.valeur === '1');
  await a.clic('Ajouter une personne'); await a.clic('Enfant — ligne 1'); await a.clic('Gluten');
  check('allergie d\'enfant : seul le menu enfant est à adapter', await a.attend('1 plat adapté à choisir') && await a.enOrdre(['Menu enfant', 'TARTE AU CITRON', '1 gluten', 'Choisir le plat'])
    && (await a.champ('Nombre — Bœuf maison'))?.valeur === '9');
  await a.clic('Adapté avec — TARTE AU CITRON (enfant)'); await a.option('HOUMOUS BETTERAVE');
  check('plat adapté choisi sous le dessert enfant', await a.attend('Tout est adapté') && (await a.champ('Nombre — HOUMOUS BETTERAVE (enfant)'))?.valeur === '1' && await a.voit('Total : 3 / 3 enfants'));
  let m = await a.marque(); await a.remplir('Nombre de personnes — ligne 1', '4'); await a.clic('Enregistrer');
  check('allergies : pas plus d\'enfants que ceux du groupe', await a.notif(m, /4 enfants déclarés pour 3/i) && a.ecritures('groupes', 'POST').length === 0);
  await a.remplir('Nombre de personnes — ligne 1', '1');
  await a.clic('Enregistrer');
  const cree = await a.attendEcriture('groupes', 'POST');
  const c = cree && cree.corps;
  check('enfants, niveaux et ligne enfant enregistrés', c && c.enfants === 3 && c.profils[0].enfant === true
    && JSON.stringify(c.niveaux.map(n => [n.nom, !!n.enfant, n.plats.map(p => p.qte)])) === JSON.stringify([['Plat', false, [9]], ['Plat', true, [3]], ['Dessert', true, [2, 1]]]), JSON.stringify(c && { enfants: c.enfants, niveaux: c.niveaux, profils: c.profils }));
  await a.clic('Baptême Morel');
  check('fiche : menu enfant à part, comptes et allergie d\'enfant', await a.enOrdre(['12 personnes dont 3 enfants', 'Bœuf maison', 'Menu enfant · 3 enfants', 'VOLAILLE ENFANT', '3 / 3 enfants', 'TARTE AU CITRON', 'HOUMOUS BETTERAVE', '1 gluten', 'Restrictions', '1 enfant']), (await a.texte()).slice(0, 600));
  const imp = await a.imprime('Imprimer');
  check('fiche imprimée avec le menu enfant', imp.texte.includes('menu enfant · 3 enfants') && imp.texte.includes('12 personnes dont 3 enfants'), imp.texte.slice(0, 300));
  const a4 = await a.feuilleA4();
  check('fiche avec menu enfant : 1 page A4', a4.pages === 1 && a4.margeHaute === '40mm', JSON.stringify(a4));
  await a.clic('Modifier');
  check('réouverture : enfants et nombres repris', (await a.champ('Dont enfants'))?.valeur === '3' && (await a.champ('Nombre — TARTE AU CITRON (enfant)'))?.valeur === '2' && (await a.champ('Nombre — HOUMOUS BETTERAVE (enfant)'))?.valeur === '1');
  await a.remplir('Dont enfants', '0');
  check('plus d\'enfant : menu enfant retiré, adultes recomptés', !(await a.voit('Menu enfant')) && (await a.champ('Nombre — Bœuf maison'))?.valeur === '12');
  await a.clic('Enregistrer');
  const modif = await a.attendEcriture('groupes', 'PATCH');
  const d = modif && modif.corps;
  check('sans enfant : rien du menu enfant n\'est enregistré', d && d.enfants === 0 && d.niveaux.length === 1 && !JSON.stringify(d).includes('"enfant":true'), JSON.stringify(d && { enfants: d.enfants, niveaux: d.niveaux, profils: d.profils }));
});

scenario('Groupes deux plats pour une même ligne', {}, async (a, page) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Dîner Faure'); await a.remplir('Nombre de personnes', '15');
  await a.remplir('Plat libre (Plat)', 'Tartare de veau'); await a.clic('Libre', 1);
  await a.clic('Ajouter une personne'); await a.remplir('Nombre de personnes — ligne 1', '7'); await a.clic('Sans viande');
  await a.attend('1 plat adapté à choisir');
  await a.clic('Adapté avec — Tartare de veau'); await a.option('HOUMOUS BETTERAVE');
  check('premier plat adapté : les 7 personnes', (await a.champ('Nombre — HOUMOUS BETTERAVE'))?.valeur === '7' && await a.voit('7 sans viande'));
  await a.remplir('Nombre — HOUMOUS BETTERAVE', '2');
  check('2 seulement : les 5 autres restent à servir', await a.attend('1 plat adapté à choisir') && await a.enOrdre(['HOUMOUS BETTERAVE', '2 sans viande', '5 sans viande', 'Choisir le plat']), (await a.texte()).replace(/^[\s\S]*niveaux du menu/, '').slice(0, 500));
  await a.clic('Adapté avec — Tartare de veau');
  const proposes = await page.evaluate(() => [...document.querySelectorAll('[role=option]')].filter(o => o.getClientRects().length).map(o => o.textContent.trim()));
  check('le plat déjà choisi pour elles n\'est pas reproposé', proposes.includes('TARTE AU CITRON') && !proposes.includes('HOUMOUS BETTERAVE'), JSON.stringify(proposes));
  await a.option('TARTE AU CITRON');
  check('second plat : les 5 restants, total juste', await a.attend('Tout est adapté') && (await a.champ('Nombre — TARTE AU CITRON'))?.valeur === '5' && (await a.champ('Nombre — Tartare de veau'))?.valeur === '8' && await a.voit('Total : 15 / 15 pers.'));
  await a.remplir('Nombre — HOUMOUS BETTERAVE', '3');
  check('le second suit quand le premier change', (await a.champ('Nombre — TARTE AU CITRON'))?.valeur === '4');
  await a.remplir('Nombre — HOUMOUS BETTERAVE', '2');
  await a.clic('Enregistrer');
  const cree = await a.attendEcriture('groupes', 'POST');
  check('les deux plats enregistrés avec leur nombre, reliés à la même ligne', cree && JSON.stringify(cree.corps.niveaux[0].plats.map(p => [p.qte, !!p.remplace, (p.pour || []).length])) === JSON.stringify([[8, false, 0], [2, true, 1], [5, true, 1]]), JSON.stringify(cree && cree.corps.niveaux));
  await a.clic('Dîner Faure');
  check('fiche : chacun son nombre de personnes', await a.enOrdre(['HOUMOUS BETTERAVE', '2 sans viande', 'TARTE AU CITRON', '5 sans viande']) && !(await a.voit('7 sans viande')), (await a.texte()).slice(0, 500));
});

scenario('Groupes plat réservé à une personne', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Déjeuner Flinois'); await a.remplir('Nombre de personnes', '15');
  await a.remplir('Plat libre (Plat)', 'Volaille bien cuite'); await a.clic('Libre', 1);
  await a.remplir('Plat libre (Plat)', 'Tartare de veau'); await a.clic('Libre', 1);
  await a.clic('Ajouter une personne'); await a.remplir('Nombre de personnes — ligne 1', '7'); await a.clic('Sans viande');
  await a.clic('Ajouter une personne'); await a.remplir('Autre allergie ou intolérance — ligne 2', 'F enceinte'); await a.clic('Ajouter');
  await a.clic('Pour qui — Volaille bien cuite'); await a.clic('1 pers. — F enceinte');
  await a.remplir('Nombre — Volaille bien cuite', '1'); await a.remplir('Nombre — Tartare de veau', '7');
  check('plat réservé : un seul plat adapté à choisir, sous le tartare', await a.attend('1 plat adapté à choisir') && !(await a.existe('Adapté avec — Volaille bien cuite')), (await a.texte()).replace(/^[\s\S]*niveaux du menu/, '').slice(0, 500));
  await a.clic('Adapté avec — Tartare de veau'); await a.option('HOUMOUS BETTERAVE');
  check('les 7 servis : tout est adapté, total juste', await a.attend('Tout est adapté') && await a.voit('Total : 15 / 15 pers.'));
  await a.clic('Enregistrer');
  await a.attendEcriture('groupes', 'POST');
  await a.clic('Déjeuner Flinois');
  check('fiche : plus de plat à adapter', await a.attend('Volaille bien cuite') && !(await a.voit('Plats à adapter')) && !(await a.voit('Conflit')), (await a.texte()).slice(0, 500));
  check('fiche : plat réservé et plat adapté écrits pareil', await a.voit('Volaille bien cuite · 1 f enceinte') && await a.voit('HOUMOUS BETTERAVE · 7 sans viande') && !(await a.voit('F enceinte · 1 pers.')), (await a.texte()).slice(0, 500));
});

scenario('Groupes personne servie à part', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Dîner Huber'); await a.remplir('Nombre de personnes', '12');
  await a.remplir('Plat libre (Plat)', 'Tartare de veau, vinaigre blanc'); await a.clic('Libre', 1);
  await a.remplir('Plat libre (Plat)', 'Tartare sans vinaigre'); await a.clic('Libre', 1);
  await a.remplir('Plat libre (Plat)', 'Betterave, vinaigre de cidre'); await a.clic('Libre', 1);
  await a.clic('Ajouter une personne'); await a.remplir('Autre allergie ou intolérance — ligne 1', 'Vinaigres'); await a.clic('Ajouter');
  await a.clic('Ajouter une personne'); await a.clic('Sans viande'); await a.clic('Sans alcool');
  await a.clic('Pour qui — Tartare sans vinaigre'); await a.clic('1 pers. — Vinaigres');
  await a.clic('Pour qui — Betterave, vinaigre de cidre'); await a.clic('1 pers. — Sans viande · Sans alcool');
  await a.remplir('Nombre — Tartare de veau, vinaigre blanc', '10'); await a.remplir('Nombre — Tartare sans vinaigre', '1'); await a.remplir('Nombre — Betterave, vinaigre de cidre', '1');
  check('chacun son plat et total juste : rien à adapter', await a.attend('Total : 12 / 12 pers.') && !(await a.voit('à choisir')), (await a.texte()).replace(/^[\s\S]*niveaux du menu/i, '').slice(0, 500));
  await a.clic('Enregistrer');
  await a.attendEcriture('groupes', 'POST');
  await a.clic('Dîner Huber');
  check('fiche : pas de plat à adapter ni de conflit', await a.attend('Tartare sans vinaigre') && !(await a.voit('Plats à adapter')) && !(await a.voit('Conflit')), (await a.texte()).slice(0, 600));
});

scenario('Groupes événement extérieur', {}, async (a, page) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.clic('Événement extérieur');
  await a.remplir('Nom du groupe', 'Cocktail Mairie'); await a.remplir('Nombre de personnes', '40'); await a.remplir('Lieu', 'Mairie du 5e');
  await a.remplir('Fiche recette à ajouter (Entrée)', 'CASSOLETTE DE SAINT-JACQUES'); await a.clic('Recette', 1);
  await a.remplir('Plat libre (Dessert)', 'Gougères maison'); await a.clic('Libre', 2);
  await a.remplir('Matériel à prévoir', '2 plaques à induction\n40 assiettes');
  await a.clic('Enregistrer');
  const e = await a.attendEcriture('groupes', 'POST');
  check('événement extérieur : enregistré avec lieu, matériel et sans salle', e && e.corps.exterieur === true && e.corps.lieu === 'Mairie du 5e' && e.corps.salle === '' && e.corps.materiel.includes('40 assiettes') && e.corps.niveaux[0].plats[0].qte === 40, JSON.stringify(e && e.corps));
  check('liste : étiquette « Extérieur » et lieu', await a.attend('Cocktail Mairie') && await a.voit('Extérieur') && await a.voit('Mairie du 5e'));
  await a.clic('Cocktail Mairie');
  check('fiche de fonction : éléments à emporter avec leurs totaux', await a.attend('Fiche de fonction') && await a.enOrdre(['40 × CASSOLETTE DE SAINT-JACQUES', 'Total', 'VELOUTÉ CURRY', '80g', '3,52 kg', 'CROUSTILLANT SARRASIN', '20g', '880 g', 'Herbes fraîches', 'à définir']), (await a.texte()).slice(0, 700));
  check('fiche de fonction : lignes à remplir sous un plat sans éléments', await a.voit('Gougères maison') && await page.evaluate(() => document.querySelectorAll('.fdoc-vierge tbody tr').length) === 6);
  check('fiche de fonction : lignes laissées sous le matériel, sans mention « + 10 % »', await page.evaluate(() => document.querySelectorAll('.fdoc-materiel li.fdoc-ligne').length) === 10 && !(await a.voit('+ 10 %')));
  check('fiche de fonction : matériel à prévoir', await a.enOrdre(['Matériel à prévoir', '2 plaques à induction', '40 assiettes']));
});

scenario('Groupes événement extérieur — plat adapté sans tableau', {}, async (a, page, base) => {
  base.db.groupes.push({ id: 'g8', nom: 'Cocktail Montreuil', date: jourLocal(3), heure: '20:00', pax: 40, exterieur: true, lieu: 'Montreuil', salle: '', menu_id: null, menu_nom: null, allergenes: '', regimes: '', notes: '', profils: [],
    niveaux: [{ nom: 'Plat', plats: [{ frId: 'r1', qte: 39 }, { text: 'Cassolette sans croustillant', qte: 1, remplace: 'r1' }] }] });
  base.db.groupes.push({ id: 'g9', nom: 'Cocktail Vincennes', date: jourLocal(4), heure: '20:00', pax: 40, exterieur: true, lieu: 'Vincennes', salle: '', menu_id: null, menu_nom: null, allergenes: '', regimes: '', notes: '', profils: [],
    niveaux: [{ nom: 'Plat', plats: [{ frId: 'r1', qte: 39 }, { text: 'CASSOLETTE SANS CROUSTILLANT DE SARRASIN', qte: 1 }] }] });
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Cocktail Montreuil');
  check('plat adapté : un seul tableau, portions du plat de base et de la version adaptée additionnées', await a.attend('Fiche de fonction') && await a.enOrdre(['40 × CASSOLETTE DE SAINT-JACQUES', 'VELOUTÉ CURRY', '3,52 kg']) && !(await a.voit('Cassolette sans croustillant')) && await page.evaluate(() => document.querySelectorAll('.fdoc-emporter').length) === 1, (await a.texte()).slice(0, 700));
  check('plat adapté : l\'élément exclu (croustillant) n\'est compté que pour les portions qui le contiennent', await a.voit('858 g') && !(await a.voit('880 g')));
  // écrit à la main dans le même temps, sans « à la place de » : reconnu par le nom du plat écrit avant « sans »
  await a.clic('Retour');
  await a.clic('Cocktail Vincennes');
  check('plat adapté écrit sans lien : pas de tableau vide, portions ajoutées au plat de base, élément exclu retrouvé (« croustillant de sarrasin »)', await a.attend('Fiche de fonction') && await a.enOrdre(['40 × CASSOLETTE DE SAINT-JACQUES', 'VELOUTÉ CURRY', '3,52 kg']) && await a.voit('858 g') && !(await a.voit('CASSOLETTE SANS CROUSTILLANT'))
    && await page.evaluate(() => document.querySelectorAll('.fdoc-emporter').length === 1 && document.querySelectorAll('.fdoc-vierge').length === 0), (await a.texte()).slice(0, 700));
});

scenario('Groupes — recettes event', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.clic('Événement extérieur');
  await a.remplir('Nom du groupe', 'Taste of Paris'); await a.remplir('Nombre de personnes', '40'); await a.remplir('Lieu', 'Grand Palais');
  await a.clic('Ajouter une personne'); await a.clic('Gluten');
  await a.clic('Fiche recette à ajouter (Entrée)');
  check('liste : fiches recette puis recettes event, lot indiqué', await a.enOrdre(['Fiches recette', 'CASSOLETTE DE SAINT-JACQUES', 'Recettes event', 'BROCHE LYON (95 kg)', 'LANGOUSTINE TASTE OF PARIS 2026']), (await a.texte()).slice(0, 900));
  await a.option('LANGOUSTINE TASTE OF PARIS 2026');
  await a.clic('Recette', 0);
  check('recette event ajoutée : sa trace de gluten est signalée pour la personne allergique', await a.attend('LANGOUSTINE TASTE OF PARIS 2026') && await a.attend('1 plat adapté à choisir'), (await a.texte()).slice(0, 900));
  await a.clic('Enregistrer');
  const e = await a.attendEcriture('groupes', 'POST');
  const plat = e && e.corps.niveaux[0].plats[0];
  check('enregistré : la recette event et ses allergènes recopiés dans le plat', plat && plat.text === 'LANGOUSTINE TASTE OF PARIS 2026' && plat.event.id === 'ev1' && plat.event.pour === '1 pièce'
    && plat.event.allergenes.join() === 'Crustacé,Lactose' && plat.event.traces.join() === 'Gluten' && plat.event.elements.map(x => x.grammage).join() === '1 pièce,15 g,5 g', JSON.stringify(plat));
  check('liste : conflit signalé sur la carte du groupe', await a.attend('Taste of Paris') && await a.voit('Conflit : LANGOUSTINE TASTE OF PARIS 2026 (Gluten)'));
  await a.clic('Taste of Paris');
  // 39 portions : la personne allergique au gluten (trace) aura un autre plat
  check('fiche de fonction : ingrédients de la recette event à emporter, avec leurs totaux', await a.attend('Fiche de fonction') && await a.enOrdre(['39 × LANGOUSTINE TASTE OF PARIS 2026', 'LANGOUSTINE', '1 pièce', '43 pce', 'CREME HERBE TASTE OF PARIS', '15 g', '644 g', 'PAIN PANKO', '5 g', '215 g']), (await a.texte()).slice(0, 900));
});

scenario('Groupes — recette event mise à jour par Yokitup', {}, async (a, page, base) => {
  base.db.groupes.push({ id: 'g9', nom: 'Lyon Street Food', date: jourLocal(3), heure: '12:00', pax: 100, exterieur: true, lieu: 'Lyon', salle: '', menu_id: null, menu_nom: null, allergenes: 'Soja', regimes: '', notes: '',
    profils: [{ id: 'p1', nb: 2, allergenes: ['Soja'], regimes: [] }],
    niveaux: [{ nom: 'Plat', plats: [{ text: 'BROCHE LYON', qte: 1, event: { id: 'ev2', pour: '95 kg', allergenes: [], traces: [], elements: [{ nom: 'HAUT DE CUISSE', grammage: '60 kg' }] } }] }] });
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  check('allergènes relus dans Yokitup : le soja ajouté depuis le choix est signalé', await a.attend('Lyon Street Food') && await a.voit('Conflit : BROCHE LYON (Soja)'), (await a.texte()).slice(0, 600));
  await a.clic('Lyon Street Food');
  check('fiche de fonction : recette en lot, quantités du lot sans totaux', await a.attend('Fiche de fonction') && await a.enOrdre(['BROCHE LYON', 'recette pour 95 kg', 'HAUT DE CUISSE', '60 kg', '—', 'LAQUAGE LYON', '5 kg']), (await a.texte()).slice(0, 700));
});

scenario('Groupes repère A', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  await a.remplir('Nom du groupe', 'Dîner Repère'); await a.remplir('Nombre de personnes', '12');
  await a.remplir('Plat libre (Plat)', 'Tartare de veau'); await a.clic('Libre', 1);
  await a.remplir('Plat libre (Plat)', 'Assiette maison'); await a.clic('Libre', 1);
  await a.clic('Ajouter une personne');
  for (const allergie of ['Tomate', 'Poivron', 'Anchois']) { await a.remplir('Autre allergie ou intolérance — ligne 1', allergie); await a.clic('Ajouter'); }
  await a.clic('Pour qui — Assiette maison'); await a.clic('1 pers. — Tomate · Poivron · Anchois');
  await a.remplir('Nombre — Tartare de veau', '11'); await a.remplir('Nombre — Assiette maison', '1');
  await a.clic('Enregistrer');
  await a.attendEcriture('groupes', 'POST');
  await a.clic('Dîner Repère');
  check('fiche : repère à la suite du plat, liste complète une seule fois', await a.attend('Assiette maison · 1 pers. A') && await a.voit('A · 1 pers.') && !(await a.voit('1 tomate')), (await a.texte()).slice(0, 600));
});

scenario('Journal', {}, async (a) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.onglet('Journal');
  check('ouvert sur les modifications de l\'équipe, sans les nouveautés de l\'app', await a.attend('CRÈME : 400 g → 500 g') && await a.voit('VELOUTÉ CURRY') && !(await a.voit('Onglet Partages')));
  await a.clic('Mises à jour app');
  check('nouveautés de l\'app à part', await a.attend('Onglet Partages') && await a.attendPlus('CRÈME : 400 g → 500 g'));
  await a.clic('Tout');
  check('« Tout » réunit les deux', await a.attend('Onglet Partages') && await a.voit('CRÈME : 400 g → 500 g'));
});

scenario('Erreur inattendue', {}, async (a, page) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  // panne simulée : l'écriture des heures échoue, le Journal ne peut plus s'afficher
  await page.evaluate(() => { Date.prototype.toLocaleTimeString = () => { throw new Error('panne simulée'); }; });
  await a.onglet('Journal');
  check('un message et « Recharger » au lieu d\'une page blanche', await a.attend('Un problème est survenu') && await a.existe('Recharger'));
  check('le reste de l\'app reste là : onglets et menu du profil', await a.existe('Fiche Technique') && await a.existe('Menu du profil'));
  const notees = () => a.ecritures('audit_log', 'POST').filter(e => e.corps.action === "erreur de l'app");
  await a.attendEcriture('audit_log', 'POST');
  const e = notees()[0];
  check('panne notée au Journal : onglet, personne, message', !!e && e.corps.fiche_nom === 'Journal' && e.corps.profil === 'Alexandre' && e.corps.detail[0] === 'Error: panne simulée' && e.corps.detail[1] === "à l'affichage", JSON.stringify(e && e.corps));
  await a.onglet('Fiche Technique');
  check('un autre onglet s\'ouvre normalement', await a.attend('VELOUTÉ CURRY') && !(await a.voit('Un problème est survenu')));
  await a.onglet('Journal');
  check('même panne : notée une seule fois', await a.attend('Un problème est survenu') && notees().length === 1);
  await a.clic('Recharger');
  check('« Recharger » : la page repart, le Journal s\'affiche et montre la ligne « Erreur »', await a.attend('CRÈME : 400 g → 500 g') && !(await a.voit('Un problème est survenu')) && await a.voit('panne simulée'));
});

scenario('Nouvelle version', {}, async (a, page, base) => {
  const relire = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await relire(); await sleep(800);
  check('pas de bandeau sans nouvelle publication', !(await a.voit('Nouvelle version disponible')));
  base.etat.nouvelleVersion = true;
  await relire();
  check('nouvelle publication : bandeau affiché', await a.attend('Nouvelle version disponible'));
  base.etat.nouvelleVersion = false;
  await a.clic('Recharger');
  check('« Recharger » recharge la page', await a.attendClic('Cuisine') && !(await a.voit('Nouvelle version disponible')));
});

// Pertes & Perso : dates au format AAAA-MM-JJ, heure locale (comme l'app)
const jourLocal = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const lundiPrecedent = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7); return d.toLocaleDateString('sv-SE'); };

scenario('Pertes & Perso — cuisinier', {}, async (a, page, base) => {
  base.db.pertes.push({ id: 'p-julie', date: jourLocal(), produit: 'SAUCE VIERGE', quantite: 1, unite: 'L', raison: 'DLC dépassée', precision: '', saisi_par: 'Julie', saisi_email: 'julie.martin@lava-hub.local', cree_le: new Date().toISOString() });
  base.db.perso_validations.push({ date: jourLocal(-1), valide_le: new Date().toISOString(), valide_par: 'Alexandre' });
  check('connexion cuisine', await a.connexion('Cuisine', 'Hugo PETIT'));
  await a.onglet('Pertes & Perso');
  check('cuisine : Repas perso, Pertes, Récap, sans Produits', await a.existe('Repas perso') && await a.existe('Récap') && !(await a.existe('Produits')));
  check('produits actifs seulement, par catégorie', await a.voit('RIZ BASMATI') && await a.voit('Fromages & crèmerie') && !(await a.voit('VIEUX PRODUIT')));
  // quantité enregistrée toute seule, signée par la base
  await a.remplir('Quantité RIZ BASMATI', '1,5');
  const e = await a.attendEcriture('perso_saisies', 'POST');
  const ligne = base.db.perso_saisies.find(x => x.produit_cle === 'riz_basmati');
  check('quantité enregistrée automatiquement (1,5 → 1.5)', !!e && ligne && ligne.quantite === 1.5 && ligne.date === jourLocal());
  check('saisie signée au nom du cuisinier', ligne && ligne.saisi_par === 'Hugo');
  check('« saisi par » affiché', await a.attend('saisi par Hugo'));
  const n = a.ecritures('perso_saisies').length;
  await a.remplir('Quantité PENNE', 'abc'); await sleep(2500);
  check('quantité invalide : rien envoyé', a.ecritures('perso_saisies').length === n);
  await a.remplir('Quantité PENNE', '');
  // commentaire
  await a.remplir('Ton commentaire', 'Reste de riz de la veille');
  let m = await a.marque();
  await a.clic('Enregistrer le commentaire');
  check('commentaire enregistré à son nom', await a.notif(m, /commentaire enregistré/i) && base.db.perso_commentaires.some(c => c.nom === 'Hugo' && c.texte === 'Reste de riz de la veille'));
  // journée validée : verrouillée pour la cuisine
  await a.clic('Jour précédent');
  check('journée validée : quantités verrouillées', await a.attend('Journée validée') && (await a.champ('Quantité PENNE'))?.desactive === true);
  check('quantité de la veille affichée', (await a.champ('Quantité PENNE'))?.valeur === '2');
  await a.clic('Jour suivant');
  // pertes
  await a.clic('Pertes');
  await a.clic('Ajouter la perte');
  check('perte vide refusée', await a.attend('Indique le produit ou la recette'));
  await a.remplir('Produit ou recette', 'saumon'); await a.remplir('Quantité perdue', '0,8'); await a.clic('Autre');
  await a.clic('Ajouter la perte');
  check('raison « Autre » sans précision refusée', await a.attend('Précise la raison') && !a.ecritures('pertes', 'POST').length);
  await a.remplir('Précision', 'Odeur douteuse');
  await a.clic('Ajouter la perte');
  const perte = await a.attendEcriture('pertes', 'POST');
  const p = base.db.pertes.find(x => x.produit === 'SAUMON');
  check('perte enregistrée en majuscules, signée', !!perte && p && p.quantite === 0.8 && p.saisi_par === 'Hugo' && p.raison === 'Autre' && await a.attend('SAUMON'));
  check('on supprime ses pertes, pas celles des autres', await a.existe('Supprimer la perte SAUMON') && !(await a.existe('Supprimer la perte SAUCE VIERGE')));
  await a.clic('Supprimer la perte SAUMON'); await a.clic('Supprimer');
  check('perte supprimée', !!(await a.attendEcriture('pertes', 'DELETE')) && await a.attendPlus('Odeur douteuse'));
  // récap
  await a.clic('Récap');
  check('récap de la semaine : quantités et pertes', await a.attend('Semaine du') && await a.voit('RIZ BASMATI') && await a.voit('SAUCE VIERGE'));
  check('cuisine : pas d\'envoi du récap par email', !(await a.existe('Envoyer le récap par email')));
});

scenario('Pertes & Perso — admin', {}, async (a, page, base) => {
  check('connexion admin', await a.connexion('Cuisine', 'Alexandre RAVASIO'));
  await a.onglet('Pertes & Perso');
  // liste des produits
  await a.clic('Produits');
  await a.remplir('Nom du produit', 'blanc de poulet'); await a.remplir('Catégorie', 'Viandes');
  await a.clic('Ajouter');
  check('produit ajouté (nom en majuscules, clé stable)', !!(await a.attendEcriture('perso_produits', 'POST')) && base.db.perso_produits.some(x => x.cle === 'blanc_de_poulet' && x.nom === 'BLANC DE POULET' && x.categorie === 'Viandes'));
  await a.clic('Retirer PENNE'); await a.clic('Retirer');
  check('produit retiré sans effacer l\'historique', !!(await a.attendEcriture('perso_produits', 'PATCH')) && base.db.perso_produits.find(x => x.cle === 'penne').actif === false && base.db.perso_saisies.some(x => x.produit_cle === 'penne'));
  check('produit retiré : peut être remis', await a.attendClic('Remettre PENNE'));
  // validation
  await a.clic('Repas perso');
  check('produit retiré absent de la saisie, nouveau présent', await a.attend('BLANC DE POULET') && !(await a.voit('PENNE')));
  await a.remplir('Quantité RIZ BASMATI', '3');
  await a.attendEcriture('perso_saisies', 'POST');
  await a.clic('Valider la journée'); await a.clic('Valider');
  check('journée validée', !!(await a.attendEcriture('perso_validations', 'POST')) && await a.attend('Journée validée'));
  check('admin : peut corriger une journée validée', await a.existe('Corriger') && (await a.champ('Quantité RIZ BASMATI'))?.desactive === true);
  await a.clic('Rouvrir la saisie'); await a.clic('Rouvrir');
  check('journée rouverte', !!(await a.attendEcriture('perso_validations', 'DELETE')) && await a.attend('En attente de validation'));
  // semaine dernière : valider le dimanche (6 autres jours déjà validés) envoie le récap tout seul
  const l = lundiPrecedent();
  const jourDe = i => { const d = new Date(l + 'T12:00:00'); d.setDate(d.getDate() + i); return d.toLocaleDateString('sv-SE'); };
  for (let i = 0; i < 6; i++) base.db.perso_validations.push({ date: jourDe(i), valide_le: new Date().toISOString(), valide_par: 'Alexandre' });
  await a.remplir('Choisir une date', jourDe(6));
  check('choix d\'une date passée', await a.attend('En attente de validation'));
  let m = await a.marque();
  await a.clic('Valider la journée'); await a.clic('Valider');
  check('semaine complète : récap envoyé automatiquement', await a.notif(m, /récap envoyé à chef@exemple\.fr/i, 8000) && a.ecritures('fonction recap-pertes').some(x => x.corps.semaine === l));
  await a.clic('Récap');
  check('récap de la semaine du jour choisi : 7/7, déjà envoyé', await a.attend('7/7 jours validés') && await a.attend('Récap envoyé le'));
  m = await a.marque();
  await a.clic('Renvoyer le récap par email'); await a.clic('Renvoyer');
  check('récap renvoyé à la demande', await a.notif(m, /récap envoyé à chef@exemple\.fr/i) && a.ecritures('fonction recap-pertes').length === 2);
  const imp = await a.imprime('Imprimer');
  check('impression : la feuille du récap seulement', imp.n === 1 && imp.texte.includes('récap pertes & perso') && !imp.texte.includes('envoyer le récap'));
  await a.clic('Semaine suivante');
  check('semaine en cours incomplète : envoi impossible', await a.attend("L'envoi par email est possible quand les 7 jours sont validés"));
});

scenario('Pertes & Perso — produits écrits dans les commentaires', {}, async (a, page, base) => {
  const cmt = (date, nom, texte) => ({ date, email: nom.toLowerCase() + '@lava-hub.local', nom, texte, modifie_le: new Date().toISOString() });
  base.db.perso_commentaires.push(cmt(jourLocal(), 'Shi-kang', 'Poireau 260g Poitrine fumée 2.6kg Fond blanc 400g Cebette 93g Oignon frit 46g'));
  base.db.perso_commentaires.push(cmt(jourLocal(-5), 'Hugo', 'Reste de la veille. Crème 50cl'));
  check('connexion admin', await a.connexion('Cuisine', 'Alexandre RAVASIO'));
  await a.onglet('Pertes & Perso');
  check('encadré des produits trouvés', await a.attend('Produits trouvés dans les commentaires'));
  check('exemple de Shi-kang : 5 produits, quantités converties en kg', await a.enOrdre(['POIREAU', '0,26 kg', 'POITRINE FUMÉE', '2,6 kg', 'FOND BLANC', '0,4 kg', 'CEBETTE', '0,093 kg', 'OIGNON FRIT', '0,046 kg']));
  check('catégorie proposée', await a.existe('Catégorie de POIREAU') && await a.enOrdre(['POIREAU', 'Légumes', 'POITRINE FUMÉE', 'Charcuterie', 'FOND BLANC', 'Épicerie']));
  check('admin : produits des commentaires des 2 dernières semaines proposés d\'office, jour affiché en premier', await a.enOrdre(['OIGNON FRIT', 'CRÈME', '0,5 L', 'écrit par Hugo']));
  check('rien n\'est écrit sans un clic', !a.ecritures('perso_produits').length && !a.ecritures('perso_saisies').length);
  await a.clic('Ignorer CEBETTE');
  check('« Ignorer » écarte la proposition sans rien écrire', await a.attendPlus('0,093 kg') && !a.ecritures('perso_produits').length);
  await a.remplir('Catégorie de FOND BLANC', 'Autres');
  await a.clic('Ajouter FOND BLANC');
  check('« Ajouter » crée la case dans la catégorie choisie', !!(await a.attendEcriture('perso_produits', 'POST')) && base.db.perso_produits.some(x => x.cle === 'fond_blanc' && x.nom === 'FOND BLANC' && x.unite === 'kg' && x.categorie === 'Autres' && x.actif));
  check('… et reporte la quantité du jour', !!(await a.attendEcriture('perso_saisies', 'POST')) && base.db.perso_saisies.some(x => x.produit_cle === 'fond_blanc' && x.quantite === 0.4 && x.date === jourLocal()));
  for (let i = 0; i < 50 && (await a.existe('Ajouter FOND BLANC')); i++) await sleep(100);
  check('la proposition disparaît, la case est remplie', !(await a.existe('Ajouter FOND BLANC')) && await a.existe('Ajouter POIREAU') && (await a.champ('Quantité FOND BLANC'))?.valeur === '0,4');
  await a.clic('Jour précédent');
  await sleep(800);
  check('le produit ajouté est une case des autres jours', await a.attend('En attente de validation') && (await a.champ('Quantité FOND BLANC'))?.valeur === '' && !(await a.existe('Ajouter FOND BLANC')));
  check('autre jour : les propositions restent, avec leur date', await a.voit('Produits trouvés dans les commentaires') && await a.existe('Ajouter POIREAU'));
  // rattrapage : commentaires des 2 dernières semaines, depuis « Produits »
  await a.clic('Produits');
  check('rattrapage : commentaire d\'il y a 5 jours proposé, avec sa date', await a.attend('Produits trouvés dans les commentaires') && await a.voit('0,5 L') && await a.voit('écrit par Hugo'));
  check('rattrapage : produit déjà dans la liste reconnu', await a.voit('déjà dans la liste'));
  await a.clic('Ajouter CRÈME');
  const creme = () => base.db.perso_saisies.some(x => x.produit_cle === 'creme' && x.quantite === 0.5 && x.date === jourLocal(-5));
  for (let i = 0; i < 50 && !creme(); i++) await sleep(100);
  for (let i = 0; i < 50 && (await a.existe('Ajouter CRÈME')); i++) await sleep(100);
  check('rattrapage : quantité reportée au bon jour, proposition soldée', creme() && !(await a.existe('Ajouter CRÈME')));
});

scenario('Pertes & Perso — produits trouvés, cuisinier', {}, async (a, page, base) => {
  base.db.perso_commentaires.push({ date: jourLocal(), email: 'julie.martin@lava-hub.local', nom: 'Julie', texte: 'Crème 50cl et cebette 93g', modifie_le: new Date().toISOString() });
  check('connexion cuisine', await a.connexion('Cuisine', 'Hugo PETIT'));
  await a.onglet('Pertes & Perso');
  check('cuisine : produit absent à ajouter par un admin', await a.attend('CEBETTE') && await a.voit('un admin peut l\'ajouter') && !(await a.existe('Ajouter CEBETTE')) && !(await a.existe('Catégorie de CEBETTE')));
  await a.clic('Ajouter CRÈME');
  check('cuisine : quantité d\'un produit de la liste reportée', !!(await a.attendEcriture('perso_saisies', 'POST')) && base.db.perso_saisies.some(x => x.produit_cle === 'creme' && x.quantite === 0.5));
});

scenario('Pertes en quelques touches', {}, async (a, page, base) => {
  const perte = (n, produit, unite) => ({ id: 'p' + n + produit, date: jourLocal(n), produit, quantite: 1, unite, raison: 'DLC dépassée', precision: '', saisi_par: 'Julie', saisi_email: 'julie.martin@lava-hub.local', cree_le: new Date(Date.now() + n * 864e5).toISOString() });
  base.db.pertes.push(perte(-5, 'SAUMON', 'kg'), perte(-2, 'SAUMON', 'pièce'));
  for (const n of [-2, -3]) base.db.perso_saisies.push({ date: jourLocal(n), produit_cle: 'riz_basmati', quantite: 1, saisi_par: 'Hugo', saisi_email: 'hugo.petit@lava-hub.local', modifie_le: new Date().toISOString() });
  check('connexion cuisine', await a.connexion('Cuisine', 'Hugo PETIT'));
  check('cuisine : pas de pastille « à valider »', !(await a.existe('à valider')));
  await a.onglet('Pertes & Perso');
  await a.clic('Déclarer une perte');
  check('accès direct depuis le repas perso, produits proposés : plus perdus puis fréquents du repas perso', await a.attend('Souvent perdus') && await a.enOrdre(['Souvent perdus', 'SAUMON', 'RIZ BASMATI', 'Produit ou recette']));
  await a.clic('SAUMON');
  check('un produit proposé : nom rempli, unité de sa dernière perte', (await a.champ('Produit ou recette'))?.valeur === 'SAUMON' && await a.estActif('pièce'));
  await a.remplir('Produit ou recette', 'tarte au citron');
  check('un plat : en portion', await a.estActif('portion'));
  await a.remplir('Produit ou recette', 'crème');
  check('un produit du repas perso : son unité', await a.estActif('L'));
  // recherche dans toutes les fiches techniques, sans les accents
  await a.remplir('Produit ou recette', 'sarras');
  check('recherche : une fiche technique proposée sous le champ', await a.attend('Fiche technique') && await a.voit('CROUSTILLANT SARRASIN'));
  await a.remplir('Produit ou recette', 'veloute');
  check('recherche sans accent : la fiche technique est trouvée, proposée une seule fois', await a.attend('VELOUTÉ CURRY') && await page.evaluate(() => document.querySelectorAll('[role=option]').length) === 1);
  await a.option('VELOUTÉ CURRY');
  check('proposition choisie : nom rempli, liste refermée', (await a.champ('Produit ou recette'))?.valeur === 'VELOUTÉ CURRY' && await page.evaluate(() => !document.querySelector('[role=option]')));
  await a.remplir('Produit ou recette', 'ganache chocolat');
  check('une fiche technique : unité de sa quantité nette', await a.estActif('kg'));
  await a.remplir('Produit ou recette', 'crème');
  check('raisons en boutons, pas de précision demandée d\'office', await a.existe('DLC dépassée') && await a.existe('Retour client') && !(await a.champ('Précision')));
  await a.clic('Autre');
  check('« Autre » demande une précision', !!(await a.champ('Précision')));
  await a.clic('DLC dépassée');
  await a.remplir('Quantité perdue', '2');
  await a.clic('Ajouter la perte');
  const e = await a.attendEcriture('pertes', 'POST');
  check('perte enregistrée en quelques touches', !!e && e.corps.produit === 'CRÈME' && e.corps.unite === 'L' && e.corps.raison === 'DLC dépassée' && e.corps.precision === '', JSON.stringify(e && e.corps));
});

scenario('Journées à valider', {}, async (a, page, base) => {
  check('connexion admin', await a.connexion('Cuisine', 'Alexandre RAVASIO'));
  check('pastille : la veille saisie mais pas validée', await a.attendClic('Pertes & Perso — 1 journée à valider'));
  await a.onglet('Pertes & Perso');
  await a.clic('Jour précédent');
  await a.clic('Valider la journée'); await a.clic('Valider');
  await a.attendEcriture('perso_validations', 'POST');
  await a.onglet('Fiche Technique');
  check('journée validée : la pastille disparaît', await a.attendClic('Pertes & Perso') && !(await a.existe('à valider')));
});

scenario('Téléphone', { mobile: true }, async (a, page) => {
  check('connexion sur téléphone', await a.connexion('Cuisine', 'Alexandre RAVASIO'));
  const barre = () => page.evaluate(() => [...document.querySelectorAll('nav.tabs button')].filter(__t.visible).map(b => __t.norm(b.querySelector('.l-short').innerText)));
  check('barre du bas admin : 5 onglets et « Plus »', JSON.stringify(await barre()) === JSON.stringify(['fiches', 'recettes', 'menus', 'groupes', 'pertes', 'plus']), JSON.stringify(await barre()));
  const debords = [];
  for (const nom of ['Fiches', 'Recettes', 'Menus', 'Groupes', 'Pertes', 'Ratio', 'Config', 'Journal']) {
    if (['Ratio', 'Config', 'Journal'].includes(nom)) await a.clic('Plus');
    await a.onglet(nom);
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) debords.push(nom);
  }
  check('aucun défilement horizontal sur les onglets', debords.length === 0, debords.join(', '));
  check('onglet rangé ouvert : « Plus » en surbrillance', await page.evaluate(() => !!document.querySelector('.tb-plus.active')) && await a.voit('Journal'));
  await a.clic('Plus');
  check('« Plus » : Journal, Ratio, Config', await a.existe('Journal') && await a.existe('Ratio') && await a.existe('Config'));
  await page.keyboard.press('Escape'); await sleep(200);
  check('Échap referme « Plus »', !(await a.existe('Config')));
});

scenario('Téléphone — cuisine', { mobile: true }, async (a, page) => {
  check('connexion cuisine sur téléphone', await a.connexion('Cuisine', 'Hugo PETIT'));
  const barre = await page.evaluate(() => [...document.querySelectorAll('nav.tabs button')].filter(__t.visible).map(b => __t.norm(b.querySelector('.l-short').innerText)));
  check('cuisine : pas de « Plus »', JSON.stringify(barre) === JSON.stringify(['fiches', 'recettes', 'menus', 'groupes', 'pertes']), JSON.stringify(barre));
});

scenario('Téléphone — repas perso et formulaire de groupe', { mobile: true }, async (a, page, base) => {
  for (const n of [-2, -3]) base.db.perso_saisies.push({ date: jourLocal(n), produit_cle: 'riz_basmati', quantite: 1, saisi_par: 'Hugo', saisi_email: 'hugo.petit@lava-hub.local', modifie_le: new Date().toISOString() });
  check('connexion admin', await a.connexion('Cuisine', 'Alexandre RAVASIO'));
  await a.onglet('Pertes');
  check('produit utilisé 2 jours : en tête, dans « Fréquents »', await a.attend('Fréquents') && await a.enOrdre(['Fréquents', 'RIZ BASMATI', 'Épicerie']) && !!(await a.champ('Quantité RIZ BASMATI')));
  check('catégories repliées sur téléphone, commentaire à portée', await a.voit('Fromages & crèmerie') && !(await a.champ('Quantité CRÈME')) && !!(await a.champ('Ton commentaire')));
  await a.clic('Fromages & crèmerie');
  check('une catégorie s\'ouvre d\'un geste', !!(await a.champ('Quantité CRÈME')));
  await a.remplir('Quantité CRÈME', '0,5');
  await a.attendEcriture('perso_saisies', 'POST');
  await a.clic('Fromages & crèmerie');
  check('repliée, la case remplie reste visible', (await a.champ('Quantité CRÈME'))?.valeur === '0,5' && await a.voit('1 sur 1'));
  await a.remplir('Rechercher un produit…', 'penne');
  check('la recherche montre tous les produits trouvés', !!(await a.champ('Quantité PENNE')) && !(await a.champ('Quantité RIZ BASMATI')));
  // formulaire de groupe en rubriques
  await a.onglet('Groupes');
  await a.clic('Nouveau groupe');
  check('rubrique « Le groupe » ouverte, les autres repliées', !!(await a.champ('Nom du groupe')) && !(await a.champ('Nom du référent')) && !(await a.champ('Boissons précommandées')));
  check('rubriques repliées résumées', await a.enOrdre(['Référent du groupe', 'À remplir', 'Allergies et régimes', 'Aucune déclarée', 'Menu', 'À choisir', 'Boissons et règlement', 'Sans boissons']));
  await a.clic('Référent du groupe');
  await a.remplir('Nom du référent', 'Claire Martin');
  await a.clic('Référent du groupe');
  check('repliée, la rubrique garde ce qui a été tapé', await a.voit('Claire Martin') && !(await a.champ('Nom du référent')));
  await a.remplir('Nom du groupe', 'Anniversaire Martin'); await a.remplir('Nombre de personnes', '8');
  await a.clic('Enregistrer');
  const e = await a.attendEcriture('groupes', 'POST');
  check('groupe enregistré avec le référent d\'une rubrique repliée', !!e && e.corps.referent === 'Claire Martin');
});

scenario('À compléter', {}, async (a, page) => {
  check('connexion admin', await a.connexion('Cuisine', 'Alexandre RAVASIO'));
  check('fiches techniques : encadré replié', await a.attend('À compléter · 1') && !(await a.voit('Manque : process')));
  await a.clic('À compléter');
  check('fiche d\'un plat actuel sans process, avec le plat qui l\'utilise', await a.voit('GANACHE CHOCOLAT') && await a.voit('Utilisée par TARTE AU CITRON') && await a.voit('Manque : process'));
  await a.clic('GANACHE CHOCOLAT');
  check('un clic ouvre la fiche', await a.attendClic('Retour') && await a.voit('CROUSTILLANT SARRASIN'));
  await a.clic('Retour');
  await a.onglet('Groupes');
  check('groupes à venir : encadré', await a.attend('À compléter · 1'));
  await a.clic('À compléter');
  check('groupe sans menu signalé, pas le groupe passé', await a.voit('Manque : menu') && !(await a.voit('Mariage Garnier')));
  const imp = await a.imprime('Séminaire Dupont');
  check('jamais imprimé', !imp.texte.includes('à compléter'));
  await a.clic('Retour');
  await a.deconnexion();
  await a.connexion('Cuisine', 'Hugo PETIT');
  check('cuisine : pas d\'encadré sur les fiches', await a.attend('VELOUTÉ CURRY') && !(await a.voit('À compléter')));
  await a.onglet('Groupes');
  check('cuisine : pas d\'encadré sur les groupes', await a.attend('Séminaire Dupont') && !(await a.voit('À compléter')));
});

scenario('Retour du téléphone et rechargement', {}, async (a, page) => {
  check('connexion admin', await a.connexion('Cuisine', 'Alexandre RAVASIO'));
  const retour = async () => { await page.evaluate(() => { history.back(); }); await sleep(500); };
  await a.onglet('Groupes');
  await a.clic('Séminaire Dupont');
  check('fiche groupe ouverte', await a.attendClic('Retour'));
  await retour();
  check('« retour » ferme la fiche, l\'app reste ouverte', !(await a.existe('Retour')) && await a.voit('Nouveau groupe') && await a.existe('Menu du profil'));
  await a.clic('Nouveau groupe');
  check('formulaire ouvert', !!(await a.champ('Nom du groupe')));
  await retour();
  check('« retour » ferme le formulaire', !(await a.champ('Nom du groupe')) && await a.existe('Menu du profil'));
  await a.clic('Séminaire Dupont'); await a.attendClic('Retour');
  await a.clic('Retour');
  await a.clic('Séminaire Dupont'); await a.attendClic('Retour');
  await retour();
  check('fiche fermée par le bouton puis rouverte : un seul « retour » suffit', !(await a.existe('Retour')) && await a.existe('Menu du profil'));
  await page.reload({ waitUntil: 'networkidle2' });
  if (await a.attendClic('Cuisine', 3000)) await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await a.attendClic('Menu du profil');
  check('rechargement : même onglet', await a.attend('Nouveau groupe') && await page.evaluate(() => __t.norm(document.querySelector('.tb.active')?.innerText) === 'groupes'));
});

scenario('Session après 30 minutes sans activité', {}, async (a, page) => {
  await a.connexion('Cuisine', 'Alexandre RAVASIO');
  await page.reload({ waitUntil: 'networkidle2' });
  check('app rouverte peu après : toujours connecté', await a.attendClic('Menu du profil'));
  // tablette partagée : l'app a été fermée, personne n'y a touché depuis 31 minutes
  await page.evaluate(() => { localStorage.setItem('lava-activite', String(Date.now() - 31 * 60 * 1000)); });
  await page.reload({ waitUntil: 'networkidle2' });
  check('app rouverte après 31 minutes : mot de passe redemandé', await a.attendClic('Cuisine') && !(await a.existe('Menu du profil')));
  check('reconnexion possible', await a.connexion('Cuisine', 'Alexandre RAVASIO'));
});

// ── Déroulé ──
(async () => {
  ({ creerBase, MOT_DE_PASSE, HOST } = await import('./mock-supabase.mjs'));
  // Sans APP_URL : sert la version compilée (dist/) le temps du test.
  let serveur = null;
  if (!APP_URL) {
    const { preview } = await import('vite');
    serveur = await preview({ configFile: path.join(__dirname, '..', 'vite.config.mts'), preview: { port: 4173, strictPort: true } });
    APP_URL = serveur.resolvedUrls.local[0];
  }
  const navigateur = await puppeteer.launch({ executablePath: NAVIGATEUR, headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const erreurs = [];
  for (const s of SCENARIOS) {
    if (SEUL && !s.nom.toLowerCase().includes(SEUL)) continue;
    scenarioCourant = s.nom;
    const base = creerBase(s.options);
    const contexte = await (navigateur.createBrowserContext || navigateur.createIncognitoBrowserContext).call(navigateur);   // navigateur vierge : aucune session gardée
    const page = await contexte.newPage();
    await page.setViewport(s.options.mobile ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1280, height: 860 });
    page.on('console', m => { if (m.type() === 'error') erreurs.push(`[${s.nom}] ${m.text()}`); });
    page.on('pageerror', e => erreurs.push(`[${s.nom}] PAGEERROR ${e.message}`));
    page.on('dialog', d => d.accept());
    await page.setRequestInterception(true);
    page.on('request', req => {
      if (req.url().includes(HOST) && !req.url().includes('/realtime/')) return base.gerer(req);
      // « Nouvelle version » : l'app relit la page publiée ; on simule une publication en changeant le nom du fichier de code
      if (base.etat.nouvelleVersion && req.resourceType() === 'fetch' && req.url().startsWith(APP_URL) && new URL(req.url()).pathname.endsWith('/'))
        return req.respond({ status: 200, contentType: 'text/html', body: '<script type="module" crossorigin src="./assets/index-NOUVELLE.js"></script>' });
      req.continue();
    });
    await page.evaluateOnNewDocument(OUTILS);
    await page.goto(APP_URL, { waitUntil: 'networkidle2', timeout: 40000 });
    const a = actions(page, base);
    await a.attendClic('Cuisine');
    try { await s.fn(a, page, base); } catch (e) { check('déroulé du scénario', false, e.message); }
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, s.nom.replace(/\W+/g, '-') + '.png') }).catch(() => {});
    if (base.etat.inconnus.length) check('aucun appel inconnu à la base', false, base.etat.inconnus.join(', '));
    await contexte.close();
  }
  scenarioCourant = 'Général';
  const vraies = erreurs.filter(e => !/realtime|websocket|favicon|Failed to load resource/i.test(e));
  check('aucune erreur dans la console', vraies.length === 0, vraies.slice(0, 5).join(' | '));
  const ko = resultats.filter(r => !r).length;
  console.log(`\n${resultats.length - ko}/${resultats.length} vérifications réussies`);
  await navigateur.close();
  if (serveur) await serveur.close();
  process.exit(ko ? 1 : 0);
})().catch(e => { console.error('ECHEC DU TEST', e); process.exit(2); });
