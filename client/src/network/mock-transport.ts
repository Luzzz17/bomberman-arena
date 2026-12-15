import { createScenario, SCENARIOS } from '../scenarios';
import type { ScenarioId, ScenarioStep } from '../scenarios';
import type { ConnectionState, GameTransport, GameTransportObserver } from '../session/types';

export const OFFLINE_PREFIX = 'offline:';

export interface MockTransportOptions {
  /** Délai entre deux étapes ; 0 (défaut) laisse le test ou l'appelant piloter avec `step()`. */
  autoPlayMs?: number;
}

export type MockTransport = GameTransport & {
  /** Joue l'étape suivante du scénario. Retourne `false` quand il n'y en a plus. */
  step(): boolean;
};

function isScenarioId(id: string): id is ScenarioId {
  return SCENARIOS.some((scenario) => scenario.id === id);
}

/**
 * Transport hors ligne : rejoue les observations d'un scénario avec la même interface que le réseau.
 * shortcut: ni minuterie de bombe ni collision ici, les intentions n'avancent pas le scénario ;
 * à revoir si l'équipe veut un mock interactif (une étape par intention).
 */
export function createMockTransport({ autoPlayMs = 0 }: MockTransportOptions = {}): MockTransport {
  let observer: GameTransportObserver | null = null;
  let report: ((state: ConnectionState) => void) | undefined;
  let steps: ScenarioStep[] = [];
  let cursor = 0;
  let connected = false;
  let inGame = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stopTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function close() {
    stopTimer();
    connected = false;
    inGame = false;
    steps = [];
    cursor = 0;
    report = undefined;
  }

  function deliver(step: ScenarioStep) {
    switch (step.kind) {
      case 'lobby': observer?.onLobby?.(step.payload); break;
      case 'start': observer?.onStart?.(step.payload); break;
      case 'state': observer?.onState?.(step.payload); break;
      case 'over': observer?.onOver?.(step.payload); break;
      case 'error': observer?.onError?.(step.payload); break;
      case 'disconnect': {
        const notify = report;
        close();
        notify?.({ status: 'error', message: 'Connexion interrompue (simulation hors ligne).' });
        break;
      }
      case 'welcome': break; // déjà consommée par connect()
    }
  }

  function scheduleNext() {
    if (autoPlayMs <= 0 || cursor >= steps.length) return;
    timer = setTimeout(() => {
      timer = undefined;
      transport.step();
    }, autoPlayMs);
  }

  const transport: MockTransport = {
    setObserver(next) { observer = next; },
    isConnected: () => connected,
    isGameActive: () => inGame && connected,
    setGameActive(active) { inGame = active; },
    sendJoin: () => connected,
    sendReady: () => connected,
    sendMove: () => inGame && connected,
    sendBomb: () => inGame && connected,

    step() {
      if (!connected || cursor >= steps.length) return false;
      deliver(steps[cursor++]);
      scheduleNext();
      return true;
    },

    connect(address, observe) {
      close();
      const id = address.startsWith(OFFLINE_PREFIX) ? address.slice(OFFLINE_PREFIX.length) : '';
      if (!isScenarioId(id)) {
        observe({ status: 'error', message: 'Scénario hors ligne inconnu.' });
        return close;
      }
      const scenario = createScenario(id);
      const [welcome, ...rest] = scenario.steps;
      report = observe;
      steps = rest;
      observe({ status: 'connecting', address });
      connected = true;
      observe({ status: 'connected', address, playerId: welcome.kind === 'welcome' ? welcome.payload.id : scenario.localPlayerId });
      scheduleNext();
      return close;
    },
  };
  return transport;
}
