# Audit préproduction — Place Locale

Date : 14 décembre 2026  
Branche : `audit-improvements-preprod-20261214`  
Périmètre : dépôt GitHub, pages et scripts actifs, schéma Supabase et avis de sécurité, fonctions Edge actives, configuration de paiement visible dans le code. Cette branche n’a pas été publiée sur le site.

## Changements préparés

- La page Catégories n’est plus recouverte par la fenêtre « Continuer sur le site » qui bloquait les clics.
- Les annonces dont le statut est `removed` disparaissent de « Mes annonces » et ne sont plus comptées.
- Le message de bienvenue est limité aux trois premiers jours à compter de `created_at`.
- Le lien de compte affiche « Mon compte » après connexion.
- Le repère de localisation des cartes d’annonce a une taille fixe de 14 px.
- Les catégories et les étapes utilisent des pictogrammes SVG cohérents; les numéros 01/02/03 demandés ont été retirés.
- Les couleurs codées dans les pages et styles actifs ont été normalisées en orange, noir, blanc et gris.
- Les mentions de l’exploitant communiquées par le propriétaire ont été renseignées dans le brouillon des mentions légales et les liens de contact utilisent l’adresse fournie.
- Les conditions tarifaires du compte professionnel et des boosts reflètent les tarifs affichés dans le code : 6,99 € en paiement unique, puis 2,99 € / 7 jours et 8,99 € / 30 jours par boost.

## Architecture et données observées

- Frontend statique multi-pages en HTML/CSS/JavaScript.
- Authentification, profils, annonces, photos, favoris, messagerie, notifications et paiements dans Supabase/Postgres.
- Fonctions Edge actives : `register-account`, `create-checkout-session`, `stripe-webhook` et une fonction `rapid-action` absente du dépôt.
- Les tables publiques inspectées ont RLS activée. Les données agrégées consultées montrent un petit volume; aucun contenu de profil, message ou annonce n’a été lu ou modifié.
- Aucun paiement, aucune migration, aucun changement de paramètre Supabase, aucune suppression de donnée et aucune sauvegarde n’ont été effectués.

## Points de blocage avant commercialisation

1. **Hébergement** : le dépôt utilise GitHub Pages. La documentation officielle indique que Pages n’est pas destiné aux sites qui facilitent des transactions commerciales. Place Locale prévoit des inscriptions professionnelles et des boosts payants; l’hébergement de production doit être déplacé avant l’ouverture commerciale.
2. **Médiation** : la demande de supprimer toute référence à un médiateur n’a pas été appliquée comme une déclaration d’exemption. Le guide officiel Service-Public indique qu’un professionnel qui vend des services à des consommateurs doit normalement désigner un médiateur, sauf activité exclusivement B2B. Le modèle tarifaire de Place Locale rend ce point à confirmer juridiquement. Aucun médiateur n’a été inventé.
3. **Hébergement légal** : GitHub Pages est décrit uniquement dans le brouillon préproduction; le contact téléphonique de l’hébergeur et le fournisseur de production doivent être établis avant les mentions définitives.
4. **Inscription / authentification** : la fonction publique `register-account` crée actuellement des comptes avec e-mail déjà confirmé et n’a pas de limitation de débit applicative visible dans son code. Il faut configurer un envoi SMTP fiable et valider l’adresse avant d’autoriser les fonctionnalités membres.
5. **Protection des mots de passe** : l’avis de sécurité Supabase indique que la vérification des mots de passe compromis est désactivée. C’est un réglage Auth du projet de production; aucune modification n’a été faite.
6. **Fonctions privilégiées** : l’avis Supabase signale 14 fonctions `SECURITY DEFINER` exécutables par `authenticated`. Leur exposition est intentionnelle pour certaines opérations, mais chaque contrôle d’identité et d’autorisation doit être revu avant commercialisation. La table de challenges admin a RLS sans policy; ne pas ajouter de policy publique.
7. **Échelle** : l’audit Supabase relève 17 clés étrangères non indexées, plusieurs policies permissives en doublon et un index dupliqué sur les favoris. À corriger dans une migration vérifiée en préproduction lorsque l’environnement de test sera disponible.
8. **Paiements** : le compte Stripe accessible est en mode live. Aucun appel de mutation ni aucun paiement n’a été effectué. Les parcours Stripe restent à vérifier uniquement avec une configuration test distincte.
9. **E-mail admin** : le flux de double vérification dépend des e-mails Supabase et a déjà rencontré une limite d’envoi. Un fournisseur SMTP dédié et une configuration test sont nécessaires avant de prétendre que le MFA par e-mail fonctionne de façon fiable.
10. **Politique et conformité de plateforme** : la migration d’hébergement et la validation juridique doivent précéder toute publication de ces mentions ou des tarifs.

## Vérifications faites

- Contrôles statiques des changements de navigation, des libellés, des SVG, de l’expiration de la bannière, du filtrage des annonces retirées et des versions de cache.
- Vérification des références de couleurs des pages et fichiers CSS actifs : aucun bleu, vert ou rouge distinct ne subsiste dans les valeurs hexadécimales analysées.
- Contrôle visuel des pages publiques de production effectué avant ce lot; ce lot lui-même n’a pas été déployé ni testé dans un navigateur de préproduction.
- Les parcours de création de compte, dépôt/suppression d’annonce, messages, notifications, Stripe et affichage mobile nécessitent un environnement non productif avec compte de test. Ils n’ont pas été déclarés testés.

## Références officielles à revoir

- [Limites de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [Mentions légales d’un site professionnel](https://entreprendre.service-public.gouv.fr/vosdroits/F37351)
- [Médiation des litiges de la consommation](https://entreprendre.service-public.gouv.fr/vosdroits/F33338)
