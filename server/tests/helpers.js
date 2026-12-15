import { BOMB_TIMER } from '../src/game/bombs.js';
import { createGame } from '../src/game/game.js';

export const PLAYERS = [
  { id: 'a', pseudo: 'Alice', slot: 1 },
  { id: 'b', pseudo: 'Bob', slot: 4 },
];

/** Partie avec un plateau rempli de briques hors des zones de départ. */
export function fullGame() {
  return createGame(PLAYERS, () => 0);
}

/** Partie avec un plateau sans brique : seuls les murs fixes bloquent. */
export function openGame() {
  return createGame(PLAYERS, () => 1);
}

/** Bombe posée directement sur le plateau, sans passer par un joueur. */
export function bombAt(id, x, y, { range = 1, explodesIn = BOMB_TIMER, ownerId = 'a' } = {}) {
  return { id, ownerId, x, y, range, explodesIn };
}

/** Identifiants triés des bombes qui ont explosé. */
export function explodedIds(game) {
  return game.explosions.map((explosion) => explosion.bombId).sort();
}

/** Copie des cases triée par ligne puis colonne, car leur ordre n'est pas garanti. */
export function sortCells(cells) {
  return [...cells].sort((a, b) => a.y - b.y || a.x - b.x);
}
