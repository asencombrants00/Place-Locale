DO $$
DECLARE
  policy_row record;
  updated_using text;
  updated_check text;
  command text;
BEGIN
  FOR policy_row IN
    SELECT
      n.nspname AS schema_name,
      c.relname AS table_name,
      p.polname AS policy_name,
      pg_get_expr(p.polqual, p.polrelid) AS using_expression,
      pg_get_expr(p.polwithcheck, p.polrelid) AS check_expression
    FROM pg_policy p
    JOIN pg_class c ON c.oid = p.polrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND (
        coalesce(pg_get_expr(p.polqual, p.polrelid), '') LIKE '%auth.uid()%'
        OR coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') LIKE '%auth.uid()%'
      )
  LOOP
    updated_using := CASE
      WHEN policy_row.using_expression IS NULL THEN NULL
      ELSE replace(policy_row.using_expression, 'auth.uid()', '(select auth.uid())')
    END;
    updated_check := CASE
      WHEN policy_row.check_expression IS NULL THEN NULL
      ELSE replace(policy_row.check_expression, 'auth.uid()', '(select auth.uid())')
    END;

    command := format('ALTER POLICY %I ON %I.%I', policy_row.policy_name, policy_row.schema_name, policy_row.table_name);
    IF updated_using IS NOT NULL THEN
      command := command || format(' USING (%s)', updated_using);
    END IF;
    IF updated_check IS NOT NULL THEN
      command := command || format(' WITH CHECK (%s)', updated_check);
    END IF;
    EXECUTE command;
  END LOOP;
END $$;
