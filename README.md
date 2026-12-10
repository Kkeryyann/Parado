# Parano 🎲

Jeu de bluff en ligne, inspiré du Perudo (dé du menteur). Se joue à plusieurs, dans le navigateur, avec un simple lien d'invitation.

## Jouer

1. Entre ton pseudo, puis **Créer une partie** : tu obtiens un code à 5 lettres et un lien d'invitation (bouton **Copier le lien**).
2. Les invités ouvrent le lien, saisissent leur pseudo et rejoignent le salon. Jusqu'à 15 personnes.
3. Dans le salon, l'hôte (★) choisit le **nombre de dés de départ (1 à 5)** : moins de dés = partie plus courte.
4. Chacun peut basculer entre **joueur** et **spectateur** avant le lancement. Il faut au moins 2 joueurs.
5. L'hôte clique sur **Lancer la partie**.

En cours de partie, on peut rejoindre en spectateur. Un joueur qui rafraîchit la page ou perd sa connexion retrouve sa place automatiquement.

## But du jeu

Chaque joueur démarre avec des dés cachés sous son gobelet (5 par défaut, réglable de 1 à 5). Les joueurs font des enchères sur le **nombre total de dés d'une certaine valeur présents sur toute la table**, y compris ceux des autres, qu'on ne voit pas.

**Le dernier joueur à posséder au moins un dé remporte la partie.**

## Déroulement d'une manche

1. Chaque joueur lance ses dés en secret et ne voit que les siens.
2. Le premier joueur annonce une enchère, par exemple « 3 × 4 » (« au moins trois dés de valeur 4 sur la table »).
3. À tour de rôle, chaque joueur doit soit **surenchérir**, soit crier **Parano !**.
4. Quand quelqu'un crie Parano !, tous les dés sont révélés et on compte.

### Les Pélicans (face 1) sont des jokers

- Les dés de valeur **1** (Pélicans) comptent comme des jokers : ils s'ajoutent à la valeur annoncée.
- On **ne peut pas parier sur les 1**.
- Exemple : l'enchère est « 7 × 4 ». À la révélation, il y a 4 dés de 4 et 3 Pélicans : le total est 7, l'enchère est réussie.

### Surenchérir

L'enchère doit être supérieure à la précédente :

| Cas | Règle | Exemple (après 3 × 4) |
|---|---|---|
| Même valeur | Augmenter la quantité | 4 × 4 |
| Valeur plus haute | Garder la même quantité ou l'augmenter | 3 × 5, 3 × 6, 4 × 5 |
| Valeur plus basse | Obligatoirement augmenter la quantité | 4 × 2, 4 × 3 |

### Crier « Parano ! »

Tu penses que l'enchère précédente est trop haute ? Clique sur **Parano !**. Tous les dés sont révélés et comptés (Pélicans compris) :

- **Moins de dés que l'enchère** : celui qui l'a annoncée perd 1 dé.
- **Autant ou plus** : c'est toi, qui as crié Parano !, qui perds 1 dé.

Le joueur qui vient de perdre un dé commence la manche suivante (si c'est un joueur éliminé, c'est le suivant à table). Il lance la manche en cliquant sur **Manche suivante**. Un joueur sans dé est éliminé, mais il reste dans la partie en spectateur et voit les dés de tout le monde.

### Manche Palifico

Quand un joueur tombe à **1 seul dé pour la première fois** et qu'il reste **plus de 2 joueurs**, la manche suivante est **Palifico** (un bandeau rouge l'indique) :

- Le joueur qui commence choisit librement la valeur.
- Tous les autres doivent ensuite enchérir sur **cette même valeur**, en augmentant uniquement la quantité.
- Il est donc impossible de changer de face pendant cette manche.

Chaque joueur n'a droit à une manche Palifico par partie. Avec 1 dé au départ, il n'y en a jamais, puisqu'on est éliminé directement.

## Pour l'hôte

- Choisir le nombre de dés de départ dans le salon.
- Retirer un joueur ou un spectateur avec le **×** sur son siège.
- Si le joueur qui doit lancer la manche suivante est déconnecté, l'hôte peut la lancer à sa place.
- Rejouer à la fin de la partie avec **Rejouer** (le réglage des dés est conservé).
- Si l'hôte se déconnecte, le rôle passe à un autre joueur connecté.

## Héberger le jeu

Application Node.js (Express + WebSocket), sans base de données : les parties sont gardées en mémoire et supprimées après 3 h d'inactivité. Un redéploiement efface donc les parties en cours.

```
Dockerfile
package.json
server.js
public/
  index.html
```



Sous Dokploy : application en mode Dockerfile depuis votre dépôt Git, puis dans l'onglet Domains, ajouter votre domaine avec le port **3000** et HTTPS. Les WebSockets passent sans réglage particulier. L'adresse `/health` répond `ok` pour les contrôles de santé.

En local :

```
npm install
npm start      # http://localhost:3000
```
