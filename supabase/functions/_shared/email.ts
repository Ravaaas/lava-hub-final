// Envoi d'un email avec une pièce jointe : par Gmail (Google Workspace) si les secrets GMAIL_USER et GMAIL_APP_PASSWORD
// existent, sinon par Resend (RESEND_API_KEY, expéditeur RECAP_EXPEDITEUR). Mêmes secrets que les récaps.
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const encodeBase64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

/** Renvoie null si l'email est parti, sinon le message d'erreur à montrer. */
export async function envoyerEmail(m: { to: string[]; sujet: string; html: string; piece: { nom: string; contenu: Uint8Array; type: string } }): Promise<string | null> {
  const gmailUser = Deno.env.get("GMAIL_USER")?.trim(), gmailPass = Deno.env.get("GMAIL_APP_PASSWORD")?.replace(/\s/g, "");
  const key = Deno.env.get("RESEND_API_KEY");
  if (gmailUser && gmailPass) {
    // Gmail (Google Workspace) : port 465 en TLS, mot de passe d'application
    const smtp = new SMTPClient({ connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: gmailUser, password: gmailPass } } });
    try {
      await smtp.send({ from: `LAVA Hub <${gmailUser}>`, to: m.to, subject: m.sujet, content: "auto", html: m.html,
        attachments: [{ filename: m.piece.nom, content: m.piece.contenu, encoding: "binary", contentType: m.piece.type }] });
      return null;
    } catch (e) {
      const t = String((e as Error).message || e);
      return /auth|535|534|password|credentials/i.test(t) ? "Gmail refuse la connexion : vérifie GMAIL_USER et le mot de passe d'application" : "Gmail : " + t.slice(0, 200);
    } finally {
      try { await smtp.close(); } catch { /* déjà fermé */ }
    }
  }
  if (!key) return "Envoi d'emails non configuré (secrets GMAIL_USER et GMAIL_APP_PASSWORD)";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("RECAP_EXPEDITEUR") || "LAVA <onboarding@resend.dev>", to: m.to, subject: m.sujet, html: m.html,
      attachments: [{ filename: m.piece.nom, content: encodeBase64(m.piece.contenu) }] }),
  });
  return r.ok ? null : `Service d'emails : ${(await r.text()).slice(0, 200)}`;
}
