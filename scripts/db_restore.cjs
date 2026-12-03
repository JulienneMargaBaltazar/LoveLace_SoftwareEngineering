'use strict';
/* S3-DBA-06: cross-platform database restore (Windows / macOS / Linux, no Docker).
   Usage:  npm run db:restore -- backups/my.dump --yes
   Target database: RESTORE_DATABASE_URL (recommended: a scratch/test database).
   To restore into DATABASE_URL instead you must also pass --use-database-url.
   WARNING: this DROPS and recreates the objects of the "public" schema in the target. */
const fs = require('fs');
const path = require('path');
const { parseDatabaseUrl, childEnv, pgTool, printable, runTool } = require('./lib/pgenv.cjs');

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const confirmed = argv.includes('--yes');
const useDefault = argv.includes('--use-database-url');
const file = argv.find((a) => !a.startsWith('--'));

if (!file) {
  console.error('Usage: npm run db:restore -- <backup-file.dump> --yes [--dry-run] [--use-database-url]');
  process.exit(1);
}
const backupFile = path.resolve(file);
if (!fs.existsSync(backupFile)) {
  console.error(`Error: backup file not found: ${backupFile}`);
  process.exit(1);
}

let url = process.env.RESTORE_DATABASE_URL;
let varName = 'RESTORE_DATABASE_URL';
if (!url && useDefault) {
  url = process.env.DATABASE_URL;
  varName = 'DATABASE_URL';
}
if (!url) {
  console.error('Error: RESTORE_DATABASE_URL is not set.');
  console.error('Point it at a scratch/test database. To deliberately restore into DATABASE_URL, add --use-database-url.');
  process.exit(1);
}
const cfg = parseDatabaseUrl(url, varName);

const args = [
  '-h', cfg.host, '-p', cfg.port, '-U', cfg.user, '-d', cfg.database,
  '--clean', '--if-exists', '--no-owner', '--no-acl',
  '--single-transaction', '--exit-on-error',
  backupFile
];

console.log(`Backup : ${backupFile}`);
console.log(`Target : ${cfg.host}:${cfg.port}/${cfg.database}  (from ${varName})`);
console.log(`Command: ${printable(pgTool('pg_restore'), args)}`);

if (dryRun) {
  console.log('\nDry run only - nothing was executed.');
  process.exit(0);
}
if (!confirmed) {
  console.error('\nRefusing to run without --yes. This replaces the public schema objects in the target database.');
  process.exit(1);
}

const res = runTool(pgTool('pg_restore'), args, childEnv(cfg));
if (res.status !== 0) {
  console.error(`\nRestore FAILED (pg_restore exit code ${res.status}). The restore ran in a single transaction, so the target was left unchanged.`);
  process.exit(res.status || 1);
}
console.log('\nRestore OK. Run "npm run db:verify -- --restore" to compare against your "before" snapshot.');
