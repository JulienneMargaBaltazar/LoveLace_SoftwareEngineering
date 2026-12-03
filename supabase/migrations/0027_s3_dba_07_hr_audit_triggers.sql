-- Migration: 0027_s3_dba_07_hr_audit_triggers.sql
-- Purpose: Attach audit_log triggers on department, job, employee, and jobhistory
--          capturing operation, user_id, user_email, old_data, and new_data.

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_s3_dba_07_hr_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_user_email text;
  v_operation text;
  v_old_json jsonb;
  v_new_json jsonb;
BEGIN
  BEGIN
    v_user_id := NULLIF(current_setting('app.current_user_id', true), '')::uuid;
  EXCEPTION WHEN others THEN
    v_user_id := NULL;
  END;

  IF v_user_id IS NULL THEN
    BEGIN
      v_user_id := auth.uid();
    EXCEPTION WHEN others THEN
      v_user_id := NULL;
    END;
  END IF;

  v_user_email := NULLIF(current_setting('app.current_user_email', true), '');
  IF v_user_email IS NULL THEN
    BEGIN
      v_user_email := NULLIF(auth.jwt() ->> 'email', '');
    EXCEPTION WHEN others THEN
      v_user_email := NULL;
    END;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_operation := 'INSERT';
    v_old_json := NULL;
    v_new_json := to_jsonb(NEW);

  ELSIF TG_OP = 'UPDATE' THEN
    v_old_json := to_jsonb(OLD);
    v_new_json := to_jsonb(NEW);

    IF (
      (COALESCE((v_old_json ->> 'is_deleted')::boolean, false) = false
        AND COALESCE((v_new_json ->> 'is_deleted')::boolean, false) = true)
      OR (COALESCE((v_old_json ->> 'is_active')::boolean, true) = true
        AND COALESCE((v_new_json ->> 'is_active')::boolean, true) = false)
      OR ((v_old_json ->> 'deleted_at') IS NULL AND (v_new_json ->> 'deleted_at') IS NOT NULL)
    ) THEN
      v_operation := 'SOFT_DELETE';
    ELSIF (
      (COALESCE((v_old_json ->> 'is_deleted')::boolean, false) = true
        AND COALESCE((v_new_json ->> 'is_deleted')::boolean, false) = false)
      OR (COALESCE((v_old_json ->> 'is_active')::boolean, false) = false
        AND COALESCE((v_new_json ->> 'is_active')::boolean, false) = true)
      OR ((v_old_json ->> 'deleted_at') IS NOT NULL AND (v_new_json ->> 'deleted_at') IS NULL)
    ) THEN
      v_operation := 'RESTORE';
    ELSE
      v_operation := 'UPDATE';
    END IF;

  ELSIF TG_OP = 'DELETE' THEN
    v_operation := 'DELETE';
    v_old_json := to_jsonb(OLD);
    v_new_json := NULL;
  END IF;

  INSERT INTO public.audit_log (
    table_name,
    operation,
    user_id,
    user_email,
    old_data,
    new_data,
    created_at
  )
  VALUES (
    TG_TABLE_NAME,
    v_operation,
    v_user_id,
    v_user_email,
    v_old_json,
    v_new_json,
    now()
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  v_tbl text;
  v_trg text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['department', 'job', 'employee', 'jobhistory', 'job_history']
  LOOP
    IF to_regclass(format('public.%I', v_tbl)) IS NOT NULL THEN
      v_trg := format('trg_%s_s3_dba_07_audit', v_tbl);
      EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I;', v_trg, v_tbl);
      EXECUTE format(
        'CREATE TRIGGER %I
         AFTER INSERT OR UPDATE OR DELETE ON public.%I
         FOR EACH ROW
         EXECUTE FUNCTION public.fn_s3_dba_07_hr_audit_log();',
        v_trg,
        v_tbl
      );
    END IF;
  END LOOP;
END;
$$;

COMMIT;
