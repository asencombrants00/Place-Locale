# PLACE LOCALE — version GitHub Pages améliorée

Cette version conserve la structure multi-pages et l’identité visuelle Place Locale (palette orange `#FE5E04`, typographies, navigation et composition générale) tout en retirant les annonces de démonstration.

## Mise en place

1. Décompressez l’archive.
2. Envoyez les fichiers du projet à la racine du dépôt GitHub Pages, en conservant les dossiers d’images et le workflow `.github` déjà présents dans votre dépôt d’origine.
3. Dans GitHub : **Settings → Pages → Build and deployment**, choisissez **GitHub Actions** si le dépôt utilise le workflow initial.
4. Vérifiez le déploiement dans l’onglet **Actions**.

Les fichiers fournis dans cette archive sont les fichiers sources HTML, CSS, JavaScript et la documentation. Les ressources graphiques référencées dans les pages (`assets/logo-place-locale.png`, `assets/seconde-vie-appareils.png`, etc.) ne faisaient pas partie des fichiers transmis dans cette conversation : recopiez le dossier `assets` original dans le même emplacement pour conserver le logo et les illustrations.

## Améliorations apportées

- **Comment ça marche :** présentation du service, parcours utilisateur et section environnementale avec données contextualisées et liens vers les sources ADEME, ministère et réseau Envie.
- **Professionnels :** suppression de la mention tarifaire envisagée.
- **Photos :** sélection multiple de photos depuis l’appareil, aperçu et compression locale avant enregistrement.
- **Dépôt d’annonce :** suppression du champ de nom libre ; le vendeur et la ville proviennent du profil de compte.
- **Inscription :** suggestions de communes et codes postaux fondées sur l’API officielle `geo.api.gouv.fr`, filtrée sur le code région 84 (Auvergne-Rhône-Alpes). Les résultats couvrent les communes et leurs codes postaux ; choisir une suggestion renseigne aussi le département.
- **Illustrations :** remplacement des symboles de catégories et des icônes d’étapes par des SVG intégrés.
- **Couleur et interactions :** orange principal aligné sur `#FE5E04`, animations discrètes et respect de la préférence de réduction des animations.
- **Annonces :** suppression des annonces codées en dur ; l’espace reste vide tant qu’aucune annonce n’a réellement été publiée.

## Limite essentielle : authentification et annonces partagées

Le site demeure un **site statique GitHub Pages**. Le formulaire de connexion et celui d’inscription sont préparés côté interface, mais ne créent pas de compte réel et ne vérifient pas de mot de passe. Aucun mot de passe n’est stocké dans le navigateur. Le dépôt est verrouillé tant qu’une session utilisateur vérifiée fournie par `window.PLACE_LOCALE_AUTH.session` n’est pas fournie par un service d’authentification.

Pour activer le fonctionnement demandé en production, il faut connecter un backend (par exemple Supabase) avec :
- Authentification par e-mail et mot de passe, gestion des sessions et récupération de mot de passe ;
- table `profiles` reliée à l’identifiant Auth, contenant le nom, le type de compte, la commune, le code postal et le département ;
- table `listings` avec propriétaire `user_id`, informations de l’appareil et dates ;
- stockage privé/public contrôlé pour les photos ;
- règles Row Level Security empêchant un membre de modifier les annonces d’un autre ;
- chargement des annonces publiées depuis la base de données au lieu du stockage local.

**Ne déployez pas une authentification artisanale en localStorage :** elle ne sécuriserait pas les comptes ni les annonces. Le `localStorage` de cette version ne sert qu’à conserver les favoris et les annonces locales du navigateur ; ces données ne sont ni partagées ni considérées comme des publications vérifiées.

## Données environnementales

Les chiffres de la section écologique sont accompagnés de leur périmètre. En particulier, le résultat de 49 fois inférieur au niveau climatique concerne le procédé de reconditionnement étudié par Envie et ne doit pas être interprété comme une garantie applicable à chaque annonce d’occasion. L’impact de la consommation électrique à l’usage, l’âge de l’appareil, son efficacité énergétique et les transports restent à considérer.

## Pages

- `index.html` : accueil
- `annonces.html` : annonces réelles et filtres
- `categories.html` : catégories
- `fonctionnement.html` : étapes et engagement environnemental
- `professionnels.html` : espace professionnel
- `favoris.html` : favoris locaux
- `connexion.html` : connexion (interface prête pour le backend)
- `inscription.html` : inscription et autocomplétion des communes
- `deposer-une-annonce.html` : dépôt protégé par session

