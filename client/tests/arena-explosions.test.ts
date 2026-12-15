import { describe, expect, it } from 'vitest';
import { Sprite } from 'pixi.js';
import { createArenaScene } from '../src/arena/scene';
import { arenaSnapshot } from './fixtures/arena';
import { testTextures } from './fixtures/textures';

describe('Explosions observées', () => {
  it('affiche exactement les cellules, même irrégulières, sans interpréter murs ou portée', () => {
    const scene = createArenaScene('jay', testTextures);
    const state = { ...arenaSnapshot(), explosions: [{ bombId: 'b1', cells: [{ x: 0, y: 0 }, { x: 5, y: 3 }, { x: 4, y: 7 }] }] };
    const original = JSON.stringify(state);
    scene.setSnapshot(state);
    const flames = scene.root.getChildByLabel('explosions')!;
    expect(flames.children).toHaveLength(3);
    const cell = scene.root.getChildByLabel('explosion:b1:5:3', true) as Sprite;
    expect(cell.texture).toBe(testTextures.explosion);
    expect({ x: cell.x, y: cell.y, width: cell.width, height: cell.height }).toEqual({ x: 352, y: 224, width: 64, height: 64 });
    expect(scene.root.getChildByLabel('explosion:b1:1:0', true)).toBeNull();
    expect(JSON.stringify(state)).toBe(original);
    scene.destroy();
  });
  it('réutilise une cellule répétée sans la dupliquer, même dans la liste reçue', () => {
    const scene = createArenaScene('jay', testTextures);
    const state = { ...arenaSnapshot(), explosions: [{ bombId: 'b1', cells: [{ x: 2, y: 1 }, { x: 2, y: 1 }] }] };
    scene.setSnapshot(state);
    const first = scene.root.getChildByLabel('explosion:b1:2:1', true)!;
    scene.setSnapshot(state);
    expect(scene.root.getChildByLabel('explosion:b1:2:1', true)).toBe(first);
    expect(scene.root.getChildByLabel('explosions')!.children).toHaveLength(1);
    scene.destroy();
  });
  it('retire une explosion sans effacer celle d’une autre bombe sur la même case', () => {
    const scene = createArenaScene('jay', testTextures);
    const base = arenaSnapshot(); const cells = [{ x: 2, y: 1 }];
    scene.setSnapshot({ ...base, explosions: [{ bombId: 'a', cells }, { bombId: 'b', cells }] });
    const a = scene.root.getChildByLabel('explosion:a:2:1', true)!;
    const b = scene.root.getChildByLabel('explosion:b:2:1', true)!;
    scene.setSnapshot({ ...base, explosions: [{ bombId: 'b', cells }] });
    expect(a.destroyed).toBe(true);
    expect(scene.root.getChildByLabel('explosion:b:2:1', true)).toBe(b);
    scene.setSnapshot(base);
    expect(b.destroyed).toBe(true);
    expect(scene.root.getChildByLabel('explosions')!.children).toHaveLength(0);
    scene.destroy();
  });
  it('place les flammes au-dessus des bombes et sous les joueurs, puis nettoie et réaffiche', () => {
    const scene = createArenaScene('jay', testTextures);
    const state = { ...arenaSnapshot(), explosions: [{ bombId: 'b1', cells: [{ x: 1, y: 1 }] }] };
    scene.setSnapshot(state);
    const bombLayer = scene.root.getChildByLabel('bombs')!;
    const flames = scene.root.getChildByLabel('explosions')!;
    const playerLayer = scene.root.getChildByLabel('players')!;
    expect(scene.root.getChildIndex(bombLayer)).toBeLessThan(scene.root.getChildIndex(flames));
    expect(scene.root.getChildIndex(flames)).toBeLessThan(scene.root.getChildIndex(playerLayer));
    const first = flames.children[0];
    scene.resize(400, 800);
    expect(scene.root.scale.x).toBeGreaterThan(0);
    scene.clear(); expect(first.destroyed).toBe(true);
    scene.setSnapshot(state); expect(flames.children).toHaveLength(1);
    scene.destroy(); scene.destroy();
    expect(flames.destroyed).toBe(true);
    expect(testTextures.explosion.destroyed).toBe(false);
  });
});
