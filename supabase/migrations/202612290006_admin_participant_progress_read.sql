-- Allow the server-only service role to read participant progress aggregates.
-- This does not grant any permissions to anon or authenticated browser clients.
GRANT SELECT ON TABLE
  public.participants,
  public.stages,
  public.missions,
  public.submissions,
  public.stage_completions
TO service_role;
