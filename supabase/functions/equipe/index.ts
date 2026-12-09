// Edge Function "equipe" — gère les comptes de connexion sans jamais exposer la clé secrète au navigateur.
// À déployer une seule fois : Supabase > Edge Functions > Deploy a new function > "Via Editor", nom : equipe.
// Laisser "Verify JWT" activé. SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis automatiquement.
//
// Actions (POST JSON) :
//   activer       { email, password, code } : publique, pour un profil actif qui n'a pas encore de compte, avec le code de première
//                 connexion que la base a créé pour lui et qu'un admin lui a donné (sans code, n'importe qui pourrait prendre le profil)
//   reinitialiser { email }            : admin — supprime le compte : la personne recrée son mot de passe à sa prochaine connexion
//   supprimer     { email }            : admin — supprime le compte et le profil
import { admin, callerAdmin, cors, OWNER, reply } from "../_shared/acces.ts";

async function findUser(email: string) {
  for (let page = 1; page <= 10; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const u = data?.users.find((x) => x.email?.toLowerCase() === email);
    if (u) return u;
    if (!data || data.users.length < 200) break;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { action, email: rawEmail, password, code } = await req.json();
    const email = String(rawEmail || "").trim().toLowerCase();
    if (!email) return reply({ ok: false, message: "Identifiant manquant" });

    if (action === "activer") {
      if (String(password || "").length < 8) return reply({ ok: false, message: "8 caractères minimum" });
      const { data: m } = await admin.from("membres").select("actif,compte_cree,code_activation").eq("email", email).maybeSingle();
      if (!(m && m.actif && !m.compte_cree)) return reply({ ok: false, message: "Première connexion non disponible pour ce profil" });
      // 8 caractères tirés au hasard par la base (32 possibles chacun) : impossible à deviner, même par un robot.
      const saisi = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!m.code_activation || saisi !== m.code_activation) return reply({ ok: false, message: "Code incorrect : demande-le à un admin" });
      const { data: cree, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) return reply({ ok: false, message: "Création du compte impossible : " + error.message });
      // Le profil doit être marqué « compte créé » (la base efface alors le code) ; sinon le compte est retiré pour pouvoir recommencer.
      const { error: e2 } = await admin.from("membres").update({ compte_cree: true }).eq("email", email);
      if (e2) {
        if (cree.user) await admin.auth.admin.deleteUser(cree.user.id);
        return reply({ ok: false, message: "Création du compte impossible : " + e2.message });
      }
      return reply({ ok: true });
    }

    const caller = await callerAdmin(req);
    if (!caller) return reply({ ok: false, message: "Réservé à l'administrateur" });
    if (email === OWNER || email === caller) return reply({ ok: false, message: "Action impossible sur ce compte" });

    if (action === "reinitialiser" || action === "supprimer") {
      const u = await findUser(email);
      if (u) {
        const { error } = await admin.auth.admin.deleteUser(u.id);
        if (error) return reply({ ok: false, message: error.message });
      }
      if (action === "supprimer") {
        await admin.from("membres").delete().eq("email", email);
      } else {
        // la base crée alors un nouveau code de première connexion
        const { error } = await admin.from("membres").update({ compte_cree: false }).eq("email", email);
        if (error) return reply({ ok: false, message: error.message });
      }
      return reply({ ok: true });
    }
    return reply({ ok: false, message: "Action inconnue" });
  } catch (e) {
    return reply({ ok: false, message: "Erreur : " + (e as Error).message });
  }
});
