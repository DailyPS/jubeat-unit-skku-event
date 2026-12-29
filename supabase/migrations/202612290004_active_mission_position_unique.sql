-- Admin content editor permissions and safe mission archival.
-- Run once in Supabase Dashboard > SQL Editor.

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE
  public.event_settings,
  public.stages,
  public.missions
TO service_role;

-- Inactive missions are archived, not deleted, so submissions remain intact.
-- Let an archived mission's former panel cell be reused by another active mission.
ALTER TABLE public.missions
  DROP CONSTRAINT IF EXISTS missions_stage_id_panel_position_key;

CREATE UNIQUE INDEX IF NOT EXISTS missions_active_stage_position_unique
  ON public.missions (stage_id, panel_position)
  WHERE is_active = true;
