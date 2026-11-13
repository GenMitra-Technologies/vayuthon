-- VAYUTHON 2026 approved content corrections.
-- This migration is intentionally reversible at the content level: unsupported
-- records are retained for internal review but removed from public publication.

ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS date_status TEXT NOT NULL DEFAULT 'planned'
    CHECK (date_status IN ('planned', 'confirmed')),
  ADD COLUMN IF NOT EXISTS venue_status TEXT NOT NULL DEFAULT 'proposed'
    CHECK (venue_status IN ('proposed', 'confirmed'));

UPDATE public.event_config
SET
  status = 'REGISTRATION_CLOSED',
  current_phase = 'REGISTRATION_CLOSED',
  registration_open_at = NULL,
  registration_close_at = NULL,
  event_date = DATE '2026-12-19',
  duration_hours = 24,
  time_status = 'tba',
  start_at = NULL,
  end_at = NULL,
  min_team_size = 1,
  max_team_size = 5,
  allow_solo = true,
  registration_fee = 499.00,
  fee_unit = 'per_team',
  currency = 'INR',
  venue_name = 'Chalapathi University',
  venue_address = 'Mothadaka, Guntur, Andhra Pradesh',
  date_status = 'planned',
  venue_status = 'proposed',
  total_prize_pool = 'Funding pending — amounts to be announced',
  prize_status = 'tba',
  updated_at = NOW()
WHERE edition_slug = '2026';

-- Preserve previous prize and internship commitments for internal review while
-- ensuring no unsupported record is returned by the public active-content API.
UPDATE public.prizes
SET is_active = false, updated_at = NOW()
WHERE edition_slug = '2026';

INSERT INTO public.prizes (
  edition_slug, category, rank_or_title, cash_amount, perks, icon_or_emoji,
  sponsor_partner, is_spot_cheque, has_internship, display_order, is_active
) VALUES
  ('2026', 'podium', '1st Place', 'Funding pending — amount TBA', '["Overall placement under the common judging rubric", "Final award details will be published after funding is secured"]'::jsonb, '🥇', NULL, false, false, 1, true),
  ('2026', 'podium', '2nd Place', 'Funding pending — amount TBA', '["Overall placement under the common judging rubric", "Final award details will be published after funding is secured"]'::jsonb, '🥈', NULL, false, false, 2, true),
  ('2026', 'podium', '3rd Place', 'Funding pending — amount TBA', '["Overall placement under the common judging rubric", "Final award details will be published after funding is secured"]'::jsonb, '🥉', NULL, false, false, 3, true);

-- Keep proposed timetable records for organizer review, but do not publish an
-- exact schedule until the date, venue, safety, jury and catering plan is approved.
UPDATE public.schedule_items
SET is_active = false, updated_at = NOW()
WHERE edition_slug = '2026';

-- Placeholder categories are partnership opportunities, not confirmed sponsors.
UPDATE public.sponsors
SET is_active = false, updated_at = NOW()
WHERE edition_slug = '2026'
  AND logo_url IS NULL;

-- Remove unsafe registration/prize announcements from public publication and
-- replace them with a neutral, non-actionable planning notice.
UPDATE public.announcements
SET is_active = false, updated_at = NOW()
WHERE edition_slug = '2026';

INSERT INTO public.announcements (
  edition_slug, message, type, severity, target_audience,
  action_url, action_text, is_active
) VALUES (
  '2026',
  'VAYUTHON 2026 // 24-HOUR OPEN-INNOVATION HACKATHON // REGISTRATION OPENING DATE TO BE ANNOUNCED // DATE AND VENUE CONFIRMATION PENDING',
  'ticker',
  'info',
  'all',
  NULL,
  NULL,
  true
);

UPDATE public.rules
SET bullet_points = '[
  "Innovation & Originality (25 marks): novelty, problem understanding, and creativity.",
  "Technical Execution (25 marks): architecture, implementation quality, reliability, and appropriate technical depth.",
  "Real-World Impact (25 marks): usefulness, feasibility, inclusion, and potential to create measurable value.",
  "Live Demo & Presentation (25 marks): working demonstration, clarity, evidence, and the squad’s ability to defend its decisions.",
  "Tie-break order: Technical Execution, then Innovation & Originality, then Real-World Impact, then Live Demo & Presentation. If still tied, the judging panel records a final comparative decision with written reasons."
]'::jsonb,
updated_at = NOW()
WHERE edition_slug = '2026' AND category = 'evaluation';

-- Persist public enquiries through the backend. This table is intentionally not
-- readable or writable by browser roles; the Worker uses service_role only.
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
REVOKE ALL ON public.public_inquiries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.public_inquiries TO service_role;
