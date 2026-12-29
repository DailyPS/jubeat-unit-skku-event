-- Enable Supabase Realtime notifications for participant submission status changes.
-- Safe to run more than once. Existing table data and RLS policies are not modified.

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON TABLE public.submissions TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'submissions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.submissions;
  END IF;
END
$$;
