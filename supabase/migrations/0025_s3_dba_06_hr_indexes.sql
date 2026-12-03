/* S3-DBA-06 (Issue #121): Tune HR search, timeline, and lookup indexes */
/* Depends on: S3-DBA-05 (0024). Safe to re-run: every statement uses IF NOT EXISTS. */
/* Schema notes: employee uses lastname/firstname and the is_deleted flag (not deleted_at); */
/* jobhistory uses effdate. */

/* Requirement 1a: employee name search (last name, then first name) */
CREATE INDEX IF NOT EXISTS idx_employee_lastname_firstname
  ON public.employee (lastname, firstname);

/* Requirement 1b: soft-delete aware listing (only live rows, ordered by name) */
CREATE INDEX IF NOT EXISTS idx_employee_active_lastname_firstname
  ON public.employee (lastname, firstname)
  WHERE is_deleted = FALSE;

/* employee foreign key lookups (department / job pages, joins) */
CREATE INDEX IF NOT EXISTS idx_employee_deptcode ON public.employee (deptcode);
CREATE INDEX IF NOT EXISTS idx_employee_jobcode  ON public.employee (jobcode);

/* Requirement 1c: job history timeline (latest assignment first). Already created in 0017; kept idempotent. */
CREATE INDEX IF NOT EXISTS idx_jobhistory_empno_effdate_desc
  ON public.jobhistory (empno, effdate DESC);

/* jobhistory lookups used by the child-delete checks (active rows only) */
CREATE INDEX IF NOT EXISTS idx_jobhistory_deptcode_active
  ON public.jobhistory (deptcode) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_jobhistory_jobcode_active
  ON public.jobhistory (jobcode) WHERE is_deleted = FALSE;

/* Requirement 1d: department / job lookup columns (deptcode and jobcode are already primary keys) */
CREATE INDEX IF NOT EXISTS idx_department_deptname ON public.department (deptname);
CREATE INDEX IF NOT EXISTS idx_job_jobdesc         ON public.job (jobdesc);

/* Refresh planner statistics so the new indexes are considered right away */
ANALYZE public.employee;
ANALYZE public.jobhistory;
ANALYZE public.department;
ANALYZE public.job;
