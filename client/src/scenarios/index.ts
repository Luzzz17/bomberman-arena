import { ERROR_CODES, GAME_SETTINGS, PROTOCOL_VERSION } from '../../../shared/index.js';
import type { LobbyPayload, StatePayload } from '../../../shared/index.js';
import type { ArenaScenario, ScenarioStep } from './types';
export type { ArenaScenario, ScenarioPayloads, ScenarioStep } from './types';

export const SCENARIOS = [
  { id: 'lobby', label: 'Attente et démarrage' },
  { id: 'explosion', label: 'Bombe, explosion et destruction' },
  { id: 'bonuses', label: 'Les trois bonus et leur retrait' },
  { id: 'local-elimination', label: 'Élimination locale' },
  { id: 'remote-elimination', label: 'Élimination distante' },
  { id: 'victory', label: 'Victoire locale' },
  { id: 'defeat', label: 'Défaite locale' },
  { id: 'draw', label: 'Égalité' },
  { id: 'interruption', label: 'Erreur et déconnexion' },
] as const;
export type ScenarioId = typeof SCENARIOS[number]['id'];

// Plateau fixe de démonstration : il ne provient pas du moteur du serveur.
const grid = [
  '1111111111111', '1000000000001', '1010101010101', '1000020000001',
  '1010101010101', '1002000200001', '1010101010101', '1000000002001',
  '1010101010101', '1000000000001', '1111111111111',
].map((row) => [...row].map(Number));
const players = [
  { id: 'p1', pseudo: 'Jay', slot: 1, x: 1, y: 1, alive: true, maxBombs: 1, range: 2, speed: 1 },
  { id: 'p2', pseudo: 'Milo', slot: 2, x: 11, y: 1, alive: true, maxBombs: 1, range: 2, speed: 1 },
  { id: 'p3', pseudo: 'Luna', slot: 3, x: 1, y: 9, alive: true, maxBombs: 1, range: 2, speed: 1 },
  { id: 'p4', pseudo: 'Nino', slot: 4, x: 11, y: 9, alive: true, maxBombs: 1, range: 2, speed: 1 },
];

/** Assemble des observations explicites ; cette fonction n'applique aucune règle de jeu. */
function state(tick: number, observation: Partial<StatePayload> = {}): StatePayload {
  return { tick, grid, players, bombs: [], explosions: [], bonuses: [], ...observation };
}
function lobby(ready: boolean, waiting = false): LobbyPayload {
  return {
    players: (waiting ? players.slice(0, 1) : players).map(({ id, pseudo, slot }) => ({ id, pseudo, slot, ready })),
    minPlayers: GAME_SETTINGS.MIN_PLAYERS, maxPlayers: GAME_SETTINGS.MAX_PLAYERS,
    canStart: ready && !waiting,
  };
}
function observed(label: string, payload: StatePayload): ScenarioStep { return { kind: 'state', label, payload }; }

/** Retourne des données indépendantes par appel et par étape, sans horloge ni effets de bord. */
export function createScenario(id: ScenarioId): ArenaScenario {
  const description = SCENARIOS.find((scenario) => scenario.id === id);
  if (!description) throw new Error(`Scénario inconnu : ${id}`);
  const localPlayerId = id === 'defeat' ? 'p2' : 'p1';
  const steps: ScenarioStep[] = [
    { kind: 'welcome', label: 'Connexion', payload: { id: localPlayerId, protocolVersion: PROTOCOL_VERSION } },
    { kind: 'lobby', label: 'En attente des joueurs', payload: lobby(false, true) },
  ];
  if (id === 'interruption') {
    steps.push(
      { kind: 'error', label: 'Pseudo refusé', payload: { code: ERROR_CODES.PSEUDO_TAKEN, message: 'Ce pseudo est déjà utilisé.' } },
      { kind: 'disconnect', label: 'Connexion interrompue' },
    );
  } else {
    steps.push(
      { kind: 'lobby', label: 'Quatre joueurs inscrits', payload: lobby(false) },
      { kind: 'lobby', label: 'Tous prêts', payload: lobby(true) },
      { kind: 'start', label: 'Début de partie', payload: { grid, players } },
    );
    switch (id) {
      case 'lobby':
        steps.push(observed('Positions de départ', state(0)));
        break;
      case 'explosion': {
        const cleared = structuredClone(grid); cleared[3][5] = 0; cleared[5][3] = 0;
        steps.push(
          observed('Bombe posée', state(10, {
            players: players.map((p) => p.id === 'p1' ? { ...p, x: 3, y: 3 } : p),
            bombs: [{ id: 'b1', ownerId: 'p1', x: 3, y: 3, range: 2, explodesIn: 3000 }],
          })),
          observed('Explosion et caisses détruites', state(70, { grid: cleared, explosions: [{ bombId: 'b1', cells: [
            { x: 3, y: 3 }, { x: 2, y: 3 }, { x: 1, y: 3 }, { x: 4, y: 3 }, { x: 5, y: 3 },
            { x: 3, y: 2 }, { x: 3, y: 1 }, { x: 3, y: 4 }, { x: 3, y: 5 },
          ] }] })),
          observed('Flammes retirées', state(80, { grid: cleared })),
        );
        break;
      }
      case 'bonuses': {
        const cleared = structuredClone(grid); cleared[3][5] = 0;
        steps.push(
          observed('Trois bonus apparus', state(10, { grid: cleared, bonuses: [
            { x: 3, y: 3, type: 'bomb' }, { x: 5, y: 3, type: 'fire' }, { x: 7, y: 3, type: 'speed' },
          ] })),
          observed('Bonus portée collecté', state(30, { grid: cleared,
            players: players.map((p) => p.id === 'p1' ? { ...p, x: 5, y: 3, range: 3 } : p),
            bonuses: [{ x: 3, y: 3, type: 'bomb' }, { x: 7, y: 3, type: 'speed' }],
          })),
          observed('Bonus retirés', state(60, { grid: cleared,
            players: players.map((p) => p.id === 'p1' ? { ...p, x: 7, y: 3, maxBombs: 2, range: 3, speed: 2 } : p),
          })),
        );
        break;
      }
      case 'local-elimination':
      case 'remote-elimination': {
        const eliminatedId = id === 'local-elimination' ? localPlayerId : 'p4';
        steps.push(observed('Positions de départ', state(0)), observed(description.label, state(20, {
          players: players.map((p) => ({ ...p, alive: p.id !== eliminatedId })),
        })));
        break;
      }
      case 'victory':
      case 'defeat':
      case 'draw': {
        const winnerId = id === 'draw' ? null : 'p1';
        steps.push(
          observed('Positions de départ', state(0)),
          observed('Dernier état de partie', state(100, { players: players.map((p) => ({ ...p, alive: p.id === winnerId })) })),
          { kind: 'over', label: description.label, payload: { winnerId } },
          { kind: 'lobby', label: 'Retour au lobby, préparation réinitialisée', payload: lobby(false) },
        );
        break;
      }
    }
  }
  // Cloner chaque étape séparément évite aussi les références communes entre snapshots.
  return { id, label: description.label, localPlayerId, steps: steps.map((step) => structuredClone(step)) };
}
