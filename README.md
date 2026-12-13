# PLACE LOCALE — version GitHub Pages

Cette version est un site **statique multi-pages**, conçu pour être publié directement dans le dépôt GitHub Pages `PLACE-LOCALE` (sans Next.js, Node ou serveur).

## Installation

1. Décompressez l'archive.
2. Ouvrez le dossier `place-locale-gh`.
3. Envoyez **tout le contenu** de ce dossier à la racine du dépôt GitHub, en conservant le dossier caché `.github`.
4. Dans GitHub, ouvrez **Settings → Pages → Build and deployment**.
5. Sélectionnez **GitHub Actions** comme source.
6. Dans l'onglet **Actions**, attendez que le workflow « Publier Place Locale sur GitHub Pages » soit terminé.

Le site sera publié à l'adresse `https://asencombrants00.github.io/PLACE-LOCALE/`.

## Pages séparées

- `index.html` : accueil et fenêtre de bienvenue « Continuer sur le site ».
- `annonces.html` : toutes les annonces et les filtres.
- `categories.html` : catégories d'appareils.
- `fonctionnement.html` : explication des étapes.
- `professionnels.html` : espace de présentation des professionnels.
- `favoris.html` : favoris enregistrés dans le navigateur.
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

GitHub Pages héberge uniquement des fichiers statiques. Les annonces de démonstration sont intégrées au site ; les annonces ajoutées et favoris sont conservés dans le navigateur de l'utilisateur (`localStorage`). Les formulaires de connexion et d'inscription sont visuels et ne créent pas encore de comptes partagés. La messagerie, les e-mails, la modération, les paiements et l'administration sécurisée nécessitent un backend séparé (par exemple Supabase avec des fonctions serveur hébergées ailleurs).

Ne placez jamais de clé secrète dans ce dépôt public.
