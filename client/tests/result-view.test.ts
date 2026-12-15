// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountResultView } from '../src/ui/result-view';

const html = `
  <section id="result-section" hidden>
    <h2 id="result-title"></h2>
    <p id="result-detail"></p>
    <button id="result-lobby-button" type="button">Retour au lobby</button>
    <button id="result-home-button" type="button">Retour à l’accueil</button>
  </section>`;
const players = [{ id: 'p1', pseudo: 'Alice' }, { id: 'p2', pseudo: 'Bob' }];

function setup() {
  document.body.innerHTML = html;
  const onBackToLobby = vi.fn();
  const onBackToHome = vi.fn();
  const view = mountResultView({ root: document, onBackToLobby, onBackToHome });
  const text = (id: string) => document.querySelector(id)!.textContent;
  return { view, onBackToLobby, onBackToHome, text };
}

describe('écran de résultat', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('affiche la victoire locale', () => {
    const { view, text } = setup();
    view.show({ winnerId: 'p1', localId: 'p1', players });
    expect(document.querySelector<HTMLElement>('#result-section')!.hidden).toBe(false);
    expect(text('#result-title')).toBe('Victoire !');
  });

  it('affiche la défaite avec le pseudo du gagnant', () => {
    const { view, text } = setup();
    view.show({ winnerId: 'p2', localId: 'p1', players });
    expect(text('#result-title')).toBe('Défaite');
    expect(text('#result-detail')).toContain('Bob');
  });

  it('affiche une égalité quand winnerId vaut null', () => {
    const { view, text } = setup();
    view.show({ winnerId: null, localId: 'p1', players });
    expect(text('#result-title')).toBe('Égalité');
  });

  it('utilise un texte de secours explicite pour un gagnant inconnu, sans inventer de pseudo ni de victoire', () => {
    const { view, text } = setup();
    view.show({ winnerId: 'inconnu', localId: 'p1', players });
    expect(text('#result-title')).toBe('Défaite');
    expect(text('#result-detail')).toContain('joueur inconnu');
  });

  it('traite un pseudo comme du texte, jamais comme du HTML', () => {
    const { view } = setup();
    view.show({ winnerId: 'p2', localId: 'p1', players: [{ id: 'p2', pseudo: '<img src=x onerror=alert(1)>' }] });
    expect(document.querySelector('#result-detail img')).toBeNull();
  });

  it('déclenche les retours demandés et se masque', () => {
    const { view, onBackToLobby, onBackToHome } = setup();
    view.show({ winnerId: null, localId: 'p1', players });
    document.querySelector<HTMLButtonElement>('#result-lobby-button')!.click();
    expect(onBackToLobby).toHaveBeenCalledTimes(1);
    document.querySelector<HTMLButtonElement>('#result-home-button')!.click();
    expect(onBackToHome).toHaveBeenCalledTimes(1);
    view.hide();
    expect(document.querySelector<HTMLElement>('#result-section')!.hidden).toBe(true);
    expect(view.isVisible()).toBe(false);
  });

  it('donne le focus au bouton principal pour le clavier', () => {
    const { view } = setup();
    view.show({ winnerId: null, localId: 'p1', players });
    expect(document.activeElement?.id).toBe('result-lobby-button');
  });

  it('retire ses écouteurs à la destruction', () => {
    const { view, onBackToLobby } = setup();
    view.dispose();
    document.querySelector<HTMLButtonElement>('#result-lobby-button')!.click();
    expect(onBackToLobby).not.toHaveBeenCalled();
  });

  it('signale une page incomplète', () => {
    document.body.innerHTML = '';
    expect(() => mountResultView({ root: document, onBackToLobby: vi.fn(), onBackToHome: vi.fn() })).toThrow();
  });
});
