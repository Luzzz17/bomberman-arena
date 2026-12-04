import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { io as connect } from 'socket.io-client';
import { startServer } from '../src/network/server.js';
import { SPAWN_POINTS } from '../src/game/grid.js';
import { BOMB_TIMER } from '../src/game/bombs.js';
import { EXPLOSION_DURATION } from '../src/game/explosions.js';
import { CELL, CLIENT_EVENTS, ERROR_CODES, MAP_HEIGHT, PROTOCOL_VERSION, SERVER_EVENTS } from '../../shared/index.js';
import { sortCells } from './helpers.js';

// La mesure côté test peut décaler d'un tick ou deux ; la dérive de Windows donnait ~3700 ms.
const FUSE_TOLERANCE = 500;
/** Marge ajoutée à la mèche pour le délai d'attente du message. */
const WAIT_MARGIN = 1000;
/** Marge ajoutée au délai d'attente pour le timeout Vitest (connexion et lancement de la partie). */
const TEST_MARGIN = 2000;
/** Temps laissé à d'éventuels états en trop pour arriver : plusieurs ticks. */
const SILENCE_DELAY = 250;

/** Pause en temps réel. */
function sleep(delay) {
  return new Promise((resolve) => setTimeout(resolve, delay));
}

/** Attend un message qui respecte la condition, avec un délai maximal. */
function waitFor(socket, event, condition = () => true, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`${event} non reçu dans le délai`));
    }, timeout);

    function listener(payload) {
      if (!condition(payload)) return;
      clearTimeout(timer);
      socket.off(event, listener);
      resolve(payload);
    }

    socket.on(event, listener);
  });
}

/** Messages de fin de partie et de lobby reçus par le client, dans leur ordre d'arrivée. */
function recordEndEvents(socket) {
  const events = [];
  for (const event of [SERVER_EVENTS.OVER, SERVER_EVENTS.LOBBY]) {
    socket.on(event, (payload) => events.push({ event, payload }));
  }
  return events;
}

/** États, fin de partie et lobbys reçus par le client, dans leur ordre d'arrivée. */
function recordGameEvents(socket) {
  const events = [];
  for (const event of [SERVER_EVENTS.STATE, SERVER_EVENTS.OVER, SERVER_EVENTS.LOBBY]) {
    socket.on(event, (payload) => events.push({ event, payload }));
  }
  return events;
}

/** Vérifie la fin d'une partie (dernier état, server:over, server:lobby) et renvoie le dernier état. */
function expectGameEnd(events, winnerId) {
  const names = events.map(({ event }) => event);
  const overIndex = names.indexOf(SERVER_EVENTS.OVER);

  expect(overIndex).toBeGreaterThan(0);
  expect(names.slice(0, overIndex).every((name) => name === SERVER_EVENTS.STATE)).toBe(true);
  expect(names.slice(overIndex)).toEqual([SERVER_EVENTS.OVER, SERVER_EVENTS.LOBBY]);
  expect(events[overIndex].payload).toEqual({ winnerId });

  const ticks = events.slice(0, overIndex).map(({ payload }) => payload.tick);
  for (let i = 1; i < ticks.length; i++) expect(ticks[i]).toBeGreaterThan(ticks[i - 1]);

  return events[overIndex - 1].payload;
}

/** Envoie un déplacement et attend l'état qui le montre. */
async function moveTo(client, direction, { x, y }) {
  const moved = waitFor(client, SERVER_EVENTS.STATE, (state) => {
    const player = playerOf(state, client);
    return player.x === x && player.y === y;
  });
  client.emit(CLIENT_EVENTS.MOVE, { direction });
  await moved;
}

/** Messages attendus quand la partie se termine et qu'il ne reste que ce joueur. */
function expectedEndEvents({ id, pseudo, slot }) {
  return [
    { event: SERVER_EVENTS.OVER, payload: { winnerId: id } },
    {
      event: SERVER_EVENTS.LOBBY,
      payload: expect.objectContaining({ players: [{ id, pseudo, slot, ready: false }] }),
    },
  ];
}

/** Joueur de l'état correspondant au client. */
function playerOf(state, client) {
  return state.players.find((player) => player.id === client.id);
}

describe('Serveur WebSocket', () => {
  let io;
  let url;
  let clients;

  /** Démarre le serveur sur un port libre ; `random` est transmis à la grille. */
  function launchServer(random) {
    io = startServer(0, { random });
    url = `http://localhost:${io.httpServer.address().port}`;
  }

  /** Connecte un client et attend son server:welcome. */
  async function connectClient() {
    const client = connect(url, { transports: ['websocket'] });
    clients.push(client);
    const welcome = await waitFor(client, SERVER_EVENTS.WELCOME);
    return { client, welcome };
  }

  /** Connecte un client et le fait rejoindre le lobby. */
  async function joinedClient(pseudo) {
    const { client } = await connectClient();
    const joined = waitFor(client, SERVER_EVENTS.LOBBY, (lobby) => lobby.players.some((p) => p.id === client.id));
    client.emit(CLIENT_EVENTS.JOIN, { pseudo });
    const lobby = await joined;
    return { client, lobby };
  }

  /** Erreur reçue par le client après l'envoi d'un message. */
  function errorAfter(client, event, payload) {
    const error = waitFor(client, SERVER_EVENTS.ERROR);
    client.emit(event, payload);
    return error;
  }

  /** Lance une partie : les joueurs rejoignent dans l'ordre, donc prennent les slots 1, 2... */
  async function startGame(pseudos) {
    const players = [];
    for (const pseudo of pseudos) players.push((await joinedClient(pseudo)).client);

    const started = waitFor(players[0], SERVER_EVENTS.START);
    players.forEach((client) => client.emit(CLIENT_EVENTS.READY, { ready: true }));
    const start = await started;

    return { players, start };
  }

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    // Plateau sans brique : seuls les murs fixes bloquent.
    launchServer(() => 1);
    clients = [];
  });

  afterEach(async () => {
    clients.forEach((client) => client.close());
    await io.close();
    vi.restoreAllMocks();
  });

  describe('connexion et lobby', () => {
    it('envoie server:welcome puis l’état du lobby à la connexion', async () => {
      const client = connect(url, { transports: ['websocket'] });
      clients.push(client);
      const lobby = waitFor(client, SERVER_EVENTS.LOBBY);

      const welcome = await waitFor(client, SERVER_EVENTS.WELCOME);

      expect(welcome).toEqual({ id: client.id, protocolVersion: PROTOCOL_VERSION });
      expect((await lobby).players).toEqual([]);
    });

    it('ajoute les joueurs au lobby dans l’ordre d’arrivée', async () => {
      const { client: a } = await joinedClient('Alice');
      const { client: b, lobby } = await joinedClient('Bob');

      expect(lobby.players).toEqual([
        { id: a.id, pseudo: 'Alice', slot: 1, ready: false },
        { id: b.id, pseudo: 'Bob', slot: 2, ready: false },
      ]);
      expect(lobby.canStart).toBe(false);
    });

    it('refuse un pseudo invalide', async () => {
      const { client } = await connectClient();

      expect(await errorAfter(client, CLIENT_EVENTS.JOIN, { pseudo: '' }))
        .toMatchObject({ code: ERROR_CODES.INVALID_PSEUDO });
    });

    it('refuse un joueur déjà dans le lobby', async () => {
      const { client } = await joinedClient('Alice');

      expect(await errorAfter(client, CLIENT_EVENTS.JOIN, { pseudo: 'Autre' }))
        .toEqual({ code: ERROR_CODES.INVALID_PAYLOAD, message: 'Tu es déjà dans le lobby.' });
    });

    it('refuse un message qui n’est pas un objet', async () => {
      const { client } = await connectClient();

      expect(await errorAfter(client, CLIENT_EVENTS.JOIN, null)).toMatchObject({ code: ERROR_CODES.INVALID_PAYLOAD });
      expect(await errorAfter(client, CLIENT_EVENTS.READY, [true])).toMatchObject({ code: ERROR_CODES.INVALID_PAYLOAD });
      expect(await errorAfter(client, CLIENT_EVENTS.MOVE, 'right')).toMatchObject({ code: ERROR_CODES.INVALID_PAYLOAD });
      expect(await errorAfter(client, CLIENT_EVENTS.BOMB, 'bombe')).toMatchObject({ code: ERROR_CODES.INVALID_PAYLOAD });
    });

    it('refuse « prêt » sans avoir rejoint le lobby', async () => {
      const { client } = await connectClient();

      expect(await errorAfter(client, CLIENT_EVENTS.READY, { ready: true }))
        .toMatchObject({ code: ERROR_CODES.NOT_IN_LOBBY });
    });

    it('retire du lobby un joueur qui se déconnecte', async () => {
      const { client: a } = await joinedClient('Alice');
      const { client: b } = await joinedClient('Bob');

      const lobby = waitFor(a, SERVER_EVENTS.LOBBY);
      b.close();

      expect((await lobby).players).toEqual([{ id: a.id, pseudo: 'Alice', slot: 1, ready: false }]);
    });

    it('démarre la partie quand le seul joueur pas prêt s’en va', async () => {
      const { client: a } = await joinedClient('Alice');
      const { client: b } = await joinedClient('Bob');
      const { client: c } = await joinedClient('Carl');
      a.emit(CLIENT_EVENTS.READY, { ready: true });
      await waitFor(a, SERVER_EVENTS.LOBBY, (lobby) => lobby.players[0].ready);
      b.emit(CLIENT_EVENTS.READY, { ready: true });
      await waitFor(a, SERVER_EVENTS.LOBBY, (lobby) => lobby.players[1].ready);

      const started = waitFor(a, SERVER_EVENTS.START);
      c.close();

      expect((await started).players).toHaveLength(2);
    });
  });

  describe('partie', () => {
    it('démarre quand tous les joueurs sont prêts', async () => {
      const { players: [a, b], start } = await startGame(['Alice', 'Bob']);

      expect(start.grid).toHaveLength(MAP_HEIGHT);
      expect(start.players).toMatchObject([
        { id: a.id, slot: 1, ...SPAWN_POINTS[0], alive: true },
        { id: b.id, slot: 2, ...SPAWN_POINTS[1], alive: true },
      ]);
    });

    it('envoie des états avec un tick croissant', async () => {
      const { players: [a] } = await startGame(['Alice', 'Bob']);

      const first = await waitFor(a, SERVER_EVENTS.STATE);
      const second = await waitFor(a, SERVER_EVENTS.STATE);

      expect(second.tick).toBe(first.tick + 1);
      expect(first).toMatchObject({ bombs: [], explosions: [], bonuses: [] });
    });

    it('refuse de rejoindre ou de changer « prêt » pendant une partie', async () => {
      const { players: [a] } = await startGame(['Alice', 'Bob']);
      const { client: late } = await connectClient();

      expect(await errorAfter(late, CLIENT_EVENTS.JOIN, { pseudo: 'Retard' }))
        .toMatchObject({ code: ERROR_CODES.GAME_IN_PROGRESS });
      expect(await errorAfter(a, CLIENT_EVENTS.READY, { ready: true }))
        .toMatchObject({ code: ERROR_CODES.GAME_IN_PROGRESS });
    });

    it('refuse un déplacement d’un client qui n’est pas dans la partie', async () => {
      const { client } = await connectClient();
      expect(await errorAfter(client, CLIENT_EVENTS.MOVE, { direction: 'right' }))
        .toMatchObject({ code: ERROR_CODES.NOT_IN_GAME });

      await startGame(['Alice', 'Bob']);

      expect(await errorAfter(client, CLIENT_EVENTS.MOVE, { direction: 'right' }))
        .toMatchObject({ code: ERROR_CODES.NOT_IN_GAME });
    });

    it('refuse une bombe d’un client qui n’est pas dans la partie', async () => {
      const { client } = await connectClient();
      expect(await errorAfter(client, CLIENT_EVENTS.BOMB, {}))
        .toMatchObject({ code: ERROR_CODES.NOT_IN_GAME });

      await startGame(['Alice', 'Bob']);

      expect(await errorAfter(client, CLIENT_EVENTS.BOMB, {}))
        .toMatchObject({ code: ERROR_CODES.NOT_IN_GAME });
    });

    it('refuse un message de bombe qui n’est pas un objet', async () => {
      const { players: [a] } = await startGame(['Alice', 'Bob']);

      expect(await errorAfter(a, CLIENT_EVENTS.BOMB, null)).toMatchObject({ code: ERROR_CODES.INVALID_PAYLOAD });
      expect(await errorAfter(a, CLIENT_EVENTS.BOMB, [])).toMatchObject({ code: ERROR_CODES.INVALID_PAYLOAD });
    });

    it('montre à B la bombe posée par A', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob']);

      a.emit(CLIENT_EVENTS.BOMB, {});
      const state = await waitFor(b, SERVER_EVENTS.STATE, (payload) => payload.bombs.length > 0);

      expect(state.bombs).toEqual([
        {
          id: expect.any(String),
          ownerId: a.id,
          ...SPAWN_POINTS[0],
          range: 1,
          explodesIn: expect.any(Number),
        },
      ]);
      // Le tick qui émet l'état a déjà décrémenté la mèche.
      expect(state.bombs[0].explodesIn).toBeGreaterThan(0);
      expect(state.bombs[0].explodesIn).toBeLessThan(BOMB_TIMER);
    });

    it('fait disparaître la bombe après environ BOMB_TIMER', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob']);

      a.emit(CLIENT_EVENTS.BOMB, {});
      await waitFor(b, SERVER_EVENTS.STATE, (payload) => payload.bombs.length > 0);
      const seenAt = performance.now();

      await waitFor(b, SERVER_EVENTS.STATE, (payload) => payload.bombs.length === 0, BOMB_TIMER + WAIT_MARGIN);
      const elapsed = performance.now() - seenAt;

      expect(elapsed).toBeGreaterThanOrEqual(BOMB_TIMER - FUSE_TOLERANCE);
      expect(elapsed).toBeLessThanOrEqual(BOMB_TIMER + FUSE_TOLERANCE);
    }, BOMB_TIMER + WAIT_MARGIN + TEST_MARGIN);

    it('ignore sans erreur une bombe posée sur une case occupée', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob']);
      const errors = [];
      a.on(SERVER_EVENTS.ERROR, (error) => errors.push(error));

      a.emit(CLIENT_EVENTS.BOMB, {});
      a.emit(CLIENT_EVENTS.BOMB, {});
      await waitFor(b, SERVER_EVENTS.STATE, (payload) => payload.bombs.length > 0);
      const state = await waitFor(b, SERVER_EVENTS.STATE);

      expect(state.bombs).toHaveLength(1);
      expect(errors).toEqual([]);
    });

    it('refuse une direction invalide', async () => {
      const { players: [a] } = await startGame(['Alice', 'Bob']);

      expect(await errorAfter(a, CLIENT_EVENTS.MOVE, { direction: 'diagonal' }))
        .toMatchObject({ code: ERROR_CODES.INVALID_PAYLOAD });
    });

    it('montre à B le déplacement de A', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob']);
      const target = { x: SPAWN_POINTS[0].x + 1, y: SPAWN_POINTS[0].y };

      a.emit(CLIENT_EVENTS.MOVE, { direction: 'right' });
      const state = await waitFor(b, SERVER_EVENTS.STATE, (payload) => playerOf(payload, a).x === target.x);

      expect(playerOf(state, a)).toMatchObject(target);
    });

    it('laisse le joueur sur place contre un mur', async () => {
      const { players: [a] } = await startGame(['Alice', 'Bob']);

      // Le déplacement vers la droite prouve que le serveur a aussi traité celui vers le mur.
      a.emit(CLIENT_EVENTS.MOVE, { direction: 'up' });
      a.emit(CLIENT_EVENTS.MOVE, { direction: 'right' });
      const state = await waitFor(a, SERVER_EVENTS.STATE, (payload) => playerOf(payload, a).x === SPAWN_POINTS[0].x + 1);

      expect(playerOf(state, a).y).toBe(SPAWN_POINTS[0].y);
    });

    it('n’applique qu’un déplacement par tick', async () => {
      const { players: [a] } = await startGame(['Alice', 'Bob']);
      const states = [];
      a.on(SERVER_EVENTS.STATE, (state) => states.push(state));
      await waitFor(a, SERVER_EVENTS.STATE);

      for (let i = 0; i < 10; i++) a.emit(CLIENT_EVENTS.MOVE, { direction: 'right' });
      // L'erreur arrive une fois que le serveur a traité toute la rafale.
      await errorAfter(a, CLIENT_EVENTS.MOVE, { direction: 'diagonal' });
      const lastTick = states.at(-1).tick;
      await waitFor(a, SERVER_EVENTS.STATE, (state) => state.tick >= lastTick + 3);

      const positions = states.map((state) => playerOf(state, a).x);
      for (let i = 1; i < states.length; i++) {
        expect(states[i].tick).toBe(states[i - 1].tick + 1);
        expect(positions[i] - positions[i - 1]).toBeLessThanOrEqual(1);
      }
      expect(positions.at(-1)).toBeGreaterThan(SPAWN_POINTS[0].x);
    });

    it('continue la partie tant que deux joueurs sont vivants', async () => {
      const { players: [a, b, c] } = await startGame(['Alice', 'Bob', 'Carl']);

      // socket.io-client efface l'id à la fermeture.
      const cId = c.id;
      c.close();
      await waitFor(a, SERVER_EVENTS.STATE, (state) => playerOf(state, { id: cId })?.alive === false);
      const state = await waitFor(b, SERVER_EVENTS.STATE);

      expect(state.players.filter((player) => player.alive)).toHaveLength(2);
    });

    it('rediffuse le lobby sans le joueur parti quand la partie continue', async () => {
      const { players: [a, b, c] } = await startGame(['Alice', 'Bob', 'Carl']);
      // Les lobbys d'avant la partie sont tous arrivés une fois un état reçu.
      await Promise.all([waitFor(a, SERVER_EVENTS.STATE), waitFor(b, SERVER_EVENTS.STATE)]);
      const isTwoPlayers = (lobby) => lobby.players.length === 2;
      const lobbies = Promise.all([
        waitFor(a, SERVER_EVENTS.LOBBY, isTwoPlayers),
        waitFor(b, SERVER_EVENTS.LOBBY, isTwoPlayers),
      ]);

      c.close();

      for (const lobby of await lobbies) {
        expect(lobby.players.map((player) => player.id)).toEqual([a.id, b.id]);
      }
    });

    it('envoie server:over avant server:lobby quand le départ termine la partie', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob']);
      await waitFor(b, SERVER_EVENTS.STATE);
      const events = recordEndEvents(b);
      const lobby = waitFor(b, SERVER_EVENTS.LOBBY);

      a.close();
      await lobby;
      // Barrière : un second server:lobby arriverait avant cette erreur.
      await errorAfter(b, CLIENT_EVENTS.MOVE, { direction: 'right' });

      expect(events).toEqual(expectedEndEvents({ id: b.id, pseudo: 'Bob', slot: 2 }));
    });

    it('envoie server:over avant server:lobby quand le deuxième départ sur trois termine la partie', async () => {
      const { players: [a, b, c] } = await startGame(['Alice', 'Bob', 'Carl']);
      await waitFor(a, SERVER_EVENTS.STATE);
      const remaining = waitFor(a, SERVER_EVENTS.LOBBY, (payload) => payload.players.length === 2);
      c.close();
      await remaining;
      const events = recordEndEvents(a);
      const lobby = waitFor(a, SERVER_EVENTS.LOBBY);

      b.close();
      await lobby;
      // Barrière : un second server:lobby arriverait avant cette erreur.
      await errorAfter(a, CLIENT_EVENTS.MOVE, { direction: 'right' });

      expect(events).toEqual(expectedEndEvents({ id: a.id, pseudo: 'Alice', slot: 1 }));
    });

    it('termine la partie quand A se déconnecte et revient au lobby', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob']);

      const over = waitFor(b, SERVER_EVENTS.OVER);
      const lobby = waitFor(b, SERVER_EVENTS.LOBBY, (payload) => payload.players.length === 1);
      a.close();

      expect(await over).toEqual({ winnerId: b.id });
      expect((await lobby).players).toEqual([{ id: b.id, pseudo: 'Bob', slot: 2, ready: false }]);
    });

    it('envoie un dernier état avec le joueur parti mort avant server:over', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob']);
      await waitFor(b, SERVER_EVENTS.STATE);
      const aId = a.id;
      const events = recordGameEvents(b);
      const lobby = waitFor(b, SERVER_EVENTS.LOBBY);

      a.close();
      await lobby;
      await sleep(SILENCE_DELAY);

      const last = expectGameEnd(events, b.id);
      expect(playerOf(last, { id: aId }).alive).toBe(false);
    });
  });

  describe('explosions', () => {
    const FUSE_TIMEOUT = BOMB_TIMER + WAIT_MARGIN;
    const EXPLOSION_TEST_TIMEOUT = FUSE_TIMEOUT + TEST_MARGIN * 2;

    it('montre à B l’explosion de la bombe de A puis la fait disparaître', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob']);
      a.emit(CLIENT_EVENTS.BOMB, {});
      const { bombs: [bomb] } = await waitFor(b, SERVER_EVENTS.STATE, (state) => state.bombs.length > 0);
      const exploded = waitFor(b, SERVER_EVENTS.STATE, (state) => state.explosions.length > 0, FUSE_TIMEOUT);
      // A s'éloigne hors de portée pendant la mèche.
      await moveTo(a, 'right', { x: 2, y: 1 });
      await moveTo(a, 'right', { x: 3, y: 1 });

      const state = await exploded;
      const seenAt = performance.now();

      expect(state.explosions).toEqual([{ bombId: bomb.id, cells: expect.any(Array) }]);
      expect(sortCells(state.explosions[0].cells)).toEqual([{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }]);
      expect(state.bombs).toEqual([]);
      expect(playerOf(state, a).alive).toBe(true);

      const cleared = await waitFor(b, SERVER_EVENTS.STATE, (payload) => payload.explosions.length === 0);
      const elapsed = performance.now() - seenAt;

      expect(cleared.tick).toBeGreaterThan(state.tick);
      expect(elapsed).toBeGreaterThanOrEqual(EXPLOSION_DURATION / 2);
      expect(elapsed).toBeLessThanOrEqual(EXPLOSION_DURATION + FUSE_TOLERANCE);
    }, EXPLOSION_TEST_TIMEOUT);

    it('élimine le joueur qui marche dans une explosion encore affichée', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob']);
      a.emit(CLIENT_EVENTS.BOMB, {});
      await waitFor(a, SERVER_EVENTS.STATE, (state) => state.bombs.length > 0);
      const exploded = waitFor(a, SERVER_EVENTS.STATE, (state) => state.explosions.length > 0, FUSE_TIMEOUT);
      await moveTo(a, 'right', { x: 2, y: 1 });
      await moveTo(a, 'right', { x: 3, y: 1 });
      await exploded;
      const over = waitFor(b, SERVER_EVENTS.OVER);
      const dead = waitFor(b, SERVER_EVENTS.STATE, (state) => !playerOf(state, a).alive);

      a.emit(CLIENT_EVENTS.MOVE, { direction: 'left' });

      expect(playerOf(await dead, a)).toMatchObject({ x: 2, y: 1, alive: false });
      expect(await over).toEqual({ winnerId: b.id });
    }, EXPLOSION_TEST_TIMEOUT);

    it('termine la partie après le dernier état quand A meurt de sa bombe', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob']);
      await waitFor(b, SERVER_EVENTS.STATE);
      const events = recordGameEvents(b);
      const lobby = waitFor(b, SERVER_EVENTS.LOBBY, () => true, FUSE_TIMEOUT);

      a.emit(CLIENT_EVENTS.BOMB, {});
      const { players: lobbyPlayers } = await lobby;
      await sleep(SILENCE_DELAY);

      const last = expectGameEnd(events, b.id);
      expect(playerOf(last, a).alive).toBe(false);
      expect(playerOf(last, b).alive).toBe(true);
      expect(last.explosions).toHaveLength(1);
      expect(last.explosions[0].cells).toContainEqual({ x: 1, y: 1 });
      expect(lobbyPlayers.map(({ id, ready }) => ({ id, ready }))).toEqual([
        { id: a.id, ready: false },
        { id: b.id, ready: false },
      ]);

      // La partie suivante repart sans trace de la précédente.
      const started = waitFor(b, SERVER_EVENTS.START);
      a.emit(CLIENT_EVENTS.READY, { ready: true });
      b.emit(CLIENT_EVENTS.READY, { ready: true });
      await started;
      const state = await waitFor(b, SERVER_EVENTS.STATE);

      expect(state).toMatchObject({ bombs: [], explosions: [] });
      expect(state.players.every((player) => player.alive)).toBe(true);
    }, EXPLOSION_TEST_TIMEOUT);

    it('fait exploser la bombe d’un joueur déconnecté', async () => {
      const { players: [a, b] } = await startGame(['Alice', 'Bob', 'Carl']);
      a.emit(CLIENT_EVENTS.BOMB, {});
      const { bombs: [bomb] } = await waitFor(b, SERVER_EVENTS.STATE, (state) => state.bombs.length > 0);
      const exploded = waitFor(b, SERVER_EVENTS.STATE, (state) => state.explosions.length > 0, FUSE_TIMEOUT);

      a.close();
      const state = await exploded;

      expect(state.explosions[0].bombId).toBe(bomb.id);
      expect(state.players.filter((player) => player.alive)).toHaveLength(2);
    }, FUSE_TIMEOUT + TEST_MARGIN);

    it('détruit une brique dans la grille diffusée', async () => {
      // Le serveur par défaut n'a pas de brique : on le remplace par un plateau plein.
      await io.close();
      launchServer(() => 0);
      const { players: [a, b], start } = await startGame(['Alice', 'Bob']);
      expect(start.grid[1][3]).toBe(CELL.BRICK);

      await moveTo(a, 'right', { x: 2, y: 1 });
      a.emit(CLIENT_EVENTS.BOMB, {});
      await waitFor(a, SERVER_EVENTS.STATE, (state) => state.bombs.length > 0);
      const exploded = waitFor(b, SERVER_EVENTS.STATE, (state) => state.explosions.length > 0, FUSE_TIMEOUT);
      // A se réfugie hors de la croix.
      await moveTo(a, 'left', { x: 1, y: 1 });
      await moveTo(a, 'down', { x: 1, y: 2 });
      const state = await exploded;

      const expected = structuredClone(start.grid);
      expected[1][3] = CELL.EMPTY;
      expect(state.grid).toEqual(expected);
      expect(state.explosions[0].cells).toContainEqual({ x: 3, y: 1 });
      expect(state.bonuses).toEqual([]);
      expect(playerOf(state, a).alive).toBe(true);
    }, EXPLOSION_TEST_TIMEOUT);
  });
});
