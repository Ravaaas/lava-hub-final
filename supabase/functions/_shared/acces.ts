// Accès commun à toutes les Edge Functions du Hub : client « service_role » (côté serveur seulement), réponse JSON,
// contrôle « admin » et jeton des tâches programmées. Chaque fonction l'importe : le déployer avec elle
// (le CLI Supabase envoie ce fichier tout seul ; par l'éditeur du tableau de bord, l'ajouter à la main).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/** Propriétaire : admin de secours, même sans ligne dans « membres » (comme mon_role() dans la base). */
export const OWNER = "alexandre.ravasio@outlook.com";
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
/** Toujours HTTP 200 : l'app lit { ok, message }. */
export const reply = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...cors, "Content-Type": "application/json" } });

/** Admin actif qui appelle (son email et son prénom), sinon null. */
export async function appelantAdmin(req: Request): Promise<{ email: string; prenom: string } | null> {
  const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const { data: { user } } = await admin.auth.getUser(jwt);
  const email = user?.email?.toLowerCase();
  if (!email) return null;
  const { data: m } = await admin.from("membres").select("prenom,role,actif").eq("email", email).maybeSingle();
  if (email === OWNER) return { email, prenom: m?.prenom || "Admin" };
  return m && m.actif && m.role === "admin" ? { email, prenom: m.prenom } : null;
}
/** Email de l'admin actif qui appelle, sinon null. */
export const callerAdmin = async (req: Request): Promise<string | null> => (await appelantAdmin(req))?.email ?? null;

/** Appel d'une tâche programmée (pg_cron) : le jeton reçu est celui de la table perso_cron, connu de la base seulement. */
export async function jetonCronValide(jeton: string): Promise<boolean> {
  const { data } = await admin.from("perso_cron").select("jeton").eq("id", 1).maybeSingle();
  return !!data && data.jeton === jeton;
}
