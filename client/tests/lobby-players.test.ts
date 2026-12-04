// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { GameTransport } from '../src/session/types';
import { mountLobbyView } from '../src/ui/lobby-view';

const html = readFileSync('src/index.html', 'utf8');
const cleanups: (() => void)[] = [];
beforeEach(() => { document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')); });
afterEach(() => { for (const dispose of cleanups.splice(0)) dispose(); });

function setup() {
  const transport = { sendJoin: vi.fn(() => true), sendReady: vi.fn(() => true) } as unknown as GameTransport;
  const view = mountLobbyView({ root: document, transport, playerId: () => 'p1' });
  cleanups.push(view.dispose);
  view.setVisible(true);
  const items = () => [...document.querySelectorAll<HTMLElement>('#lobby-players li')];
  const capacity = () => document.querySelector('#lobby-capacity')!.textContent ?? '';
  return { view, items, capacity };
}
const lobby = (players: { id: string; pseudo: string; slot: number; ready: boolean }[], canStart = false) =>
  ({ players, minPlayers: 2, maxPlayers: 4, canStart });

describe('liste des joueurs du lobby', () => {
  it('affiche pseudo, slot et état prêt de chaque joueur', () => {
    const { view, items } = setup();
    view.updateLobby(lobby([
      { id: 'p1', pseudo: 'Alice', slot: 1, ready: true },
      { id: 'p2', pseudo: 'Bob', slot: 2, ready: false },
    ]));
    const rows = items();
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Alice');
    expect(rows[0].textContent).toContain('Prêt');
    expect(rows[1].textContent).toContain('Bob');
    expect(rows[1].textContent).toContain('En attente');
    expect(rows[0].dataset.slot).toBe('1');
    expect(rows[1].dataset.slot).toBe('2');
  });

  it('indique la capacité et le nombre de joueurs manquants', () => {
    const { view, capacity } = setup();
    view.updateLobby(lobby([{ id: 'p1', pseudo: 'Alice', slot: 1, ready: false }]));
    expect(capacity()).toContain('1 / 4');
    expect(capacity()).toContain('2 joueurs minimum');
  });

  it('annonce que la partie va démarrer quand le serveur l’autorise', () => {
    const { view, capacity } = setup();
    view.updateLobby(lobby([
      { id: 'p1', pseudo: 'Alice', slot: 1, ready: true },
      { id: 'p2', pseudo: 'Bob', slot: 2, ready: true },
    ], true));
    expect(capacity()).toContain('démarre');
  });

  it('marque le joueur local', () => {
    const { view, items } = setup();
    view.updateLobby(lobby([{ id: 'p1', pseudo: 'Alice', slot: 1, ready: false }]));
    expect(items()[0].textContent).toContain('toi');
  });

  it('traite un pseudo comme du texte, jamais comme du HTML', () => {
    const { view, items } = setup();
    view.updateLobby(lobby([{ id: 'p2', pseudo: '<b onclick=alert(1)>X</b>', slot: 2, ready: false }]));
    expect(items()[0].querySelector('b')).toBeNull();
    expect(items()[0].textContent).toContain('<b onclick');
  });

  it('remplace la liste à chaque mise à jour et la vide quand le lobby est masqué', () => {
    const { view, items } = setup();
    view.updateLobby(lobby([{ id: 'p1', pseudo: 'Alice', slot: 1, ready: false }]));
    view.updateLobby(lobby([{ id: 'p2', pseudo: 'Bob', slot: 2, ready: false }]));
    expect(items()).toHaveLength(1);
    view.setVisible(false);
    expect(items()).toHaveLength(0);
  });

  it('ignore un lobby invalide sans effacer la liste précédente', () => {
    const { view, items } = setup();
    view.updateLobby(lobby([{ id: 'p1', pseudo: 'Alice', slot: 1, ready: false }]));
    view.updateLobby({ players: 'x' });
    expect(items()).toHaveLength(1);
  });
});
