\pset pager off
\echo '== 1. Expected views (MISSING = problem)'
SELECT e.name AS view_name, CASE WHEN v.table_name IS NULL THEN 'MISSING' ELSE 'ok' END AS status
FROM (VALUES ('customer_active'),('employee_active'),('pricehist_active'),('salesdetail_active'),
  ('v_active_customers'),('v_active_products'),('v_active_employees'),('v_active_departments'),
  ('v_active_jobs'),('v_employee_current_assignment'),('v_sales_totals'),('v_transaction_balances'),
  ('v_customer_balances'),('v_report_product_master'),('v_report_active_employees'),
  ('v_report_all_employees'),('v_audit_log_viewer')) AS e(name)
LEFT JOIN information_schema.views v ON v.table_schema = 'public' AND v.table_name = e.name
ORDER BY 2 DESC, 1;

\echo '== 2. Expected audit triggers (MISSING = problem)'
SELECT e.name AS trigger_name, CASE WHEN t.tgname IS NULL THEN 'MISSING'
       WHEN t.tgenabled = 'O' THEN 'ok (enabled)' ELSE 'DISABLED' END AS status
FROM (VALUES ('customer_audit_aiud'),('product_audit_aiud'),('pricehist_audit_aiud'),
  ('trg_department_s3_dba_07_audit'),('trg_job_s3_dba_07_audit'),
  ('trg_employee_s3_dba_07_audit'),('trg_jobhistory_s3_dba_07_audit')) AS e(name)
LEFT JOIN pg_trigger t ON t.tgname = e.name AND NOT t.tgisinternal
ORDER BY 2 DESC, 1;

\echo '== 3. All non-internal triggers'
SELECT tgrelid::regclass AS table_name, tgname, tgenabled FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1, 2;

\echo '== 4. Check constraints'
SELECT conrelid::regclass AS table_name, conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace ORDER BY 1, 2;

\echo '== 5. Indexes'
SELECT tablename, indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1, 2;

\echo '== 6. Audit smoke test (rolled back, leaves no data)'
BEGIN;
INSERT INTO public.customer (custno, custname, address, payterm) VALUES ('ZZ9999', 'Audit Smoke', 'x', 'COD');
SELECT table_name, operation, new_data ->> 'custno' AS custno FROM public.audit_log WHERE new_data ->> 'custno' = 'ZZ9999';
ROLLBACK;
