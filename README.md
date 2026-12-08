# Mainecoorse

Made with Maple love ♥

## Description

Nest et Firebase utilisation [NESTxFIREBASE](https://reza-rahmati.medium.com/setup-nest-and-firebase-functions-in-a-new-project-631ba1435289)

Autre lien helpful : https://itnext.io/nx-nest-firebase-the-dream-616e8ee71920

## Lancer et tester

Active Node.js 22 avec `nvm use 22` et installe les dépendances avec `npm ci` au premier lancement.

| Objectif | Commande | Données |
| --- | --- | --- |
| Développer avec des données persistantes | `npm run start:local` | Firestore `mainecoorse` sous `env/dev`. Quelques articles et recettes sont copiés au premier lancement. |
| Vérifier les données de production | `npm run start:front:prod` | Aperçu en lecture seule des données à la racine. |
| Tester dans l’émulateur | `npm run start:emulator` | Copie temporaire de l’instantané `ia/exports/sql/`. Un jeu de démonstration sert de secours. |

Pour `start:local`, le backend utilise les identifiants Google locaux. Configure-les une fois avec `gcloud auth application-default login`, ou indique le chemin de ton fichier existant avec `GOOGLE_APPLICATION_CREDENTIALS` dans `apps/back/.env.dev.local`. [Authentification Google Cloud locale](https://docs.cloud.google.com/docs/authentication/set-up-adc-local-dev-environment).

Pour l’émulateur, utilise la CLI Firebase et Java 21. Sur macOS, Java est disponible avec `brew install --cask temurin@21`. [Temurin 21 sur Homebrew](https://formulae.brew.sh/cask/temurin@21).

Ouvre [Mainecoorse dans Brave](http://localhost:1418). En dev, ouvre une recette et vérifie ses ingrédients. Dans **Courses**, coche un article puis recharge la page. La case doit rester cochée. Tu peux aussi ouvrir **Courses** dans deux onglets pour vérifier la synchronisation.

`Ctrl+C` arrête le lancement. Les changements sous `env/dev` dans Firebase persistent. L’émulateur recharge son jeu de données au prochain démarrage. [Émulateur Firestore](https://firebase.google.com/docs/emulator-suite/connect_firestore).

Le navigateur conserve les réponses Articles et Recettes pendant 30 minutes, y compris après rechargement. Une modification du catalogue ou des réglages recharge les listes ouvertes dans les navigateurs connectés. Firestore transmet uniquement la version du catalogue. Les courses, le calendrier et les notes continuent de se mettre à jour directement.

## Journal de Debug GCP

https://console.cloud.google.com/welcome?authuser=0&hl=fr&project=mainecoorse
Menu > Journaux > Explorateur de journaux

Permet de voir tous logs d'erreur via GCP

A noter : URL trouvable depuis l'interface Firebase Functions, en cliquant sur la fonction !

## NPM Packages

Quand on met à jour le ./package.json, attention à bien mettre à jour **MANUELLEMENT** le package suivant : `apps/back/src/package.json`

`npm outdated` pour voir les packages dépassés
`ncu` pour mettre à jour les packages dépassés dans le package.json
et terminer avec un npm install

## Déploiement

Connecte la CLI avec `firebase login` si nécessaire. Choisis la commande selon le périmètre modifié. Les commandes du front et du backend construisent puis publient le composant dans le projet `mainecoorse`.

- Front · `npm run firebase:deploy:front`
- Backend · `npm run firebase:deploy:back`
- Règles Firestore · `npm run firebase:deploy:rules`

Pour publier la synchronisation du catalogue, déploie les règles Firestore, puis le backend et enfin le front.

Après le déploiement, ouvre [mainecoorse.web.app](https://mainecoorse.web.app) dans Brave et vérifie l’affichage d’une recette et des courses.

## Environnements
Voir Notes Apple


### Front

Voir dans le dossier environnements du projet front

### Back

Voir à la racine du projet back

## CORS

Ils sont obligatoire, le front et le back n'étant pas sur le même domaine.

---

## Generate code with NX

## NX x ReactJS

https://nx.dev/react-tutorial/1-code-generation

https://nx.dev/packages/nest

If you happen to use Nx plugins, you can leverage code generators that might come with it.

Run `nx list` to get a list of available plugins and whether they have generators. Then run `nx list <plugin-name>` to see what generators are available.

Learn more about [Nx generators on the docs](https://nx.dev/plugin-features/use-code-generators).

## Running tasks

To execute tasks with Nx use the following syntax:

```
nx <target> <project> <...options>
```

You can also run multiple targets:

```
nx run-many -t <target1> <target2>
```

..or add `-p` to filter specific projects

```
nx run-many -t <target1> <target2> -p <proj1> <proj2>
```

Targets can be defined in the `package.json` or `projects.json`. Learn more [in the docs](https://nx.dev/core-features/run-tasks).
