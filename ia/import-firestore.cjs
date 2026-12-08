const { isDeepStrictEqual } = require('node:util');
const { execFileSync } = require('node:child_process');
const { readFile, realpath, writeFile } = require('node:fs/promises');
const { dirname, join } = require('node:path');

const project = 'mainecoorse';
const database = '(default)';
const root = `projects/${project}/databases/${database}`;
const endpoint = `https://firestore.googleapis.com/v1/${root}/documents`;
const exportsDir = join(__dirname, 'exports');

async function firebaseCliToken() {
  const cli = await realpath(execFileSync('which', ['firebase'], { encoding: 'utf8' }).trim());
  const lib = dirname(dirname(cli));
  const { getProjectDefaultAccount } = require(join(lib, 'auth.js'));
  const { requireAuth } = require(join(lib, 'requireAuth.js'));
  const { getAccessToken } = require(join(lib, 'apiv2.js'));
  await requireAuth({ project, nonInteractive: true, ...getProjectDefaultAccount(process.cwd()) });
  return getAccessToken();
}

async function readJson(...parts) {
  return JSON.parse(await readFile(join(exportsDir, ...parts), 'utf8'));
}

function expectEqual(actual, expected, label) {
  if (!isDeepStrictEqual(actual, expected)) throw new Error(`Écart à résoudre pour ${label}`);
}

function encodeValue(value) {
  if (value === null) return { nullValue: null };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'string') return { stringValue: value };
  if (Number.isSafeInteger(value)) return { integerValue: String(value) };
  if (typeof value === 'number' && Number.isFinite(value)) return { doubleValue: value };
  throw new Error('Type de champ Firestore non pris en charge');
}

function decodeValue(value) {
  if ('nullValue' in value) return null;
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decodeValue);
  if ('booleanValue' in value) return value.booleanValue;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  throw new Error('Type de champ Firestore inattendu');
}

const byId = rows => new Map(rows.map(row => [row.id, row]));

async function readSnapshot() {
  const manifest = await readJson('sql', 'manifest.json');
  const tables = {};

  for (const [name, metadata] of Object.entries(manifest.tables)) {
    const rows = await readJson('sql', metadata.file);
    expectEqual(rows.length, metadata.count, `le comptage de ${name}`);
    const ids = rows.map(row => row[metadata.primaryKey]);
    if (ids.some(id => !Number.isSafeInteger(id)) || new Set(ids).size !== ids.length) {
      throw new Error(`Clé primaire absente ou dupliquée dans ${name}`);
    }
    tables[name] = rows;
  }

  const articles = byId(tables.articles);
  const recettes = byId(tables.recettes);
  for (const table of ['recetteArticle', 'courses', 'days', 'divers']) {
    for (const row of tables[table]) {
      if ((row.articleId != null && !articles.has(row.articleId))
        || (row.recetteId != null && !recettes.has(row.recetteId))) {
        throw new Error(`Référence manquante dans ${table}.${row.id}`);
      }
    }
  }

  return { manifest, tables, articles, recettes };
}

async function compareApi({ tables, articles, recettes }) {
  const { manifest } = await readJson('api', 'manifest.json');
  const responses = new Map();
  for (const { route, file } of manifest) {
    const capture = await readJson('api', file);
    expectEqual(capture.status, 200, route);
    responses.set(route, capture.body);
  }

  const settings = tables.settings.find(row => row.settingsId === 1);
  const allFlags = ['qcoccitan', 'quebec', 'occitan'];
  const enabledFlags = settings.strict ? [settings.flag] : settings.flag === 'qcoccitan'
    ? allFlags : ['qcoccitan', settings.flag];
  const filter = (rows, flags) => rows.filter(row => flags.includes(row.flag));
  const entries = rows => JSON.stringify(rows);
  const expectRows = (route, expected) => expectEqual(JSON.parse(responses.get(route)), expected, route);

  expectRows('articles', filter(tables.articles, enabledFlags));
  for (const flag of allFlags) {
    expectRows(`articles?flag=${flag}`, filter(tables.articles, flag === 'qcoccitan' ? allFlags : [flag]));
  }
  const ingredients = recipeId => tables.recetteArticle.filter(row => row.recetteId === recipeId).map(row => {
    const { id, url, label } = articles.get(row.articleId);
    return { id, url, label, quantity: row.quantity };
  });
  const formatRecipe = recipe => ({ ...recipe, articlesList: ingredients(recipe.id) });
  const sortIngredients = rows => rows.map(row => ({
    ...row,
    articlesList: row.articlesList?.slice().sort((a, b) => a.id - b.id || a.quantity - b.quantity),
  }));
  const sortCalendarRows = rows => sortIngredients(rows).sort(
    (a, b) => a.tableIdentifier - b.tableIdentifier || a.itemType.localeCompare(b.itemType),
  );
  expectEqual(
    sortIngredients(JSON.parse(responses.get('recettes'))),
    sortIngredients(filter(tables.recettes, enabledFlags).map(formatRecipe)),
    'recettes',
  );

  function calendarRows(rows, isDay) {
    return rows.flatMap(row => {
      const keys = { tableIdentifier: row.id, ...(isDay && { slug: row.slug }) };
      const items = [];
      if (row.recetteId != null) items.push({ ...keys, ...formatRecipe(recettes.get(row.recetteId)) });
      if (row.articleId != null) {
        const { id, label, description, url, tags, itemType, flag } = articles.get(row.articleId);
        items.push({ ...keys, id, label, description, url, tags, itemType, ...(!isDay && { flag }) });
      }
      return items;
    });
  }

  const daySlugs = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
  const days = calendarRows(tables.days, true);
  expectEqual(JSON.parse(responses.get('calendar/days')).map(day => day.slug), daySlugs, 'ordre des jours');
  const capturedDays = JSON.parse(responses.get('calendar/days')).flatMap(day => day.items);
  expectEqual(sortCalendarRows(capturedDays), sortCalendarRows(days), 'calendar/days');
  expectEqual(
    sortCalendarRows(JSON.parse(responses.get('calendar/divers'))),
    sortCalendarRows(calendarRows(tables.divers, false)),
    'calendar/divers',
  );
  const sortCourses = rows => rows.slice().sort((a, b) => a.id - b.id || entries(a).localeCompare(entries(b)));
  const courses = tables.courses.map(row => {
    const { id, label, tags, url } = articles.get(row.articleId);
    return { id, label, tags, url, quantity: row.quantity, purchased: row.purchased };
  });
  const capturedCourses = JSON.parse(responses.get('courses'));
  expectEqual(sortCourses(capturedCourses), sortCourses(courses), 'courses');
  expectEqual(responses.get('notes'), tables.notes.find(row => row.oneId === 1).notes, 'notes');
  expectRows('settings', settings);
  expectEqual(responses.get('settings/flag'), settings.flag, 'settings/flag');
  expectRows('ping', true);

  const order = new Map();
  for (const [view, rows] of [
    ['catalog', JSON.parse(responses.get('recettes'))],
    ['calendar', capturedDays.concat(JSON.parse(responses.get('calendar/divers')))],
  ]) {
    for (const recipe of rows.filter(row => Array.isArray(row.articlesList))) {
      const links = tables.recetteArticle.filter(row => row.recetteId === recipe.id);
      const remaining = [...links];
      const capturedOrder = recipe.articlesList.map(ingredient => {
        const index = remaining.findIndex(row => row.articleId === ingredient.id && row.quantity === ingredient.quantity);
        return remaining.splice(index, 1)[0].id;
      });
      if (isDeepStrictEqual(capturedOrder, links.map(row => row.id))) continue;
      const id = String(recipe.id);
      const current = order.get(id) ?? {};
      current[view] ??= capturedOrder;
      order.set(id, current);
    }
  }
  const remainingCourses = courses.map((course, index) => ({ course, id: tables.courses[index].id }));
  const courseOrder = capturedCourses.map(course => {
    const index = remainingCourses.findIndex(row => isDeepStrictEqual(row.course, course));
    return remainingCourses.splice(index, 1)[0].id;
  });
  return { recipeOrder: order, courseOrder };
}

async function listDocuments(request, table) {
  const documents = new Map();
  let token;
  do {
    const params = new URLSearchParams({ pageSize: '300' });
    if (token) params.set('pageToken', token);
    const page = await request(`/${table}?${params}`);
    for (const document of page.documents ?? []) {
      const id = document.name.split('/').at(-1);
      documents.set(id, Object.fromEntries(
        Object.entries(document.fields ?? {}).map(([field, value]) => [field, decodeValue(value)]),
      ));
    }
    token = page.nextPageToken;
  } while (token);
  return documents;
}

async function confirmClientRules(collections) {
  for (const name of collections) {
    const result = await fetch(`${endpoint}/${name}?pageSize=1`);
    if (result.status !== 403) throw new Error(`Accès direct client encore ouvert sur ${name}`);
  }
}

async function main() {
  const mode = process.argv[2];
  if (!['--dry-run', '--apply', '--verify'].includes(mode) || process.argv.length !== 3) {
    throw new Error('Utiliser --dry-run, --apply ou --verify');
  }
  const snapshot = await readSnapshot();
  const { recipeOrder, courseOrder } = await compareApi(snapshot);
  const token = await firebaseCliToken();

  async function request(path, body) {
    const response = await fetch(`${endpoint}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`Firestore ${response.status} ${data.error?.status} sur ${path}`);
    return data;
  }

  const expected = {};
  for (const [table, metadata] of Object.entries(snapshot.manifest.tables)) {
    expected[table] = new Map(snapshot.tables[table].map(row => [String(row[metadata.primaryKey]), row]));
  }
  expected._sequences = new Map(Object.entries(snapshot.manifest.tables)
    .filter(([table]) => table !== 'settings' && table !== 'notes')
    .map(([table, data]) => [table, { next: Math.max(data.sequence.nextValue, (data.maxId ?? 0) + 1) }]));
  expected._recipeOrder = recipeOrder;
  expected._courseOrder = new Map([['1', { ids: courseOrder }]]);

  if (mode !== '--dry-run') await confirmClientRules(Object.keys(expected));
  const writes = [];
  for (const [table, expectedRows] of Object.entries(expected)) {
    const existing = await listDocuments(request, table);
    for (const [id, row] of existing) expectEqual(row, expectedRows.get(id), `la collision ${table}/${id}`);
    for (const [id, row] of expectedRows) {
      if (existing.has(id)) continue;
      writes.push({
        update: {
          name: `${root}/documents/${table}/${id}`,
          fields: Object.fromEntries(Object.entries(row).map(([field, value]) => [field, encodeValue(value)])),
        },
        currentDocument: { exists: false },
      });
    }
  }
  console.log(`${project}/${database} · ${writes.length} documents à créer`);
  if (mode === '--dry-run') return;

  if (mode === '--apply') {
    for (let offset = 0; offset < writes.length; offset += 100) {
      await request(':commit', { writes: writes.slice(offset, offset + 100) });
    }
  }
  const counts = {};
  for (const [table, expectedRows] of Object.entries(expected)) {
    const actual = await listDocuments(request, table);
    expectEqual(actual, expectedRows, `la collection ${table}`);
    counts[table] = actual.size;
  }
  const report = { project, database, counts, verifiedAt: new Date().toISOString() };
  await writeFile(join(exportsDir, 'firestore-verification.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(report));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
