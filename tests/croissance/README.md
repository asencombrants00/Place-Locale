# Vérifications locales de croissance

Depuis la racine du dépôt, avec Node 24, PGlite (@electric-sql/pglite), Python 3 et Chromium pour Playwright installés dans un environnement de test, lancer les huit commandes suivantes.

```sh
node tests/croissance/database.mjs
node tests/croissance/register.mjs
node tests/croissance/push.mjs
node tests/croissance/reviews.mjs
python tests/croissance/pilotage.py
python tests/croissance/consent.py
python tests/croissance/parcours.py
python tests/croissance/offline.py
```

La base de test est en mémoire. Le jeu minimal de tables et de fonctions sert uniquement à ce test. Ne jamais exécuter fixture.sql sur un projet Supabase. Les inscriptions sont simulées, les appels vers les services externes sont remplacés et aucun paiement ni message réel n’est envoyé. Le test hors connexion démarre un serveur temporaire sur la boucle locale.

La migration de production est supabase/migrations/20261226203000_croissance.sql. Elle s’appuie sur les tables, les fonctions et les déclencheurs déjà présents sur Place Local. Appliquer avant le déploiement de register-account et du site. La validation des parrainages nécessite un compte administrateur avec second facteur. Une annulation bloque un crédit disponible, conserve les traces et ne retire pas de durée à une remontée déjà utilisée.

Les tests en mémoire ne reproduisent pas les courses entre plusieurs sessions réseau, les politiques complètes du serveur, la réception des e-mails ni les contrôles d’identité réels.

## Notifications sur appareil

Après la migration de croissance, appliquer 20261226205500_push.sql et déployer place-push. La fonction utilise un ticket aléatoire de base de données valable deux minutes et à usage unique, sans authentification JWT de la passerelle. Les RPC de remise et de création des clés sont réservées au rôle de service. Pour une première installation uniquement, lancer `select pl_internal.queue_push(null) where not exists(select from pl_internal.push_config)` depuis le rôle de déploiement. Seule la clé publique est envoyée au navigateur. Les clés privées restent côté serveur dans Vault. Ne jamais republier un secret dans le dépôt. La désactivation individuelle et globale est dans les préférences du compte. Les tests simulent le navigateur et les fournisseurs de notifications.

Pour les réponses aux offres, le blocage et les notes, appliquer 20261226210500_transactions.sql après la migration de croissance. Une note exige une seule contrepartie avec une offre acceptée, la déclaration de vente sur Place Local et la confirmation de réception par cet acheteur. Le site ne certifie pas le paiement entre particuliers.
