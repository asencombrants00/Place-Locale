# PLACE LOCALE — version GitHub Pages

Cette version est un site **statique multi-pages**, conçu pour être publié directement dans le dépôt GitHub Pages `PLACE-LOCALE` (sans Next.js, Node ou serveur).

## Installation

1. Décompressez l'archive.
2. Ouvrez le dossier `place-locale-ameliore`.
3. Envoyez les fichiers HTML, `app.js`, `messagerie.js`, `styles.css` et le dossier `backend` à la racine du dépôt GitHub. Conservez les ressources graphiques originales dans `assets/` si elles sont déjà présentes dans votre dépôt.
4. Dans GitHub, ouvrez **Settings → Pages** et sélectionnez la méthode de publication déjà configurée pour votre dépôt. Si vous utilisez GitHub Actions, conservez votre workflow de publication existant.

Le site sera publié à l'adresse `https://asencombrants00.github.io/PLACE-LOCALE/`.

## Pages séparées

- `index.html` : accueil et fenêtre de bienvenue « Continuer sur le site ».
- `annonces.html` : toutes les annonces et les filtres.
- `categories.html` : catégories d'appareils.
- `fonctionnement.html` : explication des étapes.
- `professionnels.html` : espace de présentation des professionnels.
- `favoris.html` : favoris enregistrés dans le navigateur.
- `messagerie.html` : interface de messagerie (backend Supabase à connecter).
- `connexion.html` : formulaire de connexion de démonstration.
- `inscription.html` : formulaire d'inscription de démonstration.
- `deposer-une-annonce.html` : formulaire de dépôt de démonstration.

Chaque onglet du menu ouvre maintenant une page distincte. Les catégories conduisent à la page des annonces avec le filtre correspondant.

## Identité visuelle

- Orange principal repris du visuel fourni : `#FE5E04`.
- Noir : `#191919`.
- Gris utilisé avec parcimonie pour les informations secondaires.
- Le visuel « La seconde vie, c'est ici ! » fourni est intégré dans le bloc illustré de l'accueil.
- Logo : `assets/logo-place-locale.png`.

## Limites à connaître

GitHub Pages héberge uniquement des fichiers statiques. Aucune annonce fictive n’est affichée. Les annonces créées dans cette version locale et les favoris sont conservés dans le navigateur de l’utilisateur (`localStorage`) et ne sont pas partagés entre les membres. Les formulaires de connexion et d'inscription sont visuels et ne créent pas encore de comptes partagés. La messagerie, les e-mails, la modération, les paiements et l'administration sécurisée nécessitent un backend séparé (par exemple Supabase avec des fonctions serveur hébergées ailleurs).

Ne placez jamais de clé secrète dans ce dépôt public.


## Messagerie, offres, téléphone et blocage (nouveau)

- `messagerie.html` / `messagerie.js` : interface de conversations, messages privés, offres et blocage.
- `backend/supabase-messaging.sql` : première migration SQL Supabase avec Row Level Security (RLS), création de conversation, envoi de messages/offres, blocage/déblocage et lecture conditionnelle du téléphone.
- Le formulaire d'annonce ajoute un numéro de contact et la case « Masquer mon numéro de téléphone », cochée par défaut. Le bouton « Appeler » n'est affiché que si le numéro existe et que le vendeur l'a rendu visible.

**Important : cette fonctionnalité n'est pas encore active en production.** Il faut créer/configurer un projet Supabase, exécuter le SQL, initialiser le client Supabase dans le site, relier les comptes utilisateurs et remplacer le stockage local des annonces par `public.pl_listings`. La table backend créée par la migration est une base minimale à raccorder au vrai formulaire de publication. Tant que cette liaison n'est pas faite, la page de messagerie affiche clairement qu'elle n'est pas connectée et aucun message n'est prétendu envoyé.

La migration protège les messages par participant et empêche l'envoi après blocage. Le numéro n'est pas accessible par une lecture directe de la table : il passe par la fonction `pl_get_listing_phone` qui vérifie le choix du vendeur. Ne jamais publier la clé `service_role`; seule une clé `anon`/publique peut être intégrée au navigateur.


## Recherche avancée
- Nouvelle page `recherche.html` et lien « Recherche » dans la navigation commune.
- Recherche par mot-clé et ville/code postal, filtres catégorie/état/département/budget/type de vendeur et tri par date/prix.
- Les recherches sont partageables via les paramètres d'URL (`q`, `lieu`, `categorie`).
- Les résultats restent limités aux annonces réellement présentes dans la source de données ; aucune annonce fictive n'est ajoutée.
