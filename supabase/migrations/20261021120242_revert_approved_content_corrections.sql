-- Revert the approved-content correction rollout and restore the database state
-- represented by migrations through 20261021091544.

UPDATE public.event_config
SET
  venue_address = 'AR Nagar, Mothdaka, Guntur, Andhra Pradesh',
  total_prize_pool = 'To Be Announced',
  updated_at = NOW()
WHERE edition_slug = '2026';

DELETE FROM public.prizes
WHERE edition_slug = '2026'
  AND cash_amount = 'Funding pending — amount TBA'
  AND rank_or_title IN ('1st Place', '2nd Place', '3rd Place');

UPDATE public.prizes
SET is_active = true, updated_at = NOW()
WHERE edition_slug = '2026';

UPDATE public.schedule_items
SET is_active = true, updated_at = NOW()
WHERE edition_slug = '2026';

UPDATE public.sponsors
SET is_active = true, updated_at = NOW()
WHERE edition_slug = '2026';

DELETE FROM public.announcements
WHERE edition_slug = '2026'
  AND message = 'VAYUTHON 2026 // 24-HOUR OPEN-INNOVATION HACKATHON // REGISTRATION OPENING DATE TO BE ANNOUNCED // DATE AND VENUE CONFIRMATION PENDING';

UPDATE public.announcements
SET is_active = true, updated_at = NOW()
WHERE edition_slug = '2026';

UPDATE public.rules
SET bullet_points = '[
  "Innovation & Audacity (25 Marks): Novelty of the approach, non-triviality of the problem, and bold execution.",
  "Technical Architecture & Complexity (25 Marks): Code quality, system design, hardware integration, and performance.",
  "Real-World Impact & Utility (25 Marks): Viability, potential for deployment, and real-world benefit to end users.",
  "Live Demo & Presentation Defense (25 Marks): A working live demonstration under judge scrutiny. Absolutely zero fake mockups or non-working slide presentations."
]'::jsonb,
updated_at = NOW()
WHERE edition_slug = '2026' AND category = 'evaluation';

DROP TABLE IF EXISTS public.public_inquiries;

ALTER TABLE public.event_config
  DROP COLUMN IF EXISTS date_status,
  DROP COLUMN IF EXISTS venue_status;
