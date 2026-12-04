# Scénarios de données du jalon 3

`SCENARIOS` expose le catalogue `{ id, label }`. `createScenario(id)` retourne `{ id, label, localPlayerId, steps }`. Les objets retournés sont indépendants entre appels et entre étapes : un test peut modifier un snapshot sans contaminer les suivants.

Les données importent uniquement le contrat partagé. Elles n’utilisent ni PixiJS, ni DOM, ni Socket.IO, ni minuterie. Les ticks espacés sont des valeurs de scénario, pas une attente à exécuter.

## Étapes et raccordement

`ScenarioStep` est une union discriminée par `kind` :

| kind interne | payload partagé | Observation correspondante |
|---|---|---|
| `welcome` | `WelcomePayload` | Bienvenue et identité |
| `lobby` | `LobbyPayload` | Liste et états prêts |
| `start` | `StartPayload` | Démarrage |
| `state` | `StatePayload` | Snapshot complet |
| `over` | `OverPayload` | Résultat |
| `error` | `ErrorPayload` | Erreur fonctionnelle |
| `disconnect` | Aucun | Interruption de session |

Chaque étape possède également un `label` descriptif. Ces noms sont internes aux données : ils ne définissent aucun nouvel événement réseau. Le lecteur de scénario et l’adaptateur mock restent à développer par le collègue et doivent appliquer les mêmes validations et la même coordination que le mode réel. La progression est à piloter par ce lecteur, pas par les données.

## Catalogue

- `lobby` : attente, quatre inscriptions, préparation et démarrage.
- `explosion` : bombe, cellules de flamme explicites, deux caisses détruites puis retrait des flammes.
- `bonuses` : trois types, collecte prédéfinie du bonus portée puis retrait des autres avec statistiques observées.
- `local-elimination` et `remote-elimination` : un mort et trois joueurs vivants, sans résultat prématuré.
- `victory` et `defeat` : même gagnant `p1`, observé depuis `p1` ou `p2`.
- `draw` : tous les joueurs éliminés et `winnerId: null`.
- `interruption` : erreur de pseudo puis déconnexion sans payload.

Les scénarios de résultat comportent un dernier état, OVER puis un lobby dont les états prêts sont remis à zéro. L’interface doit conserver le résultat jusqu’à une action utilisateur. Les scénarios valides ne contiennent pas de message volontairement malformé ; ces cas restent des entrées de tests de validation séparées.

Ces données préparent le frontend. Elles ne décident pas des règles de dégâts, des durées, des probabilités ou de l’effet final des bonus du backend.
