import { DIRECTIONS } from '../../../shared/index.js';
import { hasBomb, updateBombs } from './bombs.js';
import { detonate, isOnFire, updateExplosions } from './explosions.js';
import { createGrid, isWalkable, SPAWN_POINTS, STEPS } from './grid.js';

/** Valeurs de départ d'un joueur, que les bonus augmenteront. */
const STARTING_STATS = Object.freeze({ maxBombs: 1, range: 1, speed: 1 });

/**
 * Crée une partie : grille neuve, joueurs placés sur le départ de leur slot, aucune bombe ni explosion.
 *
 * @param {{ id: string, pseudo: string, slot: number }[]} players
 * @param {() => number} [random] - Transmis à createGrid.
 * @returns {{ grid: import('../../../shared/index.js').Grid, players: import('../../../shared/index.js').GamePlayer[], bombs: import('../../../shared/index.js').Bomb[], explosions: (import('../../../shared/index.js').Explosion & { remaining: number })[], nextBombId: number }}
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
    explosions: [],
    nextBombId: 1,
  };
}

/**
 * Avance le joueur d'une case si la direction est valide et la case libre de mur, de brique et de bombe.
 * Entrer dans une explosion l'élimine.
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
  if (isOnFire(game, x, y)) eliminatePlayer(game, playerId);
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
 * Fait avancer la partie : explosions, mèches, puis élimination des joueurs pris dans le feu.
 *
 * @param {ReturnType<typeof createGame>} game
 * @param {number} elapsed - Temps écoulé, en millisecondes.
 * @returns {void}
 */
export function tickGame(game, elapsed) {
  updateExplosions(game, elapsed);
  detonate(game, updateBombs(game, elapsed));
  game.players
    .filter((player) => isOnFire(game, player.x, player.y))
    .forEach((player) => eliminatePlayer(game, player.id));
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
    // remaining reste interne au serveur, hors protocole.
    explosions: game.explosions.map(({ bombId, cells }) => ({ bombId, cells })),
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
