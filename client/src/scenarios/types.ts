import type { ErrorPayload, LobbyPayload, OverPayload, StartPayload, StatePayload, WelcomePayload } from '../../../shared/index.js';

/** Noms internes de données ; aucun nouvel événement réseau n'est défini ici. */
export interface ScenarioPayloads {
  welcome: WelcomePayload;
  lobby: LobbyPayload;
  start: StartPayload;
  state: StatePayload;
  over: OverPayload;
  error: ErrorPayload;
}

export type ScenarioStep = {
  [Kind in keyof ScenarioPayloads]: { kind: Kind; label: string; payload: ScenarioPayloads[Kind] }
}[keyof ScenarioPayloads] | { kind: 'disconnect'; label: string };

export interface ArenaScenario {
  id: string;
  label: string;
  localPlayerId: string;
  steps: ScenarioStep[];
}
