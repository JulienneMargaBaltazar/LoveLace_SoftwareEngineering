# Database Backup & Restore (S3-DBA-06)

Cross-platform CLI scripts (Windows, macOS, Linux) to back up and restore the HOPE, Inc. ERP database.
**No Docker is required.** The Supabase CLI's `db dump` needs Docker, so these scripts call the standard
PostgreSQL client tools (`pg_dump` / `pg_restore`) directly through Node.js.

| Command | What it does |
| :--- | :--- |
| `npm run db:backup` | Dumps the `public` schema to `backups/hope_<db>_<timestamp>.dump` |
| `npm run db:restore -- <file> --yes` | Restores a dump into the database named by `RESTORE_DATABASE_URL` |
| `npm run db:verify` | Prints table/view/trigger/index/function counts and per-table row counts (including `audit_log`) |

Everything the app owns lives in the `public` schema, so one dump covers all Sprint 1-3 tables, views,
triggers, functions, indexes, `audit_log`, and `_schema_migrations`. Owners and grants are skipped
(`--no-owner --no-acl`) so a dump can be restored into another database.

## 1. Prerequisites

Install the **PostgreSQL client tools** (version 15 or newer; use the same major version as your Supabase
project or newer, otherwise `pg_dump` refuses to run):

- **Windows:** install PostgreSQL from https://www.postgresql.org/download/windows/ and tick *Command Line Tools*
  (server not needed). If the tools are not on your `PATH`, set `PG_BIN_DIR` to the folder that contains
  `pg_dump.exe`, e.g. `C:\Program Files\PostgreSQL\17\bin`.
- **macOS:** `brew install libpq && brew link --force libpq`
- **Linux / Codespaces:** `sudo apt-get install postgresql-client`

Check with `pg_dump --version`. Then run `npm install` once for the Node dependencies.

## 2. Configuration (no credentials in the code)

The scripts read connection strings from environment variables or from your local `.env` file
(which is git-ignored). **Never commit real credentials.**

```
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/postgres          # source (the database you back up)
RESTORE_DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/postgres  # target of a restore (use a scratch DB)
BACKUP_DATABASE_URL=...                                             # optional: overrides DATABASE_URL for backups
```

Tip for Supabase: if `db.<project>.supabase.co` is unreachable from your network (IPv6 only), use the
**Session pooler** connection string from *Project Settings -> Database -> Connection string* instead.

## 3. Back up

```bash
npm run db:backup
npm run db:backup -- --out backups/before-demo.dump   # custom file name
npm run db:backup -- --dry-run                        # print the command only
```

The script prints the file path, size, and the number of archive entries (it re-reads the archive to prove it
is valid). Backups go to `backups/`, which must stay in `.gitignore`.

## 4. Restore

> **Warning:** a restore DROPS and recreates the objects of the `public` schema in the target database.
> The restore runs in a single transaction, so if anything fails the target is left unchanged.
> Do **not** point it at production unless you really mean to roll production back.

```bash
npm run db:restore -- backups/before-demo.dump --yes
npm run db:restore -- backups/before-demo.dump --dry-run   # print the command only
```

Safety guards: the target must be `RESTORE_DATABASE_URL` (restoring into `DATABASE_URL` additionally needs
`--use-database-url`), and `--yes` is mandatory.

## 5. Test a full backup -> drop/modify -> restore cycle

Do this against a **scratch database**, e.g. a second free Supabase project, so production is never at risk.
Set `RESTORE_DATABASE_URL` to the scratch database.

1. **Snapshot the source (read-only):** `npm run db:verify -- --out backups/before.json`
2. **Back up:** `npm run db:backup`
3. **Restore into the scratch database:** `npm run db:restore -- backups/<file>.dump --yes`
4. **Compare:** `npm run db:verify -- --restore --out backups/after-restore.json --compare backups/before.json`
   -> expect `COMPARE PASSED` (all counts, including `audit_log`, match).
5. **Damage the scratch database** (SQL Editor of the scratch project):
   ```sql
   DROP VIEW IF EXISTS public.v_employee_current_assignment;
   DROP TABLE public.jobhistory CASCADE;
   UPDATE public.department SET deptname = 'CHANGED';
   ```
   Run `npm run db:verify -- --restore --compare backups/before.json` -> expect `COMPARE FAILED`.
6. **Restore again:** `npm run db:restore -- backups/<file>.dump --yes`
7. **Verify recovery:** `npm run db:verify -- --restore --compare backups/before.json` -> expect `COMPARE PASSED`,
   and run `SELECT * FROM public.v_employee_current_assignment;` in the scratch database to confirm the view,
   triggers, and data are back.

Note: take the "before" snapshot during a quiet moment. If people use the app between steps 1 and 2,
row counts (especially `audit_log`) can legitimately differ.

## Troubleshooting

| Message | Fix |
| :--- | :--- |
| `"pg_dump" was not found` | Install the client tools or set `PG_BIN_DIR` |
| `server version mismatch` | Install a `pg_dump` with the same or a newer major version than the server |
| `Network is unreachable` / `could not translate host name` | Use the Supabase Session pooler connection string |
| `RESTORE_DATABASE_URL is not set` | Set it to your scratch database (see section 2) |
| Restore fails on roles `anon` / `authenticated` | Restoring into plain PostgreSQL: first run `CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;` (a Supabase scratch project already has them) |

---

## Sprint 4 Final Verification Addendum (S4-DBA-06 / #159)

- **Verified Objects in `public`:** `23` views, `73` indexes, `44` constraints (`20` foreign key, `15` check, `9` unique), and `70` triggers across all 6 ERP modules.
- **No Local Postgres App Dependency:** Routine schema checks and Sprint 4 seed/balance verification can be performed directly in Supabase SQL Editor, while `npm run db:backup`, `npm run db:restore`, and `npm run db:verify` can target a Supabase Session pooler URL or scratch Supabase project without running a local PostgreSQL service.
