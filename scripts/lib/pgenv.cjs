'use strict';
/* Shared helpers for the db_backup / db_restore / db_verify CLI scripts (S3-DBA-06).
   No credentials live in the code: everything comes from environment variables or .env files. */
const path = require('path');
const { spawnSync } = require('child_process');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function parseDatabaseUrl(raw, varName) {
  if (!raw) {
    console.error(`Error: ${varName} is not set (put it in .env or export it in your shell).`);
    process.exit(1);
  }
  let u;
  try {
    u = new URL(raw);
  } catch {
    console.error(`Error: ${varName} is not a valid connection URL.`);
    process.exit(1);
  }
  if (!/^postgres(ql)?:$/.test(u.protocol)) {
    console.error(`Error: ${varName} must start with postgresql://`);
    process.exit(1);
  }
  const host = u.hostname;
  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(host);
  return {
    host,
    port: u.port || '5432',
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.slice(1)) || 'postgres',
    isLocal,
    connectionString: raw
  };
}

/* Environment for the child process: the password travels via PGPASSWORD, never on the command line. */
function childEnv(cfg) {
  const env = { ...process.env, PGPASSWORD: cfg.password };
  if (!env.PGSSLMODE) env.PGSSLMODE = cfg.isLocal ? 'prefer' : 'require';
  return env;
}

/* Resolve a PostgreSQL client tool, optionally from PG_BIN_DIR (useful on Windows). */
function pgTool(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  return process.env.PG_BIN_DIR ? path.join(process.env.PG_BIN_DIR, exe) : exe;
}

function printable(cmd, args) {
  return [cmd, ...args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
}

function runTool(cmd, args, env, { capture = false } = {}) {
  const res = spawnSync(cmd, args, {
    env,
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8'
  });
  if (res.error && res.error.code === 'ENOENT') {
    console.error(`\nError: "${cmd}" was not found.`);
    console.error('Install the PostgreSQL client tools (no Docker needed) or set PG_BIN_DIR to their folder.');
    console.error('  Windows : https://www.postgresql.org/download/windows/  (tick "Command Line Tools")');
    console.error('  macOS   : brew install libpq && brew link --force libpq');
    console.error('  Linux   : sudo apt-get install postgresql-client');
    process.exit(1);
  }
  if (res.error) {
    console.error(`Error: ${res.error.message}`);
    process.exit(1);
  }
  return res;
}

module.exports = { parseDatabaseUrl, childEnv, pgTool, printable, runTool };
