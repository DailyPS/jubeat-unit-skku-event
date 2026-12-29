-- Atomic bulk save for all active missions in one stage.
-- This function is called only by the authenticated Next.js admin API using the server-only Supabase Secret key.

CREATE OR REPLACE FUNCTION public.admin_save_stage_missions(
  p_stage_id integer,
  p_missions jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_input_count integer;
  v_unique_id_count integer;
  v_unique_position_count integer;
  v_active_count integer;
  v_member_count integer;
  v_now timestamptz := now();
BEGIN
  IF p_stage_id IS NULL OR p_stage_id < 1 OR p_stage_id > 4 THEN
    RAISE EXCEPTION '스테이지 번호가 올바르지 않습니다.' USING ERRCODE = '22023';
  END IF;

  IF p_missions IS NULL OR jsonb_typeof(p_missions) <> 'array' THEN
    RAISE EXCEPTION '미션 목록은 JSON 배열이어야 합니다.' USING ERRCODE = '22023';
  END IF;

  v_input_count := jsonb_array_length(p_missions);
  IF v_input_count > 16 THEN
    RAISE EXCEPTION '활성 미션은 스테이지당 최대 16개까지 저장할 수 있습니다.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_missions) AS entries(item)
    WHERE jsonb_typeof(item->'id') <> 'string'
       OR COALESCE(item->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       OR jsonb_typeof(item->'title') <> 'string'
       OR length(btrim(COALESCE(item->>'title', ''))) = 0
       OR length(btrim(COALESCE(item->>'title', ''))) > 100
       OR COALESCE(jsonb_typeof(item->'description'), 'null') <> 'string'
       OR length(COALESCE(item->>'description', '')) > 1000
       OR COALESCE(item->>'verification_type', '') NOT IN ('photo', 'self')
       OR COALESCE(item->>'position', '') !~ '^(0|[1-9]|1[0-5])$'
  ) THEN
    RAISE EXCEPTION '미션 데이터 형식이 올바르지 않습니다.' USING ERRCODE = '22023';
  END IF;

  SELECT count(DISTINCT x.id), count(DISTINCT x.position)
    INTO v_unique_id_count, v_unique_position_count
  FROM jsonb_to_recordset(p_missions) AS x(
    id uuid,
    title text,
    description text,
    verification_type text,
    position integer
  );

  IF v_unique_id_count <> v_input_count THEN
    RAISE EXCEPTION '미션 ID가 중복되었습니다.' USING ERRCODE = '22023';
  END IF;
  IF v_unique_position_count <> v_input_count THEN
    RAISE EXCEPTION '패널 위치가 중복되었습니다.' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_active_count
  FROM public.missions
  WHERE stage_id = p_stage_id AND is_active = true;

  SELECT count(*) INTO v_member_count
  FROM jsonb_to_recordset(p_missions) AS x(id uuid)
  JOIN public.missions AS m
    ON m.id = x.id
   AND m.stage_id = p_stage_id
   AND m.is_active = true;

  IF v_active_count <> v_input_count OR v_member_count <> v_input_count THEN
    RAISE EXCEPTION '활성 미션 목록이 변경되었습니다. 데이터를 새로고침한 뒤 다시 저장해 주세요.' USING ERRCODE = 'P0001';
  END IF;

  -- Temporarily deactivate this stage's active missions inside the same transaction.
  -- This avoids collisions with the partial unique index when positions are swapped.
  UPDATE public.missions
  SET is_active = false
  WHERE stage_id = p_stage_id AND is_active = true;

  UPDATE public.missions AS m
  SET title = incoming.title,
      description = incoming.description,
      verification_type = incoming.verification_type,
      panel_position = incoming.position::smallint,
      updated_at = v_now
  FROM jsonb_to_recordset(p_missions) AS incoming(
    id uuid,
    title text,
    description text,
    verification_type text,
    position integer
  )
  WHERE m.id = incoming.id
    AND m.stage_id = p_stage_id;

  UPDATE public.missions AS m
  SET is_active = true
  FROM jsonb_to_recordset(p_missions) AS incoming(id uuid)
  WHERE m.id = incoming.id
    AND m.stage_id = p_stage_id;

  RETURN jsonb_build_object('ok', true, 'updatedCount', v_input_count);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_stage_missions(integer, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_save_stage_missions(integer, jsonb) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_stage_missions(integer, jsonb) TO service_role;
