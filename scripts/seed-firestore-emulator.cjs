const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const demoProject = 'demo-mainecoorse';
const snapshotDir = join(__dirname, '../ia/exports/sql');
const fixture = {
  articles: [
    {
      id: 1, label: 'Carottes', itemType: 'article', flag: 'qcoccitan', tags: ['Légumes'],
      description: null, url: null, approved: null,
    },
    {
      id: 2, label: 'Riz', itemType: 'article', flag: 'qcoccitan', tags: ['Epicerie'],
      description: null, url: null, approved: null,
    },
  ],
  recettes: [{
    id: 1, label: 'Riz aux carottes', itemType: 'recette', flag: 'qcoccitan', tags: ['Plat'],
    description: null, url: null, approved: null, link: null, complements: null, articlesList: [1, 2],
  }],
  recetteArticle: [
    { id: 1, articleId: 1, recetteId: 1, quantity: 2 },
    { id: 2, articleId: 2, recetteId: 1, quantity: 1 },
  ],
  days: [{ id: 1, slug: 'monday', articleId: null, recetteId: 1 }],
  divers: [{ id: 1, articleId: 2, recetteId: null }],
  courses: [{ id: 1, articleId: 1, quantity: 2, purchased: false }],
};

async function readSnapshot() {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(join(snapshotDir, 'manifest.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }

  return Promise.all(Object.entries(manifest.tables).map(async ([collection, metadata]) => {
    const rows = JSON.parse(await readFile(join(snapshotDir, metadata.file), 'utf8'));
    if (rows.length !== metadata.count) throw new Error(`Export incomplet pour ${collection}`);
    return { collection, metadata, rows };
  }));
}

async function seedSnapshot(db, root, snapshot) {
  const writes = snapshot.flatMap(({ collection, metadata, rows }) => rows.map(row => {
    const id = row[metadata.primaryKey];
    const data = collection === 'settings' && id === 1 ? { ...row, flag: 'qcoccitan', strict: false } : row;
    return { ref: root.collection(collection).doc(String(id)), data };
  }));
  // Les compteurs sont créés après les données pour permettre une reprise après interruption.
  for (let offset = 0; offset < writes.length; offset += 200) {
    const batch = db.batch();
    for (const { ref, data } of writes.slice(offset, offset + 200)) batch.set(ref, data);
    await batch.commit();
  }

  const counters = db.batch();
  for (const { collection, metadata } of snapshot.filter(({ collection }) => collection in fixture)) {
    counters.set(root.collection('_sequences').doc(collection), {
      next: Math.max(metadata.sequence.nextValue, (metadata.maxId ?? 0) + 1),
    });
  }
  await counters.commit();
}

async function main() {
  if (!/^(localhost|127\.0\.0\.1):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '')) {
    throw new Error('Démarre le projet de test avec npm run start:emulator');
  }

  const db = getFirestore(initializeApp({ projectId: demoProject }));
  const root = db.doc('env/dev');
  const reference = (collection, id) => root.collection(collection).doc(String(id));
  try {
    if ((await reference('_sequences', 'articles').get()).exists) {
      console.log('Données locales déjà présentes.');
      return;
    }
    const snapshot = await readSnapshot();
    if (snapshot) {
      await seedSnapshot(db, root, snapshot);
      const counts = Object.fromEntries(snapshot.map(({ collection, rows }) => [collection, rows.length]));
      console.log(`Catalogue chargé dans Firestore local · ${counts.articles} articles et ${counts.recettes} recettes.`);
      return;
    }

    const created = await db.runTransaction(async transaction => {
      if ((await transaction.get(reference('_sequences', 'articles'))).exists) return false;

      for (const [collection, rows] of Object.entries(fixture)) {
        for (const row of rows) transaction.create(reference(collection, row.id), row);
        transaction.create(reference('_sequences', collection), { next: Math.max(...rows.map(row => row.id)) + 1 });
      }
      transaction.create(reference('notes', 1), { oneId: 1, notes: 'Notes de démonstration' });
      transaction.create(reference('settings', 1), { settingsId: 1, flag: 'qcoccitan', strict: false });
      return true;
    });
    console.log(created ? 'Données de démonstration chargées dans Firestore local.' : 'Données locales déjà présentes.');
  } finally {
    await db.terminate();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { fixture, readSnapshot };
