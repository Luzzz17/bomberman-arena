import { CELL } from '../../../shared/index.js';
import { destroyBrick, STEPS } from './grid.js';

/** @typedef {import('../../../shared/index.js').Explosion & { remaining: number }} ActiveExplosion */

/** Durée pendant laquelle une explosion reste mortelle, en millisecondes. */
export const EXPLOSION_DURATION = 500;

/** Vrai si la liste contient la case. */
function includesCell(cells, x, y) {
  return cells.some((cell) => cell.x === x && cell.y === y);
}

/**
 * Cases touchées par la bombe, en croix, sans modifier la grille.
 *
 * @param {import('../../../shared/index.js').Grid} grid
 * @param {import('../../../shared/index.js').Bomb[]} bombs - Bombes qui arrêtent les bras.
 * @param {import('../../../shared/index.js').Bomb} bomb
 * @returns {{ x: number, y: number }[]}
 */
export function blastCells(grid, bombs, bomb) {
  const cells = [{ x: bomb.x, y: bomb.y }];

  for (const step of Object.values(STEPS)) {
    for (let distance = 1; distance <= bomb.range; distance++) {
      const x = bomb.x + step.x * distance;
      const y = bomb.y + step.y * distance;
      const content = grid[y]?.[x];
      if (content === undefined || content === CELL.WALL) break;

      cells.push({ x, y });
      if (content === CELL.BRICK || includesCell(bombs, x, y)) break;
    }
  }

  return cells;
}

/**
 * Fait exploser les bombes expirées et celles atteintes en chaîne, puis détruit les briques touchées.
 *
 * @param {{ grid: import('../../../shared/index.js').Grid, bombs: import('../../../shared/index.js').Bomb[], explosions: ActiveExplosion[] }} game
 * @param {import('../../../shared/index.js').Bomb[]} expiredBombs - Bombes déjà retirées de game.bombs.
 * @returns {void}
 */
export function detonate(game, expiredBombs) {
  // Liste figée : une bombe qui explose pendant ce tick arrête encore les bras des autres.
  const blockers = [...game.bombs, ...expiredBombs];
  const queue = [...expiredBombs];
  const touched = [];

  // for...of parcourt aussi les bombes ajoutées à la file par la réaction en chaîne.
  for (const bomb of queue) {
    const cells = blastCells(game.grid, blockers, bomb);
    const reached = game.bombs.filter((other) => includesCell(cells, other.x, other.y));
    game.bombs = game.bombs.filter((other) => !reached.includes(other));
    queue.push(...reached);
    game.explosions.push({ bombId: bomb.id, cells, remaining: EXPLOSION_DURATION });
    touched.push(...cells);
  }

  // Après tous les calculs : une brique touchée par deux bombes arrête les deux bras.
  touched.forEach(({ x, y }) => destroyBrick(game.grid, x, y));
}

/**
 * Retire les explosions éteintes avant cet appel, puis fait avancer les autres.
 *
 * @param {{ explosions: ActiveExplosion[] }} game
 * @param {number} elapsed - Temps écoulé, en millisecondes.
 * @returns {void}
 */
export function updateExplosions(game, elapsed) {
  // Retrait avant le décompte : une explosion qui s'éteint pendant ce tick figure encore dans son état,
  // pour qu'un joueur mort en y entrant ne soit jamais montré sans elle.
  game.explosions = game.explosions.filter((explosion) => explosion.remaining > 0);
  game.explosions.forEach((explosion) => {
    explosion.remaining -= elapsed;
  });
}

/**
 * Indique si une explosion encore mortelle couvre la case.
 *
 * @param {{ explosions: ActiveExplosion[] }} game
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export function isOnFire(game, x, y) {
  return game.explosions.some((explosion) => explosion.remaining > 0 && includesCell(explosion.cells, x, y));
}
