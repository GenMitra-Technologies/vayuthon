-- Public online checkout is controlled by event administration, not a deploy-time flag.
ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS public_checkout_enabled BOOLEAN NOT NULL DEFAULT false;

-- Existing gateway selections remain in enabled_payment_gateways. Keep public
-- checkout off until an administrator explicitly enables it after credentials
-- and live checkout verification are complete.
