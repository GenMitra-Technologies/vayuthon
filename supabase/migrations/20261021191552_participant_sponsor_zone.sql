-- Sponsor-zone metadata is deliberately public-facing only. Internal terms,
-- contribution amounts, contacts, and negotiations remain outside this table.
ALTER TABLE public.sponsors
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'partner',
  ADD COLUMN IF NOT EXISTS is_confirmed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_approved BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS featured_message TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS banner_url TEXT,
  ADD COLUMN IF NOT EXISTS offer_url TEXT,
  ADD COLUMN IF NOT EXISTS offer_label TEXT,
  ADD COLUMN IF NOT EXISTS offer_description TEXT,
  ADD COLUMN IF NOT EXISTS offer_instructions TEXT,
  ADD COLUMN IF NOT EXISTS offer_is_approved BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS published_from TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS published_until TIMESTAMPTZ;

ALTER TABLE public.sponsors
  ALTER COLUMN website_url DROP NOT NULL;

ALTER TABLE public.sponsors
  DROP CONSTRAINT IF EXISTS sponsors_tier_check;

ALTER TABLE public.sponsors
  ADD CONSTRAINT sponsors_tier_check CHECK (
    tier IN ('title', 'platinum', 'diamond', 'gold', 'silver', 'associate', 'partner', 'technology', 'prize', 'hardware', 'knowledge', 'community')
  ),
  ADD CONSTRAINT sponsors_publication_window_check CHECK (
    published_from IS NULL OR published_until IS NULL OR published_until > published_from
  );

-- Existing records predate explicit confirmation. They must be reviewed and
-- approved by an administrator before they can appear in participant views.
CREATE INDEX IF NOT EXISTS idx_sponsors_published_zone
  ON public.sponsors (edition_slug, is_featured DESC, display_order, id)
  WHERE is_active AND is_confirmed AND is_approved;

DROP POLICY IF EXISTS "Public can view active sponsors" ON public.sponsors;
DROP POLICY IF EXISTS "Public can view published sponsors" ON public.sponsors;
CREATE POLICY "Public can view published sponsors"
  ON public.sponsors FOR SELECT
  TO anon, authenticated
  USING (
    is_active = true
    AND is_confirmed = true
    AND is_approved = true
    AND (published_from IS NULL OR published_from <= now())
    AND (published_until IS NULL OR published_until >= now())
  );
