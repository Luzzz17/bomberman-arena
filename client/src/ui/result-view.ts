export interface ResultData {
  /** `null` signifie égalité ; l'identité est celle fournie par le serveur. */
  winnerId: string | null;
  localId: string;
  players: ReadonlyArray<{ id: string; pseudo: string }>;
}

export interface ResultViewOptions {
  root: ParentNode;
  onBackToLobby: () => void;
  onBackToHome: () => void;
}

/** Affiche la fin de partie jusqu'à une action explicite du joueur, même si un LOBBY arrive juste après. */
export function mountResultView({ root, onBackToLobby, onBackToHome }: ResultViewOptions) {
  const section = root.querySelector<HTMLElement>('#result-section');
  const title = root.querySelector<HTMLElement>('#result-title');
  const detail = root.querySelector<HTMLElement>('#result-detail');
  const lobbyButton = root.querySelector<HTMLButtonElement>('#result-lobby-button');
  const homeButton = root.querySelector<HTMLButtonElement>('#result-home-button');
  if (!section || !title || !detail || !lobbyButton || !homeButton) {
    throw new Error('L’écran de résultat est incomplet.');
  }

  const handleLobby = () => onBackToLobby();
  const handleHome = () => onBackToHome();
  lobbyButton.addEventListener('click', handleLobby);
  homeButton.addEventListener('click', handleHome);

  return {
    show({ winnerId, localId, players }: ResultData) {
      const winner = players.find((p) => p.id === winnerId);
      if (winnerId === null) {
        title.textContent = 'Égalité';
        detail.textContent = 'Personne ne remporte cette partie.';
      } else if (winnerId === localId) {
        title.textContent = 'Victoire !';
        detail.textContent = 'Tu remportes la partie.';
      } else {
        title.textContent = 'Défaite';
        // Un gagnant introuvable n'est ni remplacé par un pseudo inventé ni déduit comme victoire locale.
        detail.textContent = winner ? `${winner.pseudo} remporte la partie.` : 'Un joueur inconnu remporte la partie.';
      }
      section.hidden = false;
      lobbyButton.focus();
    },
    hide() {
      section.hidden = true;
    },
    isVisible: () => !section.hidden,
    dispose() {
      lobbyButton.removeEventListener('click', handleLobby);
      homeButton.removeEventListener('click', handleHome);
    },
  };
}
