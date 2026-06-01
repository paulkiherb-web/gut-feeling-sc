
-- 1. Restrict profiles SELECT to own user (was: public read)
DROP POLICY IF EXISTS "Anyone can view profiles" ON public.profiles;

CREATE POLICY "Users can view own profile"
ON public.profiles
FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

-- 2. Public-safe view exposing only non-sensitive display fields for social feed
CREATE OR REPLACE VIEW public.public_profiles AS
SELECT user_id, display_name, gender, age
FROM public.profiles;

GRANT SELECT ON public.public_profiles TO anon, authenticated;

-- 3. Lock down SECURITY DEFINER trigger functions — revoke direct EXECUTE
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
