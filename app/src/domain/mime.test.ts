import { describe, expect, it } from 'vitest';
import { messageMime } from '../../../supabase/functions/_shared/mime';

// Email de la sauvegarde du lundi (fonction « sauvegarde ») : le message est fabriqué à la main, sans bibliothèque.
describe('message d\'un email avec pièce jointe', () => {
  const contenu = new TextEncoder().encode(JSON.stringify({ fiches: [{ nom: 'VELOUTÉ CURRY' }], photos: ['x'.repeat(5000)] }));
  const message = messageMime('hub@exemple.fr', { to: ['a@exemple.fr', 'b@exemple.fr'], sujet: 'LAVA Hub - sauvegarde du 2026-12-09', html: '<p>Copie à garder : équipe, menus.</p>', piece: { nom: 'sauvegarde.json', contenu, type: 'application/json' } }, new Date('2026-12-09T05:00:00Z'));
  const lignes = message.split('\r\n');
  const limite = /boundary="([^"]+)"/.exec(message)?.[1] ?? '';
  const parties = message.split(`--${limite}`);
  const corps = (partie: string | undefined) => atob((partie ?? '').split('\r\n\r\n').slice(1).join('').replace(/\r\n/g, ''));
  const utf8 = (binaire: string) => new TextDecoder().decode(Uint8Array.from(binaire, c => c.charCodeAt(0)));

  it('en-têtes : expéditeur, destinataires, sujet, date', () => {
    expect(lignes.slice(0, 4)).toEqual(['From: LAVA Hub <hub@exemple.fr>', 'To: a@exemple.fr, b@exemple.fr', 'Subject: LAVA Hub - sauvegarde du 2026-12-09', 'Date: Wed, 09 Dec 2026 05:00:00 +0000']);
  });
  it('la pièce jointe et le texte se relisent à l\'identique', () => {
    expect(parties).toHaveLength(4);
    expect(utf8(corps(parties[1]))).toBe('<p>Copie à garder : équipe, menus.</p>');
    expect(parties[2]).toContain('Content-Disposition: attachment; filename="sauvegarde.json"');
    expect(utf8(corps(parties[2]))).toBe(new TextDecoder().decode(contenu));
  });
  it('lignes courtes (76 caractères pour le contenu, 998 au plus pour un en-tête), aucune ne commence par un point', () => {
    expect(Math.max(...lignes.filter(l => !l.includes(' ') && !l.startsWith('--')).map(l => l.length))).toBe(76);
    expect(Math.max(...lignes.map(l => l.length))).toBeLessThan(998);
    expect(lignes.some(l => l.startsWith('.'))).toBe(false);
  });
  it('un sujet avec accents est encodé', () => {
    expect(messageMime('h@e.fr', { to: ['a@e.fr'], sujet: 'Sauvegarde prête', html: '', piece: { nom: 'x.json', contenu, type: 'application/json' } })).toContain('Subject: =?UTF-8?B?U2F1dmVnYXJkZSBwcsOqdGU=?=');
  });
});
