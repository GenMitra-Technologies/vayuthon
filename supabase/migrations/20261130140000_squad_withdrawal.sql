ALTER TABLE public.event_config
  ADD COLUMN allow_paid_team_withdrawal boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.withdraw_squad(
  p_team_id uuid,
  p_actor_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  squad public.teams%ROWTYPE;
  actor public.profiles%ROWTYPE;
  paid boolean;
  allow_paid boolean;
BEGIN
  SELECT * INTO actor FROM public.profiles WHERE id = p_actor_id;
  IF actor.id IS NULL OR actor.role::text NOT IN ('captain', 'participant') THEN
    RAISE EXCEPTION 'A builder account is required.';
  END IF;

  SELECT * INTO squad FROM public.teams WHERE id = p_team_id FOR UPDATE;
  IF squad.id IS NULL THEN RAISE EXCEPTION 'Squad not found.'; END IF;
  IF (squad.captain_user_id = p_actor_id OR lower(squad.captain_email) = lower(actor.email)) IS NOT TRUE THEN
    RAISE EXCEPTION 'Only the squad captain can withdraw this squad.';
  END IF;
  IF squad.status IN ('cancelled', 'checked_in')
     OR EXISTS (SELECT 1 FROM public.participants WHERE team_id = squad.id AND checked_in_at IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.submissions WHERE team_id = squad.id)
     OR EXISTS (SELECT 1 FROM public.evaluations WHERE team_id = squad.id)
     OR EXISTS (SELECT 1 FROM public.conduct_marks WHERE team_id = squad.id)
     OR EXISTS (SELECT 1 FROM public.jury_finalists WHERE team_id = squad.id) THEN
    RAISE EXCEPTION 'This squad has event records and cannot be withdrawn online. Contact event staff.';
  END IF;

  SELECT coalesce(ec.allow_paid_team_withdrawal, false)
    INTO allow_paid FROM public.event_config ec WHERE ec.edition_slug = squad.edition_slug;
  SELECT coalesce(squad.amount_paid, 0) > 0 OR EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.team_id = squad.id AND p.amount > 0 AND p.status IN ('success', 'refunded')
  ) INTO paid;
  IF paid AND NOT coalesce(allow_paid, false) THEN
    RAISE EXCEPTION 'This squad has a successful payment. Paid-squad withdrawal is not enabled by event administration.';
  END IF;
  IF squad.status NOT IN ('pending_payment', 'confirmed', 'waitlisted') THEN
    RAISE EXCEPTION 'This squad cannot be withdrawn in its current status.';
  END IF;

  -- Close pending checkout attempts so they cannot later confirm a withdrawn squad.
  UPDATE public.payments SET status = 'cancelled', updated_at = now()
    WHERE team_id = squad.id AND status IN ('created', 'processing');
  UPDATE public.teams SET status = 'cancelled', updated_at = now() WHERE id = squad.id;
  INSERT INTO public.team_change_audit(team_id, actor_id, action, details)
    VALUES (squad.id, p_actor_id, 'team_withdrawn', jsonb_build_object(
      'previousStatus', squad.status,
      'paid', paid,
      'paidWithdrawalEnabled', coalesce(allow_paid, false),
      'refundIssued', false
    ));
  RETURN jsonb_build_object('success', true, 'teamId', squad.id, 'paid', paid, 'refundIssued', false);
END;
$$;

REVOKE ALL ON FUNCTION public.withdraw_squad(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.withdraw_squad(uuid, uuid) TO service_role;
