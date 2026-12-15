import { describe, expect, it } from 'vitest';
import { BONUS_TYPES, CELL, MAP_HEIGHT, MAP_WIDTH, PROTOCOL_VERSION } from '../../shared/index.js';
import { createScenario, SCENARIOS } from '../src/scenarios';
import { validateStartPayload, validateStatePayload } from '../src/game/validator';

describe('Scénarios communs sans moteur', () => {
  it.each(SCENARIOS)('fournit les observations complètes et valides de $id', ({ id }) => {
    const scenario = createScenario(id);
    expect(scenario.id).toBe(id);
    expect(scenario.label.length).toBeGreaterThan(0);
    expect(scenario.steps[0]).toMatchObject({ kind: 'welcome', payload: { id: scenario.localPlayerId, protocolVersion: PROTOCOL_VERSION } });
    let lastTick = -1;
    for (const step of scenario.steps) {
      expect(step.label.length).toBeGreaterThan(0);
      if (step.kind === 'start') expect(validateStartPayload(step.payload)).not.toBeNull();
      if (step.kind === 'state') {
        const state = step.payload;
        expect(validateStatePayload(state)).not.toBeNull();
        expect(state.tick).toBeGreaterThan(lastTick); lastTick = state.tick;
        expect(state.grid).toHaveLength(MAP_HEIGHT);
        expect(state.grid.every((row) => row.length === MAP_WIDTH)).toBe(true);
        for (const p of state.players) expect(p).toEqual(expect.objectContaining({ maxBombs: expect.any(Number), range: expect.any(Number), speed: expect.any(Number) }));
        for (const b of state.bombs) expect(b).toEqual(expect.objectContaining({ ownerId: expect.any(String), range: expect.any(Number), explodesIn: expect.any(Number) }));
        for (const e of state.explosions) for (const c of e.cells) {
          expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x).toBeLessThan(MAP_WIDTH);
          expect(c.y).toBeGreaterThanOrEqual(0); expect(c.y).toBeLessThan(MAP_HEIGHT);
        }
        for (const b of state.bonuses) expect(BONUS_TYPES).toContain(b.type);
      }
      if (step.kind === 'disconnect') expect(step).not.toHaveProperty('payload');
    }
  });
  it('retourne des objets indépendants entre appels et entre étapes', () => {
    const first = createScenario('explosion'); const second = createScenario('explosion');
    const states = first.steps.filter((s) => s.kind === 'state');
    const last = JSON.stringify(states.at(-1));
    const original = JSON.stringify(second);
    states[0].payload.grid[1][1] = CELL.BRICK;
    states[0].payload.players[0].pseudo = 'Modifié';
    states[0].payload.bombs.length = 0;
    expect(JSON.stringify(second)).toBe(original);
    expect(JSON.stringify(states.at(-1))).toBe(last);
    expect(createScenario('explosion')).toEqual(second);
  });
  it('contient une bombe, une destruction avec cellules explicites, puis le retrait des flammes', () => {
    const states = createScenario('explosion').steps.filter((s) => s.kind === 'state').map((s) => s.payload);
    expect(states[0].bombs).toHaveLength(1);
    expect(states[0].grid[3][5]).toBe(CELL.BRICK);
    expect(states[1].bombs).toHaveLength(0);
    expect(states[1].grid[3][5]).toBe(CELL.EMPTY);
    expect(states[1].explosions[0].cells).toContainEqual({ x: 5, y: 3 });
    expect(states[2].explosions).toEqual([]);
  });
  it('montre les trois bonus puis leur collecte dans les observations', () => {
    const states = createScenario('bonuses').steps.filter((s) => s.kind === 'state').map((s) => s.payload);
    expect(states[0].bonuses.map((b) => b.type)).toEqual(BONUS_TYPES);
    expect(states[1].bonuses).toHaveLength(2);
    expect(states[1].players[0].range).toBeGreaterThan(states[0].players[0].range);
    expect(states.at(-1)!.bonuses).toEqual([]);
  });
  it.each(['local-elimination', 'remote-elimination'] as const)('garde plusieurs joueurs vivants dans $id', (id) => {
    const scenario = createScenario(id);
    const state = scenario.steps.filter((s) => s.kind === 'state').at(-1)!.payload;
    expect(state.players.filter((p) => p.alive).length).toBeGreaterThanOrEqual(2);
    expect(state.players.find((p) => p.id === scenario.localPlayerId)!.alive).toBe(id !== 'local-elimination');
    expect(scenario.steps.some((s) => s.kind === 'over')).toBe(false);
  });
  it('fournit victoire et défaite pour le même résultat, et une égalité distincte', () => {
    const victory = createScenario('victory'); const defeat = createScenario('defeat');
    const v = victory.steps.find((s) => s.kind === 'over')!;
    const d = defeat.steps.find((s) => s.kind === 'over')!;
    expect(v.payload).toEqual(d.payload);
    expect(v.payload.winnerId).toBe(victory.localPlayerId);
    expect(d.payload.winnerId).not.toBe(defeat.localPlayerId);
    expect(createScenario('draw').steps.find((s) => s.kind === 'over')!.payload.winnerId).toBeNull();
  });
  it('sépare une erreur valide et une déconnexion des observations de partie', () => {
    const scenario = createScenario('interruption');
    expect(scenario.steps.some((s) => s.kind === 'error')).toBe(true);
    expect(scenario.steps.at(-1)).toMatchObject({ kind: 'disconnect' });
  });
});
