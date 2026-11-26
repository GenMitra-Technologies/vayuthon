BEGIN;

ALTER TABLE public.prizes
    ADD COLUMN IF NOT EXISTS description TEXT,
    ADD COLUMN IF NOT EXISTS winner_type TEXT CHECK (winner_type = 'team'),
    ADD COLUMN IF NOT EXISTS reward_description TEXT,
    ADD COLUMN IF NOT EXISTS eligibility_criteria TEXT,
    ADD COLUMN IF NOT EXISTS sponsor_id UUID REFERENCES public.sponsors(id) ON DELETE SET NULL;

INSERT INTO public.prizes (
    edition_slug, category, rank_or_title, description, winner_type,
    cash_amount, reward_description, eligibility_criteria, sponsor_id, sponsor_partner,
    icon_or_emoji, is_spot_cheque, display_order, is_active
)
SELECT
    '2026', 'special_award', 'Best Project Built with ElevenLabs',
    'Award for the best project built with ElevenLabs tools or APIs.', 'team',
    '', '3 months of ElevenLabs Scale tier for each member of the winning team.',
    'Project must use ElevenLabs tools or APIs and include the project link in the final submission. Judged separately from the overall winner.',
    (
        SELECT id FROM public.sponsors
        WHERE edition_slug = '2026' AND lower(trim(name)) = 'elevenlabs'
        ORDER BY is_active DESC, display_order, id
        LIMIT 1
    ), 'ElevenLabs', '🎁', false, 5, false
WHERE NOT EXISTS (
    SELECT 1 FROM public.prizes
    WHERE edition_slug = '2026' AND rank_or_title = 'Best Project Built with ElevenLabs'
);

COMMIT;
