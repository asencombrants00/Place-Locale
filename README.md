# Place Local

Place Local est une marketplace régionale consacrée à l’achat, la vente et au réemploi d’électroménager d’occasion en Auvergne-Rhône-Alpes. Le dépôt contient un site statique multi-pages connecté à Supabase.

## Architecture actuelle

- Frontend : HTML, CSS et JavaScript sans framework ni étape de compilation.
- Authentification et données : Supabase Auth, Postgres avec Row Level Security, Storage et Realtime.
- Backend : fonctions Supabase Edge pour l’inscription, la création de sessions Stripe Checkout et le traitement des webhooks.
- Paiements : Stripe pour l’inscription professionnelle et les options de boost.
- Localisation : API officielle geo.api.gouv.fr.
- GitHub Pages publie actuellement le site sur le domaine indiqué dans `CNAME`. Les branches de revue ne doivent pas être déployées.

Les principales pages sont `index.html`, `recherche.html`, `annonces.html`, `categories.html`, `mon-compte.html`, `messagerie.html`, `notifications.html`, `professionnels.html` et `fonctionnement.html`. Les scripts principaux sont `app.js`, `admin.js`, `messagerie.js` et `notifications.js`. Les fonctions backend sont dans `supabase/functions/`; les migrations versionnées sont dans `database/`.

## Sécurité et environnement

- La clé Supabase intégrée au frontend est une clé publique `publishable`; elle ne doit jamais être remplacée par une clé secrète ou `service_role`.
- Les secrets Stripe et Supabase doivent rester dans les variables d’environnement du projet, jamais dans le frontend ou le dépôt.
- La création de compte est une fonction publique. Elle doit être protégée contre l’abus et vérifier l’adresse e-mail avant d’autoriser les actions du compte.
- Les changements de schéma doivent être préparés dans une migration puis vérifiés sur un environnement Supabase non productif avant tout déploiement.
- Les tests de parcours doivent utiliser un compte de test et Stripe test mode; ne jamais créer de vrai paiement pendant les vérifications.

## Blocage d’hébergement avant commercialisation

La documentation officielle de GitHub précise que GitHub Pages n’est pas destiné à héberger une activité en ligne qui facilite des transactions commerciales. Place Local prévoit des inscriptions professionnelles et des options payantes : l’hébergement de production doit donc être déplacé vers un service compatible avant une ouverture commerciale. Voir [les limites de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).

## Vérifications avant publication

Exécuter `node tests/journal.cjs`, puis contrôler le catalogue généré avec `python3 scripts/veille.py --check`. Le fichier sitemap.xml regroupe toutes les pages indexables. Les fichiers thématiques servent au diagnostic. Seul le fichier principal est annoncé dans robots.txt. Les vérifications locales indiquent si une page peut être indexée. Le suivi des pages effectivement retenues par Google se fait dans Search Console.
