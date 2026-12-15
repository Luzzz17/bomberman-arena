import { validateLobbyPayload } from '../game/validator';
import type { GameTransport } from '../session/types';

export interface LobbyViewOptions {
  root: ParentNode;
  transport: GameTransport;
  playerId: () => string | undefined;
}

/** Confirme l'adhésion avec l'identité serveur et permet de corriger un refus. */
export function mountLobbyView({ root, transport, playerId }: LobbyViewOptions) {
  const container = root.querySelector<HTMLElement>('#lobby-section');
  const pseudoInput = root.querySelector<HTMLInputElement>('#lobby-pseudo');
  const joinButton = root.querySelector<HTMLButtonElement>('#lobby-join-button');
  const readyButton = root.querySelector<HTMLButtonElement>('#lobby-ready-button');
  const lobbyStatus = root.querySelector<HTMLElement>('#lobby-status');
  // La liste et la capacité sont facultatives : le formulaire reste utilisable sans elles.
  const playerList = root.querySelector<HTMLElement>('#lobby-players');
  const capacityEl = root.querySelector<HTMLElement>('#lobby-capacity');

  if (!container || !pseudoInput || !joinButton || !readyButton || !lobbyStatus) {
    return {
      updateLobby: () => {},
      showError: () => {},
      setVisible: () => {},
      dispose: () => {},
    };
  }

  const formContainer = container;
  const input = pseudoInput;
  const btnJoin = joinButton;
  const btnReady = readyButton;
  const statusEl = lobbyStatus;

  let isReady = false;
  let membership: 'idle' | 'joining' | 'joined' = 'idle';
  let joinError: string | null = null;

  function updateControls() {
    btnJoin.disabled = membership !== 'idle';
    input.disabled = membership !== 'idle';
    btnReady.disabled = membership !== 'joined';
    btnReady.textContent = isReady ? 'Prêt ! (Cliquer pour annuler)' : 'Je suis prêt';
  }

  function setVisible(visible: boolean) {
    formContainer.hidden = !visible;
    if (!visible) {
      isReady = false;
      membership = 'idle';
      joinError = null;
      updateControls();
      statusEl.textContent = '';
      playerList?.replaceChildren();
      if (capacityEl) capacityEl.textContent = '';
    }
  }

  /** Construit la liste avec textContent : un pseudo n'est jamais interprété comme du HTML. */
  function renderPlayers(payload: ReturnType<typeof validateLobbyPayload> & object) {
    playerList?.replaceChildren(...payload.players.map((player) => {
      const item = document.createElement('li');
      item.dataset.slot = String(player.slot);
      item.dataset.ready = String(player.ready);
      const badge = document.createElement('span');
      badge.className = 'lobby-slot';
      badge.textContent = `J${player.slot}`;
      const name = document.createElement('span');
      name.className = 'lobby-name';
      name.textContent = player.id === playerId() ? `${player.pseudo} (toi)` : player.pseudo;
      const state = document.createElement('span');
      state.className = 'lobby-ready';
      state.textContent = player.ready ? 'Prêt' : 'En attente';
      item.append(badge, name, state);
      return item;
    }));
    if (capacityEl) {
      const missing = Math.max(0, payload.minPlayers - payload.players.length);
      capacityEl.textContent = `${payload.players.length} / ${payload.maxPlayers} joueurs` +
        (payload.canStart ? ' : la partie démarre !'
          : missing > 0 ? ` : encore ${missing} pour jouer (${payload.minPlayers} joueurs minimum)`
            : ' : en attente que tout le monde soit prêt');
    }
  }

  function handleJoin() {
    if (membership !== 'idle') return;
    const pseudo = input.value.trim();
    if (!pseudo) return;
    membership = 'joining';
    joinError = null;
    updateControls();
    statusEl.textContent = 'Demande envoyée, en attente du serveur…';
    if (!transport.sendJoin(pseudo)) {
      membership = 'idle';
      joinError = 'Impossible d’envoyer la demande. Vérifie la connexion.';
      updateControls();
      statusEl.textContent = joinError;
    }
  }

  function handleReady() {
    if (membership !== 'joined') return;
    isReady = !isReady;
    transport.sendReady(isReady);
    btnReady.textContent = isReady ? 'Prêt ! (Cliquer pour annuler)' : 'Je suis prêt';
  }

  btnJoin.addEventListener('click', handleJoin);
  btnReady.addEventListener('click', handleReady);

  function updateLobby(rawPayload: unknown) {
    const payload = validateLobbyPayload(rawPayload);
    if (!payload) return;
    renderPlayers(payload);

    // Un autre joueur peut avoir le même pseudo que la demande refusée.
    const localPlayer = payload.players.find((p) => p.id === playerId());
    if (localPlayer) {
      membership = 'joined';
      joinError = null;
      isReady = localPlayer.ready;
    } else if (membership === 'joined') {
      membership = 'idle';
      isReady = false;
    }
    updateControls();
    if (membership === 'joining' || joinError) return;

    const count = payload.players.length;
    const readyCount = payload.players.filter((p) => p.ready).length;
    const playerNames = payload.players.map((p) => `${p.pseudo}${p.ready ? ' (prêt)' : ''}`).join(', ');

    statusEl.textContent = `${count} joueur(s) (${readyCount} prêt(s)) : ${playerNames || 'aucun'}`;
  }

  /** Un refus d'adhésion rend la saisie disponible, sans interpréter le message en HTML. */
  function showError(payload: unknown) {
    if (membership !== 'joining' || typeof payload !== 'object' || payload === null) return;
    if (!('code' in payload) || typeof payload.code !== 'string' ||
      !('message' in payload) || typeof payload.message !== 'string' || !payload.message.trim()) return;
    membership = 'idle';
    isReady = false;
    joinError = payload.message;
    updateControls();
    statusEl.textContent = joinError;
    if (!formContainer.hidden) input.focus();
  }

  return {
    setVisible,
    updateLobby,
    showError,
    dispose() {
      btnJoin.removeEventListener('click', handleJoin);
      btnReady.removeEventListener('click', handleReady);
    },
  };
}
