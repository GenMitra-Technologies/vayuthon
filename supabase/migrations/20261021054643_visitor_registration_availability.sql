-- Visitor admissions are controlled at the dashboard independently of payment.
-- Existing editions retain their historical open state after this additive change.
ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS visitor_registration_enabled BOOLEAN NOT NULL DEFAULT true;
