// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { CELL, MAP_HEIGHT, MAP_WIDTH } from '../../shared/index.js';
import type { StartPayload, StatePayload } from '../../shared/index.js';
import type { ArenaView } from '../src/arena/view';
import { createGameCoordinator } from '../src/game/coordinator';
import type { GameControls } from '../src/inputs/types';
import type { GameTransport, GameTransportObserver } from '../src/session/types';

const grid = () => Array.from({ length: MAP_HEIGHT }, () => Array(MAP_WIDTH).fill(CELL.EMPTY));
const players = (aliveP1 = true) => [
  { id: 'p1', pseudo: 'Alice', slot: 1, x: 1, y: 1, alive: aliveP1, maxBombs: 1, range: 2, speed: 1 },
  { id: 'p2', pseudo: 'Bob', slot: 2, x: 5, y: 5, alive: true, maxBombs: 1, range: 2, speed: 1 },
];
const start = (): StartPayload => ({ grid: grid(), players: players() });
const state = (tick: number, aliveP1 = true): StatePayload => ({
  tick, grid: grid(), players: players(aliveP1), bombs: [], explosions: [], bonuses: [],
});

function setup(viewFactory: () => Promise<ArenaView>) {
  const holder = { observer: null as GameTransportObserver | null };
  let active = false;
  const transport: GameTransport = {
    connect: vi.fn(), isConnected: () => true, isGameActive: () => active,
    setGameActive: vi.fn((v: boolean) => { active = v; }),
    sendJoin: vi.fn(() => true), sendReady: vi.fn(() => true),
    sendMove: vi.fn(() => true), sendBomb: vi.fn(() => true),
    setObserver: (o) => { holder.observer = o; },
  };
  const controls: GameControls = { setEnabled: vi.fn(), destroy: vi.fn() } as unknown as GameControls;
  const callbacks = {
    onGameStart: vi.fn(), onGameOver: vi.fn(), onLobbyUpdate: vi.fn(),
    onError: vi.fn(), onMountError: vi.fn(), onLocalEliminated: vi.fn(),
  };
  const coordinator = createGameCoordinator({
    host: document.createElement('div'), transport, playerId: () => 'p1',
    viewFactory, controlsFactory: () => controls, ...callbacks,
  });
  return { holder, transport, controls, callbacks, coordinator };
}

function fakeView(): ArenaView {
  return { element: document.createElement('canvas'), setSnapshot: vi.fn(), clear: vi.fn(), focus: vi.fn(), destroy: vi.fn() };
}
const deferred = <T,>() => {
  let resolve!: (v: T) => void; let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('montages concurrents', () => {
  it('le rejet d’un ancien montage ne détruit pas le nouveau', async () => {
    const first = deferred<ArenaView>();
    const second = deferred<ArenaView>();
    const queue = [first, second];
    const { holder, transport, controls } = setup(() => queue.shift()!.promise);

    holder.observer!.onStart!(start());
    holder.observer!.onStart!(start());
    second.resolve(fakeView());
    await flush();
    first.reject(new Error('GPU perdu'));
    await flush();

    expect(transport.isGameActive()).toBe(true);
    expect(controls.destroy).not.toHaveBeenCalled();
  });

  it('un ancien montage résolu tardivement est détruit sans écraser le nouveau', async () => {
    const first = deferred<ArenaView>();
    const second = deferred<ArenaView>();
    const queue = [first, second];
    const { holder, transport } = setup(() => queue.shift()!.promise);
    const oldView = fakeView();
    const newView = fakeView();

    holder.observer!.onStart!(start());
    holder.observer!.onStart!(start());
    second.resolve(newView);
    await flush();
    first.resolve(oldView);
    await flush();

    expect(oldView.destroy).toHaveBeenCalled();
    expect(newView.destroy).not.toHaveBeenCalled();
    expect(transport.isGameActive()).toBe(true);
  });
});

describe('fin de partie', () => {
  it('OVER pendant le montage n’active ni les commandes ni la partie', async () => {
    const mount = deferred<ArenaView>();
    const { holder, transport, controls, callbacks } = setup(() => mount.promise);

    holder.observer!.onStart!(start());
    holder.observer!.onOver!({ winnerId: 'p2' });
    mount.resolve(fakeView());
    await flush();

    expect(callbacks.onGameOver).toHaveBeenCalledWith({ winnerId: 'p2' }, expect.any(Array));
    expect(controls.setEnabled).not.toHaveBeenCalledWith(true);
    expect(transport.isGameActive()).toBe(false);
  });

  it('transmet le résultat avec les joueurs de la partie', async () => {
    const view = fakeView();
    const { holder, callbacks } = setup(() => Promise.resolve(view));
    holder.observer!.onStart!(start());
    await flush();
    holder.observer!.onOver!({ winnerId: 'p2' });

    const [result, roster] = callbacks.onGameOver.mock.calls[0];
    expect(result).toEqual({ winnerId: 'p2' });
    expect(roster.map((p: { pseudo: string }) => p.pseudo)).toEqual(['Alice', 'Bob']);
  });

  it('ignore un OVER malformé : aucune fausse égalité', async () => {
    const { holder, callbacks, transport } = setup(() => Promise.resolve(fakeView()));
    holder.observer!.onStart!(start());
    await flush();
    holder.observer!.onOver!({});
    holder.observer!.onOver!({ winnerId: 42 });

    expect(callbacks.onGameOver).not.toHaveBeenCalled();
    expect(transport.isGameActive()).toBe(true);
  });

  it('ignore un OVER hors partie et les états arrivés après la fin', async () => {
    const view = fakeView();
    const { holder, callbacks } = setup(() => Promise.resolve(view));
    holder.observer!.onOver!({ winnerId: 'p1' });
    expect(callbacks.onGameOver).not.toHaveBeenCalled();

    holder.observer!.onStart!(start());
    await flush();
    holder.observer!.onState!(state(1));
    holder.observer!.onOver!({ winnerId: 'p1' });
    holder.observer!.onState!(state(2));

    // START initial + état 1, jamais l'état 2 reçu après la fin.
    expect(view.setSnapshot).toHaveBeenCalledTimes(2);
  });

  it('un nouveau START après OVER rouvre une partie complète', async () => {
    const views = [fakeView(), fakeView()];
    const { holder, transport, controls } = setup(() => Promise.resolve(views.shift()!));
    holder.observer!.onStart!(start());
    await flush();
    holder.observer!.onOver!({ winnerId: 'p1' });
    expect(transport.isGameActive()).toBe(false);

    holder.observer!.onStart!(start());
    await flush();
    holder.observer!.onState!(state(1));

    expect(transport.isGameActive()).toBe(true);
    expect(controls.setEnabled).toHaveBeenLastCalledWith(true);
  });
});

describe('élimination locale', () => {
  it('arrête les commandes mais continue d’afficher les états', async () => {
    const view = fakeView();
    const { holder, transport, controls, callbacks } = setup(() => Promise.resolve(view));
    holder.observer!.onStart!(start());
    await flush();

    holder.observer!.onState!(state(1, false));
    holder.observer!.onState!(state(2, false));

    expect(callbacks.onLocalEliminated).toHaveBeenCalledTimes(1);
    expect(controls.setEnabled).toHaveBeenLastCalledWith(false);
    expect(transport.isGameActive()).toBe(false);
    // START initial + 2 états : l'affichage continue.
    expect(view.setSnapshot).toHaveBeenCalledTimes(3);
  });
});

describe('erreur de montage', () => {
  it('signale une erreur compréhensible et nettoie', async () => {
    const { holder, transport, callbacks } = setup(() => Promise.reject(new Error('WebGL indisponible')));
    holder.observer!.onStart!(start());
    await flush();

    expect(callbacks.onMountError).toHaveBeenCalledTimes(1);
    expect(callbacks.onMountError.mock.calls[0][0]).toContain('WebGL indisponible');
    expect(transport.isGameActive()).toBe(false);
  });
});

describe('messages réseau validés', () => {
  it('ne transmet que des LOBBY et ERROR valides', () => {
    const { holder, callbacks } = setup(() => Promise.resolve(fakeView()));
    holder.observer!.onLobby!({ players: 'x' });
    holder.observer!.onError!({ code: '' });
    expect(callbacks.onLobbyUpdate).not.toHaveBeenCalled();
    expect(callbacks.onError).not.toHaveBeenCalled();

    const lobby = { players: [{ id: 'p1', pseudo: 'A', slot: 1, ready: false }], minPlayers: 2, maxPlayers: 4, canStart: false };
    holder.observer!.onLobby!(lobby);
    holder.observer!.onError!({ code: 'PSEUDO_TAKEN', message: 'Déjà pris' });
    expect(callbacks.onLobbyUpdate).toHaveBeenCalledWith(lobby);
    expect(callbacks.onError).toHaveBeenCalledWith({ code: 'PSEUDO_TAKEN', message: 'Déjà pris' });
  });
});

describe('retour au lobby', () => {
  it('endGame détruit la vue et les commandes sans retirer l’observateur', async () => {
    const view = fakeView();
    const { holder, controls, coordinator } = setup(() => Promise.resolve(view));
    holder.observer!.onStart!(start());
    await flush();

    coordinator.endGame();

    expect(view.destroy).toHaveBeenCalled();
    expect(controls.destroy).toHaveBeenCalled();
    expect(holder.observer).not.toBeNull();
  });
});
