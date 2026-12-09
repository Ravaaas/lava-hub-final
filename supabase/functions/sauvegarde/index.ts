// Edge Function "sauvegarde" — envoie par email, en pièce jointe, la dernière sauvegarde de la nuit (table « sauvegardes »)
// et les photos des fiches recette. Les sauvegardes de la nuit sont rangées dans la base qu'elles protègent : cette copie
// du lundi en garde une ailleurs, si la base est perdue.
// Déploiement : `npx supabase functions deploy sauvegarde` (envoie aussi ../_shared). Laisser "Verify JWT" activé.
// Secrets : ceux des récaps pour l'envoi (GMAIL_USER et GMAIL_APP_PASSWORD, sinon RESEND_API_KEY et RECAP_EXPEDITEUR) ;
//   SAUVEGARDE_DESTINATAIRE  facultatif : adresse(s) séparées par des virgules (par défaut : le propriétaire).
// Appels (POST JSON) :
//   pg_cron, le lundi  { auto: true } + en-tête x-cron-token (jeton de la table perso_cron)
//   admin connecté     {} : envoi tout de suite (essai)
// Réponse (toujours HTTP 200) : { ok: true, destinataire, octets } ou { ok: false, message }. Chaque envoi est noté au Journal.
import { admin, appelantAdmin, cors, jetonCronValide, OWNER, reply } from "../_shared/acces.ts";
import { envoyerEmail } from "../_shared/email.ts";

const noter = (par: string, detail: string) =>
  admin.from("audit_log").insert({ ts: Date.now(), action: "envoi sauvegarde", fiche_nom: "Sauvegarde", profil: par, detail: [detail] }).then(() => {}, () => {});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let par = "";
  try {
    const corps = await req.json().catch(() => ({}));
    const jeton = req.headers.get("x-cron-token");
    if (jeton) {
      if (corps.auto !== true || !(await jetonCronValide(jeton))) return reply({ ok: false, message: "Jeton refusé" });
      par = "Envoi du lundi";
    } else {
      const appelant = await appelantAdmin(req);
      if (!appelant) return reply({ ok: false, message: "Réservé à l'administrateur" });
      par = appelant.prenom;
    }
    const { data: s, error } = await admin.from("sauvegardes").select("cree_le,contenu").order("cree_le", { ascending: false }).limit(1).maybeSingle();
    if (error || !s) throw new Error("aucune sauvegarde à envoyer" + (error ? " : " + error.message : ""));
    // Les photos (lourdes) ne sont pas dans les sauvegardes de la nuit : elles sont jointes ici.
    const { data: photos, error: e2 } = await admin.from("fiches_recette").select("id,photo").not("photo", "is", null);
    if (e2) throw new Error("photos illisibles : " + e2.message);

    const jour = String(s.cree_le).slice(0, 10);
    // raccourci: pièce jointe non compressée et Gmail refuse un email de plus de 25 Mo (environ 60 photos ; 10 en décembre 2026), compresser (CompressionStream) ou envoyer les photos à part quand la carte approche 40 photos
    const contenu = new TextEncoder().encode(JSON.stringify({ cree_le: s.cree_le, ...(s.contenu as Record<string, unknown>), photos }));
    const to = (Deno.env.get("SAUVEGARDE_DESTINATAIRE") || OWNER).split(",").map((x) => x.trim()).filter(Boolean);
    const erreur = await envoyerEmail({
      to, sujet: `LAVA Hub - sauvegarde du ${jour}`,
      html: `<p>Copie de la base du Hub Cuisine au ${jour} (fiches, menus, groupes, équipe, pertes, prix du Ratio) et ${photos.length} photos, en pièce jointe.</p>` +
        "<p>À garder : elle sert à tout remettre en place si la base est perdue. Le fichier contient des coordonnées de clients : ne pas le transférer.</p>",
      piece: { nom: `lava-hub-sauvegarde-${jour}.json`, contenu, type: "application/json" },
    });
    if (erreur) throw new Error(erreur);
    await noter(par, `Sauvegarde du ${jour} envoyée à ${to.join(", ")} (${Math.round(contenu.length / 1024)} Ko)`);
    return reply({ ok: true, destinataire: to.join(", "), octets: contenu.length });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (par) await noter(par, "Échec : " + message);
    return reply({ ok: false, message });
  }
});
