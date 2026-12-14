# Mon matin

Appli iPhone : météo du matin, couleur Tempo EDF et carburant le moins cher autour de soi.
En ligne sur https://dje057.github.io/Mon-Matin/

## Vérifications avant chaque mise en ligne

    NODE_PATH=/opt/npm-tools/node_modules node tests/ecrans.test.js

Les tests ouvrent l'appli dans un vrai navigateur avec des données simulées
(météo, prix, ruptures, Tempo) et vérifient les trois onglets, l'alerte jour rouge,
le fonctionnement sans Internet et l'absence d'erreur.

Si GitHub refuse une mise en ligne à cause d'une panne de son côté,
elle est relancée toute seule (jusqu'à 3 essais).
