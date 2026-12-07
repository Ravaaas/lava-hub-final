// Edge Function "controle-destockage" — VERSION SONDE (étape 1) : lit Yokitup et renvoie les réponses brutes, rien d'autre.
// Sert à voir la forme réelle des ventes de caisse et du catalogue de touches avant d'écrire les règles (regles.ts).
// Lecture seule : uniquement des requêtes GET vers https://api.yokitup.com ; rien n'est écrit, aucun email n'est envoyé.
//
// À déployer : Supabase > Edge Functions > Deploy a new function > "Via Editor", nom : controle-destockage.
// Laisser "Verify JWT" activé. SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement.
// Secret déjà en place : YOKITUP_API_KEY (le même que la fonction « yokitup »).
//
// Appel (POST JSON), jeton de la table perso_cron (en-tête x-cron-token) ou admin connecté :
//   { apercu: true, chemins: ["/pos_integrations", "/pos_orders?…"], pages?: 1 }
// Chaque chemin doit commencer par « / » ; la réponse donne, pour chacun, le statut HTTP et les premières pages brutes.
// Réponse (toujours HTTP 200) : { ok: true, reponses: [{ chemin, statut, pages: [...] }] } ou { ok: false, message }.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const OWNER = "alexandre.ravasio@outlook.com";
const API = "https://api.yokitup.com";
const VERSION = "2026-06-01";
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

/** GET brut, pages suivies par links.next jusqu'à `maxPages`. */
async function brut(cle: string, chemin: string, maxPages: number): Promise<{ chemin: string; statut: number; pages: unknown[] }> {
  const pages: unknown[] = [];
  let url: string | null = API + chemin, statut = 0;
  for (let n = 0; url && n < maxPages; n++) {
    if (!url.startsWith(API + "/")) break;
    const res = await fetch(url, { method: "GET", headers: { Authorization: `Bearer ${cle}`, "Yokitup-Version": VERSION, Accept: "application/json" } });
    statut = res.status;
    const texte = await res.text();
    let corps: unknown = texte.slice(0, 2000);
    try { corps = JSON.parse(texte); } catch { /* texte brut */ }
    pages.push(corps);
    if (!res.ok) break;
    const next = (corps as { links?: { next?: unknown } } | null)?.links?.next;
    url = typeof next === "string" && next ? new URL(next, API).toString() : null;
  }
  return { chemin, statut, pages };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const corps = await req.json().catch(() => ({}));
    const jeton = req.headers.get("x-cron-token");
    if (jeton) {
      const { data } = await admin.from("perso_cron").select("jeton").eq("id", 1).maybeSingle();
      if (!data || data.jeton !== jeton) return reply({ ok: false, message: "Jeton refusé" });
    } else if (!(await callerAdmin(req))) return reply({ ok: false, message: "Réservé à l'administrateur" });
    if (corps.apercu !== true) return reply({ ok: false, message: "Version sonde : seul { apercu: true } est accepté" });
    const cle = Deno.env.get("YOKITUP_API_KEY");
    if (!cle) return reply({ ok: false, message: "Clé Yokitup absente (YOKITUP_API_KEY)" });
    const chemins = (Array.isArray(corps.chemins) ? corps.chemins : []).map(String).filter((c: string) => c.startsWith("/") && !c.startsWith("//")).slice(0, 10);
    if (!chemins.length) return reply({ ok: false, message: "Aucun chemin (ex. « /pos_integrations »)" });
    const maxPages = Math.min(Math.max(Number(corps.pages) || 1, 1), 60);
    const reponses = [];
    for (const c of chemins) reponses.push(await brut(cle, c, maxPages));
    return reply({ ok: true, reponses });
  } catch (e) {
    return reply({ ok: false, message: "Erreur : " + (e as Error).message });
  }
});
