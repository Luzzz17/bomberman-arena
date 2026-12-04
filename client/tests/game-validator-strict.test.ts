import { describe, expect, it } from 'vitest';
import { CELL, MAP_HEIGHT, MAP_WIDTH } from '../../shared/index.js';
import {
  validateErrorPayload,
  validateLobbyPayload,
  validateOverPayload,
  validateStartPayload,
  validateStatePayload,
} from '../src/game/validator';

const grid = () => Array.from({ length: MAP_HEIGHT }, () => Array(MAP_WIDTH).fill(CELL.EMPTY));
const player = (over: Record<string, unknown> = {}) => ({
  id: 'p1', pseudo: 'Jay', slot: 1, x: 1, y: 1, alive: true, maxBombs: 1, range: 2, speed: 1, ...over,
});
const state = (over: Record<string, unknown> = {}) => ({
  tick: 1, grid: grid(), players: [player()], bombs: [], explosions: [], bonuses: [], ...over,
});

describe('joueurs', () => {
  it.each([
    ['maxBombs absent', { maxBombs: undefined }],
    ['range décimale', { range: 1.5 }],
    ['speed négative', { speed: -1 }],
    ['pseudo absent', { pseudo: undefined }],
    ['alive non booléen', { alive: 'oui' }],
  ])('rejette un joueur incomplet (%s)', (_name, over) => {
    expect(validateStartPayload({ grid: grid(), players: [player(over)] })).toBeNull();
    expect(validateStatePayload(state({ players: [player(over)] }))).toBeNull();
  });

  it('rejette deux joueurs sur le même slot', () => {
    expect(validateStartPayload({ grid: grid(), players: [player(), player({ id: 'p2' })] })).toBeNull();
  });
});

describe('bombes', () => {
  const bomb = (over: Record<string, unknown> = {}) => ({ id: 'b1', ownerId: 'p1', x: 2, y: 2, range: 2, explodesIn: 3000, ...over });

  it('accepte une bombe complète', () => {
    expect(validateStatePayload(state({ bombs: [bomb()] }))).not.toBeNull();
  });

  // Régression trouvée avec le vrai backend : explodesIn y est décimal (2948.204209).
  it('accepte une durée de mèche décimale envoyée par le serveur', () => {
    expect(validateStatePayload(state({ bombs: [bomb({ explodesIn: 2948.204209 })] }))).not.toBeNull();
  });

  it.each([
    ['ownerId absent', { ownerId: undefined }],
    ['range absente', { range: undefined }],
    ['explodesIn absent', { explodesIn: undefined }],
    ['explodesIn négatif', { explodesIn: -1 }],
    ['explodesIn non fini', { explodesIn: Number.POSITIVE_INFINITY }],
    ['explodesIn texte', { explodesIn: '3000' }],
    ['range nulle', { range: 0 }],
  ])('rejette une bombe incomplète (%s)', (_name, over) => {
    expect(validateStatePayload(state({ bombs: [bomb(over)] }))).toBeNull();
  });
});

describe('explosions et bonus', () => {
  it('exige les deux listes, même vides', () => {
    expect(validateStatePayload(state({ explosions: undefined }))).toBeNull();
    expect(validateStatePayload(state({ bonuses: undefined }))).toBeNull();
  });

  it('accepte des cellules dans la grille', () => {
    const explosions = [{ bombId: 'b1', cells: [{ x: 1, y: 1 }, { x: 2, y: 1 }] }];
    expect(validateStatePayload(state({ explosions }))).not.toBeNull();
  });

  it.each([
    ['cellule hors grille', [{ bombId: 'b1', cells: [{ x: 99, y: 1 }] }]],
    ['cellule décimale', [{ bombId: 'b1', cells: [{ x: 1.5, y: 1 }] }]],
    ['bombId absent', [{ cells: [{ x: 1, y: 1 }] }]],
    ['cells absent', [{ bombId: 'b1' }]],
  ])('rejette une explosion invalide (%s)', (_name, explosions) => {
    expect(validateStatePayload(state({ explosions }))).toBeNull();
  });

  it('accepte les trois types de bonus et rejette les autres', () => {
    const bonuses = ['bomb', 'fire', 'speed'].map((type, i) => ({ x: i + 1, y: 1, type }));
    expect(validateStatePayload(state({ bonuses }))).not.toBeNull();
    expect(validateStatePayload(state({ bonuses: [{ x: 1, y: 1, type: 'laser' }] }))).toBeNull();
    expect(validateStatePayload(state({ bonuses: [{ x: -1, y: 1, type: 'bomb' }] }))).toBeNull();
  });
});

describe('OVER', () => {
  it('distingue un gagnant, une égalité et un message malformé', () => {
    expect(validateOverPayload({ winnerId: 'p1' })).toEqual({ winnerId: 'p1' });
    expect(validateOverPayload({ winnerId: null })).toEqual({ winnerId: null });
    expect(validateOverPayload({})).toBeNull();
    expect(validateOverPayload({ winnerId: '' })).toBeNull();
    expect(validateOverPayload({ winnerId: 3 })).toBeNull();
    expect(validateOverPayload(null)).toBeNull();
  });
});

describe('LOBBY', () => {
  const lobby = (over: Record<string, unknown> = {}) => ({
    players: [{ id: 'p1', pseudo: 'Jay', slot: 1, ready: false }],
    minPlayers: 2, maxPlayers: 4, canStart: false, ...over,
  });

  it('accepte un lobby complet', () => {
    expect(validateLobbyPayload(lobby())).not.toBeNull();
  });

  it.each([
    ['joueurs absents', { players: undefined }],
    ['slot invalide', { players: [{ id: 'p1', pseudo: 'Jay', slot: 9, ready: false }] }],
    ['identité dupliquée', { players: [
      { id: 'p1', pseudo: 'Jay', slot: 1, ready: false },
      { id: 'p1', pseudo: 'Léo', slot: 2, ready: false },
    ] }],
    ['capacité absente', { maxPlayers: undefined }],
    ['canStart non booléen', { canStart: 1 }],
  ])('rejette un lobby invalide (%s)', (_name, over) => {
    expect(validateLobbyPayload(lobby(over))).toBeNull();
  });
});

describe('ERROR', () => {
  it('exige un code et un message non vides', () => {
    expect(validateErrorPayload({ code: 'PSEUDO_TAKEN', message: 'Déjà pris' })).not.toBeNull();
    expect(validateErrorPayload({ code: 'PSEUDO_TAKEN', message: '  ' })).toBeNull();
    expect(validateErrorPayload({ message: 'x' })).toBeNull();
    expect(validateErrorPayload('erreur')).toBeNull();
  });
});
