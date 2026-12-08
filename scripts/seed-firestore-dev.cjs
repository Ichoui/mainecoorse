const { join } = require('node:path');
const { randomUUID } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { config } = require('dotenv');
const { fixture, readSnapshot } = require('./seed-firestore-emulator.cjs');

function selectSample(snapshot) {
  if (!snapshot) return fixture;
  const tables = Object.fromEntries(snapshot.map(({ collection, rows }) => [collection, rows]));
  const linksByRecipe = new Map();
  for (const link of tables.recetteArticle) {
    const links = linksByRecipe.get(link.recetteId) ?? [];
    links.push(link);
    linksByRecipe.set(link.recetteId, links);
  }

  const recipes = tables.recettes.filter(recipe => {
    const count = linksByRecipe.get(recipe.id)?.length ?? 0;
    return count >= 2 && count <= 4;
  }).slice(0, 2);
  if (!recipes.length) return fixture;

  const recetteArticle = recipes.flatMap(recipe => linksByRecipe.get(recipe.id));
  const articleIds = new Set(recetteArticle.map(link => link.articleId));
  const articles = tables.articles.filter(article => articleIds.has(article.id));
  return {
    articles,
    recettes: recipes.map(recipe => ({
      ...recipe, articlesList: linksByRecipe.get(recipe.id).map(link => link.articleId),
    })),
    recetteArticle,
    days: [{ id: 1, slug: 'monday', articleId: null, recetteId: recipes[0].id }],
    divers: [],
    courses: [{ id: 1, articleId: articles[0].id, quantity: 1, purchased: false }],
  };
}

async function main() {
  config({ path: join(__dirname, '../apps/back/.env.dev.local') });
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Utilise npm run start:emulator quand FIRESTORE_EMULATOR_HOST est défini.');
  }

  const db = getFirestore(initializeApp({ projectId: 'mainecoorse' }));
  const root = db.doc('env/dev');
  try {
    if ((await root.get()).exists) {
      console.log('Environnement Firestore env/dev disponible.');
      return;
    }

    const sample = selectSample(await readSnapshot());
    const created = await db.runTransaction(async transaction => {
      if ((await transaction.get(root)).exists) return false;

      const create = (collection, id, data) => transaction.create(root.collection(collection).doc(String(id)), data);
      transaction.create(root, { environment: 'dev' });
      for (const [collection, rows] of Object.entries(sample)) {
        for (const row of rows) create(collection, row.id, row);
        create('_sequences', collection, { next: Math.max(0, ...rows.map(row => row.id)) + 1 });
      }
      create('settings', 1, { settingsId: 1, flag: 'qcoccitan', strict: false });
      create('notes', 1, { oneId: 1, notes: '' });
      create('_catalog', 'current', { version: randomUUID() });
      create('websocket', 'io', { date: new Date() });
      return true;
    });

    if (created) {
      console.log(`Firestore env/dev initialisé · ${sample.articles.length} articles et ${sample.recettes.length} recettes.`);
    } else {
      console.log('Environnement Firestore env/dev disponible.');
    }
  } finally {
    await db.terminate();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
