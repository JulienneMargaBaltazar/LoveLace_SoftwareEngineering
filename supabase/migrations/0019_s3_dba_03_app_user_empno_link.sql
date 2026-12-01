/* S3-DBA-03 (Issue #118): Add nullable empno (varchar(5)) to app_user and link to employee(empno) */

/* 1. Add nullable empno column to app_user matching employee.empno type */
ALTER TABLE public.app_user
  ADD COLUMN IF NOT EXISTS empno character varying(5);

ALTER TABLE public.app_user
  ALTER COLUMN empno TYPE character varying(5);

ALTER TABLE public.app_user
  ALTER COLUMN empno DROP NOT NULL;

/* 2. Foreign key from app_user.empno -> employee.empno (ON DELETE SET NULL preserves user account) */
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_app_user_empno_employee'
      AND conrelid = 'public.app_user'::regclass
  ) THEN
    ALTER TABLE public.app_user
      ADD CONSTRAINT fk_app_user_empno_employee
      FOREIGN KEY (empno)
      REFERENCES public.employee (empno)
      ON DELETE SET NULL;
  END IF;
END $$;

/* 3. Partial unique index on app_user(empno) WHERE empno IS NOT NULL */
CREATE UNIQUE INDEX IF NOT EXISTS uq_app_user_empno_not_null
  ON public.app_user (empno)
  WHERE empno IS NOT NULL;
