# Rendu passif de l’arène

La vue reçoit une observation déjà validée. Elle n’importe pas de transport, de coordinateur ou de gestionnaire d’intentions.

## API conservée

`createArenaView(host, playerId, signal?)` monte le canvas et ses ressources. La promesse renvoie `element`, `setSnapshot`, `clear`, `focus`, `destroy`. Le coordinateur du collègue gère l’identité, les ticks et l’activation du clavier.

`ArenaSnapshot` reprend `grid`, `players`, `bombs` de `StatePayload`, et accepte `explosions`/`bonuses` optionnels uniquement pour la compatibilité avec START et les anciens aperçus. Le rendu assimile leur absence à des listes vides. Cela ne rend pas ces champs facultatifs dans les STATE du protocole partagé.

```ts
const view = await createArenaView(host, playerId, signal);
view.setSnapshot({ ...start, bombs: [], explosions: [], bonuses: [] });
// Un STATE validé fournit déjà toutes les listes.
view.setSnapshot(state);
view.destroy();
```

## Effets et ressources

Ordre : sol, obstacles, bonus, bombes, explosions, joueurs. Une flamme statique de 64 pixels est créée pour chaque cellule reçue, avec une clé `bombId:x:y`. Aucun calcul de portée ou de dégâts. Les bonus de 44 pixels sont indexés par coordonnée, conformément au modèle d’un bonus par case ; une nouvelle nature remplace la texture sur l’objet existant. Le retrait vient exclusivement de l’observation suivante.

Le fond et l’atlas existants sont conservés. La nouvelle planche transparente `arena-effects.png` contient quatre cases égales : flamme, bonus bombe, bonus portée, bonus vitesse. Elle doit être carrée et de largeur paire. Le découpage dépend de sa taille réelle et ne suppose pas une résolution particulière.

Chaque vue possède trois images et trois sources de textures. `clear()` retire les objets mais conserve les ressources réutilisables ; `destroy()` libère objets, textures, sources et URL d’image, y compris après erreur ou annulation. Il n’existe ni animation ni minuterie de gameplay dans le rendu.

## Atelier sans serveur

Depuis `client/`, lancer `npm run arena:preview`, puis ouvrir l’adresse locale affichée dans un navigateur compatible WebGL. Le sélecteur choisit un [scénario commun](../scenarios/README.md), et les boutons sélectionnent directement ses observations graphiques. « Vider » retire l’affichage ; un bouton permet de le réafficher. Le changement de scénario remonte une vue avec la bonne identité locale.

Les observations de bienvenue, lobby, résultat, erreur et déconnexion restent des données pour le lecteur mock du collègue ; l’atelier ne crée pas ces écrans. Un scénario sans état graphique l’indique explicitement. Aucun clavier de jeu ni simulation de règle n’est raccordé à l’atelier.

Relancer l’atelier après un build qui nettoie `dist/`. Le script copie les trois images dans son répertoire de sortie et compile son propre point d’entrée, sans modifier le renderer de l’accueil.
