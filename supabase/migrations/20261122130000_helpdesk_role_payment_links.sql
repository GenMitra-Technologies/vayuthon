ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'helpdesk';

CREATE TABLE IF NOT EXISTS public.helpdesk_payment_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  order_id text NOT NULL REFERENCES public.payments(order_id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_helpdesk_payment_links_order
  ON public.helpdesk_payment_links(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_helpdesk_payment_links_team
  ON public.helpdesk_payment_links(team_id, created_at DESC);
ALTER TABLE public.helpdesk_payment_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.helpdesk_payment_links FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.helpdesk_payment_links TO service_role;
