-- Migration: 0031_s4_dba_04_audit_log_query.sql
-- Purpose: S4-DBA-04 - Composite indexes, multi-field filterable query/view support
--          for Superadmin Audit Log Viewer, and append-only permission enforcement.

BEGIN;

-- 1. Required composite indexes for chronological & filtered audit_log queries
CREATE INDEX IF NOT EXISTS idx_audit_log_created_at_desc
  ON public.audit_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_log_table_name_created_at_desc
  ON public.audit_log (table_name, created_at DESC);

-- 2. Base view ordered chronologically newest-first for the Superadmin Audit Log Viewer
CREATE OR REPLACE VIEW public.v_audit_log_viewer
WITH (security_invoker = true) AS
SELECT
  al.audit_id,
  al.table_name,
  al.operation,
  al.user_id,
  al.user_email,
  al.old_data,
  al.new_data,
  al.created_at
FROM public.audit_log al
ORDER BY al.created_at DESC;

-- 3. Parameterized query function supporting multi-field filtering and chronological pagination
CREATE OR REPLACE FUNCTION public.fn_query_audit_log(
  p_table_name text DEFAULT NULL,
  p_actor text DEFAULT NULL,
  p_operation text DEFAULT NULL,
  p_start_at timestamptz DEFAULT NULL,
  p_end_at timestamptz DEFAULT NULL,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS SETOF public.v_audit_log_viewer
LANGUAGE sql
STABLE
AS $$
  SELECT v.*
  FROM public.v_audit_log_viewer v
  WHERE (p_table_name IS NULL OR v.table_name = p_table_name)
    AND (
      p_actor IS NULL
      OR COALESCE(v.user_email, '') ILIKE ('%' || p_actor || '%')
      OR COALESCE(v.user_id::text, '') ILIKE ('%' || p_actor || '%')
    )
    AND (
      p_operation IS NULL
      OR COALESCE(v.operation, '') ILIKE p_operation
    )
    AND (p_start_at IS NULL OR v.created_at >= p_start_at)
    AND (p_end_at IS NULL OR v.created_at <= p_end_at)
  ORDER BY v.created_at DESC
  LIMIT GREATEST(COALESCE(p_limit, 50), 1)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

-- 4. Enforce append-only guardrail: no UPDATE, DELETE, or TRUNCATE for public/client roles
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.audit_log FROM PUBLIC, anon, authenticated;

COMMIT;
