ALTER TABLE public.sponsors
  ADD COLUMN IF NOT EXISTS benefit_claim_url TEXT;
