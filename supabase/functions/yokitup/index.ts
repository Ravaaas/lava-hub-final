// Edge Function "yokitup" — LIT les recettes Yokitup et en range une copie dans la table yokitup_recettes,
// avec leur coût matière dans yokitup_couts (onglet Ratio, admin seulement : voir couts.ts pour le calcul).
// Sens unique, lecture seule : cette fonction n'envoie que des requêtes GET à Yokitup (voir `lire`), elle ne crée,
// ne modifie et ne supprime jamais rien chez Yokitup. Elle ne touche pas non plus aux fiches recette du Hub :
// l'admin compare puis reprend les grammages lui-même (Config > Yokitup).
//
// Allergènes : ceux des produits achetés viennent de Yokitup, ceux des recettes et sous-recettes sont recalculés à partir
// de leurs ingrédients (allergenes.ts), rangés dans les ingrédients de yokitup_recettes et dans yokitup_allergenes
// (une ligne par recette Yokitup, comparée aux fiches techniques du Hub dans Config > Yokitup).
//
// Recettes « event » (étiquette RECETTE EVENT : Taste of Paris, Lyon…) : copiées à part dans yokitup_events, avec la quantité
// que la recette produit (« 95 kg ») ; affichées dans Fiches recette > Event et proposées dans les groupes.
// Une erreur ici n'empêche pas la copie des autres recettes (message « events non lus » dans yokitup_synchros).
//
// Fichiers à déployer ensemble : index.ts, couts.ts et allergenes.ts.
// À déployer une seule fois : Supabase > Edge Functions > Deploy a new function > "Via Editor", nom : yokitup.
// Laisser "Verify JWT" activé. SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement.
// Secret à créer par le propriétaire (Supabase > Edge Functions > Secrets) :
//   YOKITUP_API_KEY       clé API Yokitup (Bearer)
//   YOKITUP_ETIQUETTES    facultatif ; par défaut « RECETTE CARTE,RECETTE MENU,RECETTE LUNCH »
//
// Appels (POST JSON) :
//   admin connecté (bouton « Mettre à jour depuis Yokitup »)  {}
//   lecture de la nuit (pg_cron)                              { auto: true } + en-tête x-cron-token (jeton de la table perso_cron)
// Réponse (toujours HTTP 200) : { ok: true, recettes } ou { ok: false, message }.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { calculateurCouts, coutsDesStocks, lignesParRecette, lireLigneRecette, lireProduit, lireUnite, prixDesFournisseurs, type LigneRecetteYk } from "./couts.ts";
import { calculateurAllergenes, lirePresence, type Presence } from "./allergenes.ts";

const ETIQUETTE_EVENT = "RECETTE EVENT";
const OWNER = "alexandre.ravasio@outlook.com";
const API = "https://api.yokitup.com";
const VERSION = "2026-06-01";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const reply = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...cors, "Content-Type": "application/json" } });

/** Prénom de l'admin connecté, ou null. */
async function callerAdmin(req: Request): Promise<string | null> {
  const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const { data: { user } } = await admin.auth.getUser(jwt);
  const email = user?.email?.toLowerCase();
  if (!email) return null;
  const { data: m } = await admin.from("membres").select("prenom,role,actif,doit_changer_mdp").eq("email", email).maybeSingle();
  if (email === OWNER) return m?.prenom || "Admin";
  return m && m.actif && !m.doit_changer_mdp && m.role === "admin" ? m.prenom : null;
}

// ── Lecture de Yokitup : GET uniquement, pages suivies jusqu'au bout ──
type Ligne = Record<string, unknown>;
async function lire(cle: string, chemin: string, params: Record<string, string> = {}): Promise<Ligne[]> {
  const out: Ligne[] = [];
  const q = new URLSearchParams(params).toString();
  let url: string | null = `${API}${chemin}${q ? "?" + q : ""}`;
  for (let pages = 0; url; pages++) {
    if (pages >= 1000) throw new Error(`Trop de pages sur ${chemin} : lecture arrêtée, copie inchangée`);
    if (!url.startsWith(API + "/")) throw new Error("Adresse de page inattendue : " + url);
    let res = await fetch(url, { method: "GET", headers: { Authorization: `Bearer ${cle}`, "Yokitup-Version": VERSION, Accept: "application/json" } });
    for (let essai = 0; res.status === 429 && essai < 3; essai++) {   // trop de requêtes : on attend le temps demandé
      await new Promise(r => setTimeout(r, Math.min(Number(res.headers.get("Retry-After") || 2), 20) * 1000));
      res = await fetch(url, { method: "GET", headers: { Authorization: `Bearer ${cle}`, "Yokitup-Version": VERSION, Accept: "application/json" } });
    }
    if (res.status === 401) throw new Error("Clé Yokitup refusée (401) : vérifier YOKITUP_API_KEY");
    if (!res.ok) throw new Error(`Yokitup a répondu ${res.status} sur ${chemin}`);
    const corps = await res.json();
    if (Array.isArray(corps?.data)) out.push(...corps.data);
    // page suivante : adresse complète ou relative (« /products?page=2 »), toujours chez Yokitup
    url = typeof corps?.links?.next === "string" && corps.links.next ? new URL(corps.links.next, API).toString() : null;
  }
  return out;
}
/** Même lecture, un identifiant à la fois : Yokitup ne filtre que sur UNE valeur (« a,b » renvoie une liste vide). */
async function lireParIds(cle: string, chemin: string, nomParam: string, ids: string[]): Promise<Ligne[]> {
  const out: Ligne[] = [];
  for (const id of ids) out.push(...await lire(cle, chemin, { [nomParam]: id }));
  return out;
}

const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
/** « BŒUF/PLEUROTE (CARTE) » → { plat: « BŒUF/PLEUROTE », version: « CARTE » } */
function decouper(nom: string): { plat: string; version: string } {
  const m = nom.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  return m ? { plat: m[1].trim(), version: m[2].trim().toUpperCase() } : { plat: nom.trim(), version: "" };
}

async function synchroniser(cle: string) {
  const voulues = (Deno.env.get("YOKITUP_ETIQUETTES") || "RECETTE CARTE,RECETTE MENU,RECETTE LUNCH")
    .split(",").map(x => x.trim().toUpperCase()).filter(Boolean);
  const tags = await lire(cle, "/tags");
  const nomTag = new Map(tags.map(t => [s(t.id), s(t.name)]));
  const tagIds = tags.filter(t => voulues.includes(s(t.name).trim().toUpperCase())).map(t => s(t.id));
  if (!tagIds.length) throw new Error(`Aucune étiquette ${voulues.join(" / ")} trouvée dans Yokitup`);

  const liensTags = await lireParIds(cle, "/product_tags", "tag_ids", tagIds);
  const etiquettesDe = new Map<string, string[]>();
  for (const l of liensTags) {
    const p = s(l.product_id), n = nomTag.get(s(l.tag_id)) || "";
    if (tagIds.includes(s(l.tag_id))) etiquettesDe.set(p, [...(etiquettesDe.get(p) || []), n]);
  }
  // Tous les produits en une lecture (pages de 50), triés ici : moins de requêtes qu'un appel par produit.
  const produits = new Map((await lire(cle, "/products")).map(p => [s(p.id), p]));
  const recettes = [...etiquettesDe.keys()].map(id => produits.get(id))
    .filter((p): p is Ligne => !!p && s(p.type) === "recipe" && s(p.status) === "active");
  // Lecture vide = anomalie (clé limitée, filtre changé…) : on s'arrête sans effacer la copie existante.
  if (!recettes.length) {
    throw new Error(`Aucune recette lue (étiquettes trouvées : ${tagIds.length}, produits étiquetés : ${etiquettesDe.size}, ` +
      `liens lus : ${liensTags.length}, produits lus : ${produits.size}) : copie inchangée`);
  }
  const ingredients = await lireParIds(cle, "/recipe_ingredients", "recipe_product_ids", recettes.map(r => s(r.id)));
  const lignesUnites = await lire(cle, "/measurement_units");
  const unites = new Map(lignesUnites.map(u => [s(u.id), s(u.name)]));
  // Lignes de toutes les recettes, sous-recettes comprises (coûts et allergènes des sous-recettes).
  // Une erreur ici n'empêche pas la copie : on garde alors les seules lignes des recettes étiquetées.
  const toutes = await lireToutesLesLignes(cle, produits, ingredients).catch(() => ingredients.map(lireLigneRecette));
  // Allergènes : une erreur ici n'empêche pas la copie des recettes (ingrédients alors sans allergènes).
  let allergenesDe: (id: string) => { allergenes: string[]; traces: string[] } = () => ({ allergenes: [], traces: [] });
  let messageAllergenes = "", presencesLues = 0;
  try {
    const presences = await lirePresences(cle);
    presencesLues = presences.length;
    const ingredientsDe = new Map([...lignesParRecette(toutes)].map(([r, l]) => [r, l.map(x => x.ingredient)]));
    allergenesDe = calculateurAllergenes(presences, ingredientsDe);
  } catch (e) {
    messageAllergenes = "allergènes non lus : " + (e instanceof Error ? e.message : String(e));
  }

  const lu = new Date().toISOString();
  // Ingrédients d'une recette tels que rangés dans le Hub (nom, quantité, unité, sous-recette, allergènes).
  const ingredientsDe = (lignesRecettes: Ligne[], id: string) => lignesRecettes.filter(i => s(i.recipe_product_id) === id).map(i => {
    const pid = s(i.ingredient_product_id), p = produits.get(pid);
    return {
      id: pid, nom: s(p?.name) || s(i.name), quantite: s(i.quantity), unite: unites.get(s(i.measurement_unit_id)) || "",
      sous_recette: s(p?.type) === "recipe", ...allergenesDe(pid),
    };
  });
  const lignes = recettes.map(r => {
    const nom = s(r.name), { plat, version } = decouper(nom);
    return { id: s(r.id), nom, plat, version, etiquettes: etiquettesDe.get(s(r.id)) || [], lu_le: lu, ingredients: ingredientsDe(ingredients, s(r.id)) };
  });
  // La copie est remplacée : recettes lues mises à jour, recettes disparues (désactivées, étiquette retirée) effacées.
  if (lignes.length) {
    const { error } = await admin.from("yokitup_recettes").upsert(lignes);
    if (error) throw new Error("Enregistrement impossible : " + error.message);
  }
  // Coûts matière (onglet Ratio) : une erreur ici n'empêche pas la copie des recettes d'être à jour.
  let couts = 0, messageCouts = "";
  try {
    couts = await enregistrerCouts(cle, lignes.map(l => l.id), produits, toutes, lignesUnites, lu);
  } catch (e) {
    messageCouts = "coûts non lus : " + (e instanceof Error ? e.message : String(e));
  }
  // Allergènes de chaque recette active de Yokitup (sous-recettes comprises), pour la comparaison avec les fiches techniques.
  let recettesAllergenes = 0;
  if (!messageAllergenes && presencesLues) {
    try { recettesAllergenes = await enregistrerAllergenes(produits, allergenesDe, lu); }
    catch (e) { messageAllergenes = "allergènes non enregistrés : " + (e instanceof Error ? e.message : String(e)); }
  } else if (!messageAllergenes) messageAllergenes = "aucun allergène lu dans Yokitup";
  // Recettes « event » : une erreur ici n'empêche pas le reste d'être à jour.
  let events = 0, messageEvents = "";
  try {
    events = await enregistrerEvents(cle, tags, produits, unites, ingredientsDe, lu);
  } catch (e) {
    messageEvents = "events non lus : " + (e instanceof Error ? e.message : String(e));
  }
  const garder = lignes.map(l => l.id);
  const { data: anciennes } = await admin.from("yokitup_recettes").select("id");
  const aEffacer = (anciennes || []).map(a => a.id as string).filter(id => !garder.includes(id));
  if (aEffacer.length) await admin.from("yokitup_recettes").delete().in("id", aEffacer);
  return { recettes: lignes.length, plats: new Set(lignes.map(l => l.plat)).size, effacees: aEffacer.length, couts, messageCouts, recettesAllergenes, messageAllergenes, events, messageEvents };
}

/** Recettes actives étiquetées RECETTE EVENT, copiées dans yokitup_events (celles qui ont perdu l'étiquette sont effacées). Renvoie leur nombre. */
async function enregistrerEvents(cle: string, tags: Ligne[], produits: Map<string, Ligne>, unites: Map<string, string>,
  ingredientsDe: (lignes: Ligne[], id: string) => unknown[], lu: string): Promise<number> {
  const tag = tags.find(t => s(t.name).trim().toUpperCase() === ETIQUETTE_EVENT);
  if (!tag) throw new Error(`étiquette ${ETIQUETTE_EVENT} absente de Yokitup : copie inchangée`);
  const liens = await lire(cle, "/product_tags", { tag_ids: s(tag.id) });
  const ids = [...new Set(liens.filter(l => s(l.tag_id) === s(tag.id)).map(l => s(l.product_id)))];
  const recettes = ids.map(id => produits.get(id)).filter((p): p is Ligne => !!p && s(p.type) === "recipe" && s(p.status) === "active");
  const lignesRecettes = await lireParIds(cle, "/recipe_ingredients", "recipe_product_ids", recettes.map(r => s(r.id)));
  // « 95 kg », « 1 pièce » : ce que produit la recette (ses quantités sont celles de ce lot)
  const nombre = (v: unknown) => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) ? String(n) : ""; };
  const lignes = recettes.map(r => ({
    id: s(r.id), nom: s(r.name), lu_le: lu,
    pour: [nombre(r.main_packaging_quantity), unites.get(s(r.main_packaging_measurement_unit_id)) || ""].filter(Boolean).join(" "),
    ingredients: ingredientsDe(lignesRecettes, s(r.id)),
  }));
  if (lignes.length) {
    const { error } = await admin.from("yokitup_events").upsert(lignes);
    if (error) throw new Error(error.message);
  }
  const garder = new Set(lignes.map(l => l.id));
  const { data: anciennes, error } = await admin.from("yokitup_events").select("id");
  if (error) throw new Error(error.message);
  const aEffacer = (anciennes || []).map(a => a.id as string).filter(id => !garder.has(id));
  if (aEffacer.length) await admin.from("yokitup_events").delete().in("id", aEffacer);
  return lignes.length;
}

/** Lignes de toutes les recettes (sous-recettes comprises) : la liste complète d'abord, sinon recette par recette,
 *  puis les sous-recettes dont les lignes manquent encore (liste tronquée ou refusée), lues une par une. */
async function lireToutesLesLignes(cle: string, produits: Map<string, Ligne>, ingredients: Ligne[]): Promise<LigneRecetteYk[]> {
  let toutes = (await lire(cle, "/recipe_ingredients")).map(lireLigneRecette);
  if (!toutes.length) toutes = ingredients.map(lireLigneRecette);
  const connues = new Set(toutes.map(l => l.recette));
  for (let tour = 0; tour < 10; tour++) {
    const aLire = [...new Set(toutes.map(l => l.ingredient))].filter(id => s(produits.get(id)?.type) === "recipe" && !connues.has(id));
    if (!aLire.length) break;
    const lues = (await lireParIds(cle, "/recipe_ingredients", "recipe_product_ids", aLire)).map(lireLigneRecette);
    aLire.forEach(id => connues.add(id));
    toutes = toutes.concat(lues);
  }
  return toutes;
}

/** Allergènes déclarés dans Yokitup (produits achetés) : la liste complète, sinon allergène par allergène
 *  (Yokitup ne filtre que sur une valeur à la fois). */
async function lirePresences(cle: string): Promise<Presence[]> {
  const noms = new Map((await lire(cle, "/allergens")).map(a => [s(a.id), s(a.name)]));
  if (!noms.size) throw new Error("liste des allergènes vide");
  let lignes = await lire(cle, "/product_allergens");
  if (!lignes.length) lignes = await lireParIds(cle, "/product_allergens", "allergen_ids", [...noms.keys()]);
  return lignes.map(x => lirePresence(x, noms)).filter((p): p is Presence => !!p);
}

/** Une ligne par recette active de Yokitup dans yokitup_allergenes ; les recettes disparues sont effacées. Renvoie le nombre de recettes. */
async function enregistrerAllergenes(produits: Map<string, Ligne>, allergenesDe: (id: string) => { allergenes: string[]; traces: string[] }, lu: string): Promise<number> {
  const lignes = [...produits.values()].filter(p => s(p.type) === "recipe" && s(p.status) === "active")
    .map(p => ({ id: s(p.id), nom: s(p.name), ...allergenesDe(s(p.id)), lu_le: lu }));
  if (!lignes.length) return 0;
  for (let i = 0; i < lignes.length; i += 500) {
    const { error } = await admin.from("yokitup_allergenes").upsert(lignes.slice(i, i + 500));
    if (error) throw new Error(error.message);
  }
  const garder = new Set(lignes.map(l => l.id));
  const { data: anciennes } = await admin.from("yokitup_allergenes").select("id");
  const aEffacer = (anciennes || []).map(a => a.id as string).filter(id => !garder.has(id));
  if (aEffacer.length) await admin.from("yokitup_allergenes").delete().in("id", aEffacer);
  return lignes.length;
}

/** Coût de chaque recette lue, recalculé comme Yokitup (sous-recettes comprises), rangé dans yokitup_couts. Renvoie le nombre de recettes chiffrées. */
async function enregistrerCouts(cle: string, ids: string[], produits: Map<string, Ligne>, toutes: LigneRecetteYk[], lignesUnites: Ligne[], lu: string): Promise<number> {
  const calcul = calculateurCouts({
    produits: new Map([...produits].map(([id, p]) => [id, lireProduit(p)])),
    unites: new Map(lignesUnites.map(u => [s(u.id), lireUnite(u)])),
    lignes: lignesParRecette(toutes),
    coutStock: coutsDesStocks(await lire(cle, "/product_stocks")),
    prixFournisseur: prixDesFournisseurs(await lire(cle, "/supplier_products")),
  });
  const lignes = ids.map(id => ({ recette_id: id, ...calcul(id), lu_le: lu }));
  const { error } = await admin.from("yokitup_couts").upsert(lignes);
  if (error) throw new Error(error.message);
  return lignes.filter(l => l.cout !== null).length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let par = "";
  try {
    const corps = await req.json().catch(() => ({}));
    const jeton = req.headers.get("x-cron-token");
    if (jeton) {
      const { data } = await admin.from("perso_cron").select("jeton").eq("id", 1).maybeSingle();
      if (!data || data.jeton !== jeton || corps.auto !== true) return reply({ ok: false, message: "Jeton refusé" });
      par = "Lecture de la nuit";
    } else {
      const prenom = await callerAdmin(req);
      if (!prenom) return reply({ ok: false, message: "Réservé à l'administrateur" });
      par = prenom;
    }
    const cle = Deno.env.get("YOKITUP_API_KEY");
    if (!cle) return reply({ ok: false, message: "Clé Yokitup absente : à coller dans Supabase > Edge Functions > Secrets (YOKITUP_API_KEY)" });

    const r = await synchroniser(cle);
    const message = `${r.plats} plats · ${r.messageCouts || `${r.couts} coûts`} · ${r.messageAllergenes || `allergènes de ${r.recettesAllergenes} recettes`} · ${r.messageEvents || `${r.events} recettes event`}`;
    await admin.from("yokitup_synchros").insert({ par, recettes: r.recettes, ok: true, message });
    await admin.from("audit_log").insert({ ts: Date.now(), action: "lecture Yokitup", fiche_nom: "Yokitup", profil: par,
      detail: [`${r.recettes} recettes lues (${r.plats} plats)`, r.messageCouts || `${r.couts} coûts calculés`, r.messageAllergenes || `allergènes de ${r.recettesAllergenes} recettes`, r.messageEvents || `${r.events} recettes event`, ...(r.effacees ? [`${r.effacees} recette(s) retirée(s) de Yokitup`] : [])] });
    return reply({ ok: true, recettes: r.recettes, plats: r.plats, couts: r.couts, ...(r.messageCouts ? { avertissement: r.messageCouts } : {}) });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await admin.from("yokitup_synchros").insert({ par, recettes: 0, ok: false, message }).then(() => {}, () => {});
    return reply({ ok: false, message });
  }
});
