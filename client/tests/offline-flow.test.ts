// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const html = readFileSync('src/index.html', 'utf8');
const views: { setSnapshot: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }[] = [];

// La scène GPU est remplacée : ce test vérifie le parcours applicatif, pas PixiJS.
vi.mock('../src/arena/view', () => ({
  createArenaView: vi.fn(async () => {
    const view = { element: document.createElement('canvas'), setSnapshot: vi.fn(), clear: vi.fn(), focus: vi.fn(), destroy: vi.fn() };
    views.push(view);
    return view;
  }),
}));

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const play = (scenario: string) => {
  $<HTMLSelectElement>('#offline-scenario').value = scenario;
  $<HTMLButtonElement>('#offline-start-button').click();
};
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  views.length = 0;
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  await import('../src/renderer');
});
afterEach(() => {
  window.dispatchEvent(new Event('beforeunload'));
  vi.useRealTimers();
});

describe('parcours hors ligne complet', () => {
  it('victoire : lobby, partie, résultat conservé malgré le LOBBY immédiat, retour au lobby', async () => {
    play('victory');
    await advance(1500);
    expect($('#lobby-section').hidden).toBe(false);
    expect($('#lobby-players').children.length).toBeGreaterThan(0);

    await advance(1500 * 6);
    expect($('#game-arena-section').hidden).toBe(false);
    expect(views).toHaveLength(1);

    await advance(1500 * 10);
    // OVER puis LOBBY sont arrivés : le résultat reste affiché.
    expect($('#result-section').hidden).toBe(false);
    expect($('#result-title').textContent).toBe('Victoire !');

    $<HTMLButtonElement>('#result-lobby-button').click();
    expect($('#result-section').hidden).toBe(true);
    expect($('#game-arena-section').hidden).toBe(true);
    expect(views[0].destroy).toHaveBeenCalled();
    expect($('#lobby-section').hidden).toBe(false);
  });

  it('défaite : le gagnant est nommé depuis les joueurs de la partie', async () => {
    play('defeat');
    await advance(1500 * 20);
    expect($('#result-title').textContent).toBe('Défaite');
    expect($('#result-detail').textContent).toContain('Jay');
  });

  it('égalité', async () => {
    play('draw');
    await advance(1500 * 20);
    expect($('#result-title').textContent).toBe('Égalité');
  });

  it('retour à l’accueil : ferme la session simulée et réaffiche le choix de scénario', async () => {
    play('victory');
    await advance(1500 * 20);
    $<HTMLButtonElement>('#result-home-button').click();
    expect($('#result-section').hidden).toBe(true);
    expect($('#lobby-section').hidden).toBe(true);
    expect($('#offline-section').hidden).toBe(false);
    expect($('#connection-status').textContent).toBe('Prêt à se connecter.');
  });

  it('élimination locale : message affiché, la partie continue', async () => {
    play('local-elimination');
    await advance(1500 * 20);
    expect($('#game-info').textContent).toContain('éliminé');
    expect($('#result-section').hidden).toBe(true);
  });

  it('interruption : erreur de connexion visible et retour possible', async () => {
    play('interruption');
    await advance(1500 * 10);
    expect($('#connection-status').textContent).toContain('interrompue');
    expect($('#offline-section').hidden).toBe(false);
  });

  it('un nouveau START masque un résultat resté affiché', async () => {
    play('victory');
    await advance(1500 * 20);
    expect($('#result-section').hidden).toBe(false);
    $<HTMLButtonElement>('#result-home-button').click();
    play('lobby');
    await advance(1500 * 10);
    expect($('#result-section').hidden).toBe(true);
    expect($('#game-arena-section').hidden).toBe(false);
  });
});
