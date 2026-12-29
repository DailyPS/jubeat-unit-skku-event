-- jubeat U'nit Beginner Quest — participant evidence submission permissions
-- Safe to run after the initial schema and the participant-permissions fix.

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT ON TABLE public.submissions TO authenticated;

-- Participants may only read their own submission history.
DROP POLICY IF EXISTS "Participants can read own submissions" ON public.submissions;
CREATE POLICY "Participants can read own submissions"
  ON public.submissions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.participants p
      WHERE p.id = submissions.participant_id
        AND p.auth_user_id = (SELECT auth.uid())
    )
  );

-- New attempts must be pending, unreviewed, and belong to the current participant.
-- Only active photo-verification missions accept evidence uploads.
DROP POLICY IF EXISTS "Participants can submit own evidence" ON public.submissions;
CREATE POLICY "Participants can submit own evidence"
  ON public.submissions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    status = 'pending'
    AND reviewed_at IS NULL
    AND review_note IS NULL
    AND image_path IS NOT NULL
    AND split_part(image_path, '/', 1) = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.participants p
      WHERE p.id = submissions.participant_id
        AND p.auth_user_id = (SELECT auth.uid())
    )
    AND EXISTS (
      SELECT 1
      FROM public.missions m
      WHERE m.id = submissions.mission_id
        AND m.is_active = TRUE
        AND m.verification_type = 'photo'
    )
  );

-- Ensure the private evidence bucket stays private and applies the expected limits.
UPDATE storage.buckets
SET public = FALSE,
    file_size_limit = 8388608,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'mission-evidence';

-- Storage object policies are scoped to the authenticated user's first folder.
DROP POLICY IF EXISTS "Participants upload evidence to own folder" ON storage.objects;
CREATE POLICY "Participants upload evidence to own folder"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'mission-evidence'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

DROP POLICY IF EXISTS "Participants read evidence in own folder" ON storage.objects;
CREATE POLICY "Participants read evidence in own folder"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'mission-evidence'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );
