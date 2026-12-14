# Audit préproduction — Place Locale

Date : 14 décembre 2026  
Branche : `audit-improvements-preprod-20261214`  
Périmètre : dépôt GitHub, pages et scripts actifs, schéma Supabase et avis de sécurité, fonctions Edge actives, configuration de paiement visible dans le code. Cette branche n’a pas été publiée sur le site.

## Changements préparés

- La page Catégories n’est plus recouverte par la fenêtre « Continuer sur le site » qui bloquait les clics.
- L’entrée d’administration est mise en évidence sur Connexion. Pour les téléphones incompatibles avec l’application TOTP, l’écran d’administration propose un lien de sécurité par e-mail ; celui-ci dépend d’un SMTP fonctionnel.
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
4. **Inscription / authentification** : le code de `register-account` crée encore les comptes en marquant leur e-mail comme confirmé et ne montre pas de limitation de débit applicative. C’est un risque d’usurpation d’adresse et d’abus d’inscription. La correction fiable nécessite un envoi de confirmation réel (SMTP configuré) et un mécanisme de limitation côté serveur. Les paramètres et secrets de production n’ont pas été modifiés.
5. **Protection des mots de passe** : l’avis de sécurité Supabase indique que la vérification des mots de passe compromis est désactivée. C’est un réglage Auth du projet de production; aucune modification n’a été faite.
6. **Fonctions privilégiées** : l’avis Supabase signale 14 fonctions `SECURITY DEFINER` exécutables par `authenticated`. Leur exposition est intentionnelle pour certaines opérations, mais chaque contrôle d’identité et d’autorisation doit être revu avant commercialisation. La table de challenges admin a RLS sans policy; ne pas ajouter de policy publique.
7. **Échelle** : l’audit Supabase relève 17 clés étrangères non indexées, plusieurs policies permissives en doublon et un index dupliqué sur les favoris. À corriger dans une migration vérifiée en préproduction lorsque l’environnement de test sera disponible.
8. **Paiements** : le compte Stripe accessible est en mode live. Aucun appel de mutation ni aucun paiement n’a été effectué. Les deux offres de boost sont bien actives dans Supabase à 2,99 € / 7 jours et 8,99 € / 30 jours. Le code de la branche prépare les sessions Stripe, mais une cause de panne a été corrigée : les fonctions Edge n’autorisaient que l’origine `www.place-local.fr` alors que le site fourni est `place-local.fr`. L’autorisation CORS et les URLs de retour sont maintenant construites pour les deux domaines. Ce correctif n’est pas encore déployé ; le parcours réel ne peut être confirmé qu’avec Stripe test et une préproduction.
9. **E-mail admin** : le compte propriétaire est déjà confirmé et autorisé dans la table d’administration ; aucun facteur TOTP vérifié n’est actuellement inscrit. L’écran propose donc le lien e-mail comme seconde étape sans application à installer. L’envoi Supabase a toutefois atteint sa limite. Un fournisseur SMTP dédié et une configuration test restent nécessaires avant de confirmer que le MFA fonctionne de façon fiable.
10. **Politique et conformité de plateforme** : la migration d’hébergement et la validation juridique doivent précéder toute publication de ces mentions ou des tarifs.

## Vérifications faites

- Contrôles statiques des changements de navigation, des libellés, des SVG, de l’expiration de la bannière, du filtrage des annonces retirées, des versions de cache et du filtrage CORS des deux domaines autorisés.
- Contrôle en lecture seule des options de boost actives et de leurs tarifs.
- Vérification des références de couleurs des pages et fichiers CSS actifs : aucun bleu, vert ou rouge distinct ne subsiste dans les valeurs hexadécimales analysées.
- Contrôle visuel des pages publiques de production effectué avant ce lot; ce lot lui-même n’a pas été déployé ni testé dans un navigateur de préproduction.
- Les parcours de création de compte, dépôt/suppression d’annonce, messages, notifications, Stripe et affichage mobile nécessitent un environnement non productif avec compte de test. Ils n’ont pas été déclarés testés.

## Références officielles à revoir

- [Limites de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [Mentions légales d’un site professionnel](https://entreprendre.service-public.gouv.fr/vosdroits/F37351)
- [Médiation des litiges de la consommation](https://entreprendre.service-public.gouv.fr/vosdroits/F33338)
