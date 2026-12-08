# Migration de mainecoorse vers Firestore

Firestore, dans le projet Firebase `mainecoorse`, deviendra la source de données de l’application. La base PostgreSQL, son schéma et ses données resteront intacts. Les opérations de migration sur PostgreSQL s’effectueront en lecture seule.

## 1. Confirmer le périmètre réel

Le dépôt utilise React 19, TypeScript 5.7 et NestJS 10. La Cloud Function `mc` est déployée en v2 dans `us-central1`. Le backend configure encore TypeORM et PostgreSQL. La base Firestore `(default)` du projet `mainecoorse` existe dans `eur3`. Elle contient déjà les collections `clientA` et `websocket`. Le front utilise `websocket/io` et `websocket/io.dev` pour synchroniser les courses.

- Dans Brave avec Codex pour Chrome, ouvrir l’application de référence et relever dans l’onglet Réseau l’origine effective de l’API, ainsi que les chemins, paramètres et formats observés.
- Dans la console Firebase, confirmer le projet `mainecoorse`, la base Firestore visée, les collections existantes et l’identité serveur qui pourra y écrire.
- Comparer les huit modèles TypeORM au catalogue PostgreSQL réel en lecture seule. Relever les tables applicatives, colonnes, contraintes, clés primaires et étrangères, séquences, comptages et éventuelles tables absentes du code. Cartographier également toute table applicative supplémentaire repérée dans la base.

| Table du modèle | Colonnes | Relations |
| --- | --- | --- |
| `articles` | `id`, `label`, `description`, `itemType`, `flag`, `url`, `tags`, `approved` | Référencée par `recetteArticle`, `days`, `divers` et `courses` |
| `recettes` | `id`, `label`, `description`, `link`, `complements`, `itemType`, `flag`, `url`, `tags`, `articlesList`, `approved` | Référencée par `recetteArticle`, `days` et `divers` |
| `recetteArticle` | `id`, `articleId`, `recetteId`, `quantity` | Association N–N entre articles et recettes, avec une quantité par ligne |
| `days` | `id`, `slug`, `articleId`, `recetteId` | Chaque entrée du calendrier référence un article ou une recette. Les deux clés sont déclarées nullables |
| `divers` | `id`, `articleId`, `recetteId` | Chaque entrée « Divers » référence un article ou une recette. Les deux clés sont déclarées nullables |
| `courses` | `id`, `articleId`, `quantity`, `purchased` | Plusieurs lignes peuvent référencer un article selon le modèle. Confirmer l’unicité éventuelle en base |
| `notes` | `oneId`, `notes` | Aucune clé étrangère. L’API utilise `oneId = 1` |
| `settings` | `settingsId`, `flag`, `strict` | Aucune clé étrangère. L’API utilise `settingsId = 1` pour le filtrage du catalogue |

### Inventaire PostgreSQL confirmé en lecture seule

Le catalogue de production contient exactement les huit tables ci-dessus dans le schéma `public`. Les types, clés primaires et clés étrangères ont été relevés sur la connexion de production. La table historique vide `cities` existe uniquement dans la base locale.

| Table | Lignes en production | Séquence de la clé primaire |
| --- | ---: | --- |
| `articles` | 260 | `articles_id_seq` |
| `recettes` | 65 | `recettes_id_seq` |
| `recetteArticle` | 247 | `recetteArticle_id_seq` |
| `days` | 0 | `days_id_seq` |
| `divers` | 2 | `divers_id_seq` |
| `courses` | 10 | `courses_id_seq` |
| `notes` | 1 | `notes_oneId_seq` |
| `settings` | 1 | `settings_settingsId_seq1` |

Les lignes de notes et de réglages d’ID `1` existent. Le catalogue est actuellement filtré sur `quebec` en mode non strict. En production, les colonnes `articles.flag`, `recettes.flag` et `settings.strict` acceptent aussi `null`. Aucune contrainte unique supplémentaire ne porte sur `courses.articleId` ou sur le couple `recetteArticle.recetteId` et `recetteArticle.articleId`. Les lignes actuelles ne contiennent aucun doublon sur ces clés.

## 2. Exporter les réponses API et les données SQL

Créer `ia/exports/` à cette étape et l’ignorer dans Git avant d’y écrire des données. Séparer les captures `api/`, l’export `sql/` et le manifeste. Dans Brave, récupérer les réponses des GET via Réseau ou la console à partir des requêtes et de l’en-tête `maple` observés. Conserver pour chaque capture le chemin, les paramètres, le statut, le type de contenu, l’heure et le corps. Encoder les réponses texte ou vides en JSON avec leur type et conserver les distinctions entre texte vide et corps absent.

| GET sous `/mc` | Données à relever |
| --- | --- |
| `/articles` | Réponse avec les réglages actuels et variantes `?flag=qcoccitan`, `?flag=quebec`, `?flag=occitan`. Dédupliquer par ID dans le rapprochement |
| `/recettes` | Recettes visibles selon les réglages, avec l’ID de chaque article associé et sa quantité |
| `/calendar/days` | Sept groupes par jour. Conserver le `tableIdentifier` de chaque entrée, distinct de l’ID de l’article ou de la recette |
| `/calendar/divers` | Liste complète telle que renvoyée. Conserver le `tableIdentifier` et chaque occurrence |
| `/courses` | Article, quantité et état acheté. La réponse omet l’ID de la ligne de courses |
| `/notes` | Texte ou réponse vide |
| `/settings` | Identifiant, drapeau et mode strict |
| `/settings/flag` | Drapeau courant et format de réponse |
| `/ping` | Réponse de référence pour le contrôle de l’API |

- Relever par le code les contrats des routes d’écriture pour les articles, recettes, courses, notes, réglages et calendrier. Les captures sur la base active se limitent aux GET compatibles avec la lecture seule. Vérifier d’abord la présence des lignes de notes et de réglages d’ID 1, car leurs GET peuvent les créer si elles manquent. Les GET catalogue sans filtre explicite et recettes appellent aussi le service de réglages. Toute capture qui déclencherait cette initialisation passe par une copie isolée avec l’écart indiqué dans le manifeste.
- Exporter toutes les lignes et colonnes des tables applicatives depuis PostgreSQL dans un même instantané cohérent, avec un compte ou une transaction en lecture seule. Cet export fournit les données masquées par le drapeau, les ID de `recetteArticle` et de `courses`, les valeurs stockées dans `recettes.articlesList`, ainsi que les éventuelles entrées sans représentation HTTP.
- Inscrire au manifeste les comptages réels, la couverture des IDs et des relations, les fichiers disponibles et les écarts entre SQL et API. Les estimations de 50 recettes et 200 articles servent de repères.

### Exports réalisés

`node ia/export-postgres.cjs` enregistre l’instantané PostgreSQL et ses séquences. `node ia/export-brave.cjs` enregistre les requêtes GET depuis un profil Brave temporaire via DevTools. Les 12 captures, variantes de drapeau comprises, ont répondu HTTP 200.

Le catalogue courant expose 220 des 260 articles et 60 des 65 recettes. La variante articles `qcoccitan` expose les 260 articles. L’instantané PostgreSQL contient 586 lignes au total. Les fichiers d’export et leurs manifestes restent dans `ia/exports/`, ignoré par Git.

## 3. Importer l’intégralité dans Firestore

- Partir d’une collection par table pour les huit modèles recensés. Convertir chaque clé primaire en ID de document déterministe et conserver sa valeur numérique dans les données et les réponses API. Garder les quantités, les références, les valeurs nulles, les tableaux, l’ordre des tableaux stockés et chaque ligne distincte. Conserver `recettes.articlesList` à l’import et reconstruire sa projection HTTP à partir de `recetteArticle` et des articles comme aujourd’hui.
- Écrire le script ponctuel sous `ia/`. Le script prend l’export SQL comme source et compare son contenu aux captures HTTP. Il propose un mode sans écriture, vérifie le projet et la base ciblés, signale les collisions avec les documents existants et charge les données en lots rejouables. Les identifiants d’accès restent hors des exports.
- Relire les documents importés et comparer chaque collection à l’instantané source par nombre, identifiant et contenu. Vérifier les références et les quantités des ingrédients, les entrées du calendrier, l’état des courses, les notes et les réglages. Consigner tout écart et valider la couverture intégrale avant de modifier l’accès aux données dans l’application.

### Import réalisé

`node ia/import-firestore.cjs --apply` utilise l’API REST Firestore et la session Firebase CLI existante. Les huit collections ont été relues après écriture et les 586 lignes correspondent à l’export PostgreSQL. Les six compteurs techniques reprennent les séquences SQL. La collection `_recipeOrder` conserve l’ordre des ingrédients observé dans Brave lorsqu’il diffère de l’ordre des clés de liaison.

Les règles Firestore ont été déployées avant l’import. L’accès client à `clientA` et `websocket` est préservé. Les collections migrées et les collections techniques passent par l’accès serveur.

## 4. Remplacer PostgreSQL dans l’application

- Faire lire et écrire les services NestJS dans Firestore via Firebase Admin, derrière les routes `/mc` existantes. Préserver les DTO, formes de réponse, statuts, filtres, tris, identifiants numériques, relations de calendrier et notifications des courses.
- Prévoir l’allocation transactionnelle des nouveaux IDs numériques à partir des IDs et séquences relevés. Protéger les opérations liées, notamment les recettes et leurs ingrédients, les ajouts simultanés aux courses et la suppression des articles ou recettes encore référencés.
- Retirer ensuite l’initialisation TypeORM, les entités et repositories SQL devenus inutiles, la configuration PostgreSQL et les dépendances `pg`, `typeorm` et `@nestjs/typeorm` des manifestes concernés. Nettoyer les références SQL du déploiement et des variables d’exécution après avoir vérifié leurs autres usages.
- Noter les bugs et améliorations hors migration dans `ia/TODO.md` pour une passe ultérieure.

### Backend migré

NestJS conserve les routes `/mc` et accède aux collections via Firebase Admin. Les écritures multi-documents passent par des transactions. Les documents techniques préservent les prochains IDs et l’ordre observé des ingrédients et des courses. Les dépendances SQL ont été retirées de l’application. Le script d’archive sous `ia/` utilise le client `psql`.

La Cloud Function est préparée pour Node.js 22, version déjà déclarée à la racine. Son ancien runtime Node.js 18 a atteint la fin de prise en charge des mises à jour. [Calendrier des runtimes Google Cloud](https://docs.cloud.google.com/functions/docs/runtime-support).

## 5. Basculer et vérifier

- Utiliser l’instantané déjà rapproché à l’import. Le projet est inactif, donc la bascule ne prévoit ni pause applicative, ni deuxième export, ni synchronisation d’écarts.
- Faire les essais ponctuels dans Brave sur les articles, recettes et ingrédients, le calendrier, les courses et leur synchronisation, les notes et les réglages. Réserver les essais d’écriture à un environnement isolé et vérifier que la nouvelle version démarre et répond sans configuration PostgreSQL.
- Basculer la fonction vers Firestore. Conserver l’ancienne version et l’export final pour la reprise. Un retour à l’ancienne version après ouverture des écritures exige d’abord de préserver et de rapprocher les changements Firestore. Garder les exports localement le temps de la migration et les retirer une fois la bascule confirmée.

### Bascule terminée

La révision `mc-00036-gaj` est active et reçoit tout le trafic de la fonction `mc`. Elle tourne sur Node.js 22 et sa configuration déployée ne contient aucune variable `DB_*`. La révision précédente est `mc-00035-map`.

Les 12 captures Brave après déploiement correspondent aux réponses d’origine pour le statut HTTP, le type de contenu et les données, ordre des listes compris. Les pages Articles, Recettes, Calendrier, Courses et Notes appellent l’API déployée avec succès. Deux sessions Brave ont établi l’abonnement Firestore des courses. Les écritures et la protection des relations ont été vérifiées depuis Brave avec l’émulateur isolé.

L’export SQL d’origine, les captures API et le rapport d’import restent dans `ia/exports/` pour la reprise. L’instantané d’origine a suffi à la bascule et PostgreSQL est resté intact.
