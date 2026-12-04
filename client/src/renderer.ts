import { createEventBus } from './core/event-bus';
import { createMockTransport } from './network/mock-transport';
import { createSocketTransport } from './network/socket-client';
import { createTransportSelector } from './network/transport-selector';
import { createSession } from './session/session';
import type { SessionEvents } from './session/types';
import { mountConnectionView } from './ui/connection-view';
import { mountLobbyView } from './ui/lobby-view';
import { mountOfflineView } from './ui/offline-view';
import { mountResultView } from './ui/result-view';
import { createGameCoordinator } from './game/coordinator';

const bus = createEventBus<SessionEvents>();
// Le même transport sert le réseau réel et le mode hors ligne : seule l'adresse choisit.
const transport = createTransportSelector(createSocketTransport(), createMockTransport({ autoPlayMs: 1500 }));
const session = createSession(bus, transport);

const unmountConnection = mountConnectionView(document, bus, session.getState());
const unmountOffline = mountOfflineView(document, bus);
const lobbyView = mountLobbyView({
  root: document,
  transport,
  playerId: localPlayerId,
});

const gameArenaSection = document.querySelector<HTMLElement>('#game-arena-section');
const arenaHost = document.querySelector<HTMLElement>('#arena-host');
const gameInfo = document.querySelector<HTMLElement>('#game-info');
const leaveButton = document.querySelector<HTMLButtonElement>('#game-leave-button');

function localPlayerId(): string | undefined {
  const state = session.getState();
  return state.status === 'connected' ? state.playerId : undefined;
}

function backToLobby() {
  resultView.hide();
  if (gameArenaSection) gameArenaSection.hidden = true;
  coordinator?.endGame();
}

const resultView = mountResultView({
  root: document,
  onBackToLobby: backToLobby,
  onBackToHome: () => {
    backToLobby();
    bus.emit('connection:closed', undefined);
  },
});

let coordinator: ReturnType<typeof createGameCoordinator> | undefined;

function initCoordinator() {
  if (!arenaHost) return;
  coordinator?.dispose();
  coordinator = createGameCoordinator({
    host: arenaHost,
    transport,
    playerId: localPlayerId,
    onGameStart: () => {
      resultView.hide();
      if (gameArenaSection) gameArenaSection.hidden = false;
      if (gameInfo) gameInfo.textContent = 'Partie en cours';
    },
    onLobbyUpdate: (data) => {
      lobbyView.updateLobby(data);
    },
    onError: (data) => {
      lobbyView.showError(data);
    },
    onLocalEliminated: () => {
      if (gameInfo) gameInfo.textContent = 'Tu es éliminé : tu regardes la fin de la partie.';
    },
    onMountError: (message) => {
      if (gameInfo) gameInfo.textContent = message;
    },
    onGameOver: (result, players) => {
      if (gameInfo) gameInfo.textContent = 'Partie terminée';
      resultView.show({ winnerId: result.winnerId, localId: localPlayerId() ?? '', players });
    },
  });
}

function handleSessionChange(state: ReturnType<typeof session.getState>) {
  if (state.status === 'connected') {
    lobbyView.setVisible(true);
    initCoordinator();
  } else if (state.status === 'disconnected' || state.status === 'error') {
    lobbyView.setVisible(false);
    resultView.hide();
    if (gameArenaSection) gameArenaSection.hidden = true;
    coordinator?.dispose();
    coordinator = undefined;
  }
}

const offSession = bus.on('session:changed', handleSessionChange);

if (session.getState().status === 'connected') {
  lobbyView.setVisible(true);
  initCoordinator();
}

function handleLeave() {
  if (gameArenaSection) gameArenaSection.hidden = true;
  coordinator?.dispose();
  coordinator = undefined;
  bus.emit('connection:closed', undefined);
}

leaveButton?.addEventListener('click', handleLeave);

window.addEventListener(
  'beforeunload',
  () => {
    offSession();
    leaveButton?.removeEventListener('click', handleLeave);
    unmountConnection();
    unmountOffline();
    resultView.dispose();
    lobbyView.dispose();
    coordinator?.dispose();
    session.dispose();
  },
  { once: true },
);
