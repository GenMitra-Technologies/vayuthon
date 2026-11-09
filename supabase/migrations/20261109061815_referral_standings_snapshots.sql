-- Immutable referral leaderboard snapshots; each freeze creates new history rows.
CREATE TABLE IF NOT EXISTS public.referral_leaderboard_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL,
  taken_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  taken_by TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('student_ambassador', 'influencer')),
  ranked_rows JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(ranked_rows) = 'array')
);

CREATE INDEX IF NOT EXISTS idx_referral_snapshots_latest
  ON public.referral_leaderboard_snapshots (edition_slug, category, taken_at DESC);

ALTER TABLE public.referral_leaderboard_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referral_leaderboard_snapshots FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.referral_leaderboard_snapshots TO service_role;
