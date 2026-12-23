/*
  # Unit switch converts training max history and overhead press

  `convert_user_units` converted the profile's maxes but not
  `training_max_changes`. The app compares the two to tell whether a max was
  edited since the last AMRAP, so switching units mid-wave started the new
  training max early, and the history chart mixed units. It also skipped the
  overhead press maxes.

  ## Changes
  - `convert_user_units` now also converts `ohp_max`, `ohp_tested_max`, and
    every history row's `old_tm`, `new_tm`, `amrap_weight` and `e1rm`.
  - Training maxes in the history round exactly like the profile's, so the two
    still match afterwards.

  Rows from a unit switch made before this migration are left as they are:
  nothing records which unit they were written in.
  Safe to re-run.
*/

CREATE OR REPLACE FUNCTION convert_user_units(p_new_unit text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_unit text;
  v_factor numeric;
  v_round_to numeric;
BEGIN
  IF p_new_unit NOT IN ('lb', 'kg') THEN
    RAISE EXCEPTION 'Unsupported unit: %', p_new_unit;
  END IF;

  SELECT COALESCE(unit_preference, 'lb') INTO v_old_unit
  FROM user_profiles
  WHERE id = auth.uid();

  IF v_old_unit IS NULL OR v_old_unit = p_new_unit THEN
    RETURN;
  END IF;

  v_factor := CASE WHEN v_old_unit = 'kg' THEN 2.20462 ELSE 1 / 2.20462 END;
  v_round_to := CASE WHEN p_new_unit = 'kg' THEN 2.5 ELSE 5 END;

  UPDATE user_profiles
  SET
    unit_preference = p_new_unit,
    squat_max = CASE WHEN squat_max IS NOT NULL AND squat_max != 0
      THEN round((squat_max * v_factor) / v_round_to) * v_round_to ELSE squat_max END,
    bench_max = CASE WHEN bench_max IS NOT NULL AND bench_max != 0
      THEN round((bench_max * v_factor) / v_round_to) * v_round_to ELSE bench_max END,
    deadlift_max = CASE WHEN deadlift_max IS NOT NULL AND deadlift_max != 0
      THEN round((deadlift_max * v_factor) / v_round_to) * v_round_to ELSE deadlift_max END,
    ohp_max = CASE WHEN ohp_max IS NOT NULL AND ohp_max != 0
      THEN round((ohp_max * v_factor) / v_round_to) * v_round_to ELSE ohp_max END,
    squat_tested_max = CASE WHEN squat_tested_max IS NOT NULL AND squat_tested_max != 0
      THEN round((squat_tested_max * v_factor) / v_round_to) * v_round_to ELSE squat_tested_max END,
    bench_tested_max = CASE WHEN bench_tested_max IS NOT NULL AND bench_tested_max != 0
      THEN round((bench_tested_max * v_factor) / v_round_to) * v_round_to ELSE bench_tested_max END,
    deadlift_tested_max = CASE WHEN deadlift_tested_max IS NOT NULL AND deadlift_tested_max != 0
      THEN round((deadlift_tested_max * v_factor) / v_round_to) * v_round_to ELSE deadlift_tested_max END,
    ohp_tested_max = CASE WHEN ohp_tested_max IS NOT NULL AND ohp_tested_max != 0
      THEN round((ohp_tested_max * v_factor) / v_round_to) * v_round_to ELSE ohp_tested_max END,
    updated_at = now()
  WHERE id = auth.uid();

  -- A NULL old_tm or AMRAP stays NULL through the arithmetic.
  UPDATE training_max_changes
  SET
    old_tm = round((old_tm * v_factor) / v_round_to) * v_round_to,
    new_tm = round((new_tm * v_factor) / v_round_to) * v_round_to,
    amrap_weight = round(amrap_weight * v_factor, 1),
    e1rm = round(e1rm * v_factor, 1)
  WHERE user_id = auth.uid();

  UPDATE workout_sessions
  SET
    weight_lifted = round((weight_lifted * v_factor)::numeric, 1),
    calculated_1rm = round((calculated_1rm * v_factor)::numeric, 1)
  WHERE user_id = auth.uid();

  UPDATE accessory_exercises ae
  SET sets_data = (
    SELECT COALESCE(jsonb_agg(
      CASE
        WHEN (elem->>'weight') ~ '^[0-9]+(\.[0-9]+)?$'
          THEN jsonb_set(elem, '{weight}', to_jsonb(round((elem->>'weight')::numeric * v_factor, 1)::text))
        ELSE elem
      END
    ), '[]'::jsonb)
    FROM jsonb_array_elements(ae.sets_data) AS elem
  )
  FROM workout_sessions ws
  WHERE ae.workout_session_id = ws.id
    AND ws.user_id = auth.uid();
END;
$$;
