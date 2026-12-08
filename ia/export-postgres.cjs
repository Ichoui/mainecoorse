const { mkdir, mkdtemp, readFile, rename, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
const { parse } = require('dotenv');
const { Client } = require('pg');

const primaryKeys = {
  articles: 'id',
  recettes: 'id',
  recetteArticle: 'id',
  days: 'id',
  divers: 'id',
  courses: 'id',
  notes: 'oneId',
  settings: 'settingsId',
};

function identifier(name) {
  return '"' + name.replaceAll('"', '""') + '"';
}

function serialize(value) {
  return JSON.stringify(value, (_key, field) => {
    if (typeof field === 'number' && !Number.isFinite(field)) {
      throw new Error('Valeur numérique PostgreSQL non représentable telle quelle en JSON');
    }
    return field;
  }, 2) + '\n';
}

async function main() {
  const config = parse(await readFile(join(__dirname, '../apps/back/.env.prod')));
  const db = new Client({
    host: config.DB_HOST,
    port: Number(config.DB_PORT),
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    database: config.DB_SCHEMA,
    connectionTimeoutMillis: 10000,
    statement_timeout: 10000,
    options: '-c default_transaction_read_only=on',
  });

  try {
    await db.connect();
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows: [{ timestamp }] } = await db.query('SELECT transaction_timestamp() AS timestamp');
    const { rows: tables } = await db.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `);
    if (tables.map(row => row.table_name).sort().join(',') !== Object.keys(primaryKeys).sort().join(',')) {
      throw new Error('Les tables PostgreSQL diffèrent de la cartographie');
    }

    const exportsDir = join(__dirname, 'exports');
    await mkdir(exportsDir, { recursive: true, mode: 0o700 });
    const sqlDir = await mkdtemp(join(exportsDir, '.sql-'));
    const manifest = {};

    for (const [table, primaryKey] of Object.entries(primaryKeys)) {
      const relation = `public.${identifier(table)}`;
      const { rows } = await db.query(`SELECT * FROM ${relation} ORDER BY ${identifier(primaryKey)}`);
      const { rows: [sequence] } = await db.query(`
        SELECT format('%I.%I', seq.schemaname, seq.sequencename) AS name, seq.increment_by::text AS increment
        FROM pg_catalog.pg_sequences AS seq
        WHERE to_regclass(format('%I.%I', seq.schemaname, seq.sequencename)) = pg_get_serial_sequence($1, $2)::regclass
      `, [relation, primaryKey]);
      if (!sequence) throw new Error(`Séquence absente pour ${table}.${primaryKey}`);
      const { rows: [{ last_value, is_called }] } = await db.query(
        `SELECT last_value::text, is_called FROM ${sequence.name}`,
      );
      const file = `${table}.json`;
      await writeFile(join(sqlDir, file), serialize(rows), { mode: 0o600 });
      manifest[table] = {
        file,
        primaryKey,
        count: rows.length,
        maxId: rows.at(-1)?.[primaryKey] ?? null,
        sequence: {
          lastValue: Number(last_value),
          nextValue: Number(last_value) + (is_called ? Number(sequence.increment) : 0),
        },
      };
    }

    await db.query('COMMIT');
    const inventory = { source: 'production', timestamp, tables: manifest };
    await writeFile(join(sqlDir, 'manifest.json'), serialize(inventory), { mode: 0o600 });
    await rename(sqlDir, join(exportsDir, 'sql'));
    console.log(JSON.stringify(Object.fromEntries(
      Object.entries(manifest).map(([table, metadata]) => [table, metadata.count]),
    )));
  } finally {
    await db.end().catch(() => {});
  }
}

main().catch(error => {
  console.error(error.code ? `Échec de l’export PostgreSQL (${error.code})` : error.message);
  process.exitCode = 1;
});
