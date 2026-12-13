CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
     AND EXISTS (
       SELECT 1
       FROM public.admin_users
       WHERE user_id = (select auth.uid())
     );
$$;
