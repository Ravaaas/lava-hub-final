// Envoi d'un email avec une pièce jointe : par Gmail (Google Workspace) si les secrets GMAIL_USER et GMAIL_APP_PASSWORD
// existent, sinon par Resend (RESEND_API_KEY, expéditeur RECAP_EXPEDITEUR). Mêmes secrets que les récaps.
// Le dialogue avec Gmail (SMTP) est écrit ici, sans bibliothèque : denomailer, qui sert aux récaps (PDF de quelques dizaines
// de Ko), envoie une pièce jointe par lignes de 75 caractères, une écriture réseau par ligne. Pour les 3 Mo de la sauvegarde,
// cela dépasse les 2 s de calcul accordées à une Edge Function (« CPU Time exceeded »). Ici le message part en un bloc.
import { base64, type Email, messageMime } from "./mime.ts";

const octets = new TextEncoder();

/** Remet le message à Gmail (port 465, chiffré ; les ports 25 et 587 sont fermés aux Edge Functions). Erreur = message lisible. */
async function envoyerParGmail(utilisateur: string, motDePasse: string, to: string[], message: string): Promise<void> {
  for (const d of to) if (!/^[^\s<>]+@[^\s<>]+$/.test(d)) throw new Error("adresse du destinataire invalide");
  const conn = await Deno.connectTls({ hostname: "smtp.gmail.com", port: 465 });
  // serveur muet : on coupe au bout de 45 s plutôt que d'attendre la fin de la fonction sans rien noter au Journal
  const garde = setTimeout(() => { try { conn.close(); } catch { /* déjà fermé */ } }, 45_000);
  try {
    const lu = new Uint8Array(4096), lecteur = new TextDecoder();
    const ecrire = async (s: string) => { const b = octets.encode(s); for (let i = 0; i < b.length;) i += await conn.write(b.subarray(i)); };
    /** Envoie une commande (null = rien, on attend seulement) et vérifie le code de la réponse : sa dernière ligne est « 250 texte ». */
    const dire = async (commande: string | null, attendu: string, etape: string) => {
      if (commande !== null) await ecrire(commande + "\r\n");
      let r = "", fin: RegExpExecArray | null = null;
      while (!(fin = /(?:^|\n)(\d{3}) [^\n]*\r?\n$/.exec(r))) {
        const n = await conn.read(lu);
        if (n === null) break;
        r += lecteur.decode(lu.subarray(0, n));
      }
      if (fin?.[1] !== attendu) throw new Error(`${etape} : ${r.trim().slice(0, 200) || "pas de réponse"}`);
    };
    await dire(null, "220", "accueil");
    await dire("EHLO lava-hub", "250", "accueil");
    await dire("AUTH LOGIN", "334", "identification");
    await dire(btoa(utilisateur), "334", "identification");
    await dire(btoa(motDePasse), "235", "identification");
    await dire(`MAIL FROM:<${utilisateur}>`, "250", "expéditeur");
    for (const d of to) await dire(`RCPT TO:<${d}>`, "250", "destinataire");
    await dire("DATA", "354", "envoi");
    await dire(message + "\r\n.", "250", "envoi");
    await ecrire("QUIT\r\n");
  } finally {
    clearTimeout(garde);
    try { conn.close(); } catch { /* déjà fermé */ }
  }
}

/** Renvoie null si l'email est parti, sinon le message d'erreur à montrer. */
export async function envoyerEmail(m: Email): Promise<string | null> {
  const gmailUser = Deno.env.get("GMAIL_USER")?.trim(), gmailPass = Deno.env.get("GMAIL_APP_PASSWORD")?.replace(/\s/g, "");
  const key = Deno.env.get("RESEND_API_KEY");
  if (gmailUser && gmailPass) {
    try {
      await envoyerParGmail(gmailUser, gmailPass, m.to, messageMime(gmailUser, m));
      return null;
    } catch (e) {
      const t = String((e as Error).message || e);
      return t.startsWith("identification") ? "Gmail refuse la connexion : vérifie GMAIL_USER et le mot de passe d'application" : "Gmail : " + t.slice(0, 200);
    }
  }
  if (!key) return "Envoi d'emails non configuré (secrets GMAIL_USER et GMAIL_APP_PASSWORD)";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("RECAP_EXPEDITEUR") || "LAVA <onboarding@resend.dev>", to: m.to, subject: m.sujet, html: m.html,
      attachments: [{ filename: m.piece.nom, content: base64(m.piece.contenu) }] }),
  });
  return r.ok ? null : `Service d'emails : ${(await r.text()).slice(0, 200)}`;
}
