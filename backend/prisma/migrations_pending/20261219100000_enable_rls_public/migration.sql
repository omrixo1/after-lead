-- Enable RLS on every public table (no FORCE, no policies).
-- App role owns the tables → Prisma (table owner) bypasses RLS; PostgREST
-- roles anon/authenticated get nothing after the REVOKEs below.
-- NOT APPLIED — review first, then apply via DIRECT_URL (session :5432).
--
-- Frontend check (2026-12-18): no @supabase/supabase-js, no .from('…'),
-- no Storage/Realtime client usage in merchant-app / admin-dashboard /
-- landing-page / packages (privacy-policy text only).

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.relname AS tbl
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p') -- ordinary + partitioned tables
      AND NOT c.relrowsecurity
    ORDER BY c.relname
  LOOP
    EXECUTE format(
      'ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',
      'public',
      r.tbl
    );
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
