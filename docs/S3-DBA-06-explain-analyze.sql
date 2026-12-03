-- S3-DBA-06 (Issue #121) - Requirement 1: verify the indexes with EXPLAIN ANALYZE
-- Run in the Supabase SQL Editor. Run ONE block at a time (the editor only shows the last result),
-- and screenshot each plan for the PR.
--
-- Why "SET LOCAL enable_seqscan = off"? The demo tables only have a few dozen rows, so the planner
-- would normally choose a cheaper Seq Scan. Turning seq scans off for this one transaction proves the
-- index CAN be used. ROLLBACK undoes the setting. These blocks only SELECT, so no data is changed.

-- 0) List the indexes that exist
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND tablename IN ('employee','jobhistory','department','job')
ORDER BY tablename, indexname;

-- 1) employee(lastname, firstname)        expect: Index Scan using idx_employee_lastname_firstname
BEGIN;
SET LOCAL enable_seqscan = off;
EXPLAIN (ANALYZE, BUFFERS)
SELECT empno FROM public.employee WHERE lastname = 'Santos' AND firstname = 'Maria';
ROLLBACK;

-- 2) soft-delete aware listing             expect: Index Scan using idx_employee_active_lastname_firstname
BEGIN;
SET LOCAL enable_seqscan = off;
EXPLAIN (ANALYZE, BUFFERS)
SELECT empno, lastname, firstname FROM public.employee
WHERE is_deleted = FALSE ORDER BY lastname, firstname;
ROLLBACK;

-- 3) job history timeline                  expect: Index Scan using idx_jobhistory_empno_effdate_desc
BEGIN;
SET LOCAL enable_seqscan = off;
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM public.jobhistory
WHERE empno = 'H0003' AND effdate <= CURRENT_DATE
ORDER BY effdate DESC LIMIT 1;
ROLLBACK;

-- 4) department lookup by name             expect: Index Scan using idx_department_deptname
BEGIN;
SET LOCAL enable_seqscan = off;
EXPLAIN (ANALYZE, BUFFERS)
SELECT deptcode FROM public.department WHERE deptname = 'Finance';
ROLLBACK;

-- 5) job lookup by description             expect: Index Scan using idx_job_jobdesc
BEGIN;
SET LOCAL enable_seqscan = off;
EXPLAIN (ANALYZE, BUFFERS)
SELECT jobcode FROM public.job WHERE jobdesc = 'Accountant';
ROLLBACK;

-- 6) delete-check lookup on job history    expect: Index (Only) Scan using idx_jobhistory_deptcode_active
BEGIN;
SET LOCAL enable_seqscan = off;
EXPLAIN (ANALYZE, BUFFERS)
SELECT 1 FROM public.jobhistory WHERE deptcode = 'DFN' AND is_deleted = FALSE LIMIT 1;
ROLLBACK;
