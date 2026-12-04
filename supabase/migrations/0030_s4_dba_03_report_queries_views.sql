-- Migration: 0030_s4_dba_03_report_queries_views.sql
-- Purpose: S4-DBA-03 - Report views, parameterized Top N date-range functions,
--          and composite index on sales(salesdate, is_deleted).

BEGIN;

-- 1. Composite index supporting date-range filters and soft-delete exclusion on sales
CREATE INDEX IF NOT EXISTS idx_sales_salesdate_is_deleted
  ON public.sales (salesdate, is_deleted);

-- 2. Product Master List with current effective price (excluding soft-deleted rows)
CREATE OR REPLACE VIEW public.v_report_product_master
WITH (security_invoker = true) AS
SELECT
  p.prodcode,
  p.description,
  p.unit,
  COALESCE(curr_price.unitprice, 0.00)::numeric(12, 2) AS current_unitprice,
  curr_price.effdate AS price_effdate,
  p.is_deleted
FROM public.product p
LEFT JOIN LATERAL (
  SELECT ph.unitprice, ph.effdate
  FROM public.pricehist ph
  WHERE ph.prodcode = p.prodcode
    AND COALESCE(ph.is_deleted, false) = false
    AND ph.effdate <= CURRENT_DATE
  ORDER BY ph.effdate DESC, ph.price_id DESC
  LIMIT 1
) curr_price ON true
WHERE COALESCE(p.is_deleted, false) = false;

-- 3. Active Employees view
CREATE OR REPLACE VIEW public.v_report_active_employees
WITH (security_invoker = true) AS
SELECT
  e.empno,
  e.firstname,
  e.lastname,
  e.gender,
  e.hiredate,
  e.sepdate,
  COALESCE(latest_jh.deptcode, e.deptcode) AS deptcode,
  d.deptname,
  COALESCE(latest_jh.jobcode, e.jobcode) AS jobcode,
  j.jobdesc AS job_title,
  latest_jh.salary::numeric(14, 2) AS current_salary,
  'Active'::text AS employment_status
FROM public.employee e
LEFT JOIN LATERAL (
  SELECT jh.deptcode, jh.jobcode, jh.salary, jh.effdate
  FROM public.jobhistory jh
  WHERE jh.empno = e.empno
    AND COALESCE(jh.is_deleted, false) = false
    AND jh.effdate <= CURRENT_DATE
  ORDER BY jh.effdate DESC
  LIMIT 1
) latest_jh ON true
LEFT JOIN public.department d
  ON d.deptcode = COALESCE(latest_jh.deptcode, e.deptcode)
LEFT JOIN public.job j
  ON j.jobcode = COALESCE(latest_jh.jobcode, e.jobcode)
WHERE COALESCE(e.is_deleted, false) = false
  AND e.sepdate IS NULL;

-- 4. All Employees (with separation status)
CREATE OR REPLACE VIEW public.v_report_all_employees
WITH (security_invoker = true) AS
SELECT
  e.empno,
  e.firstname,
  e.lastname,
  e.gender,
  e.hiredate,
  e.sepdate,
  COALESCE(latest_jh.deptcode, e.deptcode) AS deptcode,
  d.deptname,
  COALESCE(latest_jh.jobcode, e.jobcode) AS jobcode,
  j.jobdesc AS job_title,
  latest_jh.salary::numeric(14, 2) AS current_salary,
  COALESCE(e.is_deleted, false) AS is_deleted,
  CASE
    WHEN COALESCE(e.is_deleted, false) = true THEN 'Archived / Soft-Deleted'
    WHEN e.sepdate IS NOT NULL THEN 'Separated'
    ELSE 'Active'
  END AS separation_status
FROM public.employee e
LEFT JOIN LATERAL (
  SELECT jh.deptcode, jh.jobcode, jh.salary, jh.effdate
  FROM public.jobhistory jh
  WHERE jh.empno = e.empno
    AND COALESCE(jh.is_deleted, false) = false
    AND jh.effdate <= CURRENT_DATE
  ORDER BY jh.effdate DESC
  LIMIT 1
) latest_jh ON true
LEFT JOIN public.department d
  ON d.deptcode = COALESCE(latest_jh.deptcode, e.deptcode)
LEFT JOIN public.job j
  ON j.jobcode = COALESCE(latest_jh.jobcode, e.jobcode);

-- 5. Employee Job History (optional empno filter; NULL returns all active history rows)
CREATE OR REPLACE FUNCTION public.fn_report_employee_job_history(
  p_empno text DEFAULT NULL
)
RETURNS TABLE (
  empno text,
  employee_name text,
  effdate date,
  deptcode text,
  deptname text,
  jobcode text,
  job_title text,
  salary numeric(14, 2)
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    jh.empno::text,
    TRIM(COALESCE(e.firstname, '') || ' ' || COALESCE(e.lastname, ''))::text AS employee_name,
    jh.effdate,
    jh.deptcode::text,
    d.deptname::text,
    jh.jobcode::text,
    j.jobdesc::text AS job_title,
    jh.salary::numeric(14, 2)
  FROM public.jobhistory jh
  JOIN public.employee e
    ON e.empno = jh.empno
  LEFT JOIN public.department d
    ON d.deptcode = jh.deptcode
  LEFT JOIN public.job j
    ON j.jobcode = jh.jobcode
  WHERE COALESCE(jh.is_deleted, false) = false
    AND (p_empno IS NULL OR jh.empno = p_empno)
  ORDER BY jh.empno, jh.effdate DESC;
$$;

-- 6. Top Customers by billed/paid/open balance within date range, limit N
CREATE OR REPLACE FUNCTION public.fn_report_top_customers(
  p_start_date date,
  p_end_date date,
  p_limit integer DEFAULT 10
)
RETURNS TABLE (
  custno text,
  custname text,
  sale_count integer,
  total_billed numeric(14, 2),
  total_paid numeric(14, 2),
  open_balance numeric(14, 2)
)
LANGUAGE sql
STABLE
AS $$
  WITH range_tx AS (
    SELECT
      vtb.custno,
      vtb.transno,
      vtb.total_amount,
      vtb.total_paid,
      vtb.balance_due
    FROM public.v_transaction_balances vtb
    JOIN public.sales s
      ON s.transno = vtb.transno
    WHERE COALESCE(s.is_deleted, false) = false
      AND s.salesdate >= p_start_date
      AND s.salesdate <= p_end_date
  )
  SELECT
    c.custno::text,
    c.custname::text,
    COUNT(rtx.transno)::integer AS sale_count,
    COALESCE(SUM(rtx.total_amount), 0.00)::numeric(14, 2) AS total_billed,
    COALESCE(SUM(rtx.total_paid), 0.00)::numeric(14, 2) AS total_paid,
    COALESCE(SUM(rtx.balance_due), 0.00)::numeric(14, 2) AS open_balance
  FROM public.customer c
  JOIN range_tx rtx
    ON rtx.custno = c.custno
  WHERE COALESCE(c.is_deleted, false) = false
  GROUP BY c.custno, c.custname
  ORDER BY total_billed DESC, c.custno ASC
  LIMIT GREATEST(COALESCE(p_limit, 10), 1);
$$;

-- 7. Top Products by revenue and quantity within date range, limit N
CREATE OR REPLACE FUNCTION public.fn_report_top_products(
  p_start_date date,
  p_end_date date,
  p_limit integer DEFAULT 10
)
RETURNS TABLE (
  prodcode text,
  description text,
  unit text,
  total_quantity numeric(14, 2),
  total_revenue numeric(14, 2)
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    p.prodcode::text,
    p.description::text,
    p.unit::text,
    COALESCE(SUM(sd.quantity::numeric(14, 2)), 0.00)::numeric(14, 2) AS total_quantity,
    COALESCE(
      SUM(
        (sd.quantity::numeric(12, 2) * COALESCE(eff_p.unitprice, 0.00)::numeric(12, 2))::numeric(14, 2)
      ),
      0.00
    )::numeric(14, 2) AS total_revenue
  FROM public.salesdetail sd
  JOIN public.sales s
    ON s.transno = sd.transno
  JOIN public.product p
    ON p.prodcode = sd.prodcode
  LEFT JOIN LATERAL (
    SELECT ph.unitprice
    FROM public.pricehist ph
    WHERE ph.prodcode = sd.prodcode
      AND COALESCE(ph.is_deleted, false) = false
      AND ph.effdate <= s.salesdate
    ORDER BY ph.effdate DESC, ph.price_id DESC
    LIMIT 1
  ) eff_p ON true
  WHERE COALESCE(s.is_deleted, false) = false
    AND COALESCE(sd.is_deleted, false) = false
    AND COALESCE(p.is_deleted, false) = false
    AND s.salesdate >= p_start_date
    AND s.salesdate <= p_end_date
  GROUP BY p.prodcode, p.description, p.unit
  ORDER BY total_revenue DESC, p.prodcode ASC
  LIMIT GREATEST(COALESCE(p_limit, 10), 1);
$$;

-- 8. Top Sales transactions within date range, limit N
CREATE OR REPLACE FUNCTION public.fn_report_top_sales(
  p_start_date date,
  p_end_date date,
  p_limit integer DEFAULT 10
)
RETURNS TABLE (
  transno text,
  salesdate date,
  custno text,
  custname text,
  total_amount numeric(14, 2),
  total_paid numeric(14, 2),
  balance_due numeric(14, 2),
  payment_status text
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    vtb.transno::text,
    vtb.salesdate,
    vtb.custno::text,
    c.custname::text,
    vtb.total_amount::numeric(14, 2),
    vtb.total_paid::numeric(14, 2),
    vtb.balance_due::numeric(14, 2),
    vtb.payment_status::text
  FROM public.v_transaction_balances vtb
  JOIN public.sales s
    ON s.transno = vtb.transno
  LEFT JOIN public.customer c
    ON c.custno = vtb.custno
  WHERE COALESCE(s.is_deleted, false) = false
    AND vtb.salesdate >= p_start_date
    AND vtb.salesdate <= p_end_date
  ORDER BY vtb.total_amount DESC, vtb.transno ASC
  LIMIT GREATEST(COALESCE(p_limit, 10), 1);
$$;

COMMIT;
