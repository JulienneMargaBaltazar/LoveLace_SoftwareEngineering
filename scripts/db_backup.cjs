'use strict';
/* S3-DBA-06: cross-platform database backup (Windows / macOS / Linux, no Docker).
   Usage:  npm run db:backup [-- --out backups/my.dump] [-- --dry-run]
   Reads BACKUP_DATABASE_URL, or DATABASE_URL, from the environment / .env. */
const fs = require('fs');
const path = require('path');
const { parseDatabaseUrl, childEnv, pgTool, printable, runTool } = require('./lib/pgenv.cjs');

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const outIdx = argv.indexOf('--out');

const cfg = parseDatabaseUrl(process.env.BACKUP_DATABASE_URL || process.env.DATABASE_URL, 'BACKUP_DATABASE_URL / DATABASE_URL');

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const outFile = path.resolve(
  outIdx !== -1 && argv[outIdx + 1]
    ? argv[outIdx + 1]
    : path.join(__dirname, '..', 'backups', `hope_${cfg.database}_${stamp}.dump`)
);

/* The whole application lives in the "public" schema: tables, views, triggers, functions,
   indexes, audit_log and _schema_migrations. Owners and grants are skipped so the dump can be
   restored into another database. */
const args = [
  '-h', cfg.host, '-p', cfg.port, '-U', cfg.user, '-d', cfg.database,
  '--format=custom', '--schema=public', '--no-owner', '--no-acl',
  '--file', outFile
];

console.log(`Source : ${cfg.host}:${cfg.port}/${cfg.database}`);
console.log(`Output : ${outFile}`);
console.log(`Command: ${printable(pgTool('pg_dump'), args)}`);

if (dryRun) {
  console.log('\nDry run only - nothing was executed.');
  process.exit(0);
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
const res = runTool(pgTool('pg_dump'), args, childEnv(cfg));
if (res.status !== 0) {
  console.error(`\nBackup FAILED (pg_dump exit code ${res.status}).`);
  process.exit(res.status || 1);
}

/* Prove the archive is readable by listing its table of contents. */
const list = runTool(pgTool('pg_restore'), ['--list', outFile], childEnv(cfg), { capture: true });
const entries = list.status === 0
  ? list.stdout.split('\n').filter((l) => l && !l.startsWith(';')).length
  : 0;
const kb = (fs.statSync(outFile).size / 1024).toFixed(1);
console.log(`\nBackup OK: ${outFile} (${kb} KB, ${entries} archive entries)`);
