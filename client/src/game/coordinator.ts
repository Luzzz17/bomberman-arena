import { createArenaView } from '../arena/view';
import type { ArenaView } from '../arena/view';
import type { ErrorPayload, GamePlayer, LobbyPayload, OverPayload, StartPayload, StatePayload } from '../../../shared/index.js';
import { createKeyboardControls } from '../inputs/keyboard';
import type { GameControls } from '../inputs/types';
import type { GameTransport, GameTransportObserver } from '../session/types';
import {
  validateErrorPayload,
  validateLobbyPayload,
  validateOverPayload,
  validateStartPayload,
  validateStatePayload,
} from './validator';

export interface GameCoordinatorOptions {
  host: HTMLElement;
  transport: GameTransport;
  playerId: () => string | undefined;
  controlsFactory?: (
    canvasOrHandlers: HTMLCanvasElement | {
      onMove: (direction: Parameters<GameTransport['sendMove']>[0]) => void;
      onBomb: () => void;
    },
    maybeHandlers?: {
      onMove: (direction: Parameters<GameTransport['sendMove']>[0]) => void;
      onBomb: () => void;
    },
  ) => GameControls;
  viewFactory?: (host: HTMLElement, playerId: string, signal: AbortSignal) => Promise<ArenaView>;
  onGameStart?: (payload: StartPayload) => void;
  /** Résultat validé et joueurs connus de la partie, pour retrouver le pseudo du gagnant. */
  onGameOver?: (payload: OverPayload, players: GamePlayer[]) => void;
  onLobbyUpdate?: (payload: LobbyPayload) => void;
  onError?: (payload: ErrorPayload) => void;
  /** Le joueur local est mort : les commandes s'arrêtent, les observations continuent. */
  onLocalEliminated?: () => void;
  /** Le montage de l'arène a échoué (GPU, image) : message à afficher avec une action de retour. */
  onMountError?: (message: string) => void;
}

function enableControls(controls: GameControls | undefined): void {
  if (!controls) return;
  if (typeof controls.setEnabled === 'function') {
    controls.setEnabled(true);
  } else if (typeof controls.enable === 'function') {
    controls.enable();
  }
}

function disableControls(controls: GameControls | undefined): void {
  if (!controls) return;
  if (typeof controls.setEnabled === 'function') {
    controls.setEnabled(false);
  } else if (typeof controls.disable === 'function') {
    controls.disable();
  }
}

export function createGameCoordinator(options: GameCoordinatorOptions) {
  const {
    host,
    transport,
    playerId,
    controlsFactory,
    viewFactory = createArenaView,
    onGameStart,
    onGameOver,
    onLobbyUpdate,
    onError,
    onLocalEliminated,
    onMountError,
  } = options;

  let currentView: ArenaView | undefined;
  let controls: GameControls | undefined;
  let abortController: AbortController | undefined;
  let pendingStart: StartPayload | null = null;
  let pendingState: StatePayload | null = null;
  let roster: GamePlayer[] = [];
  let lastTick = -1;
  let isMounted = false;
  // OVER reçu : plus aucune commande ni observation tant qu'un nouveau START n'arrive pas.
  let finished = false;
  let eliminated = false;

  /** Arrête les commandes du joueur sans toucher à la vue ni aux observations. */
  function stopControls() {
    transport.setGameActive(false);
    disableControls(controls);
  }

  /** Invalide aussi les montages en cours : leurs promesses voient `signal.aborted`. */
  function cleanupGame() {
    transport.setGameActive(false);
    abortController?.abort();
    abortController = undefined;
    if (controls) {
      disableControls(controls);
      controls.destroy();
      controls = undefined;
    }
    currentView?.destroy();
    currentView = undefined;
    pendingStart = null;
    pendingState = null;
    roster = [];
    lastTick = -1;
    isMounted = false;
    finished = false;
    eliminated = false;
  }

  function applyState(state: StatePayload) {
    lastTick = state.tick;
    roster = state.players;
    currentView?.setSnapshot(state);
    const local = state.players.find((p) => p.id === playerId());
    if (local && !local.alive && !eliminated) {
      eliminated = true;
      stopControls();
      onLocalEliminated?.();
    }
  }

  const observer: GameTransportObserver = {
    onLobby(payload) {
      const valid = validateLobbyPayload(payload);
      if (valid) onLobbyUpdate?.(valid);
    },

    onError(payload) {
      const valid = validateErrorPayload(payload);
      if (valid) onError?.(valid);
    },

    onOver(payload) {
      const valid = validateOverPayload(payload);
      // Un résultat malformé ou hors partie ne doit ni terminer la partie ni devenir une égalité.
      if (!valid || (!pendingStart && !isMounted) || finished) return;
      finished = true;
      pendingState = null;
      stopControls();
      onGameOver?.(valid, roster);
    },

    onStart(rawStart) {
      const validStart = validateStartPayload(rawStart);
      if (!validStart) return;

      const currentId = playerId();
      if (!currentId) return;

      cleanupGame();

      pendingStart = validStart;
      roster = validStart.players;
      onGameStart?.(validStart);

      abortController = new AbortController();
      const signal = abortController.signal;

      viewFactory(host, currentId, signal)
        .then((view) => {
          if (signal.aborted) {
            view.destroy();
            return;
          }

          currentView = view;
          isMounted = true;

          view.setSnapshot({
            grid: validStart.grid,
            players: validStart.players,
            bombs: [],
          });

          if (pendingState) {
            applyState(pendingState);
            pendingState = null;
          }

          // OVER ou élimination reçus pendant le montage : la vue s'affiche, mais rien ne s'active.
          if (finished || eliminated) return;

          transport.setGameActive(true);

          const handlers = {
            onMove: (dir: Parameters<GameTransport['sendMove']>[0]) => transport.sendMove(dir),
            onBomb: () => transport.sendBomb(),
          };

          if (controlsFactory) {
            controls = controlsFactory.length <= 1
              ? (controlsFactory as (h: typeof handlers) => GameControls)(handlers)
              : controlsFactory(view.element, handlers);
          } else {
            controls = createKeyboardControls(view.element, handlers);
          }

          enableControls(controls);

          view.focus();
        })
        .catch((error: unknown) => {
          // Un ancien montage rejeté tardivement ne doit pas détruire le montage courant.
          if (signal.aborted) return;
          cleanupGame();
          const reason = error instanceof Error && error.message ? error.message : 'erreur inconnue';
          onMountError?.(`Impossible d’afficher l’arène : ${reason}`);
        });
    },

    onState(rawState) {
      if (finished || (!pendingStart && !isMounted)) return;

      const validState = validateStatePayload(rawState);
      if (!validState) return;

      if (validState.tick <= lastTick) return;

      if (!isMounted || !currentView) {
        if (!pendingState || validState.tick > pendingState.tick) {
          pendingState = validState;
        }
        return;
      }

      applyState(validState);
    },
  };

  transport.setObserver(observer);

  return {
    /** Quitte la partie (retour au lobby) en gardant l'observateur pour les prochains messages. */
    endGame() {
      cleanupGame();
    },
    dispose() {
      transport.setObserver(null);
      cleanupGame();
    },
  };
}
