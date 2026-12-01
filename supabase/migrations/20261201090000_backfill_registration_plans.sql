-- Recover older squads from their selected registration_plan_id, or from a
-- payment plan where available.
UPDATE public.teams AS team
SET registration_plan = coalesce(team.registration_plan,
      CASE WHEN team.registration_plan_id IN ('team_pass', 'team_pass_meals') THEN team.registration_plan_id END, (
      SELECT p.registration_plan
      FROM public.payments AS p
      WHERE p.team_id = team.id
        AND p.registration_plan IN ('team_pass', 'team_pass_meals')
      ORDER BY p.created_at DESC NULLS LAST, p.id DESC
      LIMIT 1
    )),
    registration_plan_id = coalesce(
      CASE WHEN team.registration_plan_id IN ('team_pass', 'team_pass_meals') THEN team.registration_plan_id END,
      team.registration_plan, (
      SELECT p.registration_plan
      FROM public.payments AS p
      WHERE p.team_id = team.id
        AND p.registration_plan IN ('team_pass', 'team_pass_meals')
      ORDER BY p.created_at DESC NULLS LAST, p.id DESC
      LIMIT 1
    )),
    original_price = coalesce(team.original_price, nullif((
      SELECT p.original_amount
      FROM public.payments AS p
      WHERE p.team_id = team.id
        AND p.registration_plan IN ('team_pass', 'team_pass_meals')
      ORDER BY p.created_at DESC NULLS LAST, p.id DESC
      LIMIT 1
    ), 0), (
      SELECT (plan->>'price')::numeric
      FROM public.event_config ec, LATERAL jsonb_array_elements(ec.registration_plans) plan
      WHERE ec.edition_slug = team.edition_slug
        AND plan->>'id' = coalesce(team.registration_plan,
          CASE WHEN team.registration_plan_id IN ('team_pass', 'team_pass_meals') THEN team.registration_plan_id END)
      LIMIT 1
    ))
WHERE team.registration_plan IS NULL
  AND (team.registration_plan_id IN ('team_pass', 'team_pass_meals') OR EXISTS (
    SELECT 1 FROM public.payments AS p
    WHERE p.team_id = team.id
      AND p.registration_plan IN ('team_pass', 'team_pass_meals')
  ));

UPDATE public.payments AS payment
SET registration_plan = coalesce(payment.registration_plan, team.registration_plan),
    original_amount = CASE WHEN coalesce(payment.original_amount, 0) = 0
      THEN coalesce(team.original_price, payment.amount) ELSE payment.original_amount END,
    discount_amount = CASE WHEN coalesce(payment.discount_amount, 0) = 0
      THEN coalesce(team.coupon_discount, 0) ELSE payment.discount_amount END
FROM public.teams AS team
WHERE payment.team_id = team.id
  AND team.registration_plan IN ('team_pass', 'team_pass_meals')
  AND (payment.registration_plan IS NULL OR coalesce(payment.original_amount, 0) = 0);
