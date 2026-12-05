/* 0020a: Trigger function public.audit_user() must exist BEFORE 0021 binds triggers to it.
   (It used to be created only in 20261104_create_audit_user.sql, which sorts last, so
   0021 failed on a clean rebuild.) Same body as 20261104; safe to run twice. */
CREATE OR REPLACE FUNCTION public.audit_user()
RETURNS TRIGGER AS $$
DECLARE
    current_user_id UUID;
    current_user_email TEXT;
BEGIN
    current_user_id := NULLIF(auth.uid()::text, '')::UUID;
    current_user_email := NULLIF(auth.jwt() ->> 'email', '');

    IF (TG_OP = 'DELETE') THEN
        INSERT INTO public.audit_log (table_name, operation, user_id, user_email, old_data)
        VALUES (TG_TABLE_NAME, TG_OP, current_user_id, current_user_email, to_jsonb(OLD));
        RETURN OLD;
    ELSIF (TG_OP = 'UPDATE') THEN
        INSERT INTO public.audit_log (table_name, operation, user_id, user_email, old_data, new_data)
        VALUES (TG_TABLE_NAME, TG_OP, current_user_id, current_user_email, to_jsonb(OLD), to_jsonb(NEW));
        RETURN NEW;
    ELSIF (TG_OP = 'INSERT') THEN
        INSERT INTO public.audit_log (table_name, operation, user_id, user_email, new_data)
        VALUES (TG_TABLE_NAME, TG_OP, current_user_id, current_user_email, to_jsonb(NEW));
        RETURN NEW;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
