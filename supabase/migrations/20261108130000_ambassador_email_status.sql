-- VAYUTHON 2026: Ambassador Email Tracking
-- Purely additive migration timestamped after 20261108120000.
-- Tracks email dispatch status and error reporting for ambassador applications.

ALTER TABLE public.ambassadors
  ADD COLUMN IF NOT EXISTS email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'failed')),
  ADD COLUMN IF NOT EXISTS email_error TEXT,
  ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_ambassadors_email_status ON public.ambassadors (edition_slug, email_status);

