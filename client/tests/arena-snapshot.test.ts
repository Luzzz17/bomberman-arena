import { describe, expect, expectTypeOf, it } from 'vitest';
import type { StatePayload } from '../../shared/index.js';
import type { ArenaSnapshot } from '../src/arena/types';
import { createArenaScene } from '../src/arena/scene';
import { arenaSnapshot } from './fixtures/arena';
import { testTextures } from './fixtures/textures';

describe('Compatibilité des observations du rendu', () => {
  it('accepte les états complets et les observations de démarrage sans effets', () => {
    const legacy: ArenaSnapshot = arenaSnapshot();
    const complete: ArenaSnapshot = { ...legacy, explosions: [], bonuses: [] };
    expectTypeOf(complete.explosions).toEqualTypeOf<StatePayload['explosions'] | undefined>();
    expectTypeOf(complete.bonuses).toEqualTypeOf<StatePayload['bonuses'] | undefined>();
    const scene = createArenaScene('jay', testTextures);
    scene.setSnapshot(complete);
    const player = scene.root.getChildByLabel('player:jay', true)!;
    scene.setSnapshot(legacy);
    expect(scene.root.getChildByLabel('player:jay', true)).toBe(player);
    expect(legacy).not.toHaveProperty('explosions');
    expect(legacy).not.toHaveProperty('bonuses');
    scene.destroy();
  });
});
