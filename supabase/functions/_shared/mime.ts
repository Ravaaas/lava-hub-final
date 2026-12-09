// Fabrication du texte d'un email avec une pièce jointe (format MIME). Sans accès réseau : testé dans app/src/domain/mime.test.ts.

export interface Email { to: string[]; sujet: string; html: string; piece: { nom: string; contenu: Uint8Array; type: string } }

const octets = new TextEncoder();
export const base64 = (b: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
/** Base64 coupé en lignes de 76 caractères, comme le veut le format des emails. */
const lignes76 = (s: string): string => s.replace(/.{76}/g, "$&\r\n");

/**
 * Le message complet (en-têtes, texte HTML, pièce jointe), prêt à être remis au serveur d'envoi.
 * Aucune ligne ne commence par un point (en-têtes, « -- » ou base64) : rien à doubler pour le protocole SMTP.
 */
export function messageMime(de: string, m: Email, date: Date = new Date()): string {
  const limite = "lava-" + crypto.randomUUID();
  const sujet = /^[\x20-\x7e]*$/.test(m.sujet) ? m.sujet : `=?UTF-8?B?${base64(octets.encode(m.sujet))}?=`;
  return [
    `From: LAVA Hub <${de}>`,
    `To: ${m.to.join(", ")}`,
    `Subject: ${sujet}`,
    `Date: ${date.toUTCString().replace("GMT", "+0000")}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${limite}"`,
    "",
    `--${limite}`,
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    lignes76(base64(octets.encode(m.html))),
    `--${limite}`,
    `Content-Type: ${m.piece.type}; name="${m.piece.nom}"`,
    `Content-Disposition: attachment; filename="${m.piece.nom}"`,
    "Content-Transfer-Encoding: base64",
    "",
    lignes76(base64(m.piece.contenu)),
    `--${limite}--`,
    "",
  ].join("\r\n");
}
