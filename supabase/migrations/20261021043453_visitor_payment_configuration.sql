ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS visitor_payment_required BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS visitor_fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS visitor_payment_mode TEXT NOT NULL DEFAULT 'both'
    CHECK (visitor_payment_mode IN ('cash', 'upi', 'both'));

ALTER TABLE public.visitors
  ADD COLUMN IF NOT EXISTS fee NUMERIC(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (payment_status IN ('not_required', 'paid')),
  ADD COLUMN IF NOT EXISTS payment_method TEXT CHECK (payment_method IN ('cash', 'upi')),
  ADD COLUMN IF NOT EXISTS payment_reference TEXT;
