/* S1-DBA-07: allow the app (anon/authenticated role) to manage verification tokens */
GRANT SELECT, INSERT, UPDATE ON public.email_verification_tokens TO anon, authenticated;

DROP POLICY IF EXISTS "app can manage verification tokens" ON public.email_verification_tokens;
CREATE POLICY "app can manage verification tokens"
ON public.email_verification_tokens
FOR ALL
TO anon, authenticated
USING (true)
WITH CHECK (true);