CREATE TABLE public.discount_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug text NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  code text NOT NULL,
  discount_type text NOT NULL CHECK (discount_type IN ('fixed', 'percent')),
  discount_value numeric(10,2) NOT NULL CHECK (discount_value > 0),
  eligibility text NOT NULL DEFAULT 'anyone' CHECK (eligibility IN ('anyone', 'email', 'team')),
  eligible_email text,
  eligible_team_id uuid,
  max_redemptions integer CHECK (max_redemptions > 0),
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  admin_note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (edition_slug, code),
  CHECK ((eligibility = 'email' AND eligible_email IS NOT NULL AND eligible_team_id IS NULL)
    OR (eligibility = 'team' AND eligible_team_id IS NOT NULL AND eligible_email IS NULL)
    OR (eligibility = 'anyone' AND eligible_email IS NULL AND eligible_team_id IS NULL)),
  CHECK (discount_type <> 'percent' OR discount_value <= 100),
  CHECK (expires_at IS NULL OR starts_at IS NULL OR expires_at > starts_at)
);

CREATE TABLE public.discount_coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.discount_coupons(id) ON DELETE RESTRICT,
  team_id uuid REFERENCES public.teams(id) ON DELETE CASCADE,
  payment_order_id text NOT NULL UNIQUE,
  captain_email text NOT NULL,
  original_amount numeric(10,2) NOT NULL CHECK (original_amount >= 0),
  discount_amount numeric(10,2) NOT NULL CHECK (discount_amount >= 0),
  final_amount numeric(10,2) NOT NULL CHECK (final_amount >= 0),
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'redeemed', 'released')),
  reserved_at timestamptz NOT NULL DEFAULT now(),
  redeemed_at timestamptz,
  released_at timestamptz
);

CREATE INDEX discount_coupon_redemptions_coupon_status_idx
  ON public.discount_coupon_redemptions (coupon_id, status);
CREATE UNIQUE INDEX discount_coupon_one_success_per_team_idx
  ON public.discount_coupon_redemptions (team_id) WHERE status = 'redeemed';

ALTER TABLE public.discount_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_coupon_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.discount_coupons, public.discount_coupon_redemptions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.discount_coupons, public.discount_coupon_redemptions TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_discount_coupon(
  p_edition_slug text, p_code text, p_email text, p_team_name text,
  p_order_id text, p_original_amount numeric, p_team_id uuid DEFAULT NULL, p_coupon_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE c public.discount_coupons%ROWTYPE; d numeric(10,2); n integer;
BEGIN
  SELECT * INTO c FROM public.discount_coupons
    WHERE edition_slug = p_edition_slug AND (id = p_coupon_id OR (p_coupon_id IS NULL AND code = upper(trim(p_code))))
    FOR UPDATE;
  IF NOT FOUND OR NOT c.is_active THEN RAISE EXCEPTION 'Coupon code is invalid or unavailable.'; END IF;
  IF c.starts_at IS NOT NULL AND c.starts_at > now() THEN RAISE EXCEPTION 'This coupon is not active yet.'; END IF;
  IF c.expires_at IS NOT NULL AND c.expires_at <= now() THEN RAISE EXCEPTION 'This coupon has expired.'; END IF;
  IF c.eligibility = 'email' AND lower(trim(c.eligible_email)) <> lower(trim(p_email)) THEN RAISE EXCEPTION 'This coupon is not eligible for this captain email.'; END IF;
  IF c.eligibility = 'team' AND (p_team_id IS NULL OR c.eligible_team_id <> p_team_id) THEN RAISE EXCEPTION 'This coupon is not eligible for this squad.'; END IF;
  IF p_team_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.discount_coupon_redemptions r WHERE r.coupon_id = c.id AND r.team_id = p_team_id AND r.status IN ('reserved','redeemed')) THEN RAISE EXCEPTION 'This coupon has already been applied to this squad.'; END IF;
  IF c.max_redemptions IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('coupon:' || c.id::text, 0));
    UPDATE public.discount_coupon_redemptions SET status = 'released', released_at = now()
      WHERE coupon_id = c.id AND status = 'reserved' AND reserved_at <= now() - interval '30 minutes';
    SELECT count(*) INTO n FROM public.discount_coupon_redemptions r WHERE r.coupon_id = c.id AND r.status IN ('reserved','redeemed');
    IF n >= c.max_redemptions THEN RAISE EXCEPTION 'This coupon has reached its redemption limit.'; END IF;
  END IF;
  d := CASE WHEN c.discount_type = 'fixed' THEN c.discount_value ELSE round(p_original_amount * c.discount_value / 100, 2) END;
  d := least(greatest(d, 0), p_original_amount);
  INSERT INTO public.discount_coupon_redemptions (coupon_id, team_id, payment_order_id, captain_email, original_amount, discount_amount, final_amount, status)
    VALUES (c.id, p_team_id, p_order_id, lower(trim(p_email)), p_original_amount, d, p_original_amount - d, 'reserved');
  RETURN jsonb_build_object('couponId', c.id, 'discountAmount', d, 'finalAmount', p_original_amount - d, 'code', c.code);
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_discount_coupon(text,text,text,text,text,numeric,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_discount_coupon(text,text,text,text,text,numeric,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.attach_discount_coupon_reservation(p_reservation_id text, p_team_id uuid, p_order_id text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.discount_coupon_redemptions SET team_id = p_team_id, payment_order_id = p_order_id
  WHERE payment_order_id = p_reservation_id AND status = 'reserved';
  IF NOT FOUND THEN RAISE EXCEPTION 'Coupon reservation could not be attached.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.attach_discount_coupon_reservation(text,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_discount_coupon_reservation(text,uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.redeem_discount_coupon_for_payment(p_order_id text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.discount_coupon_redemptions SET status = 'redeemed', redeemed_at = now()
  WHERE payment_order_id = p_order_id AND status = 'reserved';
END;
$$;
REVOKE ALL ON FUNCTION public.redeem_discount_coupon_for_payment(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_discount_coupon_for_payment(text) TO service_role;
