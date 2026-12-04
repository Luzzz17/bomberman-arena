// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadArenaTextures } from '../src/arena/textures';

/** La frontière du décodage PNG est remplacée ; sources et textures PixiJS sont réelles. */
function imageBoundary(automatic = true, effectsHeight = 1400) {
  const images: HTMLImageElement[] = [];
  const create = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    const node = create(tag);
    if (tag === 'img') {
      const image = node as HTMLImageElement;
      Object.defineProperties(image, { naturalWidth: { value: 1400 }, naturalHeight: { value: images.length === 2 ? effectsHeight : 1400 } });
      images.push(image);
      if (automatic) queueMicrotask(() => image.dispatchEvent(new Event('load')));
    }
    return node;
  }) as typeof document.createElement);
  return images;
}
afterEach(() => vi.restoreAllMocks());

describe('Chargement des images de l’arène', () => {
  it('résout les URLs locales et possède ses textures et leurs deux sources', async () => {
    const images = imageBoundary();
    const first = await loadArenaTextures(document); const second = await loadArenaTextures(document);
    expect(images[0].src).toBe(new URL('assets/arena-floor.png', document.baseURI).href);
    expect(images[1].src).toBe(new URL('assets/arena-atlas.png', document.baseURI).href);
    expect(first.textures.player1.source).toBe(first.textures.bomb.source);
    expect(first.textures.floor.source).not.toBe(first.textures.bomb.source);
    expect(first.textures.bomb.source).not.toBe(second.textures.bomb.source);
    const source = first.textures.bomb.source;
    first.destroy(); first.destroy();
    expect(first.textures.bomb.destroyed).toBe(true); expect(source.destroyed).toBe(true);
    expect(second.textures.bomb.destroyed).toBe(false); second.destroy();
  });
  it('charge les effets sur une source indépendante, libérée avec les deux sources existantes', async () => {
    const images = imageBoundary();
    const resources = await loadArenaTextures(document);
    expect(images).toHaveLength(3);
    expect(images[2].src).toBe(new URL('assets/arena-effects.png', document.baseURI).href);
    const { textures } = resources;
    expect(textures.explosion.source).toBe(textures.bonusBomb.source);
    expect(textures.explosion.source).toBe(textures.bonusFire.source);
    expect(textures.explosion.source).toBe(textures.bonusSpeed.source);
    expect(textures.explosion.source).not.toBe(textures.floor.source);
    expect(textures.explosion.source).not.toBe(textures.bomb.source);
    const sources = [textures.floor.source, textures.bomb.source, textures.explosion.source];
    resources.destroy(); resources.destroy();
    expect(sources.every((source) => source.destroyed)).toBe(true);
  });
  it('refuse une planche rectangulaire et libère les images chargées', async () => {
    const images = imageBoundary(true, 1000);
    await expect(loadArenaTextures(document)).rejects.toThrow('Dimensions');
    expect(images).toHaveLength(3);
    expect(images.every((image) => !image.hasAttribute('src'))).toBe(true);
  });
  it('propage une erreur de la nouvelle planche et retire les images déjà chargées', async () => {
    const images = imageBoundary(false); const pending = loadArenaTextures(document);
    const assertion = expect(pending).rejects.toThrow('arena-effects.png');
    images[0].dispatchEvent(new Event('load'));
    await vi.waitFor(() => expect(images).toHaveLength(2));
    images[1].dispatchEvent(new Event('load'));
    await vi.waitFor(() => expect(images).toHaveLength(3));
    images[2].dispatchEvent(new Event('error')); await assertion;
    expect(images.every((image) => !image.hasAttribute('src'))).toBe(true);
  });
  it('annule aussi pendant le chargement des effets et ignore leur arrivée tardive', async () => {
    const images = imageBoundary(false); const controller = new AbortController();
    const pending = loadArenaTextures(document, controller.signal);
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    images[0].dispatchEvent(new Event('load'));
    await vi.waitFor(() => expect(images).toHaveLength(2));
    images[1].dispatchEvent(new Event('load'));
    await vi.waitFor(() => expect(images).toHaveLength(3));
    controller.abort(); await assertion;
    expect(images).toHaveLength(3);
    expect(images.every((image) => !image.hasAttribute('src'))).toBe(true);
    images[2].dispatchEvent(new Event('load'));
  });
  it('propage une erreur image après le chargement du fond', async () => {
    const images = imageBoundary(false); const pending = loadArenaTextures(document);
    const assertion = expect(pending).rejects.toThrow('arena-atlas.png');
    images[0].dispatchEvent(new Event('load'));
    await vi.waitFor(() => expect(images).toHaveLength(2));
    images[1].dispatchEvent(new Event('error')); await assertion;
    expect(images[1].getAttribute('src')).toBeNull();
  });
  it('annule le chargement sans attendre le décodage et ignore un événement tardif', async () => {
    const images = imageBoundary(false); const controller = new AbortController();
    const pending = loadArenaTextures(document, controller.signal);
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort(); await assertion;
    expect(images).toHaveLength(1); expect(images[0].getAttribute('src')).toBeNull();
    images[0].dispatchEvent(new Event('load')); expect(images).toHaveLength(1);
  });
  it('ne crée aucune image si le montage est déjà annulé', async () => {
    const images = imageBoundary(); const controller = new AbortController(); controller.abort();
    await expect(loadArenaTextures(document, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(images).toHaveLength(0);
  });
});
