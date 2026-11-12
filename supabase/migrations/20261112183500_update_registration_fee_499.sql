-- Update default squad registration fee from ₹999 to ₹499 (meals not included).
-- Only squad registration_fee is updated; spot_registration_fee and visitor_fee remain untouched.

ALTER TABLE public.event_config
  ALTER COLUMN registration_fee SET DEFAULT 499.00;

UPDATE public.event_config
SET registration_fee = 499.00
WHERE edition_slug = '2026'
  AND registration_fee = 999.00;

