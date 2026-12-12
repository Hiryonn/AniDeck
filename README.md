# AniDeck

Jeu de collection de personnages d'animés (Ednid Factory). Tout le monde peut avoir la même carte.

- **Règles** : `src/cards.js` (raretés, chances, éclats, recharge, échanges). Les valeurs à régler sont en haut du fichier.
- **Personnages et raretés** : `src/pool.js`. 150 animés de départ (joueurs AniRate, puis les plus connus), mis à jour chaque lundi. Tout autre animé s'ajoute par la recherche, dans Albums. Rareté selon l'importance dans la série (rôle et rang dans la distribution).
- **En ligne** : `src/cloud.js`, tables dans `ednid-factory/supabase/anideck.sql`. Sans elles, le jeu marche en local, sans échanges.
- **Succès** : `ednid-game.json` et `src/succes.js`.
- Données : `%APPDATA%\AniDeck\data`. La collection appartient au PC du joueur : le jeu ne cherche pas à empêcher la triche.

`lancer.bat` pour essayer, `node test/run.js` pour les tests, `electron test/captures.js <dossier>` pour des captures sans fenêtre.
