-- Apply as the database owner after provisioning the datatrust_runtime login.
-- This script contains no credentials and preserves all rows and table owners.
-- The browser uses Supabase Auth only; DataTrust data is accessed through FastAPI,
-- where JWT verification, plan rules, and audit ownership are enforced.
GRANT CONNECT ON DATABASE postgres TO datatrust_runtime;
GRANT USAGE ON SCHEMA public TO datatrust_runtime;

DO $$
DECLARE
    table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'schema_migrations', 'profiles', 'subscriptions', 'audits',
        'credit_ledger', 'admin_audit_log', 'plan_config_versions', 'admin_test_contexts',
        'action_tasks'
    ] LOOP
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', table_name);
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO datatrust_runtime', table_name);
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
            WHERE schemaname = 'public' AND tablename = table_name
              AND policyname = 'datatrust_backend_access'
        ) THEN
            EXECUTE format(
                'CREATE POLICY datatrust_backend_access ON public.%I FOR ALL TO datatrust_runtime USING (true) WITH CHECK (true)',
                table_name
            );
        END IF;
    END LOOP;
END $$;
