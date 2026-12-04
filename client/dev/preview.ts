import { createArenaView } from '../src/arena/view';
import type { ArenaView } from '../src/arena/view';
import type { ArenaSnapshot } from '../src/arena/types';
import { createScenario, SCENARIOS } from '../src/scenarios';
import type { ScenarioId } from '../src/scenarios';

/** Atelier passif : seules les observations de rendu des scénarios sont sélectionnables. */
export function mountArenaPreview(document: Document, viewFactory = createArenaView): () => void {
  const host = document.querySelector<HTMLElement>('#arena')!;
  const status = document.querySelector<HTMLElement>('#status')!;
  const select = document.querySelector<HTMLSelectElement>('#scenario')!;
  const framesHost = document.querySelector<HTMLElement>('#frames')!;
  const playersHost = document.querySelector<HTMLElement>('.players')!;
  const clearButton = document.querySelector<HTMLButtonElement>('#stop')!;
  let currentView: ArenaView | undefined;
  let generation: AbortController | undefined;
  let stopped = false;

  for (const { id, label } of SCENARIOS) {
    const option = document.createElement('option'); option.value = id; option.textContent = label;
    select.append(option);
  }
  select.value = 'explosion';

  function showPlayers(snapshot: ArenaSnapshot, localId: string) {
    playersHost.replaceChildren();
    const colors = ['coral', 'blue', 'gold', 'purple'];
    for (const player of snapshot.players) {
      const badge = document.createElement('span');
      badge.className = `player ${colors[player.slot - 1]}${player.alive ? '' : ' eliminated'}`;
      const slot = document.createElement('i'); slot.textContent = String(player.slot); slot.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span'); name.textContent = player.pseudo;
      const detail = document.createElement('small');
      detail.textContent = [player.id === localId ? 'toi' : '', player.alive ? '' : 'éliminé'].filter(Boolean).join(', ');
      badge.append(slot, name, detail); playersHost.append(badge);
    }
  }

  async function showScenario() {
    generation?.abort(); currentView?.destroy(); currentView = undefined;
    const controller = new AbortController(); generation = controller;
    framesHost.replaceChildren(); playersHost.replaceChildren(); clearButton.disabled = true;
    status.textContent = 'Chargement du rendu…';
    try {
      const scenario = createScenario(select.value as ScenarioId);
      const frames: { label: string; snapshot: ArenaSnapshot }[] = scenario.steps.flatMap<{ label: string; snapshot: ArenaSnapshot }>((step) => {
        if (step.kind === 'state') return [{ label: step.label, snapshot: step.payload }];
        if (step.kind === 'start') return [{ label: step.label, snapshot: { ...step.payload, bombs: [], explosions: [], bonuses: [] } }];
        return [];
      });
      if (!frames.length) {
        status.textContent = 'Ce scénario concerne la session et ne contient pas d’observation d’arène.';
        return;
      }
      const view = await viewFactory(host, scenario.localPlayerId, controller.signal);
      if (controller.signal.aborted || stopped) { view.destroy(); return; }
      currentView = view;
      const buttons: HTMLButtonElement[] = [];
      const show = (index: number) => {
        if (controller.signal.aborted) return;
        const frame = frames[index];
        view.setSnapshot(frame.snapshot); showPlayers(frame.snapshot, scenario.localPlayerId);
        buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
        status.textContent = `${scenario.label} · ${frame.label}`;
      };
      frames.forEach((frame, index) => {
        const button = document.createElement('button');
        button.type = 'button'; button.dataset.frame = String(index); button.textContent = frame.label;
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => show(index), { signal: controller.signal });
        buttons.push(button); framesHost.append(button);
      });
      clearButton.disabled = false; show(0);
    } catch {
      if (!controller.signal.aborted && !stopped) {
        controller.abort(); currentView?.destroy(); currentView = undefined;
        framesHost.replaceChildren();
        status.textContent = 'Impossible d’initialiser le rendu. Choisis un autre scénario pour réessayer.';
      }
    }
  }

  const change = () => { if (!stopped) void showScenario(); };
  const clear = () => {
    currentView?.clear(); playersHost.replaceChildren(); status.textContent = 'Affichage vidé.';
    framesHost.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', 'false'));
  };
  function dispose() {
    if (stopped) return;
    stopped = true; generation?.abort(); currentView?.destroy(); currentView = undefined;
    select.removeEventListener('change', change); clearButton.removeEventListener('click', clear);
    document.defaultView?.removeEventListener('beforeunload', dispose);
  }
  select.addEventListener('change', change); clearButton.addEventListener('click', clear);
  document.defaultView?.addEventListener('beforeunload', dispose, { once: true });
  void showScenario();
  return dispose;
}
