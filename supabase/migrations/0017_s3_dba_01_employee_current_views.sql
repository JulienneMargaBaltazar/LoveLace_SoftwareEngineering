/* S3-DBA-01 (Issue #116): Active views, composite index, and current assignment resolution */

CREATE INDEX IF NOT EXISTS idx_jobhistory_empno_effdate_desc
  ON public.jobhistory (empno, effdate DESC);

CREATE OR REPLACE VIEW public.v_active_employees
WITH (security_invoker = true) AS
SELECT
  empno,
  firstname,
  lastname,
  gender,
  birthdate,
  hiredate,
  sepdate,
  jobcode,
  deptcode,
  stamp
FROM public.employee
WHERE is_deleted = FALSE
  AND sepdate IS NULL;

CREATE OR REPLACE VIEW public.v_active_departments
WITH (security_invoker = true) AS
SELECT
  deptcode,
  deptname,
  stamp
FROM public.department
WHERE is_deleted = FALSE;

CREATE OR REPLACE VIEW public.v_active_jobs
WITH (security_invoker = true) AS
SELECT
  jobcode,
  jobdesc,
  stamp
FROM public.job
WHERE is_deleted = FALSE;

CREATE OR REPLACE VIEW public.v_employee_current_assignment
WITH (security_invoker = true) AS
SELECT
  e.empno,
  e.firstname,
  e.lastname,
  latest_jh.effdate AS effective_date,
  COALESCE(latest_jh.deptcode, e.deptcode) AS deptcode,
  d.deptname,
  COALESCE(latest_jh.jobcode, e.jobcode) AS jobcode,
  j.jobdesc AS job_title,
  latest_jh.salary
FROM public.v_active_employees e
LEFT JOIN LATERAL (
  SELECT
    jh.empno,
    jh.jobcode,
    jh.effdate,
    jh.salary,
    jh.deptcode
  FROM public.jobhistory jh
  WHERE jh.empno = e.empno
    AND jh.is_deleted = FALSE
    AND jh.effdate <= CURRENT_DATE
  ORDER BY jh.effdate DESC
  LIMIT 1
) latest_jh ON TRUE
LEFT JOIN public.v_active_departments d
  ON d.deptcode = COALESCE(latest_jh.deptcode, e.deptcode)
LEFT JOIN public.v_active_jobs j
  ON j.jobcode = COALESCE(latest_jh.jobcode, e.jobcode);

CREATE OR REPLACE FUNCTION public.get_employee_assignment_as_of(
  p_target_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  empno TEXT,
  firstname TEXT,
  lastname TEXT,
  effective_date DATE,
  deptcode TEXT,
  deptname TEXT,
  jobcode TEXT,
  job_title TEXT,
  salary NUMERIC
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    e.empno::TEXT,
    e.firstname::TEXT,
    e.lastname::TEXT,
    latest_jh.effdate AS effective_date,
    COALESCE(latest_jh.deptcode, e.deptcode)::TEXT AS deptcode,
    d.deptname::TEXT,
    COALESCE(latest_jh.jobcode, e.jobcode)::TEXT AS jobcode,
    j.jobdesc::TEXT AS job_title,
    latest_jh.salary
  FROM public.v_active_employees e
  LEFT JOIN LATERAL (
    SELECT
      jh.empno,
      jh.jobcode,
      jh.effdate,
      jh.salary,
      jh.deptcode
    FROM public.jobhistory jh
    WHERE jh.empno = e.empno
      AND jh.is_deleted = FALSE
      AND jh.effdate <= COALESCE(p_target_date, CURRENT_DATE)
    ORDER BY jh.effdate DESC
    LIMIT 1
  ) latest_jh ON TRUE
  LEFT JOIN public.v_active_departments d
    ON d.deptcode = COALESCE(latest_jh.deptcode, e.deptcode)
  LEFT JOIN public.v_active_jobs j
    ON j.jobcode = COALESCE(latest_jh.jobcode, e.jobcode);
$$;
