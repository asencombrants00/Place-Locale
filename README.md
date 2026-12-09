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


## Pages et ajustements ajoutés (9 décembre 2026)

- `deposer-une-annonce.html` : formulaire dédié, responsive, avec titre, catégorie, marque, prix, état, description, ville, code postal, téléphone et photos. La publication utilise les tables et le stockage déjà prévus dans le code (`listings`, `listing_photos`, `listing-photos`) et reste soumise à la validation du compte.
- `fonctionnement.html` : parcours utilisateur, CGU et mentions légales.
- `confidentialite.html` : informations de confidentialité et droits RGPD.
- `mon-compte.html` : présentation harmonisée avec l’orange Place Locale et la navigation commune.
- `connexion.html` : formulaire de connexion relié au client Supabase initialisé par `app.js`.
- `messagerie.html` / `messagerie.js` : chargement du client Supabase commun et interface mobile améliorée.

**À terminer avant mise en production :** la migration SQL `backend/supabase-messaging.sql` n’était pas incluse dans les fichiers fournis. Les tables et fonctions RPC `pl_conversations`, `pl_messages`, `pl_start_conversation`, `pl_send_message`, `pl_send_offer` et `pl_block_user` doivent donc être présentes et correctement sécurisées dans le projet Supabase pour activer les échanges. Aucun schéma de base ni donnée existante n’a été modifié par ces fichiers.

Les CGU et la politique de confidentialité constituent un projet rédigé, mais les informations absentes des éléments transmis restent explicitement à compléter : forme juridique, ville/code postal, e-mail professionnel, coordonnées complètes de l’hébergeur, durées de conservation exactes et médiateur de la consommation si applicable. Une vérification juridique est nécessaire avant publication définitive.


## Correctif Supabase pour la publication d'annonces

Après avoir déployé les fichiers, exécuter le contenu de `supabase-fix-permissions.sql` dans **Supabase → SQL Editor**. Ce script accorde aux membres authentifiés la lecture de leur propre ligne `profiles`, nécessaire au contrôle du compte avant publication. Il ne modifie aucune donnée existante.
