import type { EventBus } from '../core/event-bus';
import { OFFLINE_PREFIX } from '../network/mock-transport';
import { SCENARIOS } from '../scenarios';
import type { SessionEvents } from '../session/types';

/** Propose les scénarios hors ligne et publie la même intention de connexion que le formulaire réseau. */
export function mountOfflineView(root: ParentNode, bus: EventBus<SessionEvents>): () => void {
  const section = root.querySelector<HTMLElement>('#offline-section');
  const select = root.querySelector<HTMLSelectElement>('#offline-scenario');
  const start = root.querySelector<HTMLButtonElement>('#offline-start-button');
  if (!section || !select || !start) throw new Error('Le mode hors ligne est incomplet.');

  select.replaceChildren(...SCENARIOS.map(({ id, label }) => {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = label;
    return option;
  }));

  const launch = () => bus.emit('connection:requested', `${OFFLINE_PREFIX}${select.value}`);
  start.addEventListener('click', launch);
  // Une session active (réelle ou simulée) masque le choix : une seule connexion à la fois.
  const unsubscribe = bus.on('session:changed', (state) => {
    section.hidden = state.status === 'connecting' || state.status === 'connected';
  });

  return () => {
    unsubscribe();
    start.removeEventListener('click', launch);
  };
}
