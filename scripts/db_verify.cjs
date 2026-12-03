'use strict';
/* S3-DBA-06: snapshot of what a database contains, used to prove a backup/restore cycle.
   Usage:
     npm run db:verify -- --out backups/before.json
     npm run db:verify -- --restore --out backups/after.json --compare backups/before.json
   Connects to DATABASE_URL, or RESTORE_DATABASE_URL when --restore is given. */
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { parseDatabaseUrl } = require('./lib/pgenv.cjs');

const argv = process.argv.slice(2);
const flagValue = (name) => {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : undefined;
};
const useRestore = argv.includes('--restore');
const cfg = useRestore
  ? parseDatabaseUrl(process.env.RESTORE_DATABASE_URL, 'RESTORE_DATABASE_URL')
  : parseDatabaseUrl(process.env.DATABASE_URL, 'DATABASE_URL');

async function snapshot(client) {
  const one = async (sql) => Number((await client.query(sql)).rows[0].n);

  const totals = {
    tables: await one(`SELECT count(*) AS n FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'`),
    views: await one(`SELECT count(*) AS n FROM information_schema.views WHERE table_schema='public'`),
    triggers: await one(`SELECT count(*) AS n FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace s ON s.oid=c.relnamespace WHERE s.nspname='public' AND NOT t.tgisinternal`),
    indexes: await one(`SELECT count(*) AS n FROM pg_indexes WHERE schemaname='public'`),
    functions: await one(`SELECT count(*) AS n FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace WHERE s.nspname='public'`)
  };

  const tableRows = (await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name`
  )).rows;
  const rows = {};
  for (const { table_name } of tableRows) {
    rows[table_name] = await one(`SELECT count(*) AS n FROM public."${table_name.replace(/"/g, '""')}"`);
  }
  return { totals, rows };
}

(async () => {
  const client = new Client({
    connectionString: cfg.connectionString,
    ssl: cfg.isLocal ? false : { rejectUnauthorized: false }
  });
  await client.connect();
  const snap = await snapshot(client);
  await client.end();

  console.log(`Database: ${cfg.host}:${cfg.port}/${cfg.database}`);
  console.log('\nObject totals (public schema):');
  console.table(snap.totals);
  console.log('Row counts per table (includes audit_log):');
  console.table(snap.rows);

  const out = flagValue('--out');
  if (out) {
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(path.resolve(out), JSON.stringify(snap, null, 2));
    console.log(`Snapshot saved to ${path.resolve(out)}`);
  }

  const cmp = flagValue('--compare');
  if (cmp) {
    const before = JSON.parse(fs.readFileSync(path.resolve(cmp), 'utf8'));
    const diffs = [];
    for (const k of Object.keys(before.totals)) {
      if (before.totals[k] !== snap.totals[k]) diffs.push(`${k}: before=${before.totals[k]} after=${snap.totals[k]}`);
    }
    for (const t of new Set([...Object.keys(before.rows), ...Object.keys(snap.rows)])) {
      if (before.rows[t] !== snap.rows[t]) diffs.push(`table ${t}: before=${before.rows[t]} after=${snap.rows[t]}`);
    }
    if (diffs.length) {
      console.error('\nCOMPARE FAILED - differences found:');
      diffs.forEach((d) => console.error('  - ' + d));
      process.exit(1);
    }
    console.log('\nCOMPARE PASSED - tables, views, triggers, indexes, functions and all row counts (including audit_log) match.');
  }
})().catch((err) => {
  console.error('Verify failed:', err.message);
  process.exit(1);
});
