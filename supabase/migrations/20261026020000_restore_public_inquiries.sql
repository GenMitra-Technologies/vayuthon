-- Restore the lead ledger removed by the approved-content rollback migration.
-- Public submissions are persisted exclusively by the Worker service role;
-- browser roles must never be able to read sponsorship contact details.
CREATE TABLE IF NOT EXISTS public.public_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  inquiry_type TEXT NOT NULL CHECK (inquiry_type IN ('contact', 'sponsorship')),
  name TEXT NOT NULL,
  organization TEXT,
  email TEXT NOT NULL,
  phone TEXT,
  subject TEXT,
  message TEXT NOT NULL,
  sponsorship_tier TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_review', 'resolved', 'spam')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_public_inquiries_edition_created
  ON public.public_inquiries (edition_slug, created_at DESC);

ALTER TABLE public.public_inquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_inquiries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.public_inquiries TO service_role;
