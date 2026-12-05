-- S4-DBA-07 (#160): Auto-numbered sales transaction sequence/generator
-- and payment amount / overpayment validation constraints.

CREATE SEQUENCE IF NOT EXISTS public.sales_transno_seq
  START WITH 1
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

CREATE OR REPLACE FUNCTION public.generate_sales_transno(p_date date DEFAULT CURRENT_DATE)
RETURNS text
LANGUAGE sql
VOLATILE
AS $$
  SELECT format(
    'SO-%s-%s',
    to_char(COALESCE(p_date, CURRENT_DATE), 'YYYY'),
    lpad(nextval('public.sales_transno_seq')::text, 4, '0')
  );
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_transno
  ON public.sales (transno);

ALTER TABLE public.payment
  DROP CONSTRAINT IF EXISTS chk_payment_amount_positive;

ALTER TABLE public.payment
  ADD CONSTRAINT chk_payment_amount_positive
  CHECK (amount > 0);

CREATE OR REPLACE FUNCTION public.trg_prevent_sale_overpayment()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_transno text;
  v_sale_total numeric(14,2);
  v_other_paid numeric(14,2);
  v_new_paid numeric(14,2);
BEGIN
  IF COALESCE(NEW.is_deleted, false) = true THEN
    RETURN NEW;
  END IF;

  v_transno := NEW.transno;

  IF v_transno IS NULL OR btrim(v_transno) = '' THEN
    RAISE EXCEPTION 'Payment transno is required to validate sale balance';
  END IF;

  PERFORM 1
    FROM public.sales
   WHERE transno = v_transno
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale transaction % does not exist', v_transno;
  END IF;

  SELECT COALESCE(total_amount, 0)::numeric(14,2)
    INTO v_sale_total
    FROM public.v_sales_totals
   WHERE transno = v_transno;

  v_sale_total := COALESCE(v_sale_total, 0)::numeric(14,2);

  SELECT COALESCE(SUM(amount), 0)::numeric(14,2)
    INTO v_other_paid
    FROM public.payment
   WHERE transno = v_transno
     AND COALESCE(is_deleted, false) = false
     AND (TG_OP = 'INSERT' OR orno <> NEW.orno);

  v_new_paid := v_other_paid + COALESCE(NEW.amount, 0)::numeric(14,2);

  IF v_new_paid > v_sale_total THEN
    RAISE EXCEPTION
      'Payment overpayment rejected for sale %: total paid (%) would exceed sale total_amount (%)',
      v_transno, v_new_paid, v_sale_total;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_sale_overpayment ON public.payment;

CREATE TRIGGER trg_prevent_sale_overpayment
  BEFORE INSERT OR UPDATE OF amount, transno, is_deleted ON public.payment
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_prevent_sale_overpayment();
