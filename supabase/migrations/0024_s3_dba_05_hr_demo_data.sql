/* S3-DBA-05 (Issue #120): Idempotent HR demo seed (department, job, employee, jobhistory, app_user link) */
/* Depends on: S3-DBA-02 (0018), S3-DBA-03 (0019), S3-DBA-04 (0020) */
/* Safe to re-run: every INSERT uses ON CONFLICT DO NOTHING; no UPDATE of existing rows except app_user.empno link. */
/* Seeded employee numbers: H0001-H0015 (kept apart from real data). */
BEGIN;

/* Explicit audit_user() context (same pattern as 0016) */
SELECT
  set_config('request.jwt.claim.email', 'lacusclyne@hope.com', true),
  set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","email":"lacusclyne@hope.com","role":"admin"}', true);

/* 1. Departments (6) */
INSERT INTO public.department (deptcode, deptname, is_deleted)
VALUES
  ('DHR', 'Human Resources', FALSE),
  ('DFN', 'Finance', FALSE),
  ('DIT', 'Information Tech', FALSE),
  ('DOP', 'Operations', FALSE),
  ('DSL', 'Sales', FALSE),
  ('DMK', 'Marketing', FALSE)
ON CONFLICT DO NOTHING;

/* 2. Job titles (10) */
INSERT INTO public.job (jobcode, jobdesc, is_deleted)
VALUES
  ('MGR', 'Department Manager', FALSE),
  ('HRS', 'HR Specialist', FALSE),
  ('ACT', 'Accountant', FALSE),
  ('SAC', 'Senior Accountant', FALSE),
  ('DEV', 'Software Developer', FALSE),
  ('SDV', 'Senior Developer', FALSE),
  ('SLR', 'Sales Representative', FALSE),
  ('SLM', 'Sales Manager', FALSE),
  ('MKS', 'Marketing Specialist', FALSE),
  ('OPS', 'Ops Supervisor', FALSE)
ON CONFLICT DO NOTHING;

/* 3. Employees (15): 10 active, 2 separated, 2 soft-deleted, 1 more active (H0013) */
/* jobcode/deptcode = assignment as of the seed date (before the future-dated promotions) */
INSERT INTO public.employee
  (empno, firstname, lastname, gender, birthdate, hiredate, sepdate, jobcode, deptcode, is_deleted)
VALUES
  ('H0001', 'Maria',   'Santos',      'F', '1988-04-12', '2019-02-04', NULL,         'MGR', 'DHR', FALSE),
  ('H0002', 'Jose',    'Reyes',       'M', '1990-07-23', '2020-06-15', NULL,         'SDV', 'DIT', FALSE),
  ('H0003', 'Ana',     'Cruz',        'F', '1992-11-02', '2021-01-11', NULL,         'ACT', 'DFN', FALSE),
  ('H0004', 'Luis',    'Garcia',      'M', '1985-03-30', '2018-09-03', NULL,         'SLM', 'DSL', FALSE),
  ('H0005', 'Carla',   'Mendoza',     'F', '1993-08-19', '2022-03-07', NULL,         'MKS', 'DMK', FALSE),
  ('H0006', 'Ramon',   'Dizon',       'M', '1987-12-05', '2017-05-22', NULL,         'MGR', 'DOP', FALSE),
  ('H0007', 'Isabel',  'Ramos',       'F', '1995-01-27', '2023-07-10', NULL,         'HRS', 'DHR', FALSE),
  ('H0008', 'Paolo',   'Villanueva',  'M', '1991-06-14', '2020-10-12', NULL,         'DEV', 'DIT', FALSE),
  ('H0009', 'Teresa',  'Lim',         'F', '1989-09-09', '2019-11-18', NULL,         'MKS', 'DMK', FALSE),
  ('H0010', 'Miguel',  'Torres',      'M', '1994-05-03', '2021-08-02', NULL,         'ACT', 'DFN', FALSE),
  ('H0011', 'Grace',   'Tan',         'F', '1986-02-17', '2016-04-04', '2024-12-31', 'SLM', 'DSL', FALSE),
  ('H0012', 'Rico',    'Bautista',    'M', '1990-10-10', '2018-01-15', '2025-06-30', 'OPS', 'DOP', FALSE),
  ('H0013', 'Nina',    'Flores',      'F', '1996-03-21', '2022-09-19', NULL,         'SLR', 'DSL', FALSE),
  ('H0014', 'Edwin',   'Navarro',     'M', '1984-07-07', '2015-03-02', '2023-01-31', 'OPS', 'DOP', TRUE),
  ('H0015', 'Lorna',   'Aquino',      'F', '1983-12-12', '2014-08-18', NULL,         'ACT', 'DFN', TRUE)
ON CONFLICT DO NOTHING;

/* 4. Job histories: initial hire, promotion, transfer, and 2 future-dated scheduled promotions */
/* Unique key is (empno, effdate) from 0018, so re-runs are skipped. Future dates are fixed (2027). */
INSERT INTO public.jobhistory (empno, jobcode, effdate, salary, deptcode, is_deleted)
VALUES
  /* H0001: hire -> promotion */
  ('H0001', 'HRS', '2019-02-04', 32000.00, 'DHR', FALSE),
  ('H0001', 'MGR', '2021-04-01', 55000.00, 'DHR', FALSE),
  /* H0002: hire -> promotion */
  ('H0002', 'DEV', '2020-06-15', 38000.00, 'DIT', FALSE),
  ('H0002', 'SDV', '2022-07-01', 52000.00, 'DIT', FALSE),
  /* H0003: hire -> FUTURE promotion (scheduled) */
  ('H0003', 'ACT', '2021-01-11', 30000.00, 'DFN', FALSE),
  ('H0003', 'SAC', '2027-02-01', 42000.00, 'DFN', FALSE),
  /* H0004: hire -> promotion */
  ('H0004', 'SLR', '2018-09-03', 28000.00, 'DSL', FALSE),
  ('H0004', 'SLM', '2021-03-01', 45000.00, 'DSL', FALSE),
  /* H0005: hire only */
  ('H0005', 'MKS', '2022-03-07', 30000.00, 'DMK', FALSE),
  /* H0006: hire -> promotion */
  ('H0006', 'OPS', '2017-05-22', 33000.00, 'DOP', FALSE),
  ('H0006', 'MGR', '2023-01-02', 60000.00, 'DOP', FALSE),
  /* H0007: hire -> transfer (Marketing -> HR) */
  ('H0007', 'MKS', '2023-07-10', 29000.00, 'DMK', FALSE),
  ('H0007', 'HRS', '2024-09-02', 31000.00, 'DHR', FALSE),
  /* H0008: hire -> FUTURE promotion (scheduled) */
  ('H0008', 'DEV', '2020-10-12', 36000.00, 'DIT', FALSE),
  ('H0008', 'SDV', '2027-04-01', 50000.00, 'DIT', FALSE),
  /* H0009: hire -> transfer + promotion (Sales -> Marketing) */
  ('H0009', 'SLR', '2019-11-18', 27000.00, 'DSL', FALSE),
  ('H0009', 'MKS', '2023-05-01', 34000.00, 'DMK', FALSE),
  /* H0010: hire only */
  ('H0010', 'ACT', '2021-08-02', 30000.00, 'DFN', FALSE),
  /* H0011 (separated 2024-12-31): hire -> promotion */
  ('H0011', 'SLR', '2016-04-04', 26000.00, 'DSL', FALSE),
  ('H0011', 'SLM', '2020-06-01', 44000.00, 'DSL', FALSE),
  /* H0012 (separated 2025-06-30): hire -> salary adjustment */
  ('H0012', 'OPS', '2018-01-15', 31000.00, 'DOP', FALSE),
  ('H0012', 'OPS', '2022-02-01', 36000.00, 'DOP', FALSE),
  /* H0013: hire only */
  ('H0013', 'SLR', '2022-09-19', 27500.00, 'DSL', FALSE),
  /* H0014, H0015 (soft-deleted employees): history is soft-deleted too, so delete checks stay consistent */
  ('H0014', 'OPS', '2015-03-02', 30000.00, 'DOP', TRUE),
  ('H0015', 'ACT', '2014-08-18', 29000.00, 'DFN', TRUE)
ON CONFLICT DO NOTHING;

/* 5. Link demo app_user accounts to employees (only if not yet linked and the empno is free) */
UPDATE public.app_user u
SET empno = v.empno
FROM (VALUES
  ('lacusclyne@hope.com', 'H0001'),
  ('lovelace@hope.com',   'H0006'),
  ('test@hope.com',       'H0002')
) AS v(email, empno)
WHERE u.email = v.email
  AND u.empno IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.app_user x WHERE x.empno = v.empno);

COMMIT;