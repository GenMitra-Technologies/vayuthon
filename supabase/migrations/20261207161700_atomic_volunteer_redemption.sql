-- Restore volunteer redemption with the check-in token and one database transaction per claim.
CREATE OR REPLACE FUNCTION public.redeem_volunteer_item(
  p_edition text, p_pass uuid, p_item text, p_volunteer uuid DEFAULT NULL, p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $redemption$
DECLARE
  builder record;
  squad record;
  event_status text;
  catalog jsonb;
  item jsonb;
  allowed_plans jsonb;
  max_text text;
  max_claims integer;
  previous_claims integer;
  claim_time timestamptz;
BEGIN
  SELECT e.status, e.redemption_items INTO event_status, catalog
  FROM public.event_config AS e WHERE e.edition_slug = p_edition;
  IF NOT FOUND OR event_status IS NULL OR event_status IN ('REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'DRAFT') THEN
    RAISE EXCEPTION 'Meal and item redemptions are unavailable until on-site event operations begin.';
  END IF;
  IF jsonb_typeof(catalog) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Unable to verify the perk settings. Please retry.';
  END IF;
  SELECT entry.value INTO item
  FROM jsonb_array_elements(catalog) WITH ORDINALITY AS entry(value, position)
  WHERE entry.value->>'key' = p_item
  ORDER BY entry.position
  LIMIT 1;
  IF item IS NULL OR item->'isActive' = 'false'::jsonb OR item->'is_active' = 'false'::jsonb THEN
    RAISE EXCEPTION 'This item is not active for this event.';
  END IF;

  -- Lock the builder row before reading the total so simultaneous scans cannot over-issue a perk.
  SELECT p.id, p.name, p.team_id INTO builder
  FROM public.participants AS p
  WHERE p.edition_slug = p_edition AND (p.checkin_token = p_pass OR p.id = p_pass)
  ORDER BY (p.checkin_token = p_pass) DESC
  LIMIT 1 FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid participant pass token.'; END IF;

  SELECT t.team_name, t.status, coalesce(t.registration_plan, t.registration_plan_id, 'team_pass') AS plan
  INTO squad FROM public.teams AS t
  WHERE t.id = builder.team_id AND t.edition_slug = p_edition;
  IF NOT FOUND OR squad.status IS NULL OR squad.status NOT IN ('confirmed', 'checked_in') THEN
    RAISE EXCEPTION 'Squad admission must be confirmed or checked in to redeem items.';
  END IF;
  allowed_plans = item->'eligiblePlans';
  IF jsonb_typeof(allowed_plans) = 'array' THEN
    IF jsonb_array_length(allowed_plans) = 0 THEN allowed_plans = NULL; END IF;
  ELSE
    allowed_plans = NULL;
  END IF;
  IF allowed_plans IS NOT NULL THEN
    IF NOT (allowed_plans ? '*' OR allowed_plans ? 'all' OR allowed_plans ? squad.plan) THEN
      RAISE EXCEPTION 'This perk is not included in the registration plan.';
    END IF;
  ELSIF item->>'category' = 'meal' AND squad.plan <> 'team_pass_meals' THEN
    RAISE EXCEPTION 'This registration plan does not include meals.';
  END IF;
  max_text = coalesce(item->>'maxCount', item->>'maxAllowed', item->>'max_count', '1');
  IF max_text !~ '^[0-9]{1,2}$' THEN
    RAISE EXCEPTION 'Unable to verify the perk settings. Please retry.';
  END IF;
  max_claims = max_text::integer;
  IF max_claims NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'Unable to verify the perk settings. Please retry.';
  END IF;

  SELECT count(*) INTO previous_claims FROM public.participant_redemptions AS r
  WHERE r.participant_id = builder.id AND r.edition_slug = p_edition AND r.item_type = p_item;
  IF previous_claims >= max_claims THEN
    RAISE EXCEPTION 'This item has already reached its maximum redemption limit.';
  END IF;
  INSERT INTO public.participant_redemptions
    (participant_id, squad_id, edition_slug, item_type, volunteer_id, notes)
  VALUES (builder.id, builder.team_id, p_edition, p_item, p_volunteer, p_notes)
  RETURNING redeemed_at INTO claim_time;
  RETURN jsonb_build_object('success', true, 'itemType', p_item,
    'itemLabel', coalesce(item->>'label', p_item), 'participantName', builder.name, 'squadName', squad.team_name,
    'redeemedAt', claim_time, 'remainingCount', max_claims - previous_claims - 1);
END;
$redemption$;

REVOKE ALL ON FUNCTION public.redeem_volunteer_item(text, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_volunteer_item(text, uuid, text, uuid, text) TO service_role;
