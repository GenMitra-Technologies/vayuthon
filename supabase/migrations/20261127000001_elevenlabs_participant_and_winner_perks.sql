BEGIN;

WITH perks (title, winner_type, reward_description, eligibility_criteria, display_order) AS (
    VALUES
        (
            'ElevenLabs Perk: Every Participant', NULL::TEXT,
            '1 month of ElevenLabs Creator tier, free, for every registered participant.',
            'Claim instructions will be shared with registered participants before the event on 19 Dec.',
            3
        ),
        (
            'ElevenLabs Perk: Overall Winning Team', 'team',
            '3 months of ElevenLabs Pro tier for each member of the overall winning team, in addition to the main prize.',
            'Awarded to the overall winning team.',
            4
        )
),
sponsor AS (
    SELECT id FROM public.sponsors
    WHERE edition_slug = '2026' AND lower(trim(name)) = 'elevenlabs'
    ORDER BY is_active DESC, display_order, id
    LIMIT 1
)
INSERT INTO public.prizes (
    edition_slug, category, rank_or_title, winner_type,
    cash_amount, reward_description, eligibility_criteria, sponsor_id, sponsor_partner,
    icon_or_emoji, is_spot_cheque, display_order, is_active
)
SELECT
    '2026', 'special_award', perks.title, perks.winner_type,
    '', perks.reward_description, perks.eligibility_criteria, (SELECT id FROM sponsor), 'ElevenLabs',
    '🎁', false, perks.display_order, false
FROM perks
WHERE NOT EXISTS (
    SELECT 1 FROM public.prizes
    WHERE edition_slug = '2026' AND rank_or_title = perks.title
);

COMMIT;
