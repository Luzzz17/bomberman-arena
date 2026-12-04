# Serveur Bomberman Arena

Serveur de jeu Node.js basé sur socket.io, qui fait autorité sur la partie. Il gère un lobby de 2 à 4 joueurs, la génération de la grille, les déplacements, les bombes et leurs explosions, la destruction des briques et la fin de partie. Les bonus sont à venir.

## Lancer le serveur

Prérequis : Node.js 22 ou plus récent et npm.

```bash
cd server
npm ci
npm run dev
```

Le serveur écoute sur le port `3000`, modifiable avec la variable d'environnement `PORT`. `npm run dev` relance le serveur à chaque modification, `npm start` le lance sans rechargement.

À chaque connexion, le serveur affiche `Client connecté : <id>` et envoie au client `server:welcome` avec `{ id, protocolVersion }`. Les messages échangés sont décrits dans [docs/protocol.md](../docs/protocol.md) et définis dans `shared/`.

## Vérifications

```bash
npm run lint
npm test
```

## Organisation

- `src/index.js` : point d'entrée, lecture du port ;
- `src/network/server.js` : démarrage de socket.io, gestion des messages et boucle de jeu ;
- `src/game/lobby.js` : inscription des joueurs et état prêt ;
- `src/game/grid.js` : génération du plateau, cases de départ et destruction des briques ;
- `src/game/game.js` : état de la partie, déplacements, tick, élimination et vainqueur ;
- `src/game/bombs.js` : pose des bombes et mèches ;
- `src/game/explosions.js` : souffle des bombes, réaction en chaîne et cases en feu ;
- `tests/` : tests Vitest ;
- `../shared/` : protocole et règles communs avec le client.
