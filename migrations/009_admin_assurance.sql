-- Only expose eligibility to the caller; never use this predicate for access.
BEGIN;
CREATE OR REPLACE FUNCTION public.admin_eligible()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT FROM public.profiles p JOIN auth.users u ON u.id=p.id
   WHERE p.id=auth.uid() AND p.is_platform_admin AND u.email_confirmed_at IS NOT NULL)
$$;
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.admin_eligible()
   AND coalesce(auth.jwt()->>'aal' = 'aal2',false)
   AND EXISTS (SELECT FROM auth.mfa_factors f WHERE f.user_id=auth.uid() AND f.status='verified')
$$;
REVOKE ALL ON FUNCTION public.admin_eligible(),public.is_platform_admin() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_eligible(),public.is_platform_admin() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
SELECT count(*) AS admins, count(*) FILTER (WHERE EXISTS (
 SELECT FROM auth.mfa_factors f WHERE f.user_id=p.id AND f.status='verified')) AS enrolled
FROM public.profiles p WHERE p.is_platform_admin;