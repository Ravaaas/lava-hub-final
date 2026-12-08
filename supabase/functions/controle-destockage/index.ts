// Edge Function "controle-destockage" — contrôle chaque matin que les ventes de la caisse (L'Addition, reçues par Yokitup)
// sortent bien du stock Yokitup, et prévient par email s'il y a une urgence ; chaque lundi, liste de la semaine écoulée.
// Lecture seule chez Yokitup : uniquement des requêtes GET (voir `lire`). Règles et emails : regles.ts (testé par l'app).
// L'Addition (détail des produits vendus) : connexion puis consultation du rapport « Analyse des ventes » (voir `ventesCaisse`),
// jamais d'écriture. Sans elle, l'email retombe sur le montant global d'après Yokitup.
//
// À déployer avec ses deux fichiers, index.ts et regles.ts : Supabase > Edge Functions > controle-destockage > « Via Editor ».
// Laisser "Verify JWT" activé. SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement.
// Secrets (Supabase > Edge Functions > Secrets) :
//   YOKITUP_API_KEY         déjà en place (fonction « yokitup »)
//   CONTROLE_DESTINATAIRE   adresse(s) des alertes, séparées par des virgules (collées par le propriétaire, jamais dans le dépôt)
//   LADDITION_IDENTIFIANT, LADDITION_MOT_DE_PASSE   compte L'Addition (les mêmes que le reporting) ; facultatifs :
//   LADDITION_ID_ETABLISSEMENT (id_company), LADDITION_ID_PARENT (compte donnant accès à plusieurs établissements)
//   Envoi : les mêmes secrets que « recap-pertes » (GMAIL_USER et GMAIL_APP_PASSWORD, ou RESEND_API_KEY et RECAP_EXPEDITEUR).
// Tables et horaires : supabase/sql/controle-destockage.sql.
//
// Urgences (email le matin, une seule fois chacune) : produit vendu la veille dont la touche n'est reliée à rien (d'après
// L'Addition ; à défaut, plus de 5 € encaissés sans déstockage d'après Yokitup) ; nouvelle touche de la
// caisse sans produit Yokitup (ou qui perd son lien) ; produit vendu seul dont le coût dépasse le prix. Le lundi : la semaine.
//
// Appels (POST JSON) :
//   pg_cron           { auto: true } + en-tête x-cron-token (jeton de la table perso_cron), à 8 h et 11 h UTC.
//   vérification      { apercu: true, date?: "AAAA-MM-JJ", hebdo?: true } (jeton ou admin) : renvoie sujet, html, urgences
//                     de ce jour (la veille par défaut), et la liste de la semaine si hebdo, sans rien envoyer ni retenir.
//   email d'essai     { essai: true, date?, destinataire? } : envoie l'email du matin (sujet « ESSAI - … ») sans rien retenir ;
//                     `destinataire` : une seule des adresses de CONTROLE_DESTINATAIRE (jamais une autre).
//   liste de la semaine { hebdo: true } : envoie la liste de la semaine écoulée (sujet « ESSAI - … ») sans rien retenir.
// Réponse (toujours HTTP 200) : { ok: true, ... } ou { ok: false, message }.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import {
  ajouterJours, aEnvoyer, coutSuperieurPrix, decisionDuJour, ecartDuJour, emailHebdoHtml, emailMatinHtml, jourParis, lireTouches, lireVente,
  lireVentesCaisse, listeHebdo, lundi, mediane, produitsEnMenuSeulement, venduesSansLien, noterNonLu, nouvellesTouches, numeroSemaine, sujetHebdo, sujetMatin, toutesLesPages, touchesRecentes, urgencesDuMatin, venteVide,
  type Touche, type Urgence, type VenteCaisse, type VenteJour,
} from "./regles.ts";

const OWNER = "alexandre.ravasio@outlook.com";
const API = "https://api.yokitup.com";
const VERSION = "2026-06-01";
const JOURS_NORMALE = 28;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, "Content-Type": "application/json" } });

async function callerAdmin(req: Request): Promise<string | null> {
  const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const { data: { user } } = await admin.auth.getUser(jwt);
  const email = user?.email?.toLowerCase();
  if (!email) return null;
  if (email === OWNER) return email;
  const { data: m } = await admin.from("membres").select("role,actif,doit_changer_mdp").eq("email", email).maybeSingle();
  return m && m.actif && !m.doit_changer_mdp && m.role === "admin" ? email : null;
}

// ── Lecture de Yokitup : GET uniquement, pages suivies jusqu'au bout (même principe que la fonction « yokitup ») ──
type Ligne = Record<string, unknown>;
async function lire(cle: string, chemin: string): Promise<Ligne[]> {
  const out: Ligne[] = [];
  let url: string | null = API + chemin;
  for (let pages = 0; url; pages++) {
    if (pages >= 200) throw new Error(`Trop de pages sur ${chemin}`);
    if (!url.startsWith(API + "/")) throw new Error("Adresse de page inattendue : " + url);
    let res = await fetch(url, { method: "GET", headers: { Authorization: `Bearer ${cle}`, "Yokitup-Version": VERSION, Accept: "application/json" } });
    for (let essai = 0; res.status === 429 && essai < 3; essai++) {
      await new Promise(r => setTimeout(r, Math.min(Number(res.headers.get("Retry-After") || 2), 20) * 1000));
      res = await fetch(url, { method: "GET", headers: { Authorization: `Bearer ${cle}`, "Yokitup-Version": VERSION, Accept: "application/json" } });
    }
    if (res.status === 401) throw new Error("Clé Yokitup refusée (401) : vérifier YOKITUP_API_KEY");
    if (!res.ok) throw new Error(`Yokitup a répondu ${res.status} sur ${chemin.split("?")[0]}`);
    const corps = await res.json();
    if (Array.isArray(corps?.data)) out.push(...corps.data);
    url = typeof corps?.links?.next === "string" && corps.links.next ? new URL(corps.links.next, API).toString() : null;
  }
  return out;
}
const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** Noms des produits (ni les lignes de vente ni les touches ne les donnent). */
async function nomsProduits(cle: string): Promise<Map<string, string>> {
  return new Map((await lire(cle, "/products")).map(p => [s(p.id), s(p.name)]));
}

/** Ventes de plusieurs jours (une vente par jour et par emplacement ; plusieurs le même jour sont additionnées). */
async function ventes(cle: string, du: string, au: string, noms: Map<string, string>): Promise<Map<string, VenteJour>> {
  const commandes = await lire(cle, `/pos_orders?date_from=${du}&date_to=${au}`);
  const out = new Map<string, VenteJour>();
  for (const c of commandes) {
    const date = s(c.date), id = s(c.id);
    if (!date || !id) continue;
    const v = lireVente(c, await lire(cle, `/pos_order_items?pos_order_ids=${encodeURIComponent(id)}`), noms, date);
    if (!v) continue;
    const a = out.get(date);
    out.set(date, a ? { date, encaisseTtc: a.encaisseTtc + v.encaisseTtc, encaisseHt: a.encaisseHt + v.encaisseHt, enCours: a.enCours || v.enCours, lignes: [...a.lignes, ...v.lignes] } : v);
  }
  return out;
}

/** Catalogue des touches de toutes les caisses actives ; « reliée » = présente dans la liste mapped_only. */
async function catalogue(cle: string): Promise<Touche[]> {
  const caisses = (await lire(cle, "/pos_integrations")).filter(c => s(c.status) === "active").map(c => s(c.id)).filter(Boolean);
  const out: Touche[] = [];
  for (const id of caisses) {
    const base = `/pos_products?pos_integration_ids=${encodeURIComponent(id)}`;
    const reliees = new Set((await lire(cle, base + "&mapped_only=true")).map(t => s(t.id)));
    out.push(...lireTouches(await lire(cle, base), reliees));
  }
  return out;
}

// ── L'Addition : ventes du jour par produit (connexion comme le reporting, puis rapport « Analyse des ventes ») ──
const LA_AUTH = "https://auth.laddition.com", LA_POS = "https://reporting-pos.laddition.com/api", LA_BOARD = "https://board-reporting.laddition.com/api";
const jsonSur = async (r: Response): Promise<Record<string, unknown>> => {
  try { const v = await r.json(); return v && typeof v === "object" && !Array.isArray(v) ? v : { result: v }; } catch { return {}; }
};
const jetonDe = (d: Record<string, unknown>): string => {
  const res = d.result as Record<string, unknown> | string | undefined;
  if (typeof res === "string" && res) return res;
  if (res && typeof res === "object") return s(res.accessToken ?? res.token ?? res.refreshToken);
  return s(d.accessToken ?? d.token);
};
/** null : compte L'Addition non configuré. Lève une erreur si L'Addition refuse ou ne répond pas. */
async function ventesCaisse(date: string): Promise<VenteCaisse[] | null> {
  const identifier = Deno.env.get("LADDITION_IDENTIFIANT")?.trim(), password = Deno.env.get("LADDITION_MOT_DE_PASSE");
  if (!identifier || !password) return null;
  const json = { "Content-Type": "application/json", Accept: "application/json" };
  let r = await fetch(`${LA_AUTH}/v2/api/auth`, { method: "POST", headers: json, body: JSON.stringify({ identifier, password, scope: "bo-client" }) });
  const auth = await jsonSur(r);
  let rt = s(auth.refreshToken);
  if (!r.ok || !rt) throw new Error(`L'Addition refuse la connexion (${r.status}) : vérifier LADDITION_IDENTIFIANT et LADDITION_MOT_DE_PASSE`);
  // Compte « sous-utilisateur » : choisir l'établissement parent, comme l'écran log-subuser-as
  r = await fetch(`${LA_AUTH}/v2/api/sub-user/parents`, { headers: { Authorization: `refreshToken ${rt}` } });
  const parents = r.ok ? ((await jsonSur(r)).parentUsers as { id: unknown }[] | undefined) ?? [] : [];
  if (parents.length) {
    const parent = Deno.env.get("LADDITION_ID_PARENT")?.trim() || (parents.length === 1 ? s(parents[0]?.id) : "");
    if (!parent) throw new Error("L'Addition : plusieurs établissements, préciser LADDITION_ID_PARENT");
    r = await fetch(`${LA_AUTH}/v2/api/sub-user/log-subuser-as`, { method: "POST", headers: { ...json, Authorization: `refreshToken ${rt}` }, body: JSON.stringify({ parent_id: parent, scope: "bo-client" }) });
    rt = jetonDe(await jsonSur(r));
    if (!r.ok || !rt) throw new Error(`L'Addition refuse l'accès à l'établissement (${r.status})`);
  }
  let idCompany = Deno.env.get("LADDITION_ID_ETABLISSEMENT")?.trim() || "";
  if (!idCompany) {
    r = await fetch(`${LA_BOARD}/auth/accessToken?refreshToken=${encodeURIComponent(rt)}`);
    const jb = jetonDe(await jsonSur(r));
    r = await fetch(`${LA_BOARD}/data/company`, { headers: { "access-token": jb } });
    const societes = ((await jsonSur(r)).result as { id: unknown; license_expired?: unknown }[] | undefined) ?? [];
    idCompany = s(societes.find(c => !c.license_expired)?.id);
    if (!idCompany) throw new Error("L'Addition : aucun établissement actif (préciser LADDITION_ID_ETABLISSEMENT)");
  }
  r = await fetch(`${LA_POS}/auth/accessToken`, { headers: { Cookie: `refreshToken=${rt}` } });
  const jp = jetonDe(await jsonSur(r));
  if (!jp) throw new Error(`L'Addition : jeton du rapport refusé (${r.status})`);
  const rapport = async (chemin: string, corps: Record<string, unknown>): Promise<unknown> => {
    const res = await fetch(`${LA_POS}/salesAnalysis/${chemin}`, { method: "POST", headers: { ...json, Authorization: `Bearer ${jp}`, "x-id-company": idCompany }, body: JSON.stringify(corps) });
    if (!res.ok) throw new Error(`L'Addition a répondu ${res.status} sur ${chemin}`);
    return await res.json();
  };
  const base = { id_company: Number(idCompany), opening_date: `${date} 00:00:00`, closing_date: `${date} 23:59:59`, sel_consolidate_by: "id_name_price_menu" };
  const liste = await rapport("getSalesData", base) as { products?: { key?: unknown }[] };
  const cles = (liste?.products ?? []).map(p => s(p.key)).filter(Boolean);
  if (!cles.length) return [];
  const lignes = await rapport("getFilteredSalesData", { ...base, sel_products: cles, sel_floors: [], sel_users: [], sel_price_categories: [], sel_taxes: [],
    sel_timeshifts: [], sel_group_mode: "week", hour_basis: "closing", selected_option: "type_selector" });
  if (!Array.isArray(lignes)) throw new Error("L'Addition : réponse inattendue du rapport des ventes");
  return lireVentesCaisse(lignes);
}

async function envoyer(to: string[], sujet: string, html: string): Promise<string | null> {
  const gmailUser = Deno.env.get("GMAIL_USER")?.trim(), gmailPass = Deno.env.get("GMAIL_APP_PASSWORD")?.replace(/\s/g, "");
  const key = Deno.env.get("RESEND_API_KEY");
  if (gmailUser && gmailPass) {
    const smtp = new SMTPClient({ connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: gmailUser, password: gmailPass } } });
    try {
      await smtp.send({ from: `LAVA Hub <${gmailUser}>`, to, subject: sujet, content: "auto", html });
    } catch (e) {
      const m = String((e as Error).message || e);
      return /auth|535|534|password|credentials/i.test(m) ? "Gmail refuse la connexion : vérifie GMAIL_USER et le mot de passe d'application" : "Gmail : " + m.slice(0, 200);
    } finally {
      try { await smtp.close(); } catch { /* déjà fermé */ }
    }
    return null;
  }
  if (!key) return "Envoi d'emails non configuré (secrets GMAIL_USER et GMAIL_APP_PASSWORD)";
  const from = Deno.env.get("RECAP_EXPEDITEUR") || "LAVA <onboarding@resend.dev>";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject: sujet, html }),
  });
  return r.ok ? null : `Service d'emails : ${(await r.text()).slice(0, 200)}`;
}

// ── Mémoire en base ──
async function jourConnu(date: string) {
  const { data, error } = await admin.from("controle_destockage_jours").select("statut").eq("date", date).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? s(data.statut) : null;
}
async function noterJour(date: string, v: VenteJour | null, statut: string, urgences: number, envoye: boolean) {
  const e = v ? ecartDuJour(v) : null;
  const { error } = await admin.from("controle_destockage_jours").upsert({
    date, statut, urgences, envoye, traite_le: new Date().toISOString(),
    encaisse_ttc: v?.encaisseTtc ?? null, encaisse_ht: v?.encaisseHt ?? null, relie_ttc: e?.relieTtc ?? null, ecart_ttc: e?.ecartTtc ?? null,
  });
  if (error) throw new Error(error.message);
}
/** Normale : médiane des écarts des 28 jours précédant `date`. */
async function normale(date: string): Promise<number | null> {
  const { data, error } = await admin.from("controle_destockage_jours").select("ecart_ttc")
    .gte("date", ajouterJours(date, -JOURS_NORMALE)).lt("date", date).eq("statut", "traite");
  if (error) throw new Error(error.message);
  return mediane((data ?? []).map(l => Number(l.ecart_ttc)).filter(n => Number.isFinite(n)));
}
// Lectures complètes, page par page : l'API Supabase s'arrête à 1 000 lignes par requête (plus de 1 600 touches).
async function touchesVues() {
  return await toutesLesPages(async (de, a) => {
    const { data, error } = await admin.from("controle_destockage_touches").select("id,relie,premiere_vue").order("id").range(de, a);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
}
const premieresVues = (vues: { id: unknown; premiere_vue: unknown }[]) => new Map(vues.map(t => [s(t.id), s(t.premiere_vue)]));
const sansLien = (cat: Touche[]) => cat.filter(t => t.type === "item" && !t.relie);
async function noterTouches(cat: Touche[]) {
  const vu = new Date().toISOString();
  for (let i = 0; i < cat.length; i += 500) {
    const { error } = await admin.from("controle_destockage_touches").upsert(
      cat.slice(i, i + 500).map(t => ({ id: t.id, nom: t.nom, type: t.type, relie: t.relie, produit_id: t.produitId, vue_le: vu })));
    if (error) throw new Error(error.message);
  }
}
async function envoisFaits(): Promise<{ empreinte: string; genre: string; titre: string; lien: string | null }[]> {
  const data = await toutesLesPages(async (de, a) => {
    const { data, error } = await admin.from("controle_destockage_envois").select("empreinte,genre,titre,lien").order("empreinte").range(de, a);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
  return data.map(l => ({ empreinte: s(l.empreinte), genre: s(l.genre), titre: s(l.titre), lien: l.lien ? s(l.lien) : null }));
}
async function noterEnvois(lignes: { empreinte: string; genre: string; titre: string; lien: string | null }[]) {
  if (!lignes.length) return;
  const { error } = await admin.from("controle_destockage_envois").upsert(lignes);
  if (error) throw new Error(error.message);
}

/** Premier passage : les 28 jours précédents, pour que la normale existe dès le départ (sans email). */
async function reprendreHistorique(cle: string, veille: string, noms: Map<string, string>) {
  const du = ajouterJours(veille, -JOURS_NORMALE), au = ajouterJours(veille, -1);
  const vs = await ventes(cle, du, au, noms);
  for (let d = du; d <= au; d = ajouterJours(d, 1)) {
    const v = vs.get(d) ?? null;
    await noterJour(d, v, v && !v.enCours ? "traite" : "aucune-vente", 0, false);
  }
}

/** Tout ce qu'il faut pour l'email du matin d'un jour, sans rien écrire. */
async function preparerMatin(cle: string, date: string, heureUtc: number) {
  const noms = await nomsProduits(cle);
  const v = (await ventes(cle, date, date, noms)).get(date) ?? null;
  const cat = await catalogue(cle);
  const vues = await touchesVues();
  const nouvelles = nouvellesTouches(vues.map(t => ({ id: s(t.id), relie: t.relie === true })), cat, vues.length === 0);
  const decision = decisionDuJour(v, heureUtc);
  const vente = decision === "traiter" && v ? v : venteVide(date);
  const norme = await normale(date);
  // Détail de L'Addition : produits vendus dont la touche n'est reliée à rien (null si L'Addition n'est pas lisible)
  let erreurCaisse: string | null = null, sansLienCaisse: VenteCaisse[] | null = null, enMenu = new Set<string>();
  try {
    const caisse = await ventesCaisse(date);
    if (caisse) {
      // Touches masquées (genre « masque » en base, ex. Be water) : jamais dans les emails
      const masques = new Set((await envoisFaits()).filter(e => e.genre === "masque").map(e => e.empreinte.replace(/^vendu:/, "")));
      sansLienCaisse = venduesSansLien(caisse, new Set(cat.filter(t => t.relie && t.remoteId).map(t => t.remoteId)), masques);
      enMenu = produitsEnMenuSeulement(caisse, cat);
    }
    else erreurCaisse = "Compte L'Addition non configuré (LADDITION_IDENTIFIANT, LADDITION_MOT_DE_PASSE)";
  } catch (e) { erreurCaisse = (e as Error).message; }
  const urgences = urgencesDuMatin(vente, nouvelles, norme, sansLienCaisse, enMenu);
  const pistes = touchesRecentes(sansLien(cat), premieresVues(vues), 10);   // pour chercher d'où vient l'écart
  return { noms, v, vente, cat, vues, decision, norme, urgences, pistes, sansLienCaisse, erreurCaisse, enMenu };
}

/** Liste de la semaine (lundi → dimanche) qui contient `jourDeLaSemaine`. */
async function preparerHebdo(cle: string, jourDeLaSemaine: string, cat: Touche[], noms: Map<string, string>) {
  const du = lundi(jourDeLaSemaine), au = ajouterJours(du, 6);
  const vs = await ventes(cle, du, au, noms);
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(du, i)).map(date => ({ date, vente: vs.get(date) ?? null }));
  const libres = sansLien(cat);
  const recentes = touchesRecentes(libres, premieresVues(await touchesVues()));
  // Urgences encore ouvertes : touches toujours sans lien, produits dont le coût dépasse encore le prix cette semaine
  const sansLienIds = new Set(libres.map(t => t.id));
  const trop = new Set([...vs.values()].flatMap(v => coutSuperieurPrix(v).seul.map(l => l.produitId)));
  const ouvertes: Urgence[] = (await envoisFaits()).filter(e =>
    (e.genre === "touche" && sansLienIds.has(e.empreinte.slice(7))) || (e.genre === "cout" && trop.has(e.empreinte.slice(5))))
    .map(e => ({ genre: e.genre as Urgence["genre"], empreinte: e.empreinte, titre: e.titre, detail: "", montant: null, lienYokitup: e.lien }));
  const h = listeHebdo(jours, recentes, libres.length - recentes.length, ouvertes);
  return { h, cle: `hebdo:${du.slice(0, 4)}-${String(numeroSemaine(du)).padStart(2, "0")}` };
}

const destinataires = () => (Deno.env.get("CONTROLE_DESTINATAIRE") || "").split(",").map(x => x.trim()).filter(Boolean);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const maintenant = new Date(), heureUtc = maintenant.getUTCHours();
  const aujourdhui = jourParis(maintenant), veille = ajouterJours(aujourdhui, -1);
  let auto = false, statutAvant: string | null = null, noteCePassage = false;
  try {
    const corps = await req.json().catch(() => ({}));
    const jeton = req.headers.get("x-cron-token");
    if (jeton) {
      const { data } = await admin.from("perso_cron").select("jeton").eq("id", 1).maybeSingle();
      if (!data || data.jeton !== jeton) return reply({ ok: false, message: "Jeton refusé" });
    } else if (!(await callerAdmin(req))) return reply({ ok: false, message: "Réservé à l'administrateur" });
    const cle = Deno.env.get("YOKITUP_API_KEY");
    if (!cle) return reply({ ok: false, message: "Clé Yokitup absente (YOKITUP_API_KEY)" });
    const to = destinataires();
    const date = typeof corps.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(corps.date) ? corps.date : veille;

    // ── Vérification et essais : rien n'est retenu ──
    if (corps.apercu === true || corps.essai === true || (corps.hebdo === true && corps.auto !== true)) {
      // Essai pour une seule personne : seulement une adresse déjà dans la liste, pour ne jamais écrire à quelqu'un d'autre
      const seul = typeof corps.destinataire === "string" ? corps.destinataire.trim().toLowerCase() : "";
      const cible = seul ? to.filter(x => x.toLowerCase() === seul) : to;
      if (seul && !cible.length) return reply({ ok: false, message: "Adresse absente de CONTROLE_DESTINATAIRE" });
      if (corps.hebdo === true && corps.apercu !== true) {   // liste de la semaine écoulée, envoyée pour essai
        const cat = await catalogue(cle), noms = await nomsProduits(cle);
        const { h } = await preparerHebdo(cle, ajouterJours(lundi(aujourdhui), -1), cat, noms);
        if (!to.length) return reply({ ok: false, message: "Aucun destinataire (secret CONTROLE_DESTINATAIRE)" });
        const echec = await envoyer(cible, "ESSAI - " + sujetHebdo(h.semaine), emailHebdoHtml(h, true));
        return echec ? reply({ ok: false, message: echec }) : reply({ ok: true, envoye: 1, destinataires: cible.length, semaine: h.semaine });
      }
      const p = await preparerMatin(cle, date, 23);
      const deja = new Set((await envoisFaits()).map(e => e.empreinte));
      // Comme le vrai passage : les produits déjà signalés vont en gris, pas en urgence (les autres urgences restent, pour voir l'email)
      const urgences = p.urgences.filter(u => u.genre !== "vendu" || !deja.has(u.empreinte));
      const caisse = p.sansLienCaisse ? { sansLien: p.sansLienCaisse, dejaSignales: p.sansLienCaisse.filter(x => deja.has("vendu:" + x.id)) } : null;
      const sujet = sujetMatin(urgences.length, date), html = emailMatinHtml(p.vente, p.norme, urgences, corps.essai === true, p.pistes, caisse);
      if (corps.apercu === true) {
        const hebdo = corps.hebdo === true ? (await preparerHebdo(cle, date, p.cat, p.noms)).h : null;
        return reply({ ok: true, date, decision: p.decision, ecart: p.v ? ecartDuJour(p.v) : null, normale: p.norme, urgences, sujet, html,
          caisse: p.sansLienCaisse ? { sansLien: p.sansLienCaisse.length, total: p.sansLienCaisse.reduce((t, x) => t + x.ttc, 0) } : { erreur: p.erreurCaisse },
          destinataires: to.length, ...(hebdo ? { hebdo, sujetHebdo: sujetHebdo(hebdo.semaine), htmlHebdo: emailHebdoHtml(hebdo, false) } : {}) });
      }
      if (!to.length) return reply({ ok: false, message: "Aucun destinataire (secret CONTROLE_DESTINATAIRE)" });
      const echec = await envoyer(cible, "ESSAI - " + sujet, html);
      return echec ? reply({ ok: false, message: echec }) : reply({ ok: true, envoye: 1, destinataires: cible.length, urgences: urgences.length });
    }

    // ── Passage programmé ──
    if (!(jeton && corps.auto === true)) return reply({ ok: false, message: "Appel inconnu" });
    auto = true;
    if (!to.length) return reply({ ok: false, message: "Aucun destinataire (secret CONTROLE_DESTINATAIRE)" });
    const resultat: Record<string, unknown> = { ok: true, date: veille };
    const deja = await jourConnu(veille);
    statutAvant = deja;
    let lu: { cat: Touche[]; noms: Map<string, string> } | null = null;   // réutilisé par la liste du lundi
    if (deja !== "traite" && deja !== "aucune-vente") {
      const { count } = await admin.from("controle_destockage_jours").select("date", { count: "exact", head: true });
      const p = await preparerMatin(cle, veille, heureUtc);
      lu = { cat: p.cat, noms: p.noms };
      if (p.decision === "attendre") return reply({ ok: true, date: veille, attente: true });
      if (!count) await reprendreHistorique(cle, veille, p.noms);
      const norme = count ? p.norme : await normale(veille);
      const urgences = count ? p.urgences : urgencesDuMatin(p.vente, [], norme, p.sansLienCaisse, p.enMenu);
      const envois = await envoisFaits();
      const nouvelles = aEnvoyer(urgences, new Set(envois.map(e => e.empreinte)));
      if (nouvelles.length) {
        const envoyees = new Set(nouvelles.map(u => u.empreinte));
        const caisse = p.sansLienCaisse ? { sansLien: p.sansLienCaisse, dejaSignales: p.sansLienCaisse.filter(x => !envoyees.has("vendu:" + x.id)) } : null;
        const echec = await envoyer(to, sujetMatin(nouvelles.length, veille), emailMatinHtml(p.vente, norme, nouvelles, false, p.pistes, caisse));
        if (echec) return reply({ ok: false, message: echec });   // rien de retenu : nouvel essai au prochain passage
        await noterEnvois(nouvelles.map(u => ({ empreinte: u.empreinte, genre: u.genre, titre: u.titre, lien: u.lienYokitup })));
      }
      await noterTouches(p.cat);
      await noterJour(veille, p.decision === "traiter" ? p.v : null, p.decision === "traiter" ? "traite" : "aucune-vente", nouvelles.length, nouvelles.length > 0);
      noteCePassage = true;
      Object.assign(resultat, { decision: p.decision, urgences: nouvelles.length, envoye: nouvelles.length > 0, caisse: p.erreurCaisse ?? "lue" });
    }
    // Le lundi : liste de la semaine écoulée, une seule fois
    const cleSemaine = `hebdo:${lundi(veille).slice(0, 4)}-${String(numeroSemaine(veille)).padStart(2, "0")}`;
    if (new Date(aujourdhui + "T12:00:00Z").getUTCDay() === 1 && !(await envoisFaits()).some(e => e.empreinte === cleSemaine)) {
      const { cat, noms } = lu ?? { cat: await catalogue(cle), noms: await nomsProduits(cle) };   // déjà lus ce matin : pas de 2e lecture
      const { h, cle: cleHebdo } = await preparerHebdo(cle, veille, cat, noms);
      const echec = await envoyer(to, sujetHebdo(h.semaine), emailHebdoHtml(h, false));
      if (echec) return reply({ ok: false, message: echec });
      await noterEnvois([{ empreinte: cleHebdo, genre: "hebdo", titre: sujetHebdo(h.semaine), lien: null }]);
      resultat.hebdo = h.semaine;
    }
    resultat.duree_s = Math.round((Date.now() - maintenant.getTime()) / 1000);   // à surveiller face au délai de 150 s
    return reply(resultat);
  } catch (e) {
    const message = "Erreur : " + (e as Error).message;
    // Au rattrapage de 11 h UTC, une lecture impossible est notée (signalée dans la liste du lundi) ; à 8 h, on réessaiera.
    // Jamais sur un jour déjà traité ou noté dans ce passage (ex. : la liste du lundi échoue après le contrôle du jour).
    if (auto && noterNonLu(heureUtc, statutAvant, noteCePassage)) await noterJour(veille, null, "non-lu", 0, false).catch(() => {});
    return reply({ ok: false, message });
  }
});
