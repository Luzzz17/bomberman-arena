import type { GameTransport, GameTransportObserver } from '../session/types';
import { OFFLINE_PREFIX } from './mock-transport';

/**
 * Présente un seul `GameTransport` au coordinateur et choisit le réseau ou le mock selon l'adresse.
 * Ainsi session, coordinateur et vues sont identiques dans les deux modes.
 */
export function createTransportSelector(online: GameTransport, offline: GameTransport): GameTransport {
  let active = online;
  return {
    connect(address, observe) {
      active = address.startsWith(OFFLINE_PREFIX) ? offline : online;
      return active.connect(address, observe);
    },
    setObserver(observer: GameTransportObserver | null) {
      online.setObserver(observer);
      offline.setObserver(observer);
    },
    sendJoin: (pseudo) => active.sendJoin(pseudo),
    sendReady: (ready) => active.sendReady(ready),
    sendMove: (direction) => active.sendMove(direction),
    sendBomb: () => active.sendBomb(),
    setGameActive: (value) => active.setGameActive(value),
    isGameActive: () => active.isGameActive(),
    isConnected: () => active.isConnected(),
  };
}
