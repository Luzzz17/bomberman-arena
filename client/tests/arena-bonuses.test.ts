import { describe, expect, it } from 'vitest';
import { Sprite } from 'pixi.js';
import { CELL } from '../../shared/index.js';
import { createArenaScene } from '../src/arena/scene';
import { arenaSnapshot } from './fixtures/arena';
import { testTextures } from './fixtures/textures';

describe('Bonus et transitions observés', () => {
  it('affiche les trois types avec les textures attendues, sous les bombes et les flammes', () => {
    const scene = createArenaScene('jay', testTextures);
    const bonuses = [{ x: 1, y: 3, type: 'bomb' }, { x: 3, y: 3, type: 'fire' }, { x: 5, y: 3, type: 'speed' }] as const;
    const state = { ...arenaSnapshot(), bonuses: bonuses.map((b) => ({ ...b })) };
    const original = JSON.stringify(state); scene.setSnapshot(state);
    for (const [index, texture] of [testTextures.bonusBomb, testTextures.bonusFire, testTextures.bonusSpeed].entries()) {
      const bonus = scene.root.getChildByLabel(`bonus:${1 + index * 2}:3`, true) as Sprite;
      expect(bonus.texture).toBe(texture);
      expect({ x: bonus.x, y: bonus.y, width: bonus.width, height: bonus.height }).toEqual({ x: (1.5 + index * 2) * 64, y: 224, width: 44, height: 44 });
    }
    expect(scene.root.getChildIndex(scene.root.getChildByLabel('bonuses')!)).toBeLessThan(scene.root.getChildIndex(scene.root.getChildByLabel('bombs')!));
    expect(JSON.stringify(state)).toBe(original); scene.destroy();
  });
  it('réutilise un bonus par coordonnée, change son type puis retire les absents', () => {
    const scene = createArenaScene('jay', testTextures); const base = arenaSnapshot();
    scene.setSnapshot({ ...base, bonuses: [{ x: 3, y: 3, type: 'bomb' }] });
    const bonus = scene.root.getChildByLabel('bonus:3:3', true) as Sprite;
    scene.setSnapshot({ ...base, bonuses: [{ x: 3, y: 3, type: 'speed' }] });
    expect(scene.root.getChildByLabel('bonus:3:3', true)).toBe(bonus);
    expect(bonus.texture).toBe(testTextures.bonusSpeed);
    scene.setSnapshot({ ...base, bonuses: [{ x: 4, y: 3, type: 'speed' }] });
    expect(bonus.destroyed).toBe(true);
    const moved = scene.root.getChildByLabel('bonus:4:3', true)!;
    scene.setSnapshot(base); expect(moved.destroyed).toBe(true);
    expect(scene.root.getChildByLabel('bonuses')!.children).toHaveLength(0);
    scene.destroy();
  });
  it('affiche simultanément caisse détruite, bombe retirée, élimination et bonus reçu sans changer les statistiques', () => {
    const scene = createArenaScene('jay', testTextures); const before = arenaSnapshot();
    before.grid[1][3] = CELL.BRICK; scene.setSnapshot(before);
    const crate = scene.root.getChildByLabel('cell:3:1', true)!;
    const bomb = scene.root.getChildByLabel('bomb:b1', true)!;
    const player = scene.root.getChildByLabel('player:jay', true)!;
    const after = structuredClone(before);
    after.grid[1][3] = CELL.EMPTY; after.bombs = []; after.players[0].alive = false;
    after.explosions = [{ bombId: 'b1', cells: [{ x: 1, y: 1 }, { x: 3, y: 1 }] }];
    after.bonuses = [{ x: 3, y: 1, type: 'fire' }];
    const original = JSON.stringify(after); scene.setSnapshot(after);
    expect(crate.destroyed && bomb.destroyed && player.destroyed).toBe(true);
    expect(scene.root.getChildByLabel('bonus:3:1', true)).not.toBeNull();
    expect(JSON.stringify(after)).toBe(original);
    scene.clear(); scene.setSnapshot(before);
    expect(scene.root.getChildByLabel('bonuses')!.children).toHaveLength(0);
    expect(scene.root.getChildByLabel('explosions')!.children).toHaveLength(0);
    expect(scene.root.getChildByLabel('player:jay', true)).not.toBeNull();
    scene.destroy();
  });
  it('ne déduit pas une élimination ou une collecte de la présence d’une flamme', () => {
    const scene = createArenaScene('jay', testTextures); const base = arenaSnapshot();
    scene.setSnapshot({ ...base, bonuses: [{ x: 1, y: 1, type: 'bomb' }], explosions: [{ bombId: 'b1', cells: [{ x: 1, y: 1 }] }] });
    expect(scene.root.getChildByLabel('player:jay', true)).not.toBeNull();
    expect(scene.root.getChildByLabel('bonus:1:1', true)).not.toBeNull();
    scene.clear(); expect(scene.root.getChildByLabel('bonuses')!.children).toHaveLength(0);
    scene.destroy(); scene.destroy();
    expect(testTextures.bonusBomb.destroyed).toBe(false);
  });
});
