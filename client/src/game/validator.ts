import { BONUS_TYPES, CELL, GAME_SETTINGS, MAP_HEIGHT, MAP_WIDTH } from '../../../shared/index.js';
import type {
  ErrorPayload,
  GamePlayer,
  LobbyPayload,
  OverPayload,
  StartPayload,
  StatePayload,
} from '../../../shared/index.js';

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null;
}
function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}
function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
function isCoordinate(x: unknown, y: unknown): boolean {
  return isInteger(x) && x >= 0 && x < MAP_WIDTH && isInteger(y) && y >= 0 && y < MAP_HEIGHT;
}
function isSlot(value: unknown): value is number {
  return isInteger(value) && value >= 1 && value <= GAME_SETTINGS.MAX_PLAYERS;
}
/** Vrai si la valeur est absente de `seen`, puis la mémorise ; sert à détecter les doublons. */
function isNew<T>(seen: Set<T>, value: T): boolean {
  if (seen.has(value)) return false;
  seen.add(value);
  return true;
}

function isValidGrid(grid: unknown): boolean {
  if (!Array.isArray(grid) || grid.length !== MAP_HEIGHT) return false;
  const validCells = new Set<number>([CELL.EMPTY, CELL.WALL, CELL.BRICK]);
  return grid.every((row) =>
    Array.isArray(row) && row.length === MAP_WIDTH && row.every((cell) => isInteger(cell) && validCells.has(cell)));
}

function isValidPlayer(p: unknown): p is GamePlayer {
  return isRecord(p) &&
    isNonEmptyString(p.id) &&
    typeof p.pseudo === 'string' &&
    isSlot(p.slot) &&
    isCoordinate(p.x, p.y) &&
    typeof p.alive === 'boolean' &&
    // Les statistiques sont des entiers positifs ; leurs bornes de gameplay appartiennent au serveur.
    [p.maxBombs, p.range, p.speed].every((stat) => isInteger(stat) && stat >= 0);
}

function validPlayers(players: unknown): players is GamePlayer[] {
  if (!Array.isArray(players) || !players.every(isValidPlayer)) return false;
  const ids = new Set<string>();
  const slots = new Set<number>();
  return players.every((p) => isNew(ids, p.id) && isNew(slots, p.slot));
}

function validBombs(bombs: unknown): boolean {
  if (!Array.isArray(bombs)) return false;
  const ids = new Set<string>();
  return bombs.every((b) =>
    isRecord(b) &&
    isNonEmptyString(b.id) && isNew(ids, b.id) &&
    isNonEmptyString(b.ownerId) &&
    isCoordinate(b.x, b.y) &&
    isInteger(b.range) && b.range >= 1 &&
    // Durée restante en ms : le serveur l'envoie décrémentée à chaque tick, donc décimale (ex. 2948.2).
    typeof b.explodesIn === 'number' && Number.isFinite(b.explodesIn) && b.explodesIn >= 0);
}

function validExplosions(explosions: unknown): boolean {
  return Array.isArray(explosions) && explosions.every((e) =>
    isRecord(e) &&
    isNonEmptyString(e.bombId) &&
    Array.isArray(e.cells) &&
    e.cells.every((c) => isRecord(c) && isCoordinate(c.x, c.y)));
}

function validBonuses(bonuses: unknown): boolean {
  return Array.isArray(bonuses) && bonuses.every((b) =>
    isRecord(b) && isCoordinate(b.x, b.y) && (BONUS_TYPES as readonly unknown[]).includes(b.type));
}

export function validateStartPayload(payload: unknown): StartPayload | null {
  if (!isRecord(payload) || !isValidGrid(payload.grid) || !validPlayers(payload.players)) return null;
  return payload as unknown as StartPayload;
}

export function validateStatePayload(payload: unknown): StatePayload | null {
  if (!isRecord(payload)) return null;
  if (!isInteger(payload.tick) || payload.tick < 0) return null;
  if (!isValidGrid(payload.grid) || !validPlayers(payload.players)) return null;
  // Les listes d'effets sont requises par le protocole, même vides.
  if (!validBombs(payload.bombs) || !validExplosions(payload.explosions) || !validBonuses(payload.bonuses)) return null;
  return payload as unknown as StatePayload;
}

/** Un `winnerId` absent ou invalide ne doit jamais devenir une fausse égalité. */
export function validateOverPayload(payload: unknown): OverPayload | null {
  if (!isRecord(payload) || !('winnerId' in payload)) return null;
  if (payload.winnerId !== null && !isNonEmptyString(payload.winnerId)) return null;
  return { winnerId: payload.winnerId };
}

export function validateLobbyPayload(payload: unknown): LobbyPayload | null {
  if (!isRecord(payload) || !Array.isArray(payload.players)) return null;
  const ids = new Set<string>();
  const slots = new Set<number>();
  const playersOk = payload.players.every((p) =>
    isRecord(p) && isNonEmptyString(p.id) && isNew(ids, p.id) &&
    typeof p.pseudo === 'string' &&
    isSlot(p.slot) && isNew(slots, p.slot) &&
    typeof p.ready === 'boolean');
  if (!playersOk) return null;
  if (!isInteger(payload.minPlayers) || !isInteger(payload.maxPlayers) || typeof payload.canStart !== 'boolean') return null;
  return payload as unknown as LobbyPayload;
}

export function validateErrorPayload(payload: unknown): ErrorPayload | null {
  if (!isRecord(payload) || !isNonEmptyString(payload.code) || !isNonEmptyString(payload.message)) return null;
  return { code: payload.code, message: payload.message };
}
