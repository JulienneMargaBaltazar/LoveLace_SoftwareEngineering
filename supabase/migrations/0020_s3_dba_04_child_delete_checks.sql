-- S3-DBA-04 (Issue #119): Child-record delete checks for employee, department, job

-- 1. Helper function: can_delete_department(p_deptcode)
CREATE OR REPLACE FUNCTION public.can_delete_department(p_deptcode character varying)
RETURNS TABLE (
  can_delete boolean,
  active_employee_count integer,
  active_jobhistory_count integer,
  blocking_count integer
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_emp_count integer := 0;
  v_jh_count  integer := 0;
BEGIN
  SELECT COUNT(*)::integer
    INTO v_emp_count
    FROM public.employee e
   WHERE e.deptcode = p_deptcode::text
     AND COALESCE(e.is_deleted, false) = false;

  SELECT COUNT(*)::integer
    INTO v_jh_count
    FROM public.jobhistory jh
   WHERE jh.deptcode = p_deptcode
     AND COALESCE(jh.is_deleted, false) = false;

  RETURN QUERY
  SELECT
    ((v_emp_count + v_jh_count) = 0),
    v_emp_count,
    v_jh_count,
    (v_emp_count + v_jh_count);
END;
$$;

-- 2. Helper function: can_delete_job(p_jobcode)
CREATE OR REPLACE FUNCTION public.can_delete_job(p_jobcode character varying)
RETURNS TABLE (
  can_delete boolean,
  active_employee_count integer,
  active_jobhistory_count integer,
  blocking_count integer
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_emp_count integer := 0;
  v_jh_count  integer := 0;
BEGIN
  SELECT COUNT(*)::integer
    INTO v_emp_count
    FROM public.employee e
   WHERE e.jobcode = p_jobcode::text
     AND COALESCE(e.is_deleted, false) = false;

  SELECT COUNT(*)::integer
    INTO v_jh_count
    FROM public.jobhistory jh
   WHERE jh.jobcode = p_jobcode
     AND COALESCE(jh.is_deleted, false) = false;

  RETURN QUERY
  SELECT
    ((v_emp_count + v_jh_count) = 0),
    v_emp_count,
    v_jh_count,
    (v_emp_count + v_jh_count);
END;
$$;

-- 3. Helper function: can_delete_employee(p_empno)
CREATE OR REPLACE FUNCTION public.can_delete_employee(p_empno character varying)
RETURNS TABLE (
  can_delete boolean,
  active_user_count integer,
  active_jobhistory_count integer,
  blocking_count integer
)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_user_count integer := 0;
  v_jh_count   integer := 0;
BEGIN
  SELECT COUNT(*)::integer
    INTO v_user_count
    FROM public.app_user u
   WHERE u.empno = p_empno
     AND COALESCE(u.is_blocked, false) = false;

  SELECT COUNT(*)::integer
    INTO v_jh_count
    FROM public.jobhistory jh
   WHERE jh.empno = p_empno
     AND COALESCE(jh.is_deleted, false) = false;

  RETURN QUERY
  SELECT
    ((v_user_count + v_jh_count) = 0),
    v_user_count,
    v_jh_count,
    (v_user_count + v_jh_count);
END;
$$;

-- 4. Guard against soft-deleting department, job, or employee when active child records exist
CREATE OR REPLACE FUNCTION public.trg_s3_dba_04_guard_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_can_delete boolean;
  v_blocking_count integer;
BEGIN
  IF NOT (COALESCE(OLD.is_deleted, false) = false AND COALESCE(NEW.is_deleted, false) = true) THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'department' THEN
    SELECT can_delete, blocking_count
      INTO v_can_delete, v_blocking_count
      FROM public.can_delete_department(OLD.deptcode);
    IF NOT COALESCE(v_can_delete, false) THEN
      RAISE EXCEPTION 'Cannot delete department %: % active child record(s) exist', OLD.deptcode, v_blocking_count
        USING ERRCODE = '23503';
    END IF;

  ELSIF TG_TABLE_NAME = 'job' THEN
    SELECT can_delete, blocking_count
      INTO v_can_delete, v_blocking_count
      FROM public.can_delete_job(OLD.jobcode);
    IF NOT COALESCE(v_can_delete, false) THEN
      RAISE EXCEPTION 'Cannot delete job %: % active child record(s) exist', OLD.jobcode, v_blocking_count
        USING ERRCODE = '23503';
    END IF;

  ELSIF TG_TABLE_NAME = 'employee' THEN
    SELECT can_delete, blocking_count
      INTO v_can_delete, v_blocking_count
      FROM public.can_delete_employee(OLD.empno);
    IF NOT COALESCE(v_can_delete, false) THEN
      RAISE EXCEPTION 'Cannot delete employee %: % active child record(s) exist', OLD.empno, v_blocking_count
        USING ERRCODE = '23503';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_s3_dba_04_department_soft_delete ON public.department;
CREATE TRIGGER trg_s3_dba_04_department_soft_delete
  BEFORE UPDATE OF is_deleted ON public.department
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_s3_dba_04_guard_soft_delete();

DROP TRIGGER IF EXISTS trg_s3_dba_04_job_soft_delete ON public.job;
CREATE TRIGGER trg_s3_dba_04_job_soft_delete
  BEFORE UPDATE OF is_deleted ON public.job
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_s3_dba_04_guard_soft_delete();

DROP TRIGGER IF EXISTS trg_s3_dba_04_employee_soft_delete ON public.employee;
CREATE TRIGGER trg_s3_dba_04_employee_soft_delete
  BEFORE UPDATE OF is_deleted ON public.employee
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_s3_dba_04_guard_soft_delete();

-- 5. Enforce ON DELETE RESTRICT on FKs referencing department, job, and employee (excluding app_user.empno)
DO $$
DECLARE
  rec record;
  v_cols text;
  v_ref_cols text;
BEGIN
  FOR rec IN
    SELECT c.oid,
           c.conname,
           c.conrelid,
           c.confrelid,
           c.conkey,
           c.confkey
      FROM pg_constraint c
     WHERE c.contype = 'f'
       AND c.confrelid IN ('public.department'::regclass, 'public.job'::regclass, 'public.employee'::regclass)
       AND NOT (c.conrelid = 'public.app_user'::regclass AND c.confrelid = 'public.employee'::regclass)
  LOOP
    SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY u.ord)
      INTO v_cols
      FROM unnest(rec.conkey) WITH ORDINALITY AS u(attnum, ord)
      JOIN pg_attribute a ON a.attrelid = rec.conrelid AND a.attnum = u.attnum;

    SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY u.ord)
      INTO v_ref_cols
      FROM unnest(rec.confkey) WITH ORDINALITY AS u(attnum, ord)
      JOIN pg_attribute a ON a.attrelid = rec.confrelid AND a.attnum = u.attnum;

    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', rec.conrelid::regclass, rec.conname);
    EXECUTE format(
      'ALTER TABLE %s ADD CONSTRAINT %I FOREIGN KEY (%s) REFERENCES %s (%s) ON DELETE RESTRICT',
      rec.conrelid::regclass,
      rec.conname,
      v_cols,
      rec.confrelid::regclass,
      v_ref_cols
    );
  END LOOP;
END $$;
