CREATE TABLE public.waitlist_captain_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
  waitlist_id uuid NOT NULL UNIQUE REFERENCES public.registration_waitlist(id),
  captain_id uuid NOT NULL REFERENCES public.profiles(id),
  granted_by uuid NOT NULL REFERENCES public.profiles(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  consumed_team_id uuid UNIQUE REFERENCES public.teams(id) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (edition_slug, captain_id)
);
ALTER TABLE public.waitlist_captain_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.waitlist_captain_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.waitlist_captain_grants TO service_role;

CREATE FUNCTION public.grant_waitlist_captain(p_edition text, p_waitlist uuid, p_admin uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_captain uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_admin AND role = 'super_admin') THEN
    RAISE EXCEPTION 'Only Super Admin can grant waitlist access.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.waitlist_captain_grants WHERE waitlist_id = p_waitlist AND edition_slug = p_edition) THEN
    RETURN; -- Retrying the same entry never creates another grant.
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.event_config WHERE edition_slug = p_edition
      AND status = 'REGISTRATION_OPEN' AND (registration_open_at IS NULL OR registration_open_at <= clock_timestamp())
      AND (registration_close_at IS NULL OR registration_close_at > clock_timestamp())) THEN
    RAISE EXCEPTION 'Registration is outside the active registration window.';
  END IF;
  SELECT p.id INTO v_captain FROM public.registration_waitlist w
    JOIN public.profiles p ON lower(trim(p.email)) = lower(trim(w.email))
    JOIN auth.users u ON u.id = p.id AND lower(trim(u.email)) = lower(trim(w.email)) AND u.email_confirmed_at IS NOT NULL
    WHERE w.id = p_waitlist AND w.edition_slug = p_edition AND w.status IN ('waiting','notified')
      AND p.role IN ('captain','participant');
  IF v_captain IS NULL THEN
    RAISE EXCEPTION 'The waitlisted captain must first sign up and verify the same email address.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles p JOIN public.teams t ON t.edition_slug = p_edition AND t.status <> 'cancelled'
      WHERE p.id = v_captain AND (t.captain_user_id = p.id OR lower(trim(t.captain_email)) = lower(trim(p.email))
        OR EXISTS (SELECT 1 FROM public.participants m WHERE m.team_id = t.id AND lower(trim(m.email)) = lower(trim(p.email))))) THEN
    RAISE EXCEPTION 'This captain already belongs to an active squad.';
  END IF;
  INSERT INTO public.waitlist_captain_grants(edition_slug, waitlist_id, captain_id, granted_by)
  VALUES(p_edition, p_waitlist, v_captain, p_admin)
  ON CONFLICT (waitlist_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.grant_waitlist_captain(text,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_waitlist_captain(text,uuid,uuid) TO service_role;

-- The existing deferred workflow remains authoritative for plan, consent,
-- affiliation and duplicate checks. A transaction-local actor identifies the
-- one eligible insert; ungranted writes retain the original capacity guard.
CREATE OR REPLACE FUNCTION public.guard_squad_registration_capacity() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  capacity integer;
  confirmed_count bigint;
  v_actor uuid := nullif(pg_catalog.current_setting('vayu.waitlist_actor', true), '')::uuid;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('registration-capacity:' || NEW.edition_slug, 0));
  IF v_actor IS NOT NULL THEN
    UPDATE public.waitlist_captain_grants g SET consumed_team_id = NEW.id
    FROM public.registration_waitlist w, public.profiles p, auth.users u, public.event_config ec
    WHERE g.edition_slug = NEW.edition_slug AND g.captain_id = v_actor AND g.consumed_team_id IS NULL
      AND w.id = g.waitlist_id AND w.edition_slug = g.edition_slug AND w.status IN ('waiting','notified')
      AND p.id = v_actor AND p.role IN ('captain','participant') AND u.id = p.id AND u.email_confirmed_at IS NOT NULL
      AND lower(trim(p.email)) = lower(trim(NEW.captain_email))
      AND lower(trim(w.email)) = lower(trim(NEW.captain_email))
      AND lower(trim(u.email)) = lower(trim(NEW.captain_email))
      AND ec.edition_slug = g.edition_slug AND ec.status = 'REGISTRATION_OPEN'
      AND (ec.registration_open_at IS NULL OR ec.registration_open_at <= clock_timestamp())
      AND (ec.registration_close_at IS NULL OR ec.registration_close_at > clock_timestamp());
    IF NOT FOUND THEN RAISE EXCEPTION 'This captain does not have an unused waitlist registration grant.'; END IF;
    NEW.captain_user_id := v_actor;
    RETURN NEW;
  END IF;
  SELECT squad_registration_limit INTO capacity FROM public.event_config WHERE edition_slug = NEW.edition_slug;
  IF capacity IS NULL THEN RETURN NEW; END IF;
  SELECT count(*) INTO confirmed_count FROM public.teams
    WHERE edition_slug = NEW.edition_slug AND status IN ('confirmed', 'checked_in');
  IF confirmed_count >= capacity THEN
    RAISE EXCEPTION 'Squad registration is full. The confirmed-squad limit has been reached.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_squad_registration_capacity() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.create_waitlist_granted_team(
  p_waitlist_actor uuid, p_edition_slug text, p_team_name text, p_problem_statement text, p_solution_medium text,
  p_captain_name text, p_captain_email text, p_captain_phone text, p_captain_consent boolean,
  p_participants jsonb, p_fee numeric, p_order_id text, p_provider text, p_registration_plan_id text,
  p_original_fee numeric, p_discount_amount numeric, p_coupon_reservation_id text, p_hardware_details text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF p_waitlist_actor IS NULL THEN RAISE EXCEPTION 'A waitlist captain account is required.'; END IF;
  PERFORM pg_catalog.set_config('vayu.waitlist_actor', p_waitlist_actor::text, true);
  v_result := public.create_deferred_public_team(
    p_edition_slug, p_team_name, p_problem_statement, p_solution_medium, p_captain_name, p_captain_email,
    p_captain_phone, p_captain_consent, p_participants, p_fee, p_order_id, p_provider, p_registration_plan_id,
    p_original_fee, p_discount_amount, p_coupon_reservation_id, p_hardware_details
  );
  PERFORM pg_catalog.set_config('vayu.waitlist_actor', '', true);
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.create_waitlist_granted_team(uuid,text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_waitlist_granted_team(uuid,text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text,text) TO service_role;
NOTIFY pgrst, 'reload schema';
