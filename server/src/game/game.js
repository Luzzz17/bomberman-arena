import { DIRECTIONS } from '../../../shared/index.js';
import { hasBomb } from './bombs.js';
import { createGrid, isWalkable, SPAWN_POINTS } from './grid.js';

/** Décalage appliqué par chaque direction. */
const STEPS = Object.freeze({
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
});

/** Valeurs de départ d'un joueur, que les bonus augmenteront. */
const STARTING_STATS = Object.freeze({ maxBombs: 1, range: 1, speed: 1 });

/**
 * Crée une partie : grille neuve, joueurs placés sur le départ de leur slot, aucune bombe.
 *
 * @param {{ id: string, pseudo: string, slot: number }[]} players
 * @param {() => number} [random] - Transmis à createGrid.
 * @returns {{ grid: import('../../../shared/index.js').Grid, players: import('../../../shared/index.js').GamePlayer[], bombs: import('../../../shared/index.js').Bomb[], nextBombId: number }}
 */
export function createGame(players, random) {
  return {
    grid: createGrid(random),
    players: players.map(({ id, pseudo, slot }) => ({
      id,
      pseudo,
      slot,
      ...SPAWN_POINTS[slot - 1],
      alive: true,
      ...STARTING_STATS,
    })),
    bombs: [],
    nextBombId: 1,
  };
}

/**
 * Avance le joueur d'une case si la direction est valide et la case libre de mur, de brique et de bombe.
 *
 * @param {ReturnType<typeof createGame>} game
 * @param {string} playerId
 * @param {unknown} direction - Valeur reçue du client, vérifiée ici.
 * @returns {boolean} Vrai si le joueur a bougé.
 */
export function movePlayer(game, playerId, direction) {
  const player = game.players.find((p) => p.id === playerId);
  if (!player?.alive || !DIRECTIONS.includes(direction)) return false;

  const x = player.x + STEPS[direction].x;
  const y = player.y + STEPS[direction].y;
  // Seule la case d'arrivée compte : on peut quitter la bombe qu'on vient de poser.
  if (!isWalkable(game.grid, x, y) || hasBomb(game, x, y)) return false;

  player.x = x;
  player.y = y;
  return true;
}

/**
 * Élimine le joueur.
 *
 * @param {ReturnType<typeof createGame>} game
 * @param {string} playerId
 * @returns {boolean} Vrai seulement si le joueur existait et était vivant.
 */
export function eliminatePlayer(game, playerId) {
  const player = game.players.find((p) => p.id === playerId);
  if (!player?.alive) return false;

  player.alive = false;
  return true;
}

/**
 * Contenu du message server:state.
 *
 * @param {ReturnType<typeof createGame>} game
 * @param {number} tick
 * @returns {import('../../../shared/index.js').StatePayload}
 */
export function stateOf(game, tick) {
  return {
    tick,
    grid: game.grid,
    players: game.players,
    // Copies : updateBombs modifie explodesIn en place après l'envoi.
    // Arrondi au supérieur : une bombe encore posée n'affiche jamais 0.
    bombs: game.bombs.map((bomb) => ({ ...bomb, explodesIn: Math.ceil(bomb.explodesIn) })),
    explosions: [],
    bonuses: [],
  };
}

/**
 * Indique si la partie est finie : un seul joueur vivant ou aucun.
 *
 * @param {ReturnType<typeof createGame>} game
 * @returns {{ over: boolean, winnerId: string | null }}
 */
export function winnerOf(game) {
  const alive = game.players.filter((player) => player.alive);
  return { over: alive.length <= 1, winnerId: alive.length === 1 ? alive[0].id : null };
}
