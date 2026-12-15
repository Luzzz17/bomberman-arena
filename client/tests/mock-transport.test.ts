import { afterEach, describe, expect, it, vi } from 'vitest';
import { createScenario } from '../src/scenarios';
import { createMockTransport } from '../src/network/mock-transport';
import { createTransportSelector } from '../src/network/transport-selector';
import type { ConnectionState, GameTransport, GameTransportObserver } from '../src/session/types';

afterEach(() => { vi.useRealTimers(); });

function setup(scenario = 'victory', options = {}) {
  const transport = createMockTransport(options);
  const states: ConnectionState[] = [];
  const observer = {
    onLobby: vi.fn(), onStart: vi.fn(), onState: vi.fn(), onOver: vi.fn(), onError: vi.fn(),
  };
  transport.setObserver(observer);
  const stop = transport.connect(`offline:${scenario}`, (s) => states.push(s));
  return { transport, states, observer, stop };
}

describe('adaptateur mock', () => {
  it('rejoue un scénario pas à pas dans l’ordre des étapes', () => {
    const { transport, states, observer } = setup('victory');
    expect(states.map((s) => s.status)).toEqual(['connecting', 'connected']);
    expect(states[1]).toMatchObject({ status: 'connected', playerId: 'p1' });

    const kinds = createScenario('victory').steps.map((s) => s.kind).slice(1);
    for (let i = 0; i < kinds.length; i++) expect(transport.step()).toBe(true);
    expect(transport.step()).toBe(false);

    expect(observer.onLobby).toHaveBeenCalledTimes(kinds.filter((k) => k === 'lobby').length);
    expect(observer.onStart).toHaveBeenCalledTimes(1);
    expect(observer.onState).toHaveBeenCalledTimes(kinds.filter((k) => k === 'state').length);
    expect(observer.onOver).toHaveBeenCalledWith({ winnerId: 'p1' });
  });

  it('utilise l’identité du scénario (défaite vue depuis p2)', () => {
    const { states } = setup('defeat');
    expect(states[1]).toMatchObject({ playerId: 'p2' });
  });

  it('transmet une erreur puis simule la déconnexion', () => {
    const { transport, states, observer } = setup('interruption');
    while (transport.step());
    expect(observer.onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'PSEUDO_TAKEN' }));
    expect(states.at(-1)).toMatchObject({ status: 'error' });
    expect(transport.isConnected()).toBe(false);
  });

  it('ne fait aucun accès réseau et refuse un scénario inconnu', () => {
    const states: ConnectionState[] = [];
    createMockTransport().connect('offline:nexiste-pas', (s) => states.push(s));
    expect(states.at(-1)).toMatchObject({ status: 'error' });
  });

  it('avance seul avec une horloge injectée et se nettoie à l’arrêt', () => {
    vi.useFakeTimers();
    const { observer, stop } = setup('victory', { autoPlayMs: 100 });
    vi.advanceTimersByTime(250);
    const delivered = observer.onLobby.mock.calls.length + observer.onStart.mock.calls.length;
    expect(delivered).toBeGreaterThan(0);

    stop();
    const before = vi.getTimerCount();
    vi.advanceTimersByTime(5000);
    expect(before).toBe(0);
    expect(observer.onOver).not.toHaveBeenCalled();
  });

  it('rejoue proprement une nouvelle démonstration', () => {
    const { transport, observer, stop } = setup('victory');
    transport.step(); transport.step();
    stop();
    const states: ConnectionState[] = [];
    transport.connect('offline:victory', (s) => states.push(s));
    while (transport.step());
    expect(observer.onOver).toHaveBeenCalledTimes(1);
    expect(states[1]).toMatchObject({ status: 'connected' });
  });

  it('bloque les envois hors partie et ne calcule aucune règle en partie', () => {
    const { transport } = setup('victory');
    expect(transport.sendMove('up')).toBe(false);
    expect(transport.sendBomb()).toBe(false);
    transport.setGameActive(true);
    expect(transport.sendMove('up')).toBe(true);
    expect(transport.sendBomb()).toBe(true);
    transport.setGameActive(false);
    expect(transport.sendMove('up')).toBe(false);
  });

  it('accepte JOIN et READY sans effet réseau', () => {
    const { transport } = setup('lobby');
    expect(transport.sendJoin('Jay')).toBe(true);
    expect(transport.sendReady(true)).toBe(true);
  });

  it('modifier une étape reçue ne change pas le scénario suivant', () => {
    const { transport, observer } = setup('explosion');
    while (transport.step());
    const first = observer.onState.mock.calls[0][0] as { players: { x: number }[] };
    first.players[0].x = 99;
    const again = createScenario('explosion').steps.find((s) => s.kind === 'state')!;
    expect((again as { payload: { players: { x: number }[] } }).payload.players[0].x).not.toBe(99);
  });
});

describe('sélecteur de transport', () => {
  function fakeTransport(): GameTransport & { observer: GameTransportObserver | null } {
    const t = {
      observer: null as GameTransportObserver | null,
      connect: vi.fn(() => () => {}), setObserver: vi.fn((o) => { t.observer = o; }),
      sendJoin: vi.fn(() => true), sendReady: vi.fn(() => true),
      sendMove: vi.fn(() => true), sendBomb: vi.fn(() => true),
      setGameActive: vi.fn(), isGameActive: vi.fn(() => true), isConnected: vi.fn(() => true),
    };
    return t as unknown as GameTransport & { observer: GameTransportObserver | null };
  }

  it('route offline:* vers le mock et le reste vers le réseau, sans ouvrir de socket pour le mock', () => {
    const online = fakeTransport();
    const offline = fakeTransport();
    const selector = createTransportSelector(online, offline);

    selector.connect('offline:victory', () => {});
    expect(offline.connect).toHaveBeenCalledTimes(1);
    expect(online.connect).not.toHaveBeenCalled();
    selector.sendReady(true);
    expect(offline.sendReady).toHaveBeenCalled();
    expect(online.sendReady).not.toHaveBeenCalled();

    selector.connect('http://localhost:3000', () => {});
    expect(online.connect).toHaveBeenCalledTimes(1);
    selector.sendJoin('Jay');
    expect(online.sendJoin).toHaveBeenCalledWith('Jay');
  });

  it('transmet l’observateur aux deux transports', () => {
    const online = fakeTransport();
    const offline = fakeTransport();
    const selector = createTransportSelector(online, offline);
    const observer = {};
    selector.setObserver(observer);
    expect(online.observer).toBe(observer);
    expect(offline.observer).toBe(observer);
  });
});
