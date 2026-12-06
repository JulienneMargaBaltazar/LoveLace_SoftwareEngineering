-- ============================================================================
-- Migration: 0033_s4_dba_08_audit_rpcs_and_sales_triggers.sql
-- Purpose:
--   1. Enforce transaction-scoped audit logging (public.audit_user) on
--      sales, salesdetail, and payment tables.
--   2. Provide SECURITY DEFINER RPCs that bind app.current_user_id locally
--      (is_local = true) so pooled connections never leak session user context.
-- ============================================================================

-- ============================================================================
-- 1. ATTACH FAIL-CLOSED AUDIT TRIGGERS TO SALES, SALESDETAIL, AND PAYMENT
-- ============================================================================
DROP TRIGGER IF EXISTS trg_audit_sales ON public.sales;
CREATE TRIGGER trg_audit_sales
    AFTER INSERT OR UPDATE OR DELETE ON public.sales
    FOR EACH ROW EXECUTE FUNCTION public.audit_user();

DROP TRIGGER IF EXISTS trg_audit_salesdetail ON public.salesdetail;
CREATE TRIGGER trg_audit_salesdetail
    AFTER INSERT OR UPDATE OR DELETE ON public.salesdetail
    FOR EACH ROW EXECUTE FUNCTION public.audit_user();

DROP TRIGGER IF EXISTS trg_audit_payment ON public.payment;
CREATE TRIGGER trg_audit_payment
    AFTER INSERT OR UPDATE OR DELETE ON public.payment
    FOR EACH ROW EXECUTE FUNCTION public.audit_user();

-- ============================================================================
-- 2. TRANSACTION-SCOPED RPCs (is_local = true via set_config)
-- ============================================================================

-- 2A. Add / Restore Product Price Entry
CREATE OR REPLACE FUNCTION public.rpc_add_price_entry(
    p_actor_user_id TEXT,
    p_prodcode TEXT,
    p_unitprice NUMERIC,
    p_effdate DATE
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_prod RECORD;
    v_existing RECORD;
    v_result JSONB;
BEGIN
    IF p_actor_user_id IS NULL OR btrim(p_actor_user_id) = '' THEN
        RAISE EXCEPTION 'Unauthorized: p_actor_user_id is required' USING ERRCODE = '28000';
    END IF;

    PERFORM set_config('app.current_user_id', btrim(p_actor_user_id), true);

    SELECT prodcode, is_deleted INTO v_prod
    FROM public.product
    WHERE prodcode = p_prodcode;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Product "%" not found.', p_prodcode USING ERRCODE = 'P0002';
    END IF;
    IF COALESCE(v_prod.is_deleted, false) THEN
        RAISE EXCEPTION 'CONFLICT: Product "%" is archived.', p_prodcode USING ERRCODE = '23514';
    END IF;

    SELECT * INTO v_existing
    FROM public.pricehist
    WHERE prodcode = p_prodcode AND effdate = p_effdate;

    IF FOUND AND COALESCE(v_existing.is_deleted, false) = false THEN
        RAISE EXCEPTION 'CONFLICT: A price entry for "%" on effective date % already exists.', p_prodcode, p_effdate
            USING ERRCODE = '23505';
    END IF;

    IF FOUND AND v_existing.is_deleted = true THEN
        UPDATE public.pricehist
        SET unitprice = p_unitprice, is_deleted = false
        WHERE prodcode = p_prodcode AND effdate = p_effdate
        RETURNING to_jsonb(pricehist.*) INTO v_result;
    ELSE
        INSERT INTO public.pricehist (prodcode, unitprice, effdate, is_deleted)
        VALUES (p_prodcode, p_unitprice, p_effdate, false)
        RETURNING to_jsonb(pricehist.*) INTO v_result;
    END IF;

    RETURN v_result;
END;
$$;

-- 2B. Create Sale + Line Items Atomically
CREATE OR REPLACE FUNCTION public.rpc_create_sale(
    p_actor_user_id TEXT,
    p_transno TEXT,
    p_salesdate DATE,
    p_custno TEXT,
    p_empno TEXT,
    p_items JSONB
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_item JSONB;
    v_sale JSONB;
BEGIN
    IF p_actor_user_id IS NULL OR btrim(p_actor_user_id) = '' THEN
        RAISE EXCEPTION 'Unauthorized: p_actor_user_id is required' USING ERRCODE = '28000';
    END IF;

    PERFORM set_config('app.current_user_id', btrim(p_actor_user_id), true);

    INSERT INTO public.sales (transno, salesdate, custno, empno, is_deleted, deleted_at)
    VALUES (p_transno, p_salesdate, p_custno, p_empno, false, NULL)
    RETURNING to_jsonb(sales.*) INTO v_sale;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        INSERT INTO public.salesdetail (transno, prodcode, quantity, unit_price)
        VALUES (
            p_transno,
            v_item->>'prodcode',
            (v_item->>'quantity')::INTEGER,
            (v_item->>'unit_price')::NUMERIC
        );
    END LOOP;

    RETURN v_sale;
END;
$$;

-- 2C. Update Sale Header
CREATE OR REPLACE FUNCTION public.rpc_update_sale(
    p_actor_user_id TEXT,
    p_transno TEXT,
    p_custno TEXT DEFAULT NULL,
    p_empno TEXT DEFAULT NULL,
    p_salesdate DATE DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sale RECORD;
    v_updated JSONB;
BEGIN
    IF p_actor_user_id IS NULL OR btrim(p_actor_user_id) = '' THEN
        RAISE EXCEPTION 'Unauthorized: p_actor_user_id is required' USING ERRCODE = '28000';
    END IF;

    PERFORM set_config('app.current_user_id', btrim(p_actor_user_id), true);

    SELECT * INTO v_sale FROM public.sales WHERE transno = p_transno FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Sale transaction % not found.', p_transno USING ERRCODE = 'P0002';
    END IF;
    IF COALESCE(v_sale.is_deleted, false) OR v_sale.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'CONFLICT: Transaction % is Voided/Archived.', p_transno USING ERRCODE = '23514';
    END IF;

    UPDATE public.sales
    SET
        custno = COALESCE(NULLIF(btrim(p_custno), ''), custno),
        empno = COALESCE(NULLIF(btrim(p_empno), ''), empno),
        salesdate = COALESCE(p_salesdate, salesdate)
    WHERE transno = p_transno
    RETURNING to_jsonb(sales.*) INTO v_updated;

    RETURN v_updated;
END;
$$;

-- 2D. Sync Sale Line Items (Insert / Update / Soft-Delete)
CREATE OR REPLACE FUNCTION public.rpc_sync_sale_items(
    p_actor_user_id TEXT,
    p_transno TEXT,
    p_items JSONB
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sale RECORD;
    v_item JSONB;
    v_prodcode TEXT;
    v_qty INTEGER;
    v_price NUMERIC;
    v_keep_codes TEXT[] := ARRAY[]::TEXT[];
BEGIN
    IF p_actor_user_id IS NULL OR btrim(p_actor_user_id) = '' THEN
        RAISE EXCEPTION 'Unauthorized: p_actor_user_id is required' USING ERRCODE = '28000';
    END IF;

    PERFORM set_config('app.current_user_id', btrim(p_actor_user_id), true);

    SELECT * INTO v_sale FROM public.sales WHERE transno = p_transno FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Sale transaction % not found.', p_transno USING ERRCODE = 'P0002';
    END IF;
    IF COALESCE(v_sale.is_deleted, false) OR v_sale.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'CONFLICT: Transaction % is Voided/Archived.', p_transno USING ERRCODE = '23514';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        v_prodcode := v_item->>'prodcode';
        v_qty := (v_item->>'quantity')::INTEGER;
        v_price := (v_item->>'unit_price')::NUMERIC;
        v_keep_codes := array_append(v_keep_codes, v_prodcode);

        UPDATE public.salesdetail
        SET quantity = v_qty, unit_price = v_price, is_deleted = false
        WHERE transno = p_transno AND prodcode = v_prodcode;

        IF NOT FOUND THEN
            INSERT INTO public.salesdetail (transno, prodcode, quantity, unit_price, is_deleted)
            VALUES (p_transno, v_prodcode, v_qty, v_price, false);
        END IF;
    END LOOP;

    UPDATE public.salesdetail
    SET is_deleted = true
    WHERE transno = p_transno
      AND COALESCE(is_deleted, false) = false
      AND NOT (prodcode = ANY(v_keep_codes));

    RETURN jsonb_build_object('transno', p_transno, 'synced', true);
END;
$$;

-- 2E. Soft-Delete (Void) Sale & Line Items
CREATE OR REPLACE FUNCTION public.rpc_soft_delete_sale(
    p_actor_user_id TEXT,
    p_transno TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sale RECORD;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    IF p_actor_user_id IS NULL OR btrim(p_actor_user_id) = '' THEN
        RAISE EXCEPTION 'Unauthorized: p_actor_user_id is required' USING ERRCODE = '28000';
    END IF;

    PERFORM set_config('app.current_user_id', btrim(p_actor_user_id), true);

    SELECT * INTO v_sale FROM public.sales WHERE transno = p_transno FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Sale transaction % not found.', p_transno USING ERRCODE = 'P0002';
    END IF;
    IF COALESCE(v_sale.is_deleted, false) OR v_sale.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'CONFLICT: Transaction % is already Voided/Archived.', p_transno USING ERRCODE = '23514';
    END IF;

    UPDATE public.salesdetail
    SET is_deleted = true
    WHERE transno = p_transno AND COALESCE(is_deleted, false) = false;

    UPDATE public.sales
    SET is_deleted = true, deleted_at = v_now
    WHERE transno = p_transno;

    RETURN jsonb_build_object('transno', p_transno, 'deleted_at', v_now);
END;
$$;

-- 2F. Restore Voided Sale & Line Items
CREATE OR REPLACE FUNCTION public.rpc_restore_sale(
    p_actor_user_id TEXT,
    p_transno TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sale RECORD;
BEGIN
    IF p_actor_user_id IS NULL OR btrim(p_actor_user_id) = '' THEN
        RAISE EXCEPTION 'Unauthorized: p_actor_user_id is required' USING ERRCODE = '28000';
    END IF;

    PERFORM set_config('app.current_user_id', btrim(p_actor_user_id), true);

    SELECT * INTO v_sale FROM public.sales WHERE transno = p_transno FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Transaction % not found.', p_transno USING ERRCODE = 'P0002';
    END IF;
    IF COALESCE(v_sale.is_deleted, false) = false AND v_sale.deleted_at IS NULL THEN
        RAISE EXCEPTION 'BAD_REQUEST: Transaction % is already active.', p_transno USING ERRCODE = '22023';
    END IF;

    UPDATE public.salesdetail
    SET is_deleted = false
    WHERE transno = p_transno AND is_deleted = true;

    UPDATE public.sales
    SET is_deleted = false, deleted_at = NULL
    WHERE transno = p_transno;

    RETURN jsonb_build_object('transno', p_transno, 'restored', true);
END;
$$;