// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mountArenaPreview } from '../dev/preview';
import type { ArenaView } from '../src/arena/view';
import type { ArenaSnapshot } from '../src/arena/types';

const html = readFileSync('dev/index.html', 'utf8');
const cleanup: (() => void)[] = [];
beforeEach(() => { document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')); });
afterEach(() => { for (const stop of cleanup.splice(0)) stop(); document.body.replaceChildren(); });
function view(): ArenaView {
  return { element: document.createElement('canvas'), setSnapshot: vi.fn(), clear: vi.fn(), focus: vi.fn(), destroy: vi.fn() };
}
it('sélectionne les états communs, vide puis réaffiche les effets sans clavier de jeu', async () => {
  const current = view(); const factory = vi.fn().mockResolvedValue(current);
  cleanup.push(mountArenaPreview(document, factory));
  await vi.waitFor(() => expect(current.setSnapshot).toHaveBeenCalled());
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-frame]'));
  expect(buttons.length).toBeGreaterThanOrEqual(4);
  const explosion = buttons.find((b) => b.textContent?.includes('Explosion'))!;
  explosion.click();
  const snapshot = vi.mocked(current.setSnapshot).mock.calls.at(-1)![0] as ArenaSnapshot;
  expect(snapshot.explosions!.length).toBeGreaterThan(0);
  document.querySelector<HTMLButtonElement>('#stop')!.click();
  expect(current.clear).toHaveBeenCalled();
  expect(explosion.getAttribute('aria-pressed')).toBe('false');
  explosion.click(); expect(explosion.getAttribute('aria-pressed')).toBe('true');
});
it('remonte avec la bonne identité et détruit un montage obsolète résolu tardivement', async () => {
  const oldView = view(); const nextView = view();
  let resolve!: (v: ArenaView) => void;
  const factory = vi.fn().mockImplementationOnce(() => new Promise<ArenaView>((r) => { resolve = r; })).mockResolvedValue(nextView);
  cleanup.push(mountArenaPreview(document, factory));
  const select = document.querySelector<HTMLSelectElement>('#scenario')!;
  select.value = 'defeat'; select.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(nextView.setSnapshot).toHaveBeenCalled());
  expect(factory.mock.calls[1][1]).toBe('p2');
  resolve(oldView);
  await vi.waitFor(() => expect(oldView.destroy).toHaveBeenCalled());
  expect(oldView.setSnapshot).not.toHaveBeenCalled();
  expect(nextView.destroy).not.toHaveBeenCalled();
});
it('présente une erreur de montage et permet de choisir un autre scénario', async () => {
  const current = view(); const factory = vi.fn().mockRejectedValueOnce(new Error('GPU')).mockResolvedValue(current);
  cleanup.push(mountArenaPreview(document, factory));
  const status = document.querySelector<HTMLElement>('#status')!;
  await vi.waitFor(() => expect(status.textContent).toContain('Impossible'));
  const select = document.querySelector<HTMLSelectElement>('#scenario')!;
  select.value = 'bonuses'; select.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(current.setSnapshot).toHaveBeenCalled());
  expect(status.textContent).not.toContain('Impossible');
});
it('nettoie le montage et les événements à la fermeture', async () => {
  const current = view(); const factory = vi.fn().mockResolvedValue(current);
  const stop = mountArenaPreview(document, factory);
  cleanup.push(stop);
  await vi.waitFor(() => expect(current.setSnapshot).toHaveBeenCalled());
  stop(); stop();
  expect(current.destroy).toHaveBeenCalledTimes(1);
  const select = document.querySelector<HTMLSelectElement>('#scenario')!;
  select.value = 'bonuses'; select.dispatchEvent(new Event('change'));
  expect(factory).toHaveBeenCalledTimes(1);
});

it('signale les scénarios de session sans inventer un état graphique', async () => {
  const current = view(); const factory = vi.fn().mockResolvedValue(current);
  cleanup.push(mountArenaPreview(document, factory));
  await vi.waitFor(() => expect(current.setSnapshot).toHaveBeenCalled());
  const select = document.querySelector<HTMLSelectElement>('#scenario')!;
  select.value = 'interruption'; select.dispatchEvent(new Event('change'));
  expect(document.querySelector('#status')!.textContent).toContain('session');
  expect(document.querySelectorAll('[data-frame]')).toHaveLength(0);
  expect(document.querySelector<HTMLButtonElement>('#stop')!.disabled).toBe(true);
  expect(current.destroy).toHaveBeenCalledTimes(1);
  expect(factory).toHaveBeenCalledTimes(1);
});
