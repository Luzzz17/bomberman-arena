import { describe, it, expect } from 'vitest';
import { blastCells, detonate, EXPLOSION_DURATION, isOnFire, updateExplosions } from '../src/game/explosions.js';
import { CELL, MAP_HEIGHT, MAP_WIDTH } from '../../shared/index.js';
import { bombAt, explodedIds, openGame, sortCells } from './helpers.js';

/** Cases à partir de couples [x, y], dans l'ordre de sortCells. */
function cellsOf(...pairs) {
  return sortCells(pairs.map(([x, y]) => ({ x, y })));
}

/** Cases triées touchées par une bombe sur le plateau de la partie. */
function blast(game, bomb, bombs = [bomb]) {
  return sortCells(blastCells(game.grid, bombs, bomb));
}

/** Cases triées de l'explosion issue de la bombe. */
function explosionCells(game, bombId) {
  return sortCells(game.explosions.find((explosion) => explosion.bombId === bombId).cells);
}

describe('EXPLOSION_DURATION', () => {
  it('vaut 500 ms', () => {
    expect(EXPLOSION_DURATION).toBe(500);
  });
});

describe('blastCells', () => {
  it('forme une croix de portée 1 autour de la bombe', () => {
    expect(blast(openGame(), bombAt('1', 3, 3))).toEqual(cellsOf([3, 3], [2, 3], [4, 3], [3, 2], [3, 4]));
  });

  it('étend chaque bras de range cases', () => {
    expect(blast(openGame(), bombAt('1', 5, 5, { range: 2 }))).toEqual(cellsOf(
      [5, 5],
      [3, 5], [4, 5], [6, 5], [7, 5],
      [5, 3], [5, 4], [5, 6], [5, 7],
    ));
  });

  it('arrête les bras au bord sans inclure le mur', () => {
    expect(blast(openGame(), bombAt('1', 1, 1, { range: 2 })))
      .toEqual(cellsOf([1, 1], [2, 1], [3, 1], [1, 2], [1, 3]));
  });

  it('arrête le bras sur un pilier sans passer derrière', () => {
    expect(blast(openGame(), bombAt('1', 2, 1, { range: 2 })))
      .toEqual(cellsOf([2, 1], [1, 1], [3, 1], [4, 1]));
  });

  it('reste dans le plateau avec une portée plus grande que lui', () => {
    const row = Array.from({ length: MAP_WIDTH - 2 }, (_, i) => [i + 1, 1]);
    const column = Array.from({ length: MAP_HEIGHT - 3 }, (_, i) => [1, i + 2]);

    expect(blast(openGame(), bombAt('1', 1, 1, { range: 50 }))).toEqual(cellsOf(...row, ...column));
  });

  it('inclut la brique touchée et arrête le bras dessus', () => {
    const game = openGame();
    game.grid[1][3] = CELL.BRICK;
    game.grid[1][4] = CELL.BRICK;

    expect(blast(game, bombAt('1', 1, 1, { range: 3 })))
      .toEqual(cellsOf([1, 1], [2, 1], [3, 1], [1, 2], [1, 3], [1, 4]));
  });

  it('inclut la bombe touchée et arrête le bras dessus', () => {
    const bomb = bombAt('1', 1, 1, { range: 3 });
    const other = bombAt('2', 3, 1);

    expect(blast(openGame(), bomb, [bomb, other]))
      .toEqual(cellsOf([1, 1], [2, 1], [3, 1], [1, 2], [1, 3], [1, 4]));
  });

  it('fonctionne pour une bombe absente de la liste', () => {
    expect(blast(openGame(), bombAt('1', 1, 1), [])).toEqual(cellsOf([1, 1], [2, 1], [1, 2]));
  });

  it('ne modifie ni la grille ni la liste des bombes', () => {
    const game = openGame();
    game.grid[1][2] = CELL.BRICK;
    const grid = structuredClone(game.grid);
    const bombs = [bombAt('1', 1, 1, { range: 3 }), bombAt('2', 1, 3)];
    const copy = structuredClone(bombs);

    blastCells(game.grid, bombs, bombs[0]);

    expect(game.grid).toEqual(grid);
    expect(bombs).toEqual(copy);
  });
});

describe('detonate', () => {
  it('ajoute une explosion avec la bombe, ses cases et sa durée', () => {
    const game = openGame();

    detonate(game, [bombAt('1', 3, 3)]);

    expect(game.explosions).toEqual([{ bombId: '1', cells: expect.any(Array), remaining: EXPLOSION_DURATION }]);
    expect(explosionCells(game, '1')).toEqual(cellsOf([3, 3], [2, 3], [4, 3], [3, 2], [3, 4]));
  });

  it('ne change rien sans bombe expirée', () => {
    const game = openGame();
    game.bombs.push(bombAt('1', 3, 3));
    const grid = structuredClone(game.grid);

    detonate(game, []);

    expect(game.bombs).toHaveLength(1);
    expect(game.explosions).toEqual([]);
    expect(game.grid).toEqual(grid);
  });

  it('garde les explosions déjà actives', () => {
    const game = openGame();
    game.explosions.push({ bombId: 'old', cells: [{ x: 9, y: 9 }], remaining: 100 });

    detonate(game, [bombAt('1', 3, 3)]);

    expect(explodedIds(game)).toEqual(['1', 'old']);
    expect(game.explosions.find((explosion) => explosion.bombId === 'old').remaining).toBe(100);
  });

  it('détruit les briques touchées et elles seules', () => {
    const game = openGame();
    game.grid[1][2] = CELL.BRICK;
    game.grid[1][3] = CELL.BRICK;
    game.grid[3][1] = CELL.BRICK;
    const expected = structuredClone(game.grid);
    expected[1][2] = CELL.EMPTY;
    expected[3][1] = CELL.EMPTY;

    detonate(game, [bombAt('1', 1, 1, { range: 3 })]);

    expect(game.grid).toEqual(expected);
  });

  it('fait exploser en chaîne une bombe touchée, quelle que soit sa mèche', () => {
    const game = openGame();
    game.bombs.push(bombAt('2', 2, 1, { explodesIn: 2999, ownerId: 'b' }));

    detonate(game, [bombAt('1', 1, 1)]);

    expect(game.bombs).toEqual([]);
    expect(explodedIds(game)).toEqual(['1', '2']);
    expect(explosionCells(game, '2')).toEqual(cellsOf([1, 1], [2, 1], [3, 1]));
    expect(game.explosions.map((explosion) => explosion.remaining)).toEqual([EXPLOSION_DURATION, EXPLOSION_DURATION]);
  });

  it('propage la chaîne de proche en proche sans toucher les bombes hors d’atteinte', () => {
    const game = openGame();
    game.bombs.push(bombAt('2', 2, 1), bombAt('3', 3, 1), bombAt('far', 7, 7));

    detonate(game, [bombAt('1', 1, 1)]);

    expect(explodedIds(game)).toEqual(['1', '2', '3']);
    expect(game.bombs.map((bomb) => bomb.id)).toEqual(['far']);
  });

  it('ne fait exploser chaque bombe qu’une fois quand elles se touchent entre elles', () => {
    const game = openGame();
    game.bombs.push(bombAt('2', 3, 1, { range: 2 }), bombAt('3', 1, 3, { range: 2 }));

    detonate(game, [bombAt('1', 1, 1, { range: 2 })]);

    expect(explodedIds(game)).toEqual(['1', '2', '3']);
    expect(game.bombs).toEqual([]);
  });

  it('ne déclenche pas une bombe protégée par un mur ou une brique', () => {
    const game = openGame();
    game.grid[1][2] = CELL.BRICK;
    game.bombs.push(bombAt('behind-brick', 3, 1), bombAt('behind-wall', 1, 5));
    game.grid[4][1] = CELL.WALL;

    detonate(game, [bombAt('1', 1, 1, { range: 5 })]);

    expect(explodedIds(game)).toEqual(['1']);
    expect(game.bombs.map((bomb) => bomb.id)).toEqual(['behind-brick', 'behind-wall']);
  });

  it('arrête le bras sur la bombe touchée, qui protège celle placée derrière', () => {
    const game = openGame();
    game.bombs.push(bombAt('2', 2, 1), bombAt('3', 4, 1));

    detonate(game, [bombAt('1', 1, 1, { range: 3 })]);

    expect(explosionCells(game, '1')).toEqual(cellsOf([1, 1], [2, 1], [1, 2], [1, 3], [1, 4]));
    expect(explodedIds(game)).toEqual(['1', '2']);
    expect(game.bombs.map((bomb) => bomb.id)).toEqual(['3']);
  });

  it('bloque les bras entre bombes expirées au même tick', () => {
    const game = openGame();

    detonate(game, [bombAt('1', 1, 1, { range: 3 }), bombAt('2', 3, 1, { range: 3 })]);

    expect(explodedIds(game)).toEqual(['1', '2']);
    expect(explosionCells(game, '1')).toEqual(cellsOf([1, 1], [2, 1], [3, 1], [1, 2], [1, 3], [1, 4]));
    expect(explosionCells(game, '2'))
      .toEqual(cellsOf([3, 1], [2, 1], [1, 1], [4, 1], [5, 1], [6, 1], [3, 2], [3, 3], [3, 4]));
  });

  it('arrête les deux bras sur une brique touchée par deux bombes', () => {
    const game = openGame();
    game.grid[1][3] = CELL.BRICK;

    detonate(game, [bombAt('1', 1, 1, { range: 4 }), bombAt('2', 5, 1, { range: 4 })]);

    expect(explosionCells(game, '1').filter((cell) => cell.y === 1)).toEqual(cellsOf([1, 1], [2, 1], [3, 1]));
    expect(explosionCells(game, '2').filter((cell) => cell.y === 1))
      .toEqual(cellsOf([3, 1], [4, 1], [5, 1], [6, 1], [7, 1], [8, 1], [9, 1]));
    expect(game.grid[1][3]).toBe(CELL.EMPTY);
  });

  it('calcule aussi les bombes en chaîne sur la grille d’avant destruction', () => {
    const game = openGame();
    game.grid[3][3] = CELL.BRICK;
    game.bombs.push(bombAt('2', 5, 1, { range: 2 }), bombAt('3', 5, 3, { range: 3 }));

    detonate(game, [bombAt('1', 3, 1, { range: 2 })]);

    expect(explodedIds(game)).toEqual(['1', '2', '3']);
    expect(explosionCells(game, '3')).toContainEqual({ x: 3, y: 3 });
    expect(explosionCells(game, '3')).not.toContainEqual({ x: 2, y: 3 });
    expect(game.grid[3][3]).toBe(CELL.EMPTY);
  });
});

describe('updateExplosions', () => {
  it('diminue remaining et garde l’explosion tant qu’il en reste', () => {
    const game = openGame();
    detonate(game, [bombAt('1', 3, 3)]);

    updateExplosions(game, EXPLOSION_DURATION - 1);

    expect(game.explosions).toHaveLength(1);
    expect(game.explosions[0].remaining).toBe(1);
  });

  it('garde jusqu’à l’appel suivant une explosion qui vient de s’éteindre', () => {
    const game = openGame();
    detonate(game, [bombAt('1', 3, 3)]);

    updateExplosions(game, EXPLOSION_DURATION + 100);
    expect(game.explosions).toHaveLength(1);

    updateExplosions(game, 50);
    expect(game.explosions).toEqual([]);
  });

  it('ne retire que les explosions terminées', () => {
    const game = openGame();
    detonate(game, [bombAt('1', 3, 3)]);
    updateExplosions(game, 200);
    detonate(game, [bombAt('2', 7, 7)]);

    updateExplosions(game, EXPLOSION_DURATION - 200);
    updateExplosions(game, 0);

    expect(explodedIds(game)).toEqual(['2']);
  });
});

describe('isOnFire', () => {
  it('est faux sans explosion', () => {
    expect(isOnFire(openGame(), 1, 1)).toBe(false);
  });

  it('est vrai sur les cases couvertes et faux ailleurs', () => {
    const game = openGame();
    detonate(game, [bombAt('1', 3, 3), bombAt('2', 7, 7)]);

    expect(isOnFire(game, 3, 3)).toBe(true);
    expect(isOnFire(game, 4, 3)).toBe(true);
    expect(isOnFire(game, 7, 8)).toBe(true);
    expect(isOnFire(game, 5, 3)).toBe(false);
    expect(isOnFire(game, 4, 4)).toBe(false);
  });

  it('est faux une fois l’explosion terminée', () => {
    const game = openGame();
    detonate(game, [bombAt('1', 3, 3)]);

    updateExplosions(game, EXPLOSION_DURATION);

    expect(isOnFire(game, 3, 3)).toBe(false);
  });
});
