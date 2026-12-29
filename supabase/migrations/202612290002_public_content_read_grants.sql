-- Allow anonymous visitors and signed-in participants to read public event content.
-- RLS policies from the initial schema still restrict which rows are visible.

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT ON TABLE
  public.event_settings,
  public.stages,
  public.missions
TO anon, authenticated;
