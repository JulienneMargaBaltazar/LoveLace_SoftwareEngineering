-- S4-DBA-08 (#161): Repeatable Sales & Payments demo seed data
-- Seeds 16 HOPE, Inc. sales orders across Oct-Dec 2026, 16 customers, 9 salespeople,
-- 36 multi-item salesdetail lines aligned to pricehist unit prices as of salesdate,
-- and 10 payment rows covering Unpaid, Partially Paid, Fully Paid, and 2 Soft-Deleted sales.

BEGIN;

-- Ensure valid audit_user() session context for audit triggers
SELECT set_config('request.jwt.claim.email', 'admin@lovelace.local', true);
SELECT set_config('request.jwt.claims', '{"email":"admin@lovelace.local","role":"authenticated"}'::text, true);

-- 1. Seed 16 demo sales orders (5 Unpaid, 5 Partially Paid, 4 Fully Paid, 2 Soft-Deleted)
INSERT INTO public.sales (transno, salesdate, custno, empno, is_deleted, stamp)
SELECT v.transno, v.salesdate, v.custno, v.empno, v.is_deleted, v.stamp
FROM (
  VALUES
    ('SD2001', DATE '2026-10-20', 'C0001', '00005', false, 's4_dba08'),
    ('SD2002', DATE '2026-10-25', 'C0003', '00015', false, 's4_dba08'),
    ('SD2003', DATE '2026-11-15', 'C0004', '00017', false, 's4_dba08'),
    ('SD2004', DATE '2026-11-24', 'C0006', '00021', false, 's4_dba08'),
    ('SD2005', DATE '2026-12-03', 'C0008', '00041', false, 's4_dba08'),
    ('SD2006', DATE '2026-10-18', 'C0002', '00015', false, 's4_dba08'),
    ('SD2007', DATE '2026-11-05', 'C0005', '00019', false, 's4_dba08'),
    ('SD2008', DATE '2026-11-19', 'C0007', '00021', false, 's4_dba08'),
    ('SD2009', DATE '2026-11-29', 'C0009', '00025', false, 's4_dba08'),
    ('SD2010', DATE '2026-12-04', 'C0010', '00051', false, 's4_dba08'),
    ('SD2011', DATE '2026-10-15', 'C0011', '00005', false, 's4_dba08'),
    ('SD2012', DATE '2026-11-09', 'C0012', '00017', false, 's4_dba08'),
    ('SD2013', DATE '2026-11-26', 'C0013', '00041', false, 's4_dba08'),
    ('SD2014', DATE '2026-12-02', 'C0014', '00055', false, 's4_dba08'),
    ('SD2015', DATE '2026-11-24', 'C0015', '00019', true, 's4_dba08'),
    ('SD2016', DATE '2026-12-01', 'C0016', '00051', true, 's4_dba08')
) AS v(transno, salesdate, custno, empno, is_deleted, stamp)
WHERE NOT EXISTS (
  SELECT 1 FROM public.sales s WHERE s.transno = v.transno
);

-- 2. Seed 36 multi-item salesdetail rows matching historical pricehist as of salesdate
INSERT INTO public.salesdetail (detail_id, transno, prodcode, quantity, unit_price, is_deleted, stamp)
SELECT v.detail_id, v.transno, v.prodcode, v.quantity, v.unit_price, v.is_deleted, v.stamp
FROM (
  VALUES
    (90001, 'SD2001', 'P0001', 10, 12.00, false, 's4_dba08'),
    (90002, 'SD2001', 'P0002', 4, 42.00, false, 's4_dba08'),
    (90003, 'SD2002', 'P0002', 5, 42.00, false, 's4_dba08'),
    (90004, 'SD2002', 'P0005', 1, 850.00, false, 's4_dba08'),
    (90005, 'SD2003', 'P0004', 3, 310.00, false, 's4_dba08'),
    (90006, 'SD2003', 'P0006', 8, 68.00, false, 's4_dba08'),
    (90007, 'SD2004', 'P0007', 4, 175.00, false, 's4_dba08'),
    (90008, 'SD2004', 'P0011', 10, 55.00, false, 's4_dba08'),
    (90009, 'SD2005', 'P0003', 5, 245.00, false, 's4_dba08'),
    (90010, 'SD2005', 'P0012', 12, 38.00, false, 's4_dba08'),
    (90011, 'SD2006', 'P0001', 20, 12.00, false, 's4_dba08'),
    (90012, 'SD2006', 'P0002', 3, 42.00, false, 's4_dba08'),
    (90013, 'SD2007', 'P0003', 4, 230.00, false, 's4_dba08'),
    (90014, 'SD2007', 'P0008', 6, 95.00, false, 's4_dba08'),
    (90015, 'SD2008', 'P0001', 15, 15.00, false, 's4_dba08'),
    (90016, 'SD2008', 'P0010', 2, 640.00, false, 's4_dba08'),
    (90017, 'SD2008', 'P0012', 5, 38.00, false, 's4_dba08'),
    (90018, 'SD2009', 'AD0001', 4, 65.00, false, 's4_dba08'),
    (90019, 'SD2009', 'AJ1011', 3, 50.25, false, 's4_dba08'),
    (90020, 'SD2009', 'P0002', 6, 45.00, false, 's4_dba08'),
    (90021, 'SD2010', 'P0003', 3, 245.00, false, 's4_dba08'),
    (90022, 'SD2010', 'P0010', 2, 640.00, false, 's4_dba08'),
    (90023, 'SD2010', 'P0012', 10, 38.00, false, 's4_dba08'),
    (90024, 'SD2011', 'P0001', 12, 12.00, false, 's4_dba08'),
    (90025, 'SD2011', 'P0002', 2, 42.00, false, 's4_dba08'),
    (90026, 'SD2012', 'P0004', 2, 310.00, false, 's4_dba08'),
    (90027, 'SD2012', 'P0008', 5, 95.00, false, 's4_dba08'),
    (90028, 'SD2013', 'P0005', 2, 890.00, false, 's4_dba08'),
    (90029, 'SD2013', 'P0007', 3, 175.00, false, 's4_dba08'),
    (90030, 'SD2014', 'AK0001', 10, 15.00, false, 's4_dba08'),
    (90031, 'SD2014', 'P0003', 2, 245.00, false, 's4_dba08'),
    (90032, 'SD2014', 'P0012', 4, 38.00, false, 's4_dba08'),
    (90033, 'SD2015', 'P0006', 5, 68.00, true, 's4_dba08'),
    (90034, 'SD2015', 'P0011', 4, 55.00, true, 's4_dba08'),
    (90035, 'SD2016', 'P0003', 2, 245.00, true, 's4_dba08'),
    (90036, 'SD2016', 'P0012', 6, 38.00, true, 's4_dba08')
) AS v(detail_id, transno, prodcode, quantity, unit_price, is_deleted, stamp)
WHERE NOT EXISTS (
  SELECT 1 FROM public.salesdetail sd WHERE sd.detail_id = v.detail_id
);

-- 3. Seed 10 payment rows (positive amounts, within v_sales_totals.total_amount)
INSERT INTO public.payment (orno, paydate, amount, transno, is_deleted, stamp, payment_date, payment_method, reference_note)
SELECT v.orno, v.paydate, v.amount, v.transno, v.is_deleted, v.stamp, v.payment_date, v.payment_method, v.reference_note
FROM (
  VALUES
    ('OS2006A', DATE '2026-10-22', 150.00, 'SD2006', false, 's4_dba08', DATE '2026-10-22', 'Cash', 'Initial partial deposit SD2006'),
    ('OS2007A', DATE '2026-11-10', 500.00, 'SD2007', false, 's4_dba08', DATE '2026-11-10', 'Bank Transfer', 'Partial settlement SD2007'),
    ('OS2008A', DATE '2026-11-22', 400.00, 'SD2008', false, 's4_dba08', DATE '2026-11-22', 'Check', 'First installment SD2008'),
    ('OS2009A', DATE '2026-12-01', 300.00, 'SD2009', false, 's4_dba08', DATE '2026-12-01', 'Cash', 'Partial payment SD2009'),
    ('OS2010A', DATE '2026-12-05', 600.00, 'SD2010', false, 's4_dba08', DATE '2026-12-05', 'Bank Transfer', 'Partial payment SD2010'),
    ('OS2011A', DATE '2026-10-16', 228.00, 'SD2011', false, 's4_dba08', DATE '2026-10-16', 'Cash', 'Full payment SD2011'),
    ('OS2012A', DATE '2026-11-12', 1095.00, 'SD2012', false, 's4_dba08', DATE '2026-11-12', 'Check', 'Full payment SD2012'),
    ('OS2013A', DATE '2026-11-27', 1000.00, 'SD2013', false, 's4_dba08', DATE '2026-11-27', 'Cash', 'First split payment SD2013'),
    ('OS2013B', DATE '2026-11-30', 1305.00, 'SD2013', false, 's4_dba08', DATE '2026-11-30', 'Bank Transfer', 'Final balance payment SD2013'),
    ('OS2014A', DATE '2026-12-03', 792.00, 'SD2014', false, 's4_dba08', DATE '2026-12-03', 'Cash', 'Full payment SD2014')
) AS v(orno, paydate, amount, transno, is_deleted, stamp, payment_date, payment_method, reference_note)
WHERE NOT EXISTS (
  SELECT 1 FROM public.payment p WHERE p.orno = v.orno
);

-- Keep sequence ahead of demo keys if needed
SELECT setval('public.sales_transno_seq', GREATEST(COALESCE((SELECT last_value FROM public.sales_transno_seq), 1), 20), true);

COMMIT;
