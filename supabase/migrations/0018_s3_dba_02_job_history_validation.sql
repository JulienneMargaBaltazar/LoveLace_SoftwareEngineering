/* S3-DBA-02 (Issue #117): Job history unique effective dates, salary/date bounds, and FK checks */

DO $$
BEGIN
IF NOT EXISTS (
SELECT 1
FROM pg_constraint
WHERE conname = 'uq_jobhistory_empno_effdate'
  AND conrelid = 'public.jobhistory'::regclass
) THEN
ALTER TABLE public.jobhistory
  ADD CONSTRAINT uq_jobhistory_empno_effdate
  UNIQUE (empno, effdate);
END IF;
END $$;

DO $$
BEGIN
IF NOT EXISTS (
SELECT 1
FROM pg_constraint
WHERE conname = 'chk_jobhistory_salary_positive'
  AND conrelid = 'public.jobhistory'::regclass
) THEN
ALTER TABLE public.jobhistory
  ADD CONSTRAINT chk_jobhistory_salary_positive
  CHECK (salary > 0);
END IF;
END $$;

DO $$
BEGIN
IF NOT EXISTS (
SELECT 1
FROM pg_constraint
WHERE conname = 'chk_employee_sep_after_hire'
  AND conrelid = 'public.employee'::regclass
) THEN
ALTER TABLE public.employee
  ADD CONSTRAINT chk_employee_sep_after_hire
  CHECK (sepdate IS NULL OR hiredate IS NULL OR sepdate >= hiredate);
END IF;
END $$;

DO $$
BEGIN
IF NOT EXISTS (
SELECT 1
FROM pg_constraint
WHERE conname = 'fk_jobhistory_department'
  AND conrelid = 'public.jobhistory'::regclass
) THEN
ALTER TABLE public.jobhistory
  ADD CONSTRAINT fk_jobhistory_department
  FOREIGN KEY (deptcode) REFERENCES public.department (deptcode);
END IF;

IF NOT EXISTS (
SELECT 1
FROM pg_constraint
WHERE conname = 'fk_jobhistory_job'
  AND conrelid = 'public.jobhistory'::regclass
) THEN
ALTER TABLE public.jobhistory
  ADD CONSTRAINT fk_jobhistory_job
  FOREIGN KEY (jobcode) REFERENCES public.job (jobcode);
END IF;
END $$;
