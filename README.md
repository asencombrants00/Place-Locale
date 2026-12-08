# PLACE LOCALE

Site vitrine interactif statique pour les petites annonces d'électroménager d'occasion en Auvergne-Rhône-Alpes.

## Publication sur GitHub Pages

1. Décompresser l'archive et envoyer **tout son contenu** à la racine du dépôt `PLACE-LOCALE` (y compris le dossier caché `.github`).
2. Dans GitHub : `Settings` → `Pages` → `Build and deployment` → choisir **GitHub Actions** comme source.
3. Vérifier l'onglet `Actions`. Le workflow « Publier Place Locale sur GitHub Pages » publiera le site après le prochain push sur `main` ou `master`.
4. Le site sera disponible à l'adresse `https://asencombrants00.github.io/PLACE-LOCALE/` après la fin du déploiement.

Aucune compilation ni installation de Node.js n'est nécessaire : cette version est un site HTML/CSS/JavaScript statique conçu pour GitHub Pages.

## Fonctionnalités présentes dans cette version

- Accueil responsive et identité visuelle Place Locale.
- Recherche par mot-clé et localisation.
- Catégories et filtres (état, département, catégorie).
- Cartes d'annonces et fiches détaillées.
- Favoris mémorisés dans le navigateur.
- Formulaire de dépôt de démonstration avec sauvegarde locale dans le navigateur.
- Formulaires de connexion et d'inscription de démonstration.
- Navigation mobile.
- Publication automatique sur GitHub Pages via GitHub Actions.

## Important : limites de la version GitHub Pages

GitHub Pages héberge des fichiers statiques. Cette version est donc un **prototype frontend interactif** : les annonces ajoutées et favoris sont conservés dans le navigateur de l'utilisateur (localStorage), pas dans une base de données partagée. Les annonces exemples sont des données de démonstration. Les formulaires de connexion/inscription ne créent pas encore de comptes et la messagerie ne transmet pas de messages.

Pour activer les comptes réels, la validation manuelle, les annonces partagées entre tous les visiteurs, le stockage photo, les e-mails et l'administration sécurisée, il faudra connecter un backend (par exemple Supabase) et déployer les fonctions serveur sur un hébergeur compatible. Ne jamais placer une clé secrète dans ce dépôt public.

## Personnalisation

- Logo : `assets/logo-place-locale.png`
- Styles : `styles.css`
- Annonces de démonstration et interactions : `app.js`
- Structure de la page : `index.html`
