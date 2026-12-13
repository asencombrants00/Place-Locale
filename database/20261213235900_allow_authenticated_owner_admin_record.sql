-- Allow signed-in users to query their own admin allowlist row.
-- Row Level Security remains enabled and the existing SELECT policy restricts
-- visibility to the current user's own user_id.
GRANT SELECT ON TABLE public.admin_users TO authenticated;
