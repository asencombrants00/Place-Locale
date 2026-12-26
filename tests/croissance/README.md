# Vérifications locales de croissance

Depuis la racine du dépôt, avec Node 24, PGlite (@electric-sql/pglite), Python 3 et Chromium pour Playwright installés dans un environnement de test, lancer les quatre commandes suivantes.

```sh
node tests/croissance/database.mjs
node tests/croissance/register.mjs
python tests/croissance/parcours.py
python tests/croissance/offline.py
```

La base de test est en mémoire. Le jeu minimal de tables et de fonctions sert uniquement à ce test. Ne jamais exécuter fixture.sql sur un projet Supabase. Les inscriptions sont simulées, les appels vers les services externes sont remplacés et aucun paiement ni message réel n’est envoyé. Le test hors connexion démarre un serveur temporaire sur la boucle locale.

La migration de production est supabase/migrations/20261226203000_croissance.sql. Elle s’appuie sur les tables, les fonctions et les déclencheurs déjà présents sur Place Local. Appliquer avant le déploiement de register-account et du site. La validation des parrainages nécessite un compte administrateur avec second facteur. Une annulation bloque un crédit disponible, conserve les traces et ne retire pas de durée à une remontée déjà utilisée.

Les tests en mémoire ne reproduisent pas les courses entre plusieurs sessions réseau, les politiques complètes du serveur, la réception des e-mails ni les contrôles d’identité réels.
