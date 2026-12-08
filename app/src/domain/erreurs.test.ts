import { describe, expect, it } from 'vitest';
import { aIgnorer, appareil, detailErreur, endroit, messageErreur } from './erreurs';
import { natureAction } from './journal';

describe('erreurs inattendues', () => {
  it('message court, quelle que soit la forme de l\'erreur', () => {
    expect(messageErreur(new TypeError('x is undefined'))).toBe('TypeError: x is undefined');
    expect(messageErreur('  panne\n simple ')).toBe('panne simple');
    expect(messageErreur({ code: 42 })).toBe('{"code":42}');
    expect(messageErreur(null)).toBe('');
    expect(messageErreur(new Error('a'.repeat(500)))).toHaveLength(200);
  });
  it('réseau coupé et bruit du navigateur : pas une panne de l\'app', () => {
    for (const m of ['', 'TypeError: Failed to fetch', 'TypeError: Load failed', 'ResizeObserver loop completed with undelivered notifications.', 'Script error.', 'Error: chrome-extension://abc'])
      expect(aIgnorer(m)).toBe(true);
    expect(aIgnorer('TypeError: x is undefined')).toBe(false);
  });
  it('appareil : machine et navigateur, rien de plus', () => {
    expect(appareil('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe('iPhone · Safari');
    expect(appareil('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')).toBe('Mac · Chrome');
    expect(appareil('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')).toBe('Android · Chrome');
    expect(appareil('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0')).toBe('Windows · Edge');
    expect(appareil('')).toBe('');
  });
  it('endroit du code : version publiée et position', () => {
    const pile = 'TypeError: x\n    at Xe (https://ravaaas.github.io/lava-hub-final/assets/index-DPCaZMj9.js:12:3456)\n    at b (https://x/assets/react-Cy.js:1:2)';
    expect(endroit(pile, './assets/index-DPCaZMj9.js')).toBe('version DPCaZMj9, 12:3456');
    expect(endroit('', '/src/main.tsx')).toBe('');
  });
  it('détail de la ligne du Journal, sans case vide', () => {
    expect(detailErreur(new Error('panne'), 'affichage', '', '')).toEqual(['Error: panne', "à l'affichage"]);
    expect(detailErreur('refus', 'action', 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Safari/604.1', '')).toEqual(['refus', 'pendant une action', 'iPad · Safari']);
  });
  it('Journal : une erreur de l\'app s\'écrit « Erreur », en rouge', () => {
    expect(natureAction("erreur de l'app")).toEqual({ libelle: 'Erreur', couleur: 'var(--danger-tx)' });
    expect(natureAction('modification').libelle).toBe('Modification');
  });
});
