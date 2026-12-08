const { spawnSync } = require('node:child_process');
const { mkdir, mkdtemp, readFile, rename, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
const { parse } = require('dotenv');

const tables = {
  articles: ['id', 'articles_id_seq'],
  recettes: ['id', 'recettes_id_seq'],
  recetteArticle: ['id', 'recetteArticle_id_seq'],
  days: ['id', 'days_id_seq'],
  divers: ['id', 'divers_id_seq'],
  courses: ['id', 'courses_id_seq'],
  notes: ['oneId', 'notes_oneId_seq'],
  settings: ['settingsId', 'settings_settingsId_seq1'],
};

const identifier = name => '"' + name.replaceAll('"', '""') + '"';

function tableQuery(table, primaryKey) {
  return `
    '${table}', json_build_object(
      'rows', (SELECT coalesce(jsonb_agg(source_row ORDER BY source_row.${identifier(primaryKey)}), '[]')
               FROM public.${identifier(table)} AS source_row),
      'lastValue', sequence.last_value,
      'nextValue', sequence.last_value + CASE WHEN sequence.is_called THEN details.increment_by ELSE 0 END
    )`;
}

function readPostgres(config) {
  const queries = Object.entries(tables).map(([table, [key, sequence]]) => `
    SELECT json_build_object(${tableQuery(table, key)})
    FROM public.${identifier(sequence)} AS sequence
    CROSS JOIN pg_catalog.pg_sequences AS details
    WHERE details.schemaname = 'public' AND details.sequencename = '${sequence}';
  `);
  const script = `
    BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
    SELECT json_build_object(
      'timestamp', transaction_timestamp(),
      'tables', (SELECT array_agg(table_name ORDER BY table_name)
                 FROM information_schema.tables
                 WHERE table_schema = 'public' AND table_type = 'BASE TABLE')
    );
    ${queries.join('\n')}
    COMMIT;
  `;
  const result = spawnSync('psql', ['-X', '-qAt', '--set', 'ON_ERROR_STOP=1'], {
    input: script,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    env: {
      ...process.env,
      PGHOST: config.DB_HOST,
      PGPORT: config.DB_PORT,
      PGUSER: config.DB_USER,
      PGPASSWORD: config.DB_PASSWORD,
      PGDATABASE: config.DB_SCHEMA,
      PGCONNECT_TIMEOUT: '10',
      PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=10000',
    },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Échec de l’export PostgreSQL (${result.status})`);

  return result.stdout.trim().split('\n').map(line => JSON.parse(line));
}

async function main() {
  const config = parse(await readFile(join(__dirname, '../apps/back/.env.prod')));
  const [database, ...results] = readPostgres(config);
  if (database.tables?.join(',') !== Object.keys(tables).sort().join(',') || results.length !== Object.keys(tables).length) {
    throw new Error('Les tables ou séquences PostgreSQL diffèrent de la cartographie');
  }

  const exportsDir = join(__dirname, 'exports');
  await mkdir(exportsDir, { recursive: true, mode: 0o700 });
  const sqlDir = await mkdtemp(join(exportsDir, '.sql-'));
  const manifest = {};
  for (const result of results) {
    const [[table, { rows, lastValue, nextValue }]] = Object.entries(result);
    if (rows.some(row => 'quantity' in row && typeof row.quantity !== 'number')) {
      throw new Error(`Valeur numérique PostgreSQL non représentable telle quelle en JSON dans ${table}`);
    }
    const [primaryKey] = tables[table];
    const file = `${table}.json`;
    await writeFile(join(sqlDir, file), JSON.stringify(rows, null, 2) + '\n', { mode: 0o600 });
    manifest[table] = {
      file, primaryKey, count: rows.length, maxId: rows.at(-1)?.[primaryKey] ?? null,
      sequence: { lastValue, nextValue },
    };
  }

  const inventory = { source: 'production', timestamp: database.timestamp, tables: manifest };
  await writeFile(join(sqlDir, 'manifest.json'), JSON.stringify(inventory, null, 2) + '\n', { mode: 0o600 });
  await rename(sqlDir, join(exportsDir, 'sql'));
  console.log(JSON.stringify(Object.fromEntries(
    Object.entries(manifest).map(([table, metadata]) => [table, metadata.count]),
  )));
}

main().catch(error => {
  console.error(error.code ? `Échec de l’export PostgreSQL (${error.code})` : error.message);
  process.exitCode = 1;
});
