import type { StatePayload } from '../../../shared/index.js';

/** Observation validée par l'appelant ; le rendu ne consomme aucune intention. */
// START et les anciens aperçus n'ont pas de listes d'effets ; leur absence vaut une liste vide.
export type ArenaSnapshot = Pick<StatePayload, 'grid' | 'players' | 'bombs'> &
  Partial<Pick<StatePayload, 'explosions' | 'bonuses'>>;
