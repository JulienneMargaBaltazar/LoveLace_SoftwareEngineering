-- Migration: 0029_s4_dba_02_payment_balance_views.sql
-- Purpose: S4-DBA-02 - Create v_transaction_balances and v_customer_balances views
--          using exact NUMERIC arithmetic and excluding soft-deleted sales/payments.

BEGIN;

CREATE INDEX IF NOT EXISTS idx_payment_transno_active
  ON public.payment (transno)
  WHERE COALESCE(is_deleted, false) = false;

CREATE OR REPLACE VIEW public.v_transaction_balances
WITH (security_invoker = true) AS
WITH paid_by_sale AS (
  SELECT
    p.transno,
    COALESCE(SUM(p.amount::numeric(14, 2)), 0.00)::numeric(14, 2) AS total_paid
  FROM public.payment p
  JOIN public.sales s
    ON s.transno = p.transno
  WHERE COALESCE(p.is_deleted, false) = false
    AND COALESCE(s.is_deleted, false) = false
  GROUP BY p.transno
)
SELECT
  vst.transno,
  vst.salesdate,
  vst.custno,
  vst.empno,
  vst.line_item_count,
  vst.total_amount::numeric(14, 2) AS total_amount,
  COALESCE(pbs.total_paid, 0.00)::numeric(14, 2) AS total_paid,
  (vst.total_amount::numeric(14, 2) - COALESCE(pbs.total_paid, 0.00)::numeric(14, 2))::numeric(14, 2) AS balance_due,
  CASE
    WHEN COALESCE(pbs.total_paid, 0.00)::numeric(14, 2) <= 0.00 THEN 'Unpaid'
    WHEN (vst.total_amount::numeric(14, 2) - COALESCE(pbs.total_paid, 0.00)::numeric(14, 2)) <= 0.00 THEN 'Paid'
    ELSE 'Partial'
  END AS payment_status
FROM public.v_sales_totals vst
LEFT JOIN paid_by_sale pbs
  ON pbs.transno = vst.transno;

CREATE OR REPLACE VIEW public.v_customer_balances
WITH (security_invoker = true) AS
SELECT
  c.custno,
  c.custname,
  COUNT(vtb.transno)::integer AS active_sale_count,
  COALESCE(SUM(vtb.total_amount), 0.00)::numeric(14, 2) AS total_billed,
  COALESCE(SUM(vtb.total_paid), 0.00)::numeric(14, 2) AS total_paid,
  COALESCE(SUM(vtb.balance_due), 0.00)::numeric(14, 2) AS open_balance
FROM public.customer c
LEFT JOIN public.v_transaction_balances vtb
  ON vtb.custno = c.custno
WHERE COALESCE(c.is_deleted, false) = false
GROUP BY
  c.custno,
  c.custname;

COMMIT;
