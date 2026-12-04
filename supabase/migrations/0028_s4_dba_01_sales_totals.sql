-- Migration: 0028_s4_dba_01_sales_totals.sql
-- Purpose: S4-DBA-01 - Create v_sales_totals view and composite index on salesdetail
--          calculating line_amount and aggregated total_amount per transno.

BEGIN;

CREATE INDEX IF NOT EXISTS idx_salesdetail_transno_prodcode_detail
  ON public.salesdetail (transno, prodcode, detail_id);

CREATE INDEX IF NOT EXISTS idx_pricehist_prodcode_effdate_id
  ON public.pricehist (prodcode, effdate DESC, price_id DESC);

CREATE OR REPLACE VIEW public.v_sales_totals
WITH (security_invoker = true) AS
WITH priced_lines AS (
  SELECT
    sd.detail_id,
    sd.transno,
    sd.prodcode,
    sd.quantity::numeric(12, 2) AS quantity,
    COALESCE(effective_price.unitprice, 0.00)::numeric(12, 2) AS unit_price,
    (sd.quantity::numeric(12, 2) * COALESCE(effective_price.unitprice, 0.00)::numeric(12, 2))::numeric(14, 2) AS line_amount
  FROM public.salesdetail sd
  JOIN public.sales s
    ON s.transno = sd.transno
  LEFT JOIN LATERAL (
    SELECT ph.unitprice
    FROM public.pricehist ph
    WHERE ph.prodcode = sd.prodcode
      AND COALESCE(ph.is_deleted, false) = false
      AND ph.effdate <= s.salesdate
    ORDER BY ph.effdate DESC, ph.price_id DESC
    LIMIT 1
  ) effective_price ON true
  WHERE COALESCE(s.is_deleted, false) = false
    AND COALESCE(sd.is_deleted, false) = false
)
SELECT
  s.transno,
  s.salesdate,
  s.custno,
  s.empno,
  COUNT(pl.detail_id)::integer AS line_item_count,
  COALESCE(SUM(pl.line_amount), 0.00)::numeric(14, 2) AS total_amount
FROM public.sales s
LEFT JOIN priced_lines pl
  ON pl.transno = s.transno
WHERE COALESCE(s.is_deleted, false) = false
GROUP BY
  s.transno,
  s.salesdate,
  s.custno,
  s.empno;

COMMIT;
