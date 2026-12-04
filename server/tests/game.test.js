import { describe, it, expect } from 'vitest';
import { eliminatePlayer, movePlayer, stateOf, tickGame, winnerOf } from '../src/game/game.js';
import { BOMB_TIMER, placeBomb } from '../src/game/bombs.js';
import { EXPLOSION_DURATION } from '../src/game/explosions.js';
import { CELL, MAP_HEIGHT, MAP_WIDTH } from '../../shared/index.js';
import { bombAt, explodedIds, fullGame, openGame } from './helpers.js';

/** Ajoute une explosion active sur les cases données. */
function ignite(game, cells, remaining = EXPLOSION_DURATION) {
  game.explosions.push({ bombId: 'fire', cells, remaining });
}

/** Place un joueur de la partie sur une case. */
function placeAt(player, x, y) {
  player.x = x;
  player.y = y;
}

describe('createGame', () => {
  it('place chaque joueur sur le départ de son slot', () => {
    const { players } = fullGame();

    expect(players[0]).toMatchObject({ id: 'a', x: 1, y: 1 });
    expect(players[1]).toMatchObject({ id: 'b', x: MAP_WIDTH - 2, y: MAP_HEIGHT - 2 });
  });

  it('crée des joueurs vivants avec les valeurs de départ', () => {
    const [player] = fullGame().players;

    expect(player).toEqual({
      id: 'a',
      pseudo: 'Alice',
      slot: 1,
      x: 1,
      y: 1,
      alive: true,
      maxBombs: 1,
      range: 1,
      speed: 1,
    });
  });

  it('démarre sans bombe', () => {
    expect(fullGame().bombs).toEqual([]);
  });

  it('démarre sans explosion', () => {
    expect(fullGame().explosions).toEqual([]);
  });
});

describe('movePlayer', () => {
  it('avance le joueur sur une case libre', () => {
    const game = fullGame();

    expect(movePlayer(game, 'a', 'right')).toBe(true);
    expect(game.players[0]).toMatchObject({ x: 2, y: 1 });

    expect(movePlayer(game, 'a', 'left')).toBe(true);
    expect(movePlayer(game, 'a', 'down')).toBe(true);
    expect(game.players[0]).toMatchObject({ x: 1, y: 2 });

    expect(movePlayer(game, 'a', 'up')).toBe(true);
    expect(game.players[0]).toMatchObject({ x: 1, y: 1 });
  });

  it('refuse un mur et une brique sans bouger le joueur', () => {
    const game = fullGame();

    expect(movePlayer(game, 'a', 'up')).toBe(false);
    expect(movePlayer(game, 'a', 'right')).toBe(true);
    expect(movePlayer(game, 'a', 'right')).toBe(false);
    expect(game.players[0]).toMatchObject({ x: 2, y: 1 });
  });

  it('refuse une direction invalide', () => {
    const game = fullGame();

    expect(movePlayer(game, 'a', 'diagonal')).toBe(false);
    expect(movePlayer(game, 'a', undefined)).toBe(false);
    expect(game.players[0]).toMatchObject({ x: 1, y: 1 });
  });

  it('refuse un joueur inconnu ou mort', () => {
    const game = fullGame();
    game.players[0].alive = false;

    expect(movePlayer(game, 'inconnu', 'right')).toBe(false);
    expect(movePlayer(game, 'a', 'right')).toBe(false);
    expect(game.players[0]).toMatchObject({ x: 1, y: 1 });
  });

  it('refuse une case occupée par une bombe', () => {
    const game = fullGame();
    game.bombs.push({ id: 'x', ownerId: 'b', x: 2, y: 1, range: 1, explodesIn: BOMB_TIMER });

    expect(movePlayer(game, 'a', 'right')).toBe(false);
    expect(game.players[0]).toMatchObject({ x: 1, y: 1 });
  });

  it('laisse le joueur quitter sa bombe mais pas y revenir', () => {
    const game = fullGame();
    placeBomb(game, 'a');

    expect(movePlayer(game, 'a', 'right')).toBe(true);
    expect(movePlayer(game, 'a', 'left')).toBe(false);
    expect(game.players[0]).toMatchObject({ x: 2, y: 1 });
  });

  it('élimine le joueur qui entre sur une case en feu', () => {
    const game = openGame();
    ignite(game, [{ x: 2, y: 1 }]);

    expect(movePlayer(game, 'a', 'right')).toBe(true);
    expect(game.players[0]).toMatchObject({ x: 2, y: 1, alive: false });
    expect(game.players[1].alive).toBe(true);
  });

  it('laisse en vie le joueur qui passe à côté du feu', () => {
    const game = openGame();
    ignite(game, [{ x: 3, y: 1 }]);

    expect(movePlayer(game, 'a', 'right')).toBe(true);
    expect(game.players[0].alive).toBe(true);
  });
});

describe('tickGame', () => {
  it('ne change rien sans bombe ni explosion', () => {
    const game = openGame();
    const before = structuredClone(stateOf(game, 1));

    tickGame(game, 50);

    expect(stateOf(game, 1)).toEqual(before);
  });

  it('fait exploser la bombe à la fin de la mèche, pas avant', () => {
    const game = openGame();
    placeBomb(game, 'a');
    const [{ id }] = game.bombs;

    tickGame(game, BOMB_TIMER - 1);
    expect(game.bombs).toHaveLength(1);
    expect(game.explosions).toEqual([]);
    expect(game.players[0].alive).toBe(true);

    tickGame(game, 1);
    expect(game.bombs).toEqual([]);
    expect(game.explosions).toEqual([{ bombId: id, cells: expect.any(Array), remaining: EXPLOSION_DURATION }]);
  });

  it('élimine les joueurs dans la croix et épargne les autres', () => {
    const game = openGame();
    placeBomb(game, 'a');
    placeAt(game.players[1], 3, 1);

    tickGame(game, BOMB_TIMER);

    expect(game.players[0].alive).toBe(false);
    expect(game.players[1].alive).toBe(true);
    expect(winnerOf(game)).toEqual({ over: true, winnerId: 'b' });
  });

  it('élimine un joueur au bout d’un bras', () => {
    const game = openGame();
    placeAt(game.players[1], 1, 2);
    game.bombs.push(bombAt('1', 1, 1));

    tickGame(game, BOMB_TIMER);

    expect(game.players[1].alive).toBe(false);
  });

  it('protège un joueur derrière une brique, qui est détruite', () => {
    const game = openGame();
    game.grid[1][2] = CELL.BRICK;
    placeAt(game.players[1], 3, 1);
    game.bombs.push(bombAt('1', 1, 1, { range: 2 }));

    tickGame(game, BOMB_TIMER);

    expect(game.grid[1][2]).toBe(CELL.EMPTY);
    expect(game.players[1].alive).toBe(true);
  });

  it('ouvre le passage sur la brique détruite une fois le feu éteint', () => {
    const game = openGame();
    game.grid[1][2] = CELL.BRICK;
    placeAt(game.players[1], 1, 1);
    game.bombs.push(bombAt('1', 3, 1));

    tickGame(game, BOMB_TIMER);
    tickGame(game, EXPLOSION_DURATION);

    expect(movePlayer(game, 'b', 'right')).toBe(true);
    expect(game.players[1]).toMatchObject({ x: 2, y: 1, alive: true });
  });

  it('garde l’explosion pendant toute sa durée puis la retire', () => {
    const game = openGame();
    game.bombs.push(bombAt('1', 5, 5));

    tickGame(game, BOMB_TIMER);
    tickGame(game, EXPLOSION_DURATION - 1);
    expect(game.explosions).toHaveLength(1);

    tickGame(game, 1);
    expect(game.explosions).toHaveLength(1);

    tickGame(game, 50);
    expect(game.explosions).toEqual([]);
  });

  it('élimine un joueur présent sur une explosion encore active', () => {
    const game = openGame();
    ignite(game, [{ x: 1, y: 1 }], 100);

    tickGame(game, 50);

    expect(game.players[0].alive).toBe(false);
  });

  it('épargne un joueur sur une case dont le feu s’éteint à ce tick', () => {
    const game = openGame();
    ignite(game, [{ x: 1, y: 1 }], 50);

    tickGame(game, 50);

    expect(game.players[0].alive).toBe(true);
    expect(game.explosions).toHaveLength(1);
  });

  it('montre encore l’explosion qui a tué un joueur entré dans ses derniers instants', () => {
    const game = openGame();
    ignite(game, [{ x: 2, y: 1 }], 30);

    movePlayer(game, 'a', 'right');
    tickGame(game, 50);

    expect(game.players[0].alive).toBe(false);
    expect(stateOf(game, 1).explosions).toHaveLength(1);
  });

  it('laisse entrer sans mourir dans une explosion éteinte encore affichée', () => {
    const game = openGame();
    ignite(game, [{ x: 2, y: 1 }], 50);
    tickGame(game, 50);

    expect(movePlayer(game, 'a', 'right')).toBe(true);

    expect(game.players[0].alive).toBe(true);
  });

  it('élimine un joueur qui marche dans l’explosion après la détonation', () => {
    const game = openGame();
    game.bombs.push(bombAt('1', 3, 1));
    tickGame(game, BOMB_TIMER);
    expect(game.players[0].alive).toBe(true);

    expect(movePlayer(game, 'a', 'right')).toBe(true);

    expect(game.players[0].alive).toBe(false);
  });

  it('fait exploser en chaîne et élimine au même tick', () => {
    const game = openGame();
    placeAt(game.players[1], 4, 1);
    game.bombs.push(
      bombAt('1', 1, 1, { range: 2, explodesIn: 50 }),
      bombAt('2', 3, 1, { explodesIn: BOMB_TIMER }),
    );

    tickGame(game, 50);

    expect(game.bombs).toEqual([]);
    expect(explodedIds(game)).toEqual(['1', '2']);
    expect(game.players[1].alive).toBe(false);
  });

  it('termine sur une égalité quand les deux joueurs meurent au même tick', () => {
    const game = openGame();
    placeBomb(game, 'a');
    placeBomb(game, 'b');

    tickGame(game, BOMB_TIMER);

    expect(game.players.map((player) => player.alive)).toEqual([false, false]);
    expect(winnerOf(game)).toEqual({ over: true, winnerId: null });
  });

  it('fait exploser les bombes d’un joueur mort', () => {
    const game = openGame();
    placeBomb(game, 'a');
    eliminatePlayer(game, 'a');
    placeAt(game.players[1], 2, 1);

    tickGame(game, BOMB_TIMER - 1);
    expect(game.bombs).toHaveLength(1);
    tickGame(game, 1);

    expect(game.explosions).toHaveLength(1);
    expect(game.players[1].alive).toBe(false);
  });

  it('empêche le joueur tué de bouger et de poser une bombe', () => {
    const game = openGame();
    placeBomb(game, 'a');
    tickGame(game, BOMB_TIMER);

    expect(movePlayer(game, 'a', 'right')).toBe(false);
    expect(placeBomb(game, 'a')).toBe(false);
    expect(game.players[0]).toMatchObject({ x: 1, y: 1, alive: false });
    expect(game.bombs).toEqual([]);
  });

  it('permet de reposer une bombe après l’explosion', () => {
    const game = openGame();
    placeBomb(game, 'a');
    movePlayer(game, 'a', 'right');
    movePlayer(game, 'a', 'right');

    tickGame(game, BOMB_TIMER);

    expect(game.players[0].alive).toBe(true);
    expect(placeBomb(game, 'a')).toBe(true);
  });
});

describe('eliminatePlayer', () => {
  it('élimine un joueur vivant sans toucher aux autres', () => {
    const game = fullGame();

    expect(eliminatePlayer(game, 'a')).toBe(true);
    expect(game.players[0].alive).toBe(false);
    expect(game.players[1].alive).toBe(true);
  });

  it('refuse un joueur déjà mort', () => {
    const game = fullGame();
    eliminatePlayer(game, 'a');

    expect(eliminatePlayer(game, 'a')).toBe(false);
    expect(game.players[0].alive).toBe(false);
  });

  it('refuse un joueur inconnu sans modifier la partie', () => {
    const game = fullGame();

    expect(eliminatePlayer(game, 'inconnu')).toBe(false);
    expect(game.players).toHaveLength(2);
    expect(game.players.every((player) => player.alive)).toBe(true);
  });
});

describe('stateOf', () => {
  it('contient les bombes posées', () => {
    const game = fullGame();
    placeBomb(game, 'a');

    expect(stateOf(game, 1).bombs).toEqual([
      { id: expect.any(String), ownerId: 'a', x: 1, y: 1, range: 1, explodesIn: BOMB_TIMER },
    ]);
  });

  it('renvoie des copies des bombes', () => {
    const game = fullGame();
    placeBomb(game, 'a');

    const state = stateOf(game, 1);
    state.bombs[0].explodesIn = 1;
    state.bombs.push({ id: 'faux' });

    expect(game.bombs).toHaveLength(1);
    expect(game.bombs[0].explodesIn).toBe(BOMB_TIMER);
  });

  it('arrondit explodesIn au supérieur sans modifier les bombes de la partie', () => {
    const game = fullGame();
    placeBomb(game, 'a');
    placeBomb(game, 'b');
    game.bombs[0].explodesIn = 1000.2;
    game.bombs[1].explodesIn = 0.4;

    const state = stateOf(game, 1);

    expect(state.bombs.map((bomb) => bomb.explodesIn)).toEqual([1001, 1]);
    expect(game.bombs.map((bomb) => bomb.explodesIn)).toEqual([1000.2, 0.4]);
  });

  it('contient les explosions sans leur durée restante', () => {
    const game = openGame();
    ignite(game, [{ x: 1, y: 1 }, { x: 2, y: 1 }], 120);

    const state = stateOf(game, 1);

    expect(state.explosions).toEqual([{ bombId: 'fire', cells: [{ x: 1, y: 1 }, { x: 2, y: 1 }] }]);
    expect(state.bonuses).toEqual([]);
  });

  it('renvoie des copies des explosions', () => {
    const game = openGame();
    ignite(game, [{ x: 1, y: 1 }]);

    const state = stateOf(game, 1);
    state.explosions[0].bombId = 'faux';
    state.explosions.push({ bombId: 'autre', cells: [] });

    expect(game.explosions).toEqual([{ bombId: 'fire', cells: [{ x: 1, y: 1 }], remaining: EXPLOSION_DURATION }]);
  });

  it('produit le contenu de server:state d’une partie sans bombe', () => {
    const game = fullGame();

    expect(stateOf(game, 3)).toEqual({
      tick: 3,
      grid: game.grid,
      players: game.players,
      bombs: [],
      explosions: [],
      bonuses: [],
    });
  });
});

describe('winnerOf', () => {
  it('continue tant que deux joueurs sont vivants', () => {
    expect(winnerOf(fullGame())).toEqual({ over: false, winnerId: null });
  });

  it('désigne le dernier joueur vivant', () => {
    const game = fullGame();
    game.players[0].alive = false;

    expect(winnerOf(game)).toEqual({ over: true, winnerId: 'b' });
  });

  it('termine sur une égalité quand plus personne n’est vivant', () => {
    const game = fullGame();
    game.players.forEach((player) => {
      player.alive = false;
    });

    expect(winnerOf(game)).toEqual({ over: true, winnerId: null });
  });
});
