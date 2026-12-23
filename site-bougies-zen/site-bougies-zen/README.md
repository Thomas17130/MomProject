# Site ManouCréa

## Démarrer le site

Le catalogue, l'administration et l'envoi du formulaire nécessitent le serveur Node.js. N'ouvrez pas les pages HTML directement dans le navigateur.

1. Installez Node.js 20 ou une version LTS plus récente.
2. Depuis la racine du dépôt, installez les dépendances verrouillées avec `npm ci`.
3. Copiez `.env.example` vers `.env`.
4. Dans `.env`, remplacez les valeurs d'exemple. `SESSION_SECRET` doit contenir au moins 32 caractères aléatoires et `ADMIN_PASSWORD` au moins 16 caractères. Générez un secret avec `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"` et choisissez un mot de passe unique dans un gestionnaire de mots de passe.
5. Depuis la racine du dépôt, lancez `npm start`, puis ouvrez `http://localhost:3000`.

La page d'administration est accessible directement à `http://localhost:3000/admin.html` ; aucun lien vers elle n'est affiché aux visiteurs. Ajoutez cette adresse à vos favoris pour y accéder facilement. L'adresse n'est pas une protection : l'accès reste protégé par le mot de passe administrateur.

## Configuration e-mail

Le formulaire demande l'adresse e-mail, le prénom, le nom, le téléphone et le message. Il envoie ces coordonnées depuis le serveur avec SMTP et utilise l'adresse saisie par le visiteur comme adresse de réponse. Si le visiteur coche la case correspondante, il reçoit également une copie cachée du message. Renseignez `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` et `CONTACT_TO` dans `.env`. Ces paramètres sont fournis par votre hébergeur e-mail. Sans ces valeurs, le site signale que l'envoi n'est pas configuré.

Ne publiez jamais `.env` et ne partagez pas le mot de passe SMTP. En production, configurez ces variables dans l'espace sécurisé de votre hébergeur et servez le site en HTTPS.

## Sécurité et mise en production

- Les réponses appliquent des en-têtes de sécurité et une politique CSP. Les formulaires vérifient l'origine, limitent la taille des requêtes et appliquent une limitation de débit.
- Utilisez HTTPS en production. Le cookie d'administration est alors `Secure`, `HttpOnly`, `SameSite=Strict`, limité à `/` et protégé par le préfixe `__Host-`.
- Définissez `NODE_ENV=production` dans la configuration de l'hébergeur pour activer les protections spécifiques à la production ; gardez `NODE_ENV=development` uniquement en local.
- En production, définissez `PUBLIC_ORIGIN` à l'origine HTTPS exacte du site (par exemple `https://exemple.fr`). Le serveur refuse de démarrer sans cette valeur et l'utilise pour valider l'origine et l'hôte des connexions d'administration.
- `TRUST_PROXY_HOPS` vaut `0` par défaut. Derrière un reverse proxy HTTPS, réglez-le sur le nombre exact de proxies de confiance entre Internet et l'application. Ne l'activez pas si les clients peuvent se connecter directement au serveur.
- Les sessions et la limitation des tentatives de connexion sont stockées en mémoire : n'exécutez qu'une seule instance serveur. Pour plusieurs instances, configurez un stockage partagé pour les sessions et le limiteur avant d'activer la montée en charge.
- Le stockage de session est en mémoire, borné et nettoyé automatiquement. Il convient à une seule instance : les sessions disparaissent au redémarrage. Pour plusieurs instances ou une disponibilité persistante, configurez un stockage de sessions partagé et un stockage partagé pour les limites de débit auprès de l'hébergeur.
- Placez l'application derrière le proxy HTTPS de l'hébergeur ou un service de protection adapté, et n'exposez publiquement que le port HTTPS. Une application seule ne peut pas garantir une protection contre les attaques volumétriques ou les indisponibilités de son fournisseur.
- Avant chaque publication, exécutez `npm test` et `npm audit`. N'exposez pas le serveur d'administration ou le port Node directement si votre hébergeur fournit un proxy HTTPS.
- Sauvegardez `data/products.json` et gardez les dépendances à jour. Le formulaire de contact nécessite une configuration SMTP valide.

## Catalogue et administration

- `eft.html` et `lahochi.html` : pages dédiées aux pratiques EFT et LaHoChi, accessibles depuis le menu « Mes autres pratiques ».
- `catalogue.html` : recherche et filtres par Cadres, Composition, Noël, Plaisir d'offrir, Portes clés, Sérénité et Tendresse.
- `produit.html` : fiche détaillée ouverte depuis le catalogue, avec photo, description, prix et référence.
- `admin.html` : connexion, gestion des produits et de leurs photos, des événements à venir et des images du carrousel.
- `data/products.json` : données du catalogue, modifiées par le serveur et partagées par les visiteurs.
- `data/events.json` et `data/carousel.json` : événements et photos affichés sur la page d'accueil.

Les photos se sélectionnent depuis l'administration et sont enregistrées dans `images/uploads` (JPG, PNG ou WebP, 8 Mo maximum par image). Faites une copie des fichiers JSON et du dossier `images/uploads` avant toute migration ou déploiement. Pour une mise en production avec plusieurs instances serveur, utilisez un stockage partagé pour les données et les images, ainsi qu'un stockage de sessions persistant.
