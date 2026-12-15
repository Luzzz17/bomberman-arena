// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEventBus } from '../src/core/event-bus';
import { SCENARIOS } from '../src/scenarios';
import type { SessionEvents } from '../src/session/types';
import { mountOfflineView } from '../src/ui/offline-view';

const html = readFileSync('src/index.html', 'utf8');
beforeEach(() => { document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')); });

describe('mode hors ligne', () => {
  it('liste tous les scénarios et demande la connexion offline:<id>', () => {
    const bus = createEventBus<SessionEvents>();
    const requested = vi.fn();
    bus.on('connection:requested', requested);
    mountOfflineView(document, bus);

    const select = document.querySelector<HTMLSelectElement>('#offline-scenario')!;
    expect([...select.options].map((o) => o.value)).toEqual(SCENARIOS.map((s) => s.id));
    select.value = 'draw';
    document.querySelector<HTMLButtonElement>('#offline-start-button')!.click();
    expect(requested).toHaveBeenCalledWith('offline:draw');
  });

  it('se masque pendant une session et revient après déconnexion', () => {
    const bus = createEventBus<SessionEvents>();
    mountOfflineView(document, bus);
    const section = document.querySelector<HTMLElement>('#offline-section')!;
    bus.emit('session:changed', { status: 'connected', address: 'offline:draw', playerId: 'p1' });
    expect(section.hidden).toBe(true);
    bus.emit('session:changed', { status: 'disconnected' });
    expect(section.hidden).toBe(false);
  });

  it('retire ses abonnements à la destruction', () => {
    const bus = createEventBus<SessionEvents>();
    const requested = vi.fn();
    bus.on('connection:requested', requested);
    mountOfflineView(document, bus)();
    document.querySelector<HTMLButtonElement>('#offline-start-button')!.click();
    expect(requested).not.toHaveBeenCalled();
  });
});
