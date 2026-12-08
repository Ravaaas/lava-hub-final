// Erreurs inattendues de l'app : ce qu'on en retient pour le Journal. Règles pures (testées dans erreurs.test.ts).

/** Objet quelconque en texte (un objet qui se contient lui-même ne se laisse pas écrire). */
function enJson(e: object): string {
  try { return JSON.stringify(e); } catch { return 'erreur illisible'; }
}

/** Texte court d'une erreur, quelle que soit sa forme (« TypeError: x is undefined »). */
export function messageErreur(e: unknown): string {
  let t = '';
  if (e instanceof Error) t = `${e.name}: ${e.message}`;
  else if (typeof e === 'string') t = e;
  else if (typeof e === 'number' || typeof e === 'boolean' || typeof e === 'bigint') t = String(e);
  else if (typeof e === 'object' && e !== null) t = enJson(e);
  return t.replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** Ce qui n'est pas une panne de l'app : réseau coupé, bruit du navigateur ou d'une extension. */
export function aIgnorer(message: string): boolean {
  return !message || /failed to fetch|load failed|networkerror|network request failed|resizeobserver loop|^script error\.?$|extension:\/\//i.test(message);
}

/** « iPhone · Safari », « Mac · Chrome » : assez pour savoir où la panne s'est produite, rien qui identifie l'appareil. */
export function appareil(ua: string): string {
  const machine = /iphone/i.test(ua) ? 'iPhone' : /ipad/i.test(ua) ? 'iPad' : /android/i.test(ua) ? 'Android' : /macintosh|mac os/i.test(ua) ? 'Mac' : /windows/i.test(ua) ? 'Windows' : /linux/i.test(ua) ? 'Linux' : '';
  const navigateur = /edg\//i.test(ua) ? 'Edge' : /firefox|fxios/i.test(ua) ? 'Firefox' : /chrome|crios/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : '';
  return [machine, navigateur].filter(Boolean).join(' · ');
}

/** Endroit du code, pour retrouver la panne : version publiée et position dans le fichier (« version DPCaZMj9, 1:23456 »). */
export function endroit(pile: string, script: string): string {
  const version = /index-([\w-]+)\.js/.exec(script)?.[1] ?? '';
  const position = /index-[\w-]+\.js:(\d+:\d+)/.exec(pile)?.[1] ?? '';
  return [version && `version ${version}`, position].filter(Boolean).join(', ');
}

/** Détail d'une ligne « Erreur » du Journal : le message, le moment (affichage ou action), l'appareil et l'endroit du code. */
export function detailErreur(e: unknown, moment: 'affichage' | 'action', ua: string, script: string): string[] {
  const pile = e instanceof Error ? e.stack ?? '' : '';
  return [messageErreur(e), moment === 'affichage' ? "à l'affichage" : 'pendant une action', appareil(ua), endroit(pile, script)].filter(Boolean);
}
