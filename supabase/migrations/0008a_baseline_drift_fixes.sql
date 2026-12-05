/* 0008a: Baseline drift fixes (S4-DBA-06 clean rebuild)
   Brings the tables created by 0001-0008 in line with what migrations 0009+ expect.
   These columns/indexes existed in the live Supabase DB (created by hand) but were
   never put in a migration. Runs AFTER 0008 and BEFORE 0008b (live-only tables). */

/* 1. audit_log: 0003 creates the legacy shape (actor_user_id, action, record_id, details,
      action_at). 0007, 0021, 0027 and 0031 need the newer shape (operation, user_id,
      user_email, old_data, new_data, created_at). Keep audit_id as the PK (0031 uses it). */
ALTER TABLE public.audit_log
  ADD COLUMN IF NOT EXISTS operation  TEXT,
  ADD COLUMN IF NOT EXISTS user_id    UUID,
  ADD COLUMN IF NOT EXISTS user_email TEXT,
  ADD COLUMN IF NOT EXISTS old_data   JSONB,
  ADD COLUMN IF NOT EXISTS new_data   JSONB,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
DECLARE c TEXT;
BEGIN
  FOREACH c IN ARRAY ARRAY['actor_user_id', 'action', 'record_id']
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'audit_log' AND column_name = c
    ) THEN
      EXECUTE format('ALTER TABLE public.audit_log ALTER COLUMN %I DROP NOT NULL', c);
    END IF;
  END LOOP;
END $$;

/* 2. employee: columns used by 0017, 0024, 0030 */
ALTER TABLE public.employee
  ADD COLUMN IF NOT EXISTS birthdate DATE,
  ADD COLUMN IF NOT EXISTS stamp     TEXT;

/* 3. salesdetail: soft-delete flag used by 0010, 0015, 0028 */
ALTER TABLE public.salesdetail
  ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;

/* 4. pricehist: 0016 uses ON CONFLICT (prodcode, effdate), which needs a unique index.
      Live DB enforces this through its primary key (effdate, prodcode). */
CREATE UNIQUE INDEX IF NOT EXISTS uq_pricehist_prodcode_effdate
  ON public.pricehist (prodcode, effdate);
